<script setup lang="ts">
import type {Row} from './api'
import {tone,date} from './api'
type Field={label:string;value:unknown}
const props=withDefaults(defineProps<{rows:Row[];fields:(row:Row)=>Field[];status?:(row:Row)=>string;busy?:boolean;actionLabel?:string}>(),{actionLabel:'查看详情'})
defineEmits<{inspect:[row:Row]}>()
function heading(row:Row){return row.title||row.goodsTitle||row.name||row.nickname||row.username||row.disputeCode||row.refundNo||row.orderNo||('记录 #'+row.id)}
</script>
<template>
 <div class="record-cards" v-loading="busy">
  <el-skeleton v-if="busy&&!rows.length" :rows="5" animated/>
  <article v-for="row in rows" :key="row.id||row.orderNo" class="record-card">
   <header><div><h3>{{heading(row)}}</h3></div><el-tag v-if="status&&status(row)!=='—'" :type="tone(row.status)" effect="light">{{status(row)}}</el-tag></header>
   <dl v-if="fields(row).length"><div v-for="field in fields(row)" :key="field.label"><dt>{{field.label}}</dt><dd>{{field.value??'—'}}</dd></div></dl>
   <footer><time v-if="row.createdAt" class="record-date">{{date(row.createdAt)}}</time><el-button text @click="$emit('inspect',row)">{{actionLabel}}</el-button><slot name="actions" :row="row"/></footer>
  </article>
  <div v-if="!busy&&!rows.length" class="record-cards-empty"><slot name="empty"><el-empty description="暂无符合条件的记录" :image-size="64"/></slot></div>
 </div>
</template>
<style scoped>
.record-cards{display:none}
@media(max-width:1379px){
 .record-cards{min-width:0;padding:0 16px}
 .record-card{padding:20px 0;border-bottom:1px solid var(--admin-line,var(--brand-line))}
 .record-card:last-child{border-bottom:0}
 .record-card header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
 .record-card header>div{min-width:0;flex:1}
 .record-date{font-size:14px;line-height:1.6;color:var(--admin-muted);font-variant-numeric:tabular-nums}
 .record-card h3{font-size:16px;font-weight:650;line-height:1.5;margin:0;overflow-wrap:anywhere}
 .record-card dl{display:grid;gap:8px;margin:14px 0}
 .record-card dl>div{display:grid;grid-template-columns:80px minmax(0,1fr);gap:12px;font-size:14px;line-height:1.6}
 .record-card dt{color:var(--admin-muted)}
 .record-card dd{margin:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
 .record-card footer{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;align-items:center}.record-card footer .record-date{margin-right:auto}
 .record-card footer :deep(.el-button){min-height:44px;margin:0;padding:10px 14px}
}
@media(max-width:960px){.record-cards{display:block}}
@media(min-width:961px) and (max-width:1379px){
 .admin-register .record-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));padding:0}
 .admin-register .record-card{display:flex;flex-direction:column;min-width:0;padding:20px;border-bottom:1px solid var(--admin-line)}
 .admin-register .record-card:nth-child(odd){border-right:1px solid var(--admin-line)}
 .admin-register .record-card:only-child{grid-column:1/-1;border:0}
 .admin-register .record-card footer{margin-top:auto}
 .admin-register .record-card footer :deep(.el-button){padding-inline:7px}
}
</style>
