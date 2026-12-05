<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import { api, date, session, sessionVersion, type Row } from './api'
const props=defineProps<{revision:number,view?:'inbox'|'settings'}>()
const emit=defineEmits<{configure:[]}>()
const allowed=computed(()=>Array.isArray(session.value?.userInfo?.roles)&&session.value!.userInfo.roles.some((role:unknown)=>['ADMIN','ROLE_ADMIN','SUPER_ADMIN','ROLE_SUPER_ADMIN'].includes(String(role))))
const config=ref<Row|null>(null),configLoading=ref(false),configSaving=ref(false),configError=ref('')
const rows=ref<Row[]>([]),page=ref(1),total=ref(0),status=ref('WAITING'),listLoading=ref(false),listError=ref(''),listLoaded=ref(false)
const selectedId=ref(''),detail=ref<Row|null>(null),detailLoading=ref(false),detailError=ref(''),operation=ref(''),actionError=ref('')
const drafts=ref<Record<string,string>>({})
const draft=computed({get:()=>drafts.value[selectedId.value]||'',set:(value:string)=>{if(selectedId.value)drafts.value[selectedId.value]=value}})
const messagesViewport=ref<HTMLElement|null>(null)
function nearLatest(){const viewport=messagesViewport.value;return !viewport||viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight<72}
async function scrollLatest(isCurrent:()=>boolean){await nextTick();if(isCurrent()&&messagesViewport.value)messagesViewport.value.scrollTop=messagesViewport.value.scrollHeight}
const pendingMessages=new Map<string,{content:string,clientMessageId:string}>()
const statuses:Record<string,string>={AI:'AI 接待',WAITING:'待人工接待',HUMAN:'人工处理中',CLOSED:'已关闭'}
const filters=[{label:'待人工',value:'WAITING'},{label:'人工中',value:'HUMAN'},{label:'AI 接待',value:'AI'},{label:'已关闭',value:'CLOSED'},{label:'全部',value:''}]
let alive=true,epoch=0,configSequence=0,listSequence=0,detailSequence=0,actionSequence=0,messageCounter=0
let polling:ReturnType<typeof setInterval>|undefined,pollGeneration=0,listPolling=false,detailPolling=false
const visibilityTarget=typeof document==='undefined'?null:document
const pageVisible=()=>visibilityTarget?.visibilityState!=='hidden'
function stopPolling(){if(polling!==undefined)clearInterval(polling);polling=undefined;++pollGeneration;listPolling=false;detailPolling=false}
function poll(){if(props.view==='settings'||!alive||!allowed.value||!pageVisible())return;void loadList(true);if(selectedId.value&&detail.value?.status!=='CLOSED')void loadDetail(true)}
function startPolling(){if(props.view==='settings'||polling!==undefined||!alive||!allowed.value||!pageVisible())return;polling=setInterval(poll,5000)}
function visibilityChanged(){if(!pageVisible()){stopPolling();return}startPolling();poll()}
visibilityTarget?.addEventListener('visibilitychange',visibilityChanged)
function message(error:unknown){return error instanceof Error?error.message:'请求未完成，请重试'}
function validId(value:unknown){return typeof value==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(value)}
function current(e:number,v:number){return alive&&allowed.value&&e===epoch&&v===sessionVersion.value}
function validSummary(value:any):boolean{return value&&validId(value.id)&&typeof value.subject==='string'&&Object.hasOwn(statuses,value.status)}
function readConfig(value:any){if(!value||typeof value.aiEnabled!=='boolean'||typeof value.modelReady!=='boolean')throw new Error('客服配置返回格式异常，请重新读取');return value as Row}
function readDetail(value:any,id:string){
 if(!validSummary(value)||value.id!==id||!Array.isArray(value.messages)||value.messages.some((m:any)=>!m||!['USER','AI','STAFF','SYSTEM'].includes(m.role)||typeof m.content!=='string'||m.id==null))throw new Error('会话记录返回格式异常，请刷新重试')
 return value as Row
}
function stateTone(value:unknown):'warning'|'success'|'info'{return value==='WAITING'?'warning':value==='HUMAN'?'success':'info'}
function roleName(row:Row){return row.role==='AI'?(row.mode==='GROUNDED_MODEL'?'AI 客服':'平台规则指引'):({USER:'学生',STAFF:'人工客服',SYSTEM:'系统记录'} as Row)[row.role]||'消息'}
function citations(row:Row):Row[]{return Array.isArray(row.citations)?row.citations.filter((c:unknown)=>c&&typeof c==='object'&&typeof (c as Row).title==='string'):[]}
const context=computed(()=>detail.value?[detail.value.goodsId?`商品 #${detail.value.goodsId}`:'',detail.value.orderNo?`订单 ${detail.value.orderNo}`:'',detail.value.reservationId?`预约 #${detail.value.reservationId}`:''].filter(Boolean).join(' · '):'')
function staffId(value:unknown){if(typeof value==='number'&&(!Number.isSafeInteger(value)||value<=0))return '';return typeof value==='number'||typeof value==='string'?(/^[1-9]\d*$/.test(String(value))?String(value):''):''}
const assignedToMe=computed(()=>!!staffId(session.value?.userInfo?.id)&&staffId(detail.value?.assignedStaffId)===staffId(session.value?.userInfo?.id))
const conversationStatus=computed(()=>detail.value?.status==='HUMAN'?(assignedToMe.value?'由你接待':staffId(detail.value?.assignedStaffId)?'其他客服处理中':'人工归属待确认'):statuses[detail.value?.status]||'')
const statusNote=computed(()=>detail.value?.status==='HUMAN'?(assignedToMe.value?'该会话已由你接管，助手已停止自动回复，请继续人工处理。':staffId(detail.value?.assignedStaffId)?'该会话已由其他客服接管，助手已停止自动回复；你可以查看记录，回复由接管客服处理。':'会话处于人工接待状态，助手已停止自动回复；暂未确认接管人，请刷新记录核对后再回复。'):detail.value?.status==='CLOSED'?'会话已关闭，聊天记录已保留。':detail.value?.status==='WAITING'?'等待人工接待，助手会继续回复；模型不可用时提供平台规则指引。接管后由人工处理。':'当前由助手接待；申请人工后，等待期间仍可继续咨询，人工接管后停止自动回复。')
const canReply=computed(()=>allowed.value&&assignedToMe.value&&detail.value?.id===selectedId.value&&detail.value?.status==='HUMAN'&&!detailLoading.value&&!detailError.value&&!operation.value)
const canTakeover=computed(()=>!!detail.value&&['AI','WAITING'].includes(detail.value.status)&&!detailLoading.value&&!detailError.value&&!operation.value)
const canClose=computed(()=>!!detail.value&&detail.value.status!=='CLOSED'&&!detailLoading.value&&!detailError.value&&!operation.value)
async function loadConfig(){
 if(!allowed.value||configSaving.value)return
 const s=++configSequence,e=epoch,v=sessionVersion.value;configLoading.value=true;configError.value=''
 try{const result=readConfig(await api('/admin/support/config'));if(current(e,v)&&s===configSequence)config.value=result}
 catch(error){if(current(e,v)&&s===configSequence)configError.value=message(error)}
 finally{if(current(e,v)&&s===configSequence)configLoading.value=false}
}
async function saveAi(value:unknown){
 if(!allowed.value||!config.value||configLoading.value||configSaving.value||configError.value||typeof value!=='boolean'||value===config.value.aiEnabled||value&&!config.value.modelReady)return
 const s=++configSequence,e=epoch,v=sessionVersion.value;configSaving.value=true;configError.value=''
 try{const result=readConfig(await api('/admin/support/config','PUT',{aiEnabled:value}));if(current(e,v)&&s===configSequence)config.value=result}
 catch(error){if(current(e,v)&&s===configSequence)configError.value=message(error)}
 finally{if(current(e,v)&&s===configSequence)configSaving.value=false}
}
async function loadList(background=false){
 const quiet=background===true
 if(!allowed.value||quiet&&(!pageVisible()||listLoading.value||listPolling))return
 const s=++listSequence,e=epoch,v=sessionVersion.value,p=page.value,filter=status.value,g=pollGeneration
 if(quiet)listPolling=true;else listLoading.value=true
 if(!quiet)listError.value=''
 const active=()=>current(e,v)&&s===listSequence&&(!quiet||g===pollGeneration&&pageVisible())
 try{
  const result=await api('/admin/support/conversations?page='+(p-1)+'&size=20'+(filter?'&status='+encodeURIComponent(filter):''))
  if(!active())return
  if(!result||!Array.isArray(result.content)||!Number.isInteger(result.totalElements)||result.totalElements<0||result.content.some((row:unknown)=>!validSummary(row)))throw new Error('会话列表返回格式异常，请刷新重试')
  const last=Math.max(1,Math.ceil(result.totalElements/20))
  if(p>last){page.value=last;listPolling=false;listLoading.value=false;await loadList(quiet);return}
  rows.value=result.content;total.value=result.totalElements;listLoaded.value=true;listError.value=''
 }catch(error){if(active())listError.value=message(error)}
 finally{if(current(e,v)&&s===listSequence){listLoading.value=false;listPolling=false}}
}
function clearSelection(){++detailSequence;++actionSequence;detailPolling=false;selectedId.value='';detail.value=null;detailLoading.value=false;detailError.value='';operation.value='';actionError.value=''}
function changeStatus(value:string|number|boolean){const next=String(value);if(!filters.some(f=>f.value===next)||status.value===next)return;status.value=next;page.value=1;rows.value=[];total.value=0;listLoaded.value=false;clearSelection();void loadList()}
function changePage(value:number){if(!Number.isInteger(value)||value<1||value===page.value)return;page.value=value;rows.value=[];listLoaded.value=false;clearSelection();void loadList()}
async function selectConversation(row:Row){
 if(!allowed.value||!validSummary(row)||!rows.value.some(item=>item.id===row.id))return
 clearSelection();selectedId.value=row.id;await loadDetail()
}
async function loadDetail(background=false){
 const quiet=background===true
 if(!allowed.value||!validId(selectedId.value)||operation.value||quiet&&(!pageVisible()||detailLoading.value||detailPolling))return
 const id=selectedId.value,s=++detailSequence,e=epoch,v=sessionVersion.value,stick=!detail.value||nearLatest(),g=pollGeneration
 if(quiet)detailPolling=true;else detailLoading.value=true
 if(!quiet)detailError.value=''
 const active=()=>current(e,v)&&s===detailSequence&&id===selectedId.value&&(!quiet||g===pollGeneration&&pageVisible())
 try{const result=readDetail(await api('/admin/support/conversations/'+encodeURIComponent(id)),id);if(active()){const follow=stick&&(!quiet||nearLatest());detail.value=result;detailError.value='';if(follow)void scrollLatest(active)}}
 catch(error){if(active())detailError.value=message(error)}
 finally{if(current(e,v)&&s===detailSequence&&id===selectedId.value){detailLoading.value=false;detailPolling=false}}
}
function newMessageId(){return 'staff-'+Date.now().toString(36)+'-'+(++messageCounter).toString(36)+'-'+(globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2))}
async function act(kind:'takeover'|'messages'|'close'){
 if(!allowed.value||!detail.value||detail.value.id!==selectedId.value||operation.value||detailLoading.value||detailError.value)return
 if(kind==='takeover'&&!canTakeover.value||kind==='close'&&!canClose.value||kind==='messages'&&!canReply.value)return
 const content=draft.value.trim()
 if(kind==='messages'&&(!content||content.length>600)){actionError.value='回复内容需为 1 至 600 字';return}
 const id=selectedId.value,s=++actionSequence,d=++detailSequence,e=epoch,v=sessionVersion.value
 detailPolling=false
 const active=()=>current(e,v)&&s===actionSequence&&d===detailSequence&&selectedId.value===id
 operation.value=kind;actionError.value=''
 try{
  if(kind==='close'){
   await ElMessageBox.confirm('确认结束本次客服会话？现有聊天记录会保留，学生可另开新会话继续咨询。','关闭会话',{confirmButtonText:'关闭会话',cancelButtonText:'继续处理',type:'warning'})
   if(!active())return
  }
  let body:Row|undefined
  if(kind==='messages'){
   let pending=pendingMessages.get(id)
   if(!pending||pending.content!==content){pending={content,clientMessageId:newMessageId()};pendingMessages.set(id,pending)}
   body=pending
  }
  const result=readDetail(await api('/admin/support/conversations/'+encodeURIComponent(id)+'/'+kind,'POST',body),id)
  if(!active())return
  detail.value=result;void scrollLatest(active)
  if(kind==='messages'){drafts.value[id]='';pendingMessages.delete(id)}
  void loadList()
 }catch(error){if(active()&&error!=='cancel'&&error!=='close')actionError.value=message(error)}
 finally{if(active())operation.value=''}
}
function refresh(){if(!allowed.value)return;void loadConfig();if(props.view!=='settings'){void loadList();if(selectedId.value)void loadDetail()}}
function reset(){stopPolling();++epoch;++configSequence;++listSequence;clearSelection();config.value=null;configLoading.value=false;configSaving.value=false;configError.value='';rows.value=[];total.value=0;page.value=1;status.value='WAITING';listLoading.value=false;listLoaded.value=false;listError.value='';drafts.value={};pendingMessages.clear()}
watch(()=>[sessionVersion.value,allowed.value],()=>{
 reset();const e=epoch,v=sessionVersion.value
 // saveSession increments its version before replacing the token; read on the next microtask.
 void Promise.resolve().then(()=>{if(current(e,v)){refresh();startPolling()}})
},{immediate:true,flush:'sync'})
watch(()=>props.revision,()=>refresh(),{flush:'sync'})
onBeforeUnmount(()=>{alive=false;visibilityTarget?.removeEventListener('visibilitychange',visibilityChanged);reset()})
</script>

<template>
 <div class="support-workbench">
  <el-alert v-if="!allowed" type="warning" title="当前账号没有客服管理权限" :closable="false" show-icon/>
  <template v-else>
   <el-card v-if="props.view==='settings'" shadow="never" class="support-config">
    <div class="support-config-main"><div><h2>AI 客服接待</h2><p>开启后由 AI 接待，人工接管后停止自动回复。</p></div><div class="support-config-switch"><el-switch :model-value="config?.aiEnabled===true" :loading="configSaving" :disabled="!config||configLoading||!!configError||(!config.modelReady&&!config.aiEnabled)" active-text="开启" inactive-text="关闭" aria-label="AI客服接待开关" @change="saveAi"/></div></div>
    <div class="support-config-status"><el-tag :type="!config?'info':config.modelReady?'success':'warning'">{{configLoading?'正在读取配置':!config?'配置未读取':config.modelReady?'模型已就绪':'模型未配置或未就绪'}}</el-tag><span>{{config?.notice||'模型状态以服务端返回为准。'}}</span><el-button link type="primary" @click="emit('configure')">前往 AI 模型配置</el-button></div>
    <el-alert v-if="configError" type="error" :title="configError" :closable="false" show-icon><el-button link :loading="configLoading" @click="loadConfig">重新读取配置</el-button></el-alert>
   </el-card>
   <div v-else class="support-layout" :class="{'has-selection':!!selectedId}">
    <section class="support-inbox" aria-label="客服会话列表">
     <div class="support-inbox-heading"><div><h2>会话列表</h2><small>{{listLoaded?total+' 条':'尚未读取'}}</small></div><a class="support-settings-link" href="#/support-settings">接待设置</a></div>
     <el-segmented :model-value="status" :options="filters" class="support-filters" aria-label="客服会话状态筛选" @change="changeStatus"/>
     <el-alert v-if="listError" type="error" :title="listError" :closable="false" show-icon><el-button link @click="loadList()">重试</el-button></el-alert>
     <div v-loading="listLoading" class="support-list" :aria-busy="listLoading">
      <button v-for="row in rows" :key="row.id" type="button" class="support-row" :class="{selected:selectedId===row.id}" :aria-pressed="selectedId===row.id" @click="selectConversation(row)">
       <span class="support-row-top"><strong>{{row.subject}}</strong><el-tag size="small" :type="stateTone(row.status)">{{statuses[row.status]}}</el-tag></span>
       <span class="support-preview">{{row.lastMessagePreview||'暂无消息内容'}}</span><span class="support-row-meta">{{date(row.updatedAt)}}</span>
      </button>
      <el-empty v-if="listLoaded&&!listLoading&&!listError&&!rows.length" description="当前筛选下暂无客服会话" :image-size="70"/>
      <p v-else-if="!rows.length&&!listError" class="support-placeholder">{{listLoading?'正在读取会话…':'正在准备会话列表…'}}</p>
     </div>
     <el-pagination :current-page="page" :page-size="20" :total="total" :disabled="listLoading" layout="prev, pager, next" :pager-count="5" small @current-change="changePage"/>
    </section>
    <section class="support-conversation" aria-label="客服会话详情">
     <el-empty v-if="!selectedId" description="选择左侧会话，查看记录并跟进处理" :image-size="90"/>
     <template v-else>
      <div class="support-detail-heading"><el-button class="support-back" :disabled="!!operation" @click="clearSelection">返回会话列表</el-button><div><h2>{{detail?.subject||'读取客服会话'}}</h2><p>会话 #{{selectedId}}<span v-if="context"> · {{context}}</span></p></div><el-button :loading="detailLoading" :disabled="!!operation" @click="loadDetail()">刷新记录</el-button></div>
      <el-alert v-if="detailError" type="error" :title="detailError" :closable="false" show-icon><el-button link @click="loadDetail()">重新读取</el-button></el-alert>
      <div ref="messagesViewport" v-loading="detailLoading" class="support-messages" :aria-busy="detailLoading" role="log" aria-label="客服聊天记录" aria-live="polite">
       <template v-if="detail"><article v-for="item in detail.messages" :key="item.id" class="support-message" :class="'role-'+item.role.toLowerCase()"><div class="support-message-meta"><b>{{roleName(item)}}</b><time>{{date(item.createdAt)}}</time></div><p>{{item.content}}</p><details v-if="citations(item).length" class="support-citations"><summary>查看引用依据（{{citations(item).length}}）</summary><div v-for="(citation,index) in citations(item)" :key="citation.id||index"><b>{{citation.title}}</b><p v-if="citation.text">{{citation.text}}</p></div></details></article><el-empty v-if="!detail.messages.length&&!detailError&&!detailLoading" description="该会话尚无消息" :image-size="60"/></template>
       <p v-else-if="!detailError" class="support-placeholder">正在读取聊天记录…</p>
      </div>
      <div v-if="detail" class="support-composer">
       <div class="support-actions"><el-tag :type="stateTone(detail.status)">{{conversationStatus}}</el-tag><el-button v-if="['AI','WAITING'].includes(detail.status)" type="primary" :loading="operation==='takeover'" :disabled="!canTakeover" @click="act('takeover')">接管会话</el-button><el-button v-if="detail.status!=='CLOSED'" :loading="operation==='close'" :disabled="!canClose" @click="act('close')">关闭会话</el-button></div>
       <p class="support-status-note">{{statusNote}}</p>
       <el-alert v-if="actionError" type="error" :title="actionError" :closable="false" show-icon/>
       <el-form v-if="detail.status==='HUMAN'&&assignedToMe" @submit.prevent="act('messages')"><el-form-item label="人工回复" label-position="top"><el-input v-model="draft" type="textarea" :autosize="{minRows:3,maxRows:7}" maxlength="600" show-word-limit :disabled="!canReply" placeholder="结合会话与交易事实回复，最多 600 字"/></el-form-item><div class="support-send"><el-button native-type="submit" type="primary" :loading="operation==='messages'" :disabled="!canReply||!draft.trim()||draft.trim().length>600">{{actionError&&draft.trim()?'重试发送':'发送回复'}}</el-button></div></el-form>
      </div>
     </template>
    </section>
   </div>
  </template>
 </div>
</template>

<style scoped>
.support-config-status,.support-preview,.support-row-meta{font-size:14px!important}.support-row-top strong{font-size:15px!important}.support-settings-link{min-height:44px;display:inline-flex;align-items:center}.support-config-status>.el-button{min-height:44px}.support-detail-heading h2{overflow-wrap:anywhere}.support-inbox :deep(.el-pagination){flex-wrap:wrap;row-gap:8px}

.support-message>p{font-size:15px!important;line-height:1.8!important}.support-message.role-system>p{font-size:14px!important}.support-message-meta,.support-message-meta b,.support-status-note{font-size:13px!important}

.support-settings-link{font-size:14px;color:var(--brand-ink);text-underline-offset:3px;white-space:nowrap}.support-back{display:none}
@media(max-width:850px){.support-layout.has-selection .support-inbox{display:none}.support-layout:not(.has-selection) .support-conversation{display:none}.support-back{display:inline-flex}.support-list{max-height:none!important}.support-filters{font-size:13px!important}.support-row-top strong{font-size:15px!important}.support-preview{font-size:14px!important}.support-row-meta{font-size:13px!important}.support-detail-heading{flex-direction:column}.support-messages{max-height:50dvh!important}}

.support-workbench{display:grid;gap:20px;min-width:0}.support-workbench h2{font-size:17px;line-height:1.5;margin:0}.support-config-main{display:flex;justify-content:space-between;align-items:center;gap:20px}.support-config-main p{font-size:13px;line-height:1.7;color:var(--brand-muted);margin:6px 0 0}.support-config-switch{flex-shrink:0}.support-config-status{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:16px;font-size:12px;color:var(--brand-muted)}.support-config :deep(.el-alert){margin-top:14px}.support-layout{display:grid;grid-template-columns:minmax(270px,340px) minmax(0,1fr);gap:20px;align-items:start}.support-inbox,.support-conversation{min-width:0;border:1px solid var(--brand-line);border-radius:14px;background:var(--brand-paper);overflow:hidden}.support-inbox-heading,.support-detail-heading{padding:20px;display:flex;align-items:center;justify-content:space-between;gap:12px}.support-inbox-heading>div{display:flex;align-items:center;gap:10px}.support-inbox-heading small{color:var(--brand-muted);white-space:nowrap}.support-filters{display:flex;margin:0 14px 16px;min-width:0;font-size:12px;--el-segmented-padding:3px}.support-filters :deep(.el-segmented__item){padding:0 7px}.support-list{min-height:160px;max-height:580px;overflow:auto;overscroll-behavior:contain}.support-row{display:block;width:100%;text-align:left;background:white;border:0;border-top:1px solid var(--brand-line);padding:17px 20px;color:inherit}.support-row:hover{background:var(--brand-canvas)}.support-row.selected{background:var(--brand-fill);box-shadow:inset 3px 0 var(--brand-accent)}.support-row:focus-visible{outline:2px solid var(--brand-accent);outline-offset:-3px}.support-row-top{display:flex;align-items:start;gap:8px;justify-content:space-between}.support-row-top strong{font-size:13px;font-weight:600;line-height:1.6;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.support-row-top :deep(.el-tag){flex-shrink:0}.support-preview{display:block;font-size:12px;color:var(--brand-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:9px;line-height:1.6}.support-row-meta{display:block;font-size:11px;color:var(--brand-muted);margin-top:6px;overflow-wrap:anywhere}.support-inbox :deep(.el-pagination){padding:16px 10px;justify-content:center;border-top:1px solid var(--brand-line)}.support-inbox>:deep(.el-alert){border-radius:0}.support-detail-heading{border-bottom:1px solid var(--brand-line);align-items:start}.support-detail-heading>div{min-width:0}.support-detail-heading h2{overflow-wrap:anywhere}.support-detail-heading p{font-size:12px;color:var(--brand-muted);margin:7px 0 0;line-height:1.6;overflow-wrap:anywhere}.support-detail-heading>.el-button{flex-shrink:0}.support-messages{min-height:250px;max-height:520px;overflow:auto;padding:20px;display:flex;flex-direction:column;gap:20px;background:var(--brand-canvas);overscroll-behavior:contain}.support-message{max-width:92%;min-width:0;align-self:flex-start}.support-message-meta{display:flex;gap:12px;align-items:center;flex-wrap:wrap;font-size:11px;color:var(--brand-muted);margin-bottom:7px}.support-message-meta b{font-size:12px;font-weight:600;color:var(--brand-muted)}.support-message>p{margin:0;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:3px 12px 12px;padding:12px 14px;font-size:13px;line-height:1.85;white-space:pre-wrap;overflow-wrap:anywhere}.support-message.role-staff{align-self:flex-end}.support-message.role-staff>p{background:var(--brand-fill);border-color:var(--brand-line);border-radius:12px 3px 12px 12px}.support-message.role-system{align-self:center;max-width:100%}.support-message.role-system>p{padding:7px 12px;background:var(--brand-fill);border:0;color:var(--brand-muted);font-size:12px}.support-message.role-system .support-message-meta{justify-content:center}.support-citations{font-size:12px;line-height:1.7;color:var(--brand-muted);margin-top:10px;overflow-wrap:anywhere}.support-citations summary{cursor:pointer}.support-citations div{padding:10px 0;border-bottom:1px solid var(--brand-line)}.support-citations p{white-space:pre-wrap;margin:4px 0 0}.support-composer{padding:20px;border-top:1px solid var(--brand-line)}.support-actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.support-actions :deep(.el-button){margin-left:0}.support-status-note{font-size:12px;color:var(--brand-muted);line-height:1.7;margin:12px 0 16px}.support-composer :deep(.el-alert){margin-bottom:14px}.support-composer :deep(.el-form-item__content){min-width:0}.support-send{display:flex;justify-content:space-between;align-items:center;gap:14px}.support-send small{font-size:11px;line-height:1.6;color:var(--brand-muted)}.support-send>.el-button{flex-shrink:0}.support-placeholder{text-align:center;font-size:13px;line-height:1.7;color:var(--brand-muted);padding:35px 12px;margin:0}@media(max-width:1100px){.support-layout{grid-template-columns:minmax(245px,290px) minmax(0,1fr)}.support-filters{margin-inline:10px}.support-filters :deep(.el-segmented__item){padding-inline:5px}.support-detail-heading,.support-composer,.support-messages{padding:16px}}@media(max-width:850px){.support-layout{grid-template-columns:1fr}.support-list{max-height:280px}.support-message{max-width:96%}.support-config-main{align-items:flex-start}.support-config-main p{font-size:12px}.support-detail-heading{flex-wrap:wrap}}@media(max-width:420px){.support-config-main{flex-direction:column;gap:8px}.support-send{align-items:flex-start;flex-direction:column}.support-send>.el-button{align-self:flex-end}.support-inbox-heading{padding:16px}.support-filters{font-size:11px}}
</style>
