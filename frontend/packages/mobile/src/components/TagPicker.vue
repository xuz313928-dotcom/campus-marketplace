<template>
  <view v-if="loading||error||options.length" class="tag-picker">
    <view class="tag-heading"><text>{{title}}</text><text class="tag-count">{{modelValue.length}} / 10</text></view>
    
    <view v-if="loading" class="tag-state"><uni-load-more status="loading" :show-text="false" /></view>
    <view v-else-if="error" class="tag-state"><text>{{error}}</text><button class="text-button" @click="$emit('retry')">重新加载</button></view>
    <scroll-view v-else-if="options.length" scroll-y class="tag-options">
      <uni-data-checkbox :model-value="modelValue" :localdata="options" multiple mode="tag" :max="10" :disabled="disabled" selected-color="var(--brand-accent-ink)" selected-text-color="var(--brand-accent-ink)" @update:modelValue="$emit('update:modelValue',$event)" />
    </scroll-view>
    
  </view>
</template>
<script setup>
import { computed } from 'vue';
import { availableTags } from '../lib/catalog-tags.mjs';
const props=defineProps({modelValue:{type:Array,default:()=>[]},tags:{type:Array,default:()=>[]},title:{type:String,default:'商品标签'},loading:Boolean,disabled:Boolean,error:{type:String,default:''}});
defineEmits(['update:modelValue','retry']);
const options=computed(()=>availableTags(props.tags).map(tag=>({value:tag.id,text:tag.name})));
</script>
<style scoped>
.tag-picker{margin-top:20px}.tag-heading{display:flex;justify-content:space-between;align-items:center;font-size:14px;color:var(--brand-ink)}.tag-count{font-size:11px;color:var(--brand-muted)}.tag-options{max-height:160px}.tag-state{display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--brand-accent-ink)}.tag-picker :deep(.checklist-box){border-radius:8px!important;padding:8px 12px!important}.tag-picker :deep(.checklist-text){font-size:12px!important}
</style>
