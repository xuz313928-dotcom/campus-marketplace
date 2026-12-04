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
const selected=ref<Row|null>(null), reviewOpen=ref(false), label=ref(-1), reason=ref(''), saving=ref(false), exporting=ref(false)
const report=computed<Row|null>(()=>result.value?.available&&result.value.report?result.value.report:status.value.report||null)
const reportHeading=computed(()=>result.value?.available&&result.value.report?'本次训练结果':result.value?'最近已保存报告（本次未生成新模型）':'最近已保存报告')
const readiness=computed<Row|null>(()=>status.value.trainingReadiness||null)
const runtimeKnown=computed(()=>!loadErrors.value[0]&&['RULE_ONLY','VALIDATED_FUSION'].includes(status.value.mode))
const runtimeLabel=computed(()=>!runtimeKnown.value?'核验状态待确认':status.value.mode==='RULE_ONLY'?'规则核验运行中':'融合核验运行中')
const runtimeSummary=computed(()=>!runtimeKnown.value?'请读取最新状态，确认本站核验模式与复核进度。':status.value.mode==='VALIDATED_FUSION'?'当前使用经过独立验证的规则与孤立森林融合核验。':readiness.value?.available?'真实交易规则已用于风险提示；独立样本已满足训练条件，可进入本站模型训练。':'真实交易规则已用于核验提示，机器学习训练等待有效独立标签积累。')
const canTrain=computed(()=>readiness.value?.available===true&&runtimeKnown.value&&!busy.value&&!training.value)
const reviewAllowed=computed(()=>!!selected.value&&selected.value.canReview===true&&reviewState(selected.value)==='PENDING')
const canSave=computed(()=>reviewAllowed.value&&[0,1].includes(label.value)&&reason.value.trim().length>=10&&!saving.value)
const selectedFeatures=computed(()=>selected.value?Object.keys(featureNames).map(key=>({key,value:snapshotFeatures(selected.value!)[key]})):[])
const excludedNames:Row={invalidIdentity:'身份缺失',dependentReviewer:'复核人非独立',invalidLabel:'标签无效',invalidTime:'时间无效',incompatibleFeatures:'特征不兼容',invalidReviewReason:'复核依据不足',duplicateGoods:'商品重复'}
const exclusions=computed(()=>Object.entries(status.value.sampleFiltering?.excluded||{}).filter(([,count])=>Number(count)>0).map(([key,count])=>`${excludedNames[key]||key} ${count}`).join('；'))
let sequence=0,alive=true
const levelNames:Row={HIGH:'重点核验',MEDIUM:'补充核验',LOW:'信号较低',INSUFFICIENT_DATA:'数据不足'}
const featureNames:Row={cancelRate30d:'30天取消率',breachRate30d:'30天责任违约率',counterpartyConcentration30d:'30天对手集中度',orders24h:'24小时下单数',priceDeviation:'同类同成色价格偏离',creditProbability:'信用概率',creditEvidence:'信用证据量'}
function parsed(value:string){try{return JSON.parse(value)||{}}catch{return {}}}
function number(value:unknown){return typeof value==='number'&&Number.isFinite(value)?value.toFixed(3):'—'}
function modeName(value:unknown){return value==='RULE_ONLY'?'仅规则':value==='VALIDATED_FUSION'?'规则 + 孤立森林':value?'未知模式':'未读取'}
function snapshotScore(row:Row){const value=parsed(row.resultJson);return value.riskScore??value.fusedScore??null}
function snapshotFeatures(row:Row):Row {const value=row.features??parsed(row.resultJson).features;return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
function reviewState(row:Row){if(row.reviewState==='INVALID'||row.reviewLabel!=null&&![0,1].includes(row.reviewLabel))return 'INVALID';return row.reviewState==='REVIEWED'||[0,1].includes(row.reviewLabel)?'REVIEWED':'PENDING'}
function reviewName(row:Row){const state=reviewState(row);return state==='INVALID'?'历史标签无效':state==='PENDING'?'待复核':row.reviewLabel===1?'已核实风险':row.reviewLabel===0?'已核实正常':'历史标签无效'}
function reviewRestriction(row:Row){return row.reviewBlockReason||(reviewState(row)==='INVALID'?'历史标签无法识别，仅供查看，不参与训练':row.canReview!==true?'当前快照暂不能登记独立标签，请先核对发起人、特征版本与真实证据':'')}
function evidenceName(row:Row){return ({COMPLETE:'特征完整',PARTIAL:'部分特征缺失',MISSING:'缺少特征依据',INCOMPATIBLE:'历史特征不兼容'} as Row)[row.evidenceStatus]||'证据状态未读取'}
function missingNames(row:Row){const keys=Array.isArray(row.missingFeatures)?row.missingFeatures:Object.keys(featureNames).filter(key=>snapshotFeatures(row)[key]==null);return keys.map((key:string)=>featureNames[key]||key).join('、')}
function riskName(row:Row){return row.resultAvailable===false?'历史核验结果缺失':levelNames[parsed(row.resultJson).riskLevel]||'未记录核验结果'}
function goodsState(row:Row){if(row.goodsAvailability==='DELETED')return '商品已删除';if(row.goodsAvailability==='NOT_FOUND')return '商品记录缺失';return ({SOLD:'已售出',LOCKED:'交易锁定',APPROVED:'在售',OFFLINE:'已下架',REJECTED:'已下架',PENDING:'历史待处理'} as Row)[row.goodsStatus]||(row.goodsAvailability==='OFFLINE'?'已下架':'商品状态未读取')}
function goodsUrl(row:Row){return /^\d+$/.test(String(row.goodsId))&&Number(row.goodsId)>0&&!['DELETED','NOT_FOUND'].includes(row.goodsAvailability)?location.origin+'/#/pages/goods/detail?id='+encodeURIComponent(row.goodsId):''}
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
 if(!canTrain.value)return
 training.value=true;error.value='';result.value=null;const v=sessionVersion.value
 try{const data=await api('/admin/algorithms/train','POST');if(alive&&v===sessionVersion.value){result.value=data;await load()}}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)training.value=false}
}
function review(row:Row){if(saving.value)return;selected.value=row;label.value=reviewState(row)==='REVIEWED'&&[0,1].includes(row.reviewLabel)?row.reviewLabel:-1;reason.value=row.reviewReason||'';error.value='';reviewOpen.value=true}
async function save(){
 if(!selected.value||!canSave.value)return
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
 <el-alert v-if="error&&!reviewOpen" type="error" :title="error" :closable="false" show-icon/>
 <div v-if="Object.keys(loadErrors).length" class="refresh-errors"><el-alert v-for="(message,key) in loadErrors" :key="key" type="warning" :title="message" description="已读取的内容保留，请刷新确认最新状态。" :closable="false" show-icon/><el-button :loading="busy" @click="load">重新读取</el-button></div>
 <el-card v-if="section==='risk'||section==='model'" shadow="never" class="risk-summary">
  <div class="summary-heading"><div><el-tag :type="runtimeKnown?'success':'info'">{{runtimeLabel}}</el-tag><h3>本站风险核验</h3><p>{{runtimeSummary}}</p></div><el-button @click="section='external'">交付关注排序</el-button></div>
  <dl class="sample-progress"><div><dt>快照总数</dt><dd>{{status.assessmentCount??'—'}}</dd></div><div><dt>待复核</dt><dd>{{status.pendingSnapshots??'—'}}</dd></div><div><dt>已复核</dt><dd>{{status.reviewedSnapshots??status.labelledSnapshots??'—'}}</dd></div><div><dt>可训练独立商品</dt><dd>{{status.trainableSamples??'—'}} <small>/ {{status.minimumTrainingSamples??'—'}}</small></dd></div></dl>
  <p class="scope-note">交付关注排序使用外部物流模型，与本站风险标签训练分别运行。</p>
 </el-card>
 <div v-if="section==='assistant'" class="algorithm-metrics">
  <el-card shadow="never"><span>风险识别模式</span><strong>{{modeName(status.mode)}}</strong><small>预警不直接扣分</small></el-card>
  <el-card shadow="never"><span>交易助手</span><strong>{{!status.assistant?'未读取':status.assistant.configured?(status.assistant.connectionVerified?'已启用 · 测试通过':'配置齐全 · 待调用核验'):'固定指引'}}</strong><small>{{status.assistant?.reason||'正在读取配置'}}</small></el-card>
 </div>
 <el-tabs v-model="section" class="algorithm-tabs">
  <el-tab-pane label="风险核验与复核" name="risk">
   <el-card shadow="never">
    <div class="section-heading"><div><h3>决策快照</h3><p>核对商品与决策时证据后登记结论；证据不足可暂不登记。</p></div><div class="compact-actions"><el-button @click="section='model'">训练条件</el-button><el-button :loading="exporting" @click="exportData">导出记录</el-button></div></div>
    <div class="snapshot-list" v-loading="busy">
     <p v-if="!busy&&!rows.length" class="compact-empty">暂无核验快照。学生在商品详情完成「交易核验」后，记录会显示在这里。</p>
     <article v-for="row in rows" :key="row.id" class="snapshot-card">
      <div class="snapshot-content"><span class="snapshot-identity">快照 #{{row.id}} · 商品 #{{row.goodsId}}</span><h4><a v-if="goodsUrl(row)" :href="goodsUrl(row)" target="_blank" rel="noopener noreferrer">{{row.goodsTitle||'查看商品 #'+row.goodsId}}</a><span v-else>{{row.goodsTitle||'商品 #'+row.goodsId}}</span></h4><p class="snapshot-date">{{date(row.observedAt)}}</p><p class="snapshot-people">卖家：{{row.sellerDisplayName||'未记录'}} · 核验发起人：{{row.requesterDisplayName||'未记录'}}</p><div class="snapshot-tags"><el-tag type="info" size="small">{{goodsState(row)}}</el-tag><el-tag :type="parsed(row.resultJson).riskLevel==='HIGH'?'warning':'info'" size="small">{{riskName(row)}}</el-tag><el-tag :type="reviewState(row)==='INVALID'?'danger':reviewState(row)==='PENDING'?'info':row.reviewLabel===1?'warning':'success'" size="small">{{reviewName(row)}}</el-tag></div><p class="snapshot-evidence">{{evidenceName(row)}}<template v-if="reviewRestriction(row)"> · {{reviewRestriction(row)}}</template></p></div>
      <div class="snapshot-action"><el-button type="primary" :disabled="saving" @click="review(row)">{{row.canReview===true&&reviewState(row)==='PENDING'?'查看并复核':'查看依据'}}</el-button></div>
     </article>
    </div>
    <el-pagination :pager-count="5" v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next" @current-change="load"/>
   </el-card>
  </el-tab-pane>
  <el-tab-pane label="本站模型训练" name="model">
   <el-card shadow="never"><div class="section-heading"><div><h3>{{canTrain?'条件已满足，可训练并评估':'继续积累独立复核标签'}}</h3><p>{{readiness?.reason||'正在读取本站训练条件。'}}</p></div><el-button v-if="canTrain||training" type="primary" :loading="training" :disabled="!canTrain" @click="train">训练并评估</el-button></div>
    <p v-if="exclusions">未计入训练：{{exclusions}}。</p>
    <el-collapse><el-collapse-item title="如何积累有效样本" name="training-help"><p>学生在商品详情完成真实核验；非发布者、非核验发起人的管理员独立核对证据后登记标签。每件商品只计一份有效样本，历史元信息不完整的快照不参与训练。</p><p>至少 {{status.minimumTrainingSamples??'—'}} 件独立商品，且按时间划分的验证与测试集同时有正常、已核实风险标签。训练只在验证集选参数。</p></el-collapse-item></el-collapse>
    <div class="workflow-actions"><el-button @click="section='risk'">查看待复核快照</el-button><el-button @click="section='external'">交付关注排序</el-button><el-button :loading="busy" @click="load">刷新进度</el-button></div>
    <el-alert v-if="result" class="training-result" :type="result.available?'success':'warning'" :title="result.available?'本次训练与独立测试已完成':(result.reason||'本次未生成新模型')" :description="result.available?'服务模式以刷新后的状态为准。':'本次有效样本 '+(result.samples??'—')+'；当前模式：'+modeName(status.mode)" :closable="false" show-icon/>
    <p v-if="!report" class="compact-empty">尚无本站训练报告，当前继续使用真实规则核验。</p>
    <template v-else><h3 class="report-heading">{{reportHeading}}</h3><el-descriptions :column="1" border><el-descriptions-item label="训练 / 验证 / 测试">{{report.trainSize}} / {{report.validationSize}} / {{report.testSize}}</el-descriptions-item><el-descriptions-item label="融合系数 / 阈值">{{report.lambda}} / {{report.threshold}}</el-descriptions-item><el-descriptions-item label="保存的训练时间">{{result?.available&&loadErrors[0]?'待刷新确认':date(status.trainedAt)}}</el-descriptions-item></el-descriptions><el-table :data="[{name:'仅规则',...report.testRuleOnly},{name:'仅孤立森林',...report.testForestOnly},{name:'融合',...report.testFusion}]"><el-table-column prop="name" label="独立测试方案" min-width="130"/><el-table-column v-for="item in [{key:'precision',name:'精确率'},{key:'recall',name:'召回率'},{key:'f1',name:'F1'},{key:'falsePositiveRate',name:'误报率'}]" :key="item.key" :label="item.name" min-width="90"><template #default="{row}">{{number(row[item.key])}}</template></el-table-column></el-table><p>{{report.creditBrier}}</p></template>
   </el-card>
  </el-tab-pane>
  <el-tab-pane label="交付关注排序" name="external"><ExternalResearchPanel v-if="section==='external'" :revision="props.revision"/></el-tab-pane>
  <el-tab-pane label="AI模型接入与规则" name="assistant"><AiModelSettings :revision="props.revision" @changed="load"/><el-card shadow="never" class="knowledge-card"><h3>平台规则知识库</h3><el-collapse><el-collapse-item v-for="rule in knowledge" :key="rule.id" :title="rule.title" :name="rule.id"><el-tag size="small" type="info">{{rule.id}}</el-tag><p>{{rule.text}}</p></el-collapse-item></el-collapse></el-card></el-tab-pane>
  <el-tab-pane label="外部服务" name="services"><IntegrationSettings/></el-tab-pane>
 </el-tabs>
 <el-dialog v-model="reviewOpen" :title="reviewAllowed?'独立核对快照依据':'查看历史快照依据'" width="min(720px, 94vw)" :show-close="!saving" :close-on-click-modal="!saving" :close-on-press-escape="!saving">
  <template v-if="selected">
   <el-alert v-if="error" type="error" :title="error" :closable="false" show-icon/>
   <div class="dialog-goods"><h3>{{selected.goodsTitle||'商品 #'+selected.goodsId}}</h3><a v-if="goodsUrl(selected)" :href="goodsUrl(selected)" target="_blank" rel="noopener noreferrer">打开商品详情</a><el-tag type="info">{{goodsState(selected)}}</el-tag></div>
   <el-descriptions :column="1" class="snapshot-details" border><el-descriptions-item label="快照 / 商品">#{{selected.id}} / #{{selected.goodsId}}</el-descriptions-item><el-descriptions-item label="决策时间">{{date(selected.observedAt)}}</el-descriptions-item><el-descriptions-item label="卖家">{{selected.sellerDisplayName||'未记录'}}</el-descriptions-item><el-descriptions-item label="核验发起人">{{selected.requesterDisplayName||'未记录，无法确认独立复核关系'}}</el-descriptions-item><el-descriptions-item label="当时风险提示">{{riskName(selected)}}</el-descriptions-item><el-descriptions-item label="复核状态">{{reviewName(selected)}}</el-descriptions-item><el-descriptions-item label="数值 / 模式">{{number(snapshotScore(selected))}} / {{modeName(parsed(selected.resultJson).mode)}}</el-descriptions-item></el-descriptions>
   <el-alert v-if="reviewRestriction(selected)" class="evidence-notice" :title="reviewRestriction(selected)" type="warning" :closable="false" show-icon/>
   <h3 class="evidence-heading">决策时证据 · {{evidenceName(selected)}}</h3><p v-if="missingNames(selected)">未提供：{{missingNames(selected)}}。</p><el-table :data="selectedFeatures" size="small"><el-table-column label="特征" min-width="170"><template #default="{row}">{{featureNames[row.key]||row.key}}</template></el-table-column><el-table-column label="当时取值" min-width="100"><template #default="{row}">{{row.value==null?'未提供':number(row.value)}}</template></el-table-column></el-table>
   <p v-for="hit in parsed(selected.resultJson).ruleHits||[]" :key="hit.feature">{{hit.reason}}</p><p v-if="!parsed(selected.resultJson).ruleHits?.length">快照未记录明确的规则命中依据，不能据此认定风险或正常。</p>
   <el-form v-if="reviewAllowed" label-position="top" class="review-form"><el-form-item label="独立核验结论"><el-radio-group v-model="label" :disabled="saving" class="review-options"><el-radio :value="-1">证据不足，暂不登记</el-radio><el-radio :value="0">已核实正常</el-radio><el-radio :value="1">已核实风险</el-radio></el-radio-group></el-form-item><el-form-item label="真实复核依据（至少10字）"><el-input v-model="reason" type="textarea" :rows="3" maxlength="500" show-word-limit :disabled="saving" placeholder="填写已独立核对的事实和依据"/></el-form-item><p>登记标签不改变信用或交易状态。证据不足时可直接返回。</p></el-form>
   <p v-else-if="selected.reviewReason">已登记依据：{{selected.reviewReason}}</p>
  </template>
  <template #footer><el-button :disabled="saving" @click="reviewOpen=false">返回</el-button><el-button v-if="reviewAllowed" type="primary" :loading="saving" :disabled="!canSave" @click="save">登记已核实标签</el-button></template>
 </el-dialog>
</div>
</template>
<style scoped>
.algorithm-workbench{display:grid;gap:18px;min-width:0}.el-card{border:1px solid var(--brand-line);border-radius:16px}.summary-heading,.section-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.summary-heading>div,.section-heading>div{min-width:0}.summary-heading h3{display:inline-block;margin:0 0 0 12px}.summary-heading>.el-button{flex-shrink:0}h3{font-size:17px;color:var(--brand-ink);margin:0 0 10px}p{color:var(--brand-muted);font-size:14px;line-height:1.7;margin:10px 0}.sample-progress{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px;margin:20px 0 12px}.sample-progress dt{font-size:13px;color:var(--brand-muted);line-height:1.6}.sample-progress dd{margin:6px 0 0;font-size:23px;font-weight:650;color:var(--brand-ink);font-variant-numeric:tabular-nums}.sample-progress small{font-size:14px;font-weight:400;color:var(--brand-muted)}.scope-note{padding-top:12px;border-top:1px solid var(--brand-line);margin-bottom:0}.section-heading{margin-bottom:18px}.compact-actions,.workflow-actions{display:flex;flex-wrap:wrap;gap:10px}.compact-actions .el-button,.workflow-actions .el-button{margin:0}.workflow-actions{margin-top:16px}.snapshot-list{min-width:0}.snapshot-card{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px;align-items:center;border-top:1px solid var(--brand-line);padding:20px 0}.snapshot-card:first-child{border-top:0;padding-top:0}.snapshot-card:last-child{padding-bottom:0}.snapshot-content{min-width:0}.snapshot-identity,.snapshot-date{font-size:13px;color:var(--brand-muted)}.snapshot-content h4{font-size:17px;line-height:1.6;margin:6px 0;color:var(--brand-ink);overflow-wrap:anywhere}.snapshot-content a,.dialog-goods a{color:var(--brand-accent-ink);text-decoration:underline;text-underline-offset:3px}.snapshot-date,.snapshot-people{margin:5px 0}.snapshot-people,.snapshot-evidence{overflow-wrap:anywhere}.snapshot-tags{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.snapshot-evidence{font-size:13px;margin-bottom:0}.snapshot-action .el-button{min-height:44px;white-space:normal}.compact-empty{padding:16px 0;margin:0}.el-pagination{justify-content:flex-end;margin-top:20px}.dialog-goods{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:18px}.dialog-goods h3{margin:0;overflow-wrap:anywhere}.dialog-goods a{font-size:14px}.snapshot-details :deep(.el-descriptions__table){width:100%;table-layout:fixed}.snapshot-details :deep(.el-descriptions__cell){white-space:normal;overflow-wrap:anywhere;word-break:break-word}.evidence-heading{margin-top:22px}.evidence-notice,.training-result{margin-top:18px}.review-form{margin-top:22px}.review-options{display:flex;flex-wrap:wrap;gap:8px 20px}.review-options :deep(.el-radio){margin-right:0;white-space:normal;height:auto;min-height:36px}.report-heading{margin-top:24px}.refresh-errors{display:grid;justify-items:start;gap:10px}.refresh-errors>.el-alert{width:100%}.algorithm-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.algorithm-metrics span,.algorithm-metrics small{display:block;color:var(--brand-muted);font-size:13px;line-height:1.7}.algorithm-metrics strong{display:block;color:var(--brand-ink);font-size:19px;line-height:1.6;margin:10px 0}.knowledge-card{margin-top:20px}@media(max-width:800px){.sample-progress{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.snapshot-card{grid-template-columns:minmax(0,1fr);gap:14px}.snapshot-action{display:flex;justify-content:flex-end}}@media(max-width:600px){.summary-heading,.section-heading{flex-direction:column;align-items:stretch}.summary-heading h3{display:block;margin:10px 0 0}.summary-heading>.el-button{align-self:flex-start}.compact-actions{justify-content:flex-start}.snapshot-action .el-button{width:100%}.algorithm-metrics{grid-template-columns:1fr}.review-options{align-items:flex-start;flex-direction:column}.review-options :deep(.el-radio){min-height:44px}.sample-progress dd{font-size:22px}}
</style>