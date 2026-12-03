<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import AiModelSettings from './AiModelSettings.vue'
import IntegrationSettings from './IntegrationSettings.vue'
import ExternalResearchPanel from './ExternalResearchPanel.vue'
import { api, sessionVersion, date, type Row } from './api'
const props=defineProps<{revision:number,initialSection?:string}>()
const emit=defineEmits<{sectionChange:[value:string]}>()
const sections=['risk','model','external','assistant','services']
const status=ref<Row>({}), rows=ref<Row[]>([]), knowledge=ref<Row[]>([]), error=ref(''), loadErrors=ref<Row>({}), busy=ref(false), training=ref(false), result=ref<Row|null>(null), page=ref(1), total=ref(0), section=ref(sections.includes(props.initialSection||'')?props.initialSection!:'risk')
watch(section,value=>emit('sectionChange',value))
watch(()=>props.initialSection,value=>{if(value&&sections.includes(value))section.value=value})
const selected=ref<Row|null>(null), reviewOpen=ref(false), label=ref(0), reason=ref(''), saving=ref(false), exporting=ref(false)
const report=computed<Row|null>(()=>result.value?.available&&result.value.report?result.value.report:status.value.report||null)
const reportHeading=computed(()=>result.value?.available&&result.value.report?'本次训练结果':result.value?'最近已保存报告（本次未生成新模型）':'最近已保存报告')
const readiness=computed<Row|null>(()=>status.value.trainingReadiness||null)
const excludedNames:Row={invalidIdentity:'身份缺失',dependentReviewer:'复核人非独立',invalidLabel:'标签无效',invalidTime:'时间无效',incompatibleFeatures:'特征不兼容',invalidReviewReason:'复核依据不足',duplicateGoods:'商品重复'}
const exclusions=computed(()=>Object.entries(status.value.sampleFiltering?.excluded||{}).filter(([,count])=>Number(count)>0).map(([key,count])=>`${excludedNames[key]||key} ${count}`).join('；'))
let sequence=0,alive=true
const levelNames:Row={HIGH:'重点核验',MEDIUM:'补充核验',LOW:'信号较低',INSUFFICIENT_DATA:'数据不足'}
const featureNames:Row={cancelRate30d:'30天取消率',breachRate30d:'30天责任违约率',counterpartyConcentration30d:'30天对手集中度',orders24h:'24小时下单数',priceDeviation:'同类同成色价格偏离',creditProbability:'信用概率',creditEvidence:'信用证据量'}
function parsed(value:string){try{return JSON.parse(value)||{}}catch{return {}}}
function number(value:unknown){return typeof value==='number'&&Number.isFinite(value)?value.toFixed(3):'—'}
function modeName(value:unknown){return value==='RULE_ONLY'?'仅规则':value==='VALIDATED_FUSION'?'规则 + 孤立森林':value?'未知模式':'未读取'}
function snapshotScore(row:Row){const value=parsed(row.resultJson);return value.riskScore??value.fusedScore??null}
function current(s:number,v:number){return alive&&s===sequence&&v===sessionVersion.value}
async function load(){
 const s=++sequence,v=sessionVersion.value;busy.value=true;loadErrors.value={}
 const endpoints=['/admin/algorithms/status','/admin/algorithms/assessments?page='+(page.value-1)+'&size=20','/admin/algorithms/knowledge']
 const names=['算法状态','决策快照','平台规则']
 try{
  const data=await Promise.allSettled(endpoints.map(path=>api(path)))
  if(!current(s,v))return
  data.forEach((entry,index)=>{
   if(entry.status==='rejected'){loadErrors.value[index]=names[index]+'读取失败：'+(entry.reason instanceof Error?entry.reason.message:String(entry.reason));return}
   if(index===0)status.value=entry.value
   if(index===1){rows.value=entry.value.content||[];total.value=entry.value.totalElements??0}
   if(index===2)knowledge.value=entry.value.rules||[]
  })
 }finally{if(current(s,v))busy.value=false}
}
watch(()=>[props.revision,sessionVersion.value],(value,old)=>{
 if(old&&value[1]!==old[1]){status.value={};rows.value=[];knowledge.value=[];total.value=0;page.value=1;training.value=false;saving.value=false;exporting.value=false;error.value='';loadErrors.value={}}
 result.value=null;selected.value=null;reviewOpen.value=false;void load()
},{immediate:true,flush:'sync'})
onBeforeUnmount(()=>{alive=false;sequence++})
async function train(){
 if(training.value||busy.value||readiness.value?.available===false)return
 training.value=true;error.value='';result.value=null;const v=sessionVersion.value
 try{const data=await api('/admin/algorithms/train','POST');if(alive&&v===sessionVersion.value){result.value=data;await load()}}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)training.value=false}
}
function review(row:Row){if(saving.value)return;selected.value=row;label.value=row.reviewLabel??0;reason.value=row.reviewReason||'';reviewOpen.value=true}
async function save(){
 if(!selected.value||selected.value.reviewLabel!=null||reason.value.trim().length<10||saving.value)return
 saving.value=true;error.value='';const v=sessionVersion.value,id=selected.value.id
 try{await api('/admin/algorithms/assessments/'+id+'/review','POST',{label:label.value,reason:reason.value.trim()});if(alive&&v===sessionVersion.value){reviewOpen.value=false;ElMessage.success('复核标签已登记');await load()}}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)saving.value=false}
}
async function exportData(){
 if(exporting.value)return
 exporting.value=true;error.value='';const v=sessionVersion.value
 try{const data=await api('/admin/algorithms/export');if(!alive||v!==sessionVersion.value)return;const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='reviewed-algorithm-snapshots.json';a.click();URL.revokeObjectURL(url)}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)exporting.value=false}
}
</script>
<template>
<div class="algorithm-workbench">
 <el-alert v-if="error" type="error" :title="error" :closable="false" show-icon/>
 <div v-if="Object.keys(loadErrors).length" class="refresh-errors"><el-alert v-for="(message,key) in loadErrors" :key="key" type="warning" :title="message" :description="'已读取的内容保留；请刷新后确认最新状态。'" :closable="false" show-icon/><el-button :loading="busy" @click="load">重新读取</el-button></div>
 <div v-if="section!=='services'&&section!=='external'" class="algorithm-metrics">
  <el-card shadow="never"><span>风险识别模式</span><strong>{{modeName(status.mode)}}</strong><small>预警不直接扣分</small></el-card>
  <el-card shadow="never"><span>可训练的独立商品</span><strong>{{status.trainableSamples??'—'}} <small>/ 至少 {{status.minimumTrainingSamples??'—'}}</small></strong><small>已登记 {{status.labelledSnapshots??'—'}} 份标签 · 待复核 {{status.pendingSnapshots??'—'}} 份</small></el-card>
  <el-card shadow="never"><span>信用算法</span><strong>Beta(1,1) · {{status.halfLifeDays??'—'}} 日</strong><small>{{status.halfLifeCalibration||'校准状态未读取'}}</small></el-card>
  <el-card shadow="never"><span>交易助手</span><strong>{{!status.assistant?'未读取':status.assistant.configured?(status.assistant.connectionVerified?'已启用 · 测试通过':'配置齐全 · 待调用核验'):'固定指引'}}</strong><small>{{status.assistant?.reason||'正在读取配置'}}</small></el-card>
 </div>
 <el-tabs v-model="section" class="algorithm-tabs">
  <el-tab-pane label="风险核验与复核" name="risk">
   <el-card shadow="never" class="workflow-card"><div class="section-heading"><div><h3>从真实核验到独立标签</h3><p>学生在商品详情打开「交易核验」并开始核验，生成当时的真实决策快照；非发布者、非核验发起人的管理员在下方查看依据并登记独立结论。</p><p>每件商品只计入一份有效独立标签。达到样本门槛后，还须通过时间切分与正负标签检查。</p></div><el-button @click="section='model'">查看训练条件</el-button></div></el-card>
   <el-card shadow="never"><div class="section-heading"><div><h3>决策快照</h3><p>待复核 {{status.pendingSnapshots??'—'}} 份 · 已登记 {{status.labelledSnapshots??'—'}} 份</p></div><el-button :loading="exporting" @click="exportData">导出脱敏记录</el-button></div>
    <el-table :data="rows" v-loading="busy" empty-text="暂无快照；学生完成商品交易核验后，记录会显示在这里">
     <el-table-column prop="id" label="快照" width="75"/><el-table-column prop="goodsId" label="商品" width="80"/>
     <el-table-column label="决策时间" min-width="170"><template #default="{row}">{{date(row.observedAt)}}</template></el-table-column>
     <el-table-column label="风险信号" min-width="120"><template #default="{row}">{{levelNames[parsed(row.resultJson).riskLevel]||'未记录'}}</template></el-table-column>
     <el-table-column label="模式" min-width="145"><template #default="{row}">{{modeName(parsed(row.resultJson).mode)}}</template></el-table-column>
     <el-table-column label="独立复核" width="120"><template #default="{row}"><el-tag :type="row.reviewLabel==null?'info':row.reviewLabel===1?'warning':'success'">{{row.reviewLabel==null?'待复核':row.reviewLabel===1?'已核实风险':'正常'}}</el-tag></template></el-table-column>
     <el-table-column label="操作" width="105"><template #default="{row}"><el-button link type="primary" :disabled="saving" @click="review(row)">查看依据</el-button></template></el-table-column>
    </el-table>
    <el-pagination :pager-count="5" v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load"/>
   </el-card>
  </el-tab-pane>
  <el-tab-pane label="模型与验证" name="model">
   <el-card shadow="never" class="workflow-card"><h3>本站真实样本训练条件</h3><p>有效独立商品 {{status.trainableSamples??'—'}} / {{status.minimumTrainingSamples??'—'}}；原始已标注快照 {{status.sampleFiltering?.rawLabelled??status.labelledSnapshots??'—'}}。</p><el-alert v-if="readiness" :type="readiness.available?'success':'info'" :title="readiness.reason" :closable="false" show-icon/><p v-if="exclusions">未计入：{{exclusions}}。</p><div class="workflow-actions"><el-button @click="section='risk'">前往独立复核</el-button><el-button @click="section='external'">查看外部数据研究</el-button><el-button :loading="busy" @click="load">刷新样本状态</el-button></div></el-card>
   <el-card shadow="never"><div class="section-heading"><div><h3>按时间训练与独立测试</h3><p>只使用本站真实独立标签，按60% / 20% / 20%划分；仅在验证集选参数。</p></div><el-button type="primary" :loading="training" :disabled="busy||!!loadErrors[0]||!status.mode||readiness?.available===false" @click="train">训练并评估</el-button></div>
    <el-alert v-if="result" :type="result.available?'success':'warning'" :title="result.available?'本次训练与独立测试已完成':(result.reason||'本次未生成新模型')" :description="result.available?'当前服务模式请以刷新后的风险识别状态为准。':'本次有效样本 '+(result.samples??'—')+'；当前服务模式：'+modeName(status.mode)" :closable="false" show-icon/>
    <el-empty v-if="!report" description="尚无本站独立标签训练报告"/>
    <template v-else><h3 class="report-heading">{{reportHeading}}</h3><el-descriptions :column="3" border><el-descriptions-item label="训练样本">{{report.trainSize}}</el-descriptions-item><el-descriptions-item label="验证样本">{{report.validationSize}}</el-descriptions-item><el-descriptions-item label="测试样本">{{report.testSize}}</el-descriptions-item><el-descriptions-item label="融合系数">{{report.lambda}}</el-descriptions-item><el-descriptions-item label="判定阈值">{{report.threshold}}</el-descriptions-item><el-descriptions-item label="保存的训练时间">{{result?.available&&loadErrors[0]?'待刷新确认':date(status.trainedAt)}}</el-descriptions-item></el-descriptions>
     <el-table :data="[{name:'仅规则',...report.testRuleOnly},{name:'仅孤立森林',...report.testForestOnly},{name:'融合',...report.testFusion}]"><el-table-column prop="name" label="独立测试方案"/><el-table-column v-for="item in [{key:'precision',name:'精确率'},{key:'recall',name:'召回率'},{key:'f1',name:'F1'},{key:'falsePositiveRate',name:'误报率'}]" :key="item.key" :label="item.name"><template #default="{row}">{{number(row[item.key])}}</template></el-table-column></el-table><p>{{report.creditBrier}}</p>
    </template>
   </el-card>
  </el-tab-pane>
  <el-tab-pane label="外部数据研究" name="external"><ExternalResearchPanel v-if="section==='external'" :revision="props.revision"/></el-tab-pane>
  <el-tab-pane label="AI模型接入与规则" name="assistant">
   <AiModelSettings :revision="props.revision" @changed="load"/>
   <el-card shadow="never" class="knowledge-card"><h3>平台规则知识库</h3><p>交易助手可引用的平台规则。</p><el-collapse><el-collapse-item v-for="rule in knowledge" :key="rule.id" :title="rule.title" :name="rule.id"><el-tag size="small" type="info">{{rule.id}}</el-tag><p>{{rule.text}}</p></el-collapse-item></el-collapse></el-card>
  </el-tab-pane>
  <el-tab-pane label="外部服务" name="services"><IntegrationSettings/></el-tab-pane>
 </el-tabs>
 <el-dialog v-model="reviewOpen" :title="selected?.reviewLabel==null?'独立复核风险依据':'查看已复核依据'" width="min(720px, 94vw)" :show-close="!saving" :close-on-click-modal="!saving" :close-on-press-escape="!saving">
  <template v-if="selected"><el-alert title="登记标签不会变更信用或交易状态。" type="info" :closable="false"/>
   <el-descriptions :column="2" class="snapshot-details"><el-descriptions-item label="商品">{{selected.goodsId}}</el-descriptions-item><el-descriptions-item label="决策时间">{{date(selected.observedAt)}}</el-descriptions-item><el-descriptions-item label="结果">{{levelNames[parsed(selected.resultJson).riskLevel]||'未记录'}}</el-descriptions-item><el-descriptions-item label="风险值">{{number(snapshotScore(selected))}}</el-descriptions-item></el-descriptions>
   <el-table :data="Object.entries(parsed(selected.resultJson).features||{}).map(([key,value])=>({key,value}))" size="small"><el-table-column label="特征"><template #default="{row}">{{featureNames[row.key]||row.key}}</template></el-table-column><el-table-column label="决策时取值"><template #default="{row}">{{row.value==null?'未提供':number(row.value)}}</template></el-table-column></el-table>
   <p v-for="hit in parsed(selected.resultJson).ruleHits||[]" :key="hit.feature">{{hit.reason}}</p><p>{{parsed(selected.resultJson).calibration}}</p>
   <el-form label-position="top"><el-form-item label="独立核验结论"><el-radio-group v-model="label" :disabled="selected.reviewLabel!=null||saving"><el-radio :value="0">正常</el-radio><el-radio :value="1">已核实风险</el-radio></el-radio-group></el-form-item><el-form-item label="复核依据（至少10字）"><el-input v-model="reason" type="textarea" :rows="3" maxlength="500" show-word-limit :disabled="selected.reviewLabel!=null||saving"/></el-form-item></el-form>
  </template>
  <template #footer><el-button :disabled="saving" @click="reviewOpen=false">返回</el-button><el-button v-if="selected?.reviewLabel==null" type="primary" :loading="saving" :disabled="reason.trim().length<10" @click="save">登记标签</el-button></template>
 </el-dialog>
</div>
</template>
<style scoped>
.algorithm-workbench{display:grid;gap:22px}.algorithm-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}.el-card{border:1px solid var(--brand-line);border-radius:16px}.algorithm-metrics span,.algorithm-metrics small{display:block;color:var(--brand-muted);font-size:12px;line-height:1.8}.algorithm-metrics strong{display:block;color:var(--brand-ink);font-size:19px;line-height:1.6;margin:12px 0 9px}.algorithm-metrics strong small{display:inline;font-weight:400}.section-heading{display:flex;align-items:center;justify-content:space-between;gap:15px;margin-bottom:19px}.section-heading>div{min-width:0}h3{font-size:17px;color:var(--brand-ink);margin:2px 0 12px}p{color:var(--brand-muted);font-size:13px;line-height:1.8;margin:12px 0}.el-pagination{justify-content:flex-end;margin-top:22px}.knowledge-card,.snapshot-details{margin-top:20px}.workflow-card{margin-bottom:20px}.workflow-card .section-heading{margin-bottom:0}.workflow-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}.workflow-actions .el-button{margin:0}.report-heading{margin-top:24px}.refresh-errors{display:grid;justify-items:start;gap:10px}.refresh-errors>.el-alert{width:100%}@media(max-width:1200px){.algorithm-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:650px){.algorithm-metrics{grid-template-columns:1fr}.section-heading{align-items:flex-start;flex-direction:column}}
</style>
