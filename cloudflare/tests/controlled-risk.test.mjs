import {settle} from '../src/credit.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {create,parse} from '../src/db.mjs';
import {commerceRoutes} from '../src/commerce.mjs';
import {adminRoutes} from '../src/admin.mjs';
import {assess,riskRoutes} from '../src/risk.mjs';
import {outcomeDataset} from '../src/risk-outcomes.mjs';
import {loadRiskDataset} from '../src/risk-model.mjs';
import {controlledStatus,trainControlled,scoreControlled} from '../src/controlled-risk.mjs';

async function setup(t){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());
 for(let id=1;id<=12;id++)db.db.prepare('INSERT INTO users(id,username,email,password_hash,profile,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(id,'controlled'+id,id+'@isolated.invalid','ISOLATED',JSON.stringify(id>=2&&id<=10?{qaCohort:'isolated_'+['train','validation','test'][Math.floor((id-2)/3)]}:{}),new Date().toISOString(),new Date().toISOString());
 const ctx={db,env:{},params:new URLSearchParams(),request:new Request('https://isolated.invalid'),user:{id:1,roles:['ADMIN']}};
 const call=(id,path,body={},route=commerceRoutes)=>route({...ctx,user:{id,roles:id===1?['ADMIN']:['USER']},path,method:'POST',body});
 const trade=async(seller,buyer)=>{const goods=await create(db,'goods',{price:2,condition:'LIGHTLY_USED'},{ownerId:seller,state:'APPROVED',title:'Controlled isolated fixture'});const m=await call(buyer,'/meetups',{goodsId:goods.id,meetupPlace:'isolated',meetupTime:new Date(Date.now()+3600000).toISOString()});return{...m,goodsId:goods.id};};
 return{ctx,db,call,trade};
}

test('controlled outcomes train across disjoint actors and serve global advisory only when enabled',async t=>{
 const s=await setup(t);let source;
 for(let group=0;group<3;group++){
  const good=2+group*3,buyer=good+1,bad=good+2;
  for(let i=0;i<5;i++){const m=await s.trade(bad,buyer);await s.call(buyer,'/meetups/'+m.id+'/cancel');}
  for(const seller of[good,bad])for(let i=0;i<5;i++){
   const m=await s.trade(seller,buyer);await s.call(seller,'/meetups/'+m.id+'/accept');await s.call(buyer,'/meetups/'+m.id+'/confirm');await s.call(seller,'/meetups/'+m.id+'/confirm');
   if(seller===bad){const c=await s.call(buyer,'/meetups/'+m.id+'/cases',{description:'Controlled mismatch scenario, no actual user accusation',attachments:[]});await s.call(1,'/admin/meetups/cases/'+c.id+'/decide',{decision:'UPHELD',penaltyType:'MISMATCH',responsibleUserId:seller,reason:'Controlled fixture establishes a test ledger outcome'},adminRoutes);source??={m,c,seller,buyer};}
  }
 }
 assert.equal((await loadRiskDataset(s.ctx)).length,0);
 const controlledRows=(await outcomeDataset(s.ctx,true)).rows;assert.ok(controlledRows.every(r=>r.reviewReason.includes('受控')&&!r.reviewReason.includes('观察期结束')));
 const before=await controlledStatus(s.ctx);assert.equal(before.samples,30);assert.equal(before.normalSamples,15);assert.equal(before.riskSamples,15);assert.equal(before.available,true);
 const result=await trainControlled(s.ctx);assert.equal(result.activated,true);assert.equal(result.scope,'CONTROLLED_QA');assert.equal(result.report.validationScope,'DISJOINT_CONTROLLED_ACTORS');
 assert.deepEqual([result.report.trainSize,result.report.validationSize,result.report.testSize],[10,10,10]);
 assert.equal((await controlledStatus(s.ctx)).enabled,true);assert.equal(s.db.db.prepare("SELECT count(*) n FROM settings WHERE key='riskActive'").get().n,0);
 // A saved pass flag cannot override a changed operating point or failed holdout.
 const original=s.db.db.prepare("SELECT body FROM records WHERE id=?").get(result.modelId).body
 const replace=s.db.db.prepare('UPDATE records SET body=? WHERE id=?')
 for(const change of [b=>b.model.threshold=.99,b=>b.report.testFusion.falsePositiveRate=.9]){
  const edited=JSON.parse(original);change(edited);replace.run(JSON.stringify(edited),result.modelId)
  assert.equal((await controlledStatus(s.ctx)).enabled,false)
  replace.run(original,result.modelId)
 }
 assert.equal(result.report.servingGate.passed,true)
 const r=await assess({...s.ctx,user:{id:source.seller,roles:['USER']}},source.m.goodsId,false);assert.equal(r.mode,'CONTROLLED_FUSION');assert.equal(r.scope,'CONTROLLED_QA');
 const real=await create(s.db,'goods',{price:2},{ownerId:11,state:'APPROVED'});const normal=await assess({...s.ctx,user:{id:12,roles:['USER']}},real.id,false);assert.equal(normal.mode,'RULE_ONLY');
 const exposure=await riskRoutes({...s.ctx,path:'/admin/algorithms/controlled/exposure',method:'POST',body:{enabled:true,expectedRevision:0}});assert.equal(exposure.siteWideEnabled,true);
 const global=await assess({...s.ctx,user:{id:12,roles:['USER']}},real.id,false);assert.equal(global.mode,'CONTROLLED_FUSION');assert.equal(global.servingScope,'SITE_WIDE');assert.equal(global.trainingSource,'CONTROLLED_QA');assert.equal(global.datasetOrigin,'CAMPUS_REVIEW');assert.equal(global.assessmentStatus,'VERIFY_DETAILS');assert.equal(global.riskLevel,'INSUFFICIENT_DATA');assert.equal(global.evidenceLimited,true);
 assert.equal(s.db.db.prepare('SELECT count(*) n FROM credit_events WHERE user_id=11').get().n,0);
 await assert.rejects(()=>riskRoutes({...s.ctx,path:'/admin/algorithms/controlled/exposure',method:'POST',body:{enabled:false,expectedRevision:0}}),e=>e.status===409);
 await assert.rejects(()=>riskRoutes({...s.ctx,user:{id:12,roles:['USER']},path:'/admin/algorithms/controlled/exposure',method:'POST',body:{enabled:false,expectedRevision:1}}),e=>e.status===403);
 const realTrade=await s.trade(11,12);const preTrade=s.db.db.prepare("SELECT body FROM records WHERE kind='risk' AND goods_id=?").get(realTrade.goodsId);assert.equal(parse(preTrade.body).datasetOrigin,'CAMPUS_REVIEW');assert.equal(parse(preTrade.body).servingScope,'SITE_WIDE');
 await s.call(11,'/meetups/'+realTrade.id+'/accept');await s.call(12,'/meetups/'+realTrade.id+'/confirm');await s.call(11,'/meetups/'+realTrade.id+'/confirm');
 const realCase=await s.call(12,'/meetups/'+realTrade.id+'/cases',{description:'Isolated real-audience-path responsibility scenario',attachments:[]});await s.call(1,'/admin/meetups/cases/'+realCase.id+'/decide',{decision:'UPHELD',penaltyType:'MISMATCH',responsibleUserId:11,reason:'Isolated ordinary-account ledger decision'},adminRoutes);
 // Only the test clock advances. The stored production-style snapshot stays unchanged.
 const clock=Date.now;
 try{
  Date.now=()=>clock()+8*86400000;
  const live=(await controlledStatus(s.ctx)).calibration;
  assert.equal(live.observations,1);assert.equal(live.monitor.fn,1);assert.equal(live.applied,false);
 }finally{Date.now=clock;}
 const penalized=await assess({...s.ctx,user:{id:12,roles:['USER']}},real.id,false);assert.equal(penalized.features.breachRate30d,1);assert.ok(penalized.features.creditProbability<.5);assert.equal(penalized.assessmentStatus,'REVIEW_SIGNALS');assert.notEqual(penalized.evidenceLimited,true);
 await s.call(11,'/meetups/cases/'+realCase.id+'/appeal',{reason:'Isolated ordinary-account appeal'});await s.call(1,'/admin/meetups/cases/'+realCase.id+'/appeal-review',{result:'OVERTURNED',note:'Isolated appeal restores actual ledger'},adminRoutes);
 assert.equal((await controlledStatus(s.ctx)).calibration.observations,0);
 const restored=await assess({...s.ctx,user:{id:12,roles:['USER']}},real.id,false);assert.equal(restored.features.breachRate30d,0);assert.equal(restored.features.creditProbability,.5);assert.equal(restored.modelId,result.modelId);

 await assert.rejects(()=>riskRoutes({...s.ctx,user:{id:2,roles:['USER']},path:'/admin/algorithms/controlled/train',method:'POST',body:{}}),e=>e.status===403);
 // A pending appeal withdraws the current QA label and invalidates the active QA model immediately.
 await s.call(source.seller,'/meetups/cases/'+source.c.id+'/appeal',{reason:'Controlled appeal changes the source outcome'});
 assert.equal((await controlledStatus(s.ctx)).enabled,false);assert.equal(await scoreControlled(s.ctx,r.features),null);
 const fallback=await assess({...s.ctx,user:{id:12,roles:['USER']}},real.id,false);assert.equal(fallback.mode,'RULE_ONLY');assert.equal((await controlledStatus(s.ctx)).siteWideServing,false);
 await s.call(1,'/admin/meetups/cases/'+source.c.id+'/appeal-review',{result:'OVERTURNED',note:'Isolated QA training source corrected after appeal'},adminRoutes);
 const retrained=await trainControlled(s.ctx);assert.equal(retrained.activated,true);assert.notEqual(retrained.modelId,result.modelId);
 const resumed=await assess({...s.ctx,user:{id:12,roles:['USER']}},real.id,false);assert.equal(resumed.modelId,retrained.modelId);assert.equal(resumed.servingScope,'SITE_WIDE');
 await riskRoutes({...s.ctx,path:'/admin/algorithms/controlled/exposure',method:'POST',body:{enabled:false,expectedRevision:1}});
 assert.equal((await assess({...s.ctx,user:{id:12,roles:['USER']}},real.id,false)).mode,'RULE_ONLY');
 await riskRoutes({...s.ctx,path:'/admin/algorithms/controlled/exposure',method:'POST',body:{enabled:true,expectedRevision:2}});
 const prepare=s.db.prepare.bind(s.db);s.db.prepare=sql=>{if(sql.includes("kind='controlled_risk_model'"))throw new Error('Isolated model registry failure');return prepare(sql);};
 const degraded=await assess({...s.ctx,user:{id:12,roles:['USER']}},real.id,false);assert.equal(degraded.mode,'RULE_ONLY');assert.equal(degraded.modelFallback,true);
 const order=await s.call(12,'/orders',{goodsId:real.id});assert.equal(typeof order,'string');
 s.db.prepare=prepare;

 assert.equal((await loadRiskDataset(s.ctx)).length,0);
});

test('controlled training cannot use unassigned cohorts or unfinished transactions',async t=>{
 const s=await setup(t),m=await s.trade(2,3);
 assert.equal((await outcomeDataset(s.ctx,true)).rows.length,0);assert.equal((await trainControlled(s.ctx)).available,false);
 assert.equal(s.db.db.prepare("SELECT count(*) n FROM records WHERE kind='controlled_risk_model'").get().n,0);
 await s.call(2,'/meetups/'+m.id+'/accept');await s.call(3,'/meetups/'+m.id+'/confirm');await s.call(2,'/meetups/'+m.id+'/confirm');
 s.db.db.prepare("UPDATE users SET profile=? WHERE id IN(2,3)").run(JSON.stringify({qaCohort:'existing_acceptance'}));
 const status=await controlledStatus(s.ctx);assert.equal(status.samples,0);assert.equal(status.unassignedSamples,1);assert.equal(status.enabled,false);
});

test('隔离补充包只进入辅助模型，普通结果合入训练集，撤销后立即失效',async t=>{
 const s=await setup(t);
 const item=await s.trade(2,3);
 await s.call(2,'/meetups/'+item.id+'/accept');await s.call(3,'/meetups/'+item.id+'/confirm');await s.call(2,'/meetups/'+item.id+'/confirm');
 const [sample]=(await outcomeDataset(s.ctx,true)).rows;
 const {snapshot,...source}=sample;
 const base=1000000000000;
 const row={...source,id:base+1,goodsId:base+2,tradeId:base+3,sellerId:base+4,requesterId:base+5,controlledCohort:'workflow_v1_train'};
 const put=rows=>s.db.db.prepare("INSERT OR REPLACE INTO settings(key,value,updated_at) VALUES('riskControlledWorkflow',?,?)").run(JSON.stringify({scope:'CONTROLLED_WORKFLOW_V1',rows}),new Date().toISOString());
 put([row,row,{...row,goodsId:base+6,id:base+7,datasetOrigin:'CAMPUS_REVIEW'}]);
 const status=await controlledStatus(s.ctx);
 assert.equal(status.samples,2);assert.equal(status.minimumTrainingSamples,120);assert.equal(status.available,false);
 assert.equal(status.labelSources.isolated,1);
 assert.equal((await loadRiskDataset(s.ctx)).length,0);
 const trade=await s.trade(11,12);
 await s.call(11,'/meetups/'+trade.id+'/accept');await s.call(12,'/meetups/'+trade.id+'/confirm');await s.call(11,'/meetups/'+trade.id+'/confirm');
 const RealDate=globalThis.Date,clock=Date.now()+8*86400000;
 try{
  globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}};
  await settle(s.db,20);
  const mixed=await controlledStatus(s.ctx);
  assert.equal(mixed.samples,3);assert.equal(mixed.partitions.train,3);assert.equal(mixed.labelSources.ordinary,1);
  await s.call(12,'/meetups/'+trade.id+'/cases',{description:'Isolated review withdraws the ordinary outcome'});
  assert.equal((await controlledStatus(s.ctx)).samples,2);
 }finally{globalThis.Date=RealDate;}
});
