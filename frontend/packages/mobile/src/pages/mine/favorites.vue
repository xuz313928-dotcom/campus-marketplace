<template>
  <view class="page customer-page saved-page">
    <PageHeader task="saved" title="我的收藏"><template #actions><button class="refresh-button" :disabled="loading||!!removingId" @click="load"><uni-icons type="refreshempty" :size="18"/><text>刷新</text></button></template></PageHeader>
    <StatePanel v-if="loading" state="loading" title="正在读取收藏"/>
    <StatePanel v-else-if="error" state="error" title="收藏加载失败" :description="error" action-text="重试" @action="load"/>
    <StatePanel v-else-if="!items.length" state="empty" title="还没有收藏"  action-text="去逛集市" @action="go(webPortal?'/pages/search/index':'/pages/home/index')"/>
    <template v-else>
      <view class="favorite-count"><text>{{total}} 件收藏</text></view>
      <view class="favorite-grid"><view v-for="item in items" :key="item.id" class="favorite-card">
        <GoodsCard compact :goods="item" :viewer-id="auth.user?.id" @select="openGoods"/>
        <view class="favorite-actions"><text v-if="item.status!=='APPROVED'" :class="['favorite-status',item.status==='APPROVED'&&'is-available']">{{goodsState(item)}}</text><button class="remove-button" :disabled="!!removingId||loading||loadingMore" @click="remove(item)"><uni-icons :type="removingId===String(item.id)?'spinner-cycle':'heart-filled'" :size="15" color="var(--brand-muted)"/><text>{{removingId===String(item.id)?'处理中':'取消收藏'}}</text></button></view>
      </view></view>
      <ListPager :count="items.length" :total="total" :has-more="hasMore" :loading="loadingMore||!!removingId" :error="moreError" @more="more"/>
    </template>
    <view v-if="actionError" class="favorite-error">{{actionError}}</view>
  </view>
</template>
<script setup>
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
import PageHeader from '../../components/PageHeader.vue';
import { ref, watch, onBeforeUnmount } from 'vue';
import { onShow, onHide } from '@dcloudio/uni-app';
import GoodsCard from '../../components/GoodsCard.vue';
import StatePanel from '../../components/StatePanel.vue';
import ListPager from '../../components/ListPager.vue';
import { auth, request, loadFavoritePage, requireAuth, query, go, confirm, notify } from '../../lib/api';
import { usePagedList } from '../../lib/paged-list.mjs';
import { createPageSession, pageAccount } from '../../lib/page-session.mjs';
const removingId=ref(''),actionError=ref('');
let forceRead=true;
function accountKey(){const account=pageAccount(auth);return account?account+':campus:'+(auth.user?.campusId??''):'';}
const actions=createPageSession(accountKey);
async function readFavorites(path){
  const result=await loadFavoritePage(path,forceRead);
  if(!result||!Array.isArray(result.content)||!Number.isSafeInteger(result.totalElements)||result.totalElements<result.content.length||!Number.isSafeInteger(result.size)||result.size<1||typeof result.last!=='boolean'||result.content.some(row=>!row||!validId(row.id)||typeof row.title!=='string'))throw new Error('收藏数据暂不可用，请重试');
  return result;
}
const favorites=usePagedList({request:readFavorites,path:page=>'/favorites'+query({page,size:20}),account:accountKey});
const {items,total,loading,error,hasMore,loadingMore,moreError}=favorites;
function validId(id){return typeof id==='number'?Number.isSafeInteger(id)&&id>0:typeof id==='string'&&/^[1-9]\d*$/.test(id);}
function goodsState(item){return ({APPROVED:'在售',SOLD:'已售出',OFFLINE:'已下架'})[item.status]||'暂不可交易';}
function openGoods(item){if(validId(item?.id))go('/pages/goods/detail?id='+encodeURIComponent(item.id));}
function load(force=true){if(!requireAuth()){clear();return;}if(removingId.value||loading.value)return;forceRead=force!==false;actionError.value='';return favorites.reload();}
function more(){if(!removingId.value)return favorites.more();}
async function remove(item){
  if(removingId.value||loading.value||loadingMore.value||!validId(item?.id)||!requireAuth())return;
  const ticket=actions.capture();removingId.value=String(item.id);actionError.value='';
  try{
    if(!await confirm('取消收藏','确认不再收藏「'+item.title+'」？')||!actions.isCurrent(ticket))return;
    await request('/favorites/'+encodeURIComponent(item.id),'DELETE');
    if(!actions.isCurrent(ticket))return;
    notify('已取消收藏');
    // 服务端分页会随删除移动，重新从第一页读取，避免漏掉后续商品。
    forceRead=true;await favorites.reload();
  }catch(e){if(actions.isCurrent(ticket))actionError.value=e?.message||'取消收藏失败，请重试';}
  finally{if(actions.isCurrent(ticket))removingId.value='';}
}
function clear(){actions.invalidate();favorites.cancel(true);removingId.value='';actionError.value='';}
watch(accountKey,clear,{flush:'sync'});
onShow(()=>load(false));onHide(clear);onBeforeUnmount(clear);
</script>
<style scoped>
.saved-page{max-width:760px;margin:0 auto;padding:18px 14px 28px;background:var(--brand-canvas)}.favorite-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}.favorite-heading>view{min-width:0}.favorite-title{display:block;font-size:20px;font-weight:750;color:var(--brand-ink);line-height:1.4}.favorite-subtitle{display:block;margin-top:5px;font-size:14px;color:var(--brand-muted)}.saved-page .refresh-button{display:flex;gap:4px;align-items:center;flex-shrink:0;min-height:42px;background:transparent;padding:6px 0 6px 8px;font-size:14px;font-weight:400;color:var(--brand-muted)}.favorite-count{display:flex;justify-content:space-between;margin:0 2px 12px;font-size:14px;color:var(--brand-muted)}.favorite-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.favorite-card{min-width:0;border-radius:8px;background:var(--brand-paper);overflow:hidden}.favorite-actions{display:flex;align-items:center;justify-content:space-between;gap:3px;margin:0 10px;padding:6px 0;border-top:1px solid var(--brand-line)}.favorite-status{font-size:14px;color:var(--brand-muted)}.favorite-status.is-available{color:var(--brand-accent-ink)}.saved-page .remove-button{display:flex;align-items:center;gap:4px;min-height:36px;padding:5px 0 5px 4px;background:transparent;font-size:14px;font-weight:400;color:var(--brand-muted)}.favorite-error{margin-top:12px;padding:12px;background:var(--brand-canvas);color:var(--brand-danger);font-size:14px;line-height:1.6;border-radius:8px;overflow-wrap:anywhere}@media(min-width:600px){.saved-page{padding:22px}.favorite-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:360px){.saved-page{padding:14px 10px 24px}.favorite-grid{gap:8px}.favorite-title{font-size:18px}}
</style>