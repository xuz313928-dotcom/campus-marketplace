import{integrationTrackingView}from'./integrations.mjs';
import{overview,trend,categoryTotals}from'./statistics.mjs';
import{readBatch,all,one,run,stmt,get,list,row,create,insertRecord,update,updateStatement,softDelete,setting,saveSetting,parse,pick,text,id,fail,requireUser,requireAdmin,isAdmin,audit,notify,now,later,chinaDate,dateInput,DAY,paged,pageParams}from'./db.mjs';
import{permissions,userInfo}from'./auth.mjs';
import{categories,goodsDTO}from'./catalog.mjs';
import{tradePage,tradeView,caseView,appealView,withCaseAppeals,reviewCaseEvidence,refundView,refundList}from'./commerce.mjs';
import{creditAccount,rewardStatements,pendingCreditCount,pendingCreditCase,adverseCreditCase,creditEventView}from'./credit.mjs';
async function ban(ctx,userId,days,reason,goods=null){if(!ctx.user.roles.includes('ADMIN')&&!ctx.user.permissions.includes('system:user:ban'))fail(403,'没有封禁用户的权限');const target=id(userId);if(target===ctx.user.id)fail(400,'不能封禁当前管理员');const user=await one(ctx.db,'SELECT * FROM users WHERE id=?',[target]);if(!user)fail(404,'用户不存在');if(parse(user.roles).includes('ADMIN'))fail(403,'请先核实管理员角色，不能在此直接封禁管理员');const amount=typeof days==='string'&&/^\d+$/.test(days)?Number(days):days;if(!Number.isInteger(amount)||amount<0||amount>3650)fail(400,'封禁天数应为 0–3650 天，0 表示长期限制');const changes=[stmt(ctx.db,"UPDATE users SET status='BANNED',banned_until=?,ban_reason=?,updated_at=? WHERE id=?",[amount?later(amount*DAY):null,reason,now(),target]),stmt(ctx.db,'DELETE FROM sessions WHERE user_id=?',[target])];
 if(goods)await update(ctx.db,goods,{...parse(goods.body),moderationReason:reason},'OFFLINE',goods.title,changes);
 else await ctx.db.batch(changes);
 await notify(ctx.db,target,'账号限制通知',reason);await audit(ctx,'封禁用户',target);}
// Only match the identifiers and text shown in the register, never arbitrary order JSON.
function addRegisterSearch(params,filters,values,textFields,idFields){
 const keyword=params.get('keyword')?.trim().slice(0,100);
 if(!keyword)return;
 const clauses=textFields.map(field=>'instr(lower('+field+'),lower(?))>0');
 values.push(...textFields.map(()=>keyword));
 const number=keyword.match(/^(?:(?:预约|订单|案件|记录)\s*)?#?([0-9]+)$/);
 if(number){
  for(const field of idFields){clauses.push('CAST('+field+' AS TEXT)=?');values.push(number[1]);}
 }
 filters.push('('+clauses.join(' OR ')+')');
}
async function recordList(ctx,kind){
 const filters=[],values=[],status=ctx.params.get('status');
 if(status){filters.push('state=?');values.push(kind==='review'&&status==='NORMAL'?'PUBLISHED':status);}
 if(kind==='review'&&ctx.params.get('type')){if(ctx.params.get('type')==='MEETUP')filters.push("json_extract(body,'$.tradeType')='MEETUP'");else filters.push("json_extract(body,'$.tradeType') IN ('ORDER','ONLINE')");}
 const keyword=ctx.params.get('keyword');
 if(['case','dispute','appeal'].includes(kind)){
  addRegisterSearch(ctx.params,filters,values,
   ['title',"json_extract(body,'$.description')","json_extract(body,'$.reason')","json_extract(body,'$.disputeCode')","json_extract(body,'$.orderNo')"],
   ['id',"json_extract(body,'$.tradeId')","json_extract(body,'$.orderId')","json_extract(body,'$.targetId')","json_extract(body,'$.reservationId')",'owner_id','peer_id']);
 }else if(keyword){filters.push('(instr(lower(title),lower(?))>0 OR instr(lower(body),lower(?))>0)');values.push(keyword.slice(0,100),keyword.slice(0,100));}
 if(kind==='audit'){
  if(ctx.params.get('operatorId')){filters.push('owner_id=?');values.push(id(ctx.params.get('operatorId')));}
  const start=ctx.params.get('startTime')?dateInput(ctx.params.get('startTime')):null,end=ctx.params.get('endTime')?dateInput(ctx.params.get('endTime')):null;
  if(start&&end&&start>end)fail(400,'开始时间不能晚于结束时间');
  if(start){filters.push('created_at>=?');values.push(start);}if(end){filters.push('created_at<=?');values.push(end);}
 }
 const result=await list(ctx.db,kind,ctx.params,filters.join(' AND '),values);
 if(['case','dispute'].includes(kind))result.content=await withCaseAppeals(ctx.db,result.content);
 if(kind==='appeal')result.content=result.content.map(item=>({...item,userId:item.ownerId,targetType:({case:'MEETUP_CASE_DECISION',dispute:'DISPUTE_DECISION'})[item.targetType]||item.targetType}));
 if(kind==='report')result.content=await Promise.all(result.content.map(async item=>({...item,reporterName:(await one(ctx.db,'SELECT username FROM users WHERE id=?',[item.ownerId]))?.username||'账号已删除'})));
 return result;
}
async function adminOrderList(ctx,base,statusExpression,mapper){
 const filters=[base],values=[],status=ctx.params.get('status'),keyword=ctx.params.get('keyword');
 if(status){filters.push('('+statusExpression+')=?');values.push(status);}
 if(keyword){filters.push("(instr(lower(title),lower(?))>0 OR instr(lower(body),lower(?))>0 OR EXISTS(SELECT 1 FROM users u WHERE u.id IN (records.owner_id,records.peer_id) AND instr(lower(u.username),lower(?))>0))");values.push(keyword,keyword,keyword);}
 return list(ctx.db,'order',ctx.params,filters.join(' AND '),values,mapper);
}
async function adminPaymentDTO(ctx,record){
 const body=parse(record.body),buyer=await one(ctx.db,'SELECT username FROM users WHERE id=?',[record.owner_id]);
 return{...row(record),...body,amount:body.actualAmount,paidAt:body.paymentTime||body.paidAt,goodsTitle:record.title,buyerUsername:body.buyerUsername||buyer?.username||'',buyerId:record.owner_id,sellerId:record.peer_id};
}
const adminLogisticsExpression="CASE WHEN json_extract(body,'$.logisticsStatus') IN ('PENDING','PICKED_UP','IN_TRANSIT','DELIVERING','DELIVERED','REJECTED','LOST','EXCEPTION') THEN json_extract(body,'$.logisticsStatus') WHEN state IN ('COMPLETED','REVIEWED') OR COALESCE(json_extract(body,'$.completedAt'),'')<>'' THEN 'DELIVERED' WHEN state='SHIPPED' OR COALESCE(json_extract(body,'$.shippedAt'),'')<>'' THEN 'IN_TRANSIT' ELSE 'PENDING' END";
function adminLogisticsDTO(record){return{...row(record),...integrationTrackingView(record),isOvertime:parse(record.body).isOvertime??null};}
async function userList(ctx){const{page,size}=pageParams(ctx.params);const values=[];let filter='1=1';if(ctx.params.get('keyword')){filter+=' AND (instr(lower(username),lower(?))>0 OR instr(lower(email),lower(?))>0)';values.push(ctx.params.get('keyword'),ctx.params.get('keyword'));}if(ctx.params.get('status')){filter+=' AND status=?';values.push(ctx.params.get('status'));}const total=(await one(ctx.db,'SELECT COUNT(*) n FROM users WHERE '+filter,values)).n;const users=await all(ctx.db,'SELECT * FROM users WHERE '+filter+' ORDER BY id DESC LIMIT ? OFFSET ?',[...values,size,page*size]);return paged(users.map(r=>({...userInfo(r,true),createdAt:r.created_at,bannedUntil:r.banned_until,banReason:r.ban_reason})),total,page,size);}
async function reviewList(ctx){const out=await recordList(ctx,'review');out.content=out.content.map(r=>({...r,type:r.tradeType==='MEETUP'?'MEETUP':'ONLINE',reviewType:r.tradeType==='MEETUP'?'MEETUP_REVIEW':'REVIEW',stars:r.rating,reviewerId:r.ownerId,revieweeId:r.peerId,status:r.status==='PUBLISHED'?'NORMAL':r.status}));return out;}
async function adminRecord(ctx,kind,number){const r=await get(ctx.db,kind,id(number));const b=parse(r.body),trade=await get(ctx.db,b.tradeType.toLowerCase(),b.tradeId);return{...(await withCaseAppeals(ctx.db,[caseView(r)]))[0],amount:parse(trade.body).actualAmount,buyerId:trade.owner_id,sellerId:trade.peer_id,events:b.events||[]};}
function requireIndependentOperator(ctx,trade){if([trade.owner_id,trade.peer_id].includes(ctx.user.id))fail(403,'不能处理自己参与交易的争议或申诉');}
function validatePenalty(trade,penaltyType,responsible){
 if(!['NO_SHOW','MISMATCH'].includes(penaltyType))fail(400,'违规类型不正确')
 if(![trade.owner_id,trade.peer_id].includes(responsible))fail(400,'责任用户不属于这笔交易')
}
async function resolveCase(ctx,record,approved,reason,penaltyType=null){const b=parse(record.body);if(!['PENDING','ESCALATED','PROCESSING'].includes(record.state))fail(409,'该记录已处理');const trade=await get(ctx.db,b.tradeType.toLowerCase(),b.tradeId),tradeBody=parse(trade.body);requireIndependentOperator(ctx,trade);tradeBody.pendingCaseCount=Math.max(0,(tradeBody.pendingCaseCount||0)-1);const remaining=await pendingCreditCount(ctx.db,trade.id,record.id);tradeBody.pendingCaseCount=remaining;const resultState=approved?'UPHELD':record.kind==='case'&&ctx.body.decision==='INSUFFICIENT'?'INSUFFICIENT':'REJECTED';const extras=[];const responsible=ctx.body.responsibleUserId?id(ctx.body.responsibleUserId):record.peer_id;if(approved&&penaltyType){validatePenalty(trade,penaltyType,responsible);extras.push(stmt(ctx.db,"INSERT OR IGNORE INTO credit_events(user_id,opponent_id,trade_type,trade_id,kind,state,weight,completed_at,mature_at,month,reason,created_at) VALUES(?,?,?,?,'BREACH','SETTLED',1,?,?,?,?,?) ON CONFLICT(user_id,trade_type,trade_id,kind) DO UPDATE SET state='SETTLED',completed_at=excluded.completed_at,mature_at=excluded.mature_at,month=excluded.month,reason=excluded.reason WHERE credit_events.state='REVOKED'",[responsible,responsible===trade.owner_id?trade.peer_id:trade.owner_id,trade.kind.toUpperCase(),trade.id,now(),now(),chinaDate(now()).slice(0,7),reason,now()]));extras.push(stmt(ctx.db,"UPDATE credit_events SET state='REVOKED',reason=? WHERE trade_id=? AND kind='FULFILLMENT'",['交易存在成立的责任争议，正履约证据撤销',trade.id]));extras.push(stmt(ctx.db,'DELETE FROM pair_rewards WHERE event_id IN (SELECT id FROM credit_events WHERE trade_id=? AND kind=\'FULFILLMENT\')',[trade.id]));}
 let state=trade.state;if(!remaining&&trade.kind==='meetup'&&tradeBody.buyerConfirmed&&tradeBody.sellerConfirmed&&trade.state==='PARTIALLY_CONFIRMED'){state='COMPLETED';tradeBody.completedAt=now();if(!approved||!penaltyType)extras.push(...rewardStatements(ctx.db,trade,tradeBody.completedAt));}const updatedCase={...b,decisionReason:reason,decision:resultState,penaltyType,responsibleUserId:approved?responsible:null,decidedAt:now(),decidedBy:ctx.user.id,...(ctx.arbitrationRecord?{arbitration:ctx.arbitrationRecord}:{})};await ctx.db.batch([updateStatement(ctx.db,record,updatedCase,resultState),stmt(ctx.db,'INSERT INTO transaction_guards(value) VALUES(changes())'),updateStatement(ctx.db,trade,tradeBody,state),stmt(ctx.db,'INSERT INTO transaction_guards(value) VALUES(changes())'),...extras,stmt(ctx.db,'DELETE FROM transaction_guards')]);await notify(ctx.db,record.owner_id,'争议处理结果',reason,'DISPUTE',record.id);await notify(ctx.db,record.peer_id,'争议处理结果',reason,'DISPUTE',record.id);await audit(ctx,'处理争议',record.id);return adminRecord(ctx,record.kind,record.id);}
export async function adminRoutes(ctx){const{path,method,db,body,params}=ctx;if(!path.startsWith('/admin/')&&!['/users','/audit-logs'].includes(path)&&!/^\/reports\/\d+\/handle$/.test(path))return undefined;requireAdmin(ctx);
 if(path==='/admin/catalog/access'&&method==='GET')return ctx.user.permissions;
 if(path==='/admin/catalog/permissions'&&method==='GET')return permissions().map(code=>({code,name:code,description:code}));
 if(path==='/users'&&method==='GET')return userList(ctx);
 if(path==='/admin/users/ban'&&method==='POST'){await ban(ctx,body.userId,body.days,text(body.reason,5,200));return null;}
 const unban=path.match(/^\/admin\/users\/(\d+)\/unban$/);if(unban&&method==='POST'){await run(db,"UPDATE users SET status='ACTIVE',banned_until=NULL,ban_reason=NULL,updated_at=? WHERE id=?",[now(),id(unban[1])]);await audit(ctx,'解除用户限制',unban[1]);return null;}
 const userRoles=path.match(/^\/admin\/users\/(\d+)\/roles$/);if(userRoles&&method==='PUT'){const target=id(userRoles[1]);if(!Array.isArray(body.roles)||body.roles.length<1||body.roles.length>20)fail(400,'请选择用户角色');const allowed=(await all(db,"SELECT title FROM records WHERE kind='role' AND deleted_at IS NULL")).map(r=>r.title);if(body.roles.some(r=>!allowed.includes(r)))fail(400,'包含不存在的角色');if(target===ctx.user.id&&!body.roles.includes('ADMIN'))fail(400,'不能移除当前管理员自己的管理角色');await db.batch([stmt(db,'UPDATE users SET roles=?,updated_at=? WHERE id=?',[JSON.stringify(body.roles),now(),target]),stmt(db,'DELETE FROM sessions WHERE user_id=?',[target])]);await audit(ctx,'修改用户角色',target);return null;}
 const resources=path.match(/^\/admin\/(categories|tags|campuses|roles)(?:\/(\d+|tree|sort))?$/);if(resources){const kind={categories:'category',tags:'tag',campuses:'campus',roles:'role'}[resources[1]],key=resources[2];if(method==='GET'){if(key==='tree'||!key&&kind==='category')return categories(ctx,true);if(!key&&kind==='tag'){const result=await recordList(ctx,'tag');result.content=result.content.map(r=>({...r,name:r.title}));return result;}if(key&&/^\d+$/.test(key))return kind==='role'?roleView(db,await get(db,kind,id(key))):row(await get(db,kind,id(key)));const records=(await all(db,'SELECT * FROM records WHERE kind=? AND deleted_at IS NULL ORDER BY id',[kind])).map(r=>({...row(r),name:r.title}));if(kind==='role')return Promise.all((await all(db,"SELECT * FROM records WHERE kind='role' AND deleted_at IS NULL ORDER BY id")).map(r=>roleView(db,r)));return kind==='tag'?{...paged(records,records.length,0,100)}:records;}if(key==='sort'&&method==='PUT'){if(!Array.isArray(body))fail(400,'分类排序格式不正确');for(const item of body.slice(0,50)){const r=await get(db,kind,id(item.id));await update(db,r,{...parse(r.body),sortOrder:Number(item.sortOrder)||0});}return null;}const existing=key?await get(db,kind,id(key)):null;if(method==='DELETE'){if(kind==='role'&&await one(db,"SELECT 1 FROM users u,json_each(u.roles) j WHERE j.value=? LIMIT 1",[existing.title]))fail(409,'角色仍分配给用户，请先调整用户角色');if(kind==='role'&&['ADMIN','USER'].includes(existing.title))fail(400,'不能删除基础角色');if(kind==='category'&&await one(db,"SELECT 1 FROM records WHERE deleted_at IS NULL AND (kind='goods' AND json_extract(body,'$.categoryId')=? OR kind='category' AND json_extract(body,'$.parentId')=?)",[existing.id,existing.id]))fail(409,'分类仍有关联商品或子分类，请先迁移');await softDelete(db,existing);await audit(ctx,'删除'+kind,existing.id);return null;}if(['POST','PUT','PATCH'].includes(method)){const title=text(kind==='role'&&existing&&body.name===undefined?existing.title:body.name,1,kind==='role'?50:40);if(kind==='role'&&existing&&title!==existing.title)fail(400,'已创建角色不能改名，请创建新角色并迁移分配');if(kind==='role'&&!existing&&await one(db,"SELECT 1 FROM records WHERE kind='role' AND title=? AND deleted_at IS NULL",[title]))fail(409,'角色名称已存在');const b={...(existing?parse(existing.body):{}),...pick(body,['description','iconUrl','enabled','sortOrder','parentId','code','status','permissions'])};if(b.parentId){b.parentId=id(b.parentId);if(existing?.id===b.parentId)fail(400,'分类不能以自己为父分类');let parent=await get(db,'category',b.parentId);for(let i=0;i<30;i++){if(existing?.id===parent.id)fail(400,'分类层级不能形成循环');const next=parse(parent.body).parentId;if(!next)break;parent=await get(db,'category',next);if(i===29)fail(400,'分类层级过深');}}if(kind==='role'&&b.permissions){if(!Array.isArray(b.permissions)||b.permissions.some(p=>!permissions().includes(p)))fail(400,'权限编号不正确');}const state=body.status==='INACTIVE'||body.enabled===false?'INACTIVE':'ACTIVE';const saved=existing?await update(db,existing,b,state,title):await create(db,kind,b,{title,state});await audit(ctx,'保存'+kind,saved.id);return{...row(saved),name:saved.title};}}
 const inventory=path.match(/^\/admin\/catalog\/goods\/(\d+)(?:\/(status|violation))?$/);if(inventory){const r=await get(db,'goods',id(inventory[1]));if(method==='GET')return goodsDTO(ctx,r);if(method==='PUT'&&inventory[2]==='status'){if(!['APPROVED','OFFLINE'].includes(body.status))fail(400,'商品状态不正确');if(await one(db,'SELECT 1 FROM trade_locks WHERE goods_id=?',[r.id])||r.state==='SOLD')fail(409,'交易锁定或已售出的商品请从交易纠纷处理');const reason=text(body.reason,5,200);const value=await update(db,r,{...parse(r.body),moderationReason:reason},body.status);await notify(db,r.owner_id,'商品状态调整',reason,'GOODS',r.id);await audit(ctx,'修改商品状态',r.id);return goodsDTO(ctx,value);}if(method==='POST'&&inventory[2]==='violation'){if(body.action==='BAN'&&!ctx.user.roles.includes('ADMIN')&&!ctx.user.permissions.includes('system:user:ban'))fail(403,'没有封禁用户的权限');if(!['WARN','BAN'].includes(body.action))fail(400,'处理方式不正确');if(['LOCKED','SOLD'].includes(r.state))fail(409,'请从交易纠纷处理此商品');const reason=text(body.reason,5,200);if(body.action==='BAN')await ban(ctx,r.owner_id,body.days,reason,r);else await update(db,r,{...parse(r.body),moderationReason:reason},'OFFLINE');await notify(db,r.owner_id,'违规商品处理',reason,'GOODS',r.id);await audit(ctx,'处理违规商品',r.id);return null;}}
 if(path==='/admin/catalog/reviews'&&method==='GET')return reviewList(ctx);
 const review=path.match(/^\/admin\/catalog\/reviews\/(?:ONLINE|MEETUP|REVIEW|MEETUP_REVIEW)\/(\d+)(?:\/(status))?$/);if(review){const r=await get(db,'review',id(review[1]));if(method==='GET')return row(r);if(method==='PUT'&&review[2]){if(!['NORMAL','HIDDEN','VOIDED'].includes(body.status))fail(400,'评价状态不正确');return row(await update(db,r,{...parse(r.body),moderationReason:text(body.reason,5,200)},body.status==='NORMAL'?'PUBLISHED':body.status));}}
 if(path==='/admin/catalog/reports'&&method==='GET')return recordList(ctx,'report');
 const report=path.match(/^\/reports\/(\d+)\/handle$/);if(report&&method==='POST'){const r=await get(db,'report',id(report[1]));return row(await update(db,r,{...parse(r.body),handleResult:text(params.get('handleResult'),5,1000),handledBy:ctx.user.id,handledAt:now()},params.get('approved')==='true'?'HANDLED':'REJECTED'));}
 if(path==='/admin/catalog/notifications'&&method==='GET'){const result=await recordList(ctx,'notification');result.content=result.content.map(r=>({...r,receiverId:r.ownerId}));return result;}
 if(path==='/audit-logs'&&method==='GET'){const result=await recordList(ctx,'audit');result.content=result.content.map(r=>({...r,operatorName:r.operator,actionType:r.action,targetId:r.target,result:'SUCCESS'}));return result;}
 if(path==='/admin/trades'&&method==='GET'){
  const kind=params.get('type')==='ONLINE'?'order':'meetup',filters=[],values=[];
  if(params.get('status')){filters.push('state=?');values.push(params.get('status'));}
  addRegisterSearch(params,filters,values,['title',"json_extract(body,'$.orderNo')","json_extract(body,'$.tradeNo')"],['id','owner_id','peer_id']);
  return tradePage(ctx,kind,filters.join(' AND '),values);
 }
 if(path==='/admin/trades/credit'&&method==='GET'){
  const userId=id(params.get('userId')),account=await creditAccount(db,userId),{page,size}=pageParams(params);
  const filters=['e.user_id=?'],args=[userId];
  addRegisterSearch(params,filters,args,['r.title','e.reason',"json_extract(r.body,'$.orderNo')"],['e.id','e.trade_id']);
  const from=' FROM credit_events e JOIN records r ON r.id=e.trade_id WHERE '+filters.join(' AND ');
  const [counts,values]=await readBatch(db,[
   stmt(db,'SELECT COUNT(*) n'+from,args),
   stmt(db,'SELECT e.*,r.title,r.body trade_body'+from+' ORDER BY e.id DESC LIMIT ? OFFSET ?',[...args,size,page*size])
  ])
  return{account,events:paged(values.map(creditEventView),counts[0].n,page,size)};
 }
 const tradeDetail=path.match(/^\/admin\/trades\/(MEETUP|ONLINE)\/(\d+)$/);if(tradeDetail&&method==='GET')return tradeView(ctx,await get(db,tradeDetail[1]==='MEETUP'?'meetup':'order',id(tradeDetail[2])));
 if(path==='/admin/meetups/cases'&&method==='GET')return recordList(ctx,'case');
 const evidenceReview=path.match(/^\/admin\/meetups\/evidence\/(\d+)-(\d+)\/review$/);if(evidenceReview&&method==='POST')return reviewCaseEvidence(ctx,evidenceReview[1],evidenceReview[2]);
 const meetupCase=path.match(/^\/admin\/meetups\/cases\/(\d+)(?:\/(decide|appeal-review))?$/);if(meetupCase){const record=await get(db,'case',id(meetupCase[1]));if(method==='GET')return adminRecord(ctx,'case',record.id);if(method==='POST'&&meetupCase[2]==='decide'){if(!['UPHELD','REJECTED','INSUFFICIENT'].includes(body.decision))fail(400,'裁决结果不正确');return resolveCase(ctx,record,body.decision==='UPHELD',text(body.reason,5,1000),body.penaltyType);}if(method==='POST'&&meetupCase[2]==='appeal-review'){const appeal=await one(db,"SELECT * FROM records WHERE kind='appeal' AND state='PENDING' AND json_extract(body,'$.targetId')=?",[record.id]);if(!appeal)fail(404,'没有待处理的申诉');if(!['OVERTURNED','MAINTAINED'].includes(body.result))fail(400,'复核结果不正确');return resolveAppeal(ctx,appeal,body.result==='OVERTURNED',text(body.note,5,1000));}}
 if(path==='/admin/disputes'&&method==='GET'){const selected=params.get('status');if(selected)params.set('status',({SUBMITTED:'PENDING',PENDING_ARBITRATION:'ESCALATED',ARBITRATING:'PROCESSING',COMPLETED:'UPHELD'}[selected]||selected));const output=await recordList(ctx,'dispute');output.content=await Promise.all(output.content.map(r=>adminRecord(ctx,'dispute',r.id)));return output;}
 const dispute=path.match(/^\/admin\/disputes\/(\d+)(?:\/(claim|arbitrate))?$/);if(dispute){const r=await get(db,'dispute',id(dispute[1]));if(method==='GET')return adminRecord(ctx,'dispute',r.id);if(method==='POST'&&dispute[2]==='claim'){const b=parse(r.body);requireIndependentOperator(ctx,await get(db,b.tradeType.toLowerCase(),b.tradeId));if(!['PENDING','ESCALATED'].includes(r.state))fail(409,'此纠纷已被处理或认领');return row(await update(db,r,{...parse(r.body),arbitratorId:ctx.user.id},'PROCESSING'));}if(method==='POST'&&dispute[2]==='arbitrate')return arbitrate(ctx,r);}
 if(path==='/admin/refunds'&&method==='GET')return refundList(ctx);
 const refund=path.match(/^\/admin\/refunds\/([A-Za-z0-9_-]+)(?:\/(approve|reject))?$/);if(refund){const record=await one(db,"SELECT * FROM records WHERE kind='refund' AND json_extract(body,'$.refundNo')=? AND deleted_at IS NULL",[refund[1]]);if(!record)fail(404,'退款申请不存在');if(method==='GET')return refundView(record);if(method==='PUT'&&refund[2])requireIndependentOperator(ctx,await get(db,'order',parse(record.body).tradeId));if(method==='PUT'&&refund[2]==='reject'){if(!['PENDING','APPROVED'].includes(record.state)||parse(record.body).executionStartedAt)fail(409,'退款已进入执行或结束，不能驳回');const b=parse(record.body);const t=await get(db,'order',b.tradeId);await db.batch([updateStatement(db,record,{...b,rejectReason:text(params.get('reason')||body.reason,5,1000)},'REJECTED'),stmt(db,'INSERT INTO transaction_guards(value) VALUES(changes())'),updateStatement(db,t,{...parse(t.body),pendingCaseCount:Math.max(0,(parse(t.body).pendingCaseCount||0)-1)}),stmt(db,'INSERT INTO transaction_guards(value) VALUES(changes())'),stmt(db,'DELETE FROM transaction_guards')]);return null;}if(method==='PUT'&&refund[2]==='approve'){const{approveRefund}=await import('./payment.mjs');return approveRefund(ctx,record);}}
 if(['/admin/appeals/pending','/admin/appeals'].includes(path)&&method==='GET'){if(path.endsWith('/pending'))params.set('status','PENDING');return recordList(ctx,'appeal');}
 const appeal=path.match(/^\/admin\/appeals\/(\d+)(?:\/(review))?$/);if(appeal){const record=await get(db,'appeal',id(appeal[1]));if(method==='GET')return appealView(record);if(method==='POST'&&appeal[2]){if(!['APPROVED','ACCEPTED','OVERTURNED','REJECTED'].includes(body.status))fail(400,'申诉审核结果不正确');return resolveAppeal(ctx,record,['APPROVED','ACCEPTED','OVERTURNED'].includes(body.status),text(body.reviewComment||body.reason,5,1000));}}
 if(path==='/admin/payments'&&method==='GET')return adminOrderList(ctx,"json_extract(body,'$.paymentStarted')=1",'state',r=>adminPaymentDTO(ctx,r));
 const payment=path.match(/^\/admin\/payments\/([A-Za-z0-9_-]+)$/);if(payment&&method==='GET'){const record=await one(db,"SELECT * FROM records WHERE kind='order' AND json_extract(body,'$.orderNo')=?",[payment[1]]);if(!record)fail(404,'订单不存在');return{order:await tradeView(ctx,record),logs:(await all(db,"SELECT * FROM records WHERE kind='paymentLog' AND json_extract(body,'$.orderNo')=? ORDER BY id",[payment[1]])).map(row)};}
 if(path==='/admin/logistics'&&method==='GET')return adminOrderList(ctx,"json_extract(body,'$.trackingNumber') IS NOT NULL",adminLogisticsExpression,adminLogisticsDTO);
 if(path==='/admin/statistics/overview'&&method==='GET')return overview(db);
 if(path==='/admin/statistics/trend'&&method==='GET')return trend(db,params);
 if(path==='/admin/statistics/categories'&&method==='GET')return categoryTotals(db);
 return undefined;
}
async function resolveAppeal(ctx,appeal,approved,reason){
 if(appeal.state!=='PENDING')fail(409,'该申诉已处理');
 const b=parse(appeal.body),target=await get(ctx.db,b.targetType,b.targetId),trade=await get(ctx.db,b.tradeType.toLowerCase(),b.tradeId),tb=parse(trade.body);
 requireIndependentOperator(ctx,trade);
 tb.pendingCaseCount=await pendingCreditCount(ctx.db,trade.id,appeal.id);
 const extra=[updateStatement(ctx.db,trade,tb),stmt(ctx.db,'INSERT INTO transaction_guards(value) VALUES(changes())')];
 if(approved){
  extra.push(updateStatement(ctx.db,target,{...parse(target.body),appealResult:'OVERTURNED',appealReason:reason},'OVERTURNED'),stmt(ctx.db,'INSERT INTO transaction_guards(value) VALUES(changes())'));
  // A trade may have several independent decisions. Only remove penalties without a surviving basis.
  extra.push(stmt(ctx.db,"UPDATE credit_events SET state='REVOKED',reason=? WHERE trade_id=? AND kind='BREACH' AND NOT EXISTS(SELECT 1 FROM records c WHERE c.deleted_at IS NULL AND c.kind IN ('case','dispute') AND c.state='UPHELD' AND json_extract(c.body,'$.penaltyType') IN ('NO_SHOW','MISMATCH') AND CAST(json_extract(c.body,'$.tradeId') AS INTEGER)=credit_events.trade_id AND CAST(json_extract(c.body,'$.responsibleUserId') AS INTEGER)=credit_events.user_id)",[reason,trade.id]));
  const adverse=(await one(ctx.db,'SELECT COUNT(*) n FROM records c WHERE '+adverseCreditCase+" AND c.id<>? AND CAST(json_extract(c.body,'$.tradeId') AS INTEGER)=?",[target.id,trade.id])).n;
  if(!adverse&&trade.state==='COMPLETED'&&tb.completedAt){
   extra.push(...rewardStatements(ctx.db,trade,tb.completedAt));
   extra.push(stmt(ctx.db,"UPDATE credit_events SET state='PENDING',reason=? WHERE trade_id=? AND kind='FULFILLMENT' AND state='REVOKED'",['申诉成立，按原交易观察期重新核对结算资格',trade.id]));
  }
 }
 await update(ctx.db,appeal,{...b,reviewComment:reason,reviewedBy:ctx.user.id,reviewedAt:now()},approved?'APPROVED':'REJECTED',appeal.title,extra);
 await audit(ctx,'复核申诉',appeal.id);return appealView(await get(ctx.db,'appeal',appeal.id));
}

async function arbitrate(ctx,record){
 const dispute=parse(record.body),trade=await get(ctx.db,'order',dispute.tradeId)
 requireIndependentOperator(ctx,trade)
 if(record.state!=='PROCESSING')fail(409,'请先认领待仲裁纠纷')
 if(Number(dispute.arbitratorId)!==ctx.user.id)fail(403,'请由认领该纠纷的管理员提交仲裁')
 const body=ctx.body,reason=text(body.reason,20,1000),result=body.result
 const isRefund=['FULL_REFUND','PARTIAL_REFUND'].includes(result)
 if(!isRefund&&!['REJECT','NEED_MORE_EVIDENCE'].includes(result))fail(400,'仲裁结果不正确')
 if(isRefund&&body.penaltyType)validatePenalty(trade,body.penaltyType,body.responsibleUserId==null?record.peer_id:id(body.responsibleUserId))
 const existing=await all(ctx.db,"SELECT * FROM records WHERE kind='refund' AND deleted_at IS NULL AND CAST(json_extract(body,'$.tradeId') AS INTEGER)=? AND state NOT IN ('REJECTED','CANCELLED')",[trade.id])
 const sameCase=existing.find(r=>Number(parse(r.body).disputeId)===record.id)
 if(sameCase&&!isRefund)fail(409,'该仲裁已发起退款，请按原退款单核对结果')
 if(isRefund&&existing.some(r=>r!==sameCase))fail(409,'订单已有其他退款记录，请先核对原退款单')
 if(result==='NEED_MORE_EVIDENCE'){const b=parse(record.body);return caseView(await update(ctx.db,record,{...b,arbitration:{result,reason,executed:false,createdAt:now()}},'ESCALATED'));}let refund=null;if(['FULL_REFUND','PARTIAL_REFUND'].includes(result)){const b=parse(record.body),tb=parse(trade.body),amount=Number(body.refundAmount),total=Number(tb.actualAmount);if(!/^\d+(?:\.\d{1,2})?$/.test(String(body.refundAmount)))fail(400,'退款金额最多保留两位小数');if(!tb.paymentVerified||!tb.alipayTradeNo)fail(409,'订单尚无经渠道核实的支付，不能执行退款');if(!Number.isFinite(amount)||amount<=0||amount>total||result==='FULL_REFUND'&&Math.round(amount*100)!==Math.round(total*100)||result==='PARTIAL_REFUND'&&amount>=total)fail(400,'退款金额与仲裁类型不匹配');refund=sameCase;if(!refund){const refundNo='ARB'+record.id+'-'+crypto.randomUUID().slice(0,8);await update(ctx.db,trade,{...tb,pendingCaseCount:(tb.pendingCaseCount||0)+1},trade.state,trade.title,[insertRecord(ctx.db,'refund',{tradeId:trade.id,tradeType:'ORDER',orderId:trade.id,orderNo:tb.orderNo,disputeId:record.id,refundNo,refundAmount:amount,amount,reason},{ownerId:trade.owner_id,peerId:trade.peer_id,goodsId:trade.goods_id,title:trade.title,state:'PENDING'})]);refund=await one(ctx.db,"SELECT * FROM records WHERE kind='refund' AND json_extract(body,'$.refundNo')=?",[refundNo]);}else if(Math.round(Number(parse(refund.body).refundAmount)*100)!==Math.round(amount*100))fail(409,'已有退款执行记录，不能修改金额，请核对渠道流水');const{refundPayment}=await import('./payment.mjs');
  // Resuming arbitration may reconcile a prior payment, never repeat it implicitly.
  const settled=await refundPayment(ctx,refund,{receiptOnly:refund.state==='EXECUTING'})
  if(!settled)fail(409,'请先在退款处理中核对原单，再继续仲裁')
 }ctx.arbitrationRecord={result,reason,refundAmount:refund?Number(parse(refund.body).refundAmount):null,executed:!!refund,executionNote:refund?'支付宝沙箱已验签确认退款':'无需执行渠道退款',createdAt:now()};return resolveCase(ctx,record,result!=='REJECT',reason,body.penaltyType||null);}

async function roleView(db,r){const b=parse(r.body);return{...row(r),name:r.title,permissions:b.permissions||[],permissionCount:(b.permissions||[]).length,userCount:(await one(db,'SELECT COUNT(DISTINCT u.id) n FROM users u,json_each(u.roles) j WHERE j.value=?',[r.title])).n,builtIn:['ADMIN','USER'].includes(r.title)};}
