import test from 'node:test';import assert from 'node:assert/strict';import {createHash,webcrypto} from 'node:crypto';
import worker from '../dist/worker.mjs';import {adminFixture} from './admin-fixture.mjs';import {hash} from '../src/auth.mjs';import {encrypt} from '../src/ai.mjs';import {saveSetting} from '../src/db.mjs';
async function fixture(t){const f=await adminFixture(worker);t.after(()=>f.close());return f;}
async function configure(f){const state=await f.api('/admin/integrations/status');return f.api('/admin/integrations/logistics','PUT',{expectedRevision:state.logistics.revision,customer:'customer123',apiKey:'secret123',enabled:true});}
function provider(t,callback){const oldFetch=globalThis.fetch,oldDigest=crypto.subtle.digest.bind(crypto.subtle);globalThis.fetch=callback;crypto.subtle.digest=async(algorithm,data)=>algorithm==='MD5'?createHash('md5').update(new Uint8Array(data)).digest().buffer:oldDigest(algorithm,data);t.after(()=>{globalThis.fetch=oldFetch;crypto.subtle.digest=oldDigest;});}
function receiver(f,phone='13800000000'){f.db.db.prepare("UPDATE records SET body=json_set(body,'$.receiverPhone',?) WHERE id=101").run(phone);}
const tracks={nu:'AUDIT-TRACK-101',com:'shunfeng',state:'3',data:[{ftime:'2026-11-30 18:00:00',context:'已签收',areaName:'校园驿站'}]};

test('服务设置受管理员配置权限约束，物流密钥仅加密保存且不能读回',async t=>{const f=await fixture(t);assert.equal((await f.request('/admin/integrations/status','GET',undefined,'')).status,401);const config=await configure(f);assert.equal(config.keyPresent,true);assert.equal(config.configured,true);assert(!JSON.stringify(config).includes('secret123'));const stored=f.db.db.prepare("SELECT value FROM settings WHERE key='logisticsConfig'").get().value;assert(!stored.includes('secret123'));const next=await f.api('/admin/integrations/logistics','PUT',{expectedRevision:config.revision,customer:'customer123',enabled:false,apiKey:''});assert(next.keyPresent);assert.equal(next.configured,false);assert.equal((await f.request('/admin/integrations/logistics','PUT',{expectedRevision:config.revision,customer:'customer123',enabled:true})).status,409);});

test('未配置服务不虚构轨迹，查询运单前验证买卖双方权限',async t=>{const f=await fixture(t);const token='unrelated-tracking';const stamp=new Date().toISOString(),expires=new Date(Date.now()+60000).toISOString();f.db.db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(await hash(token),await hash(token+'r'),4,expires,expires,stamp);assert.equal((await f.request('/logistics/order/101','GET',undefined,token)).status,403);assert.equal((await f.request('/logistics/order/101/sync','POST',{},token)).status,403);const state=await f.api('/admin/logistics/101');assert.equal(state.trackingAvailable,false);assert.deepEqual(state.trackRecords,[]);assert.equal((await f.request('/admin/logistics/101/sync','POST',{})).status,503);});

test('物流通过官方签名协议查询、保存轨迹，但不会自动确认订单收货',async t=>{const f=await fixture(t);await configure(f);receiver(f);let calls=0;provider(t,async(url,options)=>{calls++;assert.equal(url,'https://poll.kuaidi100.com/poll/query.do');assert.equal(options.redirect,'manual');const params=options.body,param=params.get('param');assert.equal(params.get('sign'),createHash('md5').update(param+'secret123customer123').digest('hex').toUpperCase());assert.equal(JSON.parse(param).phone,'13800000000');return Response.json(tracks);});const detail=await f.api('/admin/logistics/101/sync','POST',{});assert.equal(calls,1);assert.equal(detail.status,'DELIVERED');assert.equal(detail.trackRecords[0].statusDesc,'已签收');assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=101').get().state,'SHIPPED');assert.equal(detail.canSync,false);const cached=await f.api('/admin/logistics/101/sync','POST',{});assert.equal(calls,1);assert.equal(cached.syncCount,1);});

test('查询异常保留历史轨迹，且不会误判物流疑难为丢失',async t=>{const f=await fixture(t);await configure(f);receiver(f);provider(t,async()=>Response.json({...tracks,state:'2'}));const first=await f.api('/admin/logistics/101/sync','POST',{});assert.equal(first.status,'EXCEPTION');f.db.db.prepare("UPDATE records SET body=json_remove(body,'$.trackingAttemptAt') WHERE id=101").run();f.db.db.prepare('DELETE FROM rate_windows').run();globalThis.fetch=async()=>Response.json({result:false,returnCode:'500',message:'untrusted secret123'});const second=await f.api('/admin/logistics/101/sync','POST',{});assert.equal(second.trackRecords.length,1);assert.match(second.trackingMessage,/暂无轨迹/);assert(!second.trackingMessage.includes('secret123'));assert.equal(second.syncCount,1);const list=await f.api('/admin/logistics?status=EXCEPTION');assert.equal(list.totalElements,1);});

test('错误运单响应不会替换本订单轨迹，必填收件电话缺失时不调用服务商',async t=>{const f=await fixture(t);await configure(f);let calls=0;provider(t,async()=>{calls++;return Response.json({...tracks,nu:'another-waybill'});});assert.equal((await f.request('/admin/logistics/101/sync','POST',{})).status,400);assert.equal(calls,0);receiver(f);const result=await f.api('/admin/logistics/101/sync','POST',{});assert.equal(result.trackRecords.length,0);assert.match(result.trackingMessage,/运单不匹配/);});

test('发起物流请求后并发发生订单变更，不覆盖买家收货结果与备注',async t=>{const f=await fixture(t);await configure(f);receiver(f);provider(t,async()=>{f.db.db.prepare("UPDATE records SET body=json_set(body,'$.buyerNote','并发备注'),state='COMPLETED',revision=revision+1 WHERE id=101").run();return Response.json(tracks);});await f.api('/admin/logistics/101/sync','POST',{});const row=f.db.db.prepare('SELECT state,body FROM records WHERE id=101').get();assert.equal(row.state,'COMPLETED');assert.equal(JSON.parse(row.body).buyerNote,'并发备注');assert.equal(JSON.parse(row.body).trackRecords.length,1);});

test('非配置管理员不能读取密钥配置或发起付费服务自检',async t=>{const f=await fixture(t),stamp=new Date().toISOString(),expires=new Date(Date.now()+60000).toISOString();f.db.db.prepare("UPDATE users SET roles='[\"VIEWER\"]' WHERE id=4").run();f.db.db.prepare("INSERT INTO records(kind,state,title,body,created_at,updated_at) VALUES('role','ACTIVE','VIEWER',?,?,?)").run(JSON.stringify({permissions:['system:statistics:view']}),stamp,stamp);const token='tracking-viewer';f.db.db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(await hash(token),await hash(token+'r'),4,expires,expires,stamp);assert.equal((await f.request('/admin/logistics/101','GET',undefined,token)).status,200);assert.equal((await f.request('/admin/integrations/status','GET',undefined,token)).status,403);assert.equal((await f.request('/admin/integrations/test/ai','POST',{},token)).status,403);});

test('AI真实响应必须通过 JSON 校验，密钥和模型配置不被修改',async t=>{const f=await fixture(t);const key=await encrypt({env:f.env},'model-secret');await saveSetting(f.db,'modelActive',{enabled:true,encryptedKey:key,model:'isolated-model',endpoint:'https://model.example.test/v1/chat/completions',jsonMode:true});let count=0;provider(t,async(url,options)=>{count++;assert.equal(options.headers.Authorization,'Bearer model-secret');return Response.json({choices:[{message:{content:'{"answer":"连接正常","citationIds":[]}'}}]});});const result=await f.api('/admin/integrations/test/ai','POST',{});assert(result.success);assert.equal(count,1);assert(!JSON.stringify(result).includes('model-secret'));globalThis.fetch=async()=>Response.json({choices:[{message:{content:'plain text'}}]});const invalid=await f.api('/admin/integrations/test/ai','POST',{});assert.equal(invalid.success,false);assert.match(invalid.message,/JSON/);assert.equal((await f.api('/admin/integrations/status')).services.find(s=>s.id==='ai').lastCheck.success,false);});

test('邮件自检需要明确确认，仅发送到配置发件邮箱，并要求渠道实际接受',async t=>{const f=await fixture(t);f.env.MAIL_CONFIG=JSON.stringify({provider:'RESEND',apiKey:'mail-secret',from:'sender@example.test'});let count=0;provider(t,async(url,options)=>{count++;assert.equal(url,'https://api.resend.com/emails');const payload=JSON.parse(options.body);assert.deepEqual(payload.to,['sender@example.test']);return Response.json({id:'accepted-mail'});});const unconfirmed=await f.api('/admin/integrations/test/mail','POST',{});assert.equal(unconfirmed.success,false);assert.equal(count,0);const result=await f.api('/admin/integrations/test/mail','POST',{confirmSelfTest:true});assert.equal(count,1);assert(result.success);assert.match(result.message,/接受/);});

test('支付网关自检不创建订单，未配置时明确失败',async t=>{const f=await fixture(t);const before=f.db.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='order'").get().n;const result=await f.api('/admin/integrations/test/payment','POST',{});assert.equal(result.success,false);assert.match(result.message,/沙箱/);assert.equal(f.db.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='order'").get().n,before);});

const syncRoute='/admin/logistics/101/sync'
async function previousDelivery(t){
 const f=await fixture(t)
 await configure(f)
 receiver(f)
 const last=tracks.data[0]
 const history={trackRecords:[{time:last.ftime,statusDesc:last.context,location:last.areaName}],
  logisticsStatus:'DELIVERED',actualDeliveryTime:last.ftime,currentLocation:last.areaName,syncCount:1}
 f.db.db.prepare('UPDATE records SET body=json_patch(body,?) WHERE id=101').run(JSON.stringify(history))
 return f
}

for(const [name,response] of [
 ['失败状态附带旧数据',()=>Response.json({...tracks,status:'500',state:'0'})],
 ['同一时刻退回运输中',()=>Response.json({...tracks,state:'0'})],
 ['过期物流回包',()=>Response.json({...tracks,state:'0',data:[{ftime:'2026-11-29 08:00:00',context:'运输中'}]})],
 ['无效日历日期',()=>Response.json({...tracks,data:[{ftime:'2027-02-30 18:00:00',context:'已签收'}]})],
 ['时区转换后实际较早的轨迹',()=>Response.json({...tracks,state:'0',data:[{ftime:'2026-11-30T09:59:59Z',context:'运输中'}]})],
 ['空白轨迹',()=>Response.json({...tracks,data:[{ftime:'2026-12-01 08:00:00',context:'   '}]})],
 ['无效轨迹时间',()=>Response.json({...tracks,data:[{ftime:'invalid',context:'已签收'}]})],
 ['承运商超时',()=>{throw new DOMException('timeout','TimeoutError')}],
 ['承运商返回 503',()=>new Response('unavailable',{status:503})]
])test(name+'不能覆盖已签收轨迹和时间',async t=>{
 const f=await previousDelivery(t)
 provider(t,async()=>response())
 const result=await f.api(syncRoute,'POST',{})
 assert.equal(result.status,'DELIVERED')
 assert.equal(result.actualDeliveryTime,tracks.data[0].ftime)
 assert.equal(result.trackRecords[0].statusDesc,'已签收')
 assert.equal(result.currentLocation,tracks.data[0].areaName)
 assert.equal(result.syncCount,1)
 assert.equal(result.canSync,false)
 assert.match(result.trackingMessage,/轨迹|承运商/)
 assert.equal((await f.api('/admin/logistics/101')).status,'DELIVERED')
})

test('并发刷新同一运单只向承运商查询一次',async t=>{
 const f=await fixture(t)
 await configure(f)
 receiver(f)
 let queries=0
 provider(t,async()=>{queries++;return Response.json(tracks)})
 const replies=await Promise.all(Array.from({length:12},()=>f.request(syncRoute,'POST',{})))
 assert.equal(queries,1)
 assert.ok(replies.every(r=>[200,409,429].includes(r.status)))
 const final=await f.api('/admin/logistics/101')
 assert.equal(final.syncCount,1)
 assert.equal(final.status,'DELIVERED')
})

test('新的退回轨迹可以替换旧轨迹，订单仍待买家确认',async t=>{
 const f=await previousDelivery(t)
 provider(t,async()=>Response.json({...tracks,state:'4',data:[{ftime:'2026-12-01 08:00:00',context:'包裹退回'}]}))
 const result=await f.api(syncRoute,'POST',{})
 assert.equal(result.status,'REJECTED')
 assert.equal(result.syncCount,2)
 assert.equal(result.trackRecords[0].statusDesc,'包裹退回')
 assert.equal(result.actualDeliveryTime,null)
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=101').get().state,'SHIPPED')
})

test('乱序轨迹以最新事件为准，保留同一秒的原有顺序',async t=>{
 const f=await previousDelivery(t)
 provider(t,async()=>Response.json({...tracks,data:[
  {ftime:'2026-11-30 12:00:00',context:'派送中'},
  {ftime:'2026-11-30T10:01:00Z',context:'驿站签收'},
  {ftime:'2026-11-30 18:01:00',context:'送达校园'}
 ]}))
 const r=await f.api(syncRoute,'POST',{})
 assert.deepEqual(r.trackRecords.map(row=>row.statusDesc),['驿站签收','送达校园','派送中'])
 assert.equal(r.actualDeliveryTime,'2026-11-30T18:01:00.000')
 assert.equal(r.trackRecords[0].time,r.actualDeliveryTime)
 assert.equal(JSON.parse(f.db.db.prepare('SELECT body FROM records WHERE id=101').get().body).actualDeliveryTime,'2026-11-30T10:01:00Z')
})

for(const [scenario,extra,status] of [
 ['发货后退款',{},'IN_TRANSIT'],
 ['收货后退款',{completedAt:'2026-11-30T10:00:00Z'},'DELIVERED'],
 ['退回状态优先于收货时间',{completedAt:'2026-11-30T10:00:00Z',logisticsStatus:'REJECTED'},'REJECTED']
])test(scenario+'时前台、后台详情和物流筛选一致',async t=>{
 const f=await fixture(t)
 f.db.db.prepare("UPDATE records SET state='REFUNDED',body=json_patch(body,?) WHERE id=101").run(JSON.stringify(extra))
 const expires=new Date(Date.now()+86400000).toISOString()
 const token='isolated-shipment-buyer'
 f.db.db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(await hash(token),await hash(token+'-refresh'),2,expires,expires,new Date().toISOString())
 const detail=await f.request('/logistics/order/101','GET',undefined,token)
 assert.equal(detail.status,200)
 assert.equal(detail.data.status,status)
 assert.equal((await f.api('/admin/logistics/101')).status,status)
 const list=await f.api('/admin/logistics?status='+status+'&keyword=AUDIT-TRACK-101')
 assert.equal(list.totalElements,1)
 assert.equal(list.content[0].status,status)
 assert.equal((await f.api('/admin/logistics?status=PENDING&keyword=AUDIT-TRACK-101')).totalElements,0)
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=101').get().state,'REFUNDED')
})
