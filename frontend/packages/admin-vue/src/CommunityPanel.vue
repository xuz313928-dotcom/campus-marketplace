<script setup lang="ts">
import RecordCards from './RecordCards.vue'
import { ref,watch,onMounted } from 'vue'
import { ElMessage,ElMessageBox } from 'element-plus'
import { api,sessionVersion,safeUrl,date,type Row } from './api'
const props=defineProps<{revision:number}>()
const counts=ref<Record<string,number>|null>(null)
const states=['','PENDING','APPROVED','REJECTED']
const status=ref(''),page=ref(1),total=ref(0),rows=ref<Row[]>([]),loading=ref(false),error=ref(''),selected=ref<Row|null>(null),drawer=ref(false),detailLoading=ref(false),detailError=ref(''),acting=ref(false)
let generation=0,detailGeneration=0
const statusName=(value:string)=>({'':'全部动态',PENDING:'待审核',APPROVED:'已发布',REJECTED:'未通过'}[value]||value)
async function load():Promise<void>{
 const current=++generation
 loading.value=true;error.value=''
 try{
  const result=await api('/posts/manage?page='+(page.value-1)+'&size=20'+(status.value?'&status='+status.value:''))
  if(current!==generation)return
  if(!Array.isArray(result?.content)||!Number.isInteger(result.totalElements)||result.totalElements<0)throw new Error('动态数据未完整返回')
  const last=Math.max(1,Math.ceil(result.totalElements/20))
  if(page.value>last){page.value=last;await load();return}
  const stats=result.statusCounts
  counts.value=stats&&states.slice(1).every(key=>Number.isInteger(stats[key])&&stats[key]>=0)
   ?{...stats,'':stats.PENDING+stats.APPROVED+stats.REJECTED}:null
  rows.value=result.content;total.value=result.totalElements
 }catch(e){
  if(current===generation){error.value=(e as Error).message;rows.value=[];total.value=0;counts.value=null}
 }finally{if(current===generation)loading.value=false}
}
const inspected=ref<Row|null>(null)
function revealList(){window.scrollTo(0,0)}
async function inspect(row:Row){inspected.value=row;const current=++detailGeneration;selected.value=null;drawer.value=true;detailLoading.value=true;detailError.value='';try{const result=await api('/posts/'+row.id);if(current===detailGeneration)selected.value=result;}catch(e){if(current===detailGeneration)detailError.value=(e as Error).message;}finally{if(current===detailGeneration)detailLoading.value=false;}}
async function review(approved:boolean){if(acting.value||!selected.value)return;const version=sessionVersion.value,post=selected.value;let reason='';try{if(approved)await ElMessageBox.confirm('确认已检查这条动态的文字、全部图片及视频内容？','通过审核',{type:'info'});else{const result=await ElMessageBox.prompt('请说明未通过的具体原因，作者可以看到。','退回动态',{inputType:'textarea',inputValidator:value=>!!value?.trim()&&value.length<=500||'请填写 1–500 字的原因'});reason=result.value.trim();}if(version!==sessionVersion.value||post.id!==selected.value?.id)return;acting.value=true;await api('/posts/'+post.id+'/approve?approved='+approved+(reason?'&reason='+encodeURIComponent(reason):''),'POST');if(version!==sessionVersion.value)return;ElMessage.success(approved?'已发布到校园社区':'审核结果已通知作者');drawer.value=false;await load();}catch(e){if(version===sessionVersion.value&&e!=='cancel'&&e!=='close')ElMessage.error((e as Error).message||'操作未完成');}finally{if(version===sessionVersion.value)acting.value=false;}}
watch(status,()=>{page.value=1;drawer.value=false;load()});watch(()=>props.revision,()=>load());watch(drawer,value=>{if(!value){detailGeneration++;inspected.value=null;selected.value=null;detailError.value='';detailLoading.value=false;}});watch(sessionVersion,()=>{generation++;detailGeneration++;counts.value=null;rows.value=[];selected.value=null;drawer.value=false;loading.value=false;acting.value=false;});onMounted(load)
</script>
<template>
 <section class="community-admin">
  <div class="community-toolbar" role="group" aria-label="动态审核状态">
   <button v-for="key in states" :key="key" type="button" :aria-pressed="status===key" @click="status=key">
    {{statusName(key)}}<span v-if="counts">{{counts[key]}}</span>
   </button>
   <span v-if="!counts&&!loading&&!error">{{total}} 条动态</span>
  </div>
  <el-alert v-if="error" :title="error" type="error" :closable="false"><el-button link @click="load">重试</el-button></el-alert>
  <div v-if="!loading&&!error&&!rows.length" class="list-blank" role="status">
   <span>{{status?'没有'+statusName(status)+'的动态':'暂无校园动态'}}</span>
   <el-button v-if="status&&counts?.['']!==0" @click="status=''">查看全部动态</el-button>
  </div>
  <template v-if="!error&&(loading||rows.length)">
  <RecordCards :rows="rows" :fields="row=>[{label:'发布者',value:row.authorName},{label:'发布时间',value:date(row.createdAt)}]" :status="row=>statusName(row.status)" :busy="loading" action-label="查看详情" @inspect="inspect"/>
  <el-table class="record-responsive-table" :data="rows" v-loading="loading" row-key="id" empty-text="正在加载…"><el-table-column label="动态" min-width="186"><template #default="{row}"><div class="post-cell"><el-image v-if="row.images?.[0]" :src="safeUrl(row.images[0])" fit="cover"/><span v-else class="post-placeholder">{{row.videoUrl?'视频':'文字'}}</span><div><strong>{{row.title}}</strong><small>{{row.videoUrl?'含视频 · ':''}}{{row.images?.length||0}} 张图片{{row.goodsId?' · 关联商品 #'+row.goodsId:''}}</small></div></div></template></el-table-column><el-table-column prop="authorName" label="发布者" min-width="100"/><el-table-column label="状态" width="94"><template #default="{row}"><el-tag :type="row.status==='APPROVED'?'success':row.status==='REJECTED'?'danger':'warning'">{{statusName(row.status)}}</el-tag></template></el-table-column><el-table-column label="发布时间" width="165"><template #default="{row}">{{date(row.createdAt)}}</template></el-table-column><el-table-column label="操作" width="95"><template #default="{row}"><el-button link type="primary" @click="inspect(row)">查看详情</el-button></template></el-table-column></el-table>
  </template>
  <el-pagination v-if="total>20" :pager-count="5" v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next" @current-change="revealList();load()"/>
  <el-drawer v-model="drawer" title="动态内容与审核" size="min(760px, 100%)" destroy-on-close :close-on-click-modal="!acting" :close-on-press-escape="!acting"><div><el-skeleton v-if="detailLoading" :rows="6" animated/><el-alert v-if="detailError" :title="detailError" type="error" :closable="false"><el-button v-if="inspected" @click="inspect(inspected)">重新加载</el-button></el-alert><template v-if="selected"><div class="post-meta"><el-tag>{{statusName(selected.status)}}</el-tag><span>{{selected.authorName}} · {{date(selected.createdAt)}}</span></div><h2>{{selected.title}}</h2><p class="post-full-text">{{selected.content}}</p><div v-if="selected.videoUrl" class="post-video"><video :src="safeUrl(selected.videoUrl)" :poster="safeUrl(selected.images?.[0])" controls preload="metadata"/><el-alert title="请播放视频并核对内容后再审核" type="info" :closable="false"/></div><div class="post-images"><el-image v-for="(url,index) in selected.images||[]" :key="url" :src="safeUrl(url)" :preview-src-list="selected.images.map(safeUrl)" :initial-index="index" fit="cover" preview-teleported/></div><el-alert v-if="selected.goodsId" :title="'关联商品 #'+selected.goodsId" type="info" :closable="false"/><el-alert v-if="selected.rejectReason" :title="'上次未通过原因：'+selected.rejectReason" type="warning" :closable="false"/></template></div><template #footer><div v-if="selected&&!detailLoading&&!detailError" class="review-actions"><el-button v-if="selected.status!=='REJECTED'" :disabled="acting" :loading="acting" type="danger" plain @click="review(false)">{{selected.status==='APPROVED'?'停止展示':'退回修改'}}</el-button><el-button v-if="selected.status!=='APPROVED'" :disabled="acting" :loading="acting" type="primary" @click="review(true)">通过并发布</el-button></div></template></el-drawer>
 </section>
</template>
<style scoped>
.post-cell strong{font-size:15px!important}.post-cell small,.community-toolbar>span{font-size:14px!important}@media(max-width:600px){.post-images{grid-template-columns:repeat(2,minmax(0,1fr))!important}.review-actions{flex-wrap:wrap}.review-actions .el-button{margin:0;min-height:44px}}

.community-admin{background:white;border:1px solid var(--brand-line);border-radius:12px;overflow:hidden}.community-toolbar{display:flex;align-items:center;gap:8px;padding:16px 20px;flex-wrap:wrap;border-bottom:1px solid var(--brand-line)}
.community-toolbar button{display:inline-flex;align-items:center;gap:8px;padding:0 13px;min-height:40px;border:none;background:transparent;font:inherit;font-size:14px;color:inherit;border-radius:8px;cursor:pointer}
.community-toolbar button:hover{background:var(--brand-canvas)}
.community-toolbar button span{min-width:22px;padding:0 5px;line-height:22px;border-radius:7px;background:var(--brand-fill);font-size:13px;font-variant-numeric:tabular-nums}
.community-toolbar button[aria-pressed=true]{color:var(--brand-accent-ink);background:var(--brand-accent-soft);font-weight:600}
.community-toolbar button[aria-pressed=true] span{background:var(--brand-paper)}
@media(max-width:600px){.community-toolbar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;padding:10px}.community-toolbar button{justify-content:center;padding:0 4px}}
.community-toolbar>span{font-size:12px;color:var(--brand-muted)}.post-cell{display:flex;gap:12px;align-items:center;padding:7px 0}.post-cell .el-image,.post-placeholder{width:60px;height:66px;flex-shrink:0;border-radius:5px}.post-placeholder{display:grid;place-items:center;background:var(--brand-fill);color:var(--brand-muted);font-size:12px}.post-cell strong{font-weight:600;font-size:13px}.post-cell small{display:block;color:var(--brand-muted);margin-top:8px;font-size:11px}.el-pagination{padding:20px;justify-content:flex-end}.post-meta{display:flex;gap:12px;align-items:center;font-size:12px;color:var(--brand-muted)}.post-full-text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;line-height:1.9;color:var(--brand-muted)}.post-video video{width:100%;max-height:430px;background:var(--brand-ink);color:var(--brand-paper)}.post-images{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}.post-images .el-image{width:100%;height:150px;border-radius:5px}.review-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:24px}.el-alert{margin-top:12px}
.post-cell>div:last-child{min-width:0;overflow-wrap:anywhere}.post-cell strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
</style>
