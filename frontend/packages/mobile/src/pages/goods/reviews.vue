<template>
  <view class="page reviews-page">
    <PageHeader title="交易评价"/>
    <view v-if="webPortal" class="reviews-navigation"><button class="reviews-back" role="button" tabindex="0" aria-label="返回商品详情" @click="back" @keydown.enter.space.prevent="back"><uni-icons type="left" size="18" color="currentColor"/><text>返回</text></button></view>
    <StatePanel v-if="loading&&!goods" state="loading" title="正在加载商品评价"/>
    <StatePanel v-else-if="error" state="error" title="暂时无法查看商品评价" :description="error" action-text="重新加载" @action="loadGoods"/>
    <template v-if="goods&&!error">
      <button class="reviews-product" role="button" tabindex="0" aria-label="查看商品详情" @click="viewGoods" @keydown.enter.space.prevent="viewGoods">
        <image v-if="cover&&!coverFailed" class="reviews-product-image" :src="media(cover)" mode="aspectFit" @error="coverFailed=true"/>
        <view v-else class="reviews-product-image image-fallback"><uni-icons type="shop" size="25" color="var(--brand-muted)"/></view>
        <view class="reviews-product-copy"><text class="reviews-product-name">{{goods.title}}</text><text class="reviews-product-price">¥{{money(goods.price)}}</text></view>
        <view class="reviews-product-link"><text>查看商品</text><uni-icons type="right" size="16" color="currentColor"/></view>
      </button>
      <GoodsReviews :goods-id="goodsId" :active="pageVisible" :refresh-key="refreshKey"/>
    </template>
  </view>
</template>
<script setup>
import PageHeader from '../../components/PageHeader.vue';
import {ref,computed,onBeforeUnmount} from 'vue';
import {onLoad,onShow,onHide} from '@dcloudio/uni-app';
import {request,go,media,money} from '../../lib/api';
import StatePanel from '../../components/StatePanel.vue';
import GoodsReviews from '../../components/GoodsReviews.vue';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
const goodsId=ref(''),goods=ref(null),loading=ref(false),error=ref(''),pageVisible=ref(false),refreshKey=ref(0),coverFailed=ref(false);
const cover=computed(()=>goods.value?.coverImage||goods.value?.images?.[0]||'');
let revision=0;
const validId=()=>/^[1-9]\d*$/.test(goodsId.value);
const openGoods=()=>go(validId()?'/pages/goods/detail?id='+encodeURIComponent(goodsId.value):'/pages/home/index');
function back(){
  if(typeof getCurrentPages==='function'&&getCurrentPages().length>1)uni.navigateBack({delta:1,fail:openGoods});
  else openGoods();
}
function viewGoods(){
  const pages=typeof getCurrentPages==='function'?getCurrentPages():[],previous=pages[pages.length-2];
  if(previous?.route==='pages/goods/detail'&&String(previous.options?.id)===goodsId.value)back();
  else openGoods();
}
async function loadGoods(){
  const version=++revision;
  if(!validId()){error.value='商品链接不完整，请从商品详情重新打开评价。';return;}
  loading.value=true;error.value='';
  try{const value=await request('/goods/'+encodeURIComponent(goodsId.value));if(version===revision&&pageVisible.value)goods.value=value;}
  catch(e){if(version===revision&&pageVisible.value)error.value=e.message;}
  finally{if(version===revision)loading.value=false;}
}
onLoad(options=>{goodsId.value=String(options.goodsId||'');goods.value=null;coverFailed.value=false;});
onShow(()=>{pageVisible.value=true;refreshKey.value++;void loadGoods();});
onHide(()=>{pageVisible.value=false;revision++;loading.value=false;});
onBeforeUnmount(()=>{pageVisible.value=false;revision++;});
</script>
<style scoped>
.page.reviews-page{box-sizing:border-box;max-width:940px;margin:0 auto;padding:16px 18px 48px;background:var(--brand-paper);color:var(--brand-ink);min-height:calc(100dvh - var(--web-header-height,var(--window-top,44px)) - 32px)}
.reviews-navigation{margin-bottom:18px}.reviews-page .reviews-back{display:flex;align-items:center;gap:6px;min-height:44px;margin:0;padding:0 10px 0 0;background:transparent;border:0;color:var(--brand-ink);font-size:16px;line-height:1.5}
.reviews-page .reviews-product{box-sizing:border-box;display:flex;align-items:center;gap:16px;width:100%;margin:0 0 32px;padding:0 0 26px;background:transparent;border:0;border-bottom:1px solid var(--brand-line);border-radius:0;text-align:left;color:var(--brand-ink);line-height:1.5;cursor:pointer}
.reviews-back::after,.reviews-product::after{border:0}.reviews-page button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}
.reviews-product-image{display:block;width:76px;height:76px;flex:0 0 76px;background:var(--brand-canvas);border-radius:8px;overflow:hidden}.image-fallback{display:flex;align-items:center;justify-content:center}
.reviews-product-copy{flex:1;min-width:0}.reviews-product-name{display:block;font-size:17px;font-weight:600;overflow-wrap:anywhere}.reviews-product-price{display:block;font-size:17px;font-weight:650;margin-top:6px}.reviews-product-link{display:flex;align-items:center;gap:6px;font-size:15px;color:var(--brand-muted);white-space:nowrap}
.reviews-page :deep(.review-heading){min-height:44px;align-items:baseline;gap:16px}.reviews-page :deep(.review-title){font-size:28px;font-weight:700}.reviews-page :deep(.review-count){font-size:15px;margin-left:12px}.reviews-page :deep(.review-average){font-size:30px;color:var(--brand-ink)}.reviews-page :deep(.review-average text){font-size:14px}
.reviews-page :deep(.review-sources){margin:20px 0}.reviews-page :deep(.review-sources text),.reviews-page :deep(.review-tags text){font-size:14px;padding:5px 10px;border-radius:5px}
.reviews-page :deep(.review-empty){min-height:260px;justify-content:center;gap:16px;font-size:18px}.reviews-page :deep(.review-item){padding:26px 0;margin:0;border-top:1px solid var(--brand-line)}.reviews-page :deep(.review-avatar){width:42px;height:42px}.reviews-page :deep(.author-copy){font-size:16px}.reviews-page :deep(.entry-note){font-size:14px}.reviews-page :deep(.review-source){font-size:14px;padding:3px 8px}.reviews-page :deep(.review-body){font-size:16px;line-height:1.8}.reviews-page :deep(.review-images button){width:96px;height:96px}.reviews-page :deep(.review-entry>view),.reviews-page :deep(.transaction-copy),.reviews-page :deep(.transaction-action),.reviews-page :deep(.entry-button){font-size:14px}
@media(min-width:768px){.page.reviews-page{padding:12px 28px 64px}.reviews-navigation{margin-bottom:24px}}
@media(max-width:479px){.reviews-product-image{width:60px;height:60px;flex-basis:60px}.reviews-page .reviews-product{gap:12px;margin-bottom:24px;padding-bottom:22px}.reviews-product-name{font-size:16px}.reviews-product-link>text{display:none}.reviews-page :deep(.review-title){font-size:24px}.reviews-page :deep(.review-empty){min-height:240px}}
</style>
