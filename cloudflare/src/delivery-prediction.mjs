import { one, all, get, parse, setting, saveSetting, requireAdmin, fail, now, audit } from './db.mjs';
import { validateExternalBundle, predictExternalStudent } from './external-research.mjs';
const BASE='/admin/algorithms/external-research', KEY='externalDeliveryActive', SCOPE='EXTERNAL_DELIVERY_ASSISTANCE';
const paths=new Set(['/models','/activate','/disable','/cases','/predict','/rank'].map(s=>BASE+s));
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const response=data=>new Response(JSON.stringify({code:200,message:'成功',data}),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const unavailable=(code,reason,extra={})=>({available:false,code,reason,scope:SCOPE,activeForCampusRisk:false,...extra});

export function deliveryEligibility(bundle) {
 const no=reason=>({eligible:false,reason,level:'NOT_ELIGIBLE'});
 try { validateExternalBundle(bundle); } catch { return no('模型工件校验未通过，请重新导入完整结果'); }
 if(bundle.schemaVersion!==2) return no('旧版单树只保留结果查看，不能启用为交付预测服务');
 if(bundle.splits.validation.samples<1000||bundle.splits.test.samples<1000) return no('验证集和测试集均需至少1000条真实交付记录');
 const previous=bundle.report.previousStudent;
 if(!object(previous)||!/^[a-f0-9]{64}$/.test(previous.artifactSha256||'')) return no('缺少旧版学生的同分区对照结果');
 for(const partition of ['validation','test']) {
  const compared=partition==='validation'?bundle.report.validationMetrics:bundle.report.metrics;
  const old=partition==='validation'?previous.validationMetrics:previous.metrics;
  const student=compared?.student,baseline=compared?.baseline;
  if(![student,baseline,old].every(m=>object(m)&&['brier','rocAuc','prAuc'].every(k=>finite(m[k])&&m[k]>=0&&m[k]<=1))) return no('缺少完整的验证、测试和旧版对照指标');
  if(!(student.brier<Math.min(baseline.brier,old.brier)&&student.rocAuc>=Math.max(baseline.rocAuc,old.rocAuc)&&student.prAuc>=Math.max(baseline.prAuc,old.prAuc))) return no((partition==='validation'?'验证集':'测试集')+'尚未同时满足概率误差改善、排序能力不下降的启用条件');
 }
 if(bundle.models.student.featureNames.length===15) {
  const coverage=bundle.report.servingCoverage,metrics=bundle.report.inRangeMetrics;
  if(!object(coverage)||!Number.isSafeInteger(coverage.inRange)||coverage.inRange<1000||coverage.total!==bundle.splits.test.samples||!finite(coverage.rate)||Math.abs(coverage.rate-coverage.inRange/coverage.total)>1e-8)return no('缺少实际适用范围的有效测试覆盖');
  if(![metrics?.student,metrics?.baseline,metrics?.previousStudent].every(m=>object(m)&&['rocAuc','prAuc'].every(k=>finite(m[k])&&m[k]>=0&&m[k]<=1)))return no('缺少实际适用范围的排序验证指标');
  if(!['rocAuc','prAuc'].every(k=>metrics.student[k]>=Math.max(metrics.baseline[k],metrics.previousStudent[k])))return no('实际适用范围的排序能力尚未优于对照');
 }
 return {eligible:true,reason:'已满足外部交付排序辅助条件；实际适用范围内尚未证明概率误差优于常数基线',level:'ASSISTIVE_EXTERNAL_ONLY',mode:'RANKING_ONLY'};
}

function activeView(state) {
 return {enabled:state?.enabled===true,recordId:state?.enabled===true?state.recordId:null,artifactSha256:state?.enabled===true?state.artifactSha256:null,revision:state?.revision||0,activatedAt:state?.enabled===true?state.activatedAt:null,scope:SCOPE,activeForCampusRisk:false};
}
async function resolveActive(ctx) {
 const state=await setting(ctx.db,KEY),active=activeView(state);
 if(!active.enabled||!active.recordId) return {active,error:unavailable('NOT_ACTIVATED','请先启用满足验证条件的交付模型')};
 const record=await one(ctx.db,"SELECT * FROM records WHERE kind='external_research' AND id=? AND deleted_at IS NULL",[active.recordId]);
 if(!record||parse(record.body).artifactSha256!==active.artifactSha256) return {active,error:unavailable('MODEL_UNAVAILABLE','当前交付模型已变化，请管理员重新读取并启用')};
 const bundle=parse(record.body).bundle,eligibility=deliveryEligibility(bundle);
 if(!eligibility.eligible) return {active,error:unavailable('MODEL_NOT_ELIGIBLE',eligibility.reason)};
 return {active,bundle,record};
}
const modelView=active=>({recordId:active.recordId,artifactSha256:active.artifactSha256,revision:active.revision});
function expected(ctx,state) { if(!Number.isSafeInteger(ctx.body.expectedRevision)||ctx.body.expectedRevision<0) fail(400,'请先读取当前交付模型版本'); if(ctx.body.expectedRevision!==(state?.revision||0)) fail(409,'交付模型已被切换，请刷新后重试'); }

function featureAvailability(bundle,features) {
  if(!object(features))fail(400,'请提供完整交付特征');
  const names=bundle.models.student.featureNames;
  const missing=names.filter(name=>!finite(features[name]));
  if(missing.length)return unavailable('MISSING_FEATURES','交付特征不完整，未输出评分',{missingFeatures:missing});
  if(Object.keys(features).length!==names.length||Object.keys(features).some(name=>!names.includes(name)))fail(400,'特征中包含未定义字段或实际结果标签');
  const outOfRange=bundle.serving.features.filter(f=>features[f.name]<f.min||features[f.name]>f.max||!Number.isFinite(Math.fround(features[f.name]))).map(f=>f.name);
  if(outOfRange.length)return unavailable('OUT_OF_RANGE','输入超出模型训练范围，未输出评分',{outOfRange});
  if(!['itemCount','purchaseHour','purchaseWeekday','sellerCompletedCount','sellerCompleted30d',...(names.includes('sameState')?['sameState']:[])].every(name=>Number.isInteger(features[name])))fail(400,'件数、时间和历史计数必须为整数');
  if(names.includes('sameState')&&![0,1].includes(features.sameState))fail(400,'是否同州须填写0或1');
  return null;
}

export async function deliveryPredictionRoutes(ctx) {
 if(!paths.has(ctx.path)) return undefined;
 requireAdmin(ctx);
 const suffix=ctx.path.slice(BASE.length);
 if(suffix==='/models'&&ctx.method==='GET') {
  const state=await setting(ctx.db,KEY),active=activeView(state),records=await all(ctx.db,"SELECT * FROM records WHERE kind='external_research' AND deleted_at IS NULL ORDER BY id DESC LIMIT 20");
  return response({items:records.map(record=>{const b=parse(record.body),bundle=b.bundle;return {recordId:record.id,artifactSha256:b.artifactSha256,importedAt:b.importedAt,schemaVersion:bundle?.schemaVersion,modelType:bundle?.models?.student?.type,eligibility:deliveryEligibility(bundle),active:active.enabled&&active.recordId===record.id};}),active,scope:SCOPE,activeForCampusRisk:false});
 }
 if((suffix==='/activate'||suffix==='/disable')&&ctx.method==='POST') {
  const state=await setting(ctx.db,KEY); expected(ctx,state);
  if(suffix==='/disable') {
   const saved=await saveSetting(ctx.db,KEY,{enabled:false,recordId:null,artifactSha256:null,activatedAt:null},ctx.body.expectedRevision);
   await audit(ctx,'external-delivery-disable',state?.recordId);return response(activeView(saved));
  }
  if(!Number.isSafeInteger(ctx.body.recordId)||ctx.body.recordId<=0) fail(400,'请选择已导入的交付模型');
  const record=await get(ctx.db,'external_research',ctx.body.recordId),body=parse(record.body),eligibility=deliveryEligibility(body.bundle);
  if(!eligibility.eligible) fail(409,eligibility.reason);
  const saved=await saveSetting(ctx.db,KEY,{enabled:true,recordId:record.id,artifactSha256:body.artifactSha256,activatedAt:now(),activatedBy:ctx.user.id},ctx.body.expectedRevision);
  await audit(ctx,'external-delivery-activate',record.id);return response(activeView(saved));
 }
 if(suffix==='/cases'&&ctx.method==='GET') {
  const {active,bundle,error}=await resolveActive(ctx);if(error)return response({...error,items:[],activeRecordId:null});
  return response({available:true,items:bundle.serving.cases.map(({id,features,observedAt})=>({id,features,observedAt})),activeRecordId:active.recordId,featureDefinitions:bundle.serving.features,model:modelView(active),scope:SCOPE,activeForCampusRisk:false});
 }
 if(suffix==='/rank'&&ctx.method==='POST') {
  const {active,bundle,error}=await resolveActive(ctx);if(error)return response(error);
  if(ctx.body.expectedRevision!=null&&ctx.body.expectedRevision!==active.revision)fail(409,'排序模型已切换，请重新读取后运行');
  const items=[],excluded=[];
  for(const row of bundle.serving.cases){const issue=featureAvailability(bundle,row.features);if(issue){excluded.push({caseId:row.id,code:issue.code});continue;}items.push({caseId:row.id,score:predictExternalStudent(bundle.models.student,row.features),observedAt:row.observedAt});}
  items.sort((a,b)=>b.score-a.score||(a.caseId<b.caseId?-1:a.caseId>b.caseId?1:0));
  return response({available:true,items:items.map((row,index)=>({rank:index+1,...row})),excluded,model:modelView(active),scope:SCOPE,usage:'PRIORITIZATION_ONLY',scoreKind:'UNCALIBRATED_MODEL_SCORE',activeForCampusRisk:false});
 }
 if(suffix==='/predict'&&ctx.method==='POST') {
  const started=Date.now(),{active,bundle,error}=await resolveActive(ctx);if(error)return response(error);
  if(ctx.body.expectedRevision!=null&&ctx.body.expectedRevision!==active.revision) fail(409,'预测模型已切换，请重新读取订单后预测');
  const hasCase=Object.hasOwn(ctx.body,'caseId'),hasFeatures=Object.hasOwn(ctx.body,'features');
  if(hasCase===hasFeatures) fail(400,'请选择真实订单或提供完整特征，不能同时提交');
  let row=null,features;
  if(hasCase) {
   if(typeof ctx.body.caseId!=='string')fail(400,'真实订单标识无效');
   row=bundle.serving.cases.find(r=>r.id===ctx.body.caseId);if(!row)fail(404,'当前模型没有该真实订单，请重新读取');features=row.features;
  } else {
   if(ctx.body.domain!=='OLIST_DELIVERY')fail(400,'该模型仅接受已声明的外部交付数据域');
   features=ctx.body.features;
  }
  const issue=featureAvailability(bundle,features);if(issue)return response(issue);
  const probability=predictExternalStudent(bundle.models.student,features),threshold=bundle.models.student.threshold;
  return response({available:true,score:probability,scoreKind:'UNCALIBRATED_MODEL_SCORE',usage:'PRIORITIZATION_ONLY',calibrationStatus:'NO_IN_RANGE_PROBABILITY_GAIN',probability,threshold,alert:threshold<1&&probability>=threshold,model:modelView(active),scope:SCOPE,activeForCampusRisk:false,latencyMs:Date.now()-started,case:row?{id:row.id,observedAt:row.observedAt,observedLabel:row.observedLabel}:null});
 }
 fail(405,'该交付服务操作不支持此请求方法');
}
