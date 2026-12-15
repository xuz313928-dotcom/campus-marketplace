import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {createRequire} from 'node:module'
import {pageAccount,createPageSession} from '../src/lib/page-session.mjs'
import {canConfirmOnline,canReviewReservation} from '../src/lib/transaction.mjs'
const require=createRequire(import.meta.url),vue=require('vue')
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}}
const fixture=(extra={})=>({id:11,orderNo:'ORD-1',status:'PENDING_PAYMENT',viewerRole:'BUYER',deliveryMethod:'EXPRESS',receiverName:'测试收件人',receiverPhone:'13800000000',receiverAddress:'单元测试地址',buyerNote:'测试备注',...extra})
const ready=async(path)=>path==='/payment/availability'?{available:true}:fixture()
function page(request=ready,options={}){
 const file=fs.readFileSync(new URL('../src/pages/orders/detail.vue',import.meta.url),'utf8')
 const source=file.match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'').replace(/\/\/ #ifndef H5[\s\S]*?\/\/ #endif/g,'')
 const scope=vue.effectScope(),auth=vue.reactive({accessToken:'first',user:{id:1}}),hooks={},messages=[],payments=[]
 const value=scope.run(()=>vm.runInNewContext(source+';({load,cancelOrder,receive,pay,checkPayment,paymentReturned,ship,review,refund,addEvidence,orderNo,order,loading,busy,error,actionError,receiverName,receiverPhone,receiverAddress,note,reviewContent,refundOpen,refundReason,evidence,paymentAvailability,trackingNumber,companyIndex,rating,guidance,logistics,logisticsLoading,logisticsError,loadLogistics,reviewSubmitting,reviewError,hasFooterAction,footerVisible,editingField,focusField,blurField,toggleRefund,needsSync,canApplyRefund,refundProgress,deliveryLabel,deliveryMethod,showLogistics})',{
  ...vue,pageAccount,createPageSession,auth,request,query:()=>'',requireAuth:()=>!!auth.accessToken,
  canConfirmOnline,canReviewReservation:item=>canReviewReservation(item,options.now?options.now():Date.now()),confirm:options.confirm||(async()=>true),notify:m=>messages.push(m),
  uploadImages:options.uploadImages||(async()=>[]),openAlipay:url=>payments.push(url),go:()=>{},money:String,time:String,media:String,statusText:String,creditMessage:String,reviewUnavailableText:String,
  onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onBeforeUnmount:fn=>hooks.unmount=fn
 }))
 hooks.load({orderNo:'ORD-1'})
 return{...value,auth,hooks,messages,payments,close:()=>{hooks.unmount?.();scope.stop()}}
}
test('切换账号立即清除旧订单、收货表单与售后凭证',async()=>{
 const p=page()
 try{await p.load();p.reviewContent.value='原账号评价';p.refundOpen.value=true;p.refundReason.value='原账号原因';p.evidence.value=['/private-old'];p.auth.user={id:2}
  assert.equal(p.order.value,null);assert.equal(p.receiverName.value,'');assert.equal(p.receiverPhone.value,'');assert.equal(p.receiverAddress.value,'');assert.equal(p.note.value,'');assert.equal(p.reviewContent.value,'');assert.equal(p.refundReason.value,'');assert.equal(p.refundOpen.value,false);assert.equal(p.evidence.value.length,0);assert.equal(p.paymentAvailability.value,null)
 }finally{p.close()}
})
test('旧账号迟到的订单响应不能回填当前页面',async()=>{
 const pending=deferred(),p=page(()=>pending.promise)
 try{const job=p.load();p.auth.user={id:2};pending.resolve(fixture());await job;assert.equal(p.order.value,null);assert.equal(p.receiverAddress.value,'');assert.equal(p.loading.value,false)}finally{p.close()}
})
test('确认取消弹窗期间切换账号，不发送旧订单操作',async()=>{
 const modal=deferred(),writes=[],p=page(async(path,method)=>{if(method==='POST'){writes.push(path);return{}}return ready(path)},{confirm:()=>modal.promise})
 try{await p.load();const job=p.cancelOrder();p.auth.user={id:2};modal.resolve(true);await job;assert.equal(writes.length,0);assert.equal(p.busy.value,false)}finally{p.close()}
})
test('保存交付信息期间切换账号，不继续创建付款或跳转',async()=>{
 const delivery=deferred(),writes=[],p=page(async(path,method)=>{if(method==='POST'){writes.push(path);if(path.endsWith('/delivery'))return delivery.promise;return{paymentUrl:'https://openapi.alipay.com/gateway.do'}}return ready(path)})
 try{await p.load();const job=p.pay();assert.equal(writes.length,1);p.auth.user={id:2};delivery.resolve({});await job;assert.equal(writes.filter(x=>x.endsWith('/pay')).length,0);assert.equal(p.payments.length,0)}finally{p.close()}
})
test('上传结束时已经切换账号，不附加上一账号的凭证',async()=>{
 const upload=deferred(),p=page(ready,{uploadImages:()=>upload.promise})
 try{await p.load();const job=p.addEvidence();p.auth.user={id:2};upload.resolve(['/private-old']);await job;assert.equal(p.evidence.value.length,0);assert.equal(p.busy.value,false)}finally{p.close()}
})
test('正常令牌刷新保留本账号正在编辑的地址和评价',async()=>{
 const p=page()
 try{await p.load();p.receiverAddress.value='尚未保存的地址';p.reviewContent.value='尚未提交';p.auth.accessToken='refreshed';assert.equal(p.receiverAddress.value,'尚未保存的地址');assert.equal(p.reviewContent.value,'尚未提交');assert.equal(p.order.value.id,11)}finally{p.close()}
})
test('刷新失败不继续显示可操作旧订单，重试保留本账号草稿',async()=>{
 let fail=false;const p=page(path=>fail?Promise.reject(new Error('网络中断')):ready(path))
 try{await p.load();p.receiverAddress.value='尚未保存的地址';fail=true;await p.load();assert.equal(p.order.value,null);assert.equal(p.receiverAddress.value,'尚未保存的地址');assert.match(p.error.value,/网络/);fail=false;await p.load();assert.equal(p.receiverAddress.value,'尚未保存的地址');assert.equal(p.order.value.id,11)}finally{p.close()}
})
test('销毁详情页后不回填迟到响应或弹出旧请求错误',async()=>{
 const pending=deferred(),p=page(()=>pending.promise)
 try{const job=p.load();p.hooks.unmount?.();pending.reject(new Error('过期错误'));await job;assert.equal(p.error.value,'');assert.equal(p.order.value,null);assert.equal(p.messages.length,0)}finally{p.close()}
})
test('重复点击确认收货只弹一次并只提交一次',async()=>{
 let dialogs=0,writes=0;const modal=deferred(),p=page(async(path,method)=>{if(method==='POST'){writes++;return{}}return fixture({status:'SHIPPED'})},{confirm:()=>{dialogs++;return modal.promise}})
 try{await p.load();const first=p.receive();await p.receive();assert.equal(dialogs,1);modal.resolve(true);await first;assert.equal(writes,1)}finally{p.close()}
})

test('支付返回参数只显示查询入口，不作为付款凭据',async()=>{
 const writes=[],p=page(async(path,method)=>{if(method==='POST')writes.push(path);return ready(path)})
 try{p.hooks.load({orderNo:'ORD-1',paymentReturn:'1',trade_status:'TRADE_SUCCESS'});await p.load();assert.equal(p.paymentReturned.value,true);assert.equal(p.order.value.status,'PENDING_PAYMENT');assert.equal(writes.length,0)}finally{p.close()}
})

test('主动查单调用真实同步接口并刷新订单，连续点击只提交一次',async()=>{
 const wait=deferred(),writes=[];let paid=false
 const p=page(async(path,method)=>{if(method==='POST'){writes.push(path);const r=await wait.promise;paid=true;return r}return path==='/payment/availability'?{available:true}:fixture({paymentMethod:'ALIPAY',status:paid?'PAID':'PENDING_PAYMENT'})})
 try{await p.load();const first=p.checkPayment();await p.checkPayment();assert.deepEqual(writes,['/payment/status/ORD-1/sync']);wait.resolve({status:'SUCCESS',message:'支付宝已确认付款'});await first;assert.equal(p.order.value.status,'PAID');assert.equal(p.messages.at(-1),'支付宝已确认付款');assert.equal(p.busy.value,false)}finally{p.close()}
})

test('查单失败保留待付款状态并提示不确定结果',async()=>{
 const p=page(async(path,method)=>{if(method==='POST')throw new Error('未能确认付款结果，勿重复付款');return ready(path)})
 try{await p.load();await p.checkPayment();assert.equal(p.order.value.status,'PENDING_PAYMENT');assert.match(p.actionError.value,/未能确认/);assert.equal(p.payments.length,0)}finally{p.close()}
})

test('查单时切换账号，忽略旧账号的结果和提示',async()=>{
 const wait=deferred(),p=page(async(path,method)=>method==='POST'?wait.promise:ready(path))
 try{await p.load();const first=p.checkPayment();p.auth.user={id:2};wait.resolve({status:'SUCCESS',message:'旧账号已付款'});await first;assert.equal(p.order.value,null);assert.equal(p.messages.length,0)}finally{p.close()}
})
test('从支付宝返回后主动查单，成功后刷新为已付款',async()=>{
 const writes=[];let paid=false;
 const p=page(async(path,method)=>{if(method==='POST'){writes.push(path);paid=true;return{status:'SUCCESS',message:'支付宝已确认付款'}}return path==='/payment/availability'?{available:true,resultMode:'QUERY'}:fixture({status:paid?'PAID':'PENDING_PAYMENT',paymentMethod:'ALIPAY'})})
 try{p.hooks.load({orderNo:'ORD-1',paymentReturn:'1'});await p.hooks.show();assert.deepEqual(writes,['/payment/status/ORD-1/sync']);assert.equal(p.order.value.status,'PAID');assert.equal(p.paymentReturned.value,false)}finally{p.close()}
})

test('返回页加载期间离开，不在后台触发旧页面查单',async()=>{
 const pending=deferred(),writes=[],p=page(async(path,method)=>{if(method==='POST')writes.push(path);return pending.promise})
 try{p.hooks.load({orderNo:'ORD-1',paymentReturn:'1'});const job=p.hooks.show();p.hooks.hide();pending.resolve(fixture({paymentMethod:'ALIPAY'}));await job;assert.equal(writes.length,0)}finally{p.close()}
})

test('已付款返回页直接显示本地结果，不重复查单',async()=>{
 const writes=[],p=page(async(path,method)=>{if(method==='POST')writes.push(path);return fixture({status:'PAID',paymentMethod:'ALIPAY'})})
 try{p.hooks.load({orderNo:'ORD-1',paymentReturn:'1'});await p.hooks.show();assert.equal(p.order.value.status,'PAID');assert.equal(writes.length,0)}finally{p.close()}
})

test('物流独立读取不阻塞订单，完整保留真实运单与不可查询提示',async()=>{
 const wait=deferred(),calls=[],p=page(async path=>{calls.push(path);return path==='/logistics/order/11'?wait.promise:fixture({status:'SHIPPED'})})
 try{
  await p.load();assert.equal(p.loading.value,false);assert.equal(p.order.value.status,'SHIPPED');assert.equal(p.logisticsLoading.value,true)
  const record={orderId:11,trackingNumber:'TEST-WAYBILL-11',logisticsCompany:'SHUNFENG',status:'PENDING',trackingAvailable:false,trackingMessage:'未配置物流服务，仅保留卖家登记的单号',trackRecords:[]}
  wait.resolve(record);await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(calls,['/orders/ORD-1','/logistics/order/11']);assert.deepEqual(p.logistics.value,record);assert.equal(p.logisticsLoading.value,false);assert.equal(p.logistics.value.trackRecords.length,0)
 }finally{p.close()}
})

test('物流读取失败不抹除订单，重试可恢复真实轨迹',async()=>{
 let fail=true;const p=page(async path=>{
  if(path.startsWith('/logistics/')){if(fail)throw Error('物流服务暂不可用');return {orderId:11,trackingNumber:'TEST-WAYBILL-11',trackingAvailable:true,trackRecords:[{time:'2026-01-01T09:00:00',location:'测试转运站',statusDesc:'测试已揽收'}]}}
  return fixture({status:'SHIPPED'})
 })
 try{
  await p.load();await new Promise(resolve=>setImmediate(resolve))
  assert.equal(p.order.value.id,11);assert.equal(p.error.value,'');assert.equal(p.loading.value,false);assert.equal(p.logisticsError.value,'物流服务暂不可用')
  fail=false;await p.loadLogistics();assert.equal(p.logisticsError.value,'');assert.equal(p.logistics.value.trackRecords[0].statusDesc,'测试已揽收')
 }finally{p.close()}
})

test('离页或换账号后迟到的物流响应不能回填',async()=>{
 for(const invalidate of [p=>p.hooks.hide(),p=>{p.auth.user={id:2}}]){
  const wait=deferred(),p=page(async path=>path.startsWith('/logistics/')?wait.promise:fixture({status:'SHIPPED'}))
  try{await p.load();invalidate(p);wait.resolve({orderId:11,trackingNumber:'PREVIOUS-ACCOUNT'});await new Promise(resolve=>setImmediate(resolve));assert.equal(p.logistics.value,null);assert.equal(p.logisticsLoading.value,false);assert.equal(p.logisticsError.value,'')}finally{p.close()}
 }
})

test('卖家或已付款状态不能被迟到按钮再次付款或取消',async()=>{
 for(const state of [{viewerRole:'SELLER',status:'PENDING_PAYMENT'},{viewerRole:'BUYER',status:'PAID'}]){
  const writes=[],p=page(async(path,method)=>{if(method==='POST'){writes.push(path);return {paymentUrl:'https://openapi.alipay.com/gateway.do'}}return fixture(state)})
  try{
   await p.load();p.paymentAvailability.value={available:true};await p.pay();await p.cancelOrder()
   assert.equal(writes.length,0);assert.equal(p.payments.length,0)
   if(state.viewerRole==='SELLER')assert.match(p.guidance.value,/等待买家/)
  }finally{p.close()}
 }
})

test('发货只对待发货卖家生效，传递真实填写的公司与单号',async()=>{
 for(const state of [{viewerRole:'BUYER',status:'PAID'},{viewerRole:'SELLER',status:'SHIPPED'},{viewerRole:'SELLER',status:'PAID'}]){
  const writes=[],p=page(async(path,method,body)=>{if(method==='POST'){writes.push({path,body});return {}}return fixture(state)})
  try{
   await p.load();p.trackingNumber.value='  TEST-WAYBILL-11  ';p.companyIndex.value=0;await p.ship()
   if(state.viewerRole==='SELLER'&&state.status==='PAID'){
    assert.equal(writes.length,1);assert.equal(writes[0].path,'/orders/ORD-1/ship');assert.equal(writes[0].body.company,'SHUNFENG');assert.equal(writes[0].body.trackingNumber,'TEST-WAYBILL-11')
   }else assert.equal(writes.length,0)
  }finally{p.close()}
 }
})

test('线上评价保持必填约束，成功提交后刷新真实互评状态并清空草稿',async()=>{
 const writes=[];let reviewed=false
 const p=page(async(path,method,body)=>{
  if(path==='/reviews'&&method==='POST'){writes.push({path,body});reviewed=true;return {}}
  if(path.startsWith('/logistics/'))return {orderId:11,trackRecords:[]}
  return fixture({status:'COMPLETED',hasReviewed:reviewed,canReview:!reviewed})
 })
 try{
  await p.load();p.reviewContent.value='   ';await p.review();assert.equal(writes.length,0);assert.match(p.actionError.value,/填写评价/)
  p.rating.value=4;p.reviewContent.value='  物品与描述一致，沟通顺利  ';await p.review()
  assert.equal(writes.length,1);assert.equal(writes[0].body.orderId,11);assert.equal(writes[0].body.rating,4);assert.equal(writes[0].body.content,'物品与描述一致，沟通顺利');assert.equal(writes[0].body.isAnonymous,false);assert.equal(p.reviewContent.value,'');assert.equal(p.order.value.hasReviewed,true)
  p.auth.user={id:2};await p.review();await p.receive();assert.equal(writes.length,1)
 }finally{p.close()}
})

test('退款失败只显示在操作提示，评价失败使用独立错误与提交状态',async()=>{
 const wait=deferred(),started=deferred(),p=page(async(path,method)=>{
  if(path==='/reviews'&&method==='POST'){started.resolve();return wait.promise}
  if(path.endsWith('/refunds')&&method==='POST')throw Error('退款服务暂不可用')
  if(path.startsWith('/logistics/'))return {orderId:11,trackRecords:[]}
  return fixture({status:'COMPLETED',hasReviewed:false,canReview:true})
 })
 try{
  await p.load();p.refundReason.value='测试退款原因';await p.refund()
  assert.equal(p.actionError.value,'退款服务暂不可用');assert.equal(p.reviewError.value,'');assert.equal(p.reviewSubmitting.value,false)
  p.reviewContent.value='测试真实评价';const job=p.review();await started.promise;assert.equal(p.reviewSubmitting.value,true);assert.equal(p.busy.value,true)
  wait.reject(Error('评价服务暂不可用'));await job
  assert.equal(p.reviewError.value,'评价服务暂不可用');assert.equal(p.actionError.value,'评价服务暂不可用');assert.equal(p.reviewSubmitting.value,false);assert.equal(p.reviewContent.value,'测试真实评价')
 }finally{p.close()}
})

test('评价提交途中换账号，旧失败不能回填评价提示或提交状态',async()=>{
 const wait=deferred(),started=deferred(),p=page(async(path,method)=>{
  if(path==='/reviews'&&method==='POST'){started.resolve();return wait.promise}
  if(path.startsWith('/logistics/'))return {orderId:11,trackRecords:[]}
  return fixture({status:'COMPLETED',hasReviewed:false,canReview:true})
 })
 try{
  await p.load();p.reviewContent.value='原账号评价';const job=p.review();await started.promise;assert.equal(p.reviewSubmitting.value,true)
  p.auth.user={id:2};assert.equal(p.reviewSubmitting.value,false);wait.reject(Error('旧评价失败'));await job
  assert.equal(p.reviewError.value,'');assert.equal(p.actionError.value,'');assert.equal(p.reviewContent.value,'');assert.equal(p.reviewSubmitting.value,false);assert.equal(p.messages.length,0)
 }finally{p.close()}
})

test('离页返回后旧取消或收货确认框不提交，也不清除新操作的忙碌状态',async()=>{
 for(const action of ['cancelOrder','receive']){
  const oldModal=deferred(),newModal=deferred(),writes=[];let dialogs=0
  const p=page(async(path,method)=>{
   if(method==='POST'){writes.push(path);return {}}
   if(path==='/payment/availability')return {available:true}
   if(path.startsWith('/logistics/'))return {orderId:11,trackRecords:[]}
   return fixture({status:action==='receive'?'SHIPPED':'PENDING_PAYMENT'})
  },{confirm:()=>++dialogs===1?oldModal.promise:newModal.promise})
  try{
   await p.load();const old=p[action]();assert.equal(p.busy.value,true);p.hooks.hide();assert.equal(p.busy.value,false)
   await p.hooks.show();const current=p[action]();assert.equal(p.busy.value,true)
   oldModal.resolve(true);await old;assert.equal(writes.length,0);assert.equal(p.busy.value,true)
   newModal.resolve(false);await current;assert.equal(writes.length,0);assert.equal(p.busy.value,false)
  }finally{p.close()}
 }
})

test('保存地址期间真正离页，返回后旧支付步骤不得创建付款或打开收银台',async()=>{
 const wait=deferred(),writes=[],p=page(async(path,method)=>{
  if(method==='POST'){writes.push(path);if(path.endsWith('/delivery'))return wait.promise;return {paymentUrl:'https://openapi.alipay.com/gateway.do'}}
  return ready(path)
 })
 try{
  await p.load();const job=p.pay();assert.deepEqual(writes,['/orders/ORD-1/delivery'])
  p.hooks.hide();await p.hooks.show();wait.resolve({});await job
  assert.deepEqual(writes,['/orders/ORD-1/delivery']);assert.equal(p.payments.length,0);assert.equal(p.busy.value,false)
 }finally{p.close()}
})

test('图片选择器临时隐藏页面仍可附加凭证，不显示评价提交中',async()=>{
 const wait=deferred(),p=page(ready,{uploadImages:()=>wait.promise})
 try{
  await p.load();const job=p.addEvidence();p.hooks.hide();await p.hooks.show()
  assert.equal(p.busy.value,true);assert.equal(p.reviewSubmitting.value,false)
  wait.resolve(['/private/current-account']);await job
  assert.equal(p.evidence.value.length,1);assert.equal(p.evidence.value[0],'/private/current-account');assert.equal(p.busy.value,false)
 }finally{p.close()}
})

test('服务端错误包含 cancel 单词仍反馈给用户',async()=>{
 const p=page(async(path,method)=>{if(method==='POST')throw Error('cancel request rejected: order has been paid');return ready(path)})
 try{await p.load();await p.cancelOrder();assert.equal(p.actionError.value,'cancel request rejected: order has been paid');assert.equal(p.messages.at(-1),p.actionError.value);assert.equal(p.busy.value,false)}finally{p.close()}
})

test('明确的图片选择取消保持安静，不当作服务端失败',async()=>{
 const p=page(ready,{uploadImages:async()=>{throw {errMsg:'chooseImage:fail cancel',message:'user cancel'}}})
 try{await p.load();await p.addEvidence();assert.equal(p.actionError.value,'');assert.equal(p.messages.length,0);assert.equal(p.busy.value,false)}finally{p.close()}
})

test('评价写入离页后保留在途锁，真实核对结束前不允许重复提交且失败草稿可重试',async()=>{
 for(const returnBeforeResponse of [true,false]){
  const oldRequest=deferred(),newRequest=deferred(),oldStarted=deferred(),newStarted=deferred();let writes=0,reviewed=false;
  const p=page(async(path,method)=>{
   if(path==='/reviews'&&method==='POST'){
    const first=++writes===1;(first?oldStarted:newStarted).resolve();
    await(first?oldRequest.promise:newRequest.promise);reviewed=true;return {};
   }
   if(path.startsWith('/logistics/'))return {orderId:11,trackRecords:[]};
   return fixture({status:'COMPLETED',hasReviewed:reviewed,canReview:!reviewed});
  });
  try{
   await p.load();p.reviewContent.value='等待核对的评价';const old=p.review();await oldStarted.promise;p.hooks.hide();
   assert.equal(p.busy.value,true);assert.equal(p.needsSync.value,true);
   await p.review();assert.equal(writes,1);
   if(returnBeforeResponse)await p.hooks.show();
   oldRequest.reject(Error('过期页面的请求失败'));await old;
   if(!returnBeforeResponse){assert.equal(p.busy.value,true);await p.hooks.show();}
   assert.equal(p.busy.value,false);assert.equal(p.needsSync.value,false);assert.equal(p.reviewError.value,'');assert.equal(p.reviewContent.value,'等待核对的评价');
   const current=p.review();await newStarted.promise;assert.equal(writes,2);newRequest.resolve({});await current;
   assert.equal(p.reviewSubmitting.value,false);assert.equal(p.busy.value,false);assert.equal(p.reviewContent.value,'');
  }finally{p.close();}
 }
});

test('输入收货信息或售后文字时不显示付款确认栏，离页与换账号清除旧焦点', async () => {
 const p=page();
 try {
  await p.load();assert.equal(p.footerVisible.value,true);
  p.focusField('receiverName');assert.equal(p.hasFooterAction.value,true);assert.equal(p.footerVisible.value,false);
  p.focusField('receiverAddress');p.blurField('receiverName');assert.equal(p.footerVisible.value,false);
  p.blurField('receiverAddress');assert.equal(p.footerVisible.value,true);
  p.order.value.status='SHIPPED';p.refundOpen.value=true;p.focusField('refundReason');p.toggleRefund();
  assert.equal(p.editingField.value,'');assert.equal(p.refundOpen.value,false);assert.equal(p.footerVisible.value,true);
  p.focusField('note');p.hooks.hide();assert.equal(p.editingField.value,'');
  p.focusField('note');p.auth.user={id:2};assert.equal(p.editingField.value,'');assert.equal(p.footerVisible.value,false);
 }finally{p.close();}
});

test('不可修改的订单评价提交前再次确认，取消后保留评分和草稿', async () => {
 const writes=[],prompts=[];
 const p=page(async(path,method)=>{if(method==='POST'){writes.push(path);return{}}return fixture({status:'COMPLETED',canReview:true,hasReviewed:false});},{confirm:async(title,content)=>{prompts.push({title,content});return false;}});
 try {
  await p.load();p.rating.value=4;p.reviewContent.value='按实物评价，沟通顺畅';
  await p.review();assert.equal(prompts.length,1);assert.match(prompts[0].title,/4 星/);assert.match(prompts[0].content,/不支持修改/);
  assert.equal(writes.length,0);assert.equal(p.reviewContent.value,'按实物评价，沟通顺畅');assert.equal(p.rating.value,4);
  assert.equal(p.reviewSubmitting.value,false);assert.equal(p.busy.value,false);
 }finally{p.close();}
});


test('另一端已付款导致取消被拒后重新读取真实状态，保留尚未保存的本账号地址', async () => {
 let paid=false;const calls=[];
 const p=page(async(path,method)=>{
  calls.push([path,method]);
  if(method==='POST'){paid=true;throw Error('订单已经付款，不能取消');}
  if(path==='/payment/availability')return {available:true};
  return fixture({status:paid?'PAID':'PENDING_PAYMENT'});
 });
 try {
  await p.load();p.receiverAddress.value='尚未保存的真实地址';await p.cancelOrder();
  assert.equal(p.order.value.status,'PAID');assert.equal(p.footerVisible.value,false);
  assert.equal(p.receiverAddress.value,'尚未保存的真实地址');assert.equal(p.actionError.value,'订单已经付款，不能取消');
  assert.equal(calls.filter(([path,method])=>path==='/orders/ORD-1'&&!method).length,2);
 }finally{p.close();}
});

test('评价等待确认期间重复点击只弹一次，确认后只发送一次并使用确认时的草稿快照', async () => {
 const modal=deferred(),writes=[];let dialogs=0,reviewed=false;
 const p=page(async(path,method,body)=>{
  if(path==='/reviews'&&method==='POST'){writes.push(body);reviewed=true;return {};}
  if(path.startsWith('/logistics/'))return {orderId:11,trackRecords:[]};
  return fixture({status:'COMPLETED',hasReviewed:reviewed,canReview:!reviewed});
 },{confirm:()=>{dialogs++;return modal.promise;}});
 try {
  await p.load();p.rating.value=3;p.reviewContent.value='确认前填写的真实体验';
  const job=p.review();await p.review();assert.equal(dialogs,1);assert.equal(writes.length,0);
  modal.resolve(true);await job;assert.equal(writes.length,1);assert.equal(writes[0].rating,3);assert.equal(writes[0].content,'确认前填写的真实体验');
  assert.equal(p.reviewContent.value,'');assert.equal(p.reviewSubmitting.value,false);assert.equal(p.busy.value,false);
 }finally{p.close();}
});


test('订单评价确认等待期间越过截止时间，不发送过期评价且保留草稿', async () => {
 let now=Date.now(),writes=0;const deadline=now+1000,modal=deferred();
 const p=page(async(path,method)=>{
  if(method==='POST'){writes++;return {};}
  if(path.startsWith('/logistics/'))return {orderId:11,trackRecords:[]};
  return fixture({status:'COMPLETED',hasReviewed:false,canReview:now<=deadline,reviewDeadline:new Date(deadline).toISOString()});
 },{now:()=>now,confirm:()=>modal.promise});
 try {
  await p.load();p.rating.value=4;p.reviewContent.value='保留未提交的评价';const job=p.review();now=deadline+1;modal.resolve(true);await job;
  assert.equal(writes,0);assert.match(p.reviewError.value,/评价窗口已结束/);assert.equal(p.reviewContent.value,'保留未提交的评价');assert.equal(p.rating.value,4);assert.equal(p.order.value.canReview,false);
 }finally{p.close();}
});


test('隐藏期间评价已成功入库，返回真实刷新为已评价且不能再提交',async()=>{
 const wait=deferred(),started=deferred();let reviewed=false,writes=0,reads=0;
 const p=page(async(path,method)=>{
  if(path==='/reviews'&&method==='POST'){writes++;started.resolve();await wait.promise;reviewed=true;return {};}
  if(path.startsWith('/logistics/'))return {orderId:11,trackRecords:[]};
  reads++;return fixture({status:'COMPLETED',hasReviewed:reviewed,canReview:!reviewed});
 });
 try{
  await p.load();p.reviewContent.value='已发出的评价';const job=p.review();await started.promise;p.hooks.hide();
  wait.resolve({});await job;assert.equal(p.busy.value,true);assert.equal(p.needsSync.value,true);assert.equal(p.order.value.hasReviewed,false);
  await p.hooks.show();assert.equal(reads,2);assert.equal(p.order.value.hasReviewed,true);assert.equal(p.order.value.canReview,false);
  assert.equal(p.busy.value,false);assert.equal(p.needsSync.value,false);await p.review();assert.equal(writes,1);assert.equal(p.messages.length,0);
 }finally{p.close();}
});

test('支付状态较慢时订单与收货表单先就绪，支付状态随后单独同步',async()=>{const availability=deferred(),p=page(async path=>path==='/payment/availability'?availability.promise:fixture());try{const job=p.load();await new Promise(setImmediate);assert.equal(p.loading.value,false);assert.equal(p.receiverName.value,'测试收件人');assert.equal(p.paymentAvailability.value,null);availability.resolve({available:true});await job;assert.equal(p.paymentAvailability.value.available,true);}finally{p.close();}});


test('已退款订单仍可查发货轨迹，未发货退款不请求物流',async()=>{
 for(const trackingNumber of ['LOCAL-TRACK','']){
  const calls=[]
  const p=page(async path=>{
   if(path.startsWith('/logistics/')){calls.push(path);return {trackingAvailable:true,canSync:true,trackRecords:[]}}
   return fixture({status:'REFUNDED',trackingNumber})
  })
  try{
   await p.load();await new Promise(setImmediate)
   assert.equal(p.showLogistics.value,!!trackingNumber)
   assert.deepEqual(calls,trackingNumber?['/logistics/order/11']:[])
  }finally{p.close()}
 }
})

test('手机端读取无轨迹且允许同步时，实际提交同步请求并保留返回轨迹',async()=>{
 const calls=[],p=page(async(path,options)=>{calls.push({path,options});if(path.endsWith('/sync'))return {orderId:11,trackingAvailable:true,canSync:false,trackRecords:[{statusDesc:'承运商已揽收'}]};if(path.startsWith('/logistics/'))return {orderId:11,trackingAvailable:true,canSync:true,trackRecords:[]};return fixture({status:'SHIPPED'})});
 try{await p.load();await new Promise(r=>setImmediate(r));assert.equal(calls.filter(c=>c.path.endsWith('/sync')).length,1);assert.equal(calls.find(c=>c.path.endsWith('/sync')).options.method,'POST');assert.equal(p.logistics.value.trackRecords[0].statusDesc,'承运商已揽收')}finally{p.close()}
})

test('手机端已有轨迹时只在手动更新并获准查询时提交，不重复自动查单',async()=>{
 let syncCount=0;const p=page(async path=>{if(path.endsWith('/sync')){syncCount++;return {orderId:11,trackingAvailable:true,canSync:false,trackRecords:[]}}if(path.startsWith('/logistics/'))return {orderId:11,trackingAvailable:true,canSync:true,trackRecords:[{statusDesc:'已有轨迹'}]};return fixture({status:'SHIPPED'})});
 try{await p.load();await new Promise(r=>setImmediate(r));assert.equal(syncCount,0);await p.loadLogistics(p.order.value,true);assert.equal(syncCount,1)}finally{p.close()}
})


for(const status of ['APPLIED','PENDING','APPROVED','PROCESSING','EXECUTING','FAILED','REFUNDED'])test('order keeps '+status+' refund progress and blocks a new application',async()=>{
 let writes=0;const p=page(async(path,method)=>{if(method==='POST')writes++;return fixture({status:'PAID',latestRefund:{refundNo:'REF-1',status}})});
 try{await p.load();p.refundReason.value='不能重复提交已有的退款';await p.refund();assert.equal(writes,0);assert.equal(p.canApplyRefund.value,false);assert.ok(p.refundProgress.value);}finally{p.close()}
});
test('rejected refund may be revised and submitted again',async()=>{
 const p=page(async()=>fixture({status:'PAID',latestRefund:{refundNo:'REF-1',status:'REJECTED'}}));
 try{await p.load();assert.equal(p.canApplyRefund.value,true);}finally{p.close()}
});

for(const [extra,label]of [[{goodsType:'VIRTUAL',deliveryMethod:null},'虚拟交付'],[{goodsType:'VIRTUAL',deliveryMethod:'VIRTUAL'},'虚拟交付'],[{deliveryMethod:'SELF_PICKUP'},'当面交付'],[{deliveryMethod:'EXPRESS'},'快递寄送']])test('delivery label matches the saved or virtual selection: '+label,async()=>{
 const p=page(async()=>fixture(extra));try{await p.load();assert.equal(p.deliveryLabel.value,label);}finally{p.close()}
});
test('pending physical order label follows the delivery method being edited',async()=>{
 const p=page();try{await p.load();p.deliveryMethod.value='SELF_PICKUP';assert.equal(p.deliveryLabel.value,'当面交付');p.deliveryMethod.value='EXPRESS';assert.equal(p.deliveryLabel.value,'快递寄送');}finally{p.close()}
});
