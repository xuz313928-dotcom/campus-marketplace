<template>
  <view class="page customer-page recent-page">
    <PageHeader task="history" title="浏览足迹"><template #actions><button class="clear-button" :disabled="clearing||loading||!items.length" @click="clearHistory"><uni-icons type="trash" size="17" color="var(--brand-muted)"/><text>{{clearing?'处理中':'清空足迹'}}</text></button></template></PageHeader>
    <view v-if="!auth.accessToken" class="history-state"><StatePanel title="登录后查看浏览足迹" action-text="去登录" @action="go('/pages/auth/index')"/></view>
    <template v-else>
      <view class="history-summary"><text>最近 {{items.length}} 件</text><button class="refresh-button" :disabled="loading||clearing" @click="load"><uni-icons type="refreshempty" size="15" color="var(--brand-muted)"/><text>刷新</text></button></view>
      <StatePanel v-if="loading" state="loading" title="正在找回浏览记录"/>
      <StatePanel v-else-if="error" state="error" title="足迹暂未加载" :description="error" action-text="重新加载" @action="load"/>
      <StatePanel v-else-if="!items.length" title="还没有浏览足迹"  action-text="去逛集市" @action="go(webPortal?'/pages/search/index':'/pages/home/index')"/>
      <template v-else>
        <text v-if="actionError" class="history-error" role="alert">{{actionError}}</text>
        <view class="history-grid"><view v-for="item in items" :key="item.id" class="history-item"><GoodsCard compact :goods="item" :viewer-id="auth.user?.id" @select="openGoods"/><view v-if="item.status!=='APPROVED'" class="history-status"><StatusPill :text="statusText(item.status)" :tone="item.status==='APPROVED'?'success':'neutral'"/></view></view></view>
      </template>
    </template>
  </view>
</template>
<script setup>
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
import PageHeader from '../../components/PageHeader.vue';
import { ref, watch, onBeforeUnmount } from 'vue';
import { onShow, onHide } from '@dcloudio/uni-app';
import { auth, request, go, confirm, notify, statusText } from '../../lib/api';
import { createPageSession, pageAccount } from '../../lib/page-session.mjs';
import StatePanel from '../../components/StatePanel.vue';
import GoodsCard from '../../components/GoodsCard.vue';
import StatusPill from '../../components/StatusPill.vue';
const items=ref([]),loading=ref(false),clearing=ref(false),error=ref(''),actionError=ref('');
const account=()=>pageAccount(auth)+':'+String(auth.user?.campusId??'');
const session=createPageSession(account);let readVersion=0;
function reset(){session.invalidate();readVersion++;items.value=[];loading.value=false;clearing.value=false;error.value='';actionError.value='';}
watch(account,reset,{flush:'sync'});
function validId(value){return typeof value==='number'?Number.isSafeInteger(value)&&value>0:typeof value==='string'&&/^[1-9]\d*$/.test(value);}
function normalizeRows(value){
  if(!Array.isArray(value)||value.length>50||value.some(row=>!row||typeof row!=='object'||!validId(row.id)||typeof row.title!=='string'))throw Error('浏览记录响应异常，请重试');
  const seen=new Set();return value.filter(row=>{const id=String(row.id);if(seen.has(id))return false;seen.add(id);return true;});
}
async function load(){
  if(clearing.value)return;
  if(!auth.accessToken){reset();return;}
  const ticket=session.capture(),version=++readVersion;const current=()=>session.isCurrent(ticket)&&version===readVersion;
  loading.value=true;items.value=[];error.value='';
  try{const result=await request('/goods/view-history?limit=50');if(!current())return;items.value=normalizeRows(result);}
  catch(cause){if(current())error.value=cause?.message||'浏览记录暂时无法读取，请重试';}
  finally{if(current())loading.value=false;}
}
function openGoods(item){if(auth.accessToken&&validId(item?.id))go('/pages/goods/detail?id='+item.id);}
async function clearHistory(){
  if(clearing.value||loading.value||!auth.accessToken||!items.value.length)return;
  const ticket=session.capture();clearing.value=true;actionError.value='';readVersion++;
  try{
    const agreed=await confirm('清空浏览足迹','将清空当前账号的浏览记录，清空后无法恢复。是否继续？');
    if(!agreed||!session.isCurrent(ticket))return;
    await request('/goods/view-history','DELETE');
    if(!session.isCurrent(ticket))return;
    items.value=[];notify('浏览足迹已清空');
  }catch(cause){if(session.isCurrent(ticket))actionError.value=cause?.message||'未能清空足迹，请刷新后重试';}
  finally{if(session.isCurrent(ticket))clearing.value=false;}
}
function leave(){session.invalidate();readVersion++;loading.value=false;clearing.value=false;}
onShow(load);onHide(leave);onBeforeUnmount(leave);
</script>
<style scoped>
.recent-page{max-width:760px;margin:0 auto;padding:16px 14px 30px;background:var(--brand-canvas)}.history-header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:4px 2px 17px}.history-title{display:block;font-size:23px;font-weight:750;color:var(--brand-ink);line-height:1.4}.history-note{display:block;margin-top:5px;font-size:14px;color:var(--brand-muted)}.recent-page .clear-button,.recent-page .refresh-button{display:flex;align-items:center;justify-content:center;gap:4px;min-height:40px;flex-shrink:0;padding:7px 2px 7px 8px;background:transparent;font-size:14px;font-weight:400;color:var(--brand-muted)}.history-summary{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:14px;color:var(--brand-muted)}.history-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.history-item{min-width:0;position:relative;background:var(--brand-paper);border-radius:8px;overflow:hidden}.history-status{padding:0 10px 10px}.history-footer{display:block;text-align:center;padding:24px 8px 0;color:var(--brand-muted);font-size:14px;line-height:1.6}.history-error{display:block;background:var(--brand-canvas);color:var(--brand-danger);font-size:14px;padding:10px 12px;border-radius:8px;margin-bottom:12px}.recent-page button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:2px}@media(min-width:600px){.recent-page{padding:20px 22px 34px}.history-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:360px){.recent-page{padding-left:10px;padding-right:10px}.history-grid{gap:9px}.history-title{font-size:21px}.history-note{font-size:14px}}
</style>
