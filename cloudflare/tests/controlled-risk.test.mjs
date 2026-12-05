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

test('controlled actual outcomes train across disjoint actors and only serve controlled assessments',async t=>{
 const s=await setup(t);let source;
 for(let group=0;group<3;group++){
  const good=2+group*3,buyer=good+1,bad=good+2;
  for(let i=0;i<5;i++){const m=await s.trade(bad,buyer);await s.call(buyer,'/meetups/'+m.id+'/cancel');}
  for(const seller of[good,bad])for(let i=0;i<5;i++){
   const m=await s.trade(seller,buyer);await s.call(seller,'/meetups/'+m.id+'/accept');await s.call(buyer,'/meetups/'+m.id+'/confirm');await s.call(seller,'/meetups/'+m.id+'/confirm');
   if(seller===bad){const c=await s.call(buyer,'/meetups/'+m.id+'/cases',{description:'Controlled mismatch scenario, no actual user accusation',attachments:[]});await s.call(1,'/admin/meetups/cases/'+c.id+'/decide',{decision:'UPHELD',penaltyType:'MISMATCH',responsibleUserId:seller,reason:'Controlled fixture establishes a test ledger outcome'},adminRoutes);source={m,c,seller,buyer};}
  }
 }
 assert.equal((await loadRiskDataset(s.ctx)).length,0);
 const controlledRows=(await outcomeDataset(s.ctx,true)).rows;assert.ok(controlledRows.every(r=>r.reviewReason.includes('受控')&&!r.reviewReason.includes('观察期结束')));
 const before=await controlledStatus(s.ctx);assert.equal(before.samples,30);assert.equal(before.normalSamples,15);assert.equal(before.riskSamples,15);assert.equal(before.available,true);
 const result=await trainControlled(s.ctx);assert.equal(result.activated,true);assert.equal(result.scope,'CONTROLLED_QA');assert.equal(result.report.validationScope,'DISJOINT_CONTROLLED_ACTORS');
 assert.deepEqual([result.report.trainSize,result.report.validationSize,result.report.testSize],[10,10,10]);
 assert.equal((await controlledStatus(s.ctx)).enabled,true);assert.equal(s.db.db.prepare("SELECT count(*) n FROM settings WHERE key='riskActive'").get().n,0);
 const r=await assess({...s.ctx,user:{id:source.seller,roles:['USER']}},source.m.goodsId,false);assert.equal(r.mode,'CONTROLLED_FUSION');assert.equal(r.scope,'CONTROLLED_QA');
 const real=await create(s.db,'goods',{price:2},{ownerId:11,state:'APPROVED'});const normal=await assess({...s.ctx,user:{id:12,roles:['USER']}},real.id,false);assert.equal(normal.mode,'RULE_ONLY');
 await assert.rejects(()=>riskRoutes({...s.ctx,user:{id:2,roles:['USER']},path:'/admin/algorithms/controlled/train',method:'POST',body:{}}),e=>e.status===403);
 // A pending appeal withdraws the current QA label and invalidates the active QA model immediately.
 await s.call(source.seller,'/meetups/cases/'+source.c.id+'/appeal',{reason:'Controlled appeal changes the source outcome'});
 assert.equal((await controlledStatus(s.ctx)).enabled,false);assert.equal(await scoreControlled(s.ctx,r.features),null);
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
