<template>
  <view :class="['publications-panel',showcase&&'is-showcase']">
    <PageHeader task="listings" v-if="!showcase" title="我的发布"><template #actions><text v-if="auth.accessToken&&!loading&&!error&&page>=0" class="publication-count">{{total}} 件</text>
      <view class="publication-tools"><button v-if="auth.accessToken" class="refresh-publications" :disabled="loading||loadingMore" @click="load" aria-label="刷新我的发布"><uni-icons type="refreshempty" size="15" color="var(--brand-muted)"/><text>刷新</text></button><button v-if="!webPortal&&auth.accessToken&&(goods.length||error)" class="publish-link" @click="go('/pages/publish/index')"><uni-icons type="plusempty" size="15" color="currentColor"/><text>发布闲置</text></button></view></template></PageHeader>
    <StatePanel v-if="!auth.accessToken" title="登录后查看我的发布"  action-text="登录 / 注册" @action="go('/pages/auth/index')"/>
    <template v-else>
      <StatePanel v-if="actionError" compact state="error" title="商品状态未更新" :description="actionError"/>
  <StatePanel v-if="error" state="error" title="我的发布暂时加载失败" :description="error" action-text="重新加载" @action="load"/>
      <StatePanel v-if="loading" state="loading" title="正在加载你的发布"/>
      <slot v-else-if="!error&&!goods.length&&page>=0" name="empty">
        <StatePanel title="还没有发布闲置"  action-text="去发布" @action="go('/pages/publish/index')"/>
      </slot>
      <view v-else-if="goods.length" class="mine-goods-grid">
        <view v-for="item in displayedGoods" :key="item.id" v-scroll-reveal="{key:'my-publication:'+item.id,replay:true,stagger:true}" class="mine-product-entry"><button class="mine-product" role="link" tabindex="0" :aria-label="item.title+'，'+publicationStatus(item.status)+'，查看详情'" @click="openGoods(item)" @keydown.enter.prevent="openGoods(item)">
          <view class="mine-product-cover"><image v-if="(item.images?.[0]||item.coverImage)&&!photoErrors.has(item.images?.[0]||item.coverImage)" class="mine-product-image" aria-hidden="true" :alt="item.title" :src="media(item.images?.[0]||item.coverImage)" mode="aspectFill" lazy-load @error="photoErrors.add(item.images?.[0]||item.coverImage)"/><view v-else class="product-placeholder"><uni-icons type="image" size="32" color="var(--brand-muted)"/><text>{{item.images?.[0]||item.coverImage?'图片暂未加载':'暂无图片'}}</text></view><text v-if="!showcase" :class="['product-status',item.status==='APPROVED'&&'status-selling',item.status==='REJECTED'&&'status-rejected']">{{publicationStatus(item.status)}}</text></view>
          <view class="mine-product-body"><text class="mine-product-title">{{item.title}}</text><view class="mine-product-bottom"><view v-if="validPrice(item.price)" class="mine-product-price"><text>¥</text>{{money(item.price)}}</view><text v-else class="price-unavailable">价格暂未提供</text></view></view>
        </button>
          <view v-if="!showcase&&['APPROVED','OFFLINE'].includes(item.status)" class="listing-actions">
            <button class="edit-listing" role="button" tabindex="0" :disabled="managingId!==null||loading||loadingMore" :aria-label="'编辑商品 '+item.title" @click="editListing(item)" @keydown.enter.space.prevent="editListing(item)">编辑商品</button>
            <button class="availability-action" role="button" tabindex="0" :disabled="managingId!==null||loading||loadingMore" :loading="managingId===item.id" :aria-label="(item.status==='OFFLINE'?'上架':'下架')+item.title" @click="changeAvailability(item)" @keydown.enter.space.prevent="changeAvailability(item)">{{item.status==='OFFLINE'?'重新上架':'下架商品'}}</button>
          </view>
        </view>
      </view>
      <ListPager v-if="!showcase&&!loading&&!error&&goods.length" :count="goods.length" :total="total" :has-more="hasMore" :loading="loadingMore" :error="moreError" @more="loadMore"/>
    </template>
  </view>
</template>
<script setup>
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
import {vScrollReveal} from '../lib/scroll-effects.mjs';
import PageHeader from './PageHeader.vue';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { auth, request, query, go, money, media, statusText } from '../lib/api';
import { pageAccount } from '../lib/page-session.mjs';
import { usePagedList } from '../lib/paged-list.mjs';
import StatePanel from './StatePanel.vue';
import ListPager from './ListPager.vue';
const props=defineProps({active:{type:Boolean,default:true},showcase:{type:Boolean,default:false}});
const account=()=>pageAccount(auth)?JSON.stringify([pageAccount(auth),auth.user?.campusId??'']):'';
const publications=usePagedList({request,path:page=>'/goods/my'+query({page,size:20}),account});
const {items:goods,error,total,page,hasMore,loading,loadingMore,moreError}=publications;
const photoErrors=ref(new Set()),managingId=ref(null),actionError=ref('');
const displayedGoods=computed(()=>props.showcase?goods.value.slice(0,8):goods.value);
let alive=true,activationVersion=0;
function load(){if(!alive||!props.active||!auth.accessToken)return Promise.resolve(false);return publications.reload();}
function loadMore(){if(!alive||!props.active||!auth.accessToken)return Promise.resolve(false);return publications.more();}
function publicationStatus(value){return value==='PENDING'?'历史待处理':value==='REJECTED'?'历史未上架':statusText(value);}
function validPrice(value){return value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=0;}
function editListing(item){if(alive&&props.active&&auth.accessToken&&item.id)go('/pages/publish/index?edit='+encodeURIComponent(item.id));}
function openGoods(item){if(alive&&props.active&&auth.accessToken&&item.id!==null&&item.id!==undefined)go('/pages/goods/detail?id='+encodeURIComponent(item.id));}
async function changeAvailability(item){
 if(!alive||!props.active||!auth.accessToken||props.showcase||managingId.value!==null||loading.value||loadingMore.value||!['APPROVED','OFFLINE'].includes(item?.status))return;
 const version=activationVersion,owner=account();managingId.value=item.id;actionError.value='';
 const current=()=>alive&&props.active&&version===activationVersion&&owner===account();
 try{await request('/goods/'+encodeURIComponent(item.id)+'/'+(item.status==='OFFLINE'?'online':'offline'),'PUT');if(current())await load();}
 catch(error){if(current())actionError.value=error.message||'请稍后重试';}
 finally{if(current())managingId.value=null;}
}
watch([()=>props.active,account],([active,currentAccount],previous)=>{
  const version=++activationVersion;managingId.value=null;actionError.value='';
  if(!previous||currentAccount!==previous[1])photoErrors.value.clear();
  publications.cancel(!previous||currentAccount!==previous[1]||!currentAccount);
  // Wait for login token and profile updates to settle before reading private data.
  if(active&&currentAccount)Promise.resolve().then(()=>{if(alive&&props.active&&version===activationVersion)return load();});
},{immediate:true,flush:'sync'});
onBeforeUnmount(()=>{alive=false;activationVersion++;publications.cancel(true);});
</script>
<style scoped>
.listing-actions{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px}
.listing-actions .edit-listing{display:flex;align-items:center;min-height:44px;margin:0;padding:0;border:0;background:transparent;color:var(--brand-accent);font-size:14px}

.mine-product-entry{min-width:0;display:flex;flex-direction:column}.mine-product-entry>.mine-product{width:100%;flex:1}.publications-panel .availability-action{align-self:flex-end;min-height:44px;padding:8px 14px;margin:4px 0 0;border:1px solid var(--brand-line);border-radius:6px;background:var(--brand-paper);color:var(--brand-ink);font-size:14px}.availability-action:focus-visible{outline:2px solid var(--brand-accent);outline-offset:2px}
.publications-panel{min-width:0}
.publish-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:54px;margin:4px 2px 7px}
.publication-title{display:flex;align-items:baseline;gap:7px;font-size:17px;font-weight:700;white-space:nowrap}
.publication-count{font-size:12px;font-weight:400;color:var(--brand-muted)}
.publication-tools{display:flex;align-items:center;gap:5px}
.publications-panel .publish-link{display:flex;align-items:center;justify-content:center;gap:4px;padding:7px 12px;min-height:40px;margin:0;border-radius:8px;background:var(--brand-accent);font-size:12px;font-weight:600;color:var(--brand-paper);line-height:1.5}
.publications-panel .refresh-publications{display:flex;align-items:center;gap:4px;margin:0;padding:5px 7px;min-height:40px;background:transparent;color:var(--brand-muted);font-size:12px;line-height:1.5;font-weight:400}
.publications-panel button::after{border:none}
.publication-note{display:block;font-size:12px;line-height:1.7;color:var(--brand-muted);margin:0 2px 13px}
.mine-goods-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.mine-product{display:block;width:100%;min-width:0;background:var(--brand-paper);border:0;border-radius:8px;overflow:hidden;cursor:pointer;text-align:left}
.mine-product:focus-visible{outline:2px solid var(--brand-accent);outline-offset:2px}
.mine-product-cover{height:0;padding-bottom:100%;position:relative;background:var(--brand-fill)}
.mine-product-image,.product-placeholder{position:absolute;inset:0;height:100%;width:100%;display:block}
.product-placeholder{display:flex;flex-direction:column;gap:6px;align-items:center;justify-content:center;font-size:11px;color:var(--brand-muted)}
.product-status{position:absolute;bottom:8px;left:8px;max-width:calc(100% - 16px);padding:3px 7px;background:rgba(255, 255, 255, 0.96);color:var(--brand-muted);font-size:11px;line-height:1.5;border-radius:5px}
.status-selling{background:var(--brand-fill);color:var(--brand-accent-ink)}.status-rejected{background:var(--brand-fill);color:var(--brand-danger)}
.mine-product-body{padding:10px}
.mine-product-title{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:40px;font-size:14px;font-weight:500;line-height:20px;word-break:break-word}
.mine-product-bottom{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px}
.mine-product-price{font-size:21px;font-weight:750;color:var(--brand-ink);line-height:1.2;font-variant-numeric:tabular-nums}
.mine-product-price text{font-size:12px;margin-right:1px}.price-unavailable{font-size:12px;color:var(--brand-muted)}
@media(min-width:768px){.mine-goods-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.mine-product-body{padding:12px}}
@media(min-width:1024px){.mine-goods-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:360px){.mine-product-body{padding:9px}.mine-product-title{font-size:13px}.publication-title{font-size:16px}.publication-tools{gap:0}.publications-panel .publish-link{padding:7px 9px}.publications-panel .refresh-publications{padding:5px}.publication-count{font-size:11px}}
.is-showcase .mine-goods-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:24px 20px}.is-showcase .mine-product{padding:0;border-radius:0;background:transparent}.is-showcase .mine-product-cover{border-radius:4px}.is-showcase .product-placeholder{font-size:14px}.is-showcase .mine-product-body{padding:12px 0 0}.is-showcase .mine-product-title{font-size:15px;line-height:1.5;min-height:0;-webkit-line-clamp:1;font-weight:500}.is-showcase .mine-product-bottom{margin-top:6px}.is-showcase .mine-product-price{font-size:17px;font-weight:700}.is-showcase .mine-product-bottom :deep(.uni-icons){display:none}.is-showcase .state-panel{border:0;border-radius:0;box-shadow:none}.is-showcase .mine-product-image{transition:transform .24s ease}@media(hover:hover){.is-showcase .mine-product:hover .mine-product-image{transform:scale(1.04)}}@media(max-width:767px){.is-showcase .mine-goods-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 14px}.is-showcase .mine-product-title{font-size:14px}.is-showcase .mine-product-price{font-size:16px}}@media(prefers-reduced-motion:reduce){.is-showcase .mine-product-image{transition:none!important;transform:none!important}}
</style>
