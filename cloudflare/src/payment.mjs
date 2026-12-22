import{canUseSandbox,meetupOnly,restrictedSandbox}from'./evidence-origin.mjs';
import{all,one,run,stmt,get,update,updateStatement,create,insertRecord,parse,id,fail,requireUser,participant,now,chinaDate,later}from'./db.mjs';
const GATEWAY='https://openapi-sandbox.dl.alipaydev.com/gateway.do';
const encoder=new TextEncoder();
const decode=value=>Uint8Array.from(atob(String(value).replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0));
const encode=value=>btoa(String.fromCharCode(...new Uint8Array(value)));
const canonical=params=>Object.keys(params).filter(k=>k!=='sign'&&params[k]!==''&&params[k]!=null).sort().map(k=>k+'='+params[k]).join('&');
export function paymentConfig(ctx){let config;try{config=JSON.parse(ctx.env.ALIPAY_CONFIG||'{}');}catch{config={};}if(!config.appId||!config.sellerId||!config.privateKey||!config.publicKey)fail(503,'支付宝沙箱尚未配置完整，请由管理员配置沙箱应用与商户信息');return config;}
async function sign(config,text){const key=await crypto.subtle.importKey('pkcs8',decode(config.privateKey),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);return encode(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(text)));}
export async function verifySignature(config,text,signature){try{const key=await crypto.subtle.importKey('spki',decode(config.publicKey),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);return crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(signature),encoder.encode(text));}catch{return false;}}
async function signedParams(ctx,method,biz,extra={}){const config=paymentConfig(ctx);const params={app_id:config.appId,method,format:'JSON',charset:'utf-8',sign_type:'RSA2',timestamp:chinaDate(now()).slice(0,19).replace('T',' '),version:'1.0',biz_content:JSON.stringify(biz),...extra};params.sign=await sign(config,canonical(params));return params;}
export function responsePayload(source,key){const marker=JSON.stringify(key);const at=source.indexOf(marker);if(at<0)return null;let start=source.indexOf(':',at+marker.length)+1;while(/\s/.test(source[start]))start++;if(source[start]!=='{')return null;let depth=0,inString=false,escape=false;for(let i=start;i<source.length;i++){const ch=source[i];if(inString){if(escape)escape=false;else if(ch==='\\')escape=true;else if(ch==='"')inString=false;}else if(ch==='"')inString=true;else if(ch==='{')depth++;else if(ch==='}'&&!--depth)return source.slice(start,i+1);}return null;}
export async function gateway(ctx,method,biz){const params=await signedParams(ctx,method,biz);// Leave headroom for receipt checks inside the admin request deadline.
 const timeoutMs=method==='alipay.trade.refund'?24000:method==='alipay.trade.fastpay.refund.query'?12000:18000
 let response;try{response=await fetch(GATEWAY,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:new URLSearchParams(params),signal:AbortSignal.timeout(timeoutMs),redirect:'manual'});}catch(error){const category=error?.name==='TimeoutError'||error?.name==='AbortError'?'连接超时':/redirect/i.test(String(error?.message))?'网关要求重定向':'连接异常';fail(502,'支付宝沙箱'+category+'，订单状态未改变，请稍后重试');}if(response.status>=300&&response.status<400){let destination='未知目标';try{const u=new URL(response.headers.get('Location'),GATEWAY);destination=u.origin+u.pathname;}catch{}fail(502,'支付宝沙箱网关重定向至 '+destination+'，未发送凭证，订单未改变');}if(!response.ok)fail(502,'支付宝沙箱网关暂不可用（HTTP '+response.status+'），未更改订单状态');let text
 try{text=await response.text()}catch{fail(502,'支付网关响应中断，请核对渠道结果')}
 let envelope;try{envelope=JSON.parse(text);}catch{fail(502,'支付网关响应格式不正确');}const key=method.replaceAll('.','_')+'_response';const raw=responsePayload(text,key)||responsePayload(text,'error_response');if(!raw||!envelope.sign||!await verifySignature(paymentConfig(ctx),raw,envelope.sign))fail(502,'支付网关响应验签失败，未更改订单状态');return JSON.parse(raw);}
export function cents(value){if(!/^\d+(?:\.\d{1,2})?$/.test(String(value)))fail(502,'支付金额格式不正确');const[a,b='']=String(value).split('.');const amount=Number(a)*100+Number(b.padEnd(2,'0'));if(!Number.isSafeInteger(amount))fail(502,'支付金额超出有效范围');return amount;}
async function order(ctx,number){const r=await one(ctx.db,"SELECT * FROM records WHERE kind='order' AND json_extract(body,'$.orderNo')=? AND deleted_at IS NULL",[number]);if(!r)fail(404,'订单不存在');return r;}
async function applyPaid(ctx,record,result,source){const b=parse(record.body),config=paymentConfig(ctx);if(!result.trade_no||result.out_trade_no!==b.orderNo||cents(result.total_amount)!==cents(Number(b.actualAmount).toFixed(2))||result.seller_id&&String(result.seller_id)!==String(config.sellerId))fail(400,'支付结果与订单或商户不匹配');if(b.alipayTradeNo&&result.trade_no!==b.alipayTradeNo)fail(409,'订单渠道流水不匹配');
 // A late notification is evidence of delivery, never a second state transition.
 async function alreadyPaid(current) {
  if (source === 'NOTIFY') {
   const stamp = now();
   await run(ctx.db, `UPDATE records SET body=json_set(body,'$.notificationVerifiedAt',?),revision=revision+1,updated_at=?
    WHERE kind='paymentLog' AND state='VERIFIED' AND deleted_at IS NULL AND goods_id=?
      AND json_extract(body,'$.orderNo')=? AND json_extract(body,'$.tradeNo')=?
      AND json_extract(body,'$.notificationVerifiedAt') IS NULL`,
    [stamp,stamp,current.goods_id,result.out_trade_no,result.trade_no]);
  }
  return current;
 }
 if(['PAID','SHIPPED','DELIVERED','COMPLETED','REFUNDING','REFUNDED'].includes(record.state))return alreadyPaid(record);
 if(record.state!=='PENDING_PAYMENT')fail(409,'订单已关闭，需要管理员核对渠道流水');const paymentTime=now();const journal=insertRecord(ctx.db,'paymentLog',{orderNo:b.orderNo,tradeNo:result.trade_no,status:'TRADE_SUCCESS',amount:b.actualAmount,source,verified:true,...(source==='NOTIFY'?{notificationVerifiedAt:paymentTime}:{})},{ownerId:record.owner_id,peerId:record.peer_id,goodsId:record.goods_id,title:record.title,state:'VERIFIED'});
 try{
  return await update(ctx.db,record,{...b,paymentTime,paymentMethod:'ALIPAY',alipayTradeNo:result.trade_no,paymentStarted:true,paymentVerified:true,paymentSandbox:true},'PAID',record.title,[journal])
 }catch(error){
  // A verified notification and a query can both read the same unpaid revision.
  const current=await get(ctx.db,'order',record.id),saved=parse(current.body)
  if(current.revision!==record.revision&&saved.paymentVerified===true&&saved.alipayTradeNo===result.trade_no&&
     saved.orderNo===result.out_trade_no&&cents(saved.actualAmount)===cents(result.total_amount))return alreadyPaid(current)
  throw error
 }
}
export async function queryPayment(ctx,record){const b=parse(record.body);const result=await gateway(ctx,'alipay.trade.query',{out_trade_no:b.orderNo});if(result.code!=='10000'){if(result.sub_code==='ACQ.TRADE_NOT_EXIST')return{paid:false,tradeStatus:'NOT_EXIST',record};const reason=String(result.sub_code||result.code);
    const suffix=/^[A-Za-z0-9_.-]{1,64}$/.test(reason)?'（'+reason+'）':'';
    fail(502,'支付宝沙箱查单失败'+suffix+'，请稍后查询，勿重复付款');}if(result.out_trade_no!==b.orderNo||cents(result.total_amount)!==cents(Number(b.actualAmount).toFixed(2)))fail(502,'支付查单返回的订单或金额不匹配');if(['TRADE_SUCCESS','TRADE_FINISHED'].includes(result.trade_status)){const updated=await applyPaid(ctx,record,result,'QUERY');return{paid:true,tradeStatus:result.trade_status,record:updated};}return{paid:false,tradeStatus:result.trade_status,record};}
// Recover missed server notifications even if the buyer closed the checkout tab.
export async function reconcilePayments(env) {
  if (!env.ALIPAY_CONFIG) return;
  const db=env.DB;
  const pending=await all(db,`SELECT * FROM records WHERE kind='order' AND state='PENDING_PAYMENT'
    AND deleted_at IS NULL AND json_extract(body,'$.paymentStarted')=1
    AND json_extract(body,'$.paymentMethod')='ALIPAY'
    AND created_at>=? ORDER BY random() LIMIT 4`,[later(-86400000)]);
  const refunds=await all(db,`SELECT * FROM records WHERE kind='refund' AND state='EXECUTING'
    AND deleted_at IS NULL ORDER BY random() LIMIT 4`);
  await Promise.allSettled([
    ...pending.map(record=>queryPayment({db,env},record)),
    ...refunds.map(record=>refundPayment({db,env},record,{receiptOnly:true}))
  ]);
}
export async function closePayment(ctx,record){const state=await queryPayment(ctx,record);if(state.paid)fail(409,'订单已支付，请刷新后申请售后');if(state.tradeStatus==='NOT_EXIST'||state.tradeStatus==='TRADE_CLOSED')return;const result=await gateway(ctx,'alipay.trade.close',{out_trade_no:parse(record.body).orderNo});if(result.code!=='10000')fail(502,'未确认渠道交易关闭，暂不取消本地订单');}
// A closed trade alone is not proof: require previously verified payment, matching channel identity and a full amount.
async function priorFullRefund(ctx,trade,refund,amount){
 const b=parse(trade.body);if(!b.paymentVerified||!b.paymentTime||!b.alipayTradeNo||!['PAID','SHIPPED','DELIVERED','COMPLETED','REFUNDING'].includes(trade.state)||cents(amount.toFixed(2))!==cents(Number(b.actualAmount).toFixed(2)))return null;
 if(await one(ctx.db,"SELECT 1 FROM records WHERE kind='refund' AND state='REFUNDED' AND deleted_at IS NULL AND id<>? AND CAST(json_extract(body,'$.tradeId') AS INTEGER)=?",[refund.id,trade.id]))return null;
 const q=await gateway(ctx,'alipay.trade.query',{out_trade_no:b.orderNo}),config=paymentConfig(ctx);
 if(q.code!=='10000'||q.trade_status!=='TRADE_CLOSED'||q.out_trade_no!==b.orderNo||q.trade_no!==b.alipayTradeNo||cents(q.total_amount)!==cents(Number(b.actualAmount).toFixed(2))||q.seller_id&&String(q.seller_id)!==String(config.sellerId))return null;
 return{channelResolution:'PRIOR_FULL_REFUND',refundRequestSucceeded:false,channelTradeNo:q.trade_no,channelTradeStatus:q.trade_status,channelCheckedAt:now()};
}
// A lost response does not mean the channel failed. Reconcile the exact request first.
async function queryRefundReceipt(ctx,order,request,amount,retryRead=false){
 const read=()=>gateway(ctx,'alipay.trade.fastpay.refund.query',{
  out_trade_no:order.orderNo,out_request_no:request.refundNo,query_options:['gmt_refund_pay']
 })
 // Bound background recovery to one additional read. Never retry a money transfer here.
 let q
 try{q=await read()}catch(error){
  if(!retryRead||error.status!==502)throw error
 }
 if(retryRead&&(!q||q.code==='20000'))q=await read()
 // The sandbox can return a signed success envelope without any refund fields.
 // This never confirms money movement. Any retry must use the existing request number.
 if(q.code==='40004'&&q.sub_code==='ACQ.REFUND_NOT_EXIST')return null
 if(q.code==='10000'&&Object.keys(q).every(k=>k==='code'||k==='msg'))return null
 if(q.code!=='10000'||q.refund_status!=='REFUND_SUCCESS'||!request.refundNo||
    q.out_request_no!==request.refundNo||q.out_trade_no!==order.orderNo||q.trade_no!==order.alipayTradeNo||
    cents(q.total_amount)!==cents(order.actualAmount)||cents(q.refund_amount)!==cents(amount)){
  fail(502,'原退款单尚未核实，请稍后核对')
 }
 return {channelResolution:'REFUND_QUERY',channelTradeNo:q.trade_no,channelCheckedAt:now()}
}
async function checkLateReceipt(ctx,refundId){
 await new Promise(resolve=>setTimeout(resolve,4000))
 const current=await get(ctx.db,'refund',refundId)
 if(current.state!=='EXECUTING')return
 try{await refundPayment(ctx,current,{receiptOnly:true,retryRead:false})}
 catch(error){if(error.status!==502)throw error} // Scheduled reconciliation will check again.
}

// An old approval screen must never turn an in-flight refund into another transfer.
export async function approveRefund(ctx,record){
 const {operation='approve',revision}=ctx.body||{}
 if(record.state==='REFUNDED')return refundPayment(ctx,record)
 const mayRetry=r=>{
  const started=parse(r.body).executionStartedAt
  return !started||Date.now()-Date.parse(started)>=60000
 }
 if(operation==='check'){
  if(record.state!=='EXECUTING')fail(409,'退款状态已改变，请刷新原单')
  const settled=await refundPayment(ctx,record,{receiptOnly:true})
  if(settled)return settled
  const current=await get(ctx.db,'refund',record.id)
  if(current.state==='REFUNDED')return refundPayment(ctx,current)
  return {status:'PROCESSING',revision:current.revision,retryAllowed:current.state==='EXECUTING'&&current.revision===record.revision&&mayRetry(current)}
 }
 if(operation==='retry'){
  if(record.state!=='EXECUTING'||record.revision!==revision||!mayRetry(record))fail(409,'请先核对原退款单，首次提交后至少等待一分钟')
  // Retry only the receipt lookup on a transient gateway error, never the transfer.
  return refundPayment(ctx,record,{retryRead:true})
 }else if(operation!=='approve'||record.state==='EXECUTING'){
  fail(409,'退款已在处理，请刷新后核对原退款单')
 }
 return refundPayment(ctx,record)
}

export async function refundPayment(ctx,refund,{receiptOnly=false,retryRead=receiptOnly}={}){const rb=parse(refund.body);if(refund.state==='REFUNDED')return{...rb,id:refund.id,status:'REFUNDED'};if(!['PENDING','APPROVED','EXECUTING'].includes(refund.state))fail(409,'当前退款申请不能执行');let trade=await get(ctx.db,'order',rb.tradeId);const b=parse(trade.body);if(!b.paymentVerified||!b.alipayTradeNo)fail(409,'没有经渠道核实的支付记录');const amount=Number(rb.refundAmount??rb.amount);if(!/^\d+(?:\.\d{1,2})?$/.test(String(rb.refundAmount??rb.amount)))fail(400,'退款金额最多保留两位小数');if(!Number.isFinite(amount)||amount<=0||amount>Number(b.actualAmount))fail(400,'退款金额不正确');
 let recovered=refund.state==='EXECUTING'?await queryRefundReceipt(ctx,b,rb,amount,retryRead):null
 // Scheduled reconciliation may settle a signed receipt, never send money.
 if(receiptOnly&&!recovered)return null
 if(!recovered){
  refund=await update(ctx.db,refund,{...rb,executionStartedAt:now()},'EXECUTING')
  let result
  try{
   result=await gateway(ctx,'alipay.trade.refund',{out_trade_no:b.orderNo,out_request_no:rb.refundNo,refund_amount:amount.toFixed(2),refund_reason:rb.reason||'平台审核退款'})
  }catch(error){
   if(error.status!==502)throw error
  }
  // A signed system error is also inconclusive. Apply the same read-only recovery budget.
  if(!result||result.code==='20000'){
   try{recovered=await queryRefundReceipt(ctx,b,rb,amount)}catch(checkError){if(checkError.status!==502)throw checkError}
   if(!recovered){
    // A late receipt can arrive after the first lookup. Only read it, never repeat the transfer.
    if(ctx.execution?.waitUntil)ctx.execution.waitUntil(checkLateReceipt(ctx,refund.id))
    fail(502,'渠道未确认退款结果，请稍后核对原退款单')
   }
  }
  if(!recovered&&result.code!=='10000'){
   if(result.sub_code==='ACQ.TRADE_HAS_CLOSE')recovered=await priorFullRefund(ctx,trade,refund,amount)
   if(!recovered)fail(502,'渠道尚未确认退款完成，申请保留待核对状态')
  }else if(!recovered&&(result.out_trade_no!==b.orderNo||result.trade_no!==b.alipayTradeNo||cents(result.refund_fee)!==cents(amount.toFixed(2))))fail(502,'渠道退款结果与申请不匹配，需管理员核对')
 }
 const full=cents(amount.toFixed(2))===cents(Number(b.actualAmount).toFixed(2));trade=await get(ctx.db,'order',trade.id);const tradeBody={...parse(trade.body),pendingCaseCount:Math.max(0,(parse(trade.body).pendingCaseCount||0)-1),refundedAmount:amount};refund=await get(ctx.db,'refund',refund.id);if(refund.state==='REFUNDED')return{...parse(refund.body),id:refund.id,status:refund.state};await ctx.db.batch([...(recovered?[stmt(ctx.db,"INSERT INTO transaction_guards(value) SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM records WHERE kind='refund' AND state='REFUNDED' AND deleted_at IS NULL AND id<>? AND CAST(json_extract(body,'$.tradeId') AS INTEGER)=?) THEN 1 ELSE 0 END",[refund.id,trade.id])]:[]),updateStatement(ctx.db,refund,{...parse(refund.body),refundedAt:now(),channelVerified:true,...recovered},'REFUNDED'),stmt(ctx.db,'INSERT INTO transaction_guards(value) VALUES(changes())'),updateStatement(ctx.db,trade,tradeBody,full?'REFUNDED':trade.state),stmt(ctx.db,'INSERT INTO transaction_guards(value) VALUES(changes())'),stmt(ctx.db,"UPDATE credit_events SET state='REVOKED',reason='订单发生经渠道核验的退款，撤销本笔正履约证据' WHERE trade_id=? AND kind='FULFILLMENT'",[trade.id]),stmt(ctx.db,'DELETE FROM pair_rewards WHERE event_id IN (SELECT id FROM credit_events WHERE trade_id=?)',[trade.id]),stmt(ctx.db,'DELETE FROM transaction_guards')]);return{...rb,id:refund.id,status:'REFUNDED',channelVerified:true,...recovered};}
export async function paymentRoutes(ctx){const{path,method,db,body}=ctx;
 if(path==='/payment/availability'&&method==='GET'){if(meetupOnly(ctx))return{available:false,mode:'MEETUP_ONLY',sandbox:false,queryEnabled:false,message:'线上付款尚未开放，请选择预约见面'};let available=true;try{paymentConfig(ctx);}catch{available=false;}return{available,mode:'SANDBOX',channel:'ALIPAY',sandbox:true,queryEnabled:available,message:available?'支付宝沙箱已配置，使用沙箱买家账户或官方沙箱客户端付款':'支付宝沙箱尚未配置，线下预约交易可正常使用'};}
 const start=path.match(/^\/orders\/([A-Za-z0-9_-]+)\/pay$/);if(start&&method==='POST'){const user=requireUser(ctx);let record=await order(ctx,start[1]);if(record.owner_id!==user.id)fail(403,'只有买家可以发起付款');
 if(restrictedSandbox(ctx)){
  const seller=await one(db,"SELECT json_extract(profile,'$.qaCohort') cohort FROM users WHERE id=?",[record.peer_id]);
  if(!canUseSandbox(ctx,seller?.cohort))fail(403,'线上付款尚未开放，请选择预约见面');
 }
 let b=parse(record.body);if(record.state!=='PENDING_PAYMENT'||b.paymentExpireAt<now())fail(409,'订单已关闭、已付款或超过付款期限');if(!b.deliveryMethod)fail(400,'请先填写配送信息');const config=paymentConfig(ctx);const origin=ctx.env.PUBLIC_ORIGIN;
 // Only the production Pages entry can override the browser return, never the notification endpoint.
 const pagesOrigin='https://campus-market-xuz313928.pages.dev';
 const returnOrigin=ctx.request?.url&&new URL(ctx.request.url).origin===pagesOrigin?pagesOrigin:origin;
 const params=await signedParams(ctx,'alipay.trade.page.pay',{out_trade_no:b.orderNo,total_amount:Number(b.actualAmount).toFixed(2),subject:record.title.slice(0,100),product_code:'FAST_INSTANT_TRADE_PAY',time_expire:chinaDate(b.paymentExpireAt).slice(0,19).replace('T',' '),seller_id:config.sellerId},{notify_url:ctx.env.ALIPAY_NOTIFY_URL||origin+'/api/payment/alipay/notify',return_url:returnOrigin+'/#/pages/orders/detail?orderNo='+encodeURIComponent(b.orderNo)+'&paymentReturn=1'});record=await update(db,record,{...b,paymentStarted:true,paymentMethod:'ALIPAY'});return{orderNo:b.orderNo,paymentUrl:GATEWAY+'?'+new URLSearchParams(params),qrCode:null,expireSeconds:Math.max(0,Math.floor((Date.parse(b.paymentExpireAt)-Date.now())/1000))};}
 const status=path.match(/^\/payment\/status\/([A-Za-z0-9_-]+)(?:\/(sync))?$/);if(status){const record=await order(ctx,status[1]);participant(ctx,record);if(method==='POST'&&status[2]){const result=await queryPayment(ctx,record);return{orderNo:status[1],paid:result.paid,status:result.record.state,message:result.paid?'支付宝已确认付款，订单已同步':'已查询支付宝，当前尚未支付'};}if(method==='GET')return{orderNo:status[1],paid:!!parse(record.body).paymentVerified,status:record.state};}
 if(path==='/payment/alipay/notify'&&method==='POST'){const values=Object.fromEntries(new URLSearchParams(ctx.rawBody));const config=paymentConfig(ctx);if(values.sign_type!=='RSA2'||values.app_id!==String(config.appId)||values.seller_id!==String(config.sellerId))return new Response('failure',{status:400});const unsigned={...values};delete unsigned.sign_type;if(!await verifySignature(config,canonical(unsigned),values.sign))return new Response('failure',{status:400});const record=await order(ctx,values.out_trade_no);if(['TRADE_SUCCESS','TRADE_FINISHED'].includes(values.trade_status))await applyPaid(ctx,record,values,'NOTIFY');return new Response('success',{headers:{'Content-Type':'text/plain'}});}
 return undefined;
}
