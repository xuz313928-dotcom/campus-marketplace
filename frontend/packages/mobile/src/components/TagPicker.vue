<template>
  <view v-if="loading||error||options.length" class="tag-picker">
    <button role="button" tabindex="0" class="tag-heading tag-toggle" :aria-expanded="expanded" :disabled="disabled" @click="expanded=!expanded" @keydown.enter.space.prevent="!disabled&&(expanded=!expanded)"><text>{{title}}<text class="tag-optional">（选填）</text></text><view class="tag-toggle-state"><text v-if="modelValue.length" class="tag-count">已选 {{modelValue.length}}</text><uni-icons :type="expanded?'up':'down'" :size="16" color="var(--brand-muted)"/></view></button>
    
    <view v-if="loading&&expanded" class="tag-state"><uni-load-more status="loading" :show-text="false" /></view>
    <view v-else-if="error" class="tag-state"><text>{{error}}</text><button class="text-button" @click="$emit('retry')">重新加载</button></view>
    <scroll-view v-else-if="expanded&&options.length" scroll-y class="tag-options">
      <uni-data-checkbox :model-value="modelValue" :localdata="options" multiple mode="tag" :max="10" :disabled="disabled" selected-color="var(--brand-accent-ink)" selected-text-color="var(--brand-accent-ink)" @update:modelValue="$emit('update:modelValue',$event)" />
    </scroll-view>
    
  </view>
</template>
<script setup>
import { computed, ref } from 'vue';
import { availableTags } from '../lib/catalog-tags.mjs';
const expanded=ref(false);
const props=defineProps({modelValue:{type:Array,default:()=>[]},tags:{type:Array,default:()=>[]},title:{type:String,default:'商品标签'},loading:Boolean,disabled:Boolean,error:{type:String,default:''}});
defineEmits(['update:modelValue','retry']);
const options=computed(()=>availableTags(props.tags).map(tag=>({value:tag.id,text:tag.name})));
</script>
<style scoped>
.tag-picker{margin-top:20px}.tag-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:15px;color:var(--brand-ink)}.tag-toggle{width:100%;min-height:48px;margin:0;padding:8px 0;background:transparent;border:0;border-radius:0;text-align:left;line-height:1.5}.tag-toggle::after{border:0}.tag-toggle:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}.tag-toggle:disabled{opacity:.6}.tag-optional,.tag-count{font-size:14px;color:var(--brand-muted)}.tag-toggle-state{display:flex;align-items:center;gap:10px}.tag-options{max-height:200px;margin-top:8px}.tag-state{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px;color:var(--brand-accent-ink)}.tag-picker :deep(.checklist-box){min-height:44px;box-sizing:border-box;border-radius:8px!important;padding:10px 14px!important}.tag-picker :deep(.checklist-text){font-size:14px!important}
</style>
