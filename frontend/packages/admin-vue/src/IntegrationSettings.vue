<script setup lang="ts">
import { ref, reactive, watch, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, sessionVersion, date, type Row } from './api'
const props=defineProps<{logisticsOnly?:boolean,revision?:number}>()
const services=ref<Row[]>([]),config=ref<Row|null>(null),loading=ref(false),saving=ref(false),checking=ref(''),error=ref(''),expanded=ref(false)
const form=reactive({customer:'',apiKey:'',enabled:false})
let alive=true,sequence=0
const current=(s:number,v:number)=>alive&&s===sequence&&v===sessionVersion.value
function fill(c:Row){config.value=c;Object.assign(form,{customer:c.customer||'',apiKey:'',enabled:c.enabled===true})}
async function load(){
 const s=++sequence,v=sessionVersion.value;loading.value=true;error.value=''
 try{const result=await api('/admin/integrations/status');if(current(s,v)){services.value=result.services;fill(result.logistics)}}
 catch(e){if(current(s,v))error.value=(e as Error).message}
 finally{if(current(s,v))loading.value=false}
}
watch(sessionVersion,()=>{sequence++;services.value=[];config.value=null;Object.assign(form,{customer:'',apiKey:'',enabled:false});saving.value=false;checking.value='';void load()},{immediate:true,flush:'sync'})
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
  <div class="integration-heading"><div><h3>{{logisticsOnly?'物流查询服务':'外部服务'}}</h3><p>{{logisticsOnly?'接入快递100，在订单内查询真实物流轨迹。':'查看配置与真实调用结果，按需执行自检。'}}</p></div><el-button v-if="logisticsOnly" :aria-expanded="expanded" @click="expanded=!expanded">{{expanded?'收起配置':'配置查询服务'}}</el-button><el-button v-else :disabled="saving||!!checking" @click="load">重新读取</el-button></div>
  <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon/>
  <div v-if="!logisticsOnly" class="service-grid">
   <article v-for="item in services" :key="item.id" class="service-card">
    <div class="service-title"><h4>{{item.name}}</h4><el-tag :type="item.configured?'success':'info'">{{item.configured?'已配置':'待配置'}}</el-tag></div>
    <p>{{item.note}}</p>
    <div v-if="item.lastCheck" class="service-result" :class="{failed:!item.lastCheck.success}"><strong>{{item.lastCheck.success?'自检通过':'自检未通过'}}</strong><p>{{item.lastCheck.message}}</p><time>{{date(item.lastCheck.checkedAt)}} · {{item.lastCheck.durationMs}} ms</time></div>
    <div v-else class="service-result"><span>{{item.id==='logistics'?'查询结果显示在对应订单中':'尚未执行自检'}}</span></div>
    <el-button v-if="item.id!=='logistics'" :loading="checking===item.id" :disabled="!item.configured||!!checking||saving" @click="test(item)">{{item.id==='payment'?'验证沙箱网关':item.id==='mail'?'发送自检邮件':'测试当前模型'}}</el-button>
    <el-button v-else @click="expanded=!expanded">{{expanded?'收起物流配置':'配置物流服务'}}</el-button>
   </article>
  </div>
  <el-form v-if="expanded&&config" class="logistics-config" label-position="top" :disabled="saving||!!checking" autocomplete="off" @submit.prevent="save">
   <h4>快递100 查询配置</h4>
   <div class="logistics-fields"><el-form-item label="Customer"><el-input v-model="form.customer" maxlength="100" placeholder="快递100 企业管理后台的 Customer" autocomplete="off"/></el-form-item><el-form-item label="授权 Key"><el-input v-model="form.apiKey" maxlength="200" type="password" show-password autocomplete="new-password" :placeholder="config.keyPresent?'已保存，留空保持不变':'填写接口授权 Key'"/></el-form-item></div>
   <div class="logistics-actions"><el-checkbox v-model="form.enabled">启用实时物流查询</el-checkbox><el-button type="primary" native-type="submit" :loading="saving">保存配置</el-button></div>
   <p>同一运单每 30 分钟最多向服务商查询一次。密钥加密保存，查询失败保留已有轨迹。</p>
   <a href="https://api.kuaidi100.com/document/5f0ffb5ebc8da837cbd8aefc" target="_blank" rel="noopener noreferrer">查看快递100官方接入说明 ↗</a>
  </el-form>
 </section>
</template>
<style scoped>
.integration-settings{background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:16px;padding:24px;margin-bottom:22px}.integration-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;margin-bottom:20px}.integration-heading h3{margin:0 0 8px;font-size:20px}.integration-heading p,.service-card p,.logistics-config p{margin:0;color:var(--brand-muted);font-size:14px;line-height:1.7}.service-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.service-card{padding:20px;border:1px solid var(--brand-line);border-radius:12px;display:flex;flex-direction:column;gap:16px}.service-title{display:flex;align-items:center;justify-content:space-between;gap:12px}.service-title h4{margin:0;font-size:16px}.service-result{flex:1;padding:14px;background:var(--brand-canvas);border-radius:8px;font-size:14px;color:var(--brand-muted);overflow-wrap:anywhere}.service-result strong{color:var(--brand-ink);display:block;margin-bottom:8px}.service-result.failed strong{color:var(--brand-danger)}.service-result time{display:block;font-size:13px;margin-top:10px;line-height:1.6}.service-card>.el-button{align-self:flex-start;max-width:100%;min-height:40px}.logistics-config{border-top:1px solid var(--brand-line);margin-top:24px;padding-top:22px}.logistics-config h4{font-size:17px;margin:0 0 20px}.logistics-fields{display:grid;grid-template-columns:1fr 1fr;gap:20px}.logistics-actions{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:18px}.logistics-config a{display:inline-block;color:var(--brand-accent-ink);margin-top:12px;font-size:14px;line-height:1.7}.integration-settings :deep(.el-alert){margin-bottom:18px}@media(max-width:650px){.integration-settings{padding:18px}.service-grid,.logistics-fields{grid-template-columns:1fr}.integration-heading{flex-wrap:wrap}.integration-heading p{max-width:30ch}.logistics-fields{gap:0}.logistics-actions{flex-wrap:wrap}.service-card{padding:17px}}
</style>
