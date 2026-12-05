import test from 'node:test';
import assert from 'node:assert/strict';
import {classification,meetsReleaseMetrics,betterValidation,selectValidationCandidate,trainDataset,FEATURES,deploymentGate} from '../src/risk-model.mjs';
test('a deployable validation threshold beats a higher-F1 point with excessive false alarms',()=>{
 const labels=[...Array(100).fill(1),...Array(100).fill(0)];
 const scores=[...Array(65).fill(.9),...Array(25).fill(.4),...Array(10).fill(.1),...Array(10).fill(.9),...Array(20).fill(.4),...Array(70).fill(.1)];
 const old=classification(labels,scores,.4),good=classification(labels,scores,.9);
 assert.ok(old.f1>good.f1);assert.equal(old.falsePositiveRate,.3);assert.equal(good.falsePositiveRate,.1);
 const selected=selectValidationCandidate(labels,[scores],scores);
 assert.equal(selected.best.threshold,.9);assert.equal(selected.selection.feasible,true);assert.deepEqual(selected.bestMetrics,good);
 assert.equal(betterValidation(old,good),false);assert.equal(betterValidation(good,old),true);
});
test('zero alerts and non-finite metrics cannot count as a successful model',()=>{
 assert.equal(meetsReleaseMetrics(classification([0,1],[.1,.2],1)),false);
 for(const value of [NaN,Infinity,-Infinity])assert.equal(meetsReleaseMetrics({precision:value,recall:1,f1:1,falsePositiveRate:0}),false);
 assert.equal(deploymentGate({validation:{precision:NaN,recall:1,f1:1,falsePositiveRate:0},testFusion:null,testRuleOnly:null,testEvaluated:false}).passed,false);
});
test('unusable validation preserves the held-out evaluation instead of exposing it for tuning',()=>{
 const rows=Array.from({length:120},(_,i)=>({id:i+1,goodsId:i+1,sellerId:3,requesterId:2,reviewerId:1,observedAt:new Date(Date.UTC(2024,0,1)+i*60000).toISOString(),reviewedAt:new Date(Date.UTC(2024,0,1)+i*60000+10000).toISOString(),label:i%2,featureSchemaVersion:'RISK_FEATURES_V1',reviewReason:'Isolated fixture, not a real transaction label',features:Object.fromEntries(FEATURES.map(k=>[k,k==='creditEvidence'?4:.5]))}));
 const result=trainDataset(rows);assert.equal(result.available,true);assert.equal(result.report.selection.feasible,false);
 assert.equal(result.report.testEvaluated,false);assert.equal(result.report.testFusion,null);assert.equal(result.report.testRuleOnly,null);
 assert.equal(deploymentGate(result.report).passed,false);
});
