import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { SQLiteD1 } from './sqlite-d1.mjs';
import { create, saveSetting } from '../src/db.mjs';
import { validateExternalBundle, externalResearchRoutes, predictExternalStudent } from '../src/external-research.mjs';
import { DELIVERY_FEATURES, PHYSICAL_DELIVERY_FEATURES, validateDeliveryStudent } from '../src/delivery-model.mjs';
import { deliveryPredictionRoutes, deliveryEligibility } from '../src/delivery-prediction.mjs';
const BASE='/admin/algorithms/external-research';
const clone=v=>structuredClone(v);
const features={itemCount:1,estimatedDays:10,purchaseHour:12,purchaseWeekday:2,sellerCompletedCount:10,sellerLateRate:.1,sellerMeanDeliveryDays:8,sellerMeanDelayDays:-2,sellerCompleted30d:5,sellerLateRate30d:.1};
// Isolated contract observations, not production training data.
function fixture(){
 const source=(name,rows)=>({name,url:'https://www.kaggle.com/api/v1/datasets/download/olistbr/brazilian-ecommerce/'+name+'?raw=true',landingUrl:'https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce',license:'CC BY-NC-SA 4.0',sha256:'a'.repeat(64),bytes:100000,rows,fetchedAt:'2026-12-04T00:00:00Z'});
 const score=(brier,rocAuc,prAuc)=>({precision:.5,recall:.5,f1:.5,falsePositiveRate:.1,rocAuc,prAuc,brier,logLoss:.3,threshold:.15});
 const student={type:'additive_regression_trees',inputPrecision:'float32',featureNames:[...DELIVERY_FEATURES],baseValue:.2,learningRate:.1,clip:[0,1],threshold:.15,trees:[{root:0,nodes:[{featureIndex:1,threshold:10,left:1,right:2},{value:-.5},{value:.5}]},{root:0,nodes:[{value:.1}]}]};
 const split=(samples,start,end,labelCutoff)=>({samples,positives:samples/5,negatives:samples*4/5,start,end,labelCutoff});
 const scores={baseline:score(.2,.5,.2),teacher:score(.14,.8,.5),student:score(.15,.7,.4)};
 return {schemaVersion:2,sourceType:'EXTERNAL_OLIST_DELIVERY_V1',labelSource:'source_observed_delivery',distillationTargets:'teacher_probability_and_observed_train_label',usage:'RESEARCH_ONLY',
 provenance:{sources:[source('olist_orders_dataset.csv',12000),source('olist_order_items_dataset.csv',14000)]},
 dataset:{rawOrders:12000,rawItems:14000,eligibleOrders:11000,usableSamples:10000,positiveLabels:2000,negativeLabels:8000},
 splits:{train:split(6000,'2020-01-01','2020-02-28','2020-03-01'),validation:split(2000,'2020-03-01','2020-03-31','2020-04-01'),test:split(2000,'2020-04-01','2020-04-30',null)},
 models:{student},report:{metrics:clone(scores),validationMetrics:clone(scores),previousStudent:{artifactSha256:'b'.repeat(64),metrics:score(.18,.6,.3),validationMetrics:score(.18,.6,.3)}},
 serving:{domain:'OLIST_DELIVERY',features:DELIVERY_FEATURES.map(name=>({name,min:name==='sellerMeanDelayDays'?-100:0,max:100,unit:'test-unit'})),cases:[{id:'ISOLATED-CASE',observedAt:'2020-04-10',features:{...features},observedLabel:1}]},
 verification:{examples:[{features:{...features},observedLabel:1,studentProbability:.16,teacherProbability:.17}]}};
}
async function context(t){const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(1,'isolated','isolated@example.invalid','ISOLATED_ONLY','2020-01-01','2020-01-01');return{db,user:{id:1,username:'isolated',roles:['ADMIN']},params:new URLSearchParams(),request:new Request('https://test.invalid')};}
async function route(ctx,suffix,method='GET',body={}){return (await deliveryPredictionRoutes({...ctx,path:BASE+suffix,method,body})).json().then(r=>r.data);}
async function imported(ctx,bundle=fixture()){return(await(await externalResearchRoutes({...ctx,path:BASE+'/import',method:'POST',body:{bundle}})).json()).data;}
const rejects400=fn=>assert.rejects(fn,e=>e.status===400);

test('additive residual trees preserve negative leaves, float32 routing and clipping',()=>{
 const b=fixture();validateExternalBundle(b);assert.ok(deliveryEligibility(b).eligible);
 assert.ok(Math.abs(predictExternalStudent(b.models.student,features)-.16)<1e-12);
 assert.ok(Math.abs(predictExternalStudent(b.models.student,{...features,estimatedDays:20})-.26)<1e-12);
 b.models.student.trees[0].nodes[0].threshold=1.00000003;
 assert.ok(Math.abs(predictExternalStudent(b.models.student,{...features,estimatedDays:1.00000004})-.16)<1e-12);
 b.models.student.baseValue=2;assert.equal(predictExternalStudent(b.models.student,features),1);
 b.models.student.baseValue=-2;assert.equal(predictExternalStudent(b.models.student,features),0);
});

test('invalid ensembles, future-labelled cases and target fields cannot be imported',()=>{
 const changes=[b=>b.models.student.trees[0].nodes[0].left=0,b=>b.models.student.trees[0].nodes.push({value:1}),b=>b.models.student.learningRate=0,b=>b.models.student.clip=[-1,1],b=>b.models.student.featureNames[0]='orderValue',b=>b.models.student.trees=Array(129).fill(b.models.student.trees[0]),b=>b.serving.cases[0].observedAt='2020-03-01',b=>b.serving.cases[0].features.observedLabel=1,b=>b.serving.features[0].max=-1];
 for(const change of changes){const b=fixture();change(b);assert.throws(()=>validateExternalBundle(b),e=>e.status===400);}
});

test('activation, real-case selection, arbitrary valid features, switching and disabling form a persisted service',async t=>{
 const ctx=await context(t);await saveSetting(ctx.db,'riskActive',{modelId:'KEEP_CAMPUS_RULE_MODEL'});
 assert.equal((await route(ctx,'/models')).active.revision,0);assert.equal((await route(ctx,'/predict','POST',{caseId:'ISOLATED-CASE'})).code,'NOT_ACTIVATED');
 const first=await imported(ctx);const before=await route(ctx,'/models');assert.ok(before.items[0].eligibility.eligible);
 const active=await route(ctx,'/activate','POST',{recordId:first.recordId,expectedRevision:0});assert.equal(active.revision,1);assert.equal(active.recordId,first.recordId);assert.equal(active.activeForCampusRisk,false);
 const cases=await route(ctx,'/cases');assert.equal(cases.items.length,1);assert.equal(Object.hasOwn(cases.items[0],'observedLabel'),false);
 const predicted=await route(ctx,'/predict','POST',{caseId:cases.items[0].id,expectedRevision:1});assert.equal(predicted.available,true);assert.equal(predicted.case.observedLabel,1);assert.equal(predicted.model.recordId,first.recordId);assert.ok(Math.abs(predicted.probability-.16)<1e-12);assert.equal(predicted.alert,true);
 const manual=await route(ctx,'/predict','POST',{features:{...features,estimatedDays:20},domain:'OLIST_DELIVERY'});assert.ok(Math.abs(manual.probability-.26)<1e-12);assert.equal(manual.case,null);
 const secondBundle=fixture();secondBundle.createdAt='2026-12-04T00:00:01Z';const second=await imported(ctx,secondBundle);
 const switched=await route(ctx,'/activate','POST',{recordId:second.recordId,expectedRevision:1});assert.equal(switched.revision,2);assert.equal(switched.recordId,second.recordId);
 await assert.rejects(()=>route(ctx,'/activate','POST',{recordId:first.recordId,expectedRevision:1}),e=>e.status===409);
 const reverted=await route(ctx,'/activate','POST',{recordId:first.recordId,expectedRevision:2});assert.equal(reverted.recordId,first.recordId);assert.equal(reverted.revision,3);
 const disabled=await route(ctx,'/disable','POST',{expectedRevision:3});assert.equal(disabled.enabled,false);assert.equal(disabled.recordId,null);assert.equal(disabled.revision,4);
 assert.equal((await route(ctx,'/cases')).available,false);
 assert.equal(JSON.parse(ctx.db.db.prepare("SELECT value FROM settings WHERE key='riskActive'").get().value).modelId,'KEEP_CAMPUS_RULE_MODEL');
 assert.equal(ctx.db.db.prepare("SELECT count(*) n FROM records WHERE kind IN ('order','review','risk','risk_model')").get().n,0);
});

test('unproven candidates stay visible but cannot be activated',async t=>{
 const ctx=await context(t);for(const change of [b=>b.report.metrics.student.brier=.3,b=>b.report.validationMetrics.student.prAuc=.1,b=>b.report.previousStudent=null]){
  const b=fixture();change(b);assert.equal(deliveryEligibility(b).eligible,false);const saved=await imported(ctx,b);await assert.rejects(()=>route(ctx,'/activate','POST',{recordId:saved.recordId,expectedRevision:0}),e=>e.status===409);
 }
 assert.equal((await route(ctx,'/models')).active.revision,0);
});

test('missing, unknown, target-bearing and out-of-training-range prediction inputs do not produce a score',async t=>{
 const ctx=await context(t),saved=await imported(ctx);await route(ctx,'/activate','POST',{recordId:saved.recordId,expectedRevision:0});
 const absent={...features};delete absent.estimatedDays;const missing=await route(ctx,'/predict','POST',{features:absent,domain:'OLIST_DELIVERY'});assert.equal(missing.code,'MISSING_FEATURES');assert.deepEqual(missing.missingFeatures,['estimatedDays']);assert.equal(Object.hasOwn(missing,'probability'),false);
 const outside=await route(ctx,'/predict','POST',{features:{...features,estimatedDays:101},domain:'OLIST_DELIVERY'});assert.equal(outside.code,'OUT_OF_RANGE');assert.equal(Object.hasOwn(outside,'probability'),false);
 for(const body of [{features,domain:'CAMPUS_RISK'},{features:{...features,observedLabel:1},domain:'OLIST_DELIVERY'},{features:{...features,itemCount:1.5},domain:'OLIST_DELIVERY'},{caseId:'ISOLATED-CASE',features}])await rejects400(()=>route(ctx,'/predict','POST',body));
 await assert.rejects(()=>route(ctx,'/predict','POST',{caseId:'other'}),e=>e.status===404);
 await assert.rejects(()=>route(ctx,'/predict','POST',{caseId:'ISOLATED-CASE',expectedRevision:0}),e=>e.status===409);
});

test('ordinary users cannot read or mutate delivery service state',async t=>{
 const ctx=await context(t),user={...ctx,user:{id:2,roles:['USER']}};
 for(const [path,method,body] of [['/models','GET',{}],['/cases','GET',{}],['/activate','POST',{recordId:1,expectedRevision:0}],['/disable','POST',{expectedRevision:0}],['/predict','POST',{features,domain:'OLIST_DELIVERY'}],['/rank','POST',{}]])await assert.rejects(()=>route(user,path,method,body),e=>e.status===403);
 assert.equal(ctx.db.db.prepare("SELECT count(*) n FROM settings WHERE key='externalDeliveryActive'").get().n,0);
});

test('a threshold of one disables alerts even if a clipped prediction reaches one',async t=>{
 const ctx=await context(t),bundle=fixture();bundle.models.student.baseValue=2;bundle.models.student.threshold=1;bundle.verification.examples[0].studentProbability=1;
 const saved=await imported(ctx,bundle);await route(ctx,'/activate','POST',{recordId:saved.recordId,expectedRevision:0});
 const result=await route(ctx,'/predict','POST',{caseId:'ISOLATED-CASE'});assert.equal(result.probability,1);assert.equal(result.alert,false);
});

function physicalFixture(){
 const b=fixture(),extra={totalWeightKg:2,totalVolumeLiters:3,maxDimensionCm:30,sameState:1,distanceKm:250};
 b.models.student.featureNames=[...PHYSICAL_DELIVERY_FEATURES];
 b.report.servingCoverage={inRange:1800,total:2000,rate:.9};b.report.inRangeMetrics={student:clone(b.report.metrics.student),baseline:clone(b.report.metrics.baseline),previousStudent:clone(b.report.previousStudent.metrics)};
 for(const example of b.verification.examples)Object.assign(example.features,extra);
 for(const row of b.serving.cases)Object.assign(row.features,extra);
 b.serving.features.push(...Object.keys(extra).map(name=>({name,min:0,max:name==='sameState'?1:1000,unit:name==='distanceKm'?'km':'test-unit'})));
 for(const name of ['olist_products_dataset.csv','olist_customers_dataset.csv','olist_sellers_dataset.csv','olist_geolocation_dataset.csv'])b.provenance.sources.push({...b.provenance.sources[0],name,url:'https://www.kaggle.com/api/v1/datasets/download/olistbr/brazilian-ecommerce/'+name+'?raw=true'});
 return b;
}

test('physical models require all six real source declarations and serve their full fifteen-feature contract',async t=>{
 const b=physicalFixture();validateExternalBundle(b);assert.ok(deliveryEligibility(b).eligible);
 const wrong=clone(b);wrong.provenance.sources.pop();assert.throws(()=>validateExternalBundle(wrong),e=>e.status===400);
 const ctx=await context(t),saved=await imported(ctx,b);await route(ctx,'/activate','POST',{recordId:saved.recordId,expectedRevision:0});
 const cases=await route(ctx,'/cases');assert.equal(cases.featureDefinitions.length,15);assert.equal(Object.keys(cases.items[0].features).length,15);
 const predicted=await route(ctx,'/predict','POST',{caseId:cases.items[0].id});assert.ok(Math.abs(predicted.probability-.16)<1e-12);
 const incomplete={...b.serving.cases[0].features};delete incomplete.distanceKm;const missing=await route(ctx,'/predict','POST',{features:incomplete,domain:'OLIST_DELIVERY'});assert.deepEqual(missing.missingFeatures,['distanceKm']);assert.equal(Object.hasOwn(missing,'probability'),false);
 await rejects400(()=>route(ctx,'/predict','POST',{features:{...b.serving.cases[0].features,sameState:.5},domain:'OLIST_DELIVERY'}));
 const manual=await route(ctx,'/predict','POST',{features:b.serving.cases[0].features,domain:'OLIST_DELIVERY'});assert.equal(manual.available,true);
});

test('priority ranking uses only supported real-case features, is deterministic, and never exposes outcome labels',async t=>{
 const ctx=await context(t),bundle=fixture();
 bundle.serving.cases=[{id:'CASE-B',observedAt:'2020-04-10',features:{...features},observedLabel:1},{id:'CASE-Z',observedAt:'2020-04-11',features:{...features,estimatedDays:20},observedLabel:0},{id:'CASE-A',observedAt:'2020-04-12',features:{...features},observedLabel:0},{id:'CASE-OUT',observedAt:'2020-04-13',features:{...features,estimatedDays:101},observedLabel:1}];
 const saved=await imported(ctx,bundle);await route(ctx,'/activate','POST',{recordId:saved.recordId,expectedRevision:0});
 const ranked=await route(ctx,'/rank','POST',{expectedRevision:1});assert.equal(ranked.usage,'PRIORITIZATION_ONLY');assert.equal(ranked.scoreKind,'UNCALIBRATED_MODEL_SCORE');assert.deepEqual(ranked.items.map(row=>row.caseId),['CASE-Z','CASE-A','CASE-B']);assert.deepEqual(ranked.items.map(row=>row.rank),[1,2,3]);assert.ok(ranked.items[0].score>ranked.items[1].score);assert.equal(ranked.items.some(row=>Object.hasOwn(row,'observedLabel')),false);assert.deepEqual(ranked.excluded,[{caseId:'CASE-OUT',code:'OUT_OF_RANGE'}]);
 const prediction=await route(ctx,'/predict','POST',{caseId:'CASE-Z'});assert.equal(prediction.score,prediction.probability);assert.equal(prediction.usage,'PRIORITIZATION_ONLY');assert.equal(prediction.calibrationStatus,'NO_IN_RANGE_PROBABILITY_GAIN');
 await assert.rejects(()=>route(ctx,'/rank','POST',{expectedRevision:0}),e=>e.status===409);
 await route(ctx,'/disable','POST',{expectedRevision:1});assert.equal((await route(ctx,'/rank','POST',{})).code,'NOT_ACTIVATED');
});

test('physical ranking activation also checks the actually served cohort rather than whole-test metrics alone',()=>{
 const b=physicalFixture();assert.ok(deliveryEligibility(b).eligible);b.report.inRangeMetrics.student.rocAuc=.55;assert.equal(deliveryEligibility(b).eligible,false);b.report.inRangeMetrics.student.rocAuc=.7;b.report.servingCoverage.rate=.8;assert.equal(deliveryEligibility(b).eligible,false);
});
