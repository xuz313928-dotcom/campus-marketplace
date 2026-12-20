import{adminPermission}from'./permissions.mjs';
export class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
export const fail=(status,message)=>{throw new HttpError(status,message);};
export const now=()=>new Date().toISOString();
export const later=(milliseconds,from=Date.now())=>new Date(from+milliseconds).toISOString();
export const DAY=86400000;
export function dateInput(value){if(typeof value!=='string')fail(400,'日期格式不正确');const parsed=Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(value)?value:value+'+08:00');if(!Number.isFinite(parsed))fail(400,'日期格式不正确');return new Date(parsed).toISOString();}
export function chinaDate(value){return new Date(Date.parse(value)+8*3600000).toISOString().replace('Z','');}
export function wire(value){if(typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value))return chinaDate(value);if(Array.isArray(value))return value.map(wire);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,wire(v)]));return value;}
export const parse=value=>{try{return JSON.parse(value||'{}');}catch{return{};}};
export const stmt=(db,sql,params=[])=>db.prepare(sql).bind(...params.map(v=>v===undefined?null:v));
export const one=(db,sql,params=[])=>stmt(db,sql,params).first();
export async function all(db,sql,params=[]){return(await stmt(db,sql,params).all()).results;}
export const run=(db,sql,params=[])=>stmt(db,sql,params).run();
export const row=record=>record?{...parse(record.body),id:record.id,status:record.state,title:record.title,ownerId:record.owner_id,peerId:record.peer_id,goodsId:record.goods_id,createdAt:record.created_at,updatedAt:record.updated_at,revision:record.revision}:null;
export async function get(db,kind,id){const result=await one(db,'SELECT * FROM records WHERE id=? AND kind=? AND deleted_at IS NULL',[id,kind]);if(!result)fail(404,'记录不存在或已删除');return result;}
export function pageParams(params,defaultSize=20){const page=Math.max(0,Math.min(10000,parseInt(params.get('page')||'0')||0));const size=Math.max(1,Math.min(100,parseInt(params.get('size')||String(defaultSize))||defaultSize));return{page,size};}
export const paged=(content,total,page=0,size=20)=>({content,totalElements:total,totalPages:Math.ceil(total/size),number:page,size,first:page===0,last:(page+1)*size>=total,numberOfElements:content.length,empty:content.length===0});
// D1 executes the statements in one transaction and one round trip.
export async function readBatch(db,statements){
 const results=await db.batch(statements)
 return results.map(result=>result.results)
}

export async function recordPage(db,filter,args,page,size,order='created_at DESC'){
 const [counts,rows]=await readBatch(db,[
  stmt(db,'SELECT COUNT(*) n FROM records WHERE '+filter,args),
  stmt(db,'SELECT * FROM records WHERE '+filter+' ORDER BY '+order+',id DESC LIMIT ? OFFSET ?',[...args,size,page*size])
 ])
 return {total:counts[0].n,rows}
}

export async function list(db,kind,params=new URLSearchParams(),where='',values=[],mapper=row){
 const {page,size}=pageParams(params)
 const filter='kind=? AND deleted_at IS NULL'+(where?' AND ('+where+')':'')
 const {total,rows}=await recordPage(db,filter,[kind,...values],page,size)
 return paged(await Promise.all(rows.map(mapper)),total,page,size)
}
export function insertRecord(db,kind,body={},options={}){const time=now();return stmt(db,'INSERT INTO records(kind,owner_id,peer_id,goods_id,state,title,body,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[kind,options.ownerId??null,options.peerId??null,options.goodsId??null,options.state||'ACTIVE',options.title??body.title??'',JSON.stringify(body),time,time]);}
export async function create(db,kind,body={},options={}){const result=await insertRecord(db,kind,body,options).run();return get(db,kind,result.meta.last_row_id);}
export function updateStatement(db,record,body,state=record.state,title=record.title){return stmt(db,'UPDATE records SET body=?,state=?,title=?,revision=revision+1,updated_at=? WHERE id=? AND kind=? AND revision=? AND deleted_at IS NULL',[JSON.stringify(body),state,title,now(),record.id,record.kind,record.revision]);}
export async function update(db,record,body,state=record.state,title=record.title,extra=[]){await db.batch([updateStatement(db,record,body,state,title),stmt(db,'INSERT INTO transaction_guards(value) VALUES(changes())'),...extra,stmt(db,'DELETE FROM transaction_guards')]);return get(db,record.kind,record.id);}
export async function softDelete(db,record){await db.batch([stmt(db,'UPDATE records SET deleted_at=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?',[now(),now(),record.id,record.revision]),stmt(db,'INSERT INTO transaction_guards(value) VALUES(changes())'),stmt(db,'DELETE FROM transaction_guards')]);}
export async function setting(db,key,fallback=null){const result=await one(db,'SELECT * FROM settings WHERE key=?',[key]);return result?{...parse(result.value),revision:result.revision}:fallback;}
export async function saveSetting(db,key,value,expectedRevision){const existing=await one(db,'SELECT * FROM settings WHERE key=?',[key]);if(expectedRevision!=null&&Number(expectedRevision)!==(existing?.revision||0))fail(409,'配置已发生变化，请刷新后重新保存');if(existing){await db.batch([stmt(db,'UPDATE settings SET value=?,revision=revision+1,updated_at=? WHERE key=? AND revision=?',[JSON.stringify(value),now(),key,existing.revision]),stmt(db,'INSERT INTO transaction_guards(value) VALUES(changes())'),stmt(db,'DELETE FROM transaction_guards')]);}else await run(db,'INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)',[key,JSON.stringify(value),now()]);return setting(db,key);}
export function text(value,min=0,max=500){if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)fail(400,`请填写 ${min}–${max} 字的有效内容`);return value.trim();}
export function id(value){const n=Number(value);if(!Number.isSafeInteger(n)||n<1)fail(400,'编号格式不正确');return n;}
export function pick(body,keys){return Object.fromEntries(keys.filter(key=>Object.hasOwn(body,key)).map(key=>[key,body[key]]));}
export const isAdmin=user=>!!user&&(user.roles?.includes('ADMIN')||user._authorizedAdminRequest===true);
export function requireUser(ctx){if(!ctx.user)fail(401,'请先登录');return ctx.user;}
export function requireAdmin(ctx){const user=requireUser(ctx);if(user.roles?.includes('ADMIN'))return user;const wanted=adminPermission(ctx.path,ctx.method),granted=user.permissions||[];const allowed=wanted==='*'?granted.length>0:Array.isArray(wanted)?wanted.some(p=>granted.includes(p)):wanted&&granted.includes(wanted);if(!allowed)fail(403,'没有此项后台操作权限');user._authorizedAdminRequest=true;return user;}
export function participant(ctx,record){const user=requireUser(ctx);if(user.id!==record.owner_id&&user.id!==record.peer_id&&!isAdmin(user))fail(403,'无权查看这笔交易');return user;}
export async function notify(db,userId,title,content,type='SYSTEM',relatedId=null){return create(db,'notification',{content,type,relatedId,isRead:false},{ownerId:userId,title,state:'UNREAD'});}
export async function audit(ctx,action,target){if(!ctx.user)return;await create(ctx.db,'audit',{action,operator:ctx.user.username,target:String(target??''),ipRecorded:false},{ownerId:ctx.user.id,title:action});}
export async function rate(db,key,max,seconds){const current=now(),expires=later(seconds*1000);const record=await one(db,'INSERT INTO rate_windows(key,hits,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN expires_at<? THEN 1 ELSE hits+1 END,expires_at=CASE WHEN expires_at<? THEN excluded.expires_at ELSE expires_at END RETURNING hits',[key,expires,current,current]);if(record.hits>max)fail(429,'操作过于频繁，请稍后重试');}
export const json=(data,status=200)=>new Response(JSON.stringify({code:status,message:status===200?'成功':'请求失败',data:wire(data)}),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
