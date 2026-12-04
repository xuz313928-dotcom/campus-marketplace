import fs from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {SQLiteD1} from './sqlite-d1.mjs';
import {create,parse} from '../src/db.mjs';
import {assess,riskRoutes} from '../src/risk.mjs';
import {creditAccount} from '../src/credit.mjs';
import {loadRiskDataset,prepareDataset} from '../src/risk-model.mjs';

async function setup(t){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());const stamp=new Date().toISOString();
 for(const id of [1,2,3,4])db.db.prepare('INSERT INTO users(id,username,email,password_hash,profile,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(id,'isolated'+id,id+'@example.test','ISOLATED',JSON.stringify(id===3?{qaCohort:'ISOLATED_ACCEPTANCE'}:{}),stamp,stamp);
 const ctx={db,env:{},request:new Request('https://test.invalid'),user:{id:4,roles:['USER']},params:new URLSearchParams()};
 async function trade(buyer,seller,status='COMPLETED',price=20){const g=await create(db,'goods',{price,categoryId:10,condition:'LIGHTLY_USED'},{ownerId:seller,title:'隔离验证商品',state:'APPROVED'});const tr=await create(db,'order',{completedAt:stamp,actualAmount:price,buyerConfirmed:true,sellerConfirmed:true},{ownerId:buyer,peerId:seller,goodsId:g.id,state:'PENDING_PAYMENT'});db.db.prepare('UPDATE records SET state=? WHERE id=?').run(status,tr.id);return tr;}
 return{db,ctx,trade,stamp};
}

test('acceptance cancellations never create a real seller cancellation warning',async t=>{
 const {db,ctx,trade}=await setup(t);await trade(2,3,'CANCELLED');await trade(4,2);
 const goods=await create(db,'goods',{price:20},{ownerId:2,state:'APPROVED'});const r=await assess(ctx,goods.id,false);
 assert.equal(r.features.cancelRate30d,0);assert.equal(r.sampleCounts.trades30d,1);assert.equal(r.ruleHits.some(x=>x.feature==='cancelRate30d'),false);
});
test('test positive and negative events cannot move a real account reputation',async t=>{
 const {db,trade,stamp}=await setup(t);const qa=await trade(2,3),real=await trade(4,2);
 const insert=db.db.prepare("INSERT INTO credit_events(user_id,opponent_id,trade_type,trade_id,kind,state,completed_at,mature_at,month,reason,created_at) VALUES(2,?,'ONLINE',?,?,'SETTLED',?,?,?,'隔离验证',?)");
 insert.run(3,qa.id,'BREACH',stamp,stamp,stamp.slice(0,7),stamp);insert.run(3,qa.id,'FULFILLMENT',stamp,stamp,stamp.slice(0,7),stamp);insert.run(4,real.id,'FULFILLMENT',stamp,stamp,stamp.slice(0,7),stamp);
 const credit=await creditAccount(db,2);assert.equal(credit.settledBreachCount,0);assert.equal(credit.settledFulfillmentCount,1);assert.ok(credit.bayesianScore>66.6);
});
test('test buyers cannot contaminate market price references even with real seller IDs',async t=>{
 const {db,ctx,trade}=await setup(t);for(let i=0;i<3;i++)await trade(3,4,'COMPLETED',200);
 const goods=await create(db,'goods',{price:20,categoryId:10,condition:'LIGHTLY_USED'},{ownerId:2,state:'APPROVED'});const r=await assess(ctx,goods.id,false);assert.equal(r.priceReference.sampleCount,0);assert.equal(r.features.priceDeviation,null);
});
test('an old snapshot from a subsequently identified test account cannot become an independent label',async t=>{
 const {db,ctx}=await setup(t),goods=await create(db,'goods',{price:20},{ownerId:3,state:'APPROVED'});const r=await assess({...ctx,user:{id:2,roles:['USER']}},goods.id);
 const b=parse((await db.prepare('SELECT * FROM records WHERE id=?').bind(r.assessmentId).first()).body);delete b.datasetOrigin;b.independentLabel=0;b.reviewedBy=1;b.reviewedAt=new Date().toISOString();b.reviewNote='隔离验证：历史记录不得因旧标记缺失而计入真实训练';
 db.db.prepare('UPDATE records SET body=? WHERE id=?').run(JSON.stringify(b),r.assessmentId);
 assert.equal(prepareDataset(await loadRiskDataset(ctx)).data.length,0);
});
