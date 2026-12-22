// All paid and refund fixtures stay in isolated memory; no channel transactions are fabricated online.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { SQLiteD1 } from "./sqlite-d1.mjs";
import { create } from "../src/db.mjs";
import { adminRoutes } from "../src/admin.mjs";
import { commerceRoutes } from "../src/commerce.mjs";
import { paymentRoutes } from "../src/payment.mjs";
async function fixture(t) {
  const db = new SQLiteD1(await fs.readFile(new URL("../schema.sql", import.meta.url), "utf8"));
  t.after(() => db.close());
  const stamp = (/* @__PURE__ */ new Date()).toISOString();
  for (let n = 1; n <= 4; n++) db.db.prepare("INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)").run(n, "refundFixture" + n, "refund" + n + "@example.test", "ISOLATED", stamp, stamp);
  const goods = await create(db, "goods", { price: 1 }, { ownerId: 3, title: "隔离退款验证", state: "APPROVED" }), trade = await create(db, "order", { orderNo: "ISOLATED-REFUND", actualAmount: 1, paymentVerified: true, alipayTradeNo: "ISOLATED-CHANNEL", deliveryMethod: "SELF_PICKUP", pendingCaseCount: 0 }, { ownerId: 2, peerId: 3, goodsId: goods.id, title: goods.title, state: "PAID" });
  const ctx = { db, env: {}, user: { id: 1, roles: ["ADMIN"] }, method: "POST", params: new URLSearchParams(), body: {} };
  return { db, ctx, trade };
}
test("partial arbitration rejects fractional cents before creating refund or contacting channel", async (t) => {
  const { db, ctx, trade } = await fixture(t), dispute = await create(db, "dispute", { tradeId: trade.id, tradeType: "ORDER", arbitratorId: 1 }, { ownerId: 2, peerId: 3, goodsId: trade.goods_id, title: trade.title, state: "PROCESSING" });
  await assert.rejects(() => adminRoutes({ ...ctx, path: "/admin/disputes/" + dispute.id + "/arbitrate", body: { result: "PARTIAL_REFUND", refundAmount: 1e-3, reason: "隔离测试：退款金额不能带有不足一分钱的精度" } }), (e) => e.status === 400);
  assert.equal(db.db.prepare("SELECT count(*) n FROM records WHERE kind='refund'").get().n, 0);
});
for (const state of ["REFUNDED", "EXECUTING", "REJECTED"]) test("refund rejection cannot overwrite " + state + " record or decrement another pending case", async (t) => {
  const { db, ctx, trade } = await fixture(t);
  const refund = await create(db, "refund", { tradeId: trade.id, refundNo: "ISOLATED-REF", refundAmount: 1, channelVerified: state === "REFUNDED" }, { ownerId: 2, peerId: 3, state });
  const current = JSON.parse(db.db.prepare("SELECT body FROM records WHERE id=?").get(trade.id).body);
  db.db.prepare("UPDATE records SET body=? WHERE id=?").run(JSON.stringify({ ...current, pendingCaseCount: 1 }), trade.id);
  await assert.rejects(() => adminRoutes({ ...ctx, path: "/admin/refunds/ISOLATED-REF/reject", method: "PUT", body: { reason: "隔离测试不能把已经执行或结束的退款改成拒绝" } }), (e) => e.status === 409);
  assert.equal(db.db.prepare("SELECT state FROM records WHERE id=?").get(refund.id).state, state);
  assert.equal(JSON.parse(db.db.prepare("SELECT body FROM records WHERE id=?").get(trade.id).body).pendingCaseCount, 1);
});
test("completing an order after a channel-verified partial refund does not start unfinishable credit observation", async (t) => {
  const { db, ctx, trade } = await fixture(t);
  await create(db, "refund", { tradeId: trade.id, refundNo: "ISOLATED-PARTIAL", refundAmount: 0.1, channelVerified: true }, { ownerId: 2, peerId: 3, state: "REFUNDED" });
  const result = await commerceRoutes({ ...ctx, user: { id: 2, roles: ["USER"] }, path: "/orders/ISOLATED-REFUND/confirm-receipt" });
  assert.equal(result.status, "COMPLETED");
  assert.equal(result.creditStatus, "REVOKED");
  assert.equal(db.db.prepare("SELECT count(*) n FROM credit_events WHERE kind='FULFILLMENT' AND state='REVOKED'").get().n, 2);
});
test("refund rejection rolls back its state if clearing the order pending count fails", async (t) => {
  const { db, ctx, trade } = await fixture(t), refund = await create(db, "refund", { tradeId: trade.id, refundNo: "ISOLATED-ATOMIC" }, { ownerId: 2, peerId: 3, state: "PENDING" });
  db.db.prepare("CREATE TRIGGER isolated_order_failure BEFORE UPDATE ON records WHEN NEW.kind='order' BEGIN SELECT RAISE(ABORT,'ISOLATED_ORDER_FAILURE'); END").run();
  await assert.rejects(() => adminRoutes({ ...ctx, path: "/admin/refunds/ISOLATED-ATOMIC/reject", method: "PUT", body: { reason: "隔离故障注入：更新订单失败时退款驳回必须回滚" } }));
  assert.equal(db.db.prepare("SELECT state FROM records WHERE id=?").get(refund.id).state, "PENDING");
});
const paymentKeys = crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
async function paymentFixture(t, total = "1.00", fields = {}) {
  const f = await fixture(t), keys = await paymentKeys;
  f.db.db.prepare("UPDATE records SET state='PENDING_PAYMENT' WHERE id=?").run(f.trade.id);
  const body = JSON.parse(f.db.db.prepare("SELECT body FROM records WHERE id=?").get(f.trade.id).body);
  body.paymentExpireAt = new Date(Date.now()+1800000).toISOString();
  delete body.paymentVerified;
  delete body.alipayTradeNo;
  f.db.db.prepare("UPDATE records SET body=? WHERE id=?").run(JSON.stringify(body), f.trade.id);
  const values = { app_id: "ISOLATED-APP", seller_id: "ISOLATED-SELLER", out_trade_no: "ISOLATED-REFUND", trade_no: "ISOLATED-CHANNEL", trade_status: "TRADE_SUCCESS", total_amount: total, ...fields };
  const canonical = Object.keys(values).sort().map((k) => k + "=" + values[k]).join("&");
  values.sign_type = "RSA2";
  values.sign = Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(canonical))).toString("base64");
  const config = { appId: values.app_id, sellerId: values.seller_id, privateKey: Buffer.from(await crypto.subtle.exportKey("pkcs8", keys.privateKey)).toString("base64"), publicKey: Buffer.from(await crypto.subtle.exportKey("spki", keys.publicKey)).toString("base64") };
  return { ...f, config, values, pay: () => paymentRoutes({ ...f.ctx, user: null, path: "/payment/alipay/notify", rawBody: new URLSearchParams(values).toString(), env: { ALIPAY_CONFIG: JSON.stringify(config) } }) };
}
test("late verified notification after query preserves the first source and only records delivery once", async t => {
  const {db,trade,pay}=await paymentFixture(t);
  const row = () => db.db.prepare("SELECT state,revision,body FROM records WHERE id=?").get(trade.id);
  const paid = {...JSON.parse(row().body), paymentVerified:true, alipayTradeNo:'ISOLATED-CHANNEL'};
  db.db.prepare("UPDATE records SET state='REFUNDED',body=? WHERE id=?").run(JSON.stringify(paid),trade.id);
  await create(db,'paymentLog',{orderNo:paid.orderNo,tradeNo:paid.alipayTradeNo,verified:true,amount:1,source:'QUERY'}, {state:'VERIFIED',goodsId:trade.goods_id});
  const original = row();
  const logs = () => db.db.prepare("SELECT body,revision FROM records WHERE kind='paymentLog'").all();
  assert.equal(await (await pay()).text(),'success');
  const first = logs(), journal = JSON.parse(first[0].body);
  assert.equal(first.length,1);
  assert.equal(journal.source,'QUERY');
  assert.ok(Number.isFinite(Date.parse(journal.notificationVerifiedAt)));
  assert.equal(await (await pay()).text(),'success');
  assert.deepEqual(logs(),first);
  assert.deepEqual(row(),original);
  assert.equal(db.db.prepare('SELECT count(*) n FROM credit_events').get().n,0);
});
test("verified payment and payment journal commit atomically when journal persistence fails", async (t) => {
  const { db, trade, pay } = await paymentFixture(t);
  db.db.prepare("CREATE TRIGGER isolated_journal_failure BEFORE INSERT ON records WHEN NEW.kind='paymentLog' BEGIN SELECT RAISE(ABORT,'ISOLATED_JOURNAL_FAILURE'); END").run();
  await assert.rejects(pay);
  assert.equal(db.db.prepare("SELECT state FROM records WHERE id=?").get(trade.id).state, "PENDING_PAYMENT");
});
test("duplicate genuine-signature notifications create only one payment journal", async (t) => {
  const { db, trade, pay } = await paymentFixture(t);
  assert.equal((await pay()).status, 200);
  const journal=()=>db.db.prepare("SELECT body, revision FROM records WHERE kind='paymentLog'").get();
  const first=journal();
  assert.ok(Number.isFinite(Date.parse(JSON.parse(first.body).notificationVerifiedAt)));
  assert.equal((await pay()).status, 200);
  assert.deepEqual(journal(),first);
  assert.equal(db.db.prepare("SELECT state FROM records WHERE id=?").get(trade.id).state, "PAID");
  assert.equal(db.db.prepare("SELECT count(*) n FROM records WHERE kind='paymentLog'").get().n, 1);
});
test("validly signed notification for a different amount cannot pay the order", async (t) => {
  const { db, trade, pay } = await paymentFixture(t, "9.99");
  await assert.rejects(pay, (e) => e.status === 400);
  assert.equal(db.db.prepare("SELECT state FROM records WHERE id=?").get(trade.id).state, "PENDING_PAYMENT");
});


// Signed channel responses verify prior full-refund reconciliation without trusting a closed unpaid order.
async function closedRefundFixture(t, options={}) {
  const f=await fixture(t),keys=await paymentKeys;
  const body=JSON.parse(f.trade.body);body.paymentTime=new Date().toISOString();f.db.db.prepare('UPDATE records SET body=? WHERE id=?').run(JSON.stringify(body),f.trade.id);
  const refund=await create(f.db,'refund',{tradeId:f.trade.id,refundNo:'ISOLATED-CLOSED',refundAmount:options.amount??1},{ownerId:2,peerId:3,goodsId:f.trade.goods_id,state:options.state||'PENDING'});
  const key=await crypto.subtle.exportKey('pkcs8',keys.privateKey),publicKey=await crypto.subtle.exportKey('spki',keys.publicKey);
  const env={ALIPAY_CONFIG:JSON.stringify({appId:'ISOLATED-APP',sellerId:'ISOLATED-SELLER',privateKey:Buffer.from(key).toString('base64'),publicKey:Buffer.from(publicKey).toString('base64')})};
  const requests=[],realFetch=globalThis.fetch;t.after(()=>{globalThis.fetch=realFetch});
  globalThis.fetch=async(url,init)=>{assert.equal(String(url),'https://openapi-sandbox.dl.alipaydev.com/gateway.do');const params=new URLSearchParams(init.body),method=params.get('method'),biz=JSON.parse(params.get('biz_content'));requests.push({method,biz});
    if(options.lostResponse&&method==='alipay.trade.refund')throw new DOMException('timeout','TimeoutError')
    const value=method==='alipay.trade.refund'?(options.refundResponse??{code:'40004',sub_code:'ACQ.TRADE_HAS_CLOSE'}):{code:'10000',out_trade_no:'ISOLATED-REFUND',trade_no:'ISOLATED-CHANNEL',total_amount:'1.00',trade_status:'TRADE_CLOSED',...options.query};
    if(options.firstQueryFailure && requests.length===1 && method.endsWith('.query')){
      if(options.firstQueryFailure==='gateway')return new Response('',{status:504})
      Object.assign(value,{code:'20000',sub_code:'aop.ACQ.SYSTEM_ERROR'})
    }
    if(options.interruptBody&&method==='alipay.trade.refund')return {ok:true,status:200,text:async()=>{throw new Error('interrupted response')}}
    const raw=JSON.stringify(value),signature=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(raw))).toString('base64');
    return new Response(JSON.stringify({[method.replaceAll('.','_')+'_response']:value,sign:options.badQuerySignature&&method.endsWith('.query')?'invalid':signature}));
  };
  return{...f,env,refund,requests,reconcile:()=>import('../src/payment.mjs').then(({reconcilePayments})=>reconcilePayments({...env,DB:f.db})),refundNow:()=>import('../src/payment.mjs').then(({refundPayment})=>refundPayment({...f.ctx,env},refund))};
}
test('verified paid trade closed by a prior full refund is reconciled and revokes positive credit',async t=>{
 const f=await closedRefundFixture(t);for(const user of[2,3])f.db.db.prepare("INSERT INTO credit_events(user_id,opponent_id,trade_type,trade_id,kind,state,completed_at,mature_at,month,reason,created_at) VALUES(?,?, 'ORDER',?,'FULFILLMENT','PENDING',?,?,?,?,?)").run(user,user===2?3:2,f.trade.id,new Date().toISOString(),new Date().toISOString(),'2026-12','isolated',new Date().toISOString());
 const r=await f.refundNow();assert.equal(r.status,'REFUNDED');assert.equal(r.channelResolution,'PRIOR_FULL_REFUND');assert.equal(r.refundRequestSucceeded,false);assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.trade.id).state,'REFUNDED');assert.equal(f.db.db.prepare("SELECT count(*) n FROM credit_events WHERE state='REVOKED'").get().n,2);assert.deepEqual(f.requests.map(x=>x.method),['alipay.trade.refund','alipay.trade.query']);
});
for(const [name,query]of [['waiting',{trade_status:'WAIT_BUYER_PAY'}],['still paid',{trade_status:'TRADE_SUCCESS'}],['different trade',{trade_no:'OTHER'}],['different order',{out_trade_no:'OTHER'}],['different amount',{total_amount:'2.00'}],['different seller',{seller_id:'OTHER'}]])test('closed refund recovery rejects '+name,async t=>{const f=await closedRefundFixture(t,{query});await assert.rejects(f.refundNow,e=>e.status===502);assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.trade.id).state,'PAID');});
test('closed refund recovery rejects an invalid signed query',async t=>{const f=await closedRefundFixture(t,{badQuerySignature:true});await assert.rejects(f.refundNow,e=>e.status===502);assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.trade.id).state,'PAID');});
test('a partial refund cannot claim a prior full refund',async t=>{const f=await closedRefundFixture(t,{amount:.1});await assert.rejects(f.refundNow,e=>e.status===502);assert.equal(f.requests.length,1);});
test('an unpaid order cannot use closed-trade reconciliation',async t=>{const f=await closedRefundFixture(t);const b=JSON.parse(f.db.db.prepare('SELECT body FROM records WHERE id=?').get(f.trade.id).body);delete b.paymentVerified;f.db.db.prepare("UPDATE records SET state='PENDING_PAYMENT',body=? WHERE id=?").run(JSON.stringify(b),f.trade.id);await assert.rejects(f.refundNow,e=>e.status===409);assert.equal(f.requests.length,0);});
test('a prior recorded refund cannot be counted again under another request',async t=>{const f=await closedRefundFixture(t);await create(f.db,'refund',{tradeId:f.trade.id,refundNo:'ISOLATED-OTHER',refundAmount:.1,channelVerified:true},{state:'REFUNDED'});await assert.rejects(f.refundNow,e=>e.status===502);assert.equal(f.requests.length,1);});

test('missing original payment time cannot establish a prior full refund',async t=>{const f=await closedRefundFixture(t);const b=JSON.parse(f.db.db.prepare('SELECT body FROM records WHERE id=?').get(f.trade.id).body);delete b.paymentTime;f.db.db.prepare('UPDATE records SET body=? WHERE id=?').run(JSON.stringify(b),f.trade.id);await assert.rejects(f.refundNow,e=>e.status===502);assert.equal(f.requests.length,1);});


test('refund application exposes progress on the order and consistent searchable statuses', async t => {
 const {db,ctx,trade}=await fixture(t),buyer={...ctx,user:{id:2,roles:['USER']}};
 const applied=await commerceRoutes({...buyer,path:'/orders/ISOLATED-REFUND/refunds',body:{note:'隔离页面验收，退款进度应在订单持续展示'}});
 assert.equal(applied.status,'APPLIED');
 const detail=await commerceRoutes({...buyer,path:'/orders/ISOLATED-REFUND',method:'GET'});
 assert.deepEqual(detail.latestRefund,{refundNo:applied.refundNo,status:'APPLIED'});
 for(const admin of [false,true]){
  const result=await (admin?adminRoutes:commerceRoutes)({...admin?ctx:buyer,path:admin?'/admin/refunds':'/refunds',method:'GET',params:new URLSearchParams({status:'APPLIED',keyword:'ISOLATED-REFUND'})});
  assert.equal(result.totalElements,1);assert.equal(result.content[0].status,'APPLIED');
  assert.equal((await (admin?adminRoutes:commerceRoutes)({...admin?ctx:buyer,path:admin?'/admin/refunds':'/refunds',method:'GET',params:new URLSearchParams({keyword:'NO-MATCH'})})).totalElements,0);
 }
 db.db.prepare("UPDATE records SET state='EXECUTING' WHERE id=?").run(applied.id);
 const processing=await adminRoutes({...ctx,path:'/admin/refunds/'+applied.refundNo,method:'GET'});
 assert.equal(processing.status,'PROCESSING');
 assert.equal((await adminRoutes({...ctx,path:'/admin/refunds',method:'GET',params:new URLSearchParams({status:'PROCESSING'})})).totalElements,1);
});

test('order dispute query filters before pagination and legacy cases retain their order identity',async t=>{
 const {db,ctx,trade}=await fixture(t);
 const old=await create(db,'dispute',{tradeId:999,tradeType:'ORDER',orderId:999,description:'其他订单纠纷'}, {ownerId:2,peerId:3,state:'PENDING'});
 const buyer={...ctx,user:{id:2,roles:['USER']},method:'GET',path:'/disputes',params:new URLSearchParams({orderId:String(trade.id),size:'1'})};
 assert.equal((await commerceRoutes(buyer)).totalElements,0);
 const current=await create(db,'dispute',{tradeId:trade.id,tradeType:'ORDER',description:'历史案件仍可正确关联原订单'}, {ownerId:2,peerId:3,state:'PENDING'});
 const found=await commerceRoutes(buyer);assert.equal(found.totalElements,1);assert.equal(found.content[0].id,current.id);assert.equal(found.content[0].orderId,trade.id);assert.ok(found.content[0].descriptionSummary);
 await assert.rejects(()=>commerceRoutes({...buyer,user:{id:1,roles:['USER']}}),e=>e.status===403);
});
test('a channel-refunded order still permits responsibility dispute within after-sales window',async t=>{
 const {db,ctx,trade}=await fixture(t);db.db.prepare("UPDATE records SET state='REFUNDED' WHERE id=?").run(trade.id);
 const id=await commerceRoutes({...ctx,user:{id:2,roles:['USER']},path:'/disputes',body:{orderId:trade.id,disputeType:'OTHER',description:'隔离测试，退款已经完成后仍然可以请求核实履约责任'}});
 assert.ok(id);assert.equal(db.db.prepare('SELECT state FROM records WHERE id=?').get(trade.id).state,'REFUNDED');
});

test('Pages payment returns to the same trusted site and keeps the independent callback', async t => {
  const {ctx, config, db} = await paymentFixture(t);
  const env = {DB:db, ALIPAY_CONFIG:JSON.stringify(config), PUBLIC_ORIGIN:'https://market.example.test', ALIPAY_NOTIFY_URL:'https://notify.example.test/api/payment/alipay/notify'};
  const pages = 'https://campus-market-xuz313928.pages.dev';
  for (const [origin, expected] of [[pages, pages], [pages+'.invalid', env.PUBLIC_ORIGIN]]) {
    const request = new Request(origin+'/api/orders/ISOLATED-REFUND/pay', {method:'POST'});
    const {paymentUrl} = await paymentRoutes({...ctx, env, request, user:{id:2}, path:'/orders/ISOLATED-REFUND/pay'});
    const params = new URL(paymentUrl).searchParams;
    assert.equal(params.get('notify_url'), env.ALIPAY_NOTIFY_URL);
    assert.equal(params.get('return_url'), expected+'/#/pages/orders/detail?orderNo=ISOLATED-REFUND&paymentReturn=1');
  }
});

test("return URL requests a verified sync and scheduled reconciliation records a missed callback just once", async t => {
  const {db, ctx, trade, config} = await paymentFixture(t);
  const env = {DB:db, ALIPAY_CONFIG: JSON.stringify(config), PUBLIC_ORIGIN: 'https://market.example.test'};
  const {reconcilePayments} = await import('../src/payment.mjs');
  const original = globalThis.fetch, keys = await paymentKeys;
  t.after(() => { globalThis.fetch = original; });
  let attempts = 0;
  globalThis.fetch = async (url, init) => {
    assert.equal(init.body.get('method'), 'alipay.trade.query');
    const orderNo = JSON.parse(init.body.get('biz_content')).out_trade_no;
    assert.equal(orderNo, 'ISOLATED-REFUND');
    if (++attempts === 1) throw new Error('network unavailable');
    const raw = JSON.stringify({code:'10000', out_trade_no:orderNo, trade_no:'ISOLATED-CHANNEL', total_amount:'1.00', trade_status:'TRADE_SUCCESS'});
    const sign = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(raw))).toString('base64');
    return Response.json({alipay_trade_query_response:JSON.parse(raw), sign});
  };
  const payment = await paymentRoutes({...ctx, env, user:{id:2}, path:'/orders/ISOLATED-REFUND/pay'});
  assert.equal(new URL(payment.paymentUrl).searchParams.get('notify_url'),env.PUBLIC_ORIGIN+'/api/payment/alipay/notify');
  const back = new URL(payment.paymentUrl).searchParams.get('return_url');
  assert.equal(back, env.PUBLIC_ORIGIN + '/#/pages/orders/detail?orderNo=ISOLATED-REFUND&paymentReturn=1');
  const status = () => db.db.prepare("SELECT state FROM records WHERE id=?").get(trade.id).state;
  await reconcilePayments(env);
  assert.equal(status(), 'PENDING_PAYMENT');
  await reconcilePayments(env);
  assert.equal(status(), 'PAID');
  await reconcilePayments(env);
  assert.equal(attempts, 2);
  assert.equal(db.db.prepare("SELECT count(*) n FROM records WHERE kind='paymentLog'").get().n, 1);
});

const partialQuery={refund_status:'REFUND_SUCCESS',refund_amount:'0.01',out_request_no:'ISOLATED-CLOSED',trade_status:'TRADE_SUCCESS'}
const emptyReceipt={out_trade_no:undefined,trade_no:undefined,total_amount:undefined,trade_status:undefined}
function decideRefund(f,body){
 return adminRoutes({...f.ctx,env:f.env,path:'/admin/refunds/ISOLATED-CLOSED/approve',method:'PUT',body})
}
test('checking an unsubmitted request cannot approve it',async t=>{
 const f=await closedRefundFixture(t)
 await assert.rejects(()=>decideRefund(f,{operation:'check'}),e=>e.status===409)
 assert.equal(f.requests.length,0)
})
test('checking empty receipts and stale approvals cannot send a refund',async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',query:emptyReceipt})
 const result=await decideRefund(f,{operation:'check'})
 assert.equal(result.status,'PROCESSING')
 assert.equal(result.retryAllowed,true)
 assert.equal(result.revision,f.refund.revision)
 await assert.rejects(()=>decideRefund(f,{}),e=>e.status===409)
 await assert.rejects(()=>decideRefund(f,{operation:'retry',revision:result.revision+1}),e=>e.status===409)
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.fastpay.refund.query'])
})
test('fresh execution blocks manual retry but allows receipt checks',async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',query:emptyReceipt})
 f.db.db.prepare("UPDATE records SET body=json_set(body,'$.executionStartedAt',?) WHERE id=?").run(new Date().toISOString(),f.refund.id)
 assert.equal((await decideRefund(f,{operation:'check'})).retryAllowed,false)
 await assert.rejects(()=>decideRefund(f,{operation:'retry',revision:f.refund.revision}),e=>e.status===409)
 assert.equal(f.requests.length,1)
})
test('a receipt arriving before explicit retry settles without a second refund',async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',amount:0.01,query:partialQuery})
 assert.equal((await decideRefund(f,{operation:'retry',revision:f.refund.revision})).status,'REFUNDED')
 assert.equal((await decideRefund(f,{operation:'check'})).status,'REFUNDED')
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.fastpay.refund.query'])
})
test('manual retry with empty receipt queries first and preserves the original number',async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',amount:0.01,query:emptyReceipt})
 await assert.rejects(()=>decideRefund(f,{operation:'retry',revision:f.refund.revision}),e=>e.status===502)
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.fastpay.refund.query','alipay.trade.refund'])
 assert.ok(f.requests.every(r=>r.biz.out_request_no==='ISOLATED-CLOSED'))
})

test('an interrupted response body triggers receipt lookup without repeating the transfer',async t=>{
 const f=await closedRefundFixture(t,{interruptBody:true,amount:.01,query:partialQuery})
 const result=await decideRefund(f,{operation:'approve'})
 assert.equal(result.status,'REFUNDED')
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.refund','alipay.trade.fastpay.refund.query'])
})
for(const [failure,setup] of [
 ['timeout',{lostResponse:true,query:emptyReceipt}],
 ['gateway system error and empty receipt',{refundResponse:{code:'20000'},query:emptyReceipt}],
 ['gateway system error and failed lookup',{refundResponse:{code:'20000'},query:{code:'20000'}}]
])test('a late signed receipt settles once after '+failure,async t=>{
 const options={...setup,amount:.01}
 const f=await closedRefundFixture(t,options)
 const background=[]
 f.ctx.execution={waitUntil:work=>background.push(work)}
 await assert.rejects(()=>decideRefund(f,{operation:'approve'}),e=>e.status===502)
 assert.equal(background.length,1)
 options.query=partialQuery
 await Promise.all(background)
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.refund.id).state,'REFUNDED')
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.refund','alipay.trade.fastpay.refund.query','alipay.trade.fastpay.refund.query'])
})
test('an interrupted partial refund reconciles the signed original request without another refund',async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',amount:.01,query:partialQuery})
 const result=await f.refundNow()
 assert.equal(result.channelVerified,true)
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.fastpay.refund.query'])
 assert.equal(f.requests[0].biz.out_request_no,f.refund.refundNo??JSON.parse(f.refund.body).refundNo)
 const order=f.db.db.prepare('SELECT state,body FROM records WHERE id=?').get(f.trade.id)
 assert.equal(order.state,'PAID');assert.equal(JSON.parse(order.body).refundedAmount,.01)
})
for(const [key,value] of Object.entries({out_request_no:'OTHER',out_trade_no:'OTHER',trade_no:'OTHER',refund_amount:'0.02',total_amount:'2.00',refund_status:'PROCESSING',code:'20000',signature:'invalid'})){
 test('partial refund reconciliation stays pending on invalid '+key,async t=>{
  const f=await closedRefundFixture(t,{state:'EXECUTING',amount:.01,badQuerySignature:key==='signature',query:{...partialQuery,[key]:value}})
  await assert.rejects(f.refundNow,e=>e.status===502)
  assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.fastpay.refund.query'])
  assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.refund.id).state,'EXECUTING')
 })
}

test('partial refund timeout triggers one signed lookup and no automatic second charge reversal',async t=>{
 const f=await closedRefundFixture(t,{amount:.01,query:partialQuery,lostResponse:true})
 const result=await f.refundNow()
 assert.equal(result.channelVerified,true)
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.refund','alipay.trade.fastpay.refund.query'])
 assert.equal(f.requests[0].biz.out_request_no,f.requests[1].biz.out_request_no)
})

test('20 concurrent buyers and meetup applicants leave one lock and one matching risk snapshot',async t=>{
 const {db,ctx}=await fixture(t),stamp=new Date().toISOString()
 const item=await create(db,'goods',{price:1,images:[]},{ownerId:3,title:'并发验收',state:'APPROVED'})
 const requests=Array.from({length:20},(_,i)=>{
  const id=i+5
  db.db.prepare("INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)").run(id,'test'+id,id+'@example.test','ISOLATED',stamp,stamp)
  return commerceRoutes({...ctx,path:i%2?'/meetups':'/orders',user:{id,roles:['USER']},body:{goodsId:item.id,meetupPlace:'图书馆',meetupTime:new Date(Date.now()+3600000).toISOString()}})
 })
 const results=await Promise.allSettled(requests)
 for(const r of results)if(r.status==='rejected')assert.match(r.reason.message,/trade_locks|GOODS_NOT_AVAILABLE|商品已|商品当前/)
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 const rows=db.db.prepare('SELECT kind,body FROM records WHERE goods_id=?').all(item.id)
 assert.equal(rows.length,2)
 const key=JSON.parse(rows.find(r=>r.kind==='risk').body).captureKey
 assert.ok(key);assert.equal(key,JSON.parse(rows.find(r=>r.kind!=='risk').body).riskSnapshotKey)
 assert.equal(db.db.prepare('SELECT count(*) n FROM trade_locks WHERE goods_id=?').get(item.id).n,1)
})
test('ten identical signed callbacks reading the same unpaid version acknowledge one payment',async t=>{
 const {db,trade,pay}=await paymentFixture(t)
 const original=db.batch.bind(db)
 let arrived=0,release
 const barrier=new Promise(resolve=>{release=resolve})
 db.batch=async statements=>{if(++arrived===10)release();await barrier;return original(statements)}
 const responses=await Promise.allSettled(Array.from({length:10},pay))
 assert.equal(db.db.prepare("SELECT count(*) n FROM records WHERE kind='paymentLog' AND json_extract(body,'$.source')='NOTIFY'").get().n,1)
 assert.equal(db.db.prepare('SELECT state FROM records WHERE id=?').get(trade.id).state,'PAID')
 assert.equal(responses.filter(r=>r.value?.status===200).length,10)
})
async function claimedCase(t){
 const f=await fixture(t)
 const dispute=await create(f.db,'dispute',{tradeId:f.trade.id,tradeType:'ORDER'},{ownerId:2,peerId:3,goodsId:f.trade.goods_id,state:'ESCALATED'})
 const run=(id,action,extra={})=>adminRoutes({...f.ctx,user:{...f.ctx.user,id},path:'/admin/disputes/'+dispute.id+'/'+action,body:{reason:'隔离验收用于验证同一件纠纷的管理员归属和退款金额',...extra}})
 return {...f,dispute,run}
}
test('only one of two simultaneous claimants can arbitrate an assigned dispute',async t=>{
 const {db,dispute,run}=await claimedCase(t)
 const results=await Promise.allSettled([run(1,'claim'),run(4,'claim')])
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 const getCase=()=>db.db.prepare('SELECT state,body FROM records WHERE id=?').get(dispute.id)
 const owner=JSON.parse(getCase().body).arbitratorId
 await assert.rejects(run(owner===1?4:1,'arbitrate',{result:'REJECT'}),e=>e.status===403)
 assert.equal(getCase().state,'PROCESSING')
 await run(owner,'arbitrate',{result:'REJECT'})
 assert.equal(getCase().state,'REJECTED')
})
for(const [label,args] of [['outside party',{responsibleUserId:4,penaltyType:'MISMATCH'}],['invalid penalty',{responsibleUserId:3,penaltyType:'INVALID'}]])test('arbitration rejects '+label+' before starting a refund',async t=>{
 const {db,run}=await claimedCase(t)
 await run(1,'claim')
 await assert.rejects(run(1,'arbitrate',{result:'PARTIAL_REFUND',refundAmount:.25,...args}),e=>e.status===400)
 assert.equal(db.db.prepare("SELECT count(*) n FROM records WHERE kind='refund'").get().n,0)
})
for(const state of ['PENDING','EXECUTING','REFUNDED'])test('arbitration does not create a second refund when the order has a '+state+' request',async t=>{
 const {db,trade,run}=await claimedCase(t)
 await run(1,'claim')
 await create(db,'refund',{tradeId:trade.id,refundNo:'OTHER',refundAmount:.25},{ownerId:2,peerId:3,state})
 await assert.rejects(run(1,'arbitrate',{result:'PARTIAL_REFUND',refundAmount:.25}),e=>e.status===409)
 assert.equal(db.db.prepare("SELECT count(*) n FROM records WHERE kind='refund'").get().n,1)
})

test('a pending arbitration refund cannot become a rejection during channel recovery',async t=>{
 const {db,trade,dispute,run}=await claimedCase(t)
 await run(1,'claim')
 await create(db,'refund',{tradeId:trade.id,disputeId:dispute.id,refundNo:'SAME',refundAmount:.25},{ownerId:2,peerId:3,state:'EXECUTING'})
 await assert.rejects(run(1,'arbitrate',{result:'REJECT'}),e=>e.status===409)
 assert.equal(db.db.prepare('SELECT state FROM records WHERE id=?').get(dispute.id).state,'PROCESSING')
})
test('concurrent refund submissions reserve one request and one pending case',async t=>{
 const {db,ctx,trade}=await fixture(t)
 const results=await Promise.allSettled(Array.from({length:12},()=>commerceRoutes({...ctx,user:{id:2,roles:['USER']},path:'/orders/ISOLATED-REFUND/refunds',body:{note:'买家重复提交退款测试'}})))
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 assert.equal(db.db.prepare("SELECT count(*) n FROM records WHERE kind='refund'").get().n,1)
 assert.equal(JSON.parse(db.db.prepare('SELECT body FROM records WHERE id=?').get(trade.id).body).pendingCaseCount,1)
})

test('payment notification wins while buyer cancellation is verifying with the channel',async t=>{
 const {ctx,db,trade,config,pay}=await paymentFixture(t)
 const env={DB:db,ALIPAY_CONFIG:JSON.stringify(config),PUBLIC_ORIGIN:'https://market.example.test'}
 const buyer={...ctx,user:{id:2,roles:['USER']},env}
 await paymentRoutes({...buyer,path:'/orders/ISOLATED-REFUND/pay'})
 const original=globalThis.fetch,keys=await paymentKeys
 t.after(()=>{globalThis.fetch=original})
 globalThis.fetch=async(url,init)=>{
  assert.equal(init.body.get('method'),'alipay.trade.query')
  assert.equal((await pay()).status,200)
  const value={code:'10000',out_trade_no:'ISOLATED-REFUND',trade_no:'ISOLATED-CHANNEL',total_amount:'1.00',trade_status:'TRADE_SUCCESS'}
  const sign=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(JSON.stringify(value)))).toString('base64')
  return Response.json({alipay_trade_query_response:value,sign})
 }
 await assert.rejects(commerceRoutes({...buyer,path:'/orders/ISOLATED-REFUND/cancel'}),e=>e.status===409&&/已支付/.test(e.message))
 assert.equal(db.db.prepare('SELECT state FROM records WHERE id=?').get(trade.id).state,'PAID')
 assert.equal(db.db.prepare("SELECT count(*) n FROM records WHERE kind='paymentLog'").get().n,1)
})

test('full refund reconciles a signed receipt after losing the initial response',async t=>{
 const f=await closedRefundFixture(t,{lostResponse:true,query:{...partialQuery,refund_amount:'1.00'}})
 const result=await f.refundNow()
 assert.equal(result.status,'REFUNDED')
 assert.equal(result.channelResolution,'REFUND_QUERY')
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.refund','alipay.trade.fastpay.refund.query'])
 assert.equal(f.requests[1].biz.out_request_no,'ISOLATED-CLOSED')
})
test('empty sandbox receipt after a timeout must not confirm a refund',async t=>{
 const f=await closedRefundFixture(t,{lostResponse:true,query:{out_trade_no:undefined,trade_no:undefined,total_amount:undefined,trade_status:undefined}})
 await assert.rejects(f.refundNow,e=>e.status===502&&e.message.includes('原退款单'))
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.refund.id).state,'EXECUTING')
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.trade.id).state,'PAID')
})

test('full refund retry checks the original receipt before any new channel request',async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',query:{...partialQuery,refund_amount:'1.00'}})
 assert.equal((await f.refundNow()).channelResolution,'REFUND_QUERY')
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.fastpay.refund.query'])
})
test('empty result on full refund retry reuses the exact merchant request number',async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',query:{out_trade_no:undefined,trade_no:undefined,total_amount:undefined,trade_status:undefined}})
 await assert.rejects(f.refundNow,e=>e.status===502)
 assert.equal(f.requests[0].method,'alipay.trade.fastpay.refund.query')
 assert.equal(f.requests[1].method,'alipay.trade.refund')
 assert.equal(f.requests[1].biz.out_request_no,f.requests[0].biz.out_request_no)
 assert.equal(f.requests[1].biz.out_request_no,'ISOLATED-CLOSED')
})

for (const amount of [1,0.01]) test('scheduled receipt recovery settles exactly once for '+amount,async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',amount,query:{...partialQuery,refund_amount:amount.toFixed(2)}})
 await f.reconcile()
 await f.reconcile()
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.fastpay.refund.query'])
 const refund=f.db.db.prepare('SELECT state,body FROM records WHERE id=?').get(f.refund.id)
 assert.equal(refund.state,'REFUNDED')
 assert.equal(JSON.parse(refund.body).channelVerified,true)
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.trade.id).state,amount===1?'REFUNDED':'PAID')
})
for (const state of ['PENDING','EXECUTING']) test('scheduled check never initiates refunds or treats an empty response as success: '+state,async t=>{
 const f=await closedRefundFixture(t,{state,query:{out_trade_no:undefined,trade_no:undefined,total_amount:undefined,trade_status:undefined}})
 await f.reconcile()
 assert.deepEqual(f.requests.map(r=>r.method),state==='PENDING'?[]:['alipay.trade.fastpay.refund.query'])
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.refund.id).state,state)
})

for (const firstQueryFailure of ['gateway','system']) test('scheduled recovery retries one transient receipt read: '+firstQueryFailure,async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',firstQueryFailure,query:{...partialQuery,refund_amount:'1.00'}})
 await f.reconcile()
 assert.deepEqual(f.requests.map(r=>r.method),Array(2).fill('alipay.trade.fastpay.refund.query'))
 assert.deepEqual(f.requests[0].biz,f.requests[1].biz)
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.refund.id).state,'REFUNDED')
})
test('repeated channel errors leave the original refund for the next scheduled check',async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',query:{code:'20000'}})
 await f.reconcile()
 assert.deepEqual(f.requests.map(r=>r.method),Array(2).fill('alipay.trade.fastpay.refund.query'))
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.refund.id).state,'EXECUTING')
})
test('a mismatched receipt never settles an executing refund',async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',query:{...partialQuery,refund_amount:'1.00',out_request_no:'DIFFERENT'}})
 await f.reconcile()
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.fastpay.refund.query'])
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=?').get(f.refund.id).state,'EXECUTING')
})

// Exercise the deployed Worker entry point with URL-encoded notifications.
// Isolated keys and loopback only. No sandbox or production order is modified.
async function notificationEndpoint(t, fields = {}) {
  const {default:worker} = await import('../dist/worker.mjs');
  const {createServer} = await import('node:http');
  const {once} = await import('node:events');
  const {ctx,db,trade,config,values} = await paymentFixture(t, '1.00', fields);
  const env = {DB:db, ALIPAY_CONFIG:JSON.stringify(config), PUBLIC_ORIGIN:'https://market.example.test'};
  const {default:entry} = await import('../src/alipay-notify-entry.mjs');
  env.ALIPAY_NOTIFY_URL='https://notify.example.test/api/payment/alipay/notify';
  // Follow the checkout URL actually sent to the gateway, including its signed public parameters.
  const payment = await paymentRoutes({...ctx,env,user:{id:2},path:'/orders/ISOLATED-REFUND/pay'});
  const params = new URL(payment.paymentUrl).searchParams;
  assert.equal(params.get('method'),'alipay.trade.page.pay');
  assert.deepEqual(params.getAll('notify_url'),[env.ALIPAY_NOTIFY_URL]);
  assert.equal(JSON.parse(params.get('biz_content')).out_trade_no,values.out_trade_no);
  const callback = new URL(params.get('notify_url'));
  const signature = Buffer.from(params.get('sign'),'base64');
  params.delete('sign');
  params.sort();
  const message = Array.from(params,([key,value])=>key+'='+value).join('&');
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',(await paymentKeys).publicKey,
    signature,new TextEncoder().encode(message)),'checkout signature must cover notify_url');
  const server = createServer(async (incoming,outgoing)=>{
    try {
      const chunks=[];
      for await (const chunk of incoming) chunks.push(chunk);
      const request = new Request(env.PUBLIC_ORIGIN+incoming.url,{
        method:incoming.method, headers:incoming.headers, body:Buffer.concat(chunks)
      });
      const response = await entry.fetch(request,{MARKET:{fetch:(url,init)=>
        worker.fetch(new Request(url,{...init,duplex:'half'}),env,{})}});
      outgoing.writeHead(response.status,Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      outgoing.writeHead(500);
      outgoing.end(error.name);
    }
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port+callback.pathname;
  return {
    send:(edits={})=>fetch(url,{method:'POST',body:new URLSearchParams({...values,...edits}),signal:AbortSignal.timeout(5000)}),
    status:()=>db.db.prepare('SELECT state FROM records WHERE id=?').get(trade.id).state,
    logs:()=>db.db.prepare("SELECT body,revision FROM records WHERE kind='paymentLog'").all()
  };
}
test('notification entry rejects non-callback traffic without calling the marketplace',async()=>{
  const {default:entry}=await import('../src/alipay-notify-entry.mjs');
  const path='https://notify.example.test/api/payment/alipay/notify';
  for(const [url,method,code] of [[path,'GET',405],[path+'?x=1','POST',404],[path,'POST',415],['https://notify.example.test/api/orders','POST',404]]){
    assert.equal((await entry.fetch(new Request(url,{method}),{})).status,code);
  }
});
test('HTTP callback validates RSA2 and decodes form fields before acknowledging duplicate notifications', async t=>{
  const f=await notificationEndpoint(t,{subject:'校园书籍 + 文具 & 数码',notify_time:'2026-12-15 10:15:05',notify_type:'trade_status_sync'});
  const invalid=await f.send({total_amount:'2.00'});
  assert.equal(invalid.status,400);
  assert.equal(await invalid.text(),'failure');
  assert.equal(f.status(),'PENDING_PAYMENT');
  assert.deepEqual(f.logs(),[]);
  const responses=await Promise.all([f.send(),f.send()]);
  for(const response of responses){
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/^text\/plain/);
    assert.equal(await response.text(),'success');
  }
  assert.equal(f.status(),'PAID');
  const logs=f.logs();
  assert.equal(logs.length,1);
  const journal=JSON.parse(logs[0].body);
  assert.equal(journal.source,'NOTIFY');
  assert.ok(Number.isFinite(Date.parse(journal.notificationVerifiedAt)));
  assert.equal(await (await f.send()).text(),'success');
  assert.deepEqual(f.logs(),logs);
});
test('HTTP notification of a closed unpaid trade cannot record payment',async t=>{
  const f=await notificationEndpoint(t,{trade_status:'TRADE_CLOSED'});
  assert.equal(await (await f.send()).text(),'success');
  assert.equal(f.status(),'PENDING_PAYMENT');
  assert.deepEqual(f.logs(),[]);
});

for (const firstQueryFailure of ['gateway','system']) test('manual retry recovers a delayed receipt without another transfer: '+firstQueryFailure,async t=>{
 const f=await closedRefundFixture(t,{state:'EXECUTING',firstQueryFailure,query:{...partialQuery,refund_amount:'1.00'}})
 const result=await decideRefund(f,{operation:'retry',revision:f.refund.revision})
 assert.equal(result.status,'REFUNDED')
 assert.deepEqual(f.requests.map(r=>r.method),['alipay.trade.fastpay.refund.query','alipay.trade.fastpay.refund.query'])
 assert.ok(f.requests.every(r=>r.biz.out_request_no==='ISOLATED-CLOSED'))
})
