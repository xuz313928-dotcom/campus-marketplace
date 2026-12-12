import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {riskRoutes} from '../src/risk.mjs';
import {commerceRoutes} from '../src/commerce.mjs';
import {adminRoutes} from '../src/admin.mjs';
import {create,parse,DAY} from '../src/db.mjs';
import {settle,creditAccount} from '../src/credit.mjs';
import {loadRiskDataset,prepareDataset,trainRisk,activeModel,maintainRiskModel} from '../src/risk-model.mjs';

async function scenario(t){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));
 const RealDate=globalThis.Date;let clock=Date.parse('2024-01-01T00:00:00Z');
 globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}};
 t.after(()=>{globalThis.Date=RealDate;db.close();});
 for(let id=1;id<=3;id++)db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(id,'outcome'+id,id+'@isolated.invalid','ISOLATED',new Date().toISOString(),new Date().toISOString());
 const ctx={db,env:{},request:new Request('https://isolated.invalid'),params:new URLSearchParams(),user:{id:2,roles:['USER']}};
 const call=(path,body={},actor=2,route=commerceRoutes)=>route({...ctx,path,body,method:'POST',user:{id:actor,roles:actor===1?['ADMIN']:['USER']}});
 const goods=await create(db,'goods',{price:2,condition:'LIGHTLY_USED'},{ownerId:3,state:'APPROVED',title:'Isolated lifecycle fixture'});
 const trade=await call('/meetups',{goodsId:goods.id,meetupTime:new Date(clock+3600000).toISOString(),meetupPlace:'isolated'});
 await call('/meetups/'+trade.id+'/accept',{},3);
 const finish=async()=>{await call('/meetups/'+trade.id+'/confirm');await call('/meetups/'+trade.id+'/confirm',{},3);};
 return{ctx,db,call,trade,finish,advance:days=>{clock+=days*DAY;},snapshot:()=>db.db.prepare("SELECT * FROM records WHERE kind='risk'").get()};
}

test('mature completed trade becomes a training label without a second manual review',async t=>{
 const s=await scenario(t),before=parse(s.snapshot().body).features;
 await s.finish();assert.equal((await loadRiskDataset(s.ctx)).length,0);
 s.advance(8);await settle(s.db,20);
 const rows=await loadRiskDataset(s.ctx);assert.equal(rows.length,1);assert.equal(rows[0].label,0);
 assert.equal(rows[0].labelSource,'TRADE_OUTCOME_V1');assert.deepEqual(rows[0].features,before);
 assert.equal(prepareDataset(rows).data.length,1);assert.equal(parse(s.snapshot().body).independentLabel,undefined);
});

test('pending dispute withdraws a normal sample; rejection restores it without duplicating it',async t=>{
 const s=await scenario(t);await s.finish();s.advance(8);await settle(s.db,20);
 const original=parse(s.snapshot().body);
 await create(s.db,'risk',{...original,collectionSource:'USER_REQUEST',captureKey:null,independentLabel:1,reviewedBy:1,reviewedAt:new Date().toISOString(),reviewNote:'Isolated old manual assessment must not override the actual outcome'},{ownerId:3,peerId:2,goodsId:s.trade.goodsId});
 assert.equal((await loadRiskDataset(s.ctx)).length,1);
 const c=await s.call('/meetups/'+s.trade.id+'/cases',{description:'Isolated test of unresolved dispute evidence',attachments:[]});
 assert.equal((await loadRiskDataset(s.ctx)).length,0);
 await s.call('/admin/meetups/cases/'+c.id+'/decide',{decision:'INSUFFICIENT',reason:'Isolated scenario has no established responsibility'},1,adminRoutes);
 const rows=await loadRiskDataset(s.ctx);assert.equal(rows.length,1);assert.equal(rows[0].label,0);
});

test('seller responsibility and an overturned appeal update the same sample from actual records',async t=>{
 const s=await scenario(t);await s.finish();s.advance(8);await settle(s.db,20);
 const c=await s.call('/meetups/'+s.trade.id+'/cases',{description:'Isolated responsibility lifecycle fixture',attachments:[]});
 await s.call('/admin/meetups/cases/'+c.id+'/decide',{decision:'UPHELD',penaltyType:'NO_SHOW',responsibleUserId:3,reason:'Isolated fixture establishes seller responsibility'},1,adminRoutes);
 assert.equal((await loadRiskDataset(s.ctx)).length,0);s.advance(8);
 let rows=await loadRiskDataset(s.ctx);assert.equal(rows[0].label,1);const id=rows[0].id;
 await s.call('/meetups/cases/'+c.id+'/appeal',{reason:'Isolated appeal must temporarily withdraw this label'});
 assert.equal((await loadRiskDataset(s.ctx)).length,0);
 await s.call('/admin/meetups/cases/'+c.id+'/appeal-review',{result:'OVERTURNED',note:'Isolated overturn restores the prior completed fulfillment'},1,adminRoutes);
 await settle(s.db,20);rows=await loadRiskDataset(s.ctx);
 assert.equal(rows.length,1);assert.equal(rows[0].id,id);assert.equal(rows[0].label,0);
 assert.ok(Date.parse(rows[0].reviewedAt)>Date.parse(rows[0].observedAt)+8*DAY);
});

test('controlled actors and snapshots without an exact trade link cannot become outcome labels',async t=>{
 const s=await scenario(t);await s.finish();s.advance(8);await settle(s.db,20);
 s.db.db.prepare('UPDATE users SET profile=? WHERE id=2').run(JSON.stringify({qaCohort:'ISOLATED_CONTROLLED'}));
 assert.equal((await loadRiskDataset(s.ctx)).length,0);
 s.db.db.prepare("UPDATE users SET profile='{}' WHERE id=2").run();
 const r=s.snapshot(),b=parse(r.body);delete b.captureKey;
 s.db.db.prepare('UPDATE records SET body=? WHERE id=?').run(JSON.stringify(b),r.id);
 assert.equal((await loadRiskDataset(s.ctx)).length,0);
});

test('refund without seller responsibility is excluded rather than labelled as a breach',async t=>{
 const s=await scenario(t);await s.finish();s.advance(8);await settle(s.db,20);
 await create(s.db,'refund',{tradeId:s.trade.id,tradeType:'MEETUP'},{ownerId:2,peerId:3,goodsId:s.trade.goodsId,state:'REFUNDED'});
 assert.equal((await loadRiskDataset(s.ctx)).length,0);
});

test('a new upheld case reactivates a reversed trade responsibility without double counting',async t=>{
 const s=await scenario(t);await s.finish();
 const decide=async()=>{const c=await s.call('/meetups/'+s.trade.id+'/cases',{description:'Isolated test: a distinct responsibility finding after appeal',attachments:[]});await s.call('/admin/meetups/cases/'+c.id+'/decide',{decision:'UPHELD',penaltyType:'MISMATCH',responsibleUserId:3,reason:'Isolated test of the current case responsibility'},1,adminRoutes);return c;};
 const first=await decide();assert.equal((await creditAccount(s.db,3)).settledBreachCount,1);
 await s.call('/meetups/cases/'+first.id+'/appeal',{reason:'Isolated overturn of the first responsibility finding'},3);
 await s.call('/admin/meetups/cases/'+first.id+'/appeal-review',{result:'OVERTURNED',note:'Isolated first case overturned'},1,adminRoutes);
 assert.equal((await creditAccount(s.db,3)).settledBreachCount,0);
 const second=await decide();assert.notEqual(first.id,second.id);assert.equal((await creditAccount(s.db,3)).settledBreachCount,1);
 assert.equal(s.db.db.prepare("SELECT count(*) n FROM credit_events WHERE user_id=3 AND kind='BREACH'").get().n,1);
 s.advance(8);const rows=await loadRiskDataset(s.ctx);assert.equal(rows.length,1);assert.equal(rows[0].label,1);
});

test('actual-outcome loader feeds training; a changed decision invalidates the trained model immediately',async t=>{
 const s=await scenario(t);await s.finish();s.advance(8);await settle(s.db,20);
 // Isolated historical fixtures exercise the software connection, not real-world model accuracy.
 for(let i=0;i<120;i++){
  const bad=i%2===1,observed=new Date(Date.UTC(2010,0,1)+i*30*DAY).toISOString(),completed=new Date(Date.parse(observed)+DAY).toISOString(),mature=new Date(Date.parse(completed)+7*DAY).toISOString(),key='fixture-'+i;
  const goods=await create(s.db,'goods',{price:2},{ownerId:3,state:'APPROVED'});
  const trade=await create(s.db,'meetup',{riskSnapshotKey:key,completedAt:completed},{ownerId:2,peerId:3,goodsId:goods.id,state:'COMPLETED'});
  s.db.db.prepare('UPDATE records SET created_at=? WHERE id=?').run(observed,trade.id);
  await create(s.db,'risk',{collectionSource:'TRADE_CREATED',captureKey:key,asOf:observed,featureSchemaVersion:'RISK_FEATURES_V1',features:{cancelRate30d:bad?.75:.05,breachRate30d:bad?.3:0,counterpartyConcentration30d:.5,orders24h:2,priceDeviation:bad?.7:.1,creditProbability:.6,creditEvidence:4}},{ownerId:3,peerId:2,goodsId:goods.id});
  if(bad){const c=await create(s.db,'case',{tradeId:trade.id,tradeType:'MEETUP',penaltyType:'NO_SHOW',responsibleUserId:3},{ownerId:2,peerId:3,goodsId:goods.id,state:'UPHELD'});s.db.db.prepare('UPDATE records SET updated_at=? WHERE id=?').run(completed,c.id);}
  s.db.db.prepare('INSERT INTO credit_events(user_id,opponent_id,trade_type,trade_id,kind,state,completed_at,mature_at,month,reason,created_at) VALUES(3,2,\'MEETUP\',?,?,\'SETTLED\',?,?,?,?,?)').run(trade.id,bad?'BREACH':'FULFILLMENT',completed,mature,completed.slice(0,7),'Isolated historical fixture',completed);
 }
 const result=await maintainRiskModel(s.ctx);assert.equal(result.activated,true);assert.equal(result.report.labelSources.outcome,121);
 assert.ok(await activeModel(s.ctx));assert.equal((await maintainRiskModel(s.ctx)).skipped,true);
 const source=parse(s.db.db.prepare("SELECT body FROM records WHERE kind='risk_model'").get().body).outcomeSources.find(v=>v[0]===s.snapshot().id);
 assert.ok(source);
 await s.call('/meetups/'+s.trade.id+'/cases',{description:'Isolated newly opened dispute invalidates prior normal training outcome',attachments:[]});
 assert.equal(await activeModel(s.ctx),null);
 assert.equal(prepareDataset(await loadRiskDataset(s.ctx)).data.length,120);
});

test('后台区分普通交易与受控交易，自动标签和争议同步，不再要求人工重复复核',async t=>{
 const s=await scenario(t);
 const get=path=>riskRoutes({...s.ctx,user:{id:1,roles:['ADMIN']},path:'/admin/algorithms/'+path,method:'GET'});
 const summary=async()=> (await get('status')).sampleCollection;
 const first=async()=> (await get('assessments')).content[0];
 await s.finish();
 assert.deepEqual((await summary()).intake,{total:1,ordinary:1,controlled:0,unlinked:0,manualPending:0});
 assert.equal((await summary()).outcomeCollection.observing,1);
 s.advance(8);await settle(s.db,20);
 assert.equal((await first()).reviewLabel,0);assert.equal((await first()).automatic,true);
 assert.equal((await summary()).automaticOutcomeLabels,1);
 await s.call('/meetups/'+s.trade.id+'/cases',{description:'Isolated test of disputed trade and live status'});
 assert.equal((await first()).reviewLabel,null);
 assert.equal((await summary()).outcomeCollection.pendingDecision,1);
 s.db.db.prepare('UPDATE users SET profile=? WHERE id=2').run(JSON.stringify({qaCohort:'ISOLATED_CONTROLLED'}));
 assert.equal((await summary()).intake.controlled,1);assert.equal((await summary()).outcomeCollection.linkedSnapshots,0);
});
test('沙箱付款即使账户未标记，也不能冒充普通用户履约证据',async t=>{
 const s=await scenario(t);await s.finish();s.advance(8);await settle(s.db,20);
 s.db.db.prepare("UPDATE records SET kind='order', body=json_set(body,'$.paymentVerified',json('true'),'$.paymentSandbox',json('true')) WHERE id=?").run(s.trade.id);
 assert.equal((await loadRiskDataset(s.ctx)).length,0);
});
