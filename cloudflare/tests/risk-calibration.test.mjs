import test from 'node:test';
import assert from 'node:assert/strict';
import {liveCalibration} from '../src/risk-calibration.mjs';
import {OUTCOME_SOURCE} from '../src/risk-outcomes.mjs';

const model={id:7,trainedAt:'2024-01-01T00:00:00Z',threshold:.4};
function fixture(i){
 const observed=Date.UTC(2024,1,1+i*10),label=i%2;
 return {id:i+1,goodsId:i+1,label,observedAt:new Date(observed).toISOString(),reviewedAt:new Date(observed+7*86400000).toISOString(),
  labelSource:OUTCOME_SOURCE,outcomeVerified:true,datasetOrigin:'CAMPUS_REVIEW',snapshot:{
   mode:'CONTROLLED_FUSION',trainingSource:'CONTROLLED_QA',servingScope:'SITE_WIDE',modelId:7,
   riskScore:label?.8:i%4===0?.5:.1,ruleScore:.1,threshold:.4,riskLevel:label||i%4===0?'HIGH':'LOW'}};
}
const make=n=>Array.from({length:n},(_,i)=>fixture(i));
test('first settled trade contributes a prospective observation, not an activated threshold',()=>{
 const one=liveCalibration(make(1),model);
 assert.equal(one.monitor.fp,1);assert.equal(one.samples,1);assert.equal(one.applied,false);
 assert.equal(liveCalibration([fixture(1)],model).monitor.falsePositiveRate,null);
 assert.equal(liveCalibration([],model).monitor,null);
});
test('only actual decisions by this version count; exclude QA, duplicates, limited evidence and manual labels',()=>{
 const rows=make(8);
 rows[1].datasetOrigin='CONTROLLED_QA';rows[2].snapshot.modelId=8;rows[3].snapshot.evidenceLimited=true;
 rows[4].labelSource='manual';rows[5].observedAt=model.trainedAt;rows[6].snapshot.servingScope='CONTROLLED_ACCOUNTS';rows[7].goodsId=1;
 assert.equal(liveCalibration(rows,model).samples,1);
});
test('independent later results gate a stricter threshold, never choose it',()=>{
 const data=make(48),pass=liveCalibration(data,model);
 assert.equal(pass.applied,true);assert.equal(pass.threshold,.8);assert.equal(pass.test.fp,0);
 assert.equal(pass.validationSize,24);assert.equal(pass.testSize,24);
 const bad=data.map((r,i)=>i<24?r:{...r,label:1-r.label});
 const reject=liveCalibration(bad,model);
 assert.equal(reject.candidate,pass.candidate);assert.equal(reject.applied,false);assert.equal(reject.threshold,model.threshold);
 assert.equal(liveCalibration(data.slice(1),model).applied,false);
 data[23].reviewedAt=data[24].observedAt;
 assert.equal(liveCalibration(data,model).testSize,23);
});
test('no promotion from a single class or failed validation, no test tuning',()=>{
 const data=make(48);for(const row of data.slice(0,24))row.label=0;
 const r=liveCalibration(data,model);assert.equal(r.applied,false);assert.equal(r.test,null);
});
test('a later complete validation batch recovers from an initially all-normal cohort',()=>{
 const data=make(72);
 for(const r of data.slice(0,24)){r.label=0;r.snapshot.riskScore=.1;}
 const result=liveCalibration(data,model);
 assert.equal(result.validationSize,48);assert.equal(result.testSize,24);assert.equal(result.applied,true);
});
