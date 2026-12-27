<template>
  <view ref="detailRoot" class="page with-actions goods-page">
    <view v-if="webPortal" class="detail-navigation">
      <button class="market-link" role="button" tabindex="0" aria-label="返回上一页" @click="back" @keydown.enter.space.prevent="back"><text>返回</text></button>
    </view>
    <view v-if="webPortal && loading && !goods" class="detail-columns product-preview" role="status" aria-label="正在加载商品">
      <view class="photo-column">
        <view class="preview-frame" :class="{'paper-surface':!previewCard?.cover}">
          <image v-if="previewCard?.cover" :src="media(previewCard.cover)" mode="aspectFit"/>
        </view>
      </view>
      <view class="information-column">
        <view class="product-panel">
          <view class="preview-seller paper-surface"/>
          <text v-if="previewCard" class="goods-title">{{previewCard.title}}</text>
          <view v-else class="preview-title paper-surface"/>
          <view class="preview-price paper-surface"/>
        </view>
      </view>
    </view>
    <StatePanel v-else-if="loading && !goods" state="loading" title="正在加载宝贝" />
    <StatePanel v-if="error" state="error" title="商品暂时加载失败" :description="error" action-text="重新加载" @action="load" />
    <template v-if="goods">
      <view id="goods-overview" class="detail-columns">
        <view class="photo-column" :style="{'--photo-ratio':photoRatio}">
          <view v-scroll-reveal="!webPortal&&{key:'goods-photo:'+id,kind:'image',intro:true}" class="photo-stage">
            <view class="scroll-image-surface"><swiper v-if="images.length" class="goods-hero" :current="photoIndex" :circular="images.length>1" @change="photoIndex=$event.detail.current">
              <swiper-item v-for="(url,index) in images" :key="url">
                <image v-if="!failedPhotos[url]" :class="{'photo-ready':webPortal&&photoRatios[url]}" :src="sampleCover||photoSource(url)" mode="aspectFit" :aria-label="sampleCover?'陈列示例，点击查看原图':'商品图片 '+(index+1)+'，点击查看大图'" @load="photoLoaded(url,$event)" @click="preview(url)" @error="photoError(url)" />
                <view v-else class="image-empty"><uni-icons type="image" size="42" color="var(--brand-muted)"/><text>图片暂时加载失败</text><button class="image-retry" @click="failedPhotos[url]=false">重新加载</button></view>
              </swiper-item>
            </swiper>
            <view v-else class="goods-hero image-empty"><uni-icons type="image" size="44" color="var(--brand-muted)"/><text>卖家暂未上传图片</text></view></view>
            <text v-if="sampleCover" class="display-sample">陈列示例</text>
            <GalleryNavigation :index="photoIndex" :count="images.length" @change="photoIndex=$event"/>
          </view>
          <view v-if="images.length>1" class="photo-footer">
            <scroll-view v-if="images.length>1" class="photo-thumbnails" scroll-x :show-scrollbar="false">
              <view class="thumbnail-rail">
                <button v-for="(url,index) in images" :key="url" :class="['photo-thumbnail',photoIndex===index&&'selected']" role="button" tabindex="0" :aria-label="'查看第 '+(index+1)+' 张商品图片'" :aria-pressed="photoIndex===index" @click="photoIndex=index" @keydown.enter.space.prevent="photoIndex=index"><image :src="media(url)" mode="aspectFill"/></button>
              </view>
            </scroll-view>
            <text v-if="images.length>1" class="photo-counter" aria-live="polite">{{photoIndex+1}} / {{images.length}}</text>
          </view>
        </view>

        <view class="information-column">
          <view class="product-panel">
          <view v-scroll-reveal="!webPortal&&{key:'goods-seller:'+id,replay:true}" class="seller-card">
            <view class="seller-avatar"><image v-if="goods.seller?.avatar&&!sellerAvatarFailed" :src="media(goods.seller.avatar)" mode="aspectFill" @error="sellerAvatarFailed=true"/><text v-else>{{sellerName.slice(0,1).toUpperCase()}}</text></view>
            <view class="seller-copy"><text class="seller-name">{{sellerName}}</text><view class="seller-credit"><uni-icons type="medal" size="14" color="var(--brand-muted)"/><text>{{sellerScore===null?'信用信息暂不可用':'履约信用 '+sellerScore+' / 100'}}</text></view></view>
          </view>
          <view v-scroll-reveal="!webPortal&&{key:'goods-summary:'+id,replay:true}" class="goods-summary">
            <text class="goods-title" role="heading" aria-level="1">{{displayTitle}}</text>
            <view class="price-line"><view class="price-group"><view class="goods-price"><text class="currency">¥</text><text>{{money(goods.price)}}</text></view><text v-if="Number(goods.originalPrice)>Number(goods.price)" class="original-price">原价 ¥{{money(goods.originalPrice)}}</text></view><text :class="['goods-availability',goods.status==='APPROVED'&&'is-available']">{{statusText(goods.status)}}</text></view>
            <view v-if="conditionLabel||goods.categoryName||deliveryLabel" class="goods-attributes"><view v-if="conditionLabel"><text>成色</text><text>{{conditionLabel}}</text></view><view v-if="goods.categoryName"><text>分类</text><text>{{goods.categoryName}}</text></view><view v-if="deliveryLabel"><text>交付</text><text>{{deliveryLabel}}</text></view></view>
            <view v-if="visibleTags.length" class="summary-tags"><text v-for="tag in visibleTags" :key="tag.id" class="category-tag">{{tag.name}}</text></view>
          </view>
          <view v-if="actionError&&!reserveOpen" class="error action-error">{{actionError}}</view>
          <view class="fixed-actions goods-actions">
            <view v-if="!isOwner&&goods.status==='APPROVED'" class="goods-actions-inner">
              <button class="tool-button" :disabled="favoriteBusy||(!favorited&&goods.status!=='APPROVED')" :aria-label="favorited?'取消收藏':'收藏商品'" role="button" tabindex="0" @click="favorite" @keydown.enter.prevent="favorite" @keydown.space.prevent="favorite"><uni-icons :type="favorited?'heart-filled':'heart'" size="23" :color="favorited?'var(--brand-accent-ink)':'var(--brand-ink)'"/><text>{{favorited?'已收藏':'收藏'}}</text></button>
              <button class="tool-button" :disabled="!sellerId" role="button" tabindex="0" @click="contact" @keydown.enter.prevent="contact" @keydown.space.prevent="contact"><uni-icons type="chatbubble" size="23" color="var(--brand-ink)"/><text>聊一聊</text></button>
              <button class="reserve-action-button" :class="{'meetup-primary':goods.onlinePurchaseAvailable===false}" :disabled="busy||loading||!!error||!sellerId" role="button" tabindex="0" @click="openReserve" @keydown.enter.prevent="openReserve" @keydown.space.prevent="openReserve">预约见面</button>
              <button v-if="goods.onlinePurchaseAvailable!==false" class="purchase-action-button" :loading="busy&&!reserveOpen" :disabled="busy||loading||!!error||!sellerId" role="button" tabindex="0" @click="buy" @keydown.enter.prevent="buy" @keydown.space.prevent="buy"><text>立即购买</text></button>
            </view>
            <view v-else-if="isOwner" class="goods-actions-secondary owner-actions"><button class="reserve-action-button" role="button" tabindex="0" @click="go('/pages/mine/publications')" @keydown.enter.prevent="go('/pages/mine/publications')" @keydown.space.prevent="go('/pages/mine/publications')">我的发布</button><button class="purchase-action-button" role="button" tabindex="0" @click="go('/pages/messages/index')" @keydown.enter.prevent="go('/pages/messages/index')" @keydown.space.prevent="go('/pages/messages/index')"><uni-icons type="chatbubble" size="18" color="var(--brand-ink)"/><text>查看买家消息</text></button></view>
            <view v-else class="goods-actions-secondary"><button class="tool-button" :disabled="favoriteBusy||!favorited" :aria-label="favorited?'取消收藏':'收藏商品'" role="button" tabindex="0" @click="favorite" @keydown.enter.prevent="favorite" @keydown.space.prevent="favorite"><uni-icons :type="favorited?'heart-filled':'heart'" size="23" :color="favorited?'var(--brand-accent-ink)':'var(--brand-ink)'"/><text>{{favorited?'已收藏':'收藏'}}</text></button><button class="reserve-action-button" :disabled="!sellerId" role="button" tabindex="0" @click="contact" @keydown.enter.prevent="contact" @keydown.space.prevent="contact"><uni-icons type="chatbubble" size="18" color="var(--brand-accent-ink)"/><text>聊一聊</text></button><button class="unavailable-action-button" role="button" tabindex="0" @click="scrollToSection('#goods-reviews')" @keydown.enter.space.prevent="scrollToSection('#goods-reviews')"><text>{{statusText(goods.status)}}</text><text class="purchase-price">查看交易评价</text></button></view>
          </view>
          </view>
        </view>
      </view>
      <view class="goods-reading">
        <view id="goods-description" class="detail-section description-section">
          <text v-scroll-reveal="{key:'goods-description-heading:'+id,replay:true}" class="section-heading" role="heading" aria-level="2">商品描述</text>
          <view class="safe-text goods-description">{{goods.description||(isOwner?'还没有填写商品描述。':'卖家还没有补充描述。')}}</view>
          <view v-if="goods.viewCount!=null||goods.createdAt" v-scroll-reveal="{key:'goods-meta:'+id,replay:true}" class="goods-meta"><text v-if="goods.viewCount!=null">{{goods.viewCount}} 次浏览</text><text v-if="goods.createdAt">{{time(goods.createdAt)}} 发布</text></view>
        </view>
        <view v-if="images.length>1" class="detail-section detail-photos" aria-label="商品图片">
          <text class="section-heading" role="heading" aria-level="2">商品图片</text>
          <view v-for="(url,index) in images.slice(1)" :key="index" class="detail-photo">
            <image v-if="!failedPhotos[url]" :src="media(url)" mode="widthFix" lazy-load :aria-label="'商品图片 '+(index+2)+'，点击查看大图'" role="button" tabindex="0" @click="preview(url)" @keydown.enter.space.prevent="preview(url)" @error="failedPhotos[url]=true"/>
            <button v-else class="detail-photo-retry" role="button" tabindex="0" @click="failedPhotos[url]=false" @keydown.enter.space.prevent="failedPhotos[url]=false"><uni-icons type="image" size="24" color="var(--brand-muted)"/><text>图片加载失败，点击重试</text></button>
          </view>
        </view>
        <view id="goods-trade" class="detail-section trade-section">
          <text class="section-heading" role="heading" aria-level="2">交易服务</text>
          <view v-if="goods.goodsType==='VIRTUAL'" class="trade-methods">
            <view v-if="goods.goodsType==='VIRTUAL'" class="trade-method"><view class="method-icon"><uni-icons type="paperclip" size="22" color="var(--brand-accent-ink)"/></view><view class="method-copy"><text>虚拟交付</text><text>{{virtualDeliveryHint}}</text></view></view>
          </view>
          <view class="service-section"><RiskAdvisory :goods-id="id" compact :show-assistant="false"/><SupportEntry :goods-id="id" compact/></view>
        </view>
      <view v-if="reserveOpen" id="reservation-form" class="detail-section reservation-form">
        <view class="section-heading-row"><view><text class="section-heading">约个时间见面</text></view><button class="collapse-button" :disabled="busy" aria-label="收起预约表单" @click="closeReserve"><uni-icons type="closeempty" size="21" color="var(--brand-muted)"/></button></view>
        <text class="form-label">见面地点</text><uni-easyinput primary-color="var(--brand-accent)" :model-value="place" prefix-icon="location" :disabled="busy" :maxlength="80" placeholder="例如：图书馆正门" @update:modelValue="editMeetupPlace"/>
        <MeetupLocationPicker :key="locationPickerKey" :model-value="meetupLocation" :disabled="busy" @update:modelValue="locationPickerHandlers.update" @native-picking="locationPickerHandlers.native"/>
        
        <text class="form-label">见面时间</text><view class="date-pickers"><picker mode="date" :disabled="busy" :value="date" :start="today" @change="date=$event.detail.value"><view class="picker-field"><uni-icons type="calendar" size="18" color="var(--brand-muted)"/><text>{{date||'选择日期'}}</text></view></picker><picker mode="time" :disabled="busy" :value="clock" @change="clock=$event.detail.value"><view class="picker-field"><uni-icons type="flag" size="17" color="var(--brand-muted)"/><text>{{clock||'选择时间'}}</text></view></picker></view>
        
        <view v-if="actionError" class="error mt">{{actionError}}</view><view class="form-actions"><button class="reserve-cancel-button" :disabled="busy" @click="closeReserve">再想想</button><button class="reserve-submit-button" :loading="busy" :disabled="busy||loading||!!error||!sellerId" @click="reserve">发送预约</button></view>
      </view>
      <view id="goods-reviews" class="detail-section review-section"><GoodsReviews :goods-id="id" :active="pageVisible" :refresh-key="reviewRefresh" compact/></view>
      <view id="goods-similar" class="similar-section"><SimilarGoods :goods-id="id" :active="pageVisible" :refresh-key="reviewRefresh"/></view>
      <view v-if="!sellerId" class="notice seller-missing">卖家信息暂未返回，请刷新商品后再发起交易。</view>
      </view>
      <!-- #ifdef H5 -->
      <OrderConfirmation ref="checkout" :image="images[0]?media(images[0]):''" :seller="sellerName"
        :title="displayTitle" :amount="money(goods.price)" :virtual="goods.goodsType==='VIRTUAL'"/>
      <!-- #endif -->
    </template>
  </view>
</template>
<script setup>
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import {goodsConditionText,goodsDeliveryText} from '../../lib/goods-labels.mjs';
import SupportEntry from '../../components/SupportEntry.vue';
import { ref, computed, nextTick, watch, onBeforeUnmount } from 'vue';
import { onLoad, onShow, onHide } from '@dcloudio/uni-app';
import StatePanel from '../../components/StatePanel.vue';
import GalleryNavigation from '../../components/GalleryNavigation.vue';
// #ifdef H5
import OrderConfirmation from '../../components/OrderConfirmation.vue';
// #endif
import RiskAdvisory from '../../components/RiskAdvisory.vue';
import MeetupLocationPicker from '../../components/MeetupLocationPicker.vue';
import GoodsReviews from '../../components/GoodsReviews.vue';
import SimilarGoods from '../../components/SimilarGoods.vue';
import { normalizeMeetupLocation, meetupLocationPayload } from '../../lib/meetup-location.mjs';
import { auth, request, go, requireAuth, money, time, media, statusText, confirm, notify } from '../../lib/api';
import {takeProduct} from '../../lib/product-continuity.mjs';
import { createPageSession, pageAccount } from '../../lib/page-session.mjs';
import {displaySampleCover} from '../../web/edition-photos';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
function back(){
  if(typeof getCurrentPages==='function'&&getCurrentPages().length>1)uni.navigateBack({delta:1,fail:()=>go('/pages/search/index')});
  else go('/pages/search/index');
}
const id=ref(''), goods=ref(null), sellerCredit=ref(null), loading=ref(false), busy=ref(false), favoriteBusy=ref(false), error=ref(''), actionError=ref(''), favorited=ref(false), reserveOpen=ref(false), place=ref(''), date=ref(''), clock=ref('');
const checkout=ref(null);
const pageVisible=ref(false),reviewRefresh=ref(0);
const meetupLocation=ref(null),locationPickerVersion=ref(0),nativeLocationPicking=ref(false);
const locationPickerKey=computed(()=>String(pageAccount(auth)||'guest')+'|'+id.value+'|'+locationPickerVersion.value);
const locationPickerHandlers=computed(()=>{
  const account=pageAccount(auth),goodsId=id.value,version=locationPickerVersion.value;
  const current=()=>pageAccount(auth)===account&&id.value===goodsId&&locationPickerVersion.value===version;
  return {update:value=>{if(current())selectMeetupLocation(value);},native:value=>{if(current())nativeLocationPicking.value=!!value;}};
});
const pad=n=>String(n).padStart(2,'0');
const localDate=()=>{const now=new Date();return now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate());};
const today=ref(localDate());
const displayTitle=computed(()=>String(goods.value?.title||'商品').replace(/^\s*(?:【测试】|\[测试\])\s*/,''));
const visibleTags=computed(()=>(goods.value?.tags||[]).filter(tag=>tag.enabled!==false));
const sellerId=computed(()=>goods.value?.seller?.id??goods.value?.sellerId??'');
const sellerName=computed(()=>goods.value?.seller?.username||goods.value?.sellerUsername||goods.value?.sellerName||'校园卖家');
const isOwner=computed(()=>!!sellerId.value&&String(sellerId.value)===String(auth.user?.id));
const sampleCover=computed(()=>webPortal&&displaySampleCover(goods.value));
const images=computed(()=>goods.value?.images?.length?goods.value.images:[goods.value?.coverImage].filter(Boolean));
const previewCard=ref(null);
const photoIndex=ref(0),failedPhotos=ref({}),photoRatios=ref({}),sellerAvatarFailed=ref(false);
const originals=ref({});
function publishedPreview(url){return webPortal&&typeof window!=='undefined'&&window.productPreview?.(url);}
function photoSource(url){return originals.value[url]?url:publishedPreview(url)||media(url);}
function photoError(url){
  if(webPortal&&!originals.value[url]&&(publishedPreview(url)||(url.startsWith('https://')&&media(url).startsWith('/assets/catalog-'))))originals.value[url]=true;
  else failedPhotos.value[url]=true;
}
const photoRatio=computed(()=>photoRatios.value[images.value[photoIndex.value]]||4/5);
function photoLoaded(url,event){
  const {width,height}=event.detail||{};
  if(width>0&&height>0)photoRatios.value[url]=width/height;
}
const detailRoot=ref(null);
const conditionLabel=computed(()=>goodsConditionText(goods.value?.condition));
const deliveryLabel=computed(()=>goods.value?.onlinePurchaseAvailable===false?'当面交付':goodsDeliveryText(goods.value?.deliveryMethod));
const virtualDeliveryHint=computed(()=>({DIGITAL_FILE:'卖家在订单内提供文件或领取方式，核验内容后确认收货。',SERVICE:'先在站内确认服务内容与完成标准，完成后在订单内确认。',ACCOUNT_ITEM:'先确认账号或道具的交接要求，完成交接后在订单内确认。'}[goods.value?.virtualDeliveryMode]||'在订单内核对卖家提供的交付内容，确认无误后收货。'));
const sellerScore=computed(()=>{
  const score=sellerCredit.value?.bayesianScore??sellerCredit.value?.creditScore;
  return score!=null&&Number.isFinite(Number(score))?Number(score).toFixed(1):null;
});
watch(()=>images.value.join('|'),()=>{photoIndex.value=0;originals.value={};failedPhotos.value={};photoRatios.value={};});
watch(()=>goods.value?.seller?.avatar,()=>{sellerAvatarFailed.value=false;});
function scrollToSection(selector){
  // #ifdef H5
  if(typeof window!=='undefined'){
    const root=detailRoot.value?.$el||detailRoot.value;
    const target=root?.querySelector?.(selector);
    if(target){
      target.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      return;
    }
  }
  // #endif
  uni.pageScrollTo({selector,duration:250});
}
const session=createPageSession(()=>pageAccount(auth)||'guest');
let loadVersion=0;
function resetAccount(){
  previewCard.value=null;
  checkout.value?.close?.();
  locationPickerVersion.value++;nativeLocationPicking.value=false;meetupLocation.value=null;
  session.invalidate();loadVersion++;goods.value=null;sellerCredit.value=null;
  loading.value=false;busy.value=false;favoriteBusy.value=false;error.value='';actionError.value='';
  favorited.value=false;reserveOpen.value=false;place.value='';date.value='';clock.value='';
}
watch(()=>pageAccount(auth),()=>{
  resetAccount();const version=loadVersion;
  if(pageVisible.value&&id.value)void nextTick().then(()=>{if(pageVisible.value&&id.value&&loadVersion===version)void load();});
},{flush:'sync'});
function operation(){const ticket=session.capture(),goodsId=id.value;return {goodsId,current:()=>session.isCurrent(ticket)&&id.value===goodsId};}
async function load(){
  if(!id.value){error.value='缺少商品编号，请从集市重新打开商品。';return;}
  const task=operation(),version=++loadVersion;
  const current=()=>task.current()&&version===loadVersion;
  loading.value=true;error.value='';
  try{
    const value=await request('/goods/'+task.goodsId);if(!current())return;
    previewCard.value=null;goods.value=value;favorited.value=!!value.isFavorited;loading.value=false;
    const ownerId=value.seller?.id??value.sellerId;
    const [creditResult]=await Promise.allSettled([ownerId?request('/credit/user/'+ownerId):Promise.resolve(null)]);
    if(!current())return;
    sellerCredit.value=creditResult.status==='fulfilled'?creditResult.value:null;
  }catch(e){if(current())error.value=e.message;}finally{if(current())loading.value=false;}
}
function preview(url){
  const full=src=>originals.value[src]?src:media(src);
  uni.previewImage({current:full(url),urls:images.value.map(full)});
}
function contact(){if(!sellerId.value||isOwner.value)return;if(requireAuth())go('/pages/chat/index?userId='+encodeURIComponent(sellerId.value)+'&name='+encodeURIComponent(sellerName.value)+'&goodsId='+encodeURIComponent(id.value));}
async function favorite(){
  if(favoriteBusy.value||(!favorited.value&&goods.value?.status!=='APPROVED')||!requireAuth())return;
  const task=operation(),wasFavorited=favorited.value;favoriteBusy.value=true;actionError.value='';
  try{await request('/favorites/'+task.goodsId,wasFavorited?'DELETE':'POST');if(!task.current())return;favorited.value=!wasFavorited;notify(favorited.value?'已收藏':'已取消收藏');}
  catch(e){if(task.current()){actionError.value=e.message;notify(e.message);}}
  finally{if(task.current())favoriteBusy.value=false;}
}
function editMeetupPlace(value){
  if(busy.value)return;
  const next=String(value??'').slice(0,80);
  if(next===place.value)return;
  place.value=next;meetupLocation.value=null;locationPickerVersion.value++;nativeLocationPicking.value=false;
}
function selectMeetupLocation(value){
  if(busy.value||!reserveOpen.value||!auth.accessToken||!goods.value)return;
  const selected=normalizeMeetupLocation(value);
  if(value!=null&&!selected)return;
  meetupLocation.value=selected;
  if(selected)place.value=String(selected.name||selected.address||place.value).slice(0,80);
}
function closeReserve(){
  if(busy.value)return;
  reserveOpen.value=false;locationPickerVersion.value++;nativeLocationPicking.value=false;
}
async function openReserve(){
  if(busy.value||!sellerId.value||isOwner.value||!requireAuth()||goods.value.status!=='APPROVED')return;
  const task=operation();today.value=localDate();reserveOpen.value=true;actionError.value='';date.value=date.value||today.value;
  await nextTick();if(task.current())scrollToSection('#reservation-form');
}
async function reserve(){
  if(busy.value||loading.value||error.value||!sellerId.value||isOwner.value||!requireAuth()||goods.value.status!=='APPROVED')return;
  if(!place.value.trim()||!date.value||!clock.value){actionError.value='请填写见面地点、日期和时间';return;}
  const selected=date.value+'T'+clock.value+':00';const selectedTime=new Date(selected.replace(/-/g,'/').replace('T',' ')).getTime();
  if(!Number.isFinite(selectedTime)||selectedTime<Date.now()+600000){actionError.value='见面时间至少要在 10 分钟之后';return;}
  const task=operation();busy.value=true;actionError.value='';
  try{const result=await request('/meetups','POST',{goodsId:String(task.goodsId),meetupPlace:place.value.trim(),meetupTime:selected,...meetupLocationPayload(meetupLocation.value)});if(!task.current())return;reserveOpen.value=false;go('/pages/reservations/detail?id='+result.id);}
  catch(e){if(task.current())actionError.value=e.message;}
  finally{if(task.current())busy.value=false;}
}
async function buy(){
  if(goods.value?.onlinePurchaseAvailable===false)return;
  if(!sellerId.value||isOwner.value||!requireAuth()||busy.value||loading.value||error.value||goods.value.status!=='APPROVED')return;
  const task=operation();busy.value=true;actionError.value='';
  try{
    const accepted=await (checkout.value?.open()??confirm('创建线上订单','约定金额 ¥'+money(goods.value.price)+'。创建后填写收货信息，通过支付宝付款。若计划见面验货，请选择预约见面。'));
    if(!accepted||!task.current())return;
    const orderNo=await request('/orders','POST',{goodsId:String(task.goodsId)});
    if(task.current())go('/pages/orders/detail?orderNo='+orderNo);
  }catch(e){if(task.current()){actionError.value=e.message;notify(e.message);}}
  finally{if(task.current())busy.value=false;}
}
onLoad(options=>{const next=options.id||'';if(next!==id.value)resetAccount();id.value=next;if(webPortal&&typeof window!=='undefined')previewCard.value=takeProduct(next);});
onShow(()=>{pageVisible.value=true;reviewRefresh.value++;return load();});
onHide(()=>{checkout.value?.close?.();pageVisible.value=false;session.invalidate();loadVersion++;loading.value=false;busy.value=false;favoriteBusy.value=false;if(!nativeLocationPicking.value)locationPickerVersion.value++;});
onBeforeUnmount(()=>{pageVisible.value=false;session.invalidate();loadVersion++;locationPickerVersion.value++;nativeLocationPicking.value=false;});
</script>
<style scoped>
.display-sample{position:absolute;bottom:12px;left:12px;background:#fff;color:var(--brand-ink);padding:4px 10px;font-size:14px;pointer-events:none}
.goods-page{max-width:1160px;padding:0 0 calc(88px + env(safe-area-inset-bottom));background:var(--brand-paper);color:var(--brand-ink);line-height:1.5}
.goods-page button{cursor:pointer}
.goods-page button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}
.detail-navigation{display:flex;align-items:center;padding:4px 14px 0}
.goods-page .market-link{display:inline-flex;align-items:center;gap:6px;min-height:44px;margin:0;padding:0 8px 0 0;background:transparent;color:var(--brand-ink);font-size:16px;border:0;line-height:1.45}
.market-link::after{border:0}
.detail-columns{display:block}
.goods-reading{max-width:920px;margin:14px auto 0;padding:0 14px}
#goods-reviews,.reservation-form{scroll-margin-top:calc(var(--web-header-height,var(--window-top,44px)) + 16px)}
.photo-column{position:relative;min-width:0;width:min(calc(100% - 28px),calc(380px * var(--photo-ratio)));margin:12px auto 0}
.photo-stage{position:relative;isolation:isolate;overflow:hidden;border-radius:8px;background:var(--brand-paper)}
.goods-page .goods-hero{position:relative;z-index:0;display:block;width:100%;height:auto;aspect-ratio:var(--photo-ratio);max-height:380px;margin:0;border:0;overflow:hidden;background:transparent}
.goods-hero image{display:block;height:100%;width:100%;cursor:zoom-in}
.image-empty{height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;color:var(--brand-muted);font-size:14px}
.goods-page .goods-hero.image-empty{display:flex;min-height:300px;background:var(--brand-fill)}
.goods-page .image-retry{min-height:44px;padding:10px 16px;font-size:14px;border:1px solid var(--brand-line);background:var(--brand-paper);color:var(--brand-ink);border-radius:6px}
.photo-footer{display:flex;align-items:center;gap:10px;min-height:44px;padding-top:4px}
.photo-counter{flex:none;color:var(--brand-muted);font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
.photo-thumbnail::after{border:0}
.photo-thumbnails{display:block;flex:1;min-width:0;width:0}
.thumbnail-rail{display:flex;gap:8px;padding:4px}
.goods-page .photo-thumbnail{flex:0 0 52px;width:52px;height:52px;min-height:52px;margin:0;padding:2px;border:1px solid transparent;border-radius:7px;background:var(--brand-fill);overflow:hidden}
.goods-page .photo-thumbnail.selected{border-color:var(--brand-accent)}
.photo-thumbnail image{display:block;width:100%;height:100%;border-radius:4px}
.information-column{min-width:0;padding:8px 16px 0}
.goods-summary{padding:0 0 22px}
.goods-title{display:block;margin:18px 0 12px;font-size:24px;line-height:1.4;font-weight:650;letter-spacing:-.025em;overflow-wrap:anywhere}
.price-line,.price-group{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.price-group{align-items:baseline}
.goods-price{display:flex;align-items:baseline;color:var(--brand-ink);font-size:32px;font-weight:700;letter-spacing:-.6px;line-height:1.2;font-variant-numeric:tabular-nums}
.currency{font-size:18px;margin-right:4px;font-weight:600;letter-spacing:0}
.original-price{font-size:14px;color:var(--brand-muted);text-decoration:line-through}
.goods-availability{padding:0;font-size:14px;line-height:1.45;color:var(--brand-muted)}
.summary-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.category-tag{padding:4px 8px;font-size:13px;line-height:20px;border-radius:4px;background:var(--brand-fill);color:var(--brand-ink)}
.goods-attributes{display:flex;flex-direction:column;gap:12px;margin-top:24px;padding-top:22px;border-top:1px solid var(--brand-line)}
.goods-attributes>view{display:grid;grid-template-columns:56px minmax(0,1fr);gap:14px;min-width:0;font-size:15px;line-height:1.5}
.goods-attributes>view>text:first-child{color:var(--brand-muted)}
.goods-attributes>view>text:last-child{color:var(--brand-ink);overflow-wrap:anywhere}
.goods-meta{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:12px;font-size:13px;color:var(--brand-muted)}
.seller-card{display:flex;align-items:center;gap:10px;padding:0}
.seller-avatar{width:36px;height:36px;border-radius:50%;background:var(--brand-fill);color:var(--brand-ink);display:flex;align-items:center;justify-content:center;flex:none;font-size:15px;font-weight:600;overflow:hidden}
.seller-avatar image{width:100%;height:100%}
.seller-copy{flex:1;min-width:0}
.seller-name{display:block;font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.seller-credit{display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:13px;color:var(--brand-muted);margin-top:2px}
.goods-reading>.detail-section,.goods-reading>.similar-section{margin:0;padding:26px 0;border-top:1px solid var(--brand-line)}
.goods-page .section-heading{display:block;margin:0;font-size:22px;line-height:1.4;font-weight:700;color:var(--brand-ink)}
.section-heading-row{display:flex;align-items:center;justify-content:space-between;gap:12px}
.section-description{display:block;color:var(--brand-muted);font-size:14px;line-height:1.6}
.goods-description{max-width:68ch;margin-top:12px;color:var(--brand-ink);font-size:16px;line-height:1.8;overflow-wrap:anywhere;white-space:pre-wrap}
.detail-photo{max-width:640px;margin-top:16px;border-radius:12px;background:var(--brand-fill)}
.detail-photo image{display:block;width:100%;cursor:zoom-in}
.detail-photo image:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}
.goods-page .detail-photo-retry{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%;padding:28px 16px;background:var(--brand-fill);color:var(--brand-muted);font-size:14px;border-radius:12px}
.trade-methods{margin:8px 0 14px}
.trade-method{display:flex;align-items:flex-start;gap:14px;padding:12px 0}
.method-icon{width:38px;height:38px;display:grid;place-items:center;flex:none;border-radius:10px;background:var(--brand-accent-soft)}
.method-copy{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:15px;line-height:1.55;color:var(--brand-muted)}
.method-copy>text:first-child{font-size:16px;font-weight:650;color:var(--brand-ink)}
.service-section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding:0;border-top:1px solid var(--brand-line)}
.service-section :deep(.risk-entry),.service-section :deep(.support-entry){min-height:52px;padding:12px 0!important;margin:0;border:0;border-radius:0;background:transparent}
.service-section :deep(.risk-entry-icon),.service-section :deep(.support-entry-icon){width:24px;height:24px;border-radius:0;background:transparent}
.service-section :deep(.risk-entry-title),.service-section :deep(.support-entry-title){font-size:14px;font-weight:500}
.review-section :deep(.goods-reviews.is-compact .review-title){font-size:22px;font-weight:700}
.review-section :deep(.review-count){font-size:13px}
.review-section :deep(.review-empty){padding:12px 0 0;font-size:14px}
.similar-section :deep(.similar-note),.similar-section :deep(.similar-end){display:none}
.similar-section :deep(.similar-title){font-size:22px}
.similar-section :deep(.browse-market){font-size:14px;min-height:44px}
.similar-section :deep(.goods-card){border:0;border-radius:0;box-shadow:none;background:transparent;transform:none}
.similar-section :deep(.goods-photo-wrap){border-radius:4px;aspect-ratio:1/1}
.similar-section :deep(.goods-photo){height:100%;width:100%;aspect-ratio:1/1}
.similar-section :deep(.goods-copy){padding:10px 0 0}
.similar-section :deep(.goods-name){font-size:13px;line-height:18px;min-height:0}
.similar-section :deep(.goods-price){font-size:16px;line-height:22px;color:var(--brand-ink);letter-spacing:0}.similar-section :deep(.goods-price-row){min-height:22px;margin-top:4px}.similar-section :deep(.price-symbol){font-size:13px}
.similar-section :deep(.goods-seller),.similar-section :deep(.goods-tags){display:none}
.goods-reading>.reservation-form{padding:20px 0;border-top:2px solid var(--brand-accent-line)}
.goods-page .collapse-button{display:flex;align-items:center;justify-content:center;min-height:34px;width:34px;padding:6px;background:var(--brand-canvas);border-radius:50%;flex:none}
.reservation-form .section-description{margin-top:3px}
.form-label{display:block;font-size:13px;font-weight:500;color:var(--brand-muted);margin:16px 0 7px}
.date-pickers{display:flex;gap:10px}
.date-pickers picker{flex:1;min-width:0}
.picker-field{display:flex;align-items:center;gap:7px;padding:11px 10px;border:1px solid var(--brand-line);border-radius:var(--field-radius);font-size:14px;color:var(--brand-muted)}
.picker-field text{flex:1}
.form-actions{display:flex;gap:10px;margin-top:17px}
.goods-page .reserve-cancel-button{flex:1;background:var(--brand-fill);color:var(--brand-muted);border-radius:4px}
.goods-page .reserve-submit-button{flex:2;background:var(--brand-accent);color:var(--brand-paper);font-weight:650;border-radius:4px}
.action-error{margin:0 0 16px}.seller-missing{margin:16px 0}

.goods-page .goods-actions{z-index:50;background:var(--brand-paper);padding:10px 14px calc(10px + env(safe-area-inset-bottom));border-top:1px solid var(--brand-line);box-shadow:none}
.goods-actions-inner{display:grid;grid-template-columns:44px 44px minmax(0,1fr) minmax(0,1.05fr);gap:8px;align-items:center;margin:auto;max-width:680px}
.goods-page .tool-button{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:3px;min-height:48px;min-width:0;padding:0;background:transparent;border-radius:0;color:var(--brand-ink);font-size:12px;font-weight:400;line-height:1.2}
.goods-page .reserve-action-button,.goods-page .purchase-action-button,.goods-page .unavailable-action-button{display:flex;align-items:center;justify-content:center;min-height:48px;min-width:0;margin:0;padding:10px 12px;border:1px solid var(--brand-line);border-radius:999px;font-size:14px;font-weight:650;line-height:1.4;overflow-wrap:anywhere}
.goods-page .reserve-action-button{color:var(--brand-ink);background:var(--brand-paper);border-color:var(--brand-ink)}
.goods-page .purchase-action-button{gap:6px;color:var(--brand-paper);background:var(--brand-accent);border-color:var(--brand-accent)}
.goods-page .purchase-price{font-size:13px;font-weight:400}
.goods-page .unavailable-action-button{background:var(--brand-fill);color:var(--brand-muted)}
.goods-actions-secondary{display:flex;gap:10px;max-width:680px;margin:0 auto}
.goods-actions-secondary button{flex:1}
.goods-actions-secondary .tool-button{flex:0 0 44px}
.goods-actions-secondary .unavailable-action-button{flex-direction:column;gap:2px}
.goods-actions-secondary .reserve-action-button,.owner-actions .purchase-action-button{gap:6px}
.goods-page .owner-actions .reserve-action-button{border-color:var(--brand-line);background:var(--brand-paper)}
.goods-page .owner-actions .purchase-action-button{background:var(--brand-ink);border-color:var(--brand-ink)}
.owner-actions .purchase-action-button :deep(.uni-icons){color:var(--brand-paper)!important}
.goods-page :deep(.uni-easyinput__content-input){font-size:16px;background:transparent}
@media(max-width:360px){.goods-title{font-size:22px}.goods-page .goods-actions{padding-left:10px;padding-right:10px}.goods-actions-inner{grid-template-columns:38px 38px minmax(0,1fr) minmax(0,1.05fr);gap:6px}.goods-page .reserve-action-button,.goods-page .purchase-action-button{padding:10px 6px;font-size:13px}}
@media(min-width:768px){
 .goods-page{margin:24px auto;padding:0 24px 48px;background:var(--brand-paper)}
 .detail-navigation{margin-bottom:12px;padding:4px 0 0}
 .detail-columns{display:grid;grid-template-columns:minmax(0,.95fr) minmax(0,1fr);gap:48px;align-items:start}
 .photo-column{width:min(100%,calc(520px * var(--photo-ratio)));margin:0 auto}
 .goods-page .goods-hero{max-height:520px}
 .information-column{padding:8px 0 0}
 .goods-title{font-size:30px;line-height:1.35;margin-top:24px}
 .goods-price{font-size:36px}
 .goods-page .goods-actions{position:static;inset:auto;width:auto;transform:none;margin:0;padding:0;border:0;background:transparent}
 .goods-actions-inner,.goods-actions-secondary{max-width:none}
 .goods-actions-inner{grid-template-columns:44px 44px minmax(0,1fr) minmax(0,1.05fr)}
 .goods-reading{margin-top:30px;padding:0}
 .goods-reading>.detail-section,.goods-reading>.similar-section{padding:32px 0}
 .similar-section :deep(.similar-grid){grid-template-columns:repeat(4,minmax(0,1fr));gap:20px}
 .goods-reading>.reservation-form{margin:4px 0 24px;padding:24px;border:1px solid var(--brand-line);border-radius:12px;max-width:720px}
}
@media(min-width:1024px){.detail-columns{gap:clamp(48px,5vw,72px)}}
@media(hover:hover){.goods-page .purchase-action-button:hover{background:var(--brand-accent-ink)}.goods-page .owner-actions .purchase-action-button:hover{background:var(--brand-ink);opacity:.88}.goods-page .reserve-action-button:hover{background:var(--brand-fill)}.goods-page .market-link:hover{color:var(--brand-accent-ink)}}
.goods-page .goods-actions-inner .meetup-primary{grid-column:3 / -1;background:var(--brand-accent-ink);color:var(--brand-paper)}
</style>
