import{maintainControlled}from'./controlled-risk.mjs';
import{maintainRiskModel}from'./risk-model.mjs';
import{integrationRoutes}from'./integrations.mjs';
import{adminPermission}from'./permissions.mjs';
import{HttpError,all,one,run,stmt,now,later,DAY,json,fail,requireAdmin}from'./db.mjs';
import{authenticate,hash}from'./auth.mjs';
import{authRoutes}from'./auth.mjs';
import{catalogRoutes}from'./catalog.mjs';
import{filesRoutes}from'./files.mjs';
import{commerceRoutes,autoCompleteVirtual}from'./commerce.mjs';
import{socialRoutes}from'./social.mjs';
import{aiRoutes,indexKnowledge,refreshKnowledge}from'./ai.mjs';
import{supportRoutes}from'./support.mjs';
import{riskRoutes}from'./risk.mjs';
import{externalResearchRoutes}from'./external-research.mjs';
import{deliveryPredictionRoutes}from'./delivery-prediction.mjs';
import{adminRoutes}from'./admin.mjs';
import{paymentRoutes,reconcilePayments}from'./payment.mjs';
import{extraRoutes}from'./extras.mjs';
import{settle,creditRoutes}from'./credit.mjs';
const publicAuth=new Set(['/auth/login','/auth/register','/auth/refresh','/auth/capabilities','/auth/register/code','/auth/register/by-email','/auth/password/reset/code/email','/auth/password/reset/email','/captcha/image','/captcha/verify','/payment/alipay/notify']);
const handlers=[integrationRoutes,authRoutes,creditRoutes,filesRoutes,catalogRoutes,commerceRoutes,socialRoutes,aiRoutes,supportRoutes,deliveryPredictionRoutes,externalResearchRoutes,riskRoutes,paymentRoutes,extraRoutes,adminRoutes];
function staticAssetType(path,current){
 if(current&&current!=='application/octet-stream')return current;
 const clean=path.split('?')[0].toLowerCase();
 if(clean.endsWith('.js')||clean.endsWith('.mjs'))return'application/javascript; charset=utf-8';
 if(clean.endsWith('.css'))return'text/css; charset=utf-8';
 if(clean.endsWith('.json'))return'application/json; charset=utf-8';
 if(clean.endsWith('.svg'))return'image/svg+xml';
 if(clean.endsWith('.webp'))return'image/webp';
 if(clean.endsWith('.png'))return'image/png';
 if(clean.endsWith('.jpg')||clean.endsWith('.jpeg'))return'image/jpeg';
 if(clean.endsWith('.gif'))return'image/gif';
 if(clean.endsWith('.mp4'))return'video/mp4';
 if(clean==='/'||clean.endsWith('/')||!clean.split('/').pop().includes('.'))return'text/html; charset=utf-8';
 return current;
}
function normalizeStaticResponse(response,path){
 const headers=new Headers(response.headers),contentType=staticAssetType(path,headers.get('content-type'));
 if(contentType)headers.set('content-type',contentType);
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function campaignVideoRange(request,response){
 const range=request.headers.get('range');
 if(request.method!=='GET'||response.status!==200||!range)return response;
 const match=/^bytes=(\d*)-(\d*)$/i.exec(range.trim());
 if(!match||(!match[1]&&!match[2]))return response;
 const ifRange=request.headers.get('if-range');
 if(ifRange&&ifRange!==response.headers.get('etag')&&ifRange!==response.headers.get('last-modified'))return response;
 const bytes=await response.arrayBuffer(),size=bytes.byteLength;
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
 const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
 const headers=new Headers(response.headers);
 headers.delete('content-encoding');
 headers.set('accept-ranges','bytes');
 if(start>=size||end<start){
  headers.set('content-range',`bytes */${size}`);
  headers.set('content-length','0');
  return new Response(null,{status:416,headers});
 }
 headers.set('content-range',`bytes ${start}-${end}/${size}`);
 headers.set('content-length',String(end-start+1));
 return new Response(bytes.slice(start,end+1),{status:206,headers});
}
export async function maintenance(env,execution){const db=env.DB;await run(db,"UPDATE records SET state='EXPIRED',revision=revision+1,updated_at=? WHERE kind='meetup' AND state='PENDING_SELLER' AND json_extract(body,'$.expireAt')<?",[now(),now()]);await run(db,"UPDATE records SET state='CANCELLED',revision=revision+1,updated_at=? WHERE kind='order' AND state='PENDING_PAYMENT' AND json_extract(body,'$.paymentExpireAt')<? AND COALESCE(json_extract(body,'$.paymentStarted'),0)=0",[now(),now()]);await run(db,'DELETE FROM challenges WHERE expires_at<?',[now()]);await run(db,'DELETE FROM auth_email_codes WHERE expires_at<?',[later(-DAY)]);await run(db,'DELETE FROM rate_windows WHERE expires_at<?',[now()]);await run(db,'DELETE FROM sessions WHERE refresh_expires_at<?',[now()]);await run(db,"UPDATE users SET status='ACTIVE',banned_until=NULL WHERE status='BANNED' AND banned_until IS NOT NULL AND banned_until<?",[now()]);await settle(db,8);await refreshKnowledge({db,env,execution});const document=await one(db,"SELECT * FROM records WHERE kind='knowledge' AND state='INDEXING' AND json_extract(body,'$.submittedAt') IS NULL AND deleted_at IS NULL ORDER BY id LIMIT 1");if(document&&env.AI&&env.VECTORS)await indexKnowledge({db,env,execution},document);let riskTraining;try{const risk=env.PASSWORD_HASHER?await env.PASSWORD_HASHER.get(env.PASSWORD_HASHER.idFromName('risk-train')).fetch('https://tasks.internal/risk/maintain',{method:'POST'}):{...await maintainRiskModel({db,env,execution}),controlled:await maintainControlled({db,env,execution})};if(risk instanceof Response){if(!risk.ok)throw new Error('Risk maintenance failed');riskTraining=(await risk.json()).data;}else riskTraining=risk;}catch(error){console.error('RISK_OUTCOME_TRAINING_FAILED',error.name);riskTraining={failed:true,reason:'自动训练暂未完成，原有核验继续运行'};}return{completedAt:now(),riskTraining};}
export default{
 async fetch(request,env,execution){const url=new URL(request.url);if(url.protocol==='http:')return Response.redirect('https://'+url.host+url.pathname+url.search,301);if(!url.pathname.startsWith('/api/')){if(['/mobile','/admin'].includes(url.pathname))return Response.redirect(url.origin+url.pathname+'/',302);if(!env.ASSETS)return new Response('Static assets not bound',{status:503});const response=await env.ASSETS.fetch(request);if(response.status===404&&/^\/(?:admin|mobile)\/(?!assets\/|static\/)[^.]*$/.test(url.pathname)){url.pathname=url.pathname.startsWith('/admin/')?'/admin/':'/mobile/';return normalizeStaticResponse(await env.ASSETS.fetch(new Request(url,request)),url.pathname);}const asset=normalizeStaticResponse(response,url.pathname);return /^\/(?:mobile\/)?assets\/campus-(?:market-mobile|startup)-[\w-]+\.mp4$/.test(url.pathname)?campaignVideoRange(request,asset):asset;}
 const path=url.pathname.slice(4).replace(/\/$/,'')||'/',method=request.method;const ctx={request,env,execution,db:env.DB,path,method,params:url.searchParams,body:{},user:null,rawBody:''};try{if(method==='OPTIONS')return new Response(null,{status:204,headers:{Allow:'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS'}});if(path==='/health'&&method==='GET'){const result=await one(env.DB,'SELECT 1 ok');return json({status:result.ok===1?'UP':'DOWN',version:'cloudflare-1',time:now(),storage:'D1_PERSISTENT',mediaLimitBytes:268435456});}ctx.ipHash=await hash(request.headers.get('CF-Connecting-IP')||'local-development');if(!publicAuth.has(path))await authenticate(ctx);if(path.startsWith('/admin/')||adminPermission(path,method))requireAdmin(ctx);const contentType=request.headers.get('Content-Type')||'';if(!['GET','HEAD'].includes(method)&&!contentType.includes('multipart/form-data')){ctx.rawBody=await request.text();if(ctx.rawBody.length>262144)fail(413,'请求内容过大');if(ctx.rawBody&&contentType.includes('application/json')){try{ctx.body=JSON.parse(ctx.rawBody);}catch{fail(400,'请求数据格式不正确');}}}if(path==='/admin/maintenance'&&method==='POST'){requireAdmin(ctx);return json(await maintenance(env,execution));}for(const handler of handlers){const value=await handler(ctx);if(value!==undefined)return value instanceof Response?value:json(value);}fail(404,'接口不存在');}catch(error){let status=error instanceof HttpError?error.status:500;let message=error instanceof HttpError?error.message:'服务暂时不可用，请稍后重试';const detail=String(error?.message||'');if(/GOODS_NOT_AVAILABLE|UNIQUE constraint failed: trade_locks/.test(detail)){status=409;message='商品已被预约、购买或下架，请刷新后重试';}else if(/CHECK constraint failed|transaction_guards|UNIQUE constraint failed/.test(detail)){status=409;message='数据已变化或记录已存在，请刷新核对后重试';}else if(/MEDIA_QUOTA_EXCEEDED/.test(detail)){status=413;message='免费演示媒体库已达到 256MB 上限，请联系管理员整理文件或接入 R2';}else if(/exceeded|Too many API requests|D1_ERROR.*limit/i.test(detail)){status=503;message='云端免费额度暂时不足，请稍后重试，已保存数据不会丢失';}if(status>=500)console.error('CAMPUS_REQUEST_ERROR',path,error?.name||'Error');return new Response(JSON.stringify({code:status,message,data:null}),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});}},
 async scheduled(event,env,execution){execution.waitUntil(maintenance(env,execution));execution.waitUntil(autoCompleteVirtual(env.DB));execution.waitUntil(reconcilePayments(env));}
};

export{PasswordHasher}from'./password-service.mjs';
