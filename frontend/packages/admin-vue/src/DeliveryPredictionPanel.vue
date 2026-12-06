<script setup lang="ts">
import { computed, reactive, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { api, sessionVersion, date, type Row } from './api'
const props=defineProps<{revision:number,mode?:'versions'|'operations'|'single'}>()
const base='/admin/algorithms/external-research'
const models=ref<Row[]>([]),active=ref<Row>({recordId:null,revision:0}),cases=ref<Row[]>([]),casesRecordId=ref<unknown>(null)
const selectedModelId=ref<number|string|null>(null),selectedCaseId=ref(''),modelReady=ref(false),casesReady=ref(false),modelsLoading=ref(false),casesLoading=ref(false),busy=ref(''),modelError=ref(''),casesError=ref(''),error=ref(''),prediction=ref<Row|null>(null)
const featureDefinitions=ref<Row[]>([]),featureInputs=reactive<Row>({}),inputSection=ref('')
const ranking=ref<Row|null>(null),rankError=ref('')
const detailsOpen=ref(false),inspectedModel=ref<Row|null>(null)
function inspectModel(model:Row){inspectedModel.value=model;detailsOpen.value=true}
async function activateModel(model:Row){if(busy.value||!modelReady.value)return;selectedModelId.value=model.recordId;await activate()}
const inputMode=computed(()=>inputSection.value==='features'?'features':'case')
const selectedModel=computed(()=>models.value.find(row=>String(row.recordId)===String(selectedModelId.value))||null)
const activeModel=computed(()=>models.value.find(row=>String(row.recordId)===String(active.value.recordId))||null)
const versionRows=computed(()=>{const rows=[...models.value];if(active.value.recordId!=null&&!rows.some(row=>String(row.recordId)===String(active.value.recordId)))rows.unshift({...active.value,activeFallback:true});return rows.sort((a,b)=>Number(String(b.recordId)===String(active.value.recordId))-Number(String(a.recordId)===String(active.value.recordId)))})
const selectedCase=computed(()=>cases.value.find(row=>String(row.id)===selectedCaseId.value)||null)
const canActivate=computed(()=>modelReady.value&&!modelsLoading.value&&!busy.value&&selectedModel.value?.eligibility?.eligible===true&&String(selectedModel.value.recordId)!==String(active.value.recordId))
const featureNames:Row={itemCount:'订单商品件数',estimatedDays:'预计交付时长',purchaseHour:'下单小时',purchaseWeekday:'下单星期',sellerCompletedCount:'卖家此前已交付订单',sellerLateRate:'卖家历史晚交付率',sellerMeanDeliveryDays:'卖家历史平均交付天数',sellerMeanDelayDays:'卖家历史平均超出预计天数',sellerCompleted30d:'卖家此前30天交付订单',sellerLateRate30d:'卖家此前30天晚交付率',totalWeightKg:'商品总重量',totalVolumeLiters:'商品总体积',maxDimensionCm:'商品最长边',sameState:'是否同州配送',distanceKm:'配送距离'}
const definitionsReady=computed(()=>[10,15].includes(featureDefinitions.value.length)&&Object.keys(featureNames).slice(0,featureDefinitions.value.length).every(key=>featureDefinitions.value.some(item=>item.name===key)))
const canPredict=computed(()=>modelReady.value&&casesReady.value&&!modelsLoading.value&&!casesLoading.value&&!busy.value&&active.value.recordId!=null&&String(casesRecordId.value)===String(active.value.recordId)&&(inputMode.value==='features'?definitionsReady.value:!!selectedCase.value))
const canRank=computed(()=>modelReady.value&&casesReady.value&&!modelsLoading.value&&!casesLoading.value&&!busy.value&&active.value.recordId!=null&&String(casesRecordId.value)===String(active.value.recordId)&&cases.value.length>0)
const featureRows=computed(()=>Object.entries(selectedCase.value?.features||{}).map(([key,value])=>({name:featureNames[key]||key,value:featureValue(key,value)})))
const alertLabel=computed(()=>prediction.value?.threshold===1?'当前模型不触发分类预警':prediction.value?.alert?'达到关注提示分值':'未达到关注提示分值')
const unavailableDetails=computed(()=>{
 const result=prediction.value
 if(!result||result.available)return ''
 const missing=Array.isArray(result.missingFeatures)?result.missingFeatures.map((key:string)=>featureNames[key]||key):[]
 const outside=Array.isArray(result.outOfRange)?result.outOfRange.map((entry:any)=>{const key=typeof entry==='string'?entry:entry.feature||entry.key;return featureNames[key]||key||'部分输入'}):[]
 return [missing.length?'缺少：'+missing.join('、'):'',outside.length?'超出适用范围：'+outside.join('、'):''].filter(Boolean).join('；')
})
let alive=true,modelSequence=0,caseSequence=0,operationSequence=0,predictionSequence=0,rankingSequence=0
const sessionCurrent=(v:number)=>alive&&v===sessionVersion.value
function probability(value:unknown){return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1}
function percent(value:unknown){return probability(value)?(Number(value)*100).toFixed(2)+'%':'—'}
function scorePoints(value:unknown){return probability(value)?(Number(value)*100).toFixed(2)+' 分':'—'}
function shortHash(value:unknown){return typeof value==='string'?value.slice(0,12):'—'}
function featureValue(key:string,value:unknown){if(typeof value!=='number'||!Number.isFinite(value))return '未提供';if(key.includes('Rate'))return percent(value);if(key==='purchaseWeekday')return ['周一','周二','周三','周四','周五','周六','周日'][value]||'未提供';if(key==='sameState')return value===1?'同州（1）':value===0?'跨州（0）':'未提供';const physicalUnits:Row={totalWeightKg:'kg',totalVolumeLiters:'L',maxDimensionCm:'cm',distanceKm:'km'};if(physicalUnits[key])return value.toLocaleString('zh-CN')+' '+physicalUnits[key];if(key.includes('Days'))return value.toFixed(2)+' 天';return value.toLocaleString('zh-CN')}
function rangeText(definition:Row){const units:Row={items:'件',days:'天',hour_0_23:'0～23时',weekday_monday_0:'周一=0，周日=6',orders:'笔',ratio:'0～1的小数'},physicalUnits:Row={totalWeightKg:'kg',totalVolumeLiters:'L',maxDimensionCm:'cm',sameState:'0=跨州，1=同州',distanceKm:'km'};const unit=physicalUnits[definition.name]||units[definition.unit]||definition.unit;const format=(value:number)=>value.toLocaleString('zh-CN',{maximumFractionDigits:3});return `约 ${format(definition.min)} ～ ${format(definition.max)}${unit?' · '+unit:''}`}
function validActive(value:Row){return !!value&&Number.isSafeInteger(value.revision)&&value.revision>=0&&(value.recordId===null||Number.isSafeInteger(value.recordId)&&value.recordId>0)}
function clearPrediction(){predictionSequence++;prediction.value=null;error.value=''}
function clearRanking(){rankingSequence++;ranking.value=null;rankError.value=''}
function reset(){detailsOpen.value=false;inspectedModel.value=null;models.value=[];active.value={recordId:null,revision:0};cases.value=[];casesRecordId.value=null;selectedModelId.value=null;selectedCaseId.value='';featureDefinitions.value=[];Object.keys(featureInputs).forEach(key=>delete featureInputs[key]);inputSection.value='';modelReady.value=false;casesReady.value=false;modelsLoading.value=false;casesLoading.value=false;busy.value='';modelError.value='';casesError.value='';clearPrediction();clearRanking()}
async function loadModels(){
 const s=++modelSequence,v=sessionVersion.value;modelsLoading.value=true;modelReady.value=false;modelError.value='';clearPrediction();clearRanking()
 try{
  const value=await api(base+'/models')
  if(!sessionCurrent(v)||s!==modelSequence)return
  if(!Array.isArray(value.items)||!validActive(value.active))throw new Error('模型列表响应不完整，请重新读取')
  models.value=value.items;active.value=value.active;modelReady.value=true
  if(!models.value.some(row=>String(row.recordId)===String(selectedModelId.value)))selectedModelId.value=value.active.recordId??models.value.find(row=>row.eligibility?.eligible===true)?.recordId??models.value[0]?.recordId??null
 }catch(e){if(sessionCurrent(v)&&s===modelSequence)modelError.value=(e as Error).message}
 finally{if(sessionCurrent(v)&&s===modelSequence)modelsLoading.value=false}
}
async function loadCases(){
 const s=++caseSequence,v=sessionVersion.value;casesLoading.value=true;casesReady.value=false;casesError.value='';clearPrediction();clearRanking()
 try{
  const value=await api(base+'/cases')
  if(!sessionCurrent(v)||s!==caseSequence)return
  if(!Array.isArray(value.items)||value.items.some((row:Row)=>row.id==null||!row.features||typeof row.features!=='object'))throw new Error('真实订单列表响应不完整，请重新读取')
  const definitions=Array.isArray(value.featureDefinitions)?value.featureDefinitions:[]
  if(definitions.some((item:Row)=>!Object.hasOwn(featureNames,item.name)||!Number.isFinite(item.min)||!Number.isFinite(item.max)||item.min>item.max)||new Set(definitions.map((item:Row)=>item.name)).size!==definitions.length)throw new Error('模型特征定义无效，请重新读取')
  if(JSON.stringify(featureDefinitions.value)!==JSON.stringify(definitions))Object.keys(featureInputs).forEach(key=>delete featureInputs[key])
  featureDefinitions.value=definitions
  cases.value=value.items;casesRecordId.value=value.activeRecordId;casesReady.value=true
  if(!cases.value.some(row=>String(row.id)===selectedCaseId.value))selectedCaseId.value=cases.value[0]?String(cases.value[0].id):''
 }catch(e){if(sessionCurrent(v)&&s===caseSequence)casesError.value=(e as Error).message}
 finally{if(sessionCurrent(v)&&s===caseSequence)casesLoading.value=false}
}
async function load(){if(busy.value)return;await Promise.all(props.mode==='versions'?[loadModels()]:[loadModels(),loadCases()])}
watch(selectedCaseId,clearPrediction,{flush:'sync'})
watch(inputMode,clearPrediction,{flush:'sync'})
watch(featureInputs,clearPrediction,{deep:true,flush:'sync'})
watch(sessionVersion,()=>{modelSequence++;caseSequence++;operationSequence++;reset();void load()},{immediate:true,flush:'sync'})
watch(()=>props.revision,()=>{if(!busy.value)void load()})
onBeforeUnmount(()=>{alive=false;modelSequence++;caseSequence++;operationSequence++;predictionSequence++;rankingSequence++})
async function activate(){
 if(!canActivate.value||!selectedModel.value)return
 const s=++operationSequence,v=sessionVersion.value,id=selectedModel.value.recordId,revision=active.value.revision
 busy.value='activate';clearPrediction();clearRanking();caseSequence++;casesLoading.value=false;casesReady.value=false
 try{
  const value=await api(base+'/activate','POST',{recordId:id,expectedRevision:revision})
  if(!sessionCurrent(v)||s!==operationSequence)return
  if(!validActive(value)||value.recordId!==id||value.revision<=revision)throw new Error('启用响应未确认当前模型版本')
  active.value=value;ElMessage.success('交付参考模型已启用');if(props.mode!=='versions')await loadCases()
 }catch(e){if(sessionCurrent(v)&&s===operationSequence){error.value=(e as Error).message+'；请重新读取模型状态后确认';modelReady.value=false}}
 finally{if(sessionCurrent(v)&&s===operationSequence)busy.value=''}
}
async function disable(){
 if(busy.value||modelsLoading.value||!modelReady.value||active.value.recordId==null)return
 const s=++operationSequence,v=sessionVersion.value,revision=active.value.revision
 busy.value='disable';clearPrediction();clearRanking();caseSequence++;casesLoading.value=false;casesReady.value=false
 try{
  const value=await api(base+'/disable','POST',{expectedRevision:revision})
  if(!sessionCurrent(v)||s!==operationSequence)return
  if(!validActive(value)||value.recordId!==null||value.revision<=revision)throw new Error('停用响应未确认当前模型状态')
  active.value=value;cases.value=[];casesRecordId.value=null;selectedCaseId.value='';featureDefinitions.value=[];Object.keys(featureInputs).forEach(key=>delete featureInputs[key]);ElMessage.success('交付参考模型已停用')
 }catch(e){if(sessionCurrent(v)&&s===operationSequence){error.value=(e as Error).message+'；请重新读取模型状态后确认';modelReady.value=false}}
 finally{if(sessionCurrent(v)&&s===operationSequence)busy.value=''}
}
async function predict(){
 if(!canPredict.value)return
 const mode=inputMode.value
 if(mode==='features'){
  const missing=featureDefinitions.value.filter(item=>typeof featureInputs[item.name]!=='number'||!Number.isFinite(featureInputs[item.name]))
  if(missing.length){clearPrediction();error.value='请填写：'+missing.map(item=>featureNames[item.name]).join('、');return}
  if(featureDefinitions.value.some(item=>item.name==='sameState')&&![0,1].includes(featureInputs.sameState)){clearPrediction();error.value='是否同州配送请填写0或1';return}
 }
 const s=++operationSequence,v=sessionVersion.value,id=selectedCaseId.value,recordId=active.value.recordId,revision=active.value.revision
 const body=mode==='features'?{features:Object.fromEntries(featureDefinitions.value.map(item=>[item.name,featureInputs[item.name]])),domain:'OLIST_DELIVERY',expectedRevision:revision}:{caseId:id}
 clearPrediction();const p=predictionSequence;busy.value='predict'
 try{
  const value=await api(base+'/predict','POST',body)
  if(!sessionCurrent(v)||s!==operationSequence||p!==predictionSequence||inputMode.value!==mode||mode==='case'&&selectedCaseId.value!==id)return
  if(value.available===false){prediction.value=value;return}
  if(value.available!==true||!probability(value.probability)||!probability(value.score)||value.score!==value.probability||value.scoreKind!=='UNCALIBRATED_MODEL_SCORE'||value.usage!=='PRIORITIZATION_ONLY'||!probability(value.threshold)||typeof value.alert!=='boolean'||value.scope!=='EXTERNAL_DELIVERY_ASSISTANCE'||!value.model||mode==='case'&&!value.case)throw new Error('预测响应不完整，本次结果未确认')
  if(value.model.recordId!==recordId||value.model.revision!==revision||mode==='case'&&String(value.case.id)!==id){modelReady.value=false;throw new Error('预测期间模型或订单已变化，请重新读取后再运行')}
  prediction.value={...value,inputMode:mode}
 }catch(e){if(sessionCurrent(v)&&s===operationSequence&&p===predictionSequence)error.value=(e as Error).message}
 finally{if(sessionCurrent(v)&&s===operationSequence)busy.value=''}
}
async function rank(){
 if(!canRank.value)return
 const s=++operationSequence,v=sessionVersion.value,recordId=active.value.recordId,revision=active.value.revision
 clearRanking();const r=rankingSequence;busy.value='rank'
 try{
  const value=await api(base+'/rank','POST',{expectedRevision:revision})
  if(!sessionCurrent(v)||s!==operationSequence||r!==rankingSequence)return
  if(value.available===false){ranking.value=value;return}
  if(value.available!==true||value.usage!=='PRIORITIZATION_ONLY'||value.scope!=='EXTERNAL_DELIVERY_ASSISTANCE'||!value.model||!Array.isArray(value.items)||!value.items.length||value.items.some((item:Row,index:number)=>item.rank!==index+1||typeof item.caseId!=='string'||!probability(item.score)||index>0&&item.score>value.items[index-1].score)||new Set(value.items.map((item:Row)=>item.caseId)).size!==value.items.length)throw new Error('排序响应不完整，本次关注顺序未确认')
  if(value.model.recordId!==recordId||value.model.revision!==revision){modelReady.value=false;throw new Error('排序期间模型已变化，请重新读取后再运行')}
  ranking.value=value
 }catch(e){if(sessionCurrent(v)&&s===operationSequence&&r===rankingSequence)rankError.value=(e as Error).message}
 finally{if(sessionCurrent(v)&&s===operationSequence)busy.value=''}
}
</script>
<template>
 <div class="delivery-prediction">
  <el-card v-if="props.mode==='versions'" shadow="never" class="versions-page" v-loading="modelsLoading">
   <div class="models-toolbar"><span>{{modelReady?versionRows.length+' 个模型版本':modelsLoading?'正在读取版本':'版本状态待确认'}}</span><div><a href="#/delivery-report" class="secondary-link">最新报告</a><a href="#/delivery-import" class="import-link">导入模型</a></div></div>
   <el-alert v-if="error" type="error" :title="error" :closable="false" show-icon/>
   <el-alert v-if="modelError" type="error" :title="'模型状态读取失败：'+modelError" :closable="false" show-icon/>
   <template v-if="modelReady">
    <p v-if="active.recordId==null&&models.length" class="inactive-note">尚未启用模型，从下方选择一个已通过验证的版本。</p>
    <div v-if="versionRows.length" class="model-list">
     <article v-for="model in versionRows" :key="model.recordId" class="model-row">
      <div class="model-row-copy"><div class="model-row-title"><h3>模型 #{{model.recordId}}</h3><el-tag :type="String(model.recordId)===String(active.recordId)?'success':model.eligibility?.eligible?'info':'warning'">{{String(model.recordId)===String(active.recordId)?'正在使用':model.eligibility?.eligible?'可启用':'未通过验证'}}</el-tag></div><p>{{model.activeFallback?'启用于 '+date(active.activatedAt):'导入于 '+date(model.importedAt)}}</p></div>
      <div class="model-row-actions"><el-button @click="inspectModel(model)">详情</el-button><el-button v-if="String(model.recordId)===String(active.recordId)" :disabled="!!busy||modelsLoading" :loading="busy==='disable'" @click="disable">停用</el-button><el-button v-else-if="model.eligibility?.eligible" type="primary" :disabled="!!busy||modelsLoading" :loading="busy==='activate'&&String(selectedModelId)===String(model.recordId)" @click="activateModel(model)">启用</el-button></div>
     </article>
    </div>
    <el-empty v-else description="尚无模型版本" :image-size="88"/>
   </template>

  </el-card>
  <template v-else>
   <a v-if="props.mode==='single'" href="#/delivery-priority" class="back-link">← 返回交付排序</a>
   <el-card shadow="never" v-loading="modelsLoading">
    <div class="panel-heading"><div><h3>当前模型</h3><p>{{!modelReady?'状态待确认':active.recordId!=null?'模型 #'+active.recordId+' · 已启用':'尚未启用模型'}}</p></div><a href="#/delivery-models" class="model-management-link">管理模型</a></div>
    <el-alert v-if="error" type="error" :title="error" :closable="false" show-icon/>
    <el-alert v-if="modelError" type="error" :title="'模型状态读取失败：'+modelError" :closable="false" show-icon/>
    <details class="supporting-details"><summary>排序用途</summary><p>分数用于安排交付关注顺序，不改变信誉分或交易裁决。</p></details>
   </el-card>
   <el-card v-if="props.mode!=='single'" shadow="never" v-loading="casesLoading">
    <div class="panel-heading"><div><h3>订单关注顺序</h3><p>按当前模型对已导入的公开订单排序。</p></div><el-button type="primary" :disabled="!canRank" :loading="busy==='rank'" @click="rank">生成排序</el-button></div>
   <el-alert v-if="casesError" type="error" :title="'真实订单读取失败：'+casesError" :closable="false" show-icon/>
   <el-alert v-if="modelReady&&active.recordId==null" title="请先启用满足验证门槛的交付模型。" type="info" :closable="false" show-icon/>
   <el-alert v-else-if="modelReady&&casesReady&&String(casesRecordId)!==String(active.recordId)" title="订单样本与启用模型版本不一致，请重新读取。" type="warning" :closable="false" show-icon/>
   <el-alert v-if="rankError" type="error" :title="rankError" :closable="false" show-icon/>
   <template v-if="ranking"><template v-if="ranking.available"><p>当前模型 #{{ranking.model.recordId}} · 版本 {{ranking.model.revision}} · 共 {{ranking.items.length}} 条真实订单；分数越高越优先关注。</p><el-table :data="ranking.items"><el-table-column prop="rank" label="关注顺序" width="90"/><el-table-column prop="caseId" label="真实匿名订单" min-width="240"/><el-table-column label="关注参考分" min-width="130"><template #default="{row}">{{scorePoints(row.score)}}</template></el-table-column><el-table-column label="下单时间" min-width="175"><template #default="{row}">{{date(row.observedAt)}}</template></el-table-column></el-table></template><el-alert v-else type="warning" :title="ranking.reason||'当前条件下无法生成关注顺序'" :closable="false" show-icon/></template>

    <div class="single-check-entry"><a href="#/delivery-check">测试单笔订单 →</a></div>
   </el-card>
   <el-card v-else shadow="never" v-loading="casesLoading"><h3>选择订单</h3>
   <el-alert v-if="casesError" type="error" :title="'真实订单读取失败：'+casesError" :closable="false" show-icon/>
   <el-alert v-if="modelReady&&active.recordId==null" title="请先启用满足验证门槛的交付模型。" type="info" :closable="false" show-icon/>
   <el-alert v-else-if="modelReady&&casesReady&&String(casesRecordId)!==String(active.recordId)" title="订单样本与启用模型版本不一致，请重新读取。" type="warning" :closable="false" show-icon/>
   <div class="case-selection"><el-form label-position="top"><el-form-item label="真实公开订单"><el-select v-model="selectedCaseId" :disabled="inputMode!=='case'||!modelReady||!casesReady||active.recordId==null||casesLoading||!!busy" placeholder="选择匿名历史订单" class="case-select" filterable><el-option v-for="item in cases" :key="item.id" :value="String(item.id)" :label="item.id+' · '+date(item.observedAt)"/></el-select></el-form-item></el-form><el-button type="primary" :disabled="inputMode!=='case'||!canPredict" :loading="busy==='predict'&&inputMode==='case'" @click="predict">计算关注分</el-button></div>
   <p v-if="casesReady&&active.recordId!=null&&!cases.length">当前模型尚无可用真实订单，请导入包含真实订单样本的模型结果包。</p>
   <el-collapse v-model="inputSection" accordion><el-collapse-item title="输入真实订单特征" name="features"><p>填写你核实的 Olist 同域订单数据。历史统计只包含下单时已知的交付记录，晚交付率用0～1的小数填写。</p><el-alert v-if="!definitionsReady" title="尚未取得当前模型的完整特征范围，请启用模型后重新读取。" type="info" :closable="false"/><el-form v-else label-position="top" :disabled="!!busy||casesLoading||!modelReady"><div class="feature-input-grid"><el-form-item v-for="definition in featureDefinitions" :key="definition.name" :label="featureNames[definition.name]"><el-input-number v-model="featureInputs[definition.name]" controls-position="right" :step="definition.name.includes('Rate')?0.01:definition.name.includes('Days')?0.1:1" :placeholder="'填写'+featureNames[definition.name]"/><span class="feature-range">{{rangeText(definition)}}</span></el-form-item></div><el-button type="primary" :disabled="!canPredict" :loading="busy==='predict'&&inputMode==='features'" @click="predict">使用真实特征计算关注分</el-button></el-form></el-collapse-item></el-collapse>
   <el-collapse v-if="selectedCase&&inputMode==='case'"><el-collapse-item title="查看本次订单的已知特征" name="features"><p>订单 {{selectedCase.id}} · 下单时间 {{date(selectedCase.observedAt)}}</p><el-table :data="featureRows" size="small"><el-table-column prop="name" label="下单时特征" min-width="190"/><el-table-column prop="value" label="真实取值" min-width="130"/></el-table></el-collapse-item></el-collapse>
   <div v-if="prediction" class="prediction-result" aria-live="polite">
    <template v-if="prediction.available"><div class="probability-result"><div><span>延误关注参考分</span><small>仅供排序，未经概率校准</small><strong>{{scorePoints(prediction.score)}}</strong></div><el-tag :type="prediction.alert?'warning':'info'">{{alertLabel}}</el-tag></div><el-descriptions :column="1" border><el-descriptions-item label="关注提示分值">{{scorePoints(prediction.threshold)}}</el-descriptions-item><el-descriptions-item label="运行耗时">{{prediction.latencyMs??'—'}} ms</el-descriptions-item><el-descriptions-item label="实际使用模型">#{{prediction.model.recordId}} · 版本 {{prediction.model.revision}}</el-descriptions-item><el-descriptions-item v-if="prediction.inputMode==='case'" label="实际交付回看">{{prediction.case.observedLabel===1?'晚于预计时间':prediction.case.observedLabel===0?'未晚于预计时间':'未提供实际结果'}}</el-descriptions-item><el-descriptions-item v-else label="输入来源">管理员填写的真实订单特征</el-descriptions-item></el-descriptions><p>{{prediction.inputMode==='case'?'真实标签在预测完成后单独回看，不作为本次预测输入。':'本次为特征输入预测，尚无实际交付标签。'}}单个订单结果不能代表整体预测效果。</p></template>
    <el-alert v-else type="warning" :title="prediction.reason||'当前条件下无法预测'" :description="unavailableDetails" :closable="false" show-icon/>
   </div>

   </el-card>
  </template>
  <el-drawer v-model="detailsOpen" title="模型详情" size="min(520px, 100vw)" destroy-on-close>
   <template v-if="inspectedModel"><el-tag :type="inspectedModel.activeFallback?'info':inspectedModel.eligibility?.eligible?'success':'warning'">{{inspectedModel.activeFallback?'当前启用版本':inspectedModel.eligibility?.eligible?'已通过启用验证':'未通过启用验证'}}</el-tag><h3 class="detail-model-title">模型 #{{inspectedModel.recordId}}</h3><p class="eligibility-reason">{{inspectedModel.eligibility?.reason||(inspectedModel.activeFallback?'此版本不在最近版本列表中，已保留当前启用信息。':'尚无验证说明')}}</p>
    <el-descriptions :column="1" border class="model-details"><el-descriptions-item label="导入时间">{{date(inspectedModel.importedAt)}}</el-descriptions-item><el-descriptions-item label="模型格式">{{inspectedModel.schemaVersion?'V'+inspectedModel.schemaVersion:'未提供'}}</el-descriptions-item><el-descriptions-item label="模型类型">{{inspectedModel.modelType||'未提供'}}</el-descriptions-item><el-descriptions-item label="SHA256"><code>{{inspectedModel.artifactSha256||'未提供'}}</code></el-descriptions-item><el-descriptions-item v-if="String(inspectedModel.recordId)===String(active.recordId)" label="启用时间">{{date(active.activatedAt)}}</el-descriptions-item><el-descriptions-item v-if="String(inspectedModel.recordId)===String(active.recordId)" label="启用修订号">{{active.revision}}</el-descriptions-item></el-descriptions>
   </template>
  </el-drawer>
 </div>
</template>
<style scoped>
.model-management-link{color:var(--brand-ink);font-size:14px;text-underline-offset:3px;white-space:nowrap}
.models-toolbar{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:8px}.models-toolbar>span{font-size:14px;color:var(--brand-muted)}.models-toolbar>div{display:flex;gap:12px;align-items:center}.models-toolbar a,.back-link,.single-check-entry a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;font-size:14px;text-decoration:none}.import-link{padding:0 18px;border-radius:8px;background:var(--brand-ink);color:var(--brand-paper)}.secondary-link,.back-link,.single-check-entry a{color:var(--brand-ink)}.model-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:20px;padding:24px 0;border-bottom:1px solid var(--brand-line)}.model-row:last-child{border-bottom:0}.model-row-title{display:flex;align-items:center;flex-wrap:wrap;gap:12px}.model-row-title :deep(.el-tag){font-size:13px}.model-row-title h3{margin:0;font-size:18px}.model-row-copy p{margin:10px 0 0;font-size:14px}.model-row-actions{display:flex;gap:8px}.model-row-actions .el-button{margin:0;min-height:44px}.version-scope{margin:12px 0 0;padding-top:16px;border-top:1px solid var(--brand-line);font-size:14px}.inactive-note{margin-top:20px}.detail-model-title{margin:22px 0 12px}.eligibility-reason{font-size:14px;line-height:1.8;color:var(--brand-muted)}.model-details :deep(.el-descriptions__table){table-layout:fixed;width:100%}.model-details :deep(.el-descriptions__cell){overflow-wrap:anywhere;word-break:break-word;white-space:normal}.model-details code{font-size:13px}.single-check-entry{margin-top:20px;padding-top:12px;border-top:1px solid var(--brand-line)}@media(max-width:600px){.models-toolbar{align-items:flex-start;flex-direction:column}.models-toolbar>div{width:100%;justify-content:space-between}.model-row{grid-template-columns:1fr;gap:16px;padding:20px 0}.model-row-actions{justify-content:flex-end}.model-row-copy p{line-height:1.7}}
.delivery-prediction{display:grid;gap:20px}.el-card{border:1px solid var(--brand-line);border-radius:16px}.panel-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;margin-bottom:18px}h3{font-size:18px;color:var(--brand-ink);margin:0 0 10px}p{font-size:14px;color:var(--brand-muted);line-height:1.8;margin:10px 0}.el-alert+.el-alert{margin-top:12px}.active-delivery-model{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;border:1px solid var(--brand-line);border-radius:12px;background:var(--brand-canvas);padding:16px;margin:18px 0}.active-delivery-model>div{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.active-delivery-model strong{color:var(--brand-ink);font-size:16px}.active-delivery-model span{font-size:14px;color:var(--brand-muted)}.model-fingerprint{width:100%;margin:0;overflow-wrap:anywhere}.model-selection,.case-selection{display:flex;align-items:flex-end;gap:12px;margin:18px 0}.model-selection .el-form,.case-selection .el-form{flex:1;min-width:0}.model-selection .el-form-item,.case-selection .el-form-item{margin-bottom:0}.model-select,.case-select{width:100%}.feature-input-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px}.feature-input-grid :deep(.el-input-number){width:100%}.feature-range{display:block;color:var(--brand-muted);font-size:13px;line-height:1.7;margin-top:6px;overflow-wrap:anywhere}.prediction-result{margin-top:22px;border-top:1px solid var(--brand-line);padding-top:18px}.probability-result{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:20px}.probability-result span{display:block;color:var(--brand-muted);font-size:14px}.probability-result strong{display:block;font-size:36px;line-height:1.6;color:var(--brand-ink);font-variant-numeric:tabular-nums}.prediction-result :deep(.el-descriptions__table){width:100%;table-layout:fixed}.prediction-result :deep(.el-descriptions__cell){white-space:normal;overflow-wrap:anywhere;word-break:break-word}@media(max-width:650px){.feature-input-grid{grid-template-columns:1fr}.panel-heading,.model-selection,.case-selection{align-items:stretch;flex-direction:column}.model-selection>.el-button,.case-selection>.el-button{margin:0}.probability-result{align-items:flex-start;flex-direction:column}.active-delivery-model{align-items:flex-start}.active-delivery-model>div{align-items:flex-start;flex-direction:column}}
</style>
