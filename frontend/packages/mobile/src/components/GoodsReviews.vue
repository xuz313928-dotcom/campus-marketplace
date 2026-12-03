<template>
  <view :class="['goods-reviews',compact&&'is-compact']">
    <button v-if="compact" class="review-heading review-heading-link" role="button" tabindex="0" aria-label="查看全部交易评价" @click="openReviews" @keydown.enter.space.prevent="openReviews"><view><text class="review-title">交易评价</text><text v-if="summary" class="review-count">({{ summary.totalCount }})</text></view><view class="review-all"><text>查看全部</text><uni-icons type="right" size="16" color="currentColor"/></view></button>
    <view v-else class="review-heading"><view><text class="review-title" role="heading" aria-level="1">商品评价</text><text v-if="summary" class="review-count">{{ summary.totalCount }} 条</text></view><text v-if="summary?.averageRating!=null" class="review-average">{{ Number(summary.averageRating).toFixed(1) }} <text>/ 5 分</text></text></view>
    
    <view v-if="!compact&&summary?.totalCount" class="review-sources"><text>线上购买 {{ summary.onlineCount }}</text><text>线下见面 {{ summary.meetupCount }}</text></view>
    <view v-if="!compact&&(opportunities.length||opportunitiesLoading||opportunitiesError)" class="review-entry">
      <view><uni-icons type="compose" size="18" color="var(--brand-accent-ink)"/><text>我的交易评价</text></view>
      <button v-if="!auth.accessToken" class="entry-button" @click="go('/pages/auth/index')">登录查看</button>
      <text v-else-if="opportunitiesLoading" class="entry-note">正在查找交易…</text>
      <button v-else-if="opportunitiesError" class="entry-button" @click="loadOpportunities">重新加载</button>
      <text v-else-if="!opportunities.length" class="entry-note">暂无这件宝贝的交易记录</text>
    </view>
    <text v-if="opportunitiesError" class="review-error" role="alert">{{ opportunitiesError }}</text>
    <button v-for="entry in opportunities" :key="entry.source+':'+entry.id" class="transaction-entry" @click="openTransaction(entry)">
      <view class="transaction-copy"><text>{{ entry.source==='ONLINE'?'线上订单':'线下预约' }} · {{ entry.role==='SELLER'?'我卖出的':'我买到的' }}</text><text class="entry-note">{{ statusText(entry.status) }}<template v-if="entry.canReview && entry.reviewDeadline"> · {{ time(entry.reviewDeadline) }} 前可评价</template></text></view>
      <text :class="['transaction-action',{'can-review':entry.canReview}]">{{ entry.canReview?'去评价':entry.hasReviewed?'查看评价':'查看交易' }}</text><uni-icons type="right" size="13" color="var(--brand-muted)"/>
    </button>
    <StatePanel v-if="loading && !rows.length" compact state="loading" title="正在加载公开评价"/>
    <StatePanel v-else-if="error && !rows.length" compact state="error" title="评价暂时加载失败" :description="error" action-text="重新加载" @action="reload"/>
    <view v-else-if="!rows.length" v-scroll-reveal="{key:'goods-reviews-empty:'+goodsId,replay:true}" class="review-empty"><uni-icons type="chatbubble" :size="compact?20:36" color="var(--brand-muted)"/><text>{{compact?'还没有同学评价这件商品':'暂无商品评价'}}</text></view>
    <view v-for="entry in displayedRows" :key="entry.id" v-scroll-reveal="{key:'goods-review:'+goodsId+':'+entry.id,replay:true,stagger:true}" class="review-item">
      <view class="review-author"><view class="review-avatar"><image v-if="entry.reviewerAvatar&&!avatarFailed[entry.id]" :src="media(entry.reviewerAvatar)" mode="aspectFill" @error="avatarFailed[entry.id]=true"/><uni-icons v-else type="person-filled" size="21" color="var(--brand-accent-ink)"/></view><view class="author-copy"><text>{{ entry.anonymous?'匿名用户':entry.reviewerName||'交易用户' }}</text><text class="entry-note">{{ entry.reviewerRole==='SELLER'?'卖家评价买家':'买家评价卖家' }} · {{ time(entry.createdAt) }}</text></view><text class="review-source">{{ entry.source==='ONLINE'?'线上':'线下' }}</text></view>
      <uni-rate :value="entry.rating" readonly :size="15" :margin="3" active-color="var(--brand-accent-ink)"/>
      <text class="review-body">{{ entry.textHidden?'该评价文字已隐藏':entry.content||'对方仅提交了评分' }}</text>
      <view v-if="entry.tags?.length" class="review-tags"><text v-for="tag in entry.tags" :key="tag">{{ tag }}</text></view>
      <view v-if="entry.images?.length" class="review-images"><button v-for="url in entry.images" :key="url" aria-label="查看评价图片" @click="preview(entry,url)"><image :src="media(url)" mode="aspectFill"/></button></view>
    </view>
    <text v-if="compact&&error&&rows.length" class="review-error" role="alert">{{ error }}</text>
    <ListPager v-if="!compact&&rows.length" :count="rows.length" :total="summary?.totalCount" :has-more="!last" :loading="loading" :error="error" @more="loadMore"/>
  </view>
</template>
<script setup>
import {vScrollReveal} from '../lib/scroll-effects.mjs';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { auth, request, go, media, time, statusText } from '../lib/api';
import { pageAccount } from '../lib/page-session.mjs';
import StatePanel from './StatePanel.vue';
import ListPager from './ListPager.vue';
const props=defineProps({goodsId:{type:[String,Number],required:true},active:{type:Boolean,default:true},refreshKey:{type:Number,default:0},compact:{type:Boolean,default:false}});
const rows=ref([]),summary=ref(null),loading=ref(false),error=ref(''),last=ref(true),page=ref(-1),avatarFailed=ref({});
const displayedRows=computed(()=>props.compact?rows.value.slice(0,2):rows.value);
const opportunities=ref([]),opportunitiesLoading=ref(false),opportunitiesError=ref('');
let generation=0,opportunityVersion=0;
function reset(){generation++;opportunityVersion++;rows.value=[];summary.value=null;loading.value=false;error.value='';last.value=true;page.value=-1;avatarFailed.value={};opportunities.value=[];opportunitiesLoading.value=false;opportunitiesError.value='';}
function capture(){const version=generation,account=pageAccount(auth),id=String(props.goodsId);return {id,current:()=>props.active&&generation===version&&pageAccount(auth)===account&&String(props.goodsId)===id};}
async function loadPage(next){
  if(!props.active||!props.goodsId||loading.value)return;
  const task=capture();loading.value=true;error.value='';
  try{
    const result=await request('/goods/'+encodeURIComponent(task.id)+'/public-reviews?page='+next+'&size='+(props.compact?2:10));
    if(!task.current())return;
    if(!Array.isArray(result?.content)||!result.summary)throw new Error('评价响应异常，请稍后重试');
    const merged=next===0?result.content:[...rows.value,...result.content];
    rows.value=merged.filter((row,index,list)=>list.findIndex(item=>item.id===row.id)===index);
    summary.value=result.summary;page.value=next;last.value=result.last===true;
  }catch(e){if(task.current())error.value=e.message||'评价加载失败';}
  finally{if(task.current())loading.value=false;}
}
async function loadOpportunities(){
  if(!props.active||!props.goodsId||props.compact||!auth.accessToken||opportunitiesLoading.value)return;
  const task=capture(),version=++opportunityVersion;opportunitiesLoading.value=true;opportunitiesError.value='';
  try{
    const result=await request('/goods/'+encodeURIComponent(task.id)+'/review-opportunities');
    if(!task.current()||version!==opportunityVersion)return;
    if(!Array.isArray(result))throw new Error('交易记录响应异常，请稍后重试');
    opportunities.value=result;
  }catch(e){if(task.current()&&version===opportunityVersion)opportunitiesError.value=e.message||'交易记录加载失败';}
  finally{if(task.current()&&version===opportunityVersion)opportunitiesLoading.value=false;}
}
function reload(){if(!props.active)return;reset();void loadPage(0);void loadOpportunities();}
function loadMore(){if(!loading.value)void loadPage(page.value+1);}
function openReviews(){if(props.active&&/^[1-9]\d*$/.test(String(props.goodsId)))go('/pages/goods/reviews?goodsId='+encodeURIComponent(props.goodsId));}
function openTransaction(entry){
  if(!props.active||!auth.accessToken||!opportunities.value.includes(entry)||!entry.id)return;
  if(entry.source==='ONLINE')go('/pages/orders/detail?orderNo='+encodeURIComponent(entry.id));
  else if(entry.source==='MEETUP')go('/pages/reservations/detail?id='+encodeURIComponent(entry.id));
}
function preview(entry,url){uni.previewImage({current:media(url),urls:entry.images.map(media)});}
watch(()=>[String(props.goodsId),props.active,props.refreshKey,pageAccount(auth)],()=>{reset();if(props.active&&props.goodsId){void loadPage(0);void loadOpportunities();}},{immediate:true,flush:'sync'});
onBeforeUnmount(reset);
</script>
<style scoped>
.goods-reviews{color:var(--brand-ink)}.review-heading{display:flex;align-items:center;justify-content:space-between;gap:10px}.review-title{font-size:17px;font-weight:700}.review-count{font-size:12px;color:var(--brand-muted);margin-left:8px}.review-average{font-size:24px;font-weight:700;color:var(--brand-accent-ink)}.review-average text{font-size:12px;font-weight:400;color:var(--brand-muted)}.review-sources,.review-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.review-sources text,.review-tags text{padding:4px 9px;background:var(--brand-fill);color:var(--brand-accent-ink);font-size:11px;border-radius:5px}.review-entry{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:16px 0 4px;padding:12px;background:var(--brand-canvas);border-radius:10px}.review-entry>view{display:flex;gap:5px;align-items:center;font-size:13px;font-weight:600}.entry-note{display:block;color:var(--brand-muted);font-size:11px;font-weight:400;line-height:1.6}.goods-reviews .entry-button{min-height:30px;padding:5px 12px;background:var(--brand-accent);color:var(--brand-paper);font-size:12px;border-radius:20px;margin:0;line-height:1.5}.goods-reviews .transaction-entry{display:flex;gap:8px;align-items:center;width:100%;text-align:left;background:transparent;border-radius:0;padding:12px 0;border-bottom:1px solid var(--brand-line);min-height:54px;line-height:1.6}.transaction-copy{flex:1;min-width:0;font-size:12px;color:var(--brand-muted)}.transaction-copy>text{display:block}.transaction-action{font-size:12px;color:var(--brand-muted);flex-shrink:0}.transaction-action.can-review{color:var(--brand-accent-ink);font-weight:700}.review-empty{display:flex;flex-direction:column;align-items:center;gap:9px;padding:26px 12px 18px;text-align:center;font-size:13px;color:var(--brand-muted)}.review-item{padding:18px 0;border-top:1px solid var(--brand-line);margin-top:12px}.review-author{display:flex;align-items:center;gap:9px;margin-bottom:10px}.review-avatar{width:32px;height:32px;border-radius:50%;background:var(--brand-fill);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0}.review-avatar image{width:100%;height:100%}.author-copy{flex:1;min-width:0;font-size:13px}.author-copy>text:first-child{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.review-source{font-size:10px;color:var(--brand-muted);padding:2px 5px;border:1px solid var(--brand-line);border-radius:4px}.review-body{display:block;margin-top:9px;font-size:14px;line-height:1.75;white-space:pre-wrap;word-break:break-word}.review-images{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}.goods-reviews .review-images button{width:74px;height:74px;padding:0;border-radius:7px;background:var(--brand-canvas);overflow:hidden}.review-images image{width:100%;height:100%}.review-error{display:block;font-size:12px;color:var(--brand-danger);line-height:1.6;margin:10px 0}
.goods-reviews.is-compact .review-title{font-size:20px;font-weight:700}
.is-compact .review-count{font-size:15px}
.is-compact .review-average{font-size:20px;color:var(--brand-ink)}
.is-compact .review-empty{flex-direction:row;align-items:center;justify-content:flex-start;gap:10px;margin-top:12px;padding:16px 18px;background:var(--brand-canvas);border-radius:8px;text-align:left;color:var(--brand-muted);font-size:15px}
.is-compact .review-entry{margin:10px 0 0;padding:9px 0;border-top:1px solid var(--brand-line);background:transparent;border-radius:0}
.is-compact .review-entry>view{font-size:12px;font-weight:500}
.is-compact .review-sources text,.is-compact .review-tags text{background:var(--brand-fill);color:var(--brand-muted);border-radius:2px;padding:2px 6px}
.is-compact .review-body{font-size:13px}
.goods-reviews .review-heading-link{display:flex;width:100%;min-height:48px;margin:0;padding:0;border:0;border-radius:0;background:transparent;color:var(--brand-ink);text-align:left;line-height:1.5;cursor:pointer}.review-heading-link::after{border:0}.review-heading-link:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}.review-heading-link>view:first-child{display:flex;align-items:baseline;gap:4px;min-width:0}.review-all{display:flex;align-items:center;gap:7px;color:var(--brand-muted);font-size:15px;white-space:nowrap}.review-heading-link:hover .review-all{color:var(--brand-accent-ink)}
</style>
