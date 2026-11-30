<template>
 <view class="status-select">
  <!-- #ifdef H5 -->
  <select :value="modelValue" :aria-label="label" :disabled="disabled" @change="change($event.target.value)"><option v-for="option in options" :key="option.value" :value="option.value">{{option.label}}</option></select>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <picker :range="options" range-key="label" :value="selectedIndex" :disabled="disabled" @change="change(options[Number($event.detail.value)].value)"><view class="status-select-label">{{options[selectedIndex]?.label||label}}<uni-icons type="bottom" :size="15"/></view></picker>
  <!-- #endif -->
 </view>
</template>
<script setup>
import {computed} from 'vue';
const props=defineProps({modelValue:{type:String,default:''},options:{type:Array,required:true},label:{type:String,default:'选择状态'},disabled:Boolean});
const emit=defineEmits(['change']);
const selectedIndex=computed(()=>Math.max(0,props.options.findIndex(item=>item.value===props.modelValue)));
function change(value){if(!props.disabled&&props.options.some(item=>item.value===value))emit('change',value);}
</script>
<style scoped>
.status-select{min-width:132px;max-width:100%}.status-select select,.status-select-label{box-sizing:border-box;display:block;width:100%;min-height:46px;margin:0;padding:10px 36px 10px 14px;border:1px solid var(--brand-line);border-radius:4px;background:var(--brand-paper);color:var(--brand-ink);font:inherit;font-size:16px;cursor:pointer}.status-select-label{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-right:14px}.status-select select:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}
</style>
