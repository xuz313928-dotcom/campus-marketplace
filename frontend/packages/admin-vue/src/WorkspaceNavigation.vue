<script setup lang="ts">
import { Search } from '@element-plus/icons-vue'
import type { Component } from 'vue'
import type { WorkspacePage } from './pages'
const query=defineModel<string>({required:true})
defineProps<{
 brand:string
 logo:string
 groups:{name:string;icon:Component;items:WorkspacePage[]}[]
 current?:string
 selected:string
 expanded:(name:string)=>boolean
}>()
const emit=defineEmits<{
 toggle:[name:string]
 navigate:[key:string]
 confirm:[event:KeyboardEvent]
 focusResult:[]
}>()
</script>

<template>
 <aside class="sidebar">
  <div class="brand">
   <img :src="logo" alt="网站 Logo"/>
   <div>{{brand}}<small>运营工作台</small></div>
  </div>
  <el-input v-model="query" class="nav-search" type="search" name="admin-module-search"
   autocomplete="off" :prefix-icon="Search" placeholder="查找功能" clearable
   aria-label="查找管理功能" aria-keyshortcuts="Control+K Meta+K"
   @keydown.enter="emit('confirm',$event)" @keydown.down.prevent="emit('focusResult')" @keydown.esc="query=''">
   <template #suffix><kbd v-if="!query" aria-hidden="true">Ctrl K</kbd></template>
  </el-input>
  <nav id="admin-navigation" aria-label="管理导航">
   <div v-for="group in groups" :key="group.name" v-show="group.items.length" class="nav-group"
    :class="{'is-current':current===group.name,'has-children':group.items[0]?.key!=='dashboard'}">
    <button v-if="group.items[0]?.key!=='dashboard'" class="nav-group-name"
     :aria-expanded="expanded(group.name)" @click="emit('toggle',group.name)">
     <el-icon><component :is="group.icon"/></el-icon>{{group.name}}
    </button>
    <div v-show="group.items[0]?.key==='dashboard'||expanded(group.name)">
     <button v-for="item in group.items" :key="item.key" :class="{active:selected===item.key}"
      :aria-current="selected===item.key?'page':undefined" @click="emit('navigate',item.key)">
      <el-icon><component :is="item.icon"/></el-icon>{{item.name}}
     </button>
    </div>
   </div>
  </nav>
  <div v-if="!groups.some(group=>group.items.length)" class="nav-no-results">没有匹配的功能</div>
 </aside>
</template>
<style scoped>
.brand img{object-fit:contain}
kbd{font:inherit;font-size:12px;line-height:18px;padding:0 5px;border:1px solid var(--admin-line);border-radius:4px;color:var(--admin-muted);background:white}
@media(max-width:960px){kbd{display:none}}
</style>
