<script setup lang="ts">
import { ref } from 'vue'
import { Clock } from '@element-plus/icons-vue'
import { pageByKey, type RouteOptions } from './workspace'

defineProps<{items:{key:string;options:RouteOptions}[]}>()
const emit=defineEmits<{open:[key:string,options:RouteOptions]}>()
const visible=ref(false)
function open(key:string,options:RouteOptions){
 visible.value=false
 emit('open',key,options)
}
</script>
<template>
 <el-popover v-model:visible="visible" placement="bottom-end" trigger="click" :width="244" :show-arrow="false">
  <template #reference>
   <button type="button" class="recent-trigger" aria-label="最近访问" :aria-expanded="visible">
    <el-icon><Clock/></el-icon><span>最近访问</span>
   </button>
  </template>
  <nav class="recent-menu" aria-label="最近访问的页面" @keydown.esc="visible=false">
   <button v-for="item in items" :key="item.key" type="button" @click="open(item.key,item.options)">
    <el-icon><component :is="pageByKey.get(item.key)?.icon"/></el-icon>
    {{item.key==='trades'&&item.options.type==='MEETUP'?'线下预约':pageByKey.get(item.key)?.name}}
    <span v-if="(item.options.page||1)>1">第 {{item.options.page}} 页</span>
   </button>
  </nav>
 </el-popover>
</template>
<style scoped>
.recent-trigger,.recent-menu button{display:flex;align-items:center;gap:7px;background:none;color:inherit;font:inherit;border:0;cursor:pointer}
.recent-trigger{min-height:40px;padding:0;white-space:nowrap}
.recent-menu button{width:100%;min-height:40px;padding:6px 10px;border-radius:6px}
.recent-menu button span{margin-left:auto;color:var(--admin-muted);font-size:13px}
.recent-menu button:hover,.recent-menu button:focus-visible{background:var(--brand-canvas);color:var(--brand-accent)}
.recent-trigger:hover{color:var(--brand-accent)}
@media(max-width:960px){.recent-trigger span{display:none}.recent-trigger{width:32px;justify-content:center;font-size:17px}}
</style>
