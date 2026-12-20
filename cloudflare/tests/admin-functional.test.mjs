import test from 'node:test';import assert from 'node:assert/strict';
import worker from '../dist/worker.mjs';import {adminFixture} from './admin-fixture.mjs';
async function fixture(t){const f=await adminFixture(worker);t.after(()=>f.close());return f;}
const endpoints=['/admin/catalog/access','/admin/catalog/permissions','/users','/admin/catalog/goods','/posts/manage','/admin/catalog/reviews','/admin/catalog/reports','/admin/catalog/notifications','/audit-logs','/admin/trades?type=MEETUP','/admin/trades?type=ONLINE','/admin/trades/credit?userId=2','/admin/meetups/cases','/admin/disputes','/admin/refunds','/admin/appeals','/admin/payments','/admin/logistics','/admin/categories','/admin/tags','/admin/campuses','/admin/roles','/admin/statistics/overview','/admin/statistics/trend?days=7','/admin/statistics/categories','/admin/algorithms/status','/admin/algorithms/assessments','/admin/algorithms/knowledge','/admin/algorithms/export','/admin/algorithms/assistant/config','/admin/knowledge/status','/admin/knowledge/documents','/admin/support/config','/admin/support/conversations','/admin/presentation'];
test('所有后台菜单读取实际路由与数据库，匿名不能进入管理接口',async t=>{const f=await fixture(t);for(const path of endpoints){const r=await f.request(path);assert.equal(r.status,200,path+': '+r.message);assert.notEqual(r.data,undefined,path);assert.equal((await f.request(path,'GET',undefined,'')).status,401,path);}});
test('标签查询与分页使用请求条件，不重复显示第一页',async t=>{const f=await fixture(t);const first=await f.api('/admin/tags?page=0&size=20'),second=await f.api('/admin/tags?page=1&size=20');assert.equal(first.content.length,20);assert.equal(second.content.length,6);assert.equal(second.totalElements,26);assert(!second.content.some(r=>first.content.some(p=>p.id===r.id)));const found=await f.api('/admin/tags?keyword='+encodeURIComponent('功能标签25'));assert.equal(found.totalElements,1);});
test('评价的交易类型和正常状态筛选正确，处理后可重新按状态查到',async t=>{const f=await fixture(t);const online=await f.api('/admin/catalog/reviews?type=ONLINE&status=NORMAL');assert.equal(online.totalElements,1);assert.equal(online.content[0].id,200);const offline=await f.api('/admin/catalog/reviews?type=MEETUP');assert.equal(offline.totalElements,1);assert.equal(offline.content[0].id,201);await f.api('/admin/catalog/reviews/ONLINE/200/status','PUT',{status:'HIDDEN',reason:'隔离检查隐藏依据'});assert.equal((await f.api('/admin/catalog/reviews?type=ONLINE&status=HIDDEN')).totalElements,2);assert.equal((await f.api('/admin/catalog/reviews?type=ONLINE&status=NORMAL')).totalElements,0);});
test('支付记录金额与详情契约、状态和关键词筛选一致',async t=>{const f=await fixture(t);const list=await f.api('/admin/payments?status=PAID&keyword='+encodeURIComponent('蓝色'));assert.equal(list.totalElements,1);assert.equal(list.content[0].amount,100);assert.equal(list.content[0].orderNo,'AUDIT-PAID');const detail=await f.api('/admin/payments/AUDIT-PAID');assert.equal(detail.order.actualAmount,100);assert.ok(Array.isArray(detail.logs));});
test('物流按实际发货状态和运单关键词筛选，不把已送达混成运输中',async t=>{const f=await fixture(t);const transit=await f.api('/admin/logistics?status=IN_TRANSIT');assert.equal(transit.totalElements,1);assert.equal(transit.content[0].trackingNumber,'AUDIT-TRACK-101');const delivered=await f.api('/admin/logistics?status=DELIVERED&keyword=AUDIT-TRACK-102');assert.equal(delivered.totalElements,1);assert.equal(delivered.content[0].status,'DELIVERED');});
test('日志按操作人和北京时间范围过滤，错误时间不会静默扩大结果',async t=>{const f=await fixture(t);const data=await f.api('/audit-logs?operatorId=1&startTime=2026-11-30T08:00:00&endTime=2026-11-30T10:00:00');assert.equal(data.totalElements,1);assert.equal(data.content[0].id,300);assert.equal((await f.request('/audit-logs?startTime=invalid')).status,400);});
test('基础资料新增、编辑、删除通过真实 API 持久化，角色配置能回读',async t=>{const f=await fixture(t);for(const kind of ['categories','tags','campuses','roles']){const value={name:kind==='roles'?'AUDIT_CUSTOM':'隔离新增'+kind,description:'隔离验收创建',code:'AUDIT_TMP',enabled:true,permissions:['system:statistics:view']};const created=await f.api('/admin/'+kind,'POST',value);assert.ok(created.id);await f.api('/admin/'+kind+'/'+created.id,'PUT',kind==='roles'?{description:'隔离验收已编辑',permissions:value.permissions}:{...value,description:'隔离验收已编辑'});const saved=await f.api('/admin/'+kind+'/'+created.id);assert.equal(saved.description,'隔离验收已编辑');await f.api('/admin/'+kind+'/'+created.id,'DELETE');assert.equal((await f.request('/admin/'+kind+'/'+created.id)).status,404);}});
test('商品下架与恢复、举报处理和账号限制均真实保存',async t=>{const f=await fixture(t);await f.api('/admin/catalog/goods/64/status','PUT',{status:'OFFLINE',reason:'隔离下架检查依据'});assert.equal((await f.api('/goods/64')).status,'OFFLINE');await f.api('/admin/catalog/goods/64/status','PUT',{status:'APPROVED',reason:'隔离恢复检查依据'});assert.equal((await f.api('/goods/64')).status,'APPROVED');await f.api('/reports/310/handle?approved=true&handleResult='+encodeURIComponent('隔离举报核验成立'),'POST');assert.equal((await f.api('/admin/catalog/reports?status=HANDLED')).totalElements,1);await f.api('/admin/users/ban','POST',{userId:4,days:7,reason:'隔离账号限制检查'});assert.equal((await f.api('/users/4')).status,'BANNED');await f.api('/admin/users/4/unban','POST');assert.equal((await f.api('/users/4')).status,'ACTIVE');});


test('举报管理回传真实举报人账号，不能只显示空白名称',async t=>{const f=await fixture(t);const result=await f.api('/admin/catalog/reports');assert.equal(result.content[0].reporterName,'audit_buyer');});
test('证据不足裁决保留实际选择，不能静默改成投诉不成立',async t=>{const f=await fixture(t);const result=await f.api('/admin/meetups/cases/320/decide','POST',{decision:'INSUFFICIENT',reason:'隔离检查证据不足，不应计为投诉不成立'});assert.equal(result.status,'INSUFFICIENT');assert.equal(result.decision,'INSUFFICIENT');assert.equal((await f.api('/admin/meetups/cases?status=INSUFFICIENT')).totalElements,1);assert.equal((await f.request('/admin/meetups/cases/321/decide','POST',{decision:'INVALID',reason:'无效选项不得直接处理'})).status,400);});

test('动态管理全部页待审优先，分页和空筛选均返回各状态数量',async t=>{
 const f=await fixture(t);
 for(const [state,title] of [['PENDING','社团申请'],['APPROVED','社团招新'],['REJECTED','旧海报']]){
  f.db.db.prepare("INSERT INTO records(kind,state,title,body,owner_id,created_at,updated_at) VALUES('post',?,?,'{}',2,datetime('now'),datetime('now'))").run(state,'核对筛选'+title);
 }
 const page=await f.api('/posts/manage?keyword=核对筛选&size=1');
 assert.equal(page.totalElements,3);
 assert.equal(page.content[0].status,'PENDING');
 assert.deepEqual(page.statusCounts,{PENDING:1,APPROVED:1,REJECTED:1});
 const empty=await f.api('/posts/manage?keyword=核对筛选社团&status=REJECTED');
 assert.equal(empty.totalElements,0);
 assert.deepEqual(empty.statusCounts,{PENDING:1,APPROVED:1,REJECTED:0});
 assert.equal((await f.request('/posts/manage','GET',undefined,'')).status,401);
});

test('交易、争议和信用按条件查完整列表，再分页并保留用户与状态范围',async t=>{
 const f=await fixture(t);
 const first=await f.api('/admin/trades?type=ONLINE&size=1&keyword=audit-paid');
 assert.equal(first.totalElements,1);
 assert.equal(first.content[0].id,100);
 assert.equal((await f.api('/admin/trades?type=ONLINE&keyword=订单&status=SHIPPED')).totalElements,1);
 assert.equal((await f.api('/admin/trades?type=ONLINE&keyword=TRACK-101')).totalElements,0);
 assert.equal((await f.api('/admin/meetups/cases?keyword=320&size=1')).content[0].id,320);
 assert.equal((await f.api('/admin/meetups/cases?keyword=110')).totalElements,2);
 assert.equal((await f.api('/admin/disputes?keyword=101')).totalElements,1);
 assert.equal((await f.api('/admin/appeals/pending?keyword=321')).totalElements,1);
 f.db.db.prepare("INSERT INTO credit_events(user_id,opponent_id,trade_type,trade_id,kind,state,completed_at,mature_at,month,reason,created_at) VALUES(2,3,'ORDER',100,'FULFILLMENT','SETTLED',datetime('now'),datetime('now'),'2026-12','独立查找',datetime('now'))").run();
 for(const keyword of ['audit-paid','独立查找']){
  const result=await f.api('/admin/trades/credit?userId=2&keyword='+keyword);
  assert.equal(result.events.totalElements,1);
  assert.equal(result.events.content[0].orderId,100);
  assert.equal((await f.api('/admin/trades/credit?userId=3&keyword='+keyword)).events.totalElements,0);
 }
});

test('无效封禁期限不能变成永久封禁，联合操作失败时商品保持上架',async t=>{
 const f=await fixture(t),reason='隔离环境验证期限校验'
 for(const days of [null,'',false,1.5,-1,3651]){
  assert.equal((await f.request('/admin/users/ban','POST',{userId:4,days,reason})).status,400)
  assert.equal((await f.request('/admin/catalog/goods/64/violation','POST',{action:'BAN',days,reason})).status,400)
 }
 assert.equal((await f.api('/users/4')).status,'ACTIVE')
 assert.equal((await f.api('/goods/64')).status,'APPROVED')
 await f.api('/admin/catalog/goods/64/violation','POST',{action:'BAN',days:1,reason})
 assert.equal((await f.api('/goods/64')).status,'OFFLINE')
 assert.equal((await f.api('/users/3')).status,'BANNED')
})

test('公开站普通用户只能预约，沙箱订单只允许同批受控买卖双方',async t=>{
 const f=await fixture(t)
 f.db.db.prepare(`UPDATE users SET roles='["USER"]' WHERE id=1`).run()
 f.env.SANDBOX_AUDIENCE='CONTROLLED'
 const read=async path=>(await f.request(path)).data
 const reserve={goodsId:64,meetupTime:new Date(Date.now()+3600000).toISOString(),meetupPlace:'校园图书馆'}
 assert.equal((await read('/payment/availability')).mode,'MEETUP_ONLY')
 assert.equal((await read('/goods/64')).onlinePurchaseAvailable,false)
 assert.equal((await f.request('/orders','POST',{goodsId:64})).status,403)
 assert.equal(f.db.db.prepare('SELECT COUNT(*) n FROM trade_locks WHERE goods_id=64').get().n,0)
 assert.equal((await f.request('/meetups','POST',reserve)).status,200)
 const setCohort=(id,cohort)=>f.db.db.prepare("UPDATE users SET profile=json_set(profile,'$.qaCohort',?) WHERE id=?").run(cohort,id)
 f.db.db.prepare("INSERT INTO records(id,kind,state,title,body,owner_id,created_at,updated_at) SELECT 801,kind,'APPROVED',title,body,owner_id,created_at,updated_at FROM records WHERE id=64").run()
 f.db.db.prepare("INSERT INTO records(id,kind,state,title,body,owner_id,created_at,updated_at) SELECT 802,kind,'APPROVED',title,body,1,created_at,updated_at FROM records WHERE id=64").run()
 setCohort(3,'group-a')
 assert.equal((await f.request('/goods/801')).status,404)
 assert.ok(!(await read('/goods/802/similar')).some(row=>row.id===801))
 setCohort(3,null)
 setCohort(1,'group-a')
 assert.equal((await f.request('/orders','POST',{goodsId:801})).status,403)
 assert.equal((await f.request('/meetups','POST',{...reserve,goodsId:801})).status,403)
 setCohort(3,'group-b')
 assert.equal((await f.request('/orders','POST',{goodsId:801})).status,403)
 setCohort(3,'group-a')
 assert.equal((await f.request('/orders','POST',{goodsId:801})).status,200)
 setCohort(1,null)
 const no=f.db.db.prepare("SELECT json_extract(body,'$.orderNo') no FROM records WHERE kind='order' AND goods_id=801 AND state='PENDING_PAYMENT'").get().no
 assert.equal((await f.request('/orders/'+no+'/pay','POST',{})).status,403)
})

test('交易列表批量读取信用状态，分页、争议和结算不串单',async t=>{
 const f=await fixture(t),db=f.db.db
 const time=new Date().toISOString()
 const add=db.prepare('INSERT INTO records(id,kind,state,title,body,owner_id,peer_id,goods_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
 for(let i=0;i<100;i++){
  add.run(1000+i,'goods','APPROVED','教材','{}',3,null,null,time,time)
  add.run(2000+i,'meetup','COMPLETED','预约',JSON.stringify({completedAt:time}),2,3,1000+i,time,time)
 }
 add.run(3000,'case','PENDING','争议',JSON.stringify({tradeId:'2099',tradeType:'MEETUP'}),2,3,1099,time,time)
 for(const [id,state] of [[2098,'SETTLED'],[2097,'REVOKED'],[2096,'PENDING']]){
  db.prepare("INSERT INTO credit_events(user_id,opponent_id,trade_type,trade_id,kind,state,completed_at,mature_at,month,reason,created_at) VALUES(2,3,'MEETUP',?,'FULFILLMENT',?,?,?,'2026-12','批量核验',?)").run(id,state,time,time,time)
 }
 const before=f.db.queryCount
 const page=await f.api('/admin/trades?type=MEETUP&size=100')
 assert.ok(f.db.queryCount-before<=6,'列表不能按交易逐条查询')
 const states=new Map(page.content.map(row=>[row.id,row.creditStatus]))
 for(const [id,state] of [[2099,'BLOCKED'],[2098,'REWARDED'],[2097,'REVOKED'],[2096,'OBSERVING'],[2095,'LEGACY']]){
  assert.equal(states.get(id),state)
  assert.equal((await f.api('/admin/trades/MEETUP/'+id)).creditStatus,state)
 }
 assert.equal(page.totalElements,101)
 assert.deepEqual((await f.api('/admin/trades?type=MEETUP&size=100&page=2')).content,[])
})
test('手机别名匹配兼顾描述、价格、分页及越界的总数',async t=>{
 const f=await fixture(t)
 f.db.db.prepare("INSERT INTO records(id,kind,state,title,body,owner_id,created_at,updated_at) SELECT 863,kind,'APPROVED',title,body,owner_id,created_at,updated_at FROM records WHERE id=63").run()
 for(const [id,title,description] of [[863,'课本','一台 iPhOnE'],[64,'华为手机','毕业转让']]){
  f.db.db.prepare("UPDATE records SET title=?,body=json_set(body,'$.description',?) WHERE id=?").run(title,description,id)
 }
 const url='/goods?keyword='+encodeURIComponent('手机')+'&sortBy=price&sortDirection=ASC&size=1'
 const page=await f.api(url)
 assert.equal(page.totalElements,2)
 assert.equal(page.content[0].id,863)
 assert.equal((await f.api(url+'&page=1')).content[0].id,64)
 assert.equal((await f.api(url+'&page=3')).totalElements,2)
 assert.equal((await f.api(url+'&maxPrice=103')).totalElements,1)
})
