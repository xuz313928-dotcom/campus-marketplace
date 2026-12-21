<script setup lang="ts">
import { computed, defineAsyncComponent, h, type Component } from 'vue'
import { ElSkeleton } from 'element-plus'
import type { WorkspacePage, PageView } from './pages'
import type { OperationPosition } from './workspace'
import { can } from './access'

const position=defineModel<OperationPosition>('position')
const props=defineProps<{page:WorkspacePage;revision:number;supportAllowed:boolean}>()
const emit=defineEmits<{
 navigate:[key:string]
 placement:[value:string]
 changed:[]
 configure:[]
 sectionChange:[section:string]
}>()

type Panel = Exclude<PageView,'list'>
type Adapter = {
 load:()=>Promise<{default:Component}>
 bindings?:()=>Record<string,unknown>
}

// Resolve only the selected feature. Route-specific events stay with its adapter.
const panels: Record<Panel,Adapter>={
 dashboard:{
  load:()=>import('./DashboardPanel.vue'),
  bindings:()=>({canManageSite:props.supportAllowed,onNavigate:(key:string)=>emit('navigate',key)})
 },
 site:{
  load:()=>import('./SitePresentationPanel.vue'),
  bindings:()=>({initialSection:props.page.mode,canReviewPosts:can('system:post:approve'),
   onChanged:()=>emit('changed'),onPlacement:(value:string)=>emit('placement',value),onNavigate:(key:string)=>emit('navigate',key)})
 },
 algorithms:{
  load:()=>import('./AlgorithmsPanel.vue'),
  bindings:()=>({initialSection:props.page.section,onSectionChange:(value:string)=>emit('sectionChange',value)})
 },
 ai:{load:()=>import('./AiModelSettings.vue'),bindings:()=>({view:props.page.mode})},
 services:{load:()=>import('./IntegrationSettings.vue')},
 delivery:{load:()=>import('./DeliveryPredictionPanel.vue'),bindings:()=>({mode:props.page.mode})},
 research:{
  load:()=>import('./ExternalResearchPanel.vue'),
  bindings:()=>({mode:props.page.mode,onImported:()=>emit('navigate','delivery-models')})
 },
 knowledge:{load:()=>import('./KnowledgeBasePanel.vue'),bindings:()=>({view:props.page.mode})},
 support:{
  load:()=>import('./CustomerSupportPanel.vue'),
  bindings:()=>({view:props.page.mode,onConfigure:()=>emit('configure')})
 },
 community:{load:()=>import('./CommunityPanel.vue')},
 operations:{load:()=>import('./OperationsPanel.vue'),bindings:()=>({resourceKey:props.page.key,position:position.value,onPositionChange:(value:OperationPosition)=>{position.value=value}})}
}
const adapter=computed(()=>panels[props.page.view as Panel])
const panel=computed(()=>defineAsyncComponent({
 loader:adapter.value.load,delay:150,
 loadingComponent:()=>h(ElSkeleton,{rows:6,animated:true,'aria-label':'页面加载中'}),
 errorComponent:()=>h('div',{class:'list-blank',role:'alert'},[
  '页面加载失败',h('button',{type:'button',class:'panel-retry',onClick:()=>window.location.reload()},'重新加载')
 ])
}))
</script>
<template>
 <component :is="panel" :revision="revision" v-bind="adapter.bindings?.()"/>
</template>
