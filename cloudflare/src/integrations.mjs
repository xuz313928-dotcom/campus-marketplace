import {get,one,run,setting,saveSetting,parse,now,later,id,fail,requireUser,requireAdmin,rate,audit} from './db.mjs';
import {encrypt,decrypt,callModel} from './ai.mjs';
import {hash,random} from './auth.mjs';
import {gateway,paymentConfig} from './payment.mjs';
import {mailConfig,sendCode} from './mail.mjs';

// Official protocol: https://api.kuaidi100.com/document/5f0ffb5ebc8da837cbd8aefc
const integrationCarriers={SHUNFENG:'shunfeng',ZHONGTONG:'zhongtong',YUANTONG:'yuantong',YUNDA:'yunda',EMS:'ems',JINGDONG:'jd',DEBANG:'debangwuliu',SHENTONG:'shentong'};
const integrationInterval=30*60*1000;
function integrationLogisticsConfigView(value){return {revision:value?.revision||0,enabled:value?.enabled===true,customer:value?.customer||'',keyPresent:!!value?.encryptedKey,configured:!!(value?.enabled&&value.customer&&value.encryptedKey)};}
export function integrationTrackingView(record,configured=false){
 const b=parse(record.body),tracks=Array.isArray(b.trackRecords)?b.trackRecords:[],attempt=b.trackingAttemptAt?Date.parse(b.trackingAttemptAt):0;
 // Refunds change the order status, not the shipment history.
 const delivered=['COMPLETED','REVIEWED'].includes(record.state)||!!b.completedAt;
 const shipped=record.state==='SHIPPED'||!!b.shippedAt;
 const status=b.logisticsStatus||(delivered?'DELIVERED':shipped?'IN_TRANSIT':'PENDING');
 return {orderId:record.id,orderNo:b.orderNo,trackingNumber:b.trackingNumber,company:b.company,logisticsCompany:b.company,status,currentLocation:b.currentLocation||null,estimatedDeliveryTime:b.estimatedDeliveryTime||null,actualDeliveryTime:b.actualDeliveryTime||null,trackRecords:tracks,trackingAvailable:configured,trackingMessage:b.trackingError||(tracks.length?'快递100 · '+(b.lastSyncTime||''):(configured?'尚无承运商轨迹':'尚未配置物流查询，可凭运单号向承运商查询')),lastSyncTime:b.lastSyncTime||null,lastAttemptAt:b.trackingAttemptAt||null,nextSyncAt:attempt?new Date(attempt+integrationInterval).toISOString():null,syncCount:b.syncCount||0,canSync:configured&&(!attempt||attempt+integrationInterval<=Date.now()),createdAt:b.shippedAt||record.created_at,updatedAt:record.updated_at};
}
async function integrationOrder(ctx,orderId,admin){
 const user=admin?requireAdmin(ctx):requireUser(ctx),record=await get(ctx.db,'order',id(orderId));
 if(!admin&&record.owner_id!==user.id&&record.peer_id!==user.id)fail(403,'无权查看此订单物流');
 if(!parse(record.body).trackingNumber)fail(404,'卖家尚未填写运单信息');
 return record;
}
function integrationCarrierState(value){
 const state=String(value);
 if(['3','301','302','303','304'].includes(state))return 'DELIVERED';
 if(['1','103'].includes(state))return 'PICKED_UP';
 if(['101','102'].includes(state))return 'PENDING';
 if(['5','501'].includes(state))return 'DELIVERING';
 if(['4','401','6','14'].includes(state))return 'REJECTED';
 if(['2','201','202','203','204','205','206','207','208','209','210','211','212','213','214'].includes(state))return 'EXCEPTION';
 return 'IN_TRANSIT';
}
// The carrier supplies local China time unless an explicit offset is present.
function trackingTime(value){
 const match=/^(\d{4}-\d{2}-\d{2})[ T]((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?$/i.exec(value)
 if(!match)return NaN
 const [,day,time,offset]=match
 const midnight=Date.parse(day)
 if(!Number.isFinite(midnight)||new Date(midnight).toISOString().slice(0,10)!==day)return NaN
 return Date.parse(day+'T'+time+(offset||'+08:00'))
}
async function integrationTrackingSync(ctx,record,config){
 if(!config?.enabled||!config.customer||!config.encryptedKey)fail(503,'管理员尚未配置物流查询服务，请凭运单号向承运商查询');
 const b=parse(record.body),carrier=integrationCarriers[b.company];
 if(!carrier)fail(400,'当前承运商不支持在线查询');
 if(b.trackingAttemptAt&&Date.parse(b.trackingAttemptAt)+integrationInterval>Date.now())return integrationTrackingView(record,true);
 if(['SHUNFENG','ZHONGTONG'].includes(b.company)&&!b.receiverPhone)fail(400,'该承运商查询需要订单收件电话，请先补全订单收件信息');
 await rate(ctx.db,'tracking:'+await hash(carrier+'|'+b.trackingNumber),1,1800);
 const token=random(),stamp=now();
 const locked=await one(ctx.db,"UPDATE records SET body=json_set(body,'$.trackingAttemptAt',?,'$.trackingQueryToken',?),revision=revision+1,updated_at=? WHERE id=? AND revision=? AND deleted_at IS NULL RETURNING id",[stamp,token,stamp,record.id,record.revision]);
 if(!locked)fail(409,'运单已更新，请刷新后重试');
 let result,error='';
 try{
  const key=await decrypt(ctx,config.encryptedKey);
  const param=JSON.stringify({com:carrier,num:b.trackingNumber,...(b.receiverPhone?{phone:b.receiverPhone}:{}),resultv2:'4',show:'0',order:'desc',lang:'zh'});
  // Cloudflare Web Crypto supports MD5 for legacy protocols; it is used only for the carrier API signature.
  const sign=[...new Uint8Array(await crypto.subtle.digest('MD5',new TextEncoder().encode(param+key+config.customer)))].map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
  const response=await fetch('https://poll.kuaidi100.com/poll/query.do',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:new URLSearchParams({customer:config.customer,sign,param}),redirect:'manual',signal:AbortSignal.timeout(18000)});
  if(!response.ok)throw Error('承运商查询服务暂不可用，请稍后再查');
  const raw=await response.json();
  if(raw.result===false||(raw.status!=null&&String(raw.status)!=='200')||!Array.isArray(raw.data)||!raw.data.length){
   const messages={'400':'物流账号权限或余额不足，请管理员检查快递100账户','401':'承运商代码不受支持','408':'收件电话校验未通过，请核对订单电话','500':'承运商暂无轨迹，请核对运单或稍后再查','501':'承运商查询服务暂不可用','502':'承运商查询服务繁忙','503':'物流服务签名验证失败，请管理员核对密钥'};
   throw Error(messages[String(raw.returnCode)]||'尚未取得有效物流轨迹，请核对运单或联系管理员');
  }
  if(String(raw.nu)!==String(b.trackingNumber)||String(raw.com)!==carrier)throw Error('承运商返回的运单不匹配，未更新轨迹');
  const events=raw.data.slice(0,100).map(t=>{
   const time=String(t?.ftime||t?.time||'').trim()
   const statusDesc=typeof t?.context==='string'?t.context.trim().slice(0,1000):''
   const at=trackingTime(time)
   if(!Number.isFinite(at)||!statusDesc)throw Error('承运商轨迹格式不完整，未更新原记录')
   return {at,track:{time,statusDesc,location:String(t.areaName||t.location||'').slice(0,160)}}
  })
  events.sort((a,b)=>b.at-a.at)
  const previous=Array.isArray(b.trackRecords)?b.trackRecords:[]
  if(previous.some(t=>trackingTime(t?.time)>events[0].at))throw Error('承运商返回了较早的轨迹，已保留最新记录')
  const status=integrationCarrierState(raw.state)
  if(b.logisticsStatus==='DELIVERED'&&status!=='DELIVERED'&&events[0].at<=trackingTime(b.actualDeliveryTime)){
   throw Error('承运商未返回更新的轨迹，已保留签收记录')
  }
  const tracks=events.map(e=>e.track)
  result={trackRecords:tracks,logisticsStatus:status,currentLocation:String(raw.routeInfo?.cur?.name||tracks[0].location||'').slice(0,160),lastSyncTime:now(),trackingError:null,syncCount:(b.syncCount||0)+1,actualDeliveryTime:status==='DELIVERED'?tracks[0].time:null};
 }catch(e){error=/TimeoutError|AbortError/.test(e?.name)?'承运商查询超时，已保留原有轨迹':String(e?.message||'物流查询失败');if(!/承运商|收件|物流|运单|轨迹/.test(error))error='物流查询失败，请联系管理员检查配置';result={trackingError:error};}
 // Patch only tracking fields, preserving concurrent buyer receipt/refund changes and never completing a trade from carrier status.
 await run(ctx.db,"UPDATE records SET body=json_patch(json_remove(body,'$.trackingQueryToken'),?),revision=revision+1,updated_at=? WHERE id=? AND json_extract(body,'$.trackingQueryToken')=? AND json_extract(body,'$.trackingNumber')=? AND json_extract(body,'$.company')=?",[JSON.stringify(result),now(),record.id,token,b.trackingNumber,b.company]);
 return integrationTrackingView(await get(ctx.db,'order',record.id),true);
}
async function integrationReadStatus(ctx){
 const logistic=integrationLogisticsConfigView(await setting(ctx.db,'logisticsConfig'));
 let payment=false;try{paymentConfig(ctx);payment=true;}catch{}
 const mail=mailConfig(ctx.env),model=await setting(ctx.db,'modelActive');
 const items=[{id:'payment',name:'支付宝沙箱',configured:payment,mode:'SANDBOX',note:'只读查单自检，不创建订单或扣款'},{id:'ai',name:'交易助手 AI',configured:!!(model?.enabled&&model.encryptedKey),note:model?.model||'未启用模型'},{id:'mail',name:'平台邮件',configured:!!mail,note:'测试邮件只发送到平台发件邮箱'},{id:'logistics',name:'实时物流',configured:logistic.configured,note:logistic.configured?'快递100 · 在订单中同步真实运单':'需要快递100 Customer 和 Key'}];
 for(const item of items)item.lastCheck=await setting(ctx.db,'integrationCheck:'+item.id);
 return {services:items,logistics:logistic};
}
async function integrationTest(ctx,service){
 requireAdmin(ctx);await rate(ctx.db,'integration-test:'+ctx.user.id+':'+service,3,3600);
 const started=Date.now();let success=false,message='',testId=null;
 try{
  if(service==='payment'){
   const result=await gateway(ctx,'alipay.trade.query',{out_trade_no:'HEALTHCHECK_'+random().slice(0,24)});
   if(result.sub_code!=='ACQ.TRADE_NOT_EXIST')fail(502,'支付网关未返回预期的只读查单结果');
   message='沙箱网关已通过请求与响应验签；付款与退款需沙箱买家完成验证';
  }else if(service==='ai'){
   const active=await setting(ctx.db,'modelActive');if(!active?.enabled||!active.encryptedKey)fail(503,'当前未启用 AI 模型');
   const answer=await callModel(ctx,active,[{role:'system',content:'这是一项平台连接自检，请只返回 JSON 对象 {"answer":"连接正常","citationIds":[]}'},{role:'user',content:'连接自检'}]);
   let parsed;try{parsed=JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g,''));}catch{fail(502,'模型有响应，但未通过 JSON 输出校验');}
   if(typeof parsed.answer!=='string'||!parsed.answer.trim()||!Array.isArray(parsed.citationIds))fail(502,'模型响应缺少预期字段');
   message='当前启用模型已返回有效 JSON，未变更模型配置';
  }else if(service==='mail'){
   if(ctx.body.confirmSelfTest!==true)fail(400,'请确认向平台发件邮箱发送测试邮件');
   const config=mailConfig(ctx.env);if(!config)fail(503,'平台邮件尚未配置');testId=random().slice(0,12);await sendCode(ctx.env,config.from,'TEST',testId);message='邮件服务已接受测试邮件，请到平台发件邮箱核对收件';
  }else fail(404,'不支持的自检项目');
  success=true;
 }catch(e){message=e?.status?e.message:service==='ai'?'模型调用失败，请检查服务商地址、额度和密钥':'外部服务调用失败，请检查配置后重试';}
 const result={success,message,checkedAt:now(),durationMs:Date.now()-started,...(testId?{testId}:{})};
 await saveSetting(ctx.db,'integrationCheck:'+service,result);await audit(ctx,'EXTERNAL_SERVICE_TEST',service);
 return result;
}
export async function integrationRoutes(ctx){
 const {path,method,body}=ctx;
 if(path==='/admin/integrations/status'&&method==='GET'){requireAdmin(ctx);return integrationReadStatus(ctx);}
 if(path==='/admin/integrations/logistics'&&method==='PUT'){
  requireAdmin(ctx);const existing=await setting(ctx.db,'logisticsConfig'),customer=String(body.customer||'').trim(),key=String(body.apiKey||'').trim();
  if(!Number.isInteger(body.expectedRevision)||body.expectedRevision<0)fail(400,'请先读取当前配置');
  if(customer&&!/^[A-Za-z0-9_-]{3,100}$/.test(customer)||key&&!/^[A-Za-z0-9_-]{3,200}$/.test(key))fail(400,'Customer 或 Key 格式不正确');
  if(body.enabled&&(!customer||!key&&!existing?.encryptedKey))fail(400,'启用查询前请填写 Customer 和 Key');
  const saved=await saveSetting(ctx.db,'logisticsConfig',{enabled:body.enabled===true,customer,encryptedKey:key?await encrypt(ctx,key):existing?.encryptedKey||null},body.expectedRevision);
  await audit(ctx,'LOGISTICS_CONFIG_UPDATED','kuaidi100');return integrationLogisticsConfigView(saved);
 }
 const check=path.match(/^\/admin\/integrations\/test\/(payment|ai|mail)$/);if(check&&method==='POST')return integrationTest(ctx,check[1]);
 const route=path.match(/^\/(admin\/logistics|logistics\/order)\/(\d+)(\/sync)?$/);
 if(route&&((method==='GET'&&!route[3])||(method==='POST'&&route[3]))){
  const record=await integrationOrder(ctx,route[2],route[1]==='admin/logistics'),config=await setting(ctx.db,'logisticsConfig');
  return route[3]?integrationTrackingSync(ctx,record,config):integrationTrackingView(record,integrationLogisticsConfigView(config).configured);
 }
 return undefined;
}
