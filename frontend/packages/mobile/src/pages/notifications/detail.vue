<template>
  <view class="page notification-detail-page">
    <view class="notification-navigation"><button class="notification-back" @click="back" aria-label="返回系统通知"><uni-icons type="left" :size="17" color="currentColor"/><text>系统通知</text></button></view>
    <StatePanel v-if="!auth.accessToken" title="登录后查看通知" action-text="去登录" @action="login"/>
    <StatePanel v-else-if="loading" state="loading" title="正在读取通知"/>
    <StatePanel v-else-if="error" state="error" title="这条通知暂时无法查看" :description="error" action-text="重新读取" @action="load"/>
    <article v-else-if="notice" class="notification-article">
      <ArticleHeading :title="notice.title" :category="notificationCategory(notice)" :date="time(notice.createdAt)" :motion-key="notice.id"/>
      <text class="notification-article-body" selectable>{{notice.content}}</text>
      <view v-if="readError" class="notification-read-error" role="alert"><text>{{readError}}</text><button :disabled="marking" :loading="marking" @click="markRead">重试标记已读</button></view>
      <!-- Message context + item information: https://www.ebay.com/help/account/account-getting-started/account-messages?id=4194 -->
      <section v-if="goodsTarget" v-scroll-reveal="{key:'notification-goods:'+notice.id}" class="notification-goods" aria-label="关联商品">
        <text class="notification-goods-heading" role="heading" aria-level="2">关联商品</text>
        <StatePanel v-if="goodsLoading" compact state="loading" title="正在读取商品"/>
        <StatePanel v-else-if="goodsError" compact state="error" title="商品暂时无法查看" :description="goodsError" action-text="重新读取商品" @action="loadGoods"/>
        <template v-else-if="goods">
          <view class="notification-goods-overview">
            <view class="notification-goods-photo">
              <image v-if="goodsImage&&!goodsImageFailed" :key="goodsImage" class="notification-goods-image" :src="media(goodsImage)" mode="aspectFit" :aria-label="goods.title" @error="goodsImageFailed=true"/>
              <view v-else class="notification-goods-image image-unavailable"><uni-icons type="image" :size="32" color="var(--brand-muted)"/><text>{{goodsImage?'图片暂未加载':'暂无商品图片'}}</text><button v-if="goodsImage" class="notification-image-retry" @click="goodsImageFailed=false">重新加载图片</button></view>
            </view>
            <view class="notification-goods-summary">
              <text class="notification-goods-title">{{goods.title}}</text>
              <view class="notification-goods-price-row"><text v-if="goodsPrice" class="notification-goods-price">¥{{goodsPrice}}</text><text v-else class="notification-price-unavailable">价格暂未提供</text><text v-if="goodsStatus" class="notification-goods-status">{{goodsStatus}}</text></view>
              <view v-if="goodsAttributes.length" class="notification-goods-attributes"><view v-for="attribute in goodsAttributes" :key="attribute.label"><text>{{attribute.label}}</text><text>{{attribute.value}}</text></view></view>
              <button class="notification-related notification-full-goods" @click="openTarget"><text>查看完整商品</text><uni-icons type="right" :size="17" color="currentColor"/></button>
            </view>
          </view>
          <view class="notification-goods-description"><text class="notification-description-heading">商品描述</text><text class="notification-description-body" selectable>{{goods.description||'卖家还没有补充描述。'}}</text></view>
        </template>
      </section>
      <view v-if="target&&!target.startsWith('/pages/goods/')" class="notification-article-footer"><button class="notification-related" @click="openTarget"><text>{{notificationActionLabel(notice)}}</text><uni-icons type="right" :size="17" color="currentColor"/></button></view>
    </article>
  </view>
</template>
<script setup>
import ArticleHeading from '../../components/ArticleHeading.vue';
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import {ref,computed,watch,onBeforeUnmount} from 'vue';
import {onLoad,onShow,onHide} from '@dcloudio/uni-app';
import {auth,request,go,time,money,media,statusText} from '../../lib/api';
import {createPageSession,pageAccount} from '../../lib/page-session.mjs';
import {notificationId,notificationTarget,notificationCategory,notificationActionLabel} from '../../lib/notifications.mjs';
import {goodsConditionText,goodsDeliveryText} from '../../lib/goods-labels.mjs';
import StatePanel from '../../components/StatePanel.vue';
const noticeId=ref(''),notice=ref(null),loading=ref(false),error=ref(''),readError=ref(''),marking=ref(false);
const goods=ref(null),goodsLoading=ref(false),goodsError=ref(''),goodsImageFailed=ref(false);
const target=computed(()=>notice.value?notificationTarget(notice.value):'');
const goodsTarget=computed(()=>/^\/pages\/goods\/detail\?id=[1-9]\d{0,18}$/.test(target.value)?target.value:'');
const goodsId=computed(()=>goodsTarget.value?goodsTarget.value.split('id=')[1]:'');
const goodsImage=computed(()=>Array.isArray(goods.value?.images)?goods.value.images.find(value=>typeof value==='string'&&value.trim())||goods.value?.coverImage||'':goods.value?.coverImage||'');
const goodsPrice=computed(()=>{const value=goods.value?.price;return (typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isFinite(Number(value))&&Number(value)>=0?money(value):'';});
const goodsStatus=computed(()=>['APPROVED','LOCKED','PENDING','REJECTED','SOLD','OFFLINE'].includes(goods.value?.status)?statusText(goods.value.status):'');
const goodsAttributes=computed(()=>{
 const item=goods.value;if(!item)return [];
 const delivery=goodsDeliveryText(item.deliveryMethod)||(item.deliveryMethod==='SELF_PICKUP'?'当面交付':item.goodsType==='VIRTUAL'||item.deliveryMethod==='VIRTUAL'?'虚拟交付':'');
 return [{label:'成色',value:goodsConditionText(item.condition)},{label:'分类',value:typeof item.categoryName==='string'?item.categoryName:''},{label:'交付',value:delivery}].filter(item=>item.value);
});
const session=createPageSession(()=>pageAccount(auth));let visible=false,version=0,goodsVersion=0;
function clearGoods(){goodsVersion++;goods.value=null;goodsLoading.value=false;goodsError.value='';goodsImageFailed.value=false;}
function reset(){session.invalidate();version++;notice.value=null;loading.value=false;error.value='';readError.value='';marking.value=false;clearGoods();}
watch(()=>pageAccount(auth),()=>{reset();if(visible&&auth.accessToken)void load();},{flush:'sync'});
function back(){
 const pages=typeof getCurrentPages==='function'?getCurrentPages():[],previous=pages[pages.length-2];
 if(previous?.route==='pages/notifications/index')uni.navigateBack({delta:1,fail:()=>go('/pages/notifications/index')});
 else go('/pages/notifications/index');
}
function login(){go('/pages/auth/index?redirect='+encodeURIComponent('/pages/notifications/detail?id='+noticeId.value));}
async function load(){
 if(!visible||!auth.accessToken)return;
 const current=++version,ticket=session.capture();notice.value=null;readError.value='';error.value='';marking.value=false;clearGoods();
 if(!notificationId(noticeId.value)){error.value='通知链接不完整，请返回系统通知重新打开。';loading.value=false;return;}
 loading.value=true;
 try{
  const value=await request('/notifications/'+encodeURIComponent(noticeId.value));
  if(!visible||current!==version||!session.isCurrent(ticket))return;
  if(notificationId(value?.id)!==noticeId.value||typeof value.title!=='string'||typeof value.content!=='string'||!['UNREAD','READ'].includes(value.status))throw new Error('通知内容未完整返回，请重试');
  notice.value=value;void markRead();void loadGoods();
 }catch(e){if(visible&&current===version&&session.isCurrent(ticket))error.value=e.message||'通知不存在或已删除，请返回通知列表。';}
 finally{if(current===version&&session.isCurrent(ticket))loading.value=false;}
}
async function loadGoods(){
 if(!visible||!auth.accessToken||!goodsId.value||goodsLoading.value)return;
 const id=goodsId.value,current=version,requestVersion=++goodsVersion,ticket=session.capture();goodsLoading.value=true;goodsError.value='';goods.value=null;goodsImageFailed.value=false;
 const currentRequest=()=>visible&&current===version&&requestVersion===goodsVersion&&session.isCurrent(ticket)&&id===goodsId.value;
 try{
  const value=await request('/goods/'+encodeURIComponent(id));
  if(!currentRequest())return;
  if(notificationId(value?.id)!==id||typeof value.title!=='string'||!value.title.trim()||value.description!=null&&typeof value.description!=='string')throw new Error('商品内容未完整返回，请重试');
  goods.value=value;
 }catch(e){if(currentRequest())goodsError.value=e.message||'商品暂时不可见或已删除，请稍后重试。';}
 finally{if(currentRequest())goodsLoading.value=false;}
}
function openTarget(){
 if(!visible||!auth.accessToken||!target.value)return;
 if(target.value.startsWith('/pages/goods/')&&(!goodsTarget.value||!goods.value))return;
 go(target.value);
}
async function markRead(){
 if(!visible||!auth.accessToken||marking.value||notice.value?.status!=='UNREAD')return;
 const current=version,ticket=session.capture(),item=notice.value;marking.value=true;readError.value='';
 try{
  await request('/notifications/mark-read','PUT',[noticeId.value]);
  if(visible&&current===version&&session.isCurrent(ticket)&&notice.value===item)item.status='READ';
 }catch(e){if(visible&&current===version&&session.isCurrent(ticket))readError.value='通知已打开，已读状态暂未同步。';}
 finally{if(current===version&&session.isCurrent(ticket))marking.value=false;}
}
onLoad(options=>{reset();noticeId.value=notificationId(String(options.id||''));});
onShow(()=>{visible=true;void load();});
onHide(()=>{visible=false;session.invalidate();version++;goodsVersion++;loading.value=false;marking.value=false;goodsLoading.value=false;});
onBeforeUnmount(()=>{visible=false;reset();});
</script>
<style scoped>
.page.notification-detail-page{box-sizing:border-box;width:100%;max-width:900px;min-height:calc(100dvh - var(--web-header-height,var(--window-top,44px)));margin:0 auto;padding:24px 28px 72px;background:var(--brand-paper);color:var(--brand-ink)}
.notification-navigation{margin:0 0 30px}.notification-detail-page .notification-back{display:inline-flex;align-items:center;gap:7px;min-height:44px;margin:0;padding:0 8px 0 0;border:0;border-radius:0;background:transparent;color:var(--brand-muted);font-size:15px;line-height:1.5}.notification-back::after,.notification-related::after{border:0}.notification-detail-page button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}
.notification-article{display:block;max-width:720px;margin:0 auto}.notification-article-meta{display:flex;align-items:center;flex-wrap:wrap;gap:10px 18px;color:var(--brand-muted);font-size:14px;line-height:1.6}.notification-category{color:var(--brand-accent-ink);font-weight:550}.notification-article-title{display:block;margin:18px 0 28px;font-size:30px;font-weight:700;letter-spacing:-.02em;line-height:1.45;overflow-wrap:anywhere}.notification-article-body{display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-size:17px;line-height:1.95;color:var(--brand-ink)}
.notification-article-footer{margin-top:44px;padding-top:24px;border-top:1px solid var(--brand-line)}.notification-detail-page .notification-related{display:inline-flex;align-items:center;justify-content:center;gap:24px;min-height:48px;margin:0;padding:10px 20px;border:1px solid var(--brand-line);border-radius:999px;background:var(--brand-paper);color:var(--brand-ink);font-size:16px;font-weight:550;line-height:1.5}
.notification-read-error{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;margin-top:28px;padding:14px 16px;background:var(--brand-canvas);border-radius:8px;color:var(--brand-muted);font-size:14px;line-height:1.65}.notification-detail-page .notification-read-error button{min-height:44px;margin:0;padding:8px 0;background:transparent;color:var(--brand-accent-ink);font-size:14px}
@media(max-width:600px){.page.notification-detail-page{padding:16px 20px 48px}.notification-navigation{margin-bottom:20px}.notification-article-title{font-size:25px;margin-top:16px;margin-bottom:24px}.notification-article-body{font-size:16px;line-height:1.95}.notification-article-footer{margin-top:32px}.notification-article-meta{gap:8px 14px}}

.notification-goods{display:block;margin-top:40px;padding-top:30px;border-top:1px solid var(--brand-line)}.notification-goods-heading{display:block;margin-bottom:22px;font-size:20px;line-height:1.5;font-weight:650}.notification-goods-overview{display:grid;grid-template-columns:minmax(0,320px) minmax(0,1fr);gap:28px;align-items:start}.notification-goods-photo{width:100%;max-width:400px;margin:0 auto;background:var(--brand-canvas);border-radius:8px;overflow:hidden}.notification-goods-image{display:block;width:100%;height:320px;max-height:400px}.image-unavailable{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;color:var(--brand-muted);font-size:14px;line-height:1.6}.notification-detail-page .notification-image-retry{min-height:44px;margin:0;padding:8px 12px;background:transparent;color:var(--brand-accent-ink);font-size:14px}.notification-goods-summary{min-width:0}.notification-goods-title{display:block;font-size:23px;font-weight:650;line-height:1.5;overflow-wrap:anywhere}.notification-goods-price-row{display:flex;align-items:center;flex-wrap:wrap;gap:10px 16px;margin-top:16px}.notification-goods-price{font-size:27px;font-weight:700;line-height:1.4}.notification-price-unavailable,.notification-goods-status{font-size:14px;color:var(--brand-muted);line-height:1.6}.notification-goods-attributes{display:grid;gap:10px;margin:24px 0}.notification-goods-attributes>view{display:grid;grid-template-columns:42px minmax(0,1fr);gap:12px;font-size:15px;line-height:1.7;overflow-wrap:anywhere}.notification-goods-attributes>view>text:first-child{color:var(--brand-muted)}.notification-detail-page .notification-full-goods{margin-top:8px}.notification-goods-description{margin-top:28px}.notification-description-heading{display:block;margin-bottom:12px;font-size:17px;line-height:1.5;font-weight:600}.notification-description-body{display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-size:17px;line-height:1.95}.notification-goods :deep(.state-panel){margin:0;min-height:110px;justify-content:center}
@media(max-width:600px){.notification-goods{margin-top:32px;padding-top:24px}.notification-goods-heading{font-size:19px;margin-bottom:18px}.notification-goods-overview{grid-template-columns:minmax(0,1fr);gap:22px}.notification-goods-image{height:300px}.notification-goods-title{font-size:21px}.notification-goods-attributes{margin:18px 0}.notification-goods-description{margin-top:24px}.notification-description-body{font-size:16px;line-height:1.95}}

</style>
