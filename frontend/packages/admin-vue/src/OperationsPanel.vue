<script setup lang="ts">
import { categoryArtwork } from '../../mobile/src/lib/category-artwork.mjs'
import { ElDatePicker } from 'element-plus'
import 'element-plus/es/components/date-picker/style/css.mjs'
import RecordCards from './RecordCards.vue'
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search, Plus, Refresh } from '@element-plus/icons-vue'
import { api, sessionVersion, date, amount, label, tone, safeUrl, type Row } from './api'
import { resources, resourceUrl, formPayload, displayLabels, opts, type Field, type Column } from './resources'
import { can } from './access'
import ProtectedImage from './ProtectedImage.vue'
import type { OperationPosition } from './workspace'
const props=defineProps<{resourceKey:string;revision:number;position?:OperationPosition;onPositionChange?:(value:OperationPosition)=>void}>()
const config=computed(()=>resources[props.resourceKey]!)
const summaryKeys:Record<string,string[]>={inventory:['title','price','stock','status','createdAt'],reviews:['content','rating','status','createdAt'],campuses:['name','code','status'],categories:['iconUrl','name','enabled','sortOrder'],tags:['name','enabled','usageCount'],roles:['name','description','userCount'],payments:['orderNo','goodsTitle','amount','status','paidAt'],logistics:['trackingNumber','logisticsCompany','status','updatedAt'],reports:['reason','reporterName','status','createdAt'],notifications:['title','type','status','createdAt'],logs:['operatorName','actionType','result','createdAt']}
const listColumns=computed(()=>{const keys=summaryKeys[props.resourceKey];return keys?keys.map(key=>config.value.columns.find(column=>column.key===key)).filter((column):column is Column=>!!column):config.value.columns})
const searchHints:Record<string,string>={categories:'搜索分类',campuses:'搜索校园名称、编码',roles:'搜索角色',tags:'搜索标签',inventory:'搜索商品',logs:'搜索操作日志',reports:'搜索举报记录',reviews:'搜索评价',payments:'搜索支付记录',notifications:'搜索通知',logistics:'搜索物流记录'}
const filters=reactive<Row>({keyword:'',status:'',type:props.resourceKey==='reviews'?'MEETUP':'',...props.position?.filters})
const dateRange=ref<string[]>(filters.startTime&&filters.endTime?[filters.startTime,filters.endTime]:[])
const applied=ref<Row>({...filters}),page=ref(props.position?.page||1),rows=ref<Row[]>([]),total=ref(0),busy=ref(false),error=ref('')
watch([applied,page],()=>props.onPositionChange?.({page:page.value,filters:{...applied.value}}),{flush:'sync'})
let sequence=0,detailSequence=0,alive=true
const version=()=>sessionVersion.value
function current(v:number){return alive&&version()===v}
const statusOptions=computed(()=>props.resourceKey==='reviews'?opts(applied.value.type==='MEETUP'?[['NORMAL','正常'],['HIDDEN','已隐藏'],['VOIDED','已作废']]:[['NORMAL','正常'],['HIDDEN','已隐藏']]):config.value.status||[])
const filtered=computed(()=>config.value.local?rows.value.filter(r=>!applied.value.keyword||config.value.columns.some(c=>String(r[c.key]??'').toLowerCase().includes(String(applied.value.keyword).toLowerCase()))):rows.value)
const visibleRows=computed(()=>config.value.local?filtered.value.slice((page.value-1)*20,page.value*20):filtered.value)
const count=computed(()=>config.value.local?filtered.value.length:total.value)
async function load(){
 const request=++sequence,v=version();busy.value=true;error.value=''
 try{const data=await api(resourceUrl(config.value,applied.value,page.value));if(!current(v)||request!==sequence)return
 rows.value=Array.isArray(data)?data:data.content||[];total.value=data.totalElements??rows.value.length
 const last=Math.max(1,Math.ceil(count.value/20))
 if(page.value>last){page.value=last;if(!config.value.local)await load()}
 }catch(e){if(current(v)&&request===sequence){rows.value=[];total.value=0;error.value=(e as Error).message}}
 finally{if(current(v)&&request===sequence)busy.value=false}
}
function search(){if(props.resourceKey==='logs'){filters.startTime=dateRange.value?.[0]||'';filters.endTime=dateRange.value?.[1]||''}applied.value={...filters,keyword:filters.keyword.trim()};page.value=1
 if(!config.value.local||error.value)void load()}
const filtersChanged=computed(()=>!!String(filters.keyword||'').trim()||!!filters.status||!!filters.operatorId||!!dateRange.value?.length||!!applied.value.keyword||!!applied.value.status||!!applied.value.operatorId||!!applied.value.startTime||!!applied.value.endTime)
const hasAppliedFilters=computed(()=>['keyword','status','operatorId','startTime','endTime'].some(key=>!!String(applied.value[key]||'').trim()))
function columnWidth(column:Column){if(column.width)return column.width;if(column.kind==='date')return 162;if(['title','content','description','goodsTitle'].includes(column.key))return 220;if(column.key==='orderNo')return 196;if(column.key==='trackingNumber')return 170;if(column.key==='id'||column.key==='stock')return 76;if(column.kind==='money')return 100;if(/Id$/.test(column.key))return 100;return 112}
function isRecordLink(key:string){return ['title','name','orderNo','goodsTitle','trackingNumber'].includes(key)}
const recordLinkKey=computed(()=>listColumns.value.find(column=>isRecordLink(column.key))?.key||'')
function resetFilters(){filters.keyword='';filters.status='';filters.operatorId='';dateRange.value=[];search()}
function changeType(){filters.status='';search()}
const detail=ref<Row|null>(null),drawer=ref(false),detailBusy=ref(false),detailError=ref('')
const inspected=ref<Row|null>(null)
function revealList(){window.scrollTo(0,0)}
async function inspect(row:Row){
 inspected.value=row
 const request=++detailSequence,v=version();drawer.value=true;detail.value=null;detailBusy.value=true;detailError.value=''
 try{const data=config.value.detailPath?await api(config.value.detailPath+'/'+encodeURIComponent(row[config.value.detailKey||'id'])):row
 if(current(v)&&request===detailSequence&&drawer.value)detail.value=props.resourceKey==='payments'&&data?.order?{...data.order,amount:data.order.actualAmount,paymentLogs:data.logs||[]}:data
 }catch(e){if(current(v)&&request===detailSequence)detailError.value=(e as Error).message}
 finally{if(current(v)&&request===detailSequence)detailBusy.value=false}
}
const fieldNames:Record<string,string>={id:'编号',title:'名称',description:'说明',content:'正文',code:'编码',name:'名称',status:'状态',enabled:'启用',builtIn:'内置角色',price:'售价',stock:'库存',sellerId:'卖家编号',categoryId:'分类编号',campusId:'校园编号',goodsType:'商品类型',virtualDeliveryMode:'虚拟交付方式',deliveryMethod:'交付方式',createdAt:'创建时间',updatedAt:'更新时间',orderNo:'订单号',orderId:'订单编号',goodsTitle:'商品名称',buyerUsername:'买家账号',sellerUsername:'卖家账号',transactionId:'渠道流水号',amount:'金额',paymentMethod:'支付方式',paidAt:'支付时间',trackingAvailable:'物流查询可用',trackingMessage:'物流数据来源',trackingNumber:'运单号',logisticsCompany:'承运商',currentLocation:'当前位置',estimatedDeliveryTime:'预计送达',actualDeliveryTime:'实际送达',isOvertime:'是否超时',syncCount:'同步次数',lastSyncTime:'最近同步',nextSyncAt:'下次可查询时间',tradeId:'交易编号',reviewerId:'评价人',revieweeId:'被评价人',rating:'星级',reporterName:'举报人',targetType:'对象类型',targetId:'对象编号',reason:'原因',handlerName:'处理人',handleResult:'处理结果',operatorName:'操作人',operatorId:'操作人编号',actionType:'操作类型',details:'处理依据',result:'结果',receiverId:'接收用户',type:'通知类型',relatedId:'关联编号',relatedType:'关联类型',readAt:'阅读时间',emailSent:'邮件已发送',permissions:'权限集合',parentId:'上级分类',sortOrder:'展示顺序',iconUrl:'入口图片',usageCount:'使用次数',userCount:'关联用户',permissionCount:'权限数量'}
function mobileFields(row:Row){return listColumns.value.filter(c=>(props.resourceKey!=='logs'||!['actionType','result'].includes(c.key))&&!['id','title','name','status','goodsTitle','orderNo','trackingNumber','description','reason','content','createdAt','updatedAt'].includes(c.key)&&c.kind!=='image').slice(0,2).map(c=>({label:c.name,value:c.kind==='money'?amount(row[c.key]):text(row[c.key],c.key)}))}
function mobileStatus(row:Row){if(props.resourceKey==='logs')return text(row.result,'result');return text(row.status??(typeof row.enabled==='boolean'?(row.enabled?'启用':'停用'):null),'status')}
const syncingTracking=ref(false)
async function syncTracking(){
 if(syncingTracking.value||!detail.value?.orderId)return
 const v=version(),request=++detailSequence,id=detail.value.orderId;syncingTracking.value=true;detailError.value=''
 try{const data=await api('/admin/logistics/'+id+'/sync','POST',{});if(current(v)&&request===detailSequence&&drawer.value){detail.value=data;await load()}}
 catch(e){if(current(v)&&request===detailSequence)detailError.value=(e as Error).message}
 finally{if(current(v))syncingTracking.value=false}
}
const detailFields=computed(()=>Object.keys(fieldNames).filter(k=>detail.value?.[k]!=null&&(props.resourceKey!=='logs'||!['title','status','updatedAt'].includes(k))&&(props.resourceKey!=='payments'||!(k==='title'&&detail.value?.goodsTitle||k==='price'&&detail.value?.amount!=null))))
const referenceKeys=new Set(['id','sellerId','categoryId','campusId','orderId','transactionId','tradeId','reviewerId','revieweeId','targetId','operatorId','receiverId','relatedId','parentId','updatedAt'])
function isReferenceField(key:string){return referenceKeys.has(key)||(props.resourceKey==='payments'&&['goodsType','virtualDeliveryMode','deliveryMethod'].includes(key))}
const primaryDetailFields=computed(()=>detailFields.value.filter(key=>!isReferenceField(key)))
const referenceDetailFields=computed(()=>detailFields.value.filter(isReferenceField))
function detailFieldName(key:string){return key==='type'&&props.resourceKey==='reviews'?'交易类型':fieldNames[key]}
function text(value:any,key=''){if(props.resourceKey==='notifications'&&key==='type'&&value==='SYSTEM')return '系统通知';if(value==null||value==='')return '—';if(typeof value==='boolean')return value?'是':'否';if(/At$|Time$/.test(key))return date(value);if(['goodsType','virtualDeliveryMode','deliveryMethod'].includes(key))return label(value);if(['price','amount'].includes(key))return amount(value);if(Array.isArray(value))return value.join('、')||'无';if(props.resourceKey==='inventory'&&key==='status')return config.value.status?.find(o=>o.value===value)?.label||label(value);return displayLabels[value]||label(value)}
const detailImages=computed(()=>{let a=detail.value?.images||[];if(typeof a==='string'){try{a=JSON.parse(a)}catch{a=[]}}return Array.isArray(a)?a.map(safeUrl).filter(Boolean):[]})
const uploadingIcon=ref(false)
const form=reactive<Row>({}),editId=ref<number|null>(null),editing=ref(false),saving=ref(false),formError=ref(''),options=ref<Row[]>([]),preparing=ref(false)
function fieldOptions(f:Field){if(f.key==='parentId')return rows.value.filter(r=>r.id!==editId.value).map(r=>({value:r.id,label:r.name}));return f.options||[]}
const formValid=computed(()=>(config.value.fields||[]).every(f=>!f.required||(editId.value&&f.createOnly)||String(form[f.key]??'').trim().length>0))
async function edit(row?:Row){
 const v=version();preparing.value=true;formError.value=''
 try{
  const value=row&&config.value.detailPath?await api(config.value.detailPath+'/'+row.id):row||{}
  const permissionOptions=props.resourceKey==='roles'?await api('/admin/catalog/permissions'):[]
  if(!current(v))return
  editId.value=row?.id??null;options.value=permissionOptions
  for(const key of Object.keys(form))delete form[key]
  for(const field of config.value.fields||[])form[field.key]=value[field.key]??(field.kind==='switch'?true:field.kind==='number'?0:field.key==='permissions'?[]:field.key==='status'?'ACTIVE':'')
  editing.value=true
 }catch(e){if(current(v))ElMessage.error((e as Error).message)}finally{if(current(v))preparing.value=false}
}
async function uploadIcon(event:Event){
 const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';
 if(!file||saving.value||uploadingIcon.value||!editing.value||props.resourceKey!=='categories')return
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)){ElMessage.error('请选择 PNG、JPG、WebP 或 GIF 图片');return}
 if(file.size>5*1024*1024){ElMessage.error('分类图片不能超过 5MB');return}
 const v=version();uploadingIcon.value=true;formError.value='';const body=new FormData();body.append('file',file);body.append('category','goods')
 try{const result=await api('/files/upload','POST',body);if(current(v)&&editing.value&&props.resourceKey==='categories'){form.iconUrl=result.url;ElMessage.success('图片已上传，保存分类后生效')}}catch(e){if(current(v))formError.value=(e as Error).message}finally{if(current(v))uploadingIcon.value=false}
}
async function save(){
 if(saving.value||uploadingIcon.value||!formValid.value)return
 const v=version();saving.value=true;formError.value=''
 try{await api(config.value.path+(editId.value?'/'+editId.value:''),editId.value?'PUT':'POST',formPayload(config.value,form,!!editId.value));if(!current(v))return
 editing.value=false;drawer.value=false;ElMessage.success('已保存');await load()
 }catch(e){if(current(v))formError.value=(e as Error).message}finally{if(current(v))saving.value=false}
}
async function remove(row:Row){
 if(saving.value)return
 const v=version();saving.value=true
 try{await ElMessageBox.confirm('确认删除“'+row.name+'”？','删除确认',{confirmButtonText:'删除这一项',cancelButtonText:'取消',type:'warning'});if(!current(v))return
 await api(config.value.path+'/'+row.id,'DELETE');if(!current(v))return
 drawer.value=false;ElMessage.success('已删除');await load()
 }catch(e){if(current(v)&&e instanceof Error)ElMessage.error(e.message)}finally{if(current(v))saving.value=false}
}
const decision=ref<Row|null>(null),reason=ref(''),decisionError=ref('')
const manageableGoodsStatuses=['APPROVED','PENDING','REJECTED','OFFLINE']
function canManageGoods(row:Row){return props.resourceKey==='inventory'&&can('system:goods:approve')&&Number.isSafeInteger(row.id)&&row.id>0&&manageableGoodsStatuses.includes(row.status)}
function decide(row:Row,status:string,name:string){if(saving.value)return;if(props.resourceKey==='inventory'&&(!canManageGoods(row)||!['OFFLINE','APPROVED'].includes(status)))return;decision.value={row,status,name,type:applied.value.type};reason.value='';decisionError.value=''}
async function submitDecision(){
 if(!decision.value||saving.value||reason.value.trim().length<5||reason.value.trim().length>200)return
 if(props.resourceKey==='inventory'&&(!canManageGoods(decision.value.row)||!['OFFLINE','APPROVED'].includes(decision.value.status)))return
 const v=version(),d=decision.value;saving.value=true;decisionError.value=''
 try{
  if(props.resourceKey==='inventory')await api('/admin/catalog/goods/'+d.row.id+'/status','PUT',{status:d.status,reason:reason.value.trim()})
  else if(props.resourceKey==='reviews')await api('/admin/catalog/reviews/'+d.type+'/'+d.row.id+'/status','PUT',{status:d.status,reason:reason.value.trim()})
  else await api('/reports/'+d.row.id+'/handle?approved='+(d.status==='APPROVED')+'&handleResult='+encodeURIComponent(reason.value.trim()),'POST')
  if(!current(v))return
  decision.value=null;drawer.value=false;ElMessage.success('处理结果已保存');await load()
 }catch(e){if(current(v))decisionError.value=(e as Error).message}finally{if(current(v))saving.value=false}
}
const violation=ref<Row|null>(null),violationAction=ref<'WARN'|'BAN'>('WARN'),violationReason=ref(''),banDays=ref<number|undefined>(7),violationError=ref('')
const violationValid=computed(()=>!!violation.value&&canManageGoods(violation.value)&&violationReason.value.trim().length>=5&&violationReason.value.trim().length<=200&&(violationAction.value==='WARN'||(violationAction.value==='BAN'&&can('system:user:ban')&&Number.isInteger(banDays.value)&&Number(banDays.value)>=0&&Number(banDays.value)<=3650)))
function openViolation(row:Row){
 if(saving.value||props.resourceKey!=='inventory'||!can('system:goods:approve'))return
 if(['LOCKED','SOLD'].includes(row.status)){ElMessage.error('交易锁定或已售出的商品，请从交易纠纷处理。');return}
 if(!canManageGoods(row))return
 violation.value={...row};violationAction.value='WARN';violationReason.value='';banDays.value=7;violationError.value=''
}
async function submitViolation(){
 if(saving.value||!violationValid.value||!violation.value)return
 const v=version(),id=violation.value.id,action=violationAction.value
 const payload:Row={action,reason:violationReason.value.trim()};if(action==='BAN')payload.days=banDays.value
 saving.value=true;violationError.value=''
 try{await api('/admin/catalog/goods/'+id+'/violation','POST',payload);if(!current(v))return
 violation.value=null;drawer.value=false;ElMessage.success(action==='BAN'?'商品已下架，发布者已封禁':'商品已下架，已向发布者发送警告');await load()
 }catch(e){if(current(v))violationError.value=(e as Error).message}finally{if(current(v))saving.value=false}
}
const assigning=ref(false),targetId=ref(''),target=ref<Row|null>(null),selectedRoles=ref<string[]>([]),roleError=ref(''),targetBusy=ref(false)
async function lookupUser(){
 if(!/^\d+$/.test(targetId.value))return
 const v=version(),id=targetId.value;targetBusy.value=true;target.value=null;roleError.value=''
 try{const data=await api('/users/'+id);if(current(v)&&targetId.value===id){target.value=data;selectedRoles.value=data.roles||[]}}
 catch(e){if(current(v))roleError.value=(e as Error).message}finally{if(current(v))targetBusy.value=false}
}
async function assignRoles(){
 if(!target.value||saving.value)return
 const v=version(),id=target.value.id,roles=[...selectedRoles.value];saving.value=true
 try{await ElMessageBox.confirm('将用户“'+target.value.username+'”的角色更新为：'+roles.join('、')+'。','确认角色分配',{confirmButtonText:'保存分配',cancelButtonText:'取消'});if(!current(v))return
 saving.value=true;await api('/admin/users/'+id+'/roles','PUT',{roles});if(!current(v))return;assigning.value=false;ElMessage.success('角色已更新');await load()
 }catch(e){if(current(v)&&e instanceof Error)roleError.value=e.message}finally{if(current(v))saving.value=false}
}
watch(targetId,()=>{target.value=null;selectedRoles.value=[]})
watch(drawer,open=>{if(!open){++detailSequence;inspected.value=null;detail.value=null;syncingTracking.value=false}})
watch(()=>props.revision,load)
watch(sessionVersion,()=>{++sequence;++detailSequence;rows.value=[];drawer.value=false;editing.value=false;decision.value=null;violation.value=null;violationReason.value='';violationError.value='';violationAction.value='WARN';banDays.value=7;assigning.value=false;saving.value=false;uploadingIcon.value=false;syncingTracking.value=false},{flush:'sync'})
onBeforeUnmount(()=>{alive=false;++sequence;++detailSequence})
onMounted(load)
</script>
<template>

 <section class="table-card operations-panel">
  <div class="resource-toolbar">
   <el-form inline @submit.prevent="search">
    <el-form-item v-if="resourceKey==='reviews'" label="交易类型"><el-segmented v-model="filters.type" :options="[{label:'线下预约',value:'MEETUP'},{label:'线上订单',value:'ONLINE'}]" @change="changeType"/></el-form-item>
    <el-form-item v-if="config.search"><el-input v-model="filters.keyword" :prefix-icon="Search" :placeholder="config.searchHint||searchHints[resourceKey]||'搜索关键词'" aria-label="搜索记录" clearable @clear="search"/></el-form-item>
    <el-form-item v-if="statusOptions.length"><el-select v-model="filters.status" placeholder="全部状态" aria-label="记录状态" clearable style="width:150px" @change="search"><el-option v-for="o in statusOptions" :key="String(o.value)" :label="o.label" :value="o.value"/></el-select></el-form-item>
    <details v-if="resourceKey==='logs'" class="advanced-filters"><summary>更多筛选<span v-if="filters.operatorId||dateRange?.length"> · 已设置</span></summary><div>    <el-form-item v-if="resourceKey==='logs'"><el-input v-model="filters.operatorId" placeholder="操作人编号" inputmode="numeric" style="width:140px"/></el-form-item>
    <el-form-item v-if="resourceKey==='logs'"><el-date-picker v-model="dateRange" type="datetimerange" value-format="YYYY-MM-DDTHH:mm:ss" start-placeholder="开始时间" end-placeholder="结束时间" @change="search" style="width:340px"/></el-form-item></div></details><el-form-item v-if="config.search||statusOptions.length"><el-button native-type="submit" type="primary" :loading="busy">查询</el-button><el-button v-if="filtersChanged" :disabled="busy" @click="resetFilters">清除筛选</el-button></el-form-item>
   </el-form>
   <div class="resource-actions"><span class="result-count" v-if="!error&&!busy&&count">{{hasAppliedFilters?'匹配':'共'}} {{count}} 条</span><a v-if="resourceKey==='logistics'&&can('system:config:view')" href="#/service-settings" class="resource-settings-link">查询服务设置</a><el-button v-if="config.fields&&can(config.createPermission)" type="primary" :icon="Plus" :loading="preparing" @click="edit()">新增</el-button><el-button v-if="resourceKey==='roles'" @click="assigning=true;targetId='';target=null;roleError=''">分配用户角色</el-button></div>
  </div>
  <el-alert v-if="error" :title="error" type="error" show-icon :closable="false"><el-button link :icon="Refresh" @click="load">重新加载</el-button></el-alert>
  <div v-if="!busy&&!error&&!visibleRows.length" class="list-blank" role="status">
   <span>{{hasAppliedFilters?'没有匹配的记录':resourceKey==='reviews'?(applied.type==='MEETUP'?'暂无线下预约评价':'暂无线上订单评价'):'暂无记录'}}</span>
  </div>
  <template v-if="!error&&(busy||visibleRows.length)">
  <RecordCards :rows="visibleRows" :fields="mobileFields" :status="mobileStatus" :busy="busy" @inspect="inspect"/>
  <el-table class="record-responsive-table" :data="visibleRows" row-key="id" v-loading="busy" empty-text="暂无符合条件的记录" :highlight-current-row="true">
   <el-table-column v-for="column in listColumns" :key="column.key" :label="column.name" :min-width="columnWidth(column)" :align="column.kind==='money'?'right':'left'" show-overflow-tooltip>
    <template #default="{row}"><el-image v-if="column.kind==='image'&&categoryArtwork(row.name,row[column.key])" class="category-table-image" :src="safeUrl(categoryArtwork(row.name,row[column.key]))" fit="contain" :preview-src-list="[safeUrl(categoryArtwork(row.name,row[column.key]))]" preview-teleported><template #error><span>图片不可用</span></template></el-image><span v-else-if="column.kind==='image'">未设置</span><el-rate v-else-if="column.kind==='rating'" :model-value="Number(row[column.key])" disabled/><el-tag v-else-if="column.kind==='status'" :type="tone(row[column.key])">{{text(row[column.key],column.key)}}</el-tag><el-button v-else-if="column.key===recordLinkKey" class="record-link" link type="primary" @click.stop="inspect(row)">{{row[column.key]?text(row[column.key],column.key):'查看详情'}}</el-button><span v-else>{{column.kind==='money'?amount(row[column.key]):text(row[column.key],column.key)}}</span></template>
   </el-table-column>
   <el-table-column v-if="!recordLinkKey" label="操作" width="110" fixed="right"><template #default="{row}"><el-button link type="primary" @click="inspect(row)">查看详情</el-button></template></el-table-column>
   <template #empty><span>正在加载…</span></template>
  </el-table>
  </template>
  <div v-if="count>20" class="table-footer"><span>第 {{page}} / {{Math.ceil(count/20)}} 页</span><el-pagination :pager-count="5" v-model:current-page="page" :total="count" :page-size="20" layout="prev, pager, next" @current-change="revealList();!config.local&&load()"/></div>
 </section>
 <el-drawer v-model="drawer" :title="config.name+' · 详情'" size="min(720px, 100vw)" destroy-on-close>
  <el-skeleton v-if="detailBusy" :rows="8" animated/>
  <el-alert v-else-if="detailError" :title="detailError" type="error" :closable="false"><el-button v-if="inspected" @click="inspect(inspected)">重新加载</el-button></el-alert>
  <div v-else-if="detail">
   <div v-if="detailImages.length" class="detail-images"><ProtectedImage v-for="url in detailImages" :key="url" :src="url"/></div>
   <el-descriptions :column="1" border><el-descriptions-item v-for="key in primaryDetailFields" :key="key" :label="detailFieldName(key)"><span class="long-text">{{text(detail[key],key)}}</span></el-descriptions-item></el-descriptions>
   <details v-if="referenceDetailFields.length" class="detail-references"><summary>更多记录信息</summary><el-descriptions :column="1" border><el-descriptions-item v-for="key in referenceDetailFields" :key="key" :label="detailFieldName(key)"><span class="long-text">{{text(detail[key],key)}}</span></el-descriptions-item></el-descriptions></details>
   <div v-if="resourceKey==='logistics'" class="tracking-controls"><el-button type="primary" :loading="syncingTracking" :disabled="!detail.trackingAvailable||!detail.canSync" @click="syncTracking">同步承运商轨迹</el-button><p v-if="!detail.trackingAvailable">物流查询尚未启用，请先配置查询服务。</p><p v-else-if="!detail.canSync">已读取最近记录，30 分钟后可再次向承运商查询。</p></div>
    <section v-if="detail.trackRecords?.length" class="track-section"><h3>物流轨迹</h3><el-timeline><el-timeline-item v-for="(track,i) in detail.trackRecords" :key="i" :timestamp="date(track.time||track.acceptTime||track.createdAt)">{{track.statusDesc||track.description||track.context||track.status}} {{track.location}}</el-timeline-item></el-timeline></section>
   <el-alert v-if="resourceKey==='inventory'&&['LOCKED','SOLD'].includes(detail.status)" title="交易锁定或已售出的商品，请从交易纠纷处理。" type="info" :closable="false" show-icon/>

  </div>
  <template v-if="detail&&!detailBusy&&!detailError&&(config.fields||config.deletePermission||['inventory','reviews','reports'].includes(resourceKey))" #footer>
   <div class="drawer-actions">
    <el-button v-if="config.fields&&can(config.editPermission)" :disabled="preparing" @click="edit(detail)">编辑</el-button><el-button v-if="config.deletePermission&&can(config.deletePermission)&&!detail.builtIn" type="danger" plain @click="remove(detail)">删除</el-button>
    <template v-if="resourceKey==='inventory'&&can('system:goods:approve')"><el-button v-if="['APPROVED','PENDING','REJECTED'].includes(detail.status)" type="warning" :disabled="saving" @click="decide(detail,'OFFLINE','下架商品')">下架商品</el-button><el-button v-if="['OFFLINE','REJECTED','PENDING'].includes(detail.status)" type="primary" :disabled="saving" @click="decide(detail,'APPROVED','重新上架')">重新上架</el-button><el-button v-if="manageableGoodsStatuses.includes(detail.status)" type="danger" :disabled="saving" @click="openViolation(detail)">违规处理</el-button></template>
    <template v-if="resourceKey==='reviews'&&detail.status!=='VOIDED'"><el-button v-if="detail.status!=='HIDDEN'" type="warning" @click="decide(detail,'HIDDEN','隐藏评价')">隐藏评价</el-button><el-button v-if="detail.status!=='NORMAL'" type="primary" @click="decide(detail,'NORMAL','保留评价')">保留评价</el-button></template>
    <template v-if="resourceKey==='reports'&&detail.status==='PENDING'"><el-button @click="decide(detail,'REJECTED','举报不成立')">举报不成立</el-button><el-button type="primary" @click="decide(detail,'APPROVED','举报成立')">举报成立</el-button></template>
   </div>
  </template>
 </el-drawer>
 <el-dialog v-model="editing" :title="(editId?'编辑':'新增')+config.name.replace('管理','')" width="min(640px, 94vw)" :close-on-click-modal="false" :before-close="(done:()=>void)=>!saving&&!uploadingIcon&&done()">
  <el-alert v-if="formError" :title="formError" type="error" :closable="false"/>
  <el-form label-position="top" :disabled="saving||uploadingIcon" @submit.prevent="save">
   <el-form-item v-for="f in config.fields" :key="f.key" :label="f.name" :required="f.required">
    <el-switch v-if="f.kind==='switch'" v-model="form[f.key]"/>
    <el-input-number v-else-if="f.kind==='number'" v-model="form[f.key]" :min="0" :max="99999"/>
    <el-select v-else-if="f.kind==='select'" v-model="form[f.key]" filterable :clearable="f.key==='parentId'" :placeholder="f.key==='parentId'?'无上级分类（一级分类）':'请选择'"><el-option v-for="o in fieldOptions(f)" :key="String(o.value)" :label="o.label" :value="o.value"/></el-select>
    <el-select v-else-if="f.kind==='permissions'" v-model="form[f.key]" multiple filterable collapse-tags collapse-tags-tooltip placeholder="搜索并选择权限" style="width:100%"><el-option v-for="o in options" :key="o.name" :label="o.description+' · '+o.name" :value="o.name"/></el-select>
    <div v-else-if="f.kind==='image'" class="category-image-editor"><el-image :src="safeUrl(categoryArtwork(form.name,form[f.key]))" fit="contain"><template #error><span>{{form[f.key]?'图片不可用':'未设置'}}</span></template></el-image><label class="category-image-upload">{{uploadingIcon?'上传中…':'上传分类图片'}}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" :disabled="saving||uploadingIcon" @change="uploadIcon"/></label><el-input v-model="form[f.key]" :maxlength="f.max" clearable placeholder="也可填写图片地址，留空使用默认图标"/></div>
    <el-input v-else v-model="form[f.key]" :type="f.kind==='textarea'?'textarea':'text'" :rows="3" :maxlength="f.max" show-word-limit :disabled="!!editId&&f.createOnly"/>
   </el-form-item>
  </el-form>
  <template #footer><el-button :disabled="saving||uploadingIcon" @click="editing=false">取消</el-button><el-button type="primary" :loading="saving" :disabled="!formValid||uploadingIcon" @click="save">保存</el-button></template>
 </el-dialog>
 <el-dialog :model-value="!!decision" :title="decision?.name" width="min(520px, 94vw)" :close-on-click-modal="false" @update:model-value="(value:boolean)=>!value&&!saving&&(decision=null)">
  <p v-if="resourceKey==='reviews'">本次仅调整评价展示状态。</p>
  <el-input v-model="reason" type="textarea" :rows="4" placeholder="处理原因，5～200 字" maxlength="200" show-word-limit/>
  <el-alert v-if="decisionError" :title="decisionError" type="error" :closable="false"/>
  <template #footer><el-button :disabled="saving" @click="decision=null">取消</el-button><el-button type="primary" :loading="saving" :disabled="reason.trim().length<5||reason.trim().length>200" @click="submitDecision">确认处理</el-button></template>
 </el-dialog>
 <el-dialog :model-value="!!violation" title="违规处理" width="min(540px, 94vw)" :close-on-click-modal="false" @update:model-value="(value:boolean)=>!value&&!saving&&(violation=null)">
  <p>商品：{{violation?.title||'商品 #'+violation?.id}}<br>发布者编号：{{violation?.sellerId??'—'}}</p>
  <el-form label-position="top" @submit.prevent="submitViolation">
   <el-form-item label="处理方式" required><el-select v-model="violationAction" :disabled="saving" style="width:100%"><el-option label="下架商品并警告发布者" value="WARN"/><el-option label="下架商品并封禁发布者" value="BAN" :disabled="!can('system:user:ban')"/></el-select></el-form-item>
   <el-form-item v-if="violationAction==='BAN'" label="封禁天数（0 表示永久封禁）" required><el-input-number v-model="banDays" :min="0" :max="3650" :precision="0" :step="1" :disabled="saving"/></el-form-item>
   <el-form-item label="违规事实与处理依据" required><el-input v-model="violationReason" type="textarea" :rows="4" placeholder="填写已核实的违规事实，5～200 字" maxlength="200" show-word-limit :disabled="saving"/></el-form-item>
  </el-form>
  <el-alert v-if="violationAction==='BAN'" title="封禁后，该账号将无法继续使用平台。请核实违规事实和封禁期限。" type="warning" :closable="false" show-icon/>
  <el-alert v-if="violationError" :title="violationError" type="error" :closable="false" show-icon/>
  <template #footer><el-button :disabled="saving" @click="violation=null">取消</el-button><el-button type="danger" :loading="saving" :disabled="!violationValid" @click="submitViolation">{{violationAction==='BAN'?'下架并封禁':'下架并警告'}}</el-button></template>
 </el-dialog>
 <el-dialog v-model="assigning" title="分配用户角色" width="min(560px, 94vw)" :close-on-click-modal="false">
  <el-alert v-if="roleError" :title="roleError" type="error" :closable="false"/>
  <el-form label-position="top"><el-form-item label="用户编号"><el-input v-model="targetId" inputmode="numeric" placeholder="先查询需要分配角色的用户"><template #append><el-button :loading="targetBusy" @click="lookupUser">查询</el-button></template></el-input></el-form-item><template v-if="target"><p>当前用户：{{target.username}} · {{target.nickname}}</p><el-form-item label="角色"><el-select v-model="selectedRoles" multiple style="width:100%"><el-option v-for="r in rows" :key="r.id" :label="r.description||r.name" :value="r.name"/></el-select></el-form-item></template></el-form>
  <template #footer><el-button :disabled="saving" @click="assigning=false">取消</el-button><el-button type="primary" :disabled="!target||!selectedRoles.length" :loading="saving" @click="assignRoles">保存分配</el-button></template>
 </el-dialog>
</template>

<style scoped>
.detail-references{margin-top:20px}.detail-references summary{display:flex;align-items:center;gap:8px;min-height:44px;font-size:14px;color:var(--brand-muted);cursor:pointer;list-style:none}.detail-references summary::after{content:"＋";margin-left:auto}.detail-references[open] summary::after{content:"−"}.detail-references summary:focus-visible{outline:2px solid var(--brand-accent);outline-offset:2px}

.advanced-filters{font-size:14px;color:var(--brand-muted)}.advanced-filters summary{cursor:pointer;min-height:40px;display:flex;align-items:center;list-style:none}.advanced-filters>div{display:flex;flex-wrap:wrap;gap:14px;padding:12px 0}.advanced-filters .el-form-item{max-width:100%}@media(max-width:600px){.advanced-filters{width:100%}.advanced-filters :deep(.el-date-editor){width:100%!important;min-width:0}}

.resource-settings-link{color:var(--brand-ink);font-size:14px;text-underline-offset:3px}

.tracking-controls{margin:18px 0}.tracking-controls p{font-size:14px;line-height:1.7;color:var(--brand-muted)}
.category-image-editor{display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center;gap:12px;width:100%}
.category-image-editor>.el-image{width:64px;height:64px;border:1px solid var(--field-border);border-radius:var(--field-radius);background:var(--brand-canvas)}
.category-image-editor>.el-input{grid-column:1/-1}
.category-image-upload{position:relative;display:inline-flex;align-items:center;justify-content:center;justify-self:start;min-height:var(--el-component-size);padding:8px 14px;border:1px solid var(--field-border);border-radius:var(--field-radius);background:var(--brand-paper);color:var(--brand-ink);font-size:14px;cursor:pointer;overflow:hidden}
.category-image-upload input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.category-image-upload:hover{border-color:var(--field-hover)}
.category-image-upload:focus-within{border-color:var(--field-focus);box-shadow:var(--field-ring)}
.category-image-upload:has(input:disabled){opacity:.55;cursor:default}
.category-image-upload input:disabled{cursor:default}
</style>
