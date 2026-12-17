import{all,one,run,stmt,get,list,pageParams,paged,row,create,update,updateStatement,parse,text,id,fail,requireUser,requireAdmin,isAdmin,setting,saveSetting,now,rate}from'./db.mjs';
import{assistantContext,assistantAnswer,modelStatus}from'./ai.mjs';
const messageStatement=(db,conversation,role,content,clientRequestId,extra={})=>stmt(db,"INSERT INTO records(kind,owner_id,peer_id,state,title,body,created_at,updated_at) VALUES('supportMessage',?,?,'SENT','',?,?,?)",[role==='STAFF'?extra.staffId:conversation.owner_id,conversation.owner_id,JSON.stringify({supportId:conversation.id,role,content,clientRequestId,...extra}),now(),now()]);
async function supportView(ctx,r,detail=true){const b=parse(r.body);const out={...row(r),id:String(r.id),subject:r.title,userId:r.owner_id,status:r.state,...b};if(detail)out.messages=(await all(ctx.db,"SELECT * FROM records WHERE kind='supportMessage' AND CAST(json_extract(body,'$.supportId') AS INTEGER)=? AND deleted_at IS NULL ORDER BY id LIMIT 500",[r.id])).map(m=>({...row(m),id:String(m.id),...parse(m.body)}));return out;}
async function load(ctx,value,admin=false){const r=await get(ctx.db,'support',id(value));if(admin)requireAdmin(ctx);else if(r.owner_id!==requireUser(ctx).id)fail(403,'只能查看自己的客服记录');return r;}
async function automaticReply(ctx,conversation,userMessage){
 let current=await get(ctx.db,'support',conversation.id);
 if(!['AI','WAITING'].includes(current.state))return;
 const clientKey='auto-'+userMessage.id;
 if(await one(ctx.db,"SELECT 1 FROM records WHERE kind='supportMessage' AND owner_id=? AND json_extract(body,'$.clientRequestId')=?",[conversation.owner_id,clientKey]))return;
 const previous=await all(ctx.db,"SELECT body FROM records WHERE kind='supportMessage' AND CAST(json_extract(body,'$.supportId') AS INTEGER)=? AND id<? AND deleted_at IS NULL AND json_extract(body,'$.role') IN ('USER','AI') ORDER BY id DESC LIMIT 8",[conversation.id,userMessage.id]);
 const assistantMessages=previous.reverse().map(r=>{const m=parse(r.body);return{role:m.role,content:m.content};});
 const config=await setting(ctx.db,'supportConfig',{aiEnabled:false});
 const response=await assistantAnswer({...ctx,forceGuidance:!config.aiEnabled,assistantMessages},parse(userMessage.body).content,parse(current.body));
 current=await get(ctx.db,'support',conversation.id);
 if(!['AI','WAITING'].includes(current.state))return;
 await update(ctx.db,current,{...parse(current.body),lastMessagePreview:response.answer.slice(0,100)},current.state,current.title,[messageStatement(ctx.db,current,'AI',response.answer,clientKey,{mode:response.mode,citations:response.citations})]);
}
async function supportHandoffRecords(ctx,values){
 if(values===undefined)return[];
 if(!Array.isArray(values)||values.length>20)fail(400,'最多关联20轮已发送的问答');
 const ids=[...new Set(values.map(value=>String(id(value))))];
 if(!ids.length)return[];
 const records=await all(ctx.db,"SELECT * FROM records WHERE kind='assistant' AND owner_id=? AND deleted_at IS NULL AND id IN ("+ids.map(()=>'?').join(',')+") ORDER BY id",[requireUser(ctx).id,...ids]);
 if(records.length!==ids.length)fail(403,'只能转接自己的有效问答记录');
 return records;
}
async function send(ctx,conversation,content,key,role){const u=requireUser(ctx);if(!key||typeof key!=='string'||key.length>120)fail(400,'消息请求编号不正确');const existing=await one(ctx.db,"SELECT * FROM records WHERE kind='supportMessage' AND owner_id=? AND json_extract(body,'$.clientRequestId')=?",[role==='STAFF'?u.id:conversation.owner_id,key]);if(existing){if(parse(existing.body).supportId!==conversation.id||parse(existing.body).content!==content)fail(409,'重复请求内容不匹配');return existing;}if(conversation.state==='CLOSED')fail(409,'会话已关闭，请创建新会话');if(role==='STAFF'&&(conversation.state!=='HUMAN'||parse(conversation.body).assignedStaffId!==u.id))fail(403,'请先由本人接管此会话');const result=await ctx.db.batch([updateStatement(ctx.db,conversation,{...parse(conversation.body),lastMessagePreview:content.slice(0,100)}),stmt(ctx.db,'INSERT INTO transaction_guards(value) VALUES(changes())'),messageStatement(ctx.db,conversation,role,content,key,role==='STAFF'?{staffId:u.id,staffName:u.username}:{}),stmt(ctx.db,'DELETE FROM transaction_guards')]);return get(ctx.db,'supportMessage',result[2].meta.last_row_id);}
async function adminInbox(ctx){
 requireAdmin(ctx);
 const {db,params}=ctx, {page,size}=pageParams(params), status=params.get('status');
 const base="FROM records WHERE kind='support' AND deleted_at IS NULL";
 // Read totals and the requested page in the same snapshot, including for empty filters.
 const [groups,records]=await db.batch([
  stmt(db,'SELECT state, COUNT(*) AS n '+base+' GROUP BY state'),
  stmt(db,`SELECT * ${base} ${status?'AND state=?':''}
   ORDER BY CASE state WHEN 'WAITING' THEN 0 WHEN 'HUMAN' THEN 1 WHEN 'AI' THEN 2 ELSE 3 END,
            updated_at DESC,id DESC LIMIT ? OFFSET ?`,[...(status?[status]:[]),size,page*size])
 ]);
 const statusCounts={WAITING:0,HUMAN:0,AI:0,CLOSED:0};
 let total=0;
 for(const {state,n} of groups.results){
  if(Object.hasOwn(statusCounts,state))statusCounts[state]=n;
  if(!status||state===status)total+=n;
 }
 const content=await Promise.all(records.results.map(r=>supportView(ctx,r,false)));
 return {...paged(content,total,page,size),statusCounts};
}
export async function supportRoutes(ctx){const{path,method,db,body,params}=ctx;
 if(['/support/status','/admin/support/config'].includes(path)){if(path.startsWith('/admin/'))requireAdmin(ctx);else requireUser(ctx);let config=await setting(db,'supportConfig',{aiEnabled:false});if(method==='PUT'){if(!path.startsWith('/admin/'))fail(403,'无权修改客服配置');config=await saveSetting(db,'supportConfig',{aiEnabled:body.aiEnabled===true});}else if(method!=='GET')return undefined;const status=await modelStatus(ctx);return{aiEnabled:!!config.aiEnabled,modelReady:status.modelReady,notice:status.modelReady&&config.aiEnabled?'助手接待中，可申请人工服务':'当前提供平台规则指引，可申请人工服务'};}
 if(path==='/support/conversations'&&method==='POST'){
  const u=requireUser(ctx);await rate(db,'support-new:'+u.id,20,3600);
  const subject=text(body.subject,1,120),clientRequestId=text(body.clientRequestId,1,120);
  await assistantContext(ctx,body);
  const history=await supportHandoffRecords(ctx,body.assistantAnswerIds),assistantAnswerIds=history.map(r=>String(r.id));
  let record=await one(db,"SELECT * FROM records WHERE kind='support' AND owner_id=? AND json_extract(body,'$.clientRequestId')=?",[u.id,clientRequestId]);
  if(record&&JSON.stringify(parse(record.body).assistantAnswerIds||[])!==JSON.stringify(assistantAnswerIds))fail(409,'此申请关联的问答已经变化，请重新申请');
  if(!record)record=await create(db,'support',{clientRequestId,assistantAnswerIds,goodsId:body.goodsId?id(body.goodsId):null,reservationId:body.reservationId?id(body.reservationId):null,orderNo:body.orderNo||null,contextType:body.orderNo?'ONLINE':body.reservationId?'MEETUP':body.goodsId?'GOODS':'GENERAL',assignedStaffId:null,lastMessagePreview:body.requestHuman?'已申请人工，等待期间助手继续接待':'助手已开始接待'},{ownerId:u.id,title:subject,state:body.requestHuman?'WAITING':'AI'});
  // The existing revision guard commits the imported dialogue and the start marker together.
  if(!parse(record.body).startedAt&&!await one(db,"SELECT 1 FROM records WHERE kind='supportMessage' AND owner_id=? AND json_extract(body,'$.clientRequestId')=?",[u.id,'created-'+record.id])){
   const messages=[];
   for(const answer of history){
    const value=parse(answer.body),extra={assistantAnswerId:String(answer.id),createdAt:answer.created_at};
    messages.push(messageStatement(db,record,'USER',value.question,'history-question-'+record.id+'-'+answer.id,extra));
    messages.push(messageStatement(db,record,'AI',value.answer,'history-answer-'+record.id+'-'+answer.id,{...extra,mode:value.mode,citations:value.citations||[]}));
   }
   messages.push(messageStatement(db,record,'SYSTEM',body.requestHuman?'人工申请已提交，等待接待期间助手继续回复。':'助手已开始接待。','created-'+record.id));
   record=await update(db,record,{...parse(record.body),startedAt:now()},record.state,record.title,messages);
  }
  if(body.initialMessage){const message=await send(ctx,record,text(body.initialMessage,1,600),'initial-'+clientRequestId,'USER');await automaticReply(ctx,record,message);}
  return supportView(ctx,await get(db,'support',record.id));
 }
 if(method==='GET'&&path==='/admin/support/conversations')return adminInbox(ctx);
 if(method==='GET'&&path==='/support/conversations'){
  const status=params.get('status'),user=requireUser(ctx);
  return list(db,'support',params,'owner_id=?'+(status?' AND state=?':''),status?[user.id,status]:[user.id],r=>supportView(ctx,r,false));
 }
 const detail=path.match(/^\/(admin\/)?support\/conversations\/(\d+)(?:\/(messages|handoff|takeover|claim|close))?$/);if(detail){const admin=!!detail[1];let record=await load(ctx,detail[2],admin);const action=detail[3];if(!action&&method==='GET')return supportView(ctx,record);if(method!=='POST')return undefined;if(action==='messages'){const message=await send(ctx,record,text(body.content,1,600),body.clientMessageId,admin?'STAFF':'USER');if(!admin)await automaticReply(ctx,record,message);return supportView(ctx,await get(db,'support',record.id));}if(action==='close'){if(record.state==='CLOSED')return supportView(ctx,record);record=await update(db,record,parse(record.body),'CLOSED',record.title,[messageStatement(db,record,'SYSTEM','会话已结束，聊天记录已保留。','close-'+record.id)]);return supportView(ctx,record);}if(action==='handoff'&&!admin){if(record.state==='CLOSED')fail(409,'会话已关闭');if(record.state==='AI')record=await update(db,record,parse(record.body),'WAITING',record.title,[messageStatement(db,record,'SYSTEM','人工申请已提交，等待期间助手继续回复。','handoff-'+record.id)]);return supportView(ctx,record);}if(admin&&['takeover','claim','handoff'].includes(action)){const u=requireAdmin(ctx);if(record.state==='HUMAN'&&parse(record.body).assignedStaffId===u.id)return supportView(ctx,record);if(!['AI','WAITING'].includes(record.state))fail(409,'此会话已被接管或已关闭');record=await update(db,record,{...parse(record.body),assignedStaffId:u.id,assignedStaffName:u.username},'HUMAN',record.title,[messageStatement(db,record,'SYSTEM','人工客服已接管，助手停止自动回复。','takeover-'+record.id)]);return supportView(ctx,record);}}
 return undefined;
}
