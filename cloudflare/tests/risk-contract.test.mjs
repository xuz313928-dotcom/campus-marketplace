import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {SQLiteD1} from './sqlite-d1.mjs';
import {create,parse,saveSetting} from '../src/db.mjs';
import {FEATURES,ruleAssessment,ruleScore,prepareDataset,datasetReadiness,trainDataset,activeModel,scoreActive,trainRisk} from '../src/risk-model.mjs';
import {riskRoutes} from '../src/risk.mjs';
import {aiRoutes,modelStatus} from '../src/ai.mjs';
const features={cancelRate30d:.05,breachRate30d:0,counterpartyConcentration30d:.5,orders24h:2,priceDeviation:.1,creditProbability:.6,creditEvidence:1};
const fixture=(i=0)=>({id:i+1,goodsId:i+1,sellerId:3,requesterId:2,reviewerId:1,observedAt:new Date(Date.UTC(2024,0,1)+i*60000).toISOString(),reviewedAt:new Date(Date.UTC(2024,0,1)+i*60000+10000).toISOString(),label:i%2,featureSchemaVersion:'RISK_FEATURES_V1',reviewReason:'独立测试复核记录，依据完整且未修改交易',features:{...features,cancelRate30d:i%2?.75:.05,breachRate30d:i%2?.3:0,priceDeviation:i%2?.7:.1}});
async function context(t){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());
 for(let i=1;i<=3;i++)db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(i,'isolated'+i,'isolated'+i+'@example.edu','ISOLATED_TEST_ONLY','2024-01-01','2024-01-01');
 return{db,user:{id:1,roles:['ADMIN']},env:{SECRET_ENCRYPTION_KEY:Buffer.alloc(32,9).toString('base64')},params:new URLSearchParams(),request:new Request('https://test.invalid')};
}
const route=(ctx,path,method='GET',body={})=>riskRoutes({...ctx,path,method,body});
async function snapshot(ctx,goodsId,r=fixture()){
 const body={featureSchemaVersion:r.featureSchemaVersion,features:r.features,requesterId:r.requesterId,reviewedBy:r.reviewerId,asOf:r.observedAt,reviewedAt:r.reviewedAt,independentLabel:r.label,reviewNote:r.reviewReason,...ruleAssessment(r.features)};
 return create(ctx.db,'risk',body,{ownerId:r.sellerId,peerId:r.requesterId,goodsId,state:'REVIEWED'});
}

test('rule decisions expose the Java score contract and retain insufficient evidence',()=>{
 const result=ruleAssessment(features);
 assert.equal(result.riskScore,ruleScore(FEATURES.map(k=>features[k])));
 assert.equal(result.ruleScore,result.riskScore);assert.equal(result.anomalyScore,null);assert.equal(result.isolationScore,null);
 assert.equal(result.riskLevel,'INSUFFICIENT_DATA');assert.equal(result.insufficientEvidence,true);
 const high=ruleAssessment({cancelRate30d:.9,breachRate30d:.9,counterpartyConcentration30d:1,orders24h:25,priceDeviation:2,creditProbability:.1,creditEvidence:10});
 assert.equal(high.riskLevel,'HIGH');assert.ok(high.ruleHits.length>=5);assert.ok(high.riskScore>=high.threshold);
});

test('eligibility diagnostics and readiness use the exact same independent sample set as training',()=>{
 const good=fixture(),samples=[good,{...fixture(1),goodsId:good.goodsId},{...fixture(2),reviewerId:2},{...fixture(3),reviewerId:null},{...fixture(4),label:9},{...fixture(5),reviewedAt:'invalid'},{...fixture(6),features:{...features,orders24h:'2'}},{...fixture(7),reviewReason:'短'}];
 const prepared=prepareDataset(samples),readiness=datasetReadiness(prepared),training=trainDataset(samples);
 assert.equal(prepared.data.length,1);assert.equal(readiness.samples,training.samples);assert.equal(readiness.code,'INSUFFICIENT_LABELS');
 assert.deepEqual(prepared.sampleFiltering.excluded,{invalidIdentity:1,dependentReviewer:1,invalidLabel:1,invalidTime:1,incompatibleFeatures:1,invalidReviewReason:1,duplicateGoods:1});
 const enough=Array.from({length:120},(_,i)=>fixture(i));assert.equal(datasetReadiness(prepareDataset(enough)).available,true);
 enough[72].reviewedAt=enough[110].observedAt;
 assert.equal(datasetReadiness(prepareDataset(enough)).code,'LATE_VALIDATION_LABELS');assert.equal(trainDataset(enough).available,false);
});

test('GET previews, POST snapshots, independent reviews, status and Python export form one real contract',async t=>{
 const ctx=await context(t),goods=await create(ctx.db,'goods',{price:20,condition:'二手'},{ownerId:3,state:'APPROVED',title:'隔离测试商品'}),buyer={...ctx,user:{id:2,roles:['USER']}};
 const preview=await route(buyer,'/algorithms/risk/goods/'+goods.id);
 assert.equal(preview.assessmentId,undefined);assert.equal(ctx.db.db.prepare("SELECT count(*) n FROM records WHERE kind='risk'").get().n,0);
 const decision=await route(buyer,'/algorithms/risk/goods/'+goods.id,'POST');assert.ok(decision.assessmentId);assert.equal(typeof decision.riskScore,'number');
 await assert.rejects(()=>route(ctx,'/admin/algorithms/assessments/'+decision.assessmentId+'/review','POST',{label:0,reason:'短理由'}),e=>e.status===400);
 await assert.rejects(()=>route({...ctx,user:{id:2,roles:['ADMIN']}},'/admin/algorithms/assessments/'+decision.assessmentId+'/review','POST',{label:0,reason:'作为核验参与人不应该为自己提供独立标签'}),e=>e.status===403);
 await route(ctx,'/admin/algorithms/assessments/'+decision.assessmentId+'/review','POST',{label:0,reason:'独立复核交易时特征与可核验材料，依据已记录'});
 await assert.rejects(()=>route(ctx,'/admin/algorithms/assessments/'+decision.assessmentId+'/review','POST',{label:1,reason:'已有实验真值标签不能被覆盖'}),e=>e.status===409);
 // Earlier independent observations win; duplicates and dependent labels stay visible in diagnostics only.
 const earlier=await snapshot(ctx,goods.id,fixture());
 await snapshot(ctx,goods.id,{...fixture(1),reviewerId:2});
 const removedGoods=await create(ctx.db,'goods',{price:20},{ownerId:3,state:'APPROVED'});
 const removed=await snapshot(ctx,removedGoods.id,fixture(2));
 ctx.db.db.prepare('UPDATE records SET deleted_at=? WHERE id=?').run('2024-02-01',removed.id);
 const status=await route(ctx,'/admin/algorithms/status');
 assert.equal(status.labelledSnapshots,3);assert.equal(status.trainableSamples,1);assert.equal(status.trainingReadiness.samples,1);
 assert.equal(status.sampleFiltering.excluded.duplicateGoods,1);assert.equal(status.sampleFiltering.excluded.dependentReviewer,1);
 const exported=await route(ctx,'/admin/algorithms/export'),again=await route(ctx,'/admin/algorithms/export');
 assert.equal(exported.datasetType,'REAL_REVIEWED_SNAPSHOTS');assert.equal(exported.rows.length,1);assert.equal(exported.rows[0].groupId,again.rows[0].groupId);
 assert.equal(exported.rows[0].observedAt,fixture().observedAt);assert.equal(exported.rows[0].labelAvailableAt,fixture().reviewedAt);
 assert.equal(exported.rows[0].predictions.forest,null);assert.equal(exported.rows[0].predictions.fusion,null);assert.equal(typeof exported.rows[0].predictions.rule,'number');
 for(const key of ['id','goodsId','sellerId','requesterId','reviewerId','reviewReason','snapshot'])assert.equal(Object.hasOwn(exported.rows[0],key),false);
 assert.equal(exported.rows[0].groupId.length,64);assert.deepEqual(Object.keys(exported.rows[0].features),FEATURES);
 const evaluator=fileURLToPath(new URL('../../scripts/evaluate-algorithms.py',import.meta.url));
 const evaluated=spawnSync('python',['-c','import runpy,json,sys; m=runpy.run_path(sys.argv[1]); print(json.dumps(m["evaluate"](json.load(sys.stdin))))',evaluator],{input:JSON.stringify(exported),encoding:'utf8'});
 assert.equal(evaluated.status,0,evaluated.stderr);assert.equal(JSON.parse(evaluated.stdout).risk.reviewedRows,1);
 const trained=await route(ctx,'/admin/algorithms/train','POST');assert.equal(trained.samples,status.trainableSamples);assert.equal(trained.available,false);
 assert.ok(earlier.id);
});

test('status and scoring reject incomplete active forests and retain only actual recorded predictions',async t=>{
 const ctx=await context(t);
 for(let i=0;i<120;i++){
  const goods=await create(ctx.db,'goods',{price:20},{ownerId:3,state:'APPROVED'});
  await snapshot(ctx,goods.id,fixture(i));
 }
 const trained=await trainRisk(ctx);assert.equal(trained.available,true);
 const scored=await scoreActive(ctx,features);assert.equal(scored.riskScore,scored.fusedScore);assert.equal(scored.anomalyScore,scored.isolationScore);assert.equal(scored.ruleHits.length,0);
 assert.equal(scored.insufficientEvidence,true);assert.notEqual(scored.riskLevel,'LOW');
 const exported=await route(ctx,'/admin/algorithms/export');assert.equal(exported.rows[0].predictions.forest,null,'training must not backfill historical predictions');
 ctx.db.db.prepare("UPDATE records SET deleted_at='2024-01-02' WHERE id=(SELECT id FROM records WHERE kind='risk_tree' LIMIT 1)").run();
 assert.equal(await activeModel(ctx),null);assert.equal(await scoreActive(ctx,features),null);assert.equal((await route(ctx,'/admin/algorithms/status')).modelReady,false);
});

test('assistant probes require valid grounded JSON; readiness checks actual decryptable configuration and bound test revision',async t=>{
 const ctx=await context(t),path='/admin/algorithms/assistant/config';
 let content='ordinary provider text';
 t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content}}]}));
 const saved=await aiRoutes({...ctx,path,method:'PUT',body:{expectedRevision:0,providerName:'Isolated provider',endpoint:'https://api.example.com/chat/completions',model:'fixture',apiKey:'ISOLATED_TEST_KEY',jsonMode:true}});
 let revision=saved.revision;
 for(const malformed of ['ordinary provider text','{"answer":"OK","citationIds":[]}','{"answer":"OK","citationIds":["invented"]}','{"answer":"OK","citationIds":["CONNECTION-CHECK"],"extra":true}']){
  content=malformed;
  const tested=await aiRoutes({...ctx,path:path+'/test',method:'POST',body:{revision}});revision=tested.draft.revision;
  assert.equal(tested.success,false);assert.equal(tested.draft.canActivate,false);
  await assert.rejects(()=>aiRoutes({...ctx,path:path+'/activate',method:'POST',body:{revision}}),e=>e.status===409);
 }
 content='{"answer":"连接正常","citationIds":["CONNECTION-CHECK"]}';
 const tested=await aiRoutes({...ctx,path:path+'/test',method:'POST',body:{revision}});assert.equal(tested.success,true);
 await aiRoutes({...ctx,path:path+'/activate',method:'POST',body:{revision:tested.draft.revision}});
 const ready=await modelStatus(ctx);assert.equal(ready.configured,true);assert.equal(ready.connectionVerified,true);
 const active=JSON.parse(ctx.db.db.prepare("SELECT value FROM settings WHERE key='modelActive'").get().value);
 await saveSetting(ctx.db,'modelActive',{...active,testedRevision:0});assert.equal((await modelStatus(ctx)).connectionVerified,false);
 await saveSetting(ctx.db,'modelActive',{...active,encryptedKey:'corrupt'});const unavailable=await modelStatus(ctx);assert.equal(unavailable.configured,false);assert.equal(unavailable.connectionVerified,false);assert.equal(unavailable.mode,'FIXED_GUIDANCE');
 assert.equal(JSON.stringify(unavailable).includes('ISOLATED_TEST_KEY'),false);
});

test('snapshot counts use actual null labels and enriched list keeps evidence and review permissions truthful',async t=>{
 const ctx=await context(t);
 ctx.db.db.prepare('UPDATE users SET profile=? WHERE id=3').run(JSON.stringify({nickname:'卖家昵称',phone:'PRIVATE_PHONE_DO_NOT_EXPOSE'}));
 const sold=await create(ctx.db,'goods',{price:20},{ownerId:3,state:'SOLD',title:'当前已售商品'});
 const offline=await create(ctx.db,'goods',{price:20},{ownerId:3,state:'OFFLINE',title:'下架商品'});
 const deleted=await create(ctx.db,'goods',{price:20},{ownerId:3,state:'SOLD',title:'已删除商品'});
 ctx.db.db.prepare('UPDATE records SET deleted_at=? WHERE id=?').run('2024-02-01',deleted.id);
 const base={featureSchemaVersion:'RISK_FEATURES_V1',asOf:fixture().observedAt,requesterId:2,features:{...features,priceDeviation:null},...ruleAssessment({...features,priceDeviation:null})};
 const pending=await create(ctx.db,'risk',base,{ownerId:3,peerId:2,goodsId:sold.id,state:'UNREVIEWED',title:'保留的历史标题'});
 const legacyBody={...base};delete legacyBody.featureSchemaVersion;delete legacyBody.requesterId;
 const legacy=await create(ctx.db,'risk',legacyBody,{ownerId:3,goodsId:offline.id,state:'UNREVIEWED'});
 const absentBody={...base};delete absentBody.features;delete absentBody.riskLevel;
 const absent=await create(ctx.db,'risk',absentBody,{ownerId:3,peerId:2,goodsId:sold.id,state:'UNREVIEWED'});
 const reviewed=await snapshot(ctx,deleted.id,fixture(1));
 const invalid=await create(ctx.db,'risk',{...base,independentLabel:'UNKNOWN'},{ownerId:3,peerId:2,state:'REVIEWED'});
 const removed=await create(ctx.db,'risk',base,{ownerId:3,peerId:2,goodsId:sold.id,state:'UNREVIEWED'});
 ctx.db.db.prepare('UPDATE records SET deleted_at=? WHERE id=?').run('2024-02-01',removed.id);
 const stats=await route(ctx,'/admin/algorithms/status');assert.equal(stats.assessmentCount,5);assert.equal(stats.pendingSnapshots,3);assert.equal(stats.reviewedSnapshots,2);assert.equal(stats.labelledSnapshots,2);
 const before=ctx.db.queryCount;const page=await route(ctx,'/admin/algorithms/assessments');assert.equal(ctx.db.queryCount-before,4,'one page query/count and two batch metadata reads, never N+1');
 const rows=new Map(page.content.map(r=>[r.id,r]));assert.equal(rows.size,5);assert.equal(rows.has(removed.id),false);
 const p=rows.get(pending.id);assert.equal(p.goodsTitle,'当前已售商品');assert.equal(p.goodsStatus,'SOLD');assert.equal(p.goodsAvailability,'AVAILABLE');assert.equal(p.sellerDisplayName,'卖家昵称');assert.equal(p.requesterDisplayName,'isolated2');assert.equal(p.canReview,true);assert.equal(p.reviewState,'PENDING');assert.equal(p.reviewLabel,null);assert.equal(p.evidenceStatus,'PARTIAL');assert.deepEqual(p.missingFeatures,['priceDeviation']);
 assert.equal(rows.get(legacy.id).canReview,false);assert.match(rows.get(legacy.id).reviewBlockReason,/发起人/);assert.equal(rows.get(legacy.id).goodsAvailability,'OFFLINE');assert.equal(rows.get(legacy.id).requesterDisplayName,null);
 assert.equal(rows.get(absent.id).evidenceStatus,'MISSING');assert.equal(rows.get(absent.id).resultAvailable,false);assert.equal(rows.get(absent.id).reviewLabel,null);
 assert.equal(rows.get(reviewed.id).goodsAvailability,'DELETED');assert.equal(rows.get(reviewed.id).reviewState,'REVIEWED');assert.equal(rows.get(reviewed.id).canReview,false);
 assert.equal(rows.get(invalid.id).reviewState,'INVALID');assert.equal(rows.get(invalid.id).reviewLabel,null);assert.equal(rows.get(invalid.id).goodsAvailability,'NOT_FOUND');
 assert.equal(JSON.stringify(page).includes('PRIVATE_PHONE_DO_NOT_EXPOSE'),false);assert.equal(JSON.stringify(page).includes('@example.edu'),false);
 const originalLegacy=ctx.db.db.prepare('SELECT body FROM records WHERE id=?').get(legacy.id).body;
 for(const r of [legacy,absent])await assert.rejects(()=>route(ctx,'/admin/algorithms/assessments/'+r.id+'/review','POST',{label:0,reason:'明确尝试复核缺失证据的隔离快照，应当拒绝'}),e=>e.status===400);
 await assert.rejects(()=>route(ctx,'/admin/algorithms/assessments/'+invalid.id+'/review','POST',{label:0,reason:'异常历史标签不能被新标签静默覆盖'}),e=>e.status===409);
 assert.equal(ctx.db.db.prepare('SELECT body FROM records WHERE id=?').get(legacy.id).body,originalLegacy);
 const own=await route({...ctx,user:{id:2,roles:['ADMIN']}},'/admin/algorithms/assessments');assert.equal(own.content.find(r=>r.id===pending.id).canReview,false);
 await route(ctx,'/admin/algorithms/assessments/'+pending.id+'/review','POST',{label:0,reason:'独立核对历史快照的真实字段与当前可用资料'});
 const updated=await route(ctx,'/admin/algorithms/status');assert.equal(updated.pendingSnapshots,2);assert.equal(updated.reviewedSnapshots,3);
});

test('missing schema, all-null features and observedAt-only legacy snapshots cannot collect training truth',async t=>{
 const ctx=await context(t),goods=await create(ctx.db,'goods',{price:20},{ownerId:3,state:'APPROVED'});
 const body={featureSchemaVersion:'RISK_FEATURES_V1',asOf:fixture().observedAt,requesterId:2,features,...ruleAssessment(features)};
 const cases=[{...body,featureSchemaVersion:null},{...body,features:Object.fromEntries(FEATURES.map(name=>[name,null]))},{...body,asOf:null,observedAt:fixture().observedAt}];
 const ids=[];for(const item of cases)ids.push((await create(ctx.db,'risk',item,{ownerId:3,peerId:2,goodsId:goods.id,state:'UNREVIEWED'})).id);
 const page=await route(ctx,'/admin/algorithms/assessments');assert.equal(page.content.every(r=>r.canReview===false&&r.reviewLabel===null),true);
 for(const id of ids)await assert.rejects(()=>route(ctx,'/admin/algorithms/assessments/'+id+'/review','POST',{label:0,reason:'历史字段不完整时不能登记独立实验真值'}),e=>e.status===400);
 const stats=await route(ctx,'/admin/algorithms/status');assert.equal(stats.pendingSnapshots,3);assert.equal(stats.reviewedSnapshots,0);assert.equal(stats.trainableSamples,0);
});