import {classification,betterValidation,meetsReleaseMetrics,deploymentGate} from './risk-model.mjs';
import {OUTCOME_SOURCE,CONTROLLED_OUTCOME_SOURCE} from './risk-outcomes.mjs';

// The forest stays frozen. Keep the same validation and test sizes as a 120-item
// full training run. An observed score cannot make the deployed alert more sensitive.
export const CALIBRATION_STAGE_SIZE=24;
const SIZE=CALIBRATION_STAGE_SIZE;
const probability=n=>Number.isFinite(n)&&n>=0&&n<=1;
const bothClasses=rows=>new Set(rows.map(r=>r.label)).size===2;
const metrics=(rows,threshold)=>classification(rows.map(r=>r.label),rows.map(r=>r.snapshot.riskScore),threshold);

function predictions(data,model,controlled){
 const goods=new Set(),rows=[];
 for(const row of data){
  const b=row.snapshot;
  if(row.labelSource!==(controlled?CONTROLLED_OUTCOME_SOURCE:OUTCOME_SOURCE)||!row.outcomeVerified||
     (row.datasetOrigin==='CONTROLLED_QA')!==controlled||b?.mode!=='CONTROLLED_FUSION'||
     b.trainingSource!=='CONTROLLED_QA'||b.modelId!==model.id||
     (!controlled&&b.servingScope!=='SITE_WIDE')||!probability(b.ruleScore)||!probability(b.riskScore)||!probability(b.threshold)||
     !(Date.parse(row.observedAt)>Date.parse(model.trainedAt))||goods.has(row.goodsId))continue;
  goods.add(row.goodsId);rows.push(row);
 }
 return rows.sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt)||a.id-b.id);
}

// Use what was shown at decision time, including thresholds in force then.
// No denominator means "unmeasured", never a claimed 0% error rate.
function monitor(rows){
 if(!rows.length)return null;
 const m=classification(rows.map(r=>r.label),rows.map(r=>Number(r.snapshot.riskLevel==='HIGH')),1);
 return {tp:m.tp,fp:m.fp,tn:m.tn,fn:m.fn,falsePositiveRate:m.fp+m.tn?m.falsePositiveRate:null,recall:m.tp+m.fn?m.recall:null};
}
export function controlledReplay(data,model){
 const rows=predictions(data,model,true);
 return {samples:rows.length,monitor:monitor(rows)};
}
export function liveCalibration(data,model){
 const observed=predictions(data,model,false);
 const rows=observed.filter(r=>!r.snapshot.evidenceLimited);
 // An all-normal first batch must not permanently block a later evaluation.
 const batch=items=>{
  let end=SIZE;
  while(end<items.length&&!bothClasses(items.slice(0,end)))end+=SIZE;
  return items.slice(0,end);
 };
 const valid=batch(rows);
 const cutoff=Math.max(...valid.map(r=>Date.parse(r.reviewedAt)));
 const test=batch(rows.slice(valid.length).filter(r=>Date.parse(r.observedAt)>cutoff));
 const result={modelId:model.id,observations:observed.length,samples:rows.length,monitor:monitor(observed),minimumPerStage:SIZE,
  validationSize:valid.length,testSize:test.length,applied:false,threshold:model.threshold,test:null};
 if(valid.length<SIZE)return {...result,stage:'COLLECTING'};
 if(valid.length%SIZE||!bothClasses(valid))return {...result,stage:'ONE_CLASS'};
 const baseline=metrics(valid,model.threshold);
 let candidate=model.threshold,validation=baseline;
 for(const threshold of new Set(valid.map(r=>r.snapshot.riskScore))){
  if(threshold<=model.threshold)continue;
  const m=metrics(valid,threshold);
  if(betterValidation(m,validation)){candidate=threshold;validation=m;}
 }
 Object.assign(result,{candidate,validation});
 if(!meetsReleaseMetrics(validation))return {...result,stage:'VALIDATION_FAILED'};
 if(test.length<SIZE)return {...result,stage:'TESTING'};
 if(test.length%SIZE||!bothClasses(test))return {...result,stage:'ONE_CLASS'};
 const incumbent=metrics(test,model.threshold),fusion=metrics(test,candidate);
 const rule=classification(test.map(r=>r.label),test.map(r=>r.snapshot.ruleScore),.65);
 const gate=deploymentGate({validation,testFusion:fusion,testRuleOnly:rule});
 result.test=fusion;
 if(!gate.passed||fusion.f1<incumbent.f1||fusion.fp>incumbent.fp)return {...result,stage:'TEST_FAILED'};
 return {...result,stage:'VERIFIED',applied:candidate>model.threshold,threshold:candidate};
}
