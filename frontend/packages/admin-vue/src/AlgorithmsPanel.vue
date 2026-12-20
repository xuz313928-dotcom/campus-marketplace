<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { api, sessionVersion, date, type Row } from './api'
const props=defineProps<{revision:number,initialSection?:string}>()
const emit=defineEmits<{sectionChange:[value:string]}>()
const sections=['risk','model','rules','links']
const status=ref<Row>({}), rows=ref<Row[]>([]), knowledge=ref<Row[]>([]), error=ref(''), loadErrors=ref<Row>({}), busy=ref(false), training=ref(false), result=ref<Row|null>(null), page=ref(1), total=ref(0), section=ref(sections.includes(props.initialSection||'')?props.initialSection!:'risk')
watch(section,value=>emit('sectionChange',value))
watch(()=>props.initialSection,value=>{if(value&&sections.includes(value))section.value=value})
const selected=ref<Row|null>(null), reviewOpen=ref(false), label=ref(-1), reason=ref(''), saving=ref(false), exporting=ref(false)
const evidenceRows=ref<Row|null>(null),evidenceLoading=ref(false),evidenceError=ref('')
const report=computed<Row|null>(()=>result.value?.available&&result.value.report?result.value.report:status.value.latestTraining?.report||status.value.report||null)
const reportHeading=computed(()=>result.value?.available&&result.value.report?'本次训练结果':result.value?'最近已保存报告（本次未生成新模型）':'最近已保存报告')
const readiness=computed<Row|null>(()=>status.value.trainingReadiness||null)
const runtimeKnown=computed(()=>!loadErrors.value[0]&&['RULE_ONLY','VALIDATED_FUSION'].includes(status.value.mode))
const intake=computed<Row|undefined>(()=>status.value.sampleCollection?.intake)
const queue=computed<Row>(()=>status.value.sampleCollection?.outcomeCollection||{})
const calibration=computed<Row|null>(()=>status.value.mode==='VALIDATED_FUSION'?null:controlled.value?.calibration||null)
const calibrationLabel=computed(()=>{
 if(!runtimeKnown.value)return '状态待确认'
 if(status.value.mode==='VALIDATED_FUSION')return '已通过独立验证'
 if(calibration.value?.applied)return '已校准阈值'
 if(readiness.value?.available)return '可以训练'
 if(intake.value?.ordinary===0&&!status.value.trainableSamples)return '等待普通用户交易'
 return readiness.value?'积累本站样本中':'状态待确认'
})
const intakeSummary=computed(()=>{
 const i=intake.value,q=queue.value
 if(!runtimeKnown.value||!i)return ''
 if(!i.ordinary)return i.controlled?'现有 '+i.controlled+' 笔交易均涉及受控账号。普通用户完成交易后，系统自动跟踪履约结果。':'暂无交易。下单或预约时自动记录核验结果。'
 const pending=[[q.observing,'观察期内'],[q.pendingDecision,'待裁决'],[q.unfinished,'未完成或待结算'],[q.sandboxOrders,'沙箱支付'],[q.refundedWithoutResponsibility,'无责退款'],[i.unlinked,'缺少关联快照'],[q.invalidLink,'快照无效']]
 return ['普通用户交易 '+i.ordinary+' 笔',...pending.filter(([count])=>Number(count)>0).map(([count,label])=>label+' '+count+' 笔')].join(' · ')
})
const stageNames:Row={COLLECTING:'积累有效结果',ONE_CLASS:'等待另一类结果',VALIDATION_FAILED:'验证未通过，保留原阈值',TESTING:'等待后续独立测试',TEST_FAILED:'独立测试未通过，保留原阈值',VERIFIED:'已通过独立测试'}
const useIndependent=computed(()=>status.value.mode==='VALIDATED_FUSION'||readiness.value?.available===true)
const poolSize=computed(()=>useIndependent.value?status.value.trainableSamples:controlled.value?.samples)
const poolTarget=computed(()=>useIndependent.value?status.value.minimumTrainingSamples:controlled.value?.minimumTrainingSamples)
const sampleProgress=computed(()=>{
 const count=poolSize.value,goal=poolTarget.value
 if(!Number.isFinite(count)||count<0||!Number.isFinite(goal)||goal<=0)return null
 return Math.min(100,100*count/goal)
})
const activeId=computed(()=>{
 if(!runtimeKnown.value)return null
 if(status.value.mode==='VALIDATED_FUSION')return status.value.activeModelId
 const model=controlled.value
 return (model?.siteWideServing||(!model?.siteWideEnabled&&model?.enabled))?model.modelId:null
})
const visibleReport=computed(()=>useIndependent.value?report.value:controlledReport.value)
const lastResult=computed(()=>useIndependent.value?result.value:controlledResult.value)
const modelSummary=computed(()=>{
 if(!runtimeKnown.value)return '状态待确认'
 if(status.value.mode==='VALIDATED_FUSION')return calibrationLabel.value
 if(controlled.value?.siteWideEnabled&&!controlled.value.siteWideServing)return '暂用交易规则核验'
 if(!controlled.value?.available&&!controlled.value?.enabled)return controlled.value?.reason||'等待履约样本'
 const scope=controlled.value?.labelSources?.ordinary?'含受控样本':'受控样本'
 if(!controlled.value?.enabled)return scope+' · 等待验证通过'
 return scope+' · 仅用于交易提示，不影响信誉分'
})
const changingExposure=ref(false)
const controlledResult=ref<Row|null>(null)
const controlled=computed<Row|null>(()=>status.value.controlledTraining||null)
const controlledReport=computed<Row|null>(()=>controlledResult.value?.report||controlled.value?.report||null)
const canTrainControlled=computed(()=>controlled.value?.available===true&&!loadErrors.value[0]&&!busy.value&&!training.value)
const canChangeExposure=computed(()=>!!controlled.value&&!loadErrors.value[0]&&!busy.value&&!training.value&&!changingExposure.value&&(controlled.value.enabled===true||controlled.value.siteWideEnabled===true))
const exposureLabel=computed(()=>!runtimeKnown.value?'状态待确认':status.value.mode==='VALIDATED_FUSION'?'全站运行':controlled.value?.siteWideServing?'全站运行':controlled.value?.siteWideEnabled?'规则回退中':controlled.value?.enabled?'测试账号运行':'未启用')
const scenarioVerification=computed<Row|null>(()=>status.value.scenarioVerification||null)
const scenarioPassed=computed(()=>{
 const v=scenarioVerification.value
 return v?.completed===true&&v.live?.failed===0&&v.creditReplay?.failed===0&&
  (v.trainingRegression?.failed??0)===0&&[v.live,v.creditReplay,v.trainingRegression].every(item=>item?.passed>0)
})
const feedbackTraining=computed<Row|null>(()=>status.value.feedbackPretraining||null)
const linkModel=computed<Row|null>(()=>status.value.externalLinkModel||null)
const linkProof=ref<Row|null>(null),linkProofBusy=ref(false),linkProofError=ref('')
async function loadLinkProof(){const v=sessionVersion.value;linkProofBusy.value=true;linkProofError.value='';try{const data=await api('/admin/algorithms/link-risk/samples');if(alive&&v===sessionVersion.value)linkProof.value=data}catch(e){if(alive&&v===sessionVersion.value)linkProofError.value=(e as Error).message}finally{if(alive&&v===sessionVersion.value)linkProofBusy.value=false}}
function percent(value:unknown){return typeof value==='number'&&Number.isFinite(value)?(value*100).toFixed(3)+'%':'—'}
const canTrain=computed(()=>readiness.value?.available===true&&runtimeKnown.value&&!busy.value&&!training.value)
const reviewAllowed=computed(()=>!!selected.value&&selected.value.canReview===true&&reviewState(selected.value)==='PENDING')
const canSave=computed(()=>reviewAllowed.value&&[0,1].includes(label.value)&&reason.value.trim().length>=10&&!saving.value)
const selectedFeatures=computed(()=>selected.value?Object.keys(featureNames).map(key=>({key,value:snapshotFeatures(selected.value!)[key]})):[])
const excludedNames:Row={testData:'受控测试',invalidIdentity:'身份缺失',dependentReviewer:'复核人非独立',invalidLabel:'标签无效',invalidTime:'时间无效',incompatibleFeatures:'特征不兼容',invalidReviewReason:'复核依据不足',duplicateGoods:'商品重复'}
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
function reviewName(row:Row){const state=reviewState(row);if(row.automatic)return row.reviewLabel===1?'自动核实风险':row.reviewLabel===0?'自动核实正常':'未计入';if(state==='PENDING'&&row.canReview===false)return '仅供查看';return state==='INVALID'?'历史标签无效':state==='PENDING'?'待复核':row.reviewLabel===1?'已核实风险':row.reviewLabel===0?'已核实正常':'历史标签无效'}
function reviewRestriction(row:Row){return row.reviewBlockReason||(reviewState(row)==='INVALID'?'历史标签无法识别，仅供查看，不参与训练':row.canReview!==true?'当前快照暂不能登记独立标签，请先核对发起人、特征版本与真实证据':'')}
function evidenceName(row:Row){return ({COMPLETE:'特征完整',PARTIAL:'部分特征缺失',MISSING:'缺少特征依据',INCOMPATIBLE:'历史特征不兼容'} as Row)[row.evidenceStatus]||'证据状态未读取'}
function missingNames(row:Row){const keys=Array.isArray(row.missingFeatures)?row.missingFeatures:Object.keys(featureNames).filter(key=>snapshotFeatures(row)[key]==null);return keys.map((key:string)=>featureNames[key]||key).join('、')}
function riskName(row:Row){return row.resultAvailable===false?'历史核验结果缺失':levelNames[parsed(row.resultJson).riskLevel]||'未记录核验结果'}
function goodsState(row:Row){if(row.goodsAvailability==='DELETED')return '商品已删除';if(row.goodsAvailability==='NOT_FOUND')return '商品记录缺失';return ({SOLD:'已售出',LOCKED:'交易锁定',APPROVED:'在售',OFFLINE:'已下架',REJECTED:'已下架',PENDING:'历史待处理'} as Row)[row.goodsStatus]||(row.goodsAvailability==='OFFLINE'?'已下架':'商品状态未读取')}
function goodsUrl(row:Row){return /^\d+$/.test(String(row.goodsId))&&Number(row.goodsId)>0&&!['DELETED','NOT_FOUND'].includes(row.goodsAvailability)?location.origin+'/#/pages/goods/detail?id='+encodeURIComponent(row.goodsId):''}
function current(s:number,v:number){return alive&&s===sequence&&v===sessionVersion.value}
function changeReviewPage(){
 return load(true)
}
async function load(pageOnly=false):Promise<void>{
 const reuseStatus=pageOnly===true&&section.value==='risk'&&!loadErrors.value[0]&&!!status.value.mode
 const s=++sequence,v=sessionVersion.value;busy.value=true;loadErrors.value={}
 const requests: Array<[number,string]>=[]
 if(section.value==='rules') requests.push([2,'/admin/algorithms/knowledge'])
 else {
  if(!reuseStatus) requests.push([0,'/admin/algorithms/status'])
  if(section.value==='risk') requests.push([1,'/admin/algorithms/assessments?page='+(page.value-1)+'&size=20'])
 }
 const names=['算法状态','决策快照','平台规则']
 try{
  const data=await Promise.allSettled(requests.map(([,path])=>api(path)))
  if(!current(s,v))return
  data.forEach((entry,position)=>{
   const index=requests[position]![0]
   if(entry.status==='rejected'){loadErrors.value[index]=names[index]+'读取失败：'+(entry.reason instanceof Error?entry.reason.message:String(entry.reason));return}
   if(index===0)status.value=entry.value
   if(index===1){rows.value=entry.value.content||[];total.value=entry.value.totalElements??0}
   if(index===2)knowledge.value=entry.value.rules||[]
  })
  const last=Math.max(1,Math.ceil(total.value/20))
  if(section.value==='risk'&&!loadErrors.value[1]&&page.value>last){page.value=last;await load(true)}
 }finally{if(current(s,v))busy.value=false}
}
watch(()=>[props.revision,sessionVersion.value],(value,old)=>{
 if(old&&value[1]!==old[1]){status.value={};rows.value=[];knowledge.value=[];total.value=0;page.value=1;training.value=false;changingExposure.value=false;saving.value=false;exporting.value=false;error.value='';loadErrors.value={}}
 controlledResult.value=null;linkProof.value=null;linkProofBusy.value=false;linkProofError.value='';result.value=null;selected.value=null;reviewOpen.value=false;evidenceRows.value=null;evidenceLoading.value=false;evidenceError.value='';void load()
},{immediate:true,flush:'sync'})
onBeforeUnmount(()=>{alive=false;sequence++})
async function train(){
 if(!canTrain.value)return
 training.value=true;error.value='';result.value=null;const v=sessionVersion.value
 try{const data=await api('/admin/algorithms/train','POST');if(alive&&v===sessionVersion.value){result.value=data;await load()}}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)training.value=false}
}
async function trainControlled(){
 if(!canTrainControlled.value)return
 training.value=true;error.value='';controlledResult.value=null;const v=sessionVersion.value
 try{const data=await api('/admin/algorithms/controlled/train','POST');if(alive&&v===sessionVersion.value){controlledResult.value=data;await load()}}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)training.value=false}
}
async function changeExposure(){
 if(!canChangeExposure.value)return
 changingExposure.value=true;error.value='';const v=sessionVersion.value,enabled=!controlled.value!.siteWideEnabled
 try{const data=await api('/admin/algorithms/controlled/exposure','POST',{enabled,expectedRevision:controlled.value!.exposureRevision});if(alive&&v===sessionVersion.value){status.value={...status.value,controlledTraining:data};ElMessage.success(enabled?'全站辅助核验已启用':'全站模型已停用，继续使用交易规则')}}
 catch(e){if(alive&&v===sessionVersion.value)error.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value)changingExposure.value=false}
}
async function loadEvidence(){
 if(!selected.value)return
 const id=selected.value.id,v=sessionVersion.value;evidenceLoading.value=true;evidenceError.value=''
 try{const data=await api('/admin/algorithms/assessments/'+id+'/evidence');if(alive&&v===sessionVersion.value&&selected.value?.id===id){if(!Array.isArray(data.trades)||!Array.isArray(data.decisions))throw new Error('交易依据格式不正确');evidenceRows.value=data}}
 catch(e){if(alive&&v===sessionVersion.value&&selected.value?.id===id)evidenceError.value=(e as Error).message}
 finally{if(alive&&v===sessionVersion.value&&selected.value?.id===id)evidenceLoading.value=false}
}
const evidenceStatusNames:Row={COMPLETED:'已完成',REFUNDED:'已退款',CANCELLED:'已取消',PAID:'已付款',SHIPPED:'已发货',DELIVERED:'已交付',PENDING_PAYMENT:'待付款',PENDING_SELLER:'待接受',AWAITING_MEETUP:'待见面',PARTIALLY_CONFIRMED:'单方确认',REJECTED:'未成立 / 已驳回',UPHELD:'已认定成立',OVERTURNED:'原裁决已撤销',APPROVED:'已通过',PENDING:'待处理',PROCESSING:'处理中',ARBITRATING:'仲裁中',EXPIRED:'已过期'}
function evidenceStatus(value:string){return evidenceStatusNames[value]||value}
function review(row:Row){if(saving.value)return;selected.value=row;label.value=reviewState(row)==='REVIEWED'&&[0,1].includes(row.reviewLabel)?row.reviewLabel:-1;reason.value=row.reviewReason||'';error.value='';evidenceRows.value=null;reviewOpen.value=true;void loadEvidence()}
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
 <div v-if="Object.keys(loadErrors).length" class="refresh-errors"><el-alert v-for="(message,key) in loadErrors" :key="key" type="warning" :title="message" :closable="false" show-icon/><el-button :loading="busy" @click="load()">重新读取</el-button></div>
 <el-card v-if="section==='risk'" shadow="never" class="review-page">
  <div class="section-heading review-heading"><div class="review-counts"><span>待人工复核 <strong>{{intake?.manualPending??status.pendingSnapshots??'—'}}</strong></span><span>有效商品 <strong>{{status.trainableSamples??'—'}}</strong></span></div><div class="compact-actions"><el-tag :type="runtimeKnown?'success':'info'">{{runtimeKnown?'核验服务已启用':'服务状态待确认'}}</el-tag><el-button v-if="Number(status.trainableSamples)>0" :loading="exporting" @click="exportData">导出复核结果</el-button></div></div>
  <div class="snapshot-list" v-loading="busy">
   <p v-if="!busy&&!error&&!Object.keys(loadErrors).length&&!rows.length" class="list-blank">暂无核验记录</p>
   <article v-for="row in rows" :key="row.id" class="snapshot-card">
    <div class="snapshot-content"><h4><a v-if="goodsUrl(row)" :href="goodsUrl(row)" target="_blank" rel="noopener noreferrer">{{row.goodsTitle||'商品 #'+row.goodsId}}</a><span v-else>{{row.goodsTitle||'商品 #'+row.goodsId}}</span></h4><p class="snapshot-date">{{date(row.observedAt)}} · {{row.sellerDisplayName||'卖家未记录'}}</p><div class="snapshot-tags"><el-tag :type="reviewState(row)==='INVALID'?'danger':reviewState(row)==='PENDING'?'info':row.reviewLabel===1?'warning':'success'" size="small">{{reviewName(row)}}</el-tag><el-tag v-if="['HIGH','MEDIUM'].includes(parsed(row.resultJson).riskLevel)" type="warning" size="small">{{riskName(row)}}</el-tag><span class="goods-state">{{goodsState(row)}}</span></div><p v-if="row.canReview!==true&&!row.automatic" class="snapshot-evidence">{{reviewState(row)==='PENDING'?'仅可查看历史记录':'已保留处理结果'}}</p></div>
    <div class="snapshot-action"><el-button :type="row.canReview===true?'primary':'default'" :disabled="saving" @click="review(row)">{{row.canReview===true&&reviewState(row)==='PENDING'?'处理':'查看'}}</el-button></div>
   </article>
  </div>
  <el-pagination v-if="total>20" :pager-count="5" v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next" :disabled="busy" @current-change="changeReviewPage"/>
 </el-card>
 <template v-else-if="section==='links'">
  <el-card v-if="linkModel" shadow="never" class="link-model-page">
   <div class="section-heading"><div><h3>站外链接识别</h3><p>商品核验时自动检查描述中的站外链接。</p></div><el-tag :type="linkModel.enabled?'success':'warning'">{{linkModel.enabled?'已上线':'未启用'}}</el-tag></div>
   <dl class="sample-progress"><div><dt>真实来源记录</dt><dd>{{Number(linkModel.rawRows).toLocaleString()}}</dd></div><div><dt>独立域名测试</dt><dd>{{Number(linkModel.testRows).toLocaleString()}}</dd></div><div><dt>风险提示精确率</dt><dd>{{percent(linkModel.metrics?.precision)}}</dd></div><div><dt>正常链接误报率</dt><dd>{{percent(linkModel.metrics?.falsePositiveRate)}}</dd></div></dl>
   <p>仅提示高置信度风险链接，不直接扣信用分。测试召回率 {{percent(linkModel.metrics?.recall)}}；未触发提示不代表链接安全。</p>
   <el-collapse class="training-details"><el-collapse-item title="数据来源与验证记录" name="link-report">
    <p><a :href="linkModel.sourceUrl" target="_blank" rel="noopener noreferrer">PhreshPhish 原始数据</a> · {{linkModel.license}}</p><p>训练 {{Number(linkModel.trainingRows).toLocaleString()}} 条；最终测试按域名隔离。前一版未通过的测试已转为校准数据，最终确认使用此前未使用的域名，不作为未来时间或本站场景验证。</p>
    <p>{{linkModel.sourceVerificationRows}} 条原始标注核对记录单独保留，不计入下方本站人工复核数量。</p><el-button :loading="linkProofBusy" @click="loadLinkProof">读取 120 条来源记录</el-button><el-alert v-if="linkProofError" :title="linkProofError" type="error" :closable="false"/>
    <el-table v-if="linkProof" :data="linkProof.rows" max-height="360"><el-table-column prop="sourceSampleId" label="原始样本 SHA256" min-width="260"/><el-table-column label="原始标注" width="110"><template #default="{row}">{{row.label===1?'钓鱼链接':'正常链接'}}</template></el-table-column><el-table-column prop="sourceShard" label="来源分片" min-width="190"/><el-table-column prop="sourceRow" label="原始行号" width="110"/></el-table>
   </el-collapse-item></el-collapse>
  </el-card>
  <el-empty v-if="!busy&&!linkModel&&!Object.keys(loadErrors).length" description="尚未配置链接识别模型" :image-size="72"/>
 </template>
 <template v-else-if="section==='model'">


  <el-card v-if="controlled||useIndependent" shadow="never" class="controlled-model-page">
   <div class="model-header">
    <div>
     <h3>履约风险模型 <span v-if="activeId">#{{activeId}}</span></h3>
     <p>{{modelSummary}}</p>
    </div>
    <el-tag round :type="exposureLabel==='全站运行'?'success':exposureLabel==='规则回退中'?'warning':'info'">{{exposureLabel}}</el-tag>
   </div>
   <div class="training-pool">
    <div>
     <span>{{useIndependent?'独立训练样本':'可用样本'}}</span>
     <strong>{{poolSize??'—'}} <small>/ {{poolTarget??'—'}} 件</small></strong>
     <el-progress v-if="sampleProgress!==null" :percentage="sampleProgress" :show-text="false" :stroke-width="6"/>
    </div>
    <div><span>正常履约</span><strong>{{(useIndependent?status.sampleCollection?.normalLabels:controlled?.normalSamples)??'—'}}</strong></div>
    <div><span>责任成立</span><strong>{{(useIndependent?status.sampleCollection?.riskLabels:controlled?.riskSamples)??'—'}}</strong></div>
   </div>
   <div v-if="!useIndependent&&controlled?.replay?.monitor&&(controlled.replay.monitor.fp||controlled.replay.monitor.fn)" class="replay-notice">
    组外受控回放 {{controlled.replay.samples}} 件，误报 {{controlled.replay.monitor.fp}} 件，漏报 {{controlled.replay.monitor.fn}} 件
   </div>
   <div class="workflow-actions">
    <el-button type="primary" :loading="training" :disabled="changingExposure||!(useIndependent?canTrain:canTrainControlled)" @click="useIndependent?train():trainControlled()">{{activeId?'重新训练':'训练并验证'}}</el-button>
    <el-button @click="section='risk'">查看核验记录</el-button>
   </div>
   <el-alert v-if="lastResult" class="training-result" :type="lastResult.activated?'success':'warning'" :title="lastResult.activated?'验证通过，新版本已启用':lastResult.reason||'未通过验证，保留原有核验方式'" :closable="false"/>
   <el-collapse class="training-details">
    <el-collapse-item title="样本与验证详情" name="report">
     <template v-if="!useIndependent&&controlled?.labelSources">
      <p>站内受控 {{controlled.labelSources.controlled}} 件 · 隔离流程 {{controlled.labelSources.isolated}} 件 · 普通交易 {{controlled.labelSources.ordinary}} 件</p>
     </template>
     <template v-if="visibleReport">
      <p>最近训练 {{visibleReport.trainSize}} 件 · 验证 {{visibleReport.validationSize}} 件 · 测试 {{visibleReport.testSize}} 件</p>
      <p v-if="visibleReport.testEvaluated">{{useIndependent?'独立时间测试':'受控场景测试'}} · 精确率 {{percent(visibleReport.testFusion?.precision)}} · 召回率 {{percent(visibleReport.testFusion?.recall)}} · 误报率 {{percent(visibleReport.testFusion?.falsePositiveRate)}}</p>
      <p v-else>验证未通过，本次未评估测试集。</p>
      <p v-if="visibleReport.deploymentGate&&!visibleReport.deploymentGate.passed">{{visibleReport.deploymentGate.failures.join('；')}}</p>
     </template>
     <p v-if="controlled?.replay?.monitor&&(useIndependent||!(controlled.replay.monitor.fp||controlled.replay.monitor.fn))">组外受控回放 {{controlled.replay.samples}} 件 · 误报 {{controlled.replay.monitor.fp}} 件 · 漏报 {{controlled.replay.monitor.fn}} 件</p>
     <p>{{intakeSummary}}</p>
     <p v-if="calibration?.monitor">普通用户已核对 {{calibration.observations}} 件 · 误报 {{calibration.monitor.fp}} 件 · 漏报 {{calibration.monitor.fn}} 件 · {{stageNames[calibration.stage]}}</p>
     <p v-if="exclusions">未计入 {{exclusions}}</p>
    </el-collapse-item>
    <el-collapse-item v-if="controlled&&status.mode!=='VALIDATED_FUSION'" title="全站核验设置" name="scope">
     <el-button :loading="changingExposure" :disabled="!canChangeExposure" @click="changeExposure">{{controlled.siteWideEnabled?'停用全站模型':'启用全站核验'}}</el-button>
    </el-collapse-item>
   </el-collapse>
  </el-card>
  <el-empty v-else-if="!busy&&!loadErrors[0]" description="暂无可用的模型状态" :image-size="72"/>
  <details v-if="scenarioVerification||feedbackTraining||report" class="scenario-verification">
   <summary>历史验收与报告</summary>
   <p v-if="scenarioVerification">{{date(scenarioVerification.checkedAt)}} · 系统场景{{scenarioPassed?'已通过':'记录不完整或未通过'}}</p>
   <template v-if="scenarioVerification">
   <dl class="sample-progress"><div><dt>线上检查通过</dt><dd>{{scenarioVerification.live?.passed}}</dd></div><div><dt>线上检查失败</dt><dd>{{scenarioVerification.live?.failed}}</dd></div><div><dt>信誉回放通过</dt><dd>{{scenarioVerification.creditReplay?.passed}}</dd></div><div><dt>训练链路回归</dt><dd>{{scenarioVerification.trainingRegression?.passed}}</dd></div></dl>
   <el-collapse class="training-details"><el-collapse-item title="查看线上交易核验项目" name="live-scenarios"><p v-for="check in scenarioVerification.live?.checks" :key="check.name">{{check.passed?'已通过':'未通过'}} · {{check.name}}</p></el-collapse-item><el-collapse-item title="查看信誉结算与训练链路验证" name="credit-scenarios"><p v-for="check in scenarioVerification.creditReplay?.checks" :key="check.name">{{check.passed?'已通过':'未通过'}} · {{check.name}}</p><p>七天结算与申诉恢复使用当次记录的隔离副本验证。回归通过不代表真实交易预测准确率。</p></el-collapse-item></el-collapse>
   </template>
   <el-collapse v-if="feedbackTraining" class="training-details">
    <el-collapse-item v-if="feedbackTraining" title="查看历史外部训练报告（未启用）" name="external-feedback"><p><a :href="feedbackTraining.sourceUrl" target="_blank" rel="noopener noreferrer">Olist 原始交易数据</a> · {{feedbackTraining.license}}。目标：{{feedbackTraining.target}}。</p><p>训练区间 {{Number(feedbackTraining.trainSamples).toLocaleString()}} 笔；验证 {{Number(feedbackTraining.validationSamples).toLocaleString()}} 笔；测试 {{Number(feedbackTraining.testSamples).toLocaleString()}} 笔。</p><p>测试误报率 {{percent(feedbackTraining.metrics?.test?.student?.falsePositiveRate)}}，精确率 {{percent(feedbackTraining.metrics?.test?.student?.precision)}}，召回率 {{percent(feedbackTraining.metrics?.test?.student?.recall)}}。{{feedbackTraining.reason}}</p></el-collapse-item>
   </el-collapse>
  <el-card v-if="report" shadow="never"><h3>{{reportHeading}}</h3><el-descriptions :column="1" border><el-descriptions-item label="训练 / 验证 / 测试">{{report.trainSize}} / {{report.validationSize}} / {{report.testSize}}</el-descriptions-item><el-descriptions-item label="训练时间">{{result?.available&&loadErrors[0]?'待刷新确认':date(status.trainedAt)}}</el-descriptions-item></el-descriptions><el-collapse class="training-details"><el-collapse-item title="查看评估详情" name="report"><p>融合系数 {{report.lambda}} · 判定阈值 {{report.threshold}}</p><p v-if="report.testEvaluated===false">验证集没有合格候选，本次未评估独立测试集，模型未启用。</p><el-table v-if="report.testEvaluated!==false" :data="[{name:'仅规则',...report.testRuleOnly},{name:'仅孤立森林',...report.testForestOnly},{name:'融合',...report.testFusion}]"><el-table-column prop="name" label="方案" min-width="130"/><el-table-column v-for="item in [{key:'precision',name:'精确率'},{key:'recall',name:'召回率'},{key:'f1',name:'F1'},{key:'falsePositiveRate',name:'误报率'}]" :key="item.key" :label="item.name" min-width="90"><template #default="{row}">{{number(row[item.key])}}</template></el-table-column></el-table><p v-if="report.deploymentGate">{{report.deploymentGate.passed?'评估达到上线条件':'未达到上线条件：'+report.deploymentGate.failures.join('；')}}</p><p>{{report.creditBrier}}</p></el-collapse-item></el-collapse></el-card>
  </details>
 </template>
 <el-card v-else-if="section==='rules'" shadow="never"><p>助手回答交易与信誉问题时引用以下规则。</p><el-collapse><el-collapse-item v-for="rule in knowledge" :key="rule.id" :title="rule.title" :name="rule.id"><p>{{rule.text}}</p></el-collapse-item></el-collapse></el-card>
 <el-dialog v-model="reviewOpen" :title="reviewAllowed?'处理核验记录':'查看核验记录'" width="min(720px, 94vw)" :show-close="!saving" :close-on-click-modal="!saving" :close-on-press-escape="!saving" destroy-on-close>
  <template v-if="selected">
   <el-alert v-if="error" type="error" :title="error" :closable="false" show-icon/>
   <div class="dialog-goods"><h3>{{selected.goodsTitle||'商品 #'+selected.goodsId}}</h3><a v-if="goodsUrl(selected)" :href="goodsUrl(selected)" target="_blank" rel="noopener noreferrer">查看商品</a></div><p>{{date(selected.observedAt)}} · {{selected.sellerDisplayName||'卖家未记录'}}</p>
   <el-alert v-if="reviewRestriction(selected)" class="evidence-notice" :title="reviewRestriction(selected)" type="warning" :closable="false" show-icon/>
   <p v-for="hit in parsed(selected.resultJson).ruleHits||[]" :key="hit.feature">{{hit.reason}}</p><p v-if="missingNames(selected)">待补充：{{missingNames(selected)}}。</p>
   <el-collapse class="review-evidence"><el-collapse-item title="查看核验依据和记录详情" name="evidence"><el-descriptions :column="1" border><el-descriptions-item label="记录 / 商品">#{{selected.id}} / #{{selected.goodsId}}</el-descriptions-item><el-descriptions-item label="发起人">{{selected.requesterDisplayName||'未记录'}}</el-descriptions-item><el-descriptions-item label="当时提示">{{riskName(selected)}}</el-descriptions-item><el-descriptions-item label="数据状态">{{evidenceName(selected)}}</el-descriptions-item></el-descriptions><el-table :data="selectedFeatures" size="small"><el-table-column label="核验项目" min-width="170"><template #default="{row}">{{featureNames[row.key]||row.key}}</template></el-table-column><el-table-column label="记录值" min-width="100"><template #default="{row}">{{row.value==null?'未提供':number(row.value)}}</template></el-table-column></el-table><p v-if="!parsed(selected.resultJson).ruleHits?.length">本记录没有明确的规则命中，需结合商品与实际交易资料复核。</p></el-collapse-item></el-collapse>
   <section class="actual-evidence" v-loading="evidenceLoading"><h3>关联交易与处理记录</h3><el-alert v-if="evidenceError" :title="evidenceError" type="warning" :closable="false"/><el-button v-if="evidenceError" @click="loadEvidence">重试读取</el-button><template v-if="evidenceRows"><p v-if="!evidenceRows.trades.length">暂无关联交易，需结合商品和其他可核实资料作出结论。</p><article v-for="trade in evidenceRows.trades" :key="trade.kind+trade.id" class="evidence-row"><strong>{{trade.kind==='order'?'线上订单':'线下预约'}} #{{trade.id}}</strong><span>{{evidenceStatus(trade.status)}}</span><small>{{date(trade.completedAt||trade.createdAt)}}</small></article><article v-for="decision in evidenceRows.decisions" :key="decision.kind+decision.id" class="evidence-row"><strong>{{({case:'交易争议',dispute:'交易纠纷',refund:'退款',appeal:'申诉'} as Row)[decision.kind]||'处理记录'}} #{{decision.id}}</strong><span>{{evidenceStatus(decision.status)}}</span><small v-if="decision.penaltyType">{{decision.penaltyType==='MISMATCH'?'描述不符':decision.penaltyType==='NO_SHOW'?'未履约':decision.penaltyType}}</small></article></template></section>
   <el-form v-if="reviewAllowed" label-position="top" class="review-form"><el-form-item label="核验结论"><el-radio-group v-model="label" :disabled="saving" class="review-options"><el-radio :value="-1">暂不提交</el-radio><el-radio :value="0">核实无异常</el-radio><el-radio :value="1">核实有风险</el-radio></el-radio-group></el-form-item><el-form-item label="处理依据"><el-input v-model="reason" type="textarea" :rows="3" maxlength="500" show-word-limit :disabled="saving" placeholder="填写已核对的事实和依据，至少10字"/></el-form-item><p>复核结果不直接扣减信誉分。</p></el-form><p v-else-if="selected.reviewReason">处理依据：{{selected.reviewReason}}</p>
  </template><template #footer><el-button :disabled="saving" @click="reviewOpen=false">返回</el-button><el-button v-if="reviewAllowed" type="primary" :loading="saving" :disabled="!canSave" @click="save">保存复核结果</el-button></template>
 </el-dialog>
</div>
</template>
<style scoped>
.actual-evidence{margin-top:22px}.evidence-row{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;padding:12px 0;border-bottom:1px solid var(--brand-line);font-size:14px}.evidence-row strong{font-size:14px}.evidence-row small{font-size:13px;color:var(--brand-muted)}.review-heading{align-items:center}.review-counts{display:flex;gap:24px;color:var(--brand-muted);font-size:14px}.review-counts strong{font-size:19px;color:var(--brand-ink);margin-left:8px}.compact-actions{align-items:center}.goods-state{font-size:13px;color:var(--brand-muted)}.snapshot-content h4 a:hover{text-decoration:underline}.snapshot-action .el-button{min-width:88px}.training-progress{display:flex;align-items:baseline;gap:12px;margin:20px 0}.training-progress strong{font-size:32px}.training-progress span{color:var(--brand-muted);font-size:15px}.training-details{margin-top:22px}.review-evidence{margin-top:16px}
.algorithm-workbench{display:grid;gap:18px;min-width:0}.el-card{border:1px solid var(--brand-line);border-radius:16px}.summary-heading,.section-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.summary-heading>div,.section-heading>div{min-width:0}.summary-heading h3{display:inline-block;margin:0 0 0 12px}.summary-heading>.el-button{flex-shrink:0}.link-model-page .section-heading{display:flex;justify-content:space-between;gap:16px}.link-model-page .section-heading p{margin-bottom:0}.link-model-page a{color:var(--brand-ink);text-underline-offset:3px}h3{font-size:17px;color:var(--brand-ink);margin:0 0 10px}p{color:var(--brand-muted);font-size:14px;line-height:1.7;margin:10px 0}.sample-progress{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px;margin:20px 0 12px}.sample-progress dt{font-size:13px;color:var(--brand-muted);line-height:1.6}.sample-progress dd{margin:6px 0 0;font-size:23px;font-weight:650;color:var(--brand-ink);font-variant-numeric:tabular-nums}.sample-progress small{font-size:14px;font-weight:400;color:var(--brand-muted)}.scope-note{padding-top:12px;border-top:1px solid var(--brand-line);margin-bottom:0}.section-heading{margin-bottom:18px}.compact-actions,.workflow-actions{display:flex;flex-wrap:wrap;gap:10px}.compact-actions .el-button,.workflow-actions .el-button{margin:0}.workflow-actions{margin-top:16px}.snapshot-list{min-width:0}.snapshot-card{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px;align-items:center;border-top:1px solid var(--brand-line);padding:18px 0}.snapshot-card:first-child{border-top:0;padding-top:0}.snapshot-card:last-child{padding-bottom:0}.snapshot-content{min-width:0}.snapshot-identity,.snapshot-date{font-size:13px;color:var(--brand-muted)}.snapshot-content h4{font-size:17px;line-height:1.6;margin:6px 0;color:var(--brand-ink);overflow-wrap:anywhere}.snapshot-content a,.dialog-goods a{color:var(--brand-ink);text-decoration:none;text-underline-offset:3px}.snapshot-date,.snapshot-people{margin:5px 0}.snapshot-people,.snapshot-evidence{overflow-wrap:anywhere}.snapshot-tags{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.snapshot-evidence{font-size:13px;margin-bottom:0}.snapshot-action .el-button{min-height:44px;white-space:normal}.compact-empty{padding:16px 0;margin:0}.el-pagination{justify-content:flex-end;margin-top:20px}.dialog-goods{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:18px}.dialog-goods h3{margin:0;overflow-wrap:anywhere}.dialog-goods a{font-size:14px}.snapshot-details :deep(.el-descriptions__table){width:100%;table-layout:fixed}.snapshot-details :deep(.el-descriptions__cell){white-space:normal;overflow-wrap:anywhere;word-break:break-word}.evidence-heading{margin-top:22px}.evidence-notice,.training-result{margin-top:18px}.review-form{margin-top:22px}.review-options{display:flex;flex-wrap:wrap;gap:8px 20px}.review-options :deep(.el-radio){margin-right:0;white-space:normal;height:auto;min-height:36px}.report-heading{margin-top:24px}.refresh-errors{display:grid;justify-items:start;gap:10px}.refresh-errors>.el-alert{width:100%}.algorithm-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.algorithm-metrics span,.algorithm-metrics small{display:block;color:var(--brand-muted);font-size:13px;line-height:1.7}.algorithm-metrics strong{display:block;color:var(--brand-ink);font-size:19px;line-height:1.6;margin:10px 0}.knowledge-card{margin-top:20px}@media(max-width:800px){.sample-progress{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.snapshot-card{grid-template-columns:minmax(0,1fr);gap:14px}.snapshot-action{display:flex;justify-content:flex-end}}@media(max-width:600px){.summary-heading,.section-heading{flex-direction:column;align-items:stretch}.summary-heading h3{display:block;margin:10px 0 0}.summary-heading>.el-button{align-self:flex-start}.compact-actions{justify-content:flex-start}.snapshot-action .el-button{width:100%}.algorithm-metrics{grid-template-columns:1fr}.review-options{align-items:flex-start;flex-direction:column}.review-options :deep(.el-radio){min-height:44px}.sample-progress dd{font-size:22px}}
.model-header{display:flex;align-items:center;justify-content:space-between;gap:16px}
.model-header h3{display:flex;align-items:center;gap:10px;margin:0;font-size:19px}
.model-header h3 span{color:var(--admin-muted);font-size:15px;font-weight:500}
.model-header p{margin:8px 0 0;color:var(--admin-muted);font-size:14px}
.model-header .el-tag{padding:0 12px;height:30px;font-size:14px}
.training-pool{display:grid;grid-template-columns:1.45fr 1fr 1fr;padding:24px 0;margin:24px 0;background:var(--admin-canvas);border-radius:10px;font-variant-numeric:tabular-nums}
.training-pool>div{padding:0 clamp(18px,2.2vw,40px);min-width:0}
.training-pool>div+div{border-left:1px solid var(--admin-line)}
.training-pool span,.training-pool small{color:var(--admin-muted);font-size:14px;font-weight:500}
.training-pool strong{display:block;margin:8px 0;font-size:30px;line-height:1.2}
.replay-notice{margin:0 0 18px;color:#915508;font-size:14px;line-height:1.65}
@media(max-width:680px){.training-pool{grid-template-columns:1fr 1fr;row-gap:22px}.training-pool>div:first-child{grid-column:1/-1}.training-pool>div:nth-child(2){border:0}.training-pool strong{font-size:24px}.model-header{align-items:flex-start}}
</style>
