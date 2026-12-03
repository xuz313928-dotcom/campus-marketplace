<template>
  <view class="page customer-page reading-page">
    <PageHeader v-if="!document" title="平台资料"/>
    <StatePanel v-if="loading" state="loading" title="正在读取资料" />
    <StatePanel v-else-if="error" state="error" title="资料暂不可查看" :description="error" action-text="重新读取" @action="load" />
    <template v-else-if="document">
      <view v-scroll-reveal="{key:'knowledge-heading:'+id,replay:true}" class="document-heading"><text class="document-title" role="heading" aria-level="1">{{document.title}}</text><text class="document-meta">{{document.updatedAt?'更新于 '+time(document.updatedAt):'已发布资料'}}</text></view>
      
      <view class="document-body"><view v-for="chunk in visibleChunks" :key="chunk.chunkNo" class="document-chunk"><text v-if="chunk.pageNumber" class="chunk-label">第 {{chunk.pageNumber}} 页</text><text class="chunk-text" selectable>{{withoutPageMetadata(chunk.text)}}</text></view></view>
      <button v-if="hasMore" class="more-chunks" @click="more">继续阅读<uni-icons type="bottom" :size="14" color="var(--brand-muted)"/></button>
      
    </template>
  </view>
</template>
<script setup>
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import PageHeader from '../../components/PageHeader.vue';
import { withoutPageMetadata } from '../../lib/assistant-commerce.mjs';
import { ref, watch, onBeforeUnmount } from 'vue';
import { onLoad, onShow, onHide } from '@dcloudio/uni-app';
import { auth, request, requireAuth, time } from '../../lib/api';
import { pageAccount } from '../../lib/page-session.mjs';
import { useKnowledgeDocument } from '../../lib/knowledge-document.mjs';
import StatePanel from '../../components/StatePanel.vue';
const id=ref('');
const reader=useKnowledgeDocument({request,account:()=>pageAccount(auth)});
const {document,loading,error,visibleChunks,hasMore,more}=reader;
function load(){if(requireAuth())return reader.load(id.value);reader.reset();}
onLoad(options=>{id.value=String(options.id||'');});
onShow(load);onHide(reader.reset);onBeforeUnmount(reader.reset);
watch(()=>pageAccount(auth),reader.reset);
</script>
<style scoped>
.reading-page{max-width:780px;margin:auto;padding:24px 20px 40px;background:var(--brand-paper);min-height:calc(100vh - 44px);box-sizing:border-box}.document-heading{padding:7px 0 21px}.document-title{display:block;font-size:23px;font-weight:700;line-height:1.5;margin:12px 0 9px;overflow-wrap:anywhere}.document-meta{font-size:14px;color:var(--brand-muted)}.document-notice{display:flex;align-items:flex-start;gap:9px;background:var(--brand-fill);color:var(--brand-muted);padding:13px;border-radius:8px;font-size:14px;line-height:1.8;margin-bottom:7px}.document-notice>text{flex:1}.document-chunk{padding:22px 0;border-bottom:1px solid var(--brand-line)}.chunk-label{display:block;color:var(--brand-muted);font-size:14px;margin-bottom:10px}.chunk-text{display:block;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.85;font-size:16px;color:var(--brand-ink)}.reading-page .more-chunks{display:flex;justify-content:center;align-items:center;gap:8px;margin:22px 0 0;width:100%;height:44px;background:var(--brand-canvas);border-radius:8px;font-size:14px;color:var(--brand-muted)}@media(min-width:700px){.reading-page{padding:30px 42px 50px}.document-title{font-size:27px}}
</style>
