import test from 'node:test';
import assert from 'node:assert/strict';
import * as risk from '../src/risk-model.mjs';
const {prepareDataset,datasetReadiness,trainDataset,temporalSplit,deploymentGate}=risk;
const DAY=86400000;
const fixture=i=>({id:i+1,goodsId:i+1,sellerId:3,requesterId:2,reviewerId:1,observedAt:new Date(Date.UTC(2024,0,1)+i*DAY).toISOString(),reviewedAt:new Date(Date.UTC(2024,0,1)+(i+8)*DAY).toISOString(),label:i%2,featureSchemaVersion:'RISK_FEATURES_V1',reviewReason:'Isolated delayed-label fixture; not live evidence',features:{cancelRate30d:i%2?.75:.05,breachRate30d:i%2?.3:0,counterpartyConcentration30d:.5,orders24h:2,priceDeviation:i%2?.7:.1,creditProbability:.6,creditEvidence:4}});

test('continuous mature trade labels train after boundary purging without future truth',()=>{
 const rows=Array.from({length:240},(_,i)=>fixture(i)),prepared=prepareDataset(rows);
 assert.equal(datasetReadiness(prepared).available,true);
 const split=temporalSplit(prepared.data);
 assert.deepEqual([split.train.length,split.valid.length,split.test.length],[136,40,48]);
 assert.ok(split.train.every(r=>Date.parse(r.reviewedAt)<Date.parse(split.valid[0].observedAt)));
 assert.ok(split.valid.every(r=>Date.parse(r.reviewedAt)<Date.parse(split.test[0].observedAt)));
 const result=trainDataset(rows);assert.equal(result.available,true);
 assert.deepEqual([result.report.trainSize,result.report.validationSize,result.report.testSize],[136,40,48]);
 assert.equal(result.report.temporalSplit.purgedTraining,8);assert.equal(result.report.temporalSplit.purgedValidation,8);
 assert.equal(deploymentGate(result.report).passed,true);
 assert.equal(result.report.labelSources.manual,224);
});

test('purging never shrinks the minimum training and evaluation populations',()=>{
 const result=trainDataset(Array.from({length:120},(_,i)=>fixture(i)));
 assert.equal(result.available,false);assert.equal(result.code,'LATE_TRAINING_LABELS');
 assert.deepEqual(result.temporalSplit.minimumSizes,{train:72,validation:24,test:24});
 assert.equal(result.temporalSplit.retainedSamples,104);
});

test('partition boundaries and purged IDs never depend on outcome labels',()=>{
 const rows=Array.from({length:240},(_,i)=>fixture(i));
 const ids=s=>[s.train,s.valid,s.test].map(part=>part.map(r=>r.id));
 assert.deepEqual(ids(temporalSplit(rows)),ids(temporalSplit(rows.map(r=>({...r,label:1-r.label})))));
 const same=rows.map(r=>({...r,observedAt:rows[0].observedAt,reviewedAt:rows[0].reviewedAt}));
 assert.equal(datasetReadiness(prepareDataset(same)).available,false);
 assert.equal(datasetReadiness(prepareDataset(same)).code,'TEMPORAL_OVERLAP');
});
