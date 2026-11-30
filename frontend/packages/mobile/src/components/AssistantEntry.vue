<template>
  <button :class="['assistant-entry',compact&&'is-compact']" hover-class="assistant-hover" @click="open">
    <view class="assistant-symbol"><uni-icons type="chatbubble" :size="compact?20:22" color="var(--brand-ink)" /></view>
    <view class="assistant-copy"><text class="assistant-title">交易助手</text></view>
    <uni-icons type="right" size="16" color="var(--brand-muted)" />
  </button>
</template>
<script setup>
import {go,query,requireAuth} from '../lib/api';
const props=defineProps({goodsId:[String,Number],orderNo:String,reservationId:[String,Number],compact:{type:Boolean,default:false}});
const emit=defineEmits(['open']);
function open(){
  if(requireAuth()){
    emit('open');
    go('/pages/assistant/index'+query({goodsId:props.goodsId,orderNo:props.orderNo,reservationId:props.reservationId}));
  }
}
</script>
<style scoped>
button.assistant-entry{display:flex;align-items:center;gap:9px;width:100%;min-height:54px;padding:11px 13px;margin:0 0 12px;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:6px;text-align:left;line-height:1.5;}
button.assistant-entry::after{border:0}
.assistant-symbol{width:29px;height:29px;display:flex;align-items:center;justify-content:center;flex-shrink:0;background:transparent;border-radius:0;}
.assistant-copy{flex:1;min-width:0;display:flex;flex-direction:column}
.assistant-title{font-size:13px;font-weight:500;color:var(--brand-ink);}
.assistant-note{font-size:11px;font-weight:400;color:var(--brand-muted);margin-top:2px;overflow-wrap:anywhere;}
button.assistant-entry.is-compact{min-height:50px;padding:11px 0;margin:0;border:0;border-radius:0;background:transparent;}
.is-compact .assistant-symbol{width:27px;height:27px;border-radius:0;background:transparent;}
.is-compact .assistant-copy{flex-direction:row;align-items:center;gap:10px;flex-wrap:wrap}
.is-compact .assistant-note{margin:0}
.assistant-hover{opacity:.72}
@media(max-width:360px){.assistant-title{font-size:13px;font-weight:500;}.assistant-note{font-size:11px;color:var(--brand-muted);}.is-compact .assistant-copy{column-gap:7px}}
</style>
