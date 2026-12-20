<script setup lang="ts">
import { ElUpload } from 'element-plus'
import 'element-plus/es/components/upload/style/css.mjs'
import RecordCards from './RecordCards.vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { UploadFilled, Search, Refresh, Document } from '@element-plus/icons-vue'
import { api, date, session, sessionVersion, type Row } from './api'
const props=defineProps<{revision:number,view?:'documents'|'search'}>()
const allowed=computed(()=>Array.isArray(session.value?.userInfo?.roles)&&session.value!.userInfo.roles.some((role:unknown)=>['ADMIN','ROLE_ADMIN','SUPER_ADMIN','ROLE_SUPER_ADMIN'].includes(String(role))))
const service=ref<Row|null>(null),statusLoading=ref(false),statusError=ref('')
const rows=ref<Row[]>([]),page=ref(1),total=ref(0),listLoading=ref(false),listError=ref(''),listLoaded=ref(false)
const uploadOpen=ref(false)
const uploadControl=ref<any>(null),file=ref<File|null>(null),title=ref(''),operation=ref(''),actionError=ref('')
const selectedId=ref(''),preview=ref<Row|null>(null),drawer=ref(false),previewLoading=ref(false),previewError=ref('')
const question=ref(''),limit=ref(5),searchResult=ref<Row|null>(null),searchLoading=ref(false),searchError=ref('')
const stateNames:Record<string,string>={INDEXING:'处理中',READY:'已就绪',FAILED:'处理失败'}
let alive=true,epoch=0,statusSequence=0,listSequence=0,previewSequence=0,searchSequence=0,pollGeneration=0
let statusPolling=false,listPolling=false,previewPolling=false,timer:ReturnType<typeof setInterval>|undefined
let uploadAttempt:{file:File,title:string,key:string}|null=null
const visibilityTarget=typeof document==='undefined'?null:document
const visible=()=>visibilityTarget?.visibilityState!=='hidden'
const current=(e:number,v:number)=>alive&&allowed.value&&e===epoch&&v===sessionVersion.value
const idValid=(id:unknown)=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(id)
const hitDocumentId=(id:unknown)=>typeof id==='number'&&Number.isSafeInteger(id)&&id>0?String(id):typeof id==='string'&&/^[1-9]\d{0,18}$/.test(id)?id:''
const integer=(value:unknown)=>Number.isInteger(value)&&Number(value)>=0
const errorText=(error:unknown)=>error instanceof Error?error.message:'操作未完成，请重新读取后重试'
const hasIndexing=computed(()=>Number(service.value?.indexingCount)>0||rows.value.some(row=>row.status==='INDEXING')||preview.value?.document?.status==='INDEXING')
const extensions=computed(()=>Array.isArray(service.value?.supportedTypes)?service.value!.supportedTypes.filter((type:unknown)=>typeof type==='string'&&['txt','md','pdf','docx'].includes(type.toLowerCase())):[])
const accept=computed(()=>extensions.value.map((type:string)=>'.'+type).join(','))
const uploadLimit=computed(()=>Number(service.value?.maxUploadBytes)>0?Number(service.value!.maxUploadBytes):0)
const canUpload=computed(()=>allowed.value&&!!file.value&&!!title.value.trim()&&title.value.trim().length<=200&&!operation.value&&!!service.value&&!statusError.value)
function readDoc(value:any){if(!value||!idValid(value.id)||typeof value.title!=='string'||typeof value.filename!=='string'||typeof value.revision!=='string'||!value.revision||!Object.hasOwn(stateNames,value.status)||typeof value.enabled!=='boolean'||!integer(value.chunkCount)||!integer(value.indexedChunkCount))throw new Error('文档响应格式异常，请刷新核对');return value as Row}
function readStatus(value:any){if(!value||typeof value.ready!=='boolean'||!['documentCount','publishedCount','chunkCount','indexingCount'].every(key=>integer(value[key]))||!Number.isSafeInteger(value.maxUploadBytes)||value.maxUploadBytes<1||!Array.isArray(value.supportedTypes)||value.supportedTypes.some((item:unknown)=>typeof item!=='string'))throw new Error('知识库状态返回异常，请重试');return value as Row}
function chunkValid(item:any){return item&&integer(item.chunkNo)&&typeof item.text==='string'&&(item.pageNumber==null||Number.isInteger(item.pageNumber)&&item.pageNumber>0)}
function stopPolling(){if(timer!==undefined)clearInterval(timer);timer=undefined;++pollGeneration;statusPolling=false;listPolling=false;previewPolling=false}
function syncPolling(){if(props.view==='search'||!alive||!allowed.value||!visible()||!hasIndexing.value){stopPolling();return}if(timer===undefined)timer=setInterval(()=>{if(!current(epoch,sessionVersion.value)||!visible()||operation.value)return;void loadStatus(true);void loadList(true);if(drawer.value&&preview.value?.document?.status==='INDEXING')void loadPreview(selectedId.value,true)},5000)}
function visibilityChanged(){if(!visible()){stopPolling();return}if(allowed.value&&hasIndexing.value){void refresh(true);syncPolling()}}
visibilityTarget?.addEventListener('visibilitychange',visibilityChanged)
watch(hasIndexing,syncPolling,{flush:'post'})
async function loadStatus(background=false){
 const quiet=background===true;if(!allowed.value||quiet&&(!visible()||statusLoading.value||statusPolling))return
 const s=++statusSequence,e=epoch,v=sessionVersion.value,g=pollGeneration;if(quiet)statusPolling=true;else{statusLoading.value=true;statusError.value=''}
 const active=()=>current(e,v)&&s===statusSequence&&(!quiet||g===pollGeneration&&visible())
 try{const value=readStatus(await api('/admin/knowledge/status'));if(active()){service.value=value;statusError.value=''}}catch(error){if(active())statusError.value=errorText(error)}finally{if(current(e,v)&&s===statusSequence){statusLoading.value=false;statusPolling=false}}
}
async function loadList(background=false){
 const quiet=background===true;if(!allowed.value||operation.value||quiet&&(!visible()||listLoading.value||listPolling))return
 const s=++listSequence,e=epoch,v=sessionVersion.value,g=pollGeneration,p=page.value;if(quiet)listPolling=true;else{listLoading.value=true;listError.value=''}
 const active=()=>current(e,v)&&s===listSequence&&(!quiet||g===pollGeneration&&visible())
 try{const value=await api('/admin/knowledge/documents?page='+(p-1)+'&size=20');if(!active())return;if(!Array.isArray(value?.content)||!integer(value.totalElements)||!integer(value.totalPages))throw new Error('文档列表返回异常，请重试');const data=value.content.map(readDoc),last=Math.max(1,value.totalPages);if(p>last){page.value=last;listLoading.value=false;listPolling=false;await loadList(quiet);return}rows.value=data;total.value=value.totalElements;listLoaded.value=true;listError.value=''}catch(error){if(active())listError.value=errorText(error)}finally{if(current(e,v)&&s===listSequence){listLoading.value=false;listPolling=false}}
}
function documentFields(row:Row){return [{label:'文档状态',value:stateNames[row.status]},{label:'更新时间',value:date(row.updatedAt)}]}
function documentState(row:Row){return row.enabled?'已发布':'草稿'}
function changePage(value:number){if(operation.value||!Number.isInteger(value)||value<1||value===page.value)return;page.value=value;void loadList()}
async function refresh(background=false){if(!allowed.value||operation.value)return;await Promise.all([loadStatus(background===true),...(props.view==='search'?[]:[loadList(background===true)])]);syncPolling()}
function removeFile(){if(operation.value)return;file.value=null;title.value='';uploadAttempt=null;uploadControl.value?.clearFiles()}
function chooseFile(value:{raw?:File}){
 if(operation.value||!allowed.value)return
 const raw=value.raw,extension=raw?.name.split('.').at(-1)?.toLowerCase();actionError.value=''
 if(!raw||!service.value||!extension||!extensions.value.includes(extension)||raw.size<1||raw.size>uploadLimit.value){actionError.value='请选择支持格式且大小在限制内的非空文档';file.value=null;uploadAttempt=null;uploadControl.value?.clearFiles();return}
 file.value=raw;title.value=raw.name.replace(/\.[^.]+$/,'').slice(0,200);uploadAttempt=null
}
function exceeded(){actionError.value='请先移除当前文件，再选择另一份文档'}
function newUploadKey(){return 'kb-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))}
async function upload(){
 if(!canUpload.value||!file.value)return
 const e=epoch,v=sessionVersion.value,raw=file.value,heading=title.value.trim();if(!uploadAttempt||uploadAttempt.file!==raw||uploadAttempt.title!==heading)uploadAttempt={file:raw,title:heading,key:newUploadKey()}
 const body=new FormData();body.append('file',raw);body.append('title',heading);body.append('clientRequestId',uploadAttempt.key)
 operation.value='upload';actionError.value='';++listSequence;listLoading.value=false;listPolling=false;let success=false
 try{const value=readDoc(await api('/admin/knowledge/documents','POST',body));if(!current(e,v))return;success=true;file.value=null;title.value='';uploadAttempt=null;uploadControl.value?.clearFiles();page.value=1;if(value.status==='FAILED')actionError.value=value.error||'文件已保存，但索引未完成，请查看失败原因并重试';else ElMessage.success('文档已上传，索引完成后需手动发布才会参与助手检索')}
 catch(error){if(current(e,v))actionError.value=errorText(error)}finally{if(current(e,v))operation.value=''}
 if(success&&current(e,v)){uploadOpen.value=false;await refresh()}
}
function setEnabled(row:Row,value:unknown){return updateDocument(row,'enabled',value===true)}
async function updateDocument(row:Row,kind:'index'|'enabled',enabled?:boolean){
 if(!allowed.value||operation.value||!idValid(row.id)||!row.revision||kind==='index'&&row.status==='INDEXING'||kind==='enabled'&&(typeof enabled!=='boolean'||enabled&&row.status!=='READY'||enabled===row.enabled))return
 const e=epoch,v=sessionVersion.value,id=row.id;operation.value=kind+':'+id;actionError.value='';if(selectedId.value===id){++previewSequence;previewLoading.value=false;previewPolling=false}++listSequence;listLoading.value=false;listPolling=false;let success=false
 try{
  if(kind==='index'&&row.status==='READY'){await ElMessageBox.confirm('重建期间文档暂不参与助手检索。索引完成后，请重新发布。','重建文档索引',{confirmButtonText:'重建索引',cancelButtonText:'保留当前索引',type:'warning'});if(!current(e,v))return}
  const value=readDoc(await api('/admin/knowledge/documents/'+encodeURIComponent(id)+'/'+kind,kind==='index'?'POST':'PUT',{expectedRevision:row.revision,...(kind==='enabled'?{enabled}:{})}));if(!current(e,v))return;if(value.id!==id)throw new Error('文档更新响应不匹配，请刷新核对');rows.value=rows.value.map(item=>item.id===id?value:item);if(preview.value?.document?.id===id)preview.value={document:value,chunks:[]};success=true;ElMessage.success(kind==='index'?'已提交索引任务':value.enabled?'文档已发布到助手知识库':'文档已停止参与助手检索')
 }catch(error){if(current(e,v)&&error!=='cancel'&&error!=='close')actionError.value=errorText(error)}finally{if(current(e,v))operation.value=''}
 if(success&&current(e,v)){++searchSequence;searchLoading.value=false;searchResult.value=null;await refresh();if(drawer.value&&selectedId.value===id)void loadPreview(id)}
}
async function loadPreview(id:string,background=false){
 const quiet=background===true;if(!allowed.value||!drawer.value||!idValid(id)||id!==selectedId.value||quiet&&(!visible()||previewLoading.value||previewPolling))return
 const s=++previewSequence,e=epoch,v=sessionVersion.value,g=pollGeneration;if(quiet)previewPolling=true;else{previewLoading.value=true;previewError.value=''}
 const active=()=>current(e,v)&&s===previewSequence&&drawer.value&&selectedId.value===id&&(!quiet||g===pollGeneration&&visible())
 try{const value=await api('/admin/knowledge/documents/'+encodeURIComponent(id));const doc=readDoc(value?.document);if(doc.id!==id||!Array.isArray(value.chunks)||value.chunks.some((chunk:any)=>!chunkValid(chunk)))throw new Error('文档内容返回异常，请重试');if(active()){preview.value={document:doc,chunks:value.chunks};previewError.value=''}}catch(error){if(active())previewError.value=errorText(error)}finally{if(current(e,v)&&s===previewSequence){previewLoading.value=false;previewPolling=false}}
}
function openDocument(row:Row){if(!allowed.value||operation.value||!idValid(row.id))return;++previewSequence;selectedId.value=row.id;preview.value=null;previewError.value='';drawer.value=true;void loadPreview(row.id)}
watch(drawer,value=>{if(!value){++previewSequence;preview.value=null;selectedId.value='';previewLoading.value=false;previewPolling=false;previewError.value=''}},{flush:'sync'})
async function search(){
 if(!allowed.value||searchLoading.value||!question.value.trim()||question.value.trim().length>600||!Number.isInteger(limit.value)||limit.value<1||limit.value>10)return
 const s=++searchSequence,e=epoch,v=sessionVersion.value;searchLoading.value=true;searchError.value='';searchResult.value=null
 try{const value=await api('/admin/knowledge/search','POST',{question:question.value.trim(),limit:limit.value});if(!current(e,v)||s!==searchSequence)return;if(!value||typeof value.vectorUsed!=='boolean'||typeof value.status!=='string'||!Array.isArray(value.hits)||value.hits.some((hit:any)=>!hitDocumentId(hit?.documentId)||!chunkValid(hit)||typeof hit.title!=='string'||!Number.isFinite(hit.score)))throw new Error('检索结果返回异常，请重试');searchResult.value={...value,hits:value.hits.map((hit:any)=>({...hit,documentId:hitDocumentId(hit.documentId)}))}}catch(error){if(current(e,v)&&s===searchSequence)searchError.value=errorText(error)}finally{if(current(e,v)&&s===searchSequence)searchLoading.value=false}
}
function reset(){uploadOpen.value=false;stopPolling();++epoch;++statusSequence;++listSequence;++previewSequence;++searchSequence;service.value=null;statusLoading.value=false;statusError.value='';rows.value=[];page.value=1;total.value=0;listLoading.value=false;listError.value='';listLoaded.value=false;file.value=null;title.value='';uploadAttempt=null;uploadControl.value?.clearFiles();operation.value='';actionError.value='';drawer.value=false;preview.value=null;selectedId.value='';previewLoading.value=false;previewError.value='';question.value='';limit.value=5;searchResult.value=null;searchLoading.value=false;searchError.value=''}
watch(()=>[sessionVersion.value,allowed.value],()=>{reset();const e=epoch,v=sessionVersion.value;void nextTick(()=>{if(current(e,v))void refresh()})},{immediate:true,flush:'sync'})
watch(()=>props.revision,()=>{if(!operation.value)void refresh()})
onBeforeUnmount(()=>{alive=false;visibilityTarget?.removeEventListener('visibilitychange',visibilityChanged);reset()})
</script>

<template>
 <div class="knowledge-workbench">
  <el-alert v-if="!allowed" title="当前账号没有知识库管理权限" type="warning" :closable="false" show-icon/>
  <template v-else>
   <div class="knowledge-overview"><div><el-tag :type="service?.ready?'success':'info'">{{statusLoading?'读取中':!service?'状态待确认':service.ready?'知识库可用':'服务待检查'}}</el-tag><span v-if="props.view!=='search'">已发布 {{service?.publishedCount??'—'}} 份</span></div><a :href="props.view==='search'?'#/knowledge':'#/knowledge-search'">{{props.view==='search'?'管理文档':'检索测试'}}</a></div>
   <el-alert v-if="statusError" :title="statusError" type="error" :closable="false" show-icon><el-button link @click="loadStatus()">重新读取状态</el-button></el-alert>
   <details class="knowledge-service-details"><summary>查看服务状态</summary><div class="service-details"><span>{{service?.engine||'引擎未读取'}}</span><span>Embedding：{{service?.model||'未读取'}}</span><span>维度 {{service?.dimensions??'—'}}</span></div><p class="service-message">{{service?.message||'正在读取连接状态。'}}</p><p>知识分段 {{service?.chunkCount??'—'}} · 处理中 {{service?.indexingCount??'—'}}</p></details>
   <template v-if="props.view==='search'">
<el-card shadow="never" class="search-card"><div class="section-heading"><div><h3>验证检索效果</h3><p>输入问题，检查已发布资料的检索结果。</p></div><el-icon><Search/></el-icon></div>
     <el-form label-position="top" @submit.prevent="search"><el-form-item label="问题"><el-input v-model="question" type="textarea" :rows="4" maxlength="600" show-word-limit placeholder="例如：双方确认交付后，信用什么时候更新？" :disabled="searchLoading"/></el-form-item><div class="search-controls"><span>最多返回</span><el-input-number v-model="limit" :min="1" :max="10" :precision="0" :disabled="searchLoading"/><el-button native-type="submit" type="primary" :icon="Search" :loading="searchLoading" :disabled="!question.trim()||question.trim().length>600">检索证据</el-button></div></el-form>
     <el-alert v-if="searchError" :title="searchError" type="error" :closable="false" show-icon/>
     <details class="supporting-details"><summary>检索范围</summary><p>仅检索已发布、索引就绪的文档，相关度用于排序。</p></details>
    </el-card>
<el-card v-if="searchResult" shadow="never" class="retrieval-results"><div class="section-heading"><div><h3>本次检索结果 <small>{{searchResult.hits.length}} 条</small></h3><p v-if="searchResult.message">{{searchResult.message}}</p></div><el-tag :type="searchResult.vectorUsed?'success':'info'">{{searchResult.vectorUsed?'向量检索':'未使用向量检索'}} · {{searchResult.elapsedMs??'—'}} ms</el-tag></div><el-empty v-if="!searchResult.hits.length" description="本次没有命中文档，请核对文档是否发布或调整问题" :image-size="65"/><article v-for="hit in searchResult.hits" :key="hit.documentId+':'+hit.generation+':'+hit.chunkNo" class="retrieval-hit"><div><h4>{{hit.title}}</h4><el-button link type="primary" :disabled="!!operation" @click="openDocument({id:hit.documentId})">查看文档</el-button></div><p class="hit-meta">文档 #{{hit.documentId}} · 分段 {{hit.chunkNo+1}}<template v-if="hit.pageNumber"> · 第 {{hit.pageNumber}} 页</template> · 相关度 {{hit.score.toFixed(3)}} · 版本 {{hit.generation}}</p><p class="document-text">{{hit.text}}</p></article></el-card>
   </template>
   <template v-else>
    <el-alert v-if="actionError&&!uploadOpen" :title="actionError" type="error" :closable="false" show-icon/>
    <el-card shadow="never" class="documents-card"><div class="section-heading"><div><h3>文档列表 <small v-if="!listLoading&&!listError&&total" class="result-count">共 {{total}} 份</small></h3></div><el-button type="primary" :disabled="!!operation||!service||!!statusError" @click="uploadOpen=true">上传文档</el-button></div>
     <el-alert v-if="listError" :title="listError" type="error" :closable="false" show-icon><el-button link @click="loadList()">重试</el-button></el-alert>
     <RecordCards :rows="rows" :fields="documentFields" :status="documentState" :busy="listLoading" @inspect="openDocument"/>
     <el-table class="record-responsive-table" :data="rows" v-loading="listLoading" row-key="id" :empty-text="listError?'文档未能读取，请重试':'暂无文档，点击上传文档添加资料'"><el-table-column label="文档" min-width="158"><template #default="{row}"><el-button class="document-title" link type="primary" @click="openDocument(row)">{{row.title}}</el-button><small class="filename">{{row.filename}}</small></template></el-table-column><el-table-column label="处理状态" min-width="94"><template #default="{row}"><el-tag :type="row.status==='FAILED'?'danger':row.status==='READY'?'success':'info'">{{stateNames[row.status]}}</el-tag></template></el-table-column><el-table-column label="发布状态" width="94"><template #default="{row}">{{row.enabled?'已发布':'草稿'}}</template></el-table-column><el-table-column label="更新时间" width="165"><template #default="{row}">{{date(row.updatedAt)}}</template></el-table-column><el-table-column label="操作" width="103" fixed="right"><template #default="{row}"><el-button link type="primary" @click="openDocument(row)">查看详情</el-button></template></el-table-column></el-table>
     <div v-if="!listError&&(hasIndexing||total>20)" class="documents-footer"><span>{{hasIndexing?'正在处理文档…':'第 '+page+' 页'}}</span><el-pagination v-if="total>20" :pager-count="5" :current-page="page" :page-size="20" :total="total" :disabled="listLoading||!!operation" layout="prev,pager,next" @current-change="changePage"/></div>
    </el-card>
    <el-dialog v-model="uploadOpen" title="上传知识文档" width="min(620px, 94vw)" :close-on-click-modal="!operation" :close-on-press-escape="!operation" :show-close="!operation">
     <el-alert v-if="actionError" :title="actionError" type="error" :closable="false" show-icon/>
<div class="upload-card"><p class="upload-intro">新文档先保存为草稿，核对内容后再发布。</p>
     <el-upload ref="uploadControl" drag :auto-upload="false" :show-file-list="false" :limit="1" :accept="accept" :on-change="chooseFile" :on-exceed="exceeded" :disabled="!!operation||!service||!!statusError"><el-icon class="upload-icon"><UploadFilled/></el-icon><div>{{file?file.name:'点击选择或拖入文档'}}</div><template #tip><div class="upload-tip">{{extensions.length?extensions.join(' / ').toUpperCase():'正在读取支持格式'}} · {{uploadLimit?(uploadLimit/1024/1024).toFixed(0)+' MiB 以内':'大小限制未读取'}}<br>扫描 PDF 暂不支持 OCR；请上传可提取文字的文档。</div></template></el-upload>
     <el-form label-position="top" @submit.prevent="upload"><el-form-item label="文档标题"><el-input v-model="title" maxlength="200" show-word-limit :disabled="!!operation||!file" placeholder="例如：校园交易流程与售后说明"/></el-form-item><div class="upload-actions"><span v-if="file">{{(file.size/1024).toFixed(1)}} KiB</span><el-button v-if="file" :disabled="!!operation" @click="removeFile">移除文件</el-button><el-button native-type="submit" type="primary" :loading="operation==='upload'" :disabled="!canUpload">上传并建立索引</el-button></div></el-form>
    </div>
    </el-dialog>
   </template>
<el-drawer v-model="drawer" title="文档原文与索引片段" size="min(760px, 95vw)"><el-alert v-if="previewError" :title="previewError" type="error" :closable="false" show-icon><el-button link @click="loadPreview(selectedId)">重新读取</el-button></el-alert><div v-loading="previewLoading"><template v-if="preview"><h2>{{preview.document.title}}</h2><p class="filename">{{preview.document.filename}} · {{stateNames[preview.document.status]}} · {{preview.document.enabled?'已发布':'未发布'}}</p><div v-if="props.view!=='search'" class="document-actions"><el-switch :model-value="preview.document.enabled" :disabled="!!operation||preview.document.status!=='READY'" active-text="已发布" inactive-text="草稿" @change="setEnabled(preview.document,$event)"/><el-button :loading="operation==='index:'+preview.document.id" :disabled="!!operation||preview.document.status==='INDEXING'" @click="updateDocument(preview.document,'index')">{{preview.document.status==='FAILED'?'重试处理':'重新建立索引'}}</el-button></div><el-alert v-if="preview.document.error" :title="preview.document.error" type="warning" :closable="false"/><article v-for="chunk in preview.chunks" :key="chunk.chunkNo" class="preview-chunk"><small>分段 {{chunk.chunkNo+1}}<template v-if="chunk.pageNumber"> · 第 {{chunk.pageNumber}} 页</template></small><p class="document-text">{{chunk.text}}</p></article><el-empty v-if="!preview.chunks.length" :description="preview.document.status==='INDEXING'?'正在解析和索引，请稍候':'尚无可展示的分段，请核对解析结果'"/></template><el-empty v-else-if="!previewLoading&&!previewError" description="请选择文档"/></div></el-drawer>
  </template>
 </div>
</template>

<style scoped>
.section-heading p,.service-details,.service-message,.search-controls>span,.hit-meta,.preview-chunk>small{font-size:13px!important}.knowledge-workbench :deep(.el-form-item__label){font-size:14px!important}.retrieval-hit h4{font-size:16px!important}.knowledge-overview a{min-height:44px;display:inline-flex;align-items:center}.documents-footer{line-height:1.7}

.knowledge-overview,.knowledge-overview>div{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.knowledge-overview{justify-content:space-between}.knowledge-overview span,.knowledge-overview a{font-size:14px}.knowledge-overview a{color:var(--brand-ink);text-underline-offset:3px}.knowledge-service-details{font-size:14px;color:var(--brand-muted)}.knowledge-service-details summary{cursor:pointer;padding:10px 0}.knowledge-service-details .service-details{padding-top:14px}.document-actions{display:flex;gap:20px;align-items:center;flex-wrap:wrap;margin:20px 0}.filename,.document-text,.index-progress,.search-note,.upload-tip,.documents-footer>span{font-size:14px!important}.document-title{font-size:15px!important}.documents-card :deep(.record-cards){padding:0}.search-card{max-width:900px}

.knowledge-workbench{display:grid;gap:20px;min-width:0}.knowledge-workbench :deep(.el-card){border-radius:16px;border-color:var(--brand-line)}.section-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:18px}.section-heading h2{font-size:23px;color:var(--brand-ink);margin:5px 0 9px}.section-heading h3{font-size:17px;margin:0;color:var(--brand-ink)}.section-heading p{margin:8px 0 0;font-size:12px;color:var(--brand-muted);line-height:1.8}.section-heading small{font-size:12px;font-weight:400;color:var(--brand-muted);margin-left:6px}.section-heading>.el-tag,.section-heading>.el-button{flex-shrink:0}.eyebrow{font-size:11px;color:var(--brand-muted);letter-spacing:1px}.service-details{display:flex;flex-wrap:wrap;gap:8px 22px;font-size:12px;color:var(--brand-muted);overflow-wrap:anywhere}.service-message{font-size:12px;color:var(--brand-muted);line-height:1.8;margin:10px 0 20px}.knowledge-metrics{display:grid;grid-template-columns:repeat(4,1fr);padding:18px 0 4px;border-top:1px solid var(--brand-line)}.knowledge-metrics>div{padding:0 20px;border-right:1px solid var(--brand-line)}.knowledge-metrics>div:first-child{padding-left:0}.knowledge-metrics>div:last-child{border:0}.knowledge-metrics span{display:block;font-size:12px;color:var(--brand-muted)}.knowledge-metrics strong{display:block;margin-top:9px;font-size:27px;font-weight:650;color:var(--brand-accent-ink)}.knowledge-tools{display:grid;grid-template-columns:1fr 1fr;gap:20px}.upload-icon{font-size:29px;color:var(--brand-muted);margin-bottom:10px}.upload-card :deep(.el-upload-dragger){padding:20px 15px;background:var(--brand-paper);border-color:var(--brand-line);font-size:13px;overflow-wrap:anywhere}.upload-tip,.search-note{font-size:11px;color:var(--brand-muted);line-height:1.8;margin:10px 0 16px}.upload-actions{display:flex;justify-content:flex-end;gap:10px;align-items:center}.upload-actions>span{font-size:11px;color:var(--brand-muted);margin-right:auto}.upload-actions .el-button{margin:0}.search-controls{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.search-controls>span{font-size:12px;color:var(--brand-muted)}.search-controls .el-input-number{width:100px}.search-controls>.el-button{margin-left:auto}.retrieval-hit,.preview-chunk{padding:16px 0;border-top:1px solid var(--brand-line)}.retrieval-hit>div{display:flex;justify-content:space-between;align-items:center;gap:12px}.retrieval-hit h4{font-size:14px;margin:0;color:var(--brand-accent-ink)}.hit-meta,.preview-chunk>small{font-size:11px;color:var(--brand-muted);line-height:1.8;overflow-wrap:anywhere}.document-text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.9;color:var(--brand-muted);margin:10px 0 0}.document-title{font-size:13px;font-weight:600;display:block;overflow-wrap:anywhere}.filename{display:block;font-size:11px;line-height:1.8;color:var(--brand-muted);overflow-wrap:anywhere;margin-top:5px}.index-progress{display:block;margin-top:6px;font-size:11px;color:var(--brand-muted)}.index-error{color:var(--brand-danger);font-size:11px;line-height:1.6;margin:5px 0;overflow-wrap:anywhere}.documents-footer{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-top:20px;flex-wrap:wrap}.documents-footer>span{font-size:11px;color:var(--brand-muted)}.knowledge-workbench :deep(.el-form-item__label){font-size:12px;color:var(--brand-muted)}.knowledge-workbench :deep(.el-alert){margin:10px 0}@media(max-width:1000px){.knowledge-tools{grid-template-columns:1fr}.section-heading h2{font-size:20px}}@media(max-width:550px){.section-heading{flex-wrap:wrap}.knowledge-metrics{grid-template-columns:repeat(2,1fr);gap:18px}.knowledge-metrics>div{padding:0;border:0}.knowledge-metrics strong{font-size:24px}.search-controls>.el-button{width:100%;margin:4px 0 0}.upload-actions{flex-wrap:wrap}}
</style>
