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


for(const [route,field,values] of [
 ['/admin/appeals/40/review','status',[undefined,null,'','TYPO','PENDING',false,{}]],
 ['/admin/meetups/cases/30/appeal-review','result',[undefined,null,'','TYPO','APPROVED',false,{}]]
]) for(const value of values)test(`无效申诉决定拒绝且不改账本: ${field}=${JSON.stringify(value)}`,async t=>{
 const f=await fixture(t);await f.rewards();f.upheld();f.openAppeal();
 const snapshot=()=>JSON.stringify(['records','credit_events','pair_rewards'].map(table=>f.db.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));
 const before=snapshot();
 await assert.rejects(()=>adminRoutes({...f.ctx,path:route,body:{[field]:value,reviewComment:'隔离审核理由长度符合要求',note:'隔离审核理由长度符合要求'}}),e=>e.status===400);
 assert.equal(snapshot(),before);
});

for(const [action,state,body] of [
 ['claim','PENDING',{}],
 ['arbitrate','PROCESSING',{result:'NEED_MORE_EVIDENCE',reason:'隔离交易当事人不能通过补充证据操作改变案件状态'}],
 ['arbitrate','PROCESSING',{result:'FULL_REFUND',refundAmount:10,reason:'隔离交易当事人不能先执行渠道退款再进行权限检查'}],
 ['arbitrate','PROCESSING',{result:'REJECT',reason:'隔离交易当事人不能裁决自己参与交易的责任争议'}]
])test(`管理员不能处理本人在线争议: ${action}/${body.result||'claim'}`,async t=>{
 const f=await fixture(t);f.insert(21,'order','COMPLETED',{actualAmount:10,paymentVerified:true,alipayTradeNo:'ISOLATED',completedAt:f.completed});f.insert(31,'dispute',state,{tradeType:'ORDER',tradeId:21});
 const before=JSON.stringify(f.db.db.prepare('SELECT * FROM records ORDER BY id').all());let requests=0;t.mock.method(globalThis,'fetch',async()=>{requests++;throw Error('Unexpected channel call');});
 await assert.rejects(()=>adminRoutes({...f.ctx,user:{id:2,roles:['ADMIN']},path:`/admin/disputes/31/${action}`,body}),e=>e.status===403);
 assert.equal(requests,0);assert.equal(JSON.stringify(f.db.db.prepare('SELECT * FROM records ORDER BY id').all()),before);assert.equal(f.db.db.prepare('SELECT count(*) n FROM credit_events').get().n,0);
});

for(const action of ['decide','appeal'])test(`管理员不能裁决或复核本人预约: ${action}`,async t=>{
 const f=await fixture(t);await f.rewards();f.insert(30,'case',action==='decide'?'PENDING':'UPHELD',{tradeType:'MEETUP',tradeId:20,penaltyType:'MISMATCH',responsibleUserId:3});if(action==='appeal')f.openAppeal();
 const snapshot=()=>JSON.stringify(['records','credit_events'].map(table=>f.db.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));const before=snapshot();
 const path=action==='decide'?'/admin/meetups/cases/30/decide':'/admin/appeals/40/review',body=action==='decide'?{decision:'UPHELD',penaltyType:'MISMATCH',reason:'隔离当事人不能裁决本人的预约'}:{status:'APPROVED',reviewComment:'隔离当事人不能复核本人的预约'};
 await assert.rejects(()=>adminRoutes({...f.ctx,user:{id:3,roles:['ADMIN']},path,body}),e=>e.status===403);assert.equal(snapshot(),before);
});


for(const action of ['approve','reject'])test(`当事管理员不能处理本人退款: ${action}`,async t=>{
 const f=await fixture(t);f.insert(21,'order','COMPLETED',{paymentVerified:true,alipayTradeNo:'ISOLATED',actualAmount:10});f.insert(50,'refund','PENDING',{tradeType:'ORDER',tradeId:21,refundNo:'REF-ISOLATED',refundAmount:10});
 const before=JSON.stringify(f.db.db.prepare('SELECT * FROM records ORDER BY id').all());
 await assert.rejects(()=>adminRoutes({...f.ctx,user:{id:2,roles:['ADMIN']},path:`/admin/refunds/REF-ISOLATED/${action}`,method:'PUT',body:{reason:'隔离交易退款不能由当事人自行裁决'}}),e=>e.status===403);
 assert.equal(JSON.stringify(f.db.db.prepare('SELECT * FROM records ORDER BY id').all()),before);
});
for(const state of ['PROCESSING','UPHELD','REJECTED'])test(`升级仲裁不能重开已认领或结案的纠纷: ${state}`,async t=>{
 const f=await fixture(t);f.insert(31,'dispute',state,{tradeType:'MEETUP',tradeId:20});const before=JSON.stringify(f.db.db.prepare('SELECT * FROM records WHERE id=31').get());
 await assert.rejects(()=>commerceRoutes({...f.ctx,user:{id:2,roles:['USER']},path:'/disputes/31/escalate',body:{}}),e=>e.status===409);assert.equal(JSON.stringify(f.db.db.prepare('SELECT * FROM records WHERE id=31').get()),before);
});
test('申诉与交易暂停状态在同一事务写入，不留下未暂停的孤立申诉',async t=>{
 const f=await fixture(t);f.upheld();f.db.db.exec("CREATE TRIGGER fail_appeal_pause BEFORE UPDATE ON records WHEN NEW.id=20 BEGIN SELECT RAISE(ABORT,'isolated write failure'); END");
 await assert.rejects(()=>commerceRoutes({...f.ctx,user:{id:3,roles:['USER']},path:'/appeals',body:{targetId:30,targetType:'MEETUP_CASE_DECISION',reason:'隔离交易模拟暂停状态写入故障'}}));
 assert.equal(f.db.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='appeal'").get().n,0);assert.equal(JSON.parse(f.db.db.prepare('SELECT body FROM records WHERE id=20').get().body).pendingCaseCount,0);
});


test('当事管理员不能受理本案凭证',async t=>{
 const f=await fixture(t);f.insert(30,'case','PENDING',{tradeType:'MEETUP',tradeId:20,attachments:[{fileUrl:'/isolated.jpg'}]});const before=JSON.stringify(f.db.db.prepare('SELECT * FROM records WHERE id=30').get());
 await assert.rejects(()=>adminRoutes({...f.ctx,user:{id:2,roles:['ADMIN']},path:'/admin/meetups/evidence/30-1/review',body:{validity:'VALID',reason:'隔离当事人不得受理本人案件的证据'}}),e=>e.status===403);assert.equal(JSON.stringify(f.db.db.prepare('SELECT * FROM records WHERE id=30').get()),before);
});
test('原裁决已变更时申诉创建回滚，不能复核旧结论',async t=>{
 const f=await fixture(t);f.upheld();const batch=f.db.batch.bind(f.db);let changed=false;
 t.mock.method(f.db,'batch',async statements=>{if(!changed){changed=true;f.db.db.prepare("UPDATE records SET revision=revision+1,state='OVERTURNED' WHERE id=30").run();}return batch(statements);});
 await assert.rejects(()=>commerceRoutes({...f.ctx,user:{id:3,roles:['USER']},path:'/appeals',body:{targetId:30,targetType:'MEETUP_CASE_DECISION',reason:'隔离裁决变更与申诉提交竞态'}}));assert.equal(f.db.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='appeal'").get().n,0);assert.equal(JSON.parse(f.db.db.prepare('SELECT body FROM records WHERE id=20').get().body).pendingCaseCount,0);
});


test('管理员不能代替交易当事人提出申诉',async t=>{
 const f=await fixture(t);f.upheld();await assert.rejects(()=>commerceRoutes({...f.ctx,path:'/appeals',body:{targetId:30,targetType:'MEETUP_CASE_DECISION',reason:'隔离管理员不能代替当事人提出申诉'}}),e=>e.status===403);assert.equal(f.db.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='appeal'").get().n,0);
});
test('提交前已有同人待处理申诉时事务内再次拒绝重复，保留原申诉',async t=>{
 const f=await fixture(t);f.upheld();const batch=f.db.batch.bind(f.db);let inserted=false;
 t.mock.method(f.db,'batch',async statements=>{if(!inserted){inserted=true;f.insert(40,'appeal','PENDING',{targetType:'case',targetId:30,tradeType:'MEETUP',tradeId:20},3,2);}return batch(statements);});
 await assert.rejects(()=>commerceRoutes({...f.ctx,user:{id:3,roles:['USER']},path:'/appeals',body:{targetId:30,targetType:'MEETUP_CASE_DECISION',reason:'隔离并发申诉不能重复提交'}}));assert.equal(f.db.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='appeal'").get().n,1);assert.equal(JSON.parse(f.db.db.prepare('SELECT body FROM records WHERE id=20').get().body).pendingCaseCount,0);
});


test('管理员不能代替买卖双方发布交易评价',async t=>{
 const f=await fixture(t);f.insert(21,'meetup','COMPLETED',{completedAt:new Date().toISOString(),buyerConfirmed:true,sellerConfirmed:true,pendingCaseCount:0});const before=JSON.stringify(f.db.db.prepare('SELECT * FROM records WHERE id=21').get());
 await assert.rejects(()=>commerceRoutes({...f.ctx,path:'/meetups/21/reviews',body:{rating:1,content:'隔离管理员不能代替交易双方发表评价'}}),e=>e.status===403);assert.equal(f.db.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='review'").get().n,0);assert.equal(JSON.stringify(f.db.db.prepare('SELECT * FROM records WHERE id=21').get()),before);
});


test('预约详情与后台返回申诉实时状态，读取不改写原裁决',async t=>{
 const f=await fixture(t);f.upheld();f.openAppeal();const before=f.db.db.prepare('SELECT body,revision FROM records WHERE id=30').get();
 let trade=await commerceRoutes({...f.ctx,path:'/meetups/20',method:'GET',user:{id:2,roles:['USER']}});assert.equal(trade.cases[0].appealStatus,'PENDING');assert.equal(trade.cases[0].appealReason,'独立补充真实凭证申请复核');
 const detail=await adminRoutes({...f.ctx,path:'/admin/meetups/cases/30',method:'GET'});assert.equal(detail.appealStatus,'PENDING');assert.deepEqual(f.db.db.prepare('SELECT body,revision FROM records WHERE id=30').get(),before);
 await f.appeal();trade=await commerceRoutes({...f.ctx,path:'/meetups/20',method:'GET',user:{id:2,roles:['USER']}});assert.equal(trade.cases[0].appealStatus,'OVERTURNED');assert.equal(trade.cases[0].decision,undefined);assert.match(trade.cases[0].appealNote,/撤销/);
});
test('旧改判记录无需补写历史数据即可显示撤销状态',async t=>{
 const f=await fixture(t);f.insert(30,'case','OVERTURNED',{tradeType:'MEETUP',tradeId:20,decision:'UPHELD',appealResult:'OVERTURNED'});const trade=await commerceRoutes({...f.ctx,path:'/meetups/20',method:'GET',user:{id:2,roles:['USER']}});assert.equal(trade.cases[0].appealStatus,'OVERTURNED');assert.equal(trade.cases[0].decision,'UPHELD');
});
test('不同参与方申诉中，新的驳回不能掩盖另一条待复核记录',async t=>{
 const f=await fixture(t);f.upheld();f.openAppeal();f.insert(41,'appeal','REJECTED',{tradeType:'MEETUP',tradeId:20,targetType:'case',targetId:30,reviewComment:'隔离另一参与方的申诉已驳回'},3,2);
 const detail=await adminRoutes({...f.ctx,path:'/admin/meetups/cases/30',method:'GET'});assert.equal(detail.appealStatus,'PENDING');assert.equal(detail.pendingAppealCount,1);
});
test('我的申诉按目标类型与编号分页过滤，并使用前端统一目标枚举',async t=>{
 const f=await fixture(t);f.upheld();f.openAppeal();f.insert(41,'appeal','PENDING',{tradeType:'ORDER',tradeId:21,targetType:'dispute',targetId:31});
 const p=new URLSearchParams({targetType:'MEETUP_CASE_DECISION',targetId:'30',size:'1'});const r=await commerceRoutes({...f.ctx,user:{id:2,roles:['USER']},path:'/appeals/my',method:'GET',params:p});assert.equal(r.totalElements,1);assert.equal(r.content[0].targetType,'MEETUP_CASE_DECISION');assert.equal(r.content[0].targetId,30);
});
test('预约详情隐藏评价正文且不展示已作废评价，保留真实评价方身份',async t=>{
 const f=await fixture(t);f.insert(60,'review','HIDDEN',{tradeType:'MEETUP',tradeId:20,rating:1,content:'隔离已隐藏原文不可继续显示'},2,3);
 let trade=await commerceRoutes({...f.ctx,path:'/meetups/20',method:'GET',user:{id:2,roles:['USER']}});assert.equal(trade.reviews.length,1);assert.equal(trade.reviews[0].reviewerRole,'BUYER');assert.notEqual(trade.reviews[0].content,'隔离已隐藏原文不可继续显示');
 f.db.db.prepare("UPDATE records SET state='VOIDED' WHERE id=60").run();trade=await commerceRoutes({...f.ctx,path:'/meetups/20',method:'GET',user:{id:2,roles:['USER']}});assert.equal(trade.reviews.length,0);
});

test('并发复核同一申诉仅记一次结果，重复结算不会增加信用',async t=>{
 const f=await fixture(t)
 await f.rewards();f.upheld();f.openAppeal()
 f.db.db.prepare("UPDATE credit_events SET state='REVOKED'").run()
 const decisions=await Promise.allSettled(Array.from({length:8},()=>f.appeal()))
 assert.equal(decisions.filter(r=>r.status==='fulfilled').length,1)
 assert.equal(f.db.db.prepare("SELECT state FROM records WHERE id=40").get().state,'APPROVED')
 assert.equal(await settle(f.db),2)
 const score=(await creditAccount(f.db,2)).bayesianScore
 assert.equal(await settle(f.db),0)
 assert.equal((await creditAccount(f.db,2)).bayesianScore,score)
})
