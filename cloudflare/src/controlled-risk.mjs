import {one,parse,create,setting,saveSetting,now,fail} from './db.mjs';
import {outcomeDataset,OUTCOME_SOURCE,CONTROLLED_OUTCOME_SOURCE} from './risk-outcomes.mjs';
import {FEATURES,prepareDataset,trainPartition,deploymentGate,classification,score,ruleResult,riskDecision,ruleAssessment} from './risk-model.mjs';
import {CALIBRATION_STAGE_SIZE,liveCalibration,controlledReplay} from './risk-calibration.mjs';
const PARTITIONS=['train','validation','test'];
const signature=r=>[r.id,r.label,r.reviewedAt,r.controlledPartition,r.controlledCohort];
const ISOLATED_BASE=1000000000000;
function workflowRows(pack){
 if(pack?.scope!=='CONTROLLED_WORKFLOW_V1'||!Array.isArray(pack.rows))return [];
 const seen=new Set();
 return pack.rows.filter(r=>{
  if(!r||!PARTITIONS.includes(r.controlledPartition)||r.controlledCohort!=='workflow_v1_'+r.controlledPartition||
     r.datasetOrigin!=='CONTROLLED_QA'||r.labelSource!==CONTROLLED_OUTCOME_SOURCE||r.outcomeVerified!==true||
     ![r.id,r.goodsId,r.sellerId,r.requesterId,r.tradeId].every(x=>Number.isSafeInteger(x)&&x>=ISOLATED_BASE)||
     r.sellerId===r.requesterId||seen.has(r.id)||seen.has(r.tradeId))return false;
  seen.add(r.id);seen.add(r.tradeId);return true;
 });
}
async function dataset(ctx,ordinary){
 const outcomes=await outcomeDataset(ctx,true),assigned=outcomes.rows.filter(r=>PARTITIONS.includes(r.controlledPartition));
 const pack=await setting(ctx.db,'riskControlledWorkflow');
 const prepared=prepareDataset([...assigned,...workflowRows(pack)],Date.now(),true),data=prepared.data;
 const isolated=data.filter(r=>r.id>=ISOLATED_BASE).length;
 const sourceCounts={isolated,controlled:data.length-isolated,ordinary:0};
 // A mature ordinary outcome can train the auxiliary model, never supply its QA test result.
 // The independent temporal benchmark still uses only the original ordinary records.
 if(pack&&outcomes.collection.testExcluded){
  const real=ordinary??prepareDataset((await outcomeDataset(ctx)).rows);
  const goods=new Set(data.map(r=>r.goodsId));
  for(const r of real.data){
   if(r.labelSource!==OUTCOME_SOURCE||!r.outcomeVerified||goods.has(r.goodsId))continue;
   data.push({...r,controlledPartition:'train',controlledCohort:null});
   sourceCounts.ordinary++;
  }
  prepared.sampleFiltering.rawLabelled+=sourceCounts.ordinary;
  prepared.sampleFiltering.eligibleUnique=data.length;
 }
 const parts=Object.fromEntries(PARTITIONS.map(part=>[part,data.filter(r=>r.controlledPartition===part)]));
 const actorParts=new Map();let dependent=false;
 for(const part of PARTITIONS)for(const r of parts[part])for(const actor of[r.sellerId,r.requesterId]){if(actorParts.has(actor)&&actorParts.get(actor)!==part)dependent=true;actorParts.set(actor,part);}
 let code='READY',reason='受控账号组已分别准备训练、验证和测试记录';
 if(pack&&(parts.train.length<72||parts.validation.length<24||parts.test.length<24)){code='INSUFFICIENT_WORKFLOW_CASES';reason='需至少 72 件训练、24 件验证和 24 件测试商品';}
 else if(PARTITIONS.some(p=>parts[p].length<10)){code='INSUFFICIENT_CONTROLLED_CASES';reason='受控训练、验证和测试组各需10件不同商品的已结案场景';}
 else if(dependent){code='DEPENDENT_CONTROLLED_GROUPS';reason='训练、验证和测试不能共用交易账号';}
 else if(PARTITIONS.some(p=>new Set(parts[p].map(r=>r.label)).size<2)){code='MISSING_CLASSES';reason='每个受控账号组都需正常履约和责任成立场景';}
 const readiness={available:code==='READY',code,reason,samples:data.length,minimumTrainingSamples:pack?120:30,labelSources:sourceCounts,scope:'CONTROLLED_QA',validationScope:'DISJOINT_CONTROLLED_ACTORS',sampleFiltering:prepared.sampleFiltering};
 return{replay:outcomes.rows.filter(r=>!r.controlledPartition),prepared,readiness,split:{train:parts.train,valid:parts.validation,test:parts.test,metadata:{policy:'DISJOINT_CONTROLLED_ACTORS_V1',train:parts.train.length,validation:parts.validation.length,test:parts.test.length}},unassignedSamples:outcomes.rows.length-assigned.length,collection:outcomes.collection};
}
async function currentModel(ctx,data){
 const selected=await setting(ctx.db,'riskControlledActive');if(!selected?.modelId)return null;
 const record=await one(ctx.db,"SELECT * FROM records WHERE kind='controlled_risk_model' AND id=? AND state='VALIDATED' AND deleted_at IS NULL",[selected.modelId]);if(!record)return null;
 const b=parse(record.body),current=new Map(data.map(r=>[r.id,JSON.stringify(signature(r))]));
 if(b.scope!=='CONTROLLED_QA'||b.report?.deploymentGate?.passed!==true||!Array.isArray(b.sources)||!b.sources.length||!b.sources.every(s=>current.get(s[0])===JSON.stringify(s)))return null;
 if(!b.model?.forest?.trees?.length||JSON.stringify(b.model.featureSchema)!==JSON.stringify(FEATURES))return null;
 if(!deploymentGate(b.report).passed||['threshold','lambda','ruleProfile'].some(k=>b.model[k]!==b.report[k]))return null;
 if(b.report.servingGate&&!deploymentGate(b.report.servingGate).passed)return null;
 return record;
}
function frozenModel(active){
 const b=parse(active.body);
 return {id:active.id,trainedAt:b.trainedAt,threshold:b.model.threshold};
}
async function calibrate(ctx,active,prepared){
 const data=prepared??prepareDataset((await outcomeDataset(ctx)).rows);
 return liveCalibration(data.data,frozenModel(active));
}
export async function controlledStatus(ctx,prepared){
 const exposure=await setting(ctx.db,'riskControlledExposure');
 const d=await dataset(ctx,prepared),active=await currentModel(ctx,d.prepared.data),latest=await one(ctx.db,"SELECT * FROM records WHERE kind='controlled_risk_model' AND deleted_at IS NULL ORDER BY id DESC LIMIT 1");
 const calibration=active&&exposure?.enabled===true?await calibrate(ctx,active,prepared):null;
 const replay=active?controlledReplay(prepareDataset(d.replay,Date.now(),true).data,frozenModel(active)):null;
 return{calibration,replay,...d.readiness,siteWideEnabled:exposure?.enabled===true,siteWideServing:exposure?.enabled===true&&!!active,exposureRevision:exposure?.revision||0,servingScope:exposure?.enabled===true?'SITE_WIDE':'CONTROLLED_ACCOUNTS',trainingSource:'CONTROLLED_QA',mode:active?'CONTROLLED_FUSION':'RULE_ONLY',enabled:!!active,modelId:active?.id||null,trainedAt:active?parse(active.body).trainedAt:null,normalSamples:d.prepared.data.filter(r=>r.label===0).length,riskSamples:d.prepared.data.filter(r=>r.label===1).length,unassignedSamples:d.unassignedSamples,partitions:d.split.metadata,report:active?parse(active.body).report:latest?parse(latest.body).report:null,scopeNotice:exposure?.enabled===true?'受控样本训练，已接入全站辅助核验；真实交易效果继续校准，信誉按实际履约与裁决结算。':'受控样本训练，当前服务测试账号；可在验证通过后启用全站辅助核验。'};
}
// Evaluate the fixed decision users actually receive, including the limited-evidence fallback.
function limitedEvidence(decision,hits){return decision.insufficientEvidence&&!hits.length;}
function servedMetrics(rows,model){
 const flags=rows.map(({features})=>{
  const v=FEATURES.map(k=>Number.isFinite(features[k])?features[k]:NaN);
  const rule=ruleResult(v,model.ruleProfile);
  const value=model.lambda*rule.score+(1-model.lambda)*score(model.forest,v);
  const decision=riskDecision(features,value,model.threshold);
  return Number(!limitedEvidence(decision,rule.hits)&&decision.riskLevel==='HIGH');
 });
 return classification(rows.map(r=>r.label),flags,1);
}
export async function trainControlled(ctx){
 const d=await dataset(ctx),result=trainPartition(d.prepared,d.readiness,d.split);
 if(!result.available)return result;
 const report={...result.report,dataset:'本站履约与责任裁决（含受控样本）',validationScope:'DISJOINT_CONTROLLED_ACTORS',scope:'CONTROLLED_QA',labelSources:d.readiness.labelSources};
 const gate=deploymentGate(report);
 if(gate.passed){
  const actual={validation:servedMetrics(d.split.valid,result.model),testFusion:servedMetrics(d.split.test,result.model),testRuleOnly:report.testRuleOnly};
  report.servingGate={...actual,...deploymentGate(actual)};
  if(!report.servingGate.passed){
   gate.passed=false;
   gate.failures.push(...report.servingGate.failures.map(reason=>'实际核验结果：'+reason));
  }
 }
 report.deploymentGate=gate;
 const row=await create(ctx.db,'controlled_risk_model',{scope:'CONTROLLED_QA',trainedAt:now(),model:result.model,report,sources:d.prepared.data.map(signature)},{ownerId:ctx.user?.id??null,title:'受控履约场景模型',state:gate.passed?'VALIDATED':'REJECTED'});
 if(gate.passed)await saveSetting(ctx.db,'riskControlledActive',{modelId:row.id});
 const fingerprint=JSON.stringify(d.prepared.data.map(signature));await saveSetting(ctx.db,'riskControlledTraining',{fingerprint,modelId:row.id,checkedAt:now(),activated:gate.passed});
 return{available:true,activated:gate.passed,modelId:row.id,scope:'CONTROLLED_QA',mode:gate.passed?'CONTROLLED_FUSION':'RULE_ONLY',samples:d.prepared.data.length,report,deploymentGate:gate,reason:gate.passed?'受控验证通过，模型已启用；运行范围以全站核验开关为准':gate.failures.join('；')};
}
export async function maintainControlled(ctx){
 const d=await dataset(ctx);if(!d.readiness.available)return d.readiness;
 const last=await setting(ctx.db,'riskControlledTraining');if(last?.fingerprint===JSON.stringify(d.prepared.data.map(signature)))return{skipped:true,scope:'CONTROLLED_QA'};
 // Let the frozen version accumulate consecutive observations instead of resetting on every settlement.
 const prior=last?.fingerprint?JSON.parse(last.fingerprint):[];
 const current=new Set(d.prepared.data.map(r=>JSON.stringify(signature(r))));
 if(last?.activated&&prior.length&&prior.every(s=>current.has(JSON.stringify(s)))&&
    d.prepared.data.filter(r=>r.labelSource===CONTROLLED_OUTCOME_SOURCE).length===prior.filter(s=>s[4]!=null).length&&
    d.prepared.data.length-prior.length<2*CALIBRATION_STAGE_SIZE)return {skipped:true,scope:'CONTROLLED_QA'};
 return trainControlled(ctx);
}
export async function scoreControlled(ctx,features,ordinary=false){
 const d=await dataset(ctx),active=await currentModel(ctx,d.prepared.data);if(!active)return null;
 const b=parse(active.body),m=b.model,v=FEATURES.map(k=>typeof features[k]==='number'&&Number.isFinite(features[k])?features[k]:NaN),anomaly=score(m.forest,v),rule=ruleResult(v,m.ruleProfile),riskScore=m.lambda*rule.score+(1-m.lambda)*anomaly;
 // Only read a second dataset when there are enough non-QA snapshots for both stages.
 const calibration=ordinary&&d.collection.testExcluded>=2*CALIBRATION_STAGE_SIZE?await calibrate(ctx,active):null;
 const threshold=calibration?.applied?calibration.threshold:m.threshold;
 return{thresholdCalibrated:calibration?.applied===true,modelId:active.id,scope:'CONTROLLED_QA',mode:'CONTROLLED_FUSION',modelReady:true,riskScore,ruleScore:rule.score,anomalyScore:anomaly,isolationScore:anomaly,lambda:m.lambda,threshold,ruleHits:rule.hits,missingFeatures:rule.missing,...riskDecision(features,riskScore,threshold),calibration:'受控账号组验证，未作为真实用户独立效果；风险提示不直接改变信誉。'};
}

export async function setControlledExposure(ctx){
 const {enabled,expectedRevision}=ctx.body;
 if(typeof enabled!=='boolean'||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)fail(400,'请提供核验开关和当前配置版本');
 if(enabled){const d=await dataset(ctx);if(!await currentModel(ctx,d.prepared.data))fail(409,'模型尚不可用，请先完成训练验证');}
 await saveSetting(ctx.db,'riskControlledExposure',{enabled,changedBy:ctx.user.id,changedAt:now()},expectedRevision);
 return controlledStatus(ctx);
}
export async function scoreForAudience(ctx,features,controlledActor){
 const exposure=await setting(ctx.db,'riskControlledExposure');
 if(!controlledActor&&exposure?.enabled!==true)return null;
 const result=await scoreControlled(ctx,features,!controlledActor);if(!result)return null;
 if(limitedEvidence(result,result.ruleHits)){const baseline=ruleAssessment(features);Object.assign(result,{riskLevel:'INSUFFICIENT_DATA',assessmentStatus:'VERIFY_DETAILS',assessmentSummary:baseline.assessmentSummary,nextActions:baseline.nextActions,evidenceLimited:true});}
 return{...result,trainingSource:'CONTROLLED_QA',servingScope:exposure?.enabled===true?'SITE_WIDE':'CONTROLLED_ACCOUNTS',calibration:result.thresholdCalibrated?'受控模型已通过本站真实结果阈值验证，仅作辅助核验。':'受控样本训练的辅助预测，真实交易效果继续校准；信誉按实际履约与裁决结算。'};
}
