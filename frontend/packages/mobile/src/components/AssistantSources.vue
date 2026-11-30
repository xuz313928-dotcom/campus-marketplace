<template>
 <view v-if="sources.length" class="assistant-sources">
  <button class="sources-toggle" role="button" tabindex="0" :aria-expanded="open" @keydown.enter.space.prevent="open=!open" @click="open=!open"><uni-icons type="link" :size="15" color="var(--brand-muted)"/><text>参考依据 · {{sources.length}}</text><uni-icons :type="open?'top':'bottom'" :size="12" color="var(--brand-muted)"/></button>
  <view v-if="open" class="sources-list">
   <text v-if="uncertainties.length" class="sources-caution">{{uncertainties.join('；')}}</text>
   <view v-for="source in shown" :key="source.key" class="source-item">
    <button class="source-title" role="button" tabindex="0" :aria-expanded="active===source.key" @keydown.enter.space.prevent="active=active===source.key?'':source.key" @click="active=active===source.key?'':source.key"><text>{{source.title}}</text><uni-icons :type="active===source.key?'top':'bottom'" :size="12" color="var(--brand-muted)"/></button>
    <view v-if="active===source.key" class="source-detail"><text v-if="source.documentTitle!==source.title" class="source-document">{{source.documentTitle}}</text><text class="source-text" selectable>{{source.text}}</text><button v-if="source.path" class="source-link" @click="$emit('open',source.path)">{{assistantCitationLabel(source)}} ›</button></view>
   </view>
   <button v-if="sources.length>3" class="sources-more" role="button" tabindex="0" @keydown.enter.space.prevent="all=!all" @click="all=!all">{{all?'收起更多来源':'查看其余 '+(sources.length-3)+' 条来源'}}</button>
  </view>
 </view>
</template>
<script setup>
import {ref,computed} from 'vue';
import {assistantSources,assistantCitationLabel} from '../lib/assistant-commerce.mjs';
const props=defineProps({citations:{type:Array,default:()=>[]},uncertainties:{type:Array,default:()=>[]}});
defineEmits(['open']);
const open=ref(false),all=ref(false),active=ref('');
const sources=computed(()=>assistantSources(props.citations));
const shown=computed(()=>all.value?sources.value:sources.value.slice(0,3));
</script>
<style scoped>
.assistant-sources{margin-top:16px;color:var(--brand-muted);font-size:14px}.assistant-sources button{border:0;background:transparent;margin:0;text-align:left;font:inherit;color:inherit;line-height:1.5}.assistant-sources button::after{border:0}.sources-toggle{display:inline-flex;align-items:center;gap:7px;min-height:44px;padding:4px 0}.sources-list{border-top:1px solid var(--brand-line);padding-top:4px}.source-title{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:48px;padding:10px 0;color:var(--brand-ink)!important}.source-title>text{min-width:0;overflow-wrap:anywhere}.source-item+.source-item{border-top:1px solid var(--brand-line)}.source-detail{padding:4px 0 16px}.source-document{display:block;margin-bottom:8px;font-size:13px}.source-text{display:block;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.8;color:var(--brand-ink)}.source-link,.sources-more{min-height:44px;padding:8px 0;color:var(--brand-accent-ink)!important}.sources-caution{display:block;padding:12px 0;line-height:1.7}.source-title:focus-visible,.sources-toggle:focus-visible{outline:2px solid var(--brand-accent);outline-offset:2px}
</style>
