<template>
  <view v-if="hasMore||loading||error" class="list-pager">
    
    <text v-if="error" class="pager-error">{{ error }}</text>
    <button v-if="hasMore||error" class="pager-button" :disabled="loading" @click="$emit('more')"><uni-load-more v-if="loading" status="loading" :show-text="false" icon-type="circle" /><text>{{ loading ? '正在加载' : error ? '重试加载更多' : '加载更多' }}</text><uni-icons v-if="!loading" type="bottom" :size="14" color="var(--brand-muted)"/></button>
  </view>
</template>
<script setup>
defineProps({count:{type:Number,default:0},total:{type:Number,default:null},hasMore:Boolean,loading:Boolean,error:{type:String,default:''}});
defineEmits(['more']);
</script>
<style scoped>
.list-pager{display:flex;flex-direction:column;align-items:center;gap:8px;padding:16px 0 8px}.pager-end{font-size:14px;color:var(--brand-muted);line-height:1.7}.pager-error{color:var(--brand-danger);font-size:14px;line-height:1.7;text-align:center}.pager-button{display:flex;align-items:center;justify-content:center;gap:7px;min-height:44px;min-width:140px;margin:0;padding:8px 18px;border-radius:8px;background:var(--brand-paper);border:1px solid var(--brand-line);font-size:14px;font-weight:500;line-height:1.5;color:var(--brand-muted)}.pager-button:after{border:0}
</style>
