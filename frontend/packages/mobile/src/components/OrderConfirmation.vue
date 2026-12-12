<template>
  <component :is="'dialog'" ref="panel" class="checkout-dialog" aria-labelledby="checkout-heading"
    @cancel.prevent="close(false)" @click.self="close(false)">
    <view class="checkout-grid">
      <view class="checkout-photo" v-if="image && !failed">
        <image :src="image" mode="aspectFit" @error="failed=true"/>
      </view>
      <view class="checkout-summary">
        <text class="checkout-edition" aria-hidden="true">Checkout</text>
        <text id="checkout-heading" role="heading" aria-level="2">确认订单</text>
        <view class="checkout-name">{{title}}</view>
        <text class="checkout-seller">卖家　{{seller}}</text>
        <view class="checkout-total"><text>应付金额</text><text>¥{{amount}}</text></view>
        <text class="checkout-note">{{virtual?'虚拟商品，付款后由卖家交付。':'下单后填写收货信息，再通过支付宝付款。'}}</text>
        <view class="checkout-actions">
          <component :is="'button'" class="checkout-action" type="button" @click="close(false)">返回商品</component>
          <component :is="'button'" class="checkout-action" type="button" @click="close(true)">确认下单</component>
        </view>
      </view>
    </view>
  </component>
</template>
<script setup>
import {ref,onBeforeUnmount} from 'vue';
defineProps({image:String,title:String,amount:String,seller:String,virtual:Boolean});
const panel=ref(null),failed=ref(false);
let resolveOrder;
function open(){
  if(!panel.value?.showModal)return null;
  if(resolveOrder)return Promise.resolve(false);
  failed.value=false;
  panel.value.showModal();
  panel.value.scrollTop=0;
  return new Promise(resolve=>{resolveOrder=resolve});
}
function close(accepted=false){
  if(!resolveOrder)return;
  panel.value?.close();
  resolveOrder(accepted);
  resolveOrder=null;
}
onBeforeUnmount(()=>close());
defineExpose({open,close});
</script>
