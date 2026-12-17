<script setup lang="ts">
import { ref, reactive, watch, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, sessionVersion, date, type Row } from './api'
const props=defineProps<{logisticsOnly?:boolean,revision?:number}>()
const services=ref<Row[]>([]),config=ref<Row|null>(null),loading=ref(false),saving=ref(false),checking=ref(''),error=ref(''),expanded=ref(false),selectedService=ref<Row|null>(null),serviceOpen=ref(false)
const form=reactive({customer:'',apiKey:'',enabled:false})
let alive=true,sequence=0
const current=(s:number,v:number)=>alive&&s===sequence&&v===sessionVersion.value
function openService(item:Row){selectedService.value=item;expanded.value=item.id==='logistics';serviceOpen.value=true}
function fill(c:Row){config.value=c;Object.assign(form,{customer:c.customer||'',apiKey:'',enabled:c.enabled===true})}
async function load(){
 if(saving.value||checking.value)return
 const s=++sequence,v=sessionVersion.value;loading.value=true;error.value=''
 try{const result=await api('/admin/integrations/status');if(current(s,v)){services.value=result.services;if(selectedService.value){selectedService.value=services.value.find(item=>item.id===selectedService.value?.id)||null;if(!selectedService.value)serviceOpen.value=false}fill(result.logistics)}}
 catch(e){if(current(s,v))error.value=(e as Error).message}
 finally{if(current(s,v))loading.value=false}
}
watch(sessionVersion,()=>{sequence++;serviceOpen.value=false;selectedService.value=null;expanded.value=false;services.value=[];config.value=null;Object.assign(form,{customer:'',apiKey:'',enabled:false});saving.value=false;checking.value='';void load()},{immediate:true,flush:'sync'})
watch(()=>props.revision,()=>{void load()})
onBeforeUnmount(()=>{alive=false;sequence++;form.apiKey=''})
async function save(){
 if(saving.value||checking.value||!config.value)return
 const v=sessionVersion.value;saving.value=true;error.value=''
 try{const c=await api('/admin/integrations/logistics','PUT',{expectedRevision:config.value.revision,...form});if(!alive||v!==sessionVersion.value)return;fill(c);const item=services.value.find(s=>s.id==='logistics');if(item)item.configured=c.configured;ElMessage.success(c.enabled?'物流查询配置已保存，可到订单同步运单':'物流查询已停用，原有轨迹保留')}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)saving.value=false}
}
async function test(item:Row){
 if(checking.value||saving.value)return
 const v=sessionVersion.value
 if(item.id==='mail'){
  try{await ElMessageBox.confirm('将向平台配置的发件邮箱发送一封自检邮件。','发送自检邮件',{confirmButtonText:'发送到发件邮箱',cancelButtonText:'取消'})}catch{return}
  if(!alive||v!==sessionVersion.value)return
 }
 checking.value=item.id;error.value=''
 try{const result=await api('/admin/integrations/test/'+item.id,'POST',{confirmSelfTest:item.id==='mail'});if(!alive||v!==sessionVersion.value)return;item.lastCheck=result;ElMessage[result.success?'success':'warning'](result.success?'自检完成':'自检未通过，请查看结果')}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)checking.value=''}
}
</script>
<template>
 <section class="integration-settings" v-loading="loading">
  <div v-if="logisticsOnly" class="integration-heading"><div><h3>物流查询服务</h3><p>在订单内查询物流轨迹。</p></div><el-button :aria-expanded="expanded" @click="expanded=!expanded">{{expanded?'收起配置':'配置查询服务'}}</el-button></div>
  <el-alert v-if="error&&!serviceOpen" :title="error" type="error" :closable="false" show-icon/>
  <div v-if="!logisticsOnly" class="service-list">
   <article v-for="item in services" :key="item.id" class="service-row"><div><h3>{{item.name}}</h3><span v-if="item.configured&&item.id!=='logistics'">{{item.lastCheck?(item.lastCheck.success?'最近自检通过':'最近自检未通过'):'尚未自检'}}</span></div><el-tag :type="!item.configured?'info':item.lastCheck?.success===false?'warning':'success'">{{item.configured?'已配置':'待配置'}}</el-tag><el-button @click="openService(item)">{{item.id==='logistics'?'配置':item.configured?'查看与自检':'查看详情'}}</el-button></article>
  </div>
  <el-drawer :model-value="serviceOpen||(logisticsOnly&&expanded)" @update:model-value="(value:boolean)=>{serviceOpen=value;if(logisticsOnly)expanded=value}" :title="selectedService?.name||'物流查询服务'" size="min(600px, 100vw)" :close-on-click-modal="!saving&&!checking" :close-on-press-escape="!saving&&!checking" :show-close="!saving&&!checking">
   <template v-if="selectedService"><p class="service-note">{{selectedService.note}}</p><el-alert v-if="error" :title="error" type="error" :closable="false" show-icon/>
    <template v-if="selectedService.id!=='logistics'"><div v-if="selectedService.lastCheck" class="service-result" :class="{failed:!selectedService.lastCheck.success}"><strong>{{selectedService.lastCheck.success?'自检通过':'自检未通过'}}</strong><p>{{selectedService.lastCheck.message}}</p><time>{{date(selectedService.lastCheck.checkedAt)}} · {{selectedService.lastCheck.durationMs}} ms</time></div><p v-else-if="selectedService.configured" class="service-note">尚未执行自检。</p><el-button v-if="selectedService.configured" :loading="checking===selectedService.id" :disabled="!selectedService.configured||!!checking||saving" @click="test(selectedService)">{{selectedService.id==='payment'?'验证沙箱网关':selectedService.id==='mail'?'发送自检邮件':'测试当前模型'}}</el-button><a v-if="selectedService.id==='ai'" href="#/ai-settings" class="service-config-link">管理 AI 接入</a></template>
   </template>
  <el-form v-if="expanded&&config" class="logistics-config" label-position="top" :disabled="saving||!!checking" autocomplete="off" @submit.prevent="save">
   <h4>快递100 查询配置</h4>
   <div class="logistics-fields"><el-form-item label="Customer"><el-input v-model="form.customer" maxlength="100" placeholder="快递100 企业管理后台的 Customer" autocomplete="off"/></el-form-item><el-form-item label="授权 Key"><el-input v-model="form.apiKey" maxlength="200" type="password" show-password autocomplete="new-password" :placeholder="config.keyPresent?'已保存，留空保持不变':'填写接口授权 Key'"/></el-form-item></div>
   <div class="logistics-actions"><el-checkbox v-model="form.enabled">启用实时物流查询</el-checkbox><el-button type="primary" native-type="submit" :loading="saving">保存配置</el-button></div>
   <details class="supporting-details"><summary>物流查询说明</summary><p>同一运单每 30 分钟可查询一次，失败时保留已有轨迹。</p></details>
   <a href="https://api.kuaidi100.com/document/5f0ffb5ebc8da837cbd8aefc" target="_blank" rel="noopener noreferrer">查看快递100官方接入说明 ↗</a>
  </el-form>
  </el-drawer>

 </section>
</template>
<style scoped>
.service-list{display:grid}.service-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:20px;padding:22px 0;border-bottom:1px solid var(--brand-line)}.service-row:first-child{padding-top:0}.service-row:last-child{border:0;padding-bottom:0}.service-row h3{margin:0 0 8px;font-size:17px}.service-row span,.service-note{font-size:14px;line-height:1.8;color:var(--brand-muted)}.service-row .el-button{min-height:44px}.service-note{margin-bottom:20px}.service-result{margin-bottom:20px}.service-config-link{display:inline-flex;align-items:center;min-height:44px;margin-left:16px;font-size:14px}.logistics-config{margin-top:0!important;border-top:0!important;padding-top:0!important}@media(max-width:600px){.service-row{grid-template-columns:minmax(0,1fr) auto;gap:14px}.service-row>.el-button{grid-column:1/-1;justify-self:end}.service-config-link{margin-left:0;display:flex}}

.integration-settings{background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:16px;padding:24px;margin-bottom:22px}.integration-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;margin-bottom:20px}.integration-heading h3{margin:0 0 8px;font-size:20px}.integration-heading p,.service-card p,.logistics-config p{margin:0;color:var(--brand-muted);font-size:14px;line-height:1.7}.service-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.service-card{padding:20px;border:1px solid var(--brand-line);border-radius:12px;display:flex;flex-direction:column;gap:16px}.service-title{display:flex;align-items:center;justify-content:space-between;gap:12px}.service-title h4{margin:0;font-size:16px}.service-result{flex:1;padding:14px;background:var(--brand-canvas);border-radius:8px;font-size:14px;color:var(--brand-muted);overflow-wrap:anywhere}.service-result strong{color:var(--brand-ink);display:block;margin-bottom:8px}.service-result.failed strong{color:var(--brand-danger)}.service-result time{display:block;font-size:13px;margin-top:10px;line-height:1.6}.service-card>.el-button{align-self:flex-start;max-width:100%;min-height:40px}.logistics-config{border-top:1px solid var(--brand-line);margin-top:24px;padding-top:22px}.logistics-config h4{font-size:17px;margin:0 0 20px}.logistics-fields{display:grid;grid-template-columns:1fr 1fr;gap:20px}.logistics-actions{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:18px}.logistics-config a{display:inline-block;color:var(--brand-accent-ink);margin-top:12px;font-size:14px;line-height:1.7}.integration-settings :deep(.el-alert){margin-bottom:18px}@media(max-width:650px){.integration-settings{padding:18px}.service-grid,.logistics-fields{grid-template-columns:1fr}.integration-heading{flex-wrap:wrap}.integration-heading p{max-width:30ch}.logistics-fields{gap:0}.logistics-actions{flex-wrap:wrap}.service-card{padding:17px}}
</style>
