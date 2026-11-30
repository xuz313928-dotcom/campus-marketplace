<template><button :class="['support-entry',compact&&'is-compact']" @click="open"><view class="support-entry-icon"><uni-icons type="headphones" size="22" color="var(--brand-accent-ink)"/></view><view class="support-entry-copy"><text class="support-entry-title">助手与客服</text></view><uni-icons type="right" size="15" color="var(--brand-muted)"/></button></template>
<script setup>
import { requireAuth,go } from '../lib/api';
import { supportEntryPath } from '../lib/support-client.mjs';
const props=defineProps({goodsId:{type:[String,Number],default:''},orderNo:{type:String,default:''},reservationId:{type:[String,Number],default:''},compact:{type:Boolean,default:false}});
function open(){if(requireAuth())go(supportEntryPath(props));}
</script>
<style scoped>
.support-entry{display:flex;align-items:center;gap:9px;width:100%;min-height:54px;margin:8px 0 10px;padding:11px 13px;text-align:left;background:var(--brand-paper);border:0;border-radius:6px;line-height:1.5;font-weight:400;box-sizing:border-box;}.support-entry::after{border:none}.support-entry-icon{display:flex;align-items:center;justify-content:center;flex-shrink:0;width:29px;height:29px;border-radius:0;background:transparent;}.support-entry-copy{display:flex;flex-direction:column;gap:3px;flex:1;min-width:0}.support-entry-title{font-size:14px;font-weight:500;color:var(--brand-ink);}.support-entry-note{font-size:11px;color:var(--brand-muted);overflow-wrap:anywhere;}
.support-entry.is-compact{min-height:50px;padding:10px 0;margin:0;border:0;border-radius:0;background:transparent}
</style>
