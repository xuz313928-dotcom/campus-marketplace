<script setup lang="ts">
import { computed, reactive, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, sessionVersion, date, type Row } from './api'
const props=defineProps<{revision:number,view?:'overview'|'configure'}>()
const emit=defineEmits<{changed:[]}>()
const form=reactive({providerName:'',endpoint:'',model:'',apiKey:'',jsonMode:true})
const draft=ref<Row|null>(null),active=ref<Row|null>(null),loading=ref(false),busy=ref(false),error=ref(''),lastTest=ref<Row|null>(null)
const clockNow=ref(Date.now()),activationDeadline=ref(0)
let alive=true,sequence=0
const expiryTimer=setInterval(()=>{clockNow.value=Date.now()},1000)
const dirty=computed(()=>!!draft.value&&(!!form.apiKey||['providerName','endpoint','model','jsonMode'].some(key=>form[key as keyof typeof form]!==draft.value?.[key])))
const complete=computed(()=>!!form.endpoint.trim()&&!!form.model.trim()&&(!!form.apiKey.trim()||draft.value?.keyPresent))
const current=(s:number,v:number)=>alive&&s===sequence&&v===sessionVersion.value
const testExpired=computed(()=>draft.value?.testStatus==='PASSED'&&activationDeadline.value<=clockNow.value)
const canActivate=computed(()=>!!draft.value?.canActivate&&activationDeadline.value>clockNow.value&&!dirty.value&&!(active.value?.enabled&&active.value?.revision===draft.value?.revision))
const testStatusLabel=computed(()=>testExpired.value?'已过期，请重新测试':draft.value?.testStatus==='PASSED'?'通过':draft.value?.testStatus==='TESTING'?(busy.value?'测试中':'上次测试未完成，请重新测试'):draft.value?.testStatus==='FAILED'?'未通过':draft.value?.testStatus==='NOT_TESTED'?'尚未测试':'结果待确认')
const setupStep=computed(()=>dirty.value||!draft.value?.saved?'save':canActivate.value?'activate':active.value?.enabled&&active.value?.revision===draft.value?.revision?'active':'test')
const setupActionLabel=computed(()=>({save:'保存配置',test:'测试连接',activate:'启用模型',active:'当前配置已启用'})[setupStep.value])
function continueSetup(){if(setupStep.value==='save')void save();else if(setupStep.value==='test')void testConnection();else if(setupStep.value==='activate')void activate()}
function fill(value:Row){draft.value=value;clockNow.value=Date.now();const remaining=Number(value.activationRemainingMs);activationDeadline.value=clockNow.value+(Number.isFinite(remaining)?Math.max(0,remaining):0);Object.assign(form,{providerName:value.providerName||'',endpoint:value.endpoint||'',model:value.model||'',apiKey:'',jsonMode:value.jsonMode!==false})}
function clear(){activationDeadline.value=0;draft.value=null;active.value=null;lastTest.value=null;error.value='';loading.value=false;busy.value=false;Object.assign(form,{providerName:'',endpoint:'',model:'',apiKey:'',jsonMode:true})}
async function load(){
 const s=++sequence,v=sessionVersion.value;loading.value=true;error.value=''
 try{const value=await api('/admin/algorithms/assistant/config');if(!current(s,v))return;active.value=value.active;fill(value.draft);lastTest.value=null}
 catch(e){if(current(s,v))error.value=(e as Error).message}
 finally{if(current(s,v))loading.value=false}
}
watch(sessionVersion,()=>{sequence++;clear();void load()},{immediate:true,flush:'sync'})
watch(()=>props.revision,()=>{if(!dirty.value&&!busy.value)void load()})
onBeforeUnmount(()=>{alive=false;sequence++;form.apiKey='';clearInterval(expiryTimer)})
async function reload(){
 if(busy.value)return
 const v=sessionVersion.value
 if(dirty.value){try{await ElMessageBox.confirm('重新读取会放弃尚未保存的模型信息。','重新读取',{confirmButtonText:'放弃修改并读取',cancelButtonText:'保留修改'})}catch{return}}
 if(v!==sessionVersion.value)return
 await load()
}
async function save(){
 if(busy.value||loading.value||!draft.value)return
 busy.value=true;error.value='';const v=sessionVersion.value
 try{
  const value=await api('/admin/algorithms/assistant/config','PUT',{expectedRevision:draft.value?.revision??null,providerName:form.providerName.trim(),endpoint:form.endpoint.trim(),model:form.model.trim(),apiKey:form.apiKey.trim(),jsonMode:form.jsonMode})
  if(!alive||v!==sessionVersion.value)return
  fill(value);lastTest.value=null;ElMessage.success('草稿已保存，当前启用模型不受影响');emit('changed')
 }catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)busy.value=false}
}
async function testConnection(){
 if(busy.value||loading.value||dirty.value||!draft.value?.saved||!complete.value)return
 busy.value=true;error.value='';lastTest.value=null;const v=sessionVersion.value
 fill({...draft.value,canActivate:false,activationRemainingMs:0,testStatus:'TESTING',testMessage:'正在发起真实模型连通测试',testedAt:null,testLatencyMs:null})
 try{
  const value=await api('/admin/algorithms/assistant/config/test','POST',{revision:draft.value.revision})
  if(!alive||v!==sessionVersion.value)return
  fill(value.draft);lastTest.value=value;emit('changed')
 }catch(e){if(alive&&v===sessionVersion.value){error.value=(e as Error).message;draft.value={...draft.value,testStatus:'UNKNOWN',testMessage:'未取得完整测试结果，请重新读取或重新测试'}}}
 finally{if(alive&&v===sessionVersion.value)busy.value=false}
}
async function activate(){
 clockNow.value=Date.now()
 if(busy.value||loading.value||!canActivate.value)return
 busy.value=true;error.value='';const v=sessionVersion.value
 try{const value=await api('/admin/algorithms/assistant/config/activate','POST',{revision:draft.value?.revision});if(!alive||v!==sessionVersion.value)return;active.value=value;ElMessage.success('模型已启用，学生端立即生效');emit('changed')}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)busy.value=false}
}
async function disable(){
 if(busy.value||loading.value||!active.value?.enabled)return
 busy.value=true;error.value='';const v=sessionVersion.value
 try{const value=await api('/admin/algorithms/assistant/config/disable','POST',{revision:active.value.revision});if(!alive||v!==sessionVersion.value)return;active.value=value;ElMessage.success('模型已停用，学生端使用固定指引');emit('changed')}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)busy.value=false}
}
</script>
<template>
 <el-card class="ai-settings" shadow="never" v-loading="loading">
  <nav v-if="props.view==='configure'" class="settings-navigation"><a href="#/ai-settings">返回 AI 接入</a><el-button v-if="dirty||error" :disabled="busy||loading" @click="reload">重新读取配置</el-button></nav>
  <el-alert v-if="error" type="error" :title="error" :closable="false" show-icon class="settings-alert"/>
  <template v-if="props.view!=='configure'"><div class="settings-heading"><div><h3>{{active?.model||'尚未接入模型'}}</h3><p>{{active?.providerName||'模型服务'}}</p></div><el-tag :type="active?.enabled?'success':'info'">{{!active?'状态待确认':active.enabled?'已启用':'未启用'}}</el-tag></div><div class="config-actions"><a href="#/ai-configuration" class="configure-link">配置与测试</a><el-button v-if="active?.enabled" :loading="busy" :disabled="loading" @click="disable">停用模型</el-button></div><p class="settings-note">{{active?.enabled?'当前模型用于交易助手与 AI 客服。':'接入并启用模型后，可用于交易助手与 AI 客服。'}}</p><details v-if="active?.enabled" class="advanced-model-options"><summary>连接详情</summary><p>{{active.endpoint}}</p><p v-if="active.testedAt">最近测试 {{date(active.testedAt)}}</p></details></template>
  <template v-else>
  <el-form label-position="top" :disabled="busy||loading||!draft" autocomplete="off">
   <div class="model-fields"><el-form-item label="服务商备注"><el-input v-model="form.providerName" placeholder="填写你使用的模型服务商名称" maxlength="80"/></el-form-item><el-form-item label="模型ID"><el-input v-model="form.model" placeholder="填写服务商实际开放的准确模型ID" maxlength="160"/></el-form-item></div>
   <el-form-item label="完整API地址"><el-input v-model="form.endpoint" placeholder="https://服务商域名/v1/chat/completions" maxlength="500" autocomplete="off"/><span class="field-note">使用公网HTTPS完整Chat Completions地址，不能只填写域名。</span></el-form-item>
   <el-form-item label="API密钥"><el-input v-model="form.apiKey" type="password" show-password autocomplete="new-password" :placeholder="draft?.keyPresent?'已保存密钥，留空保持不变':'填写服务商提供的原始API密钥，无需Bearer前缀'" maxlength="8192"/><span v-if="draft?.keyPresent" class="field-note">留空保留已有密钥。</span></el-form-item>
   <details class="advanced-model-options"><summary>高级选项</summary>   <el-form-item><el-checkbox v-model="form.jsonMode">接口支持JSON输出模式</el-checkbox><span class="field-note">不支持response_format的兼容接口可关闭此项；返回内容仍须通过JSON与引用校验。</span></el-form-item></details>
  </el-form>
  <div class="config-actions"><el-button type="primary" :loading="busy" :disabled="loading||!draft||setupStep==='active'||setupStep==='test'&&!complete" @click="continueSetup">{{setupActionLabel}}</el-button><el-button v-if="setupStep==='active'" :disabled="busy||loading||!complete" @click="testConnection">重新测试</el-button></div>
  <p class="settings-note">连接测试会调用模型并消耗服务商额度；通过后 30 分钟内可启用。</p>
  <el-alert v-if="dirty&&draft?.saved" title="存在未保存修改，请先保存，再测试或启用" type="info" :closable="false" show-icon/>
  <el-alert v-if="testExpired" title="测试有效期已过，重新启用前请再次测试。当前启用模型不受影响。" type="warning" :closable="false" show-icon class="settings-alert"/>
  <el-alert v-if="lastTest" :title="lastTest.message" :type="lastTest.success&&!testExpired?'success':'warning'" :description="'本次请求耗时 '+lastTest.durationMs+' ms；'+(lastTest.success?(testExpired?'需重新测试':active?.enabled&&active?.revision===draft?.revision?'当前草稿已启用':'可启用当前草稿'):'未启用该草稿，当前模型不变')" :closable="false" show-icon class="settings-alert"/>
  <el-descriptions v-else-if="draft?.saved&&draft.testStatus" :column="2" size="small"><el-descriptions-item label="最近测试">{{testStatusLabel}}</el-descriptions-item><el-descriptions-item v-if="draft.testedAt" label="测试时间">{{date(draft.testedAt)}}</el-descriptions-item><el-descriptions-item v-if="draft.testMessage" label="说明">{{draft.testMessage}}</el-descriptions-item></el-descriptions>
  </template>
 </el-card>
</template>
<style scoped>
.settings-navigation{margin-bottom:20px}.settings-navigation a{display:inline-flex;align-items:center;min-height:44px;font-size:14px;text-decoration:none}.configure-link{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;background:var(--brand-ink);color:var(--brand-paper);border-radius:8px;text-decoration:none;font-size:14px}.advanced-model-options p{overflow-wrap:anywhere}.config-actions{margin-top:24px}.ai-settings :deep(.el-descriptions__table){table-layout:fixed;width:100%}.ai-settings :deep(.el-descriptions__cell){overflow-wrap:anywhere}.settings-navigation~.el-form{max-width:760px}

.advanced-model-options{font-size:14px;color:var(--brand-muted);margin:12px 0 22px}.advanced-model-options summary{cursor:pointer;padding:10px 0}.advanced-model-options .el-form-item{margin-top:12px}.field-note,.settings-note,.settings-heading p{font-size:14px!important}

.ai-settings{border:1px solid var(--brand-line);border-radius:16px}.settings-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.settings-heading h3{font-size:18px;color:var(--brand-accent-ink);margin:0 0 10px}.settings-heading p,.settings-note{font-size:12px;line-height:1.8;color:var(--brand-muted)}.active-model{border:1px solid var(--brand-line);border-radius:12px;padding:15px 16px;margin:18px 0 23px;background:var(--brand-canvas);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.active-model>div{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.active-model strong{font-size:14px;color:var(--brand-accent-ink);overflow-wrap:anywhere}.active-model span{font-size:12px;color:var(--brand-muted)}.active-model small{width:100%;color:var(--brand-muted);font-size:11px;line-height:1.7;overflow-wrap:anywhere}.model-fields{display:grid;grid-template-columns:1fr 1fr;gap:20px}.field-note{display:block;color:var(--brand-muted);font-size:11px;line-height:1.8;margin-top:7px}.config-actions{display:flex;flex-wrap:wrap;gap:10px}.config-actions .el-button{margin:0}.settings-alert{margin-top:16px}.settings-note{margin:14px 0}.ai-settings :deep(.el-form-item__label){color:var(--brand-muted);font-size:13px}.ai-settings :deep(.el-form-item__content){display:block}@media(max-width:650px){.model-fields{grid-template-columns:1fr;gap:0}.settings-heading{flex-wrap:wrap}.config-actions .el-button{flex:1;min-width:110px}}
</style>
