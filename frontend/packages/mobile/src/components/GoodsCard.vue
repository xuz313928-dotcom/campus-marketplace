<template>
  <view v-scroll-reveal="scrollKey&&{key:scrollKey,stagger:true,replay:replayReveal}" class="goods-card" :data-page="webPortal?'/pages/goods/detail':null" :class="{'is-compact':compact}" role="link" tabindex="0" :aria-label="accessibleLabel" @click="select" @keydown.enter.prevent="select">
    <view class="goods-photo-wrap" :class="{'cover-pending':webPortal&&priority&&cover&&!coverFailed&&!coverLoaded}">
      <image v-if="cover&&!coverFailed" class="goods-photo" aria-hidden="true" :src="originalCover?cover:previewCover||media(cover)" :mode="webPortal&&compact?'aspectFit':'aspectFill'" :lazy-load="!webPortal||!priority" @load="coverLoaded=true" @error="coverError" />
      <view v-else class="goods-photo photo-placeholder"><uni-icons type="image" :size="36" color="var(--brand-muted)" /><text>{{coverFailed?'图片加载失败':'暂无图片'}}</text></view>
      <image v-if="compact&&webPortal&&goods.images?.[1]&&!alternateFailed" class="goods-photo goods-photo-alternate" aria-hidden="true" :src="media(goods.images[1])" mode="aspectFit" lazy-load @error="alternateFailed=true"/>
    </view>
    <view class="goods-copy">
      <text class="goods-name">{{displayTitle}}</text>
      <view v-if="!compact&&tags.length" class="goods-tags"><text v-for="tag in tags" :key="tag.id">{{tag.name}}</text></view>
      <view class="goods-price-row">
        <view v-if="price!==null" class="goods-price"><text class="price-symbol">¥</text><text>{{price}}</text></view>
        <text v-else class="goods-price-unavailable">价格暂未提供</text>
        <text v-if="!compact&&originalPrice!==null" class="goods-original">原价 ¥{{originalPrice}}</text>
      </view>
      <view v-if="!compact" class="goods-seller">
        <image v-if="sellerAvatar&&!avatarFailed" class="seller-avatar" :src="media(sellerAvatar)" mode="aspectFill" lazy-load @error="avatarFailed=true" />
        <view v-else class="seller-avatar avatar-fallback">{{sellerName.slice(0,1)}}</view>
        <text class="seller-name">{{sellerName}}</text>
        <text v-if="goods.viewCount>0" class="goods-views">{{goods.viewCount}}次浏览</text>
      </view>
    </view>
  </view>
</template>
<script setup>
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
import { ref, computed, watch } from 'vue';
import {vScrollReveal} from '../lib/scroll-effects.mjs';
import { money, media } from '../lib/api';
import {displaySampleCover} from '../web/edition-photos';
import {rememberProduct} from '../lib/product-continuity.mjs';
import { availableTags } from '../lib/catalog-tags.mjs';
const props=defineProps({priority:Boolean,goods:{type:Object,required:true},viewerId:{type:[String,Number],default:''},compact:{type:Boolean,default:true},revealKey:{type:String,default:''},replayReveal:{type:Boolean,default:true}});
const scrollKey=computed(()=>props.revealKey||(props.goods.id!==undefined&&props.goods.id!==null?'goods:'+props.goods.id:''));
const emit=defineEmits(['select']);
const originalCover=ref(false);
const previewCover=computed(()=>webPortal&&typeof window!=='undefined'&&window.productPreview?.(cover.value));
function coverError(){
  if(webPortal&&!originalCover.value&&(previewCover.value||(cover.value.startsWith('https://')&&media(cover.value).startsWith('/assets/catalog-')))){
    originalCover.value=true;
    return;
  }
  coverFailed.value=true;
}
const coverLoaded=ref(false),coverFailed=ref(false),avatarFailed=ref(false),alternateFailed=ref(false);
const cover=computed(()=>(webPortal&&displaySampleCover(props.goods))||props.goods.coverImage||props.goods.images?.[0]||'');
const sellerAvatar=computed(()=>props.goods.sellerAvatar||props.goods.seller?.avatar||'');
const sellerName=computed(()=>props.goods.sellerUsername||props.goods.sellerName||props.goods.seller?.username||'校园卖家');
const displayTitle=computed(()=>String(props.goods.title||'商品').replace('【测试】','').replace('[测试]','').trim()||'商品');
const tags=computed(()=>availableTags(props.goods.tags).slice(0,2));
function identityKey(value){
  if(typeof value==='number')return Number.isSafeInteger(value)&&value>0?String(value):'';
  return typeof value==='string'&&/^[1-9]\d*$/.test(value)?value:'';
}
const isOwner=computed(()=>{const viewer=identityKey(props.viewerId);return !!viewer&&viewer===identityKey(props.goods.sellerId??props.goods.seller?.id);});
function formattedPrice(value){return value===null||value===undefined||value===''||!Number.isFinite(Number(value))||Number(value)<0?null:money(value);}
const price=computed(()=>formattedPrice(props.goods.price));
const originalPrice=computed(()=>price.value!==null&&Number(props.goods.originalPrice)>Number(props.goods.price)?formattedPrice(props.goods.originalPrice):null);
const accessibleLabel=computed(()=>[displayTitle.value,isOwner.value?'我发布的':'',price.value===null?'价格暂未提供':price.value+'元','查看详情'].filter(Boolean).join('，'));
function select(event){
  if(event?.repeat||props.goods.id==null)return;
  if(webPortal&&typeof window!=='undefined')rememberProduct(props.goods.id,displayTitle.value,coverFailed.value?'':previewCover.value||cover.value);
  emit('select',props.goods);
}
watch(()=>[props.goods.id,cover.value],()=>{originalCover.value=false;coverFailed.value=false;coverLoaded.value=false;},{flush:'sync'});
watch(()=>[props.goods.id,props.goods.images?.[1]],()=>{alternateFailed.value=false;},{flush:'sync'});
watch(()=>[props.goods.id,sellerAvatar.value],()=>{avatarFailed.value=false;},{flush:'sync'});
</script>
<style scoped>
.goods-photo-alternate{opacity:0}@media(hover:hover) and (pointer:fine){.goods-card:hover .goods-photo-alternate{opacity:1}}@media(prefers-reduced-motion:reduce){.goods-photo-alternate{transition:none;transform:none}}

.goods-card{min-width:0;overflow:hidden;background:var(--brand-paper);border-radius:7px;cursor:pointer;outline:none;transform:translateZ(0);transition:transform .18s ease,box-shadow .18s ease}.goods-card:active{transform:scale(.985);box-shadow:0 6px 18px rgba(var(--brand-ink-rgb), 0.12)}.goods-card:active .goods-photo{transform:scale(1.025)}
.goods-card:focus-visible{outline:2px solid var(--brand-accent);outline-offset:2px}
.goods-photo-wrap{position:relative;height:0;padding-bottom:88%;background:var(--brand-fill);overflow:hidden}
.goods-photo{position:absolute;inset:0;width:100%;height:100%;display:block;transform-origin:center;transition:transform 150ms var(--web-link-ease,cubic-bezier(.23,1,.32,1)),opacity 150ms var(--web-link-ease,cubic-bezier(.23,1,.32,1))}
@media(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference){.goods-card:hover .goods-photo:not(.photo-placeholder){transform:scale(1.08)}}
.photo-placeholder{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:linear-gradient(135deg,var(--brand-fill),var(--brand-fill));font-size:12px;color:var(--brand-muted)}
.goods-copy{padding:7px 8px 7px}
.goods-name{display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden;min-height:20px;line-height:20px;color:var(--brand-ink);font-size:13px;font-weight:550;word-break:break-word}
.goods-tags{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;min-height:16px}
.goods-tags text{background:var(--brand-fill);color:var(--brand-accent-ink);font-size:10px;line-height:16px;padding:0 5px;border-radius:3px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.goods-price-row{display:flex;align-items:baseline;gap:5px;min-height:25px;margin:5px 0 6px;flex-wrap:wrap}
.goods-price{display:flex;align-items:baseline;gap:1px;min-width:0;color:var(--brand-ink);font-size:20px;line-height:1.1;font-weight:800;letter-spacing:-.7px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.price-symbol{font-size:13px;letter-spacing:0;font-weight:700}
.goods-price-unavailable{font-size:12px;color:var(--brand-muted)}
.goods-original{font-size:10px;color:var(--brand-muted);text-decoration:line-through;white-space:nowrap}
.goods-seller{display:flex;align-items:center;gap:5px;min-width:0;padding-top:5px;border-top:1px solid var(--brand-line)}
.seller-avatar{display:flex;align-items:center;justify-content:center;width:18px;height:18px;flex:0 0 18px;border-radius:50%;background:var(--brand-fill);overflow:hidden}
.avatar-fallback{font-size:10px;font-weight:650;color:var(--brand-accent-ink);text-transform:uppercase}
.seller-name{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--brand-muted)}
.goods-views{flex-shrink:0;font-size:10px;color:var(--brand-muted)}
@media(min-width:768px){
  .goods-photo-wrap{padding-bottom:94%}
  .goods-copy{padding:8px 9px}
  .goods-name{font-size:14px;line-height:20px;min-height:20px}
  .goods-price{font-size:22px}
  .seller-name{font-size:12px}
}
@media(max-width:360px){
  .goods-copy{padding:6px 6px 5px}
  .goods-name{font-size:12px;line-height:18px;min-height:18px}
  .goods-price-row{min-height:22px;margin:3px 0 2px}
  .goods-price{font-size:18px}
  .goods-views{display:none}
}
@media(min-width:360px) and (max-width:767px){
  .goods-photo-wrap{padding-bottom:96%}
  .goods-copy{padding:6px 6px 5px}
  .goods-name{font-size:12px;line-height:18px;min-height:18px}
  .goods-price-row{min-height:22px;margin:3px 0 2px}
  .goods-price{font-size:18px}
  .goods-seller{display:none}
}
@media(max-width:767px){.goods-tags{gap:3px;margin-top:2px;min-height:15px}.goods-tags text{line-height:15px;padding:0 4px}.goods-seller{border-top:0}.seller-name{font-size:10px}.goods-views{font-size:9px}}
@media(prefers-reduced-motion:reduce){.goods-card,.goods-photo{transition:none!important}.goods-card:active,.goods-card:active .goods-photo{transform:none}}
.goods-card.is-compact{background:transparent;border:0;border-radius:0;box-shadow:none}
.goods-card.is-compact .goods-copy{padding:10px 0 0}
.goods-card.is-compact .goods-name{min-height:0;font-size:15px;line-height:1.5;font-weight:500}
.goods-card.is-compact .goods-price-row{height:auto;min-height:0;margin:4px 0 0;padding:0;align-items:baseline}
.goods-card.is-compact .goods-price{font-size:18px;line-height:1.4;font-weight:650}
</style>

