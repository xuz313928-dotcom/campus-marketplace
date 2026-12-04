import fs from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {SQLiteD1} from './sqlite-d1.mjs';
import {rewardStatements,settle,creditAccount,creditRoutes} from '../src/credit.mjs';
import {adminRoutes} from '../src/admin.mjs';
import {commerceRoutes} from '../src/commerce.mjs';
const DAY=86400000;
async function fixture(t){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());
 const current=new Date(),stamp=current.toISOString(),completed=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()-1,2)).toISOString();
 for(const n of [1,2,3])db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(n,'isolated'+n,'isolated'+n+'@example.test','ISOLATED',stamp,stamp);
 const insert=(id,kind,state,body={},owner=2,peer=3)=>{let goods=null;if(['meetup','order'].includes(kind)){goods=id+100;db.db.prepare("INSERT INTO records(id,kind,state,title,body,owner_id,created_at,updated_at) VALUES(?,'goods','APPROVED','隔离信用商品','{}',?,?,?)").run(goods,peer,stamp,stamp);}return db.db.prepare('INSERT INTO records(id,kind,state,title,body,owner_id,peer_id,goods_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,kind,state,'隔离信用闭环',JSON.stringify(body),owner,peer,goods,stamp,stamp);};
 insert(20,'meetup','COMPLETED',{completedAt:completed,buyerConfirmed:true,sellerConfirmed:true,pendingCaseCount:0});
 const ctx={db,user:{id:1,roles:['ADMIN'],username:'isolated1'},params:new URLSearchParams(),body:{},method:'POST'};
 const appeal=async(id=40)=>adminRoutes({...ctx,path:'/admin/appeals/'+id+'/review',params:new URLSearchParams({approved:'true',reviewComment:'根据隔离数据库内完整交付凭证撤销本项责任认定'}),body:{status:'APPROVED',reviewComment:'根据隔离数据库内完整交付凭证撤销本项责任认定'}});
 const rewards=async(id=20)=>{const trade=db.db.prepare('SELECT * FROM records WHERE id=?').get(id);await db.batch(rewardStatements(db,trade,JSON.parse(trade.body).completedAt));};
 const upheld=(id=30,responsible=3)=>insert(id,'case','UPHELD',{tradeType:'MEETUP',tradeId:20,penaltyType:'NO_SHOW',responsibleUserId:responsible});
 const openAppeal=()=>insert(40,'appeal','PENDING',{tradeType:'MEETUP',tradeId:20,targetType:'case',targetId:30,reason:'独立补充真实凭证申请复核'});
 return{db,insert,completed,ctx,appeal,rewards,upheld,openAppeal};
}
test('批准申诉是终态，不会永久阻止已成熟的正履约结算',async t=>{
 const f=await fixture(t);await f.rewards();f.upheld();f.openAppeal();f.db.db.prepare("UPDATE credit_events SET state='REVOKED'").run();
 await f.appeal();assert.equal(await settle(f.db),2);assert.equal(await settle(f.db),0);assert.ok((await creditAccount(f.db,2)).bayesianScore>50);
});
test('单项申诉成立不能抹掉另一项仍成立的违约裁决',async t=>{
 const f=await fixture(t);await f.rewards();f.upheld(30,2);f.upheld(31,3);f.openAppeal();f.db.db.prepare("UPDATE credit_events SET state='REVOKED'").run();
 for(const user of [2,3])f.db.db.prepare("INSERT INTO credit_events(user_id,opponent_id,trade_type,trade_id,kind,state,completed_at,mature_at,month,reason,created_at) VALUES(?,?,'MEETUP',20,'BREACH','SETTLED',?,?,?,'隔离裁决',?)").run(user,user===2?3:2,f.completed,f.completed,f.completed.slice(0,7),f.completed);
 await f.appeal();const events=f.db.db.prepare('SELECT user_id,kind,state FROM credit_events').all();
 assert.equal(events.find(e=>e.kind==='BREACH'&&e.user_id===2).state,'REVOKED');assert.equal(events.find(e=>e.kind==='BREACH'&&e.user_id===3).state,'SETTLED');assert.ok(events.filter(e=>e.kind==='FULFILLMENT').every(e=>e.state==='REVOKED'));
});
test('申诉成功也不能恢复已核验退款交易的正履约证据',async t=>{
 const f=await fixture(t);await f.rewards();f.upheld();f.openAppeal();f.insert(50,'refund','REFUNDED',{tradeId:20,channelVerified:true});f.db.db.prepare("UPDATE credit_events SET state='REVOKED'").run();
 await f.appeal();assert.equal(await settle(f.db),0);assert.equal((await creditAccount(f.db,2)).bayesianScore,50);assert.ok(f.db.db.prepare("SELECT state FROM credit_events WHERE kind='FULFILLMENT'").all().every(e=>e.state==='REVOKED'));
});
test('当月首笔撤销后后续有效候选补位，重复结算不增加证据',async t=>{
 const f=await fixture(t);await f.rewards();const next=new Date(Date.parse(f.completed)+DAY).toISOString();f.insert(21,'meetup','COMPLETED',{completedAt:next,buyerConfirmed:true,sellerConfirmed:true});await f.rewards(21);await settle(f.db);
 assert.equal(f.db.db.prepare("SELECT count(*) n FROM credit_events WHERE trade_id=21 AND state='MONTHLY_LIMIT'").get().n,2);
 f.db.db.prepare("UPDATE credit_events SET state='REVOKED' WHERE trade_id=20").run();f.db.db.prepare('DELETE FROM pair_rewards WHERE event_id IN (SELECT id FROM credit_events WHERE trade_id=20)').run();
 assert.equal(await settle(f.db),2);assert.equal(await settle(f.db),0);assert.equal(f.db.db.prepare("SELECT count(*) n FROM credit_events WHERE trade_id=21 AND state='SETTLED'").get().n,2);
});
test('列表信用状态来自已结算事件，不把已入账交易继续显示观察中',async t=>{
 const f=await fixture(t);await f.rewards();await settle(f.db);const rows=await commerceRoutes({...f.ctx,user:{id:2,roles:['USER']},path:'/meetups',method:'GET'});assert.equal(rows.find(r=>r.id===20).creditStatus,'REWARDED');
});
test('信用流水说明证据单位并提供真实交易入口，不伪造历史分数',async t=>{
 const f=await fixture(t);await f.rewards();await settle(f.db);const result=await creditRoutes({...f.ctx,user:{id:2,roles:['USER']},path:'/credit/history',method:'GET'});const e=result.content[0];
 assert.equal(e.eventType,'FULFILLMENT');assert.equal(e.evidenceDelta,1);assert.equal(e.reservationId,20);assert.equal(e.scoreBefore,undefined);assert.equal(e.scoreAfter,undefined);
});


test('新账号有真实初始信誉，观察期与待处理争议分别说明',async t=>{
 const f=await fixture(t);let account=await creditAccount(f.db,2);assert.equal(account.bayesianScore,50);assert.equal(account.creditAssessment.status,'INITIAL');assert.equal(account.positiveRate,null);
 await f.rewards();f.insert(30,'case','PENDING',{tradeId:20,tradeType:'MEETUP'});assert.equal(await settle(f.db),0);account=await creditAccount(f.db,2);assert.equal(account.creditAssessment.status,'OBSERVING');assert.equal(account.pendingEventCount,1);assert.equal(account.blockedEventCount,1);
 f.db.db.prepare("UPDATE records SET state='REJECTED' WHERE id=30").run();assert.equal(await settle(f.db),2);assert.equal((await creditAccount(f.db,2)).creditAssessment.status,'BUILDING');
});
test('真实差评更新公开好评率但不会直接扣除客观履约分',async t=>{
 const f=await fixture(t);await f.rewards();await settle(f.db);const before=await creditAccount(f.db,3);assert.equal(before.positiveRate,null);
 f.insert(60,'review','PUBLISHED',{tradeType:'MEETUP',tradeId:20,rating:1,content:'隔离真实差评记录'},2,3);
 const after=await creditAccount(f.db,3);assert.equal(after.positiveRate,0);assert.equal(after.reviewCount,1);assert.equal(after.bayesianScore,before.bayesianScore);assert.ok(after.fulfillmentRate>0);
});
test('较早首笔申诉恢复后重新占用月额度，后来候选不重复加分',async t=>{
 const f=await fixture(t);await f.rewards();const next=new Date(Date.parse(f.completed)+DAY).toISOString();f.insert(21,'meetup','COMPLETED',{completedAt:next,buyerConfirmed:true,sellerConfirmed:true});await f.rewards(21);await settle(f.db);
 f.db.db.prepare("UPDATE credit_events SET state='REVOKED' WHERE trade_id=20").run();f.db.db.prepare('DELETE FROM pair_rewards WHERE event_id IN (SELECT id FROM credit_events WHERE trade_id=20)').run();await settle(f.db);
 f.db.db.prepare("UPDATE credit_events SET state='PENDING' WHERE trade_id=20").run();assert.equal(await settle(f.db),2);assert.equal(await settle(f.db),0);
 assert.equal(f.db.db.prepare("SELECT count(*) n FROM credit_events WHERE trade_id=20 AND state='SETTLED'").get().n,2);assert.equal(f.db.db.prepare("SELECT count(*) n FROM credit_events WHERE trade_id=21 AND state='MONTHLY_LIMIT'").get().n,2);
});


test('结算读取之后新开争议时，写入事务重新核实资格并完整回滚',async t=>{
 const f=await fixture(t);await f.rewards();const batch=f.db.batch.bind(f.db);let inserted=false;
 t.mock.method(f.db,'batch',async statements=>{if(!inserted){inserted=true;f.insert(30,'case','PENDING',{tradeId:20,tradeType:'MEETUP'});}return batch(statements);});
 await assert.rejects(()=>settle(f.db));assert.equal(f.db.db.prepare("SELECT count(*) n FROM credit_events WHERE state='SETTLED'").get().n,0);assert.equal(f.db.db.prepare('SELECT count(*) n FROM pair_rewards').get().n,0);
});
