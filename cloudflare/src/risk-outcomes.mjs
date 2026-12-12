import {all,parse,DAY} from './db.mjs';

export const OUTCOME_SOURCE='TRADE_OUTCOME_V1';
export const CONTROLLED_OUTCOME_SOURCE='CONTROLLED_TRADE_OUTCOME_V1';
const time=value=>Date.parse(value);
// Labels describe the seller captured by the original pre-trade snapshot.
// A refund or a low star rating is not a finding of seller responsibility.
export async function outcomeDataset(ctx,controlled=false){
 const records=await all(ctx.db,`SELECT r.*,(SELECT json_extract(profile,'$.qaCohort') FROM users WHERE id=r.owner_id) qa_cohort,(SELECT json_extract(profile,'$.qaCohort') FROM users WHERE id=r.peer_id) peer_cohort,t.id trade_id,t.kind trade_kind,t.state trade_state,t.body trade_body,t.created_at trade_created,
  EXISTS(SELECT 1 FROM users qa WHERE qa.id IN(r.owner_id,r.peer_id,t.owner_id,t.peer_id) AND json_extract(qa.profile,'$.qaCohort') IS NOT NULL) controlled_actor
  FROM records r JOIN records t ON t.kind IN ('order','meetup') AND t.deleted_at IS NULL
   AND json_extract(t.body,'$.riskSnapshotKey')=json_extract(r.body,'$.captureKey')
   AND t.goods_id=r.goods_id AND t.owner_id=r.peer_id AND t.peer_id=r.owner_id
  WHERE r.kind='risk' AND r.deleted_at IS NULL AND json_extract(r.body,'$.collectionSource')='TRADE_CREATED'`);
 const decisions=await all(ctx.db,"SELECT id,kind,state,body,updated_at FROM records WHERE kind IN ('case','dispute','refund','appeal') AND deleted_at IS NULL");
 const events=await all(ctx.db,"SELECT user_id,trade_id,kind,state,mature_at,created_at FROM credit_events WHERE kind IN ('FULFILLMENT','BREACH')");
 const byTrade=new Map(),byEvent=new Map();
 for(const d of decisions){const b=parse(d.body),key=Number(b.tradeId);if(!byTrade.has(key))byTrade.set(key,[]);byTrade.get(key).push({...d,body:b});}
 for(const e of events){if(!byEvent.has(e.trade_id))byEvent.set(e.trade_id,[]);byEvent.get(e.trade_id).push(e);}
 const collection={linkedSnapshots:0,normal:0,risk:0,observing:0,pendingDecision:0,refundedWithoutResponsibility:0,unfinished:0,testExcluded:0,sandboxOrders:0,invalidLink:0};
 const rows=[];
 for(const r of records){
  const b=parse(r.body),trade=parse(r.trade_body),observed=time(b.asOf),created=time(r.trade_created);
  const isControlled=!!r.controlled_actor||b.datasetOrigin==='CONTROLLED_QA';
  if(isControlled!==controlled){collection.testExcluded++;continue;}
  collection.linkedSnapshots++;
  if(!controlled&&r.trade_kind==='order'&&trade.paymentSandbox===true){collection.sandboxOrders++;continue;}
  if(b.dataQualityStatus==='CONTAMINATED_QA'||!b.captureKey||!Number.isFinite(observed)||!Number.isFinite(created)||observed>created||r.owner_id===r.peer_id){collection.invalidLink++;continue;}
  const ds=byTrade.get(r.trade_id)||[],es=(byEvent.get(r.trade_id)||[]).filter(e=>e.user_id===r.owner_id);
  if(ds.some(d=>['case','dispute'].includes(d.kind)&&['PENDING','ESCALATED','PROCESSING'].includes(d.state)||d.kind==='appeal'&&d.state==='PENDING'||d.kind==='refund'&&['PENDING','APPROVED','EXECUTING'].includes(d.state))){collection.pendingDecision++;continue;}
  const breach=ds.filter(d=>['case','dispute'].includes(d.kind)&&d.state==='UPHELD'&&['NO_SHOW','MISMATCH'].includes(d.body.penaltyType)&&Number(d.body.responsibleUserId)===r.owner_id);
  let label,available,reason;
  if(breach.length&&es.some(e=>e.kind==='BREACH'&&e.state==='SETTLED')){
   const decided=ds.filter(d=>['case','dispute','appeal'].includes(d.kind)).map(d=>time(d.updated_at));
   available=Math.max(...decided)+(controlled?0:7*DAY);label=1;reason=controlled?'受控责任场景已结案，仅用于测试模型；申诉待处理时撤回标签':'卖家责任违约裁决有效，申诉已结且裁决观察期结束';
  }else{
   if(breach.length){collection.unfinished++;continue;}
   if(ds.some(d=>d.kind==='refund'&&d.state==='REFUNDED')){collection.refundedWithoutResponsibility++;continue;}
   if(!controlled&&es.some(e=>e.kind==='FULFILLMENT'&&e.state==='PENDING'&&time(e.mature_at)>Date.now())){collection.observing++;continue;}
   const fulfilled=es.filter(e=>e.kind==='FULFILLMENT'&&(controlled?['SETTLED','MONTHLY_LIMIT','PENDING']:['SETTLED','MONTHLY_LIMIT']).includes(e.state));
   if(r.trade_state!=='COMPLETED'||!fulfilled.length||r.trade_kind==='order'&&trade.paymentVerified!==true){collection.unfinished++;continue;}
   const completed=time(trade.completedAt);
   if(!Number.isFinite(completed)||completed<created){collection.invalidLink++;continue;}
   available=Math.max(completed+(controlled?0:7*DAY),...fulfilled.map(e=>controlled?completed:time(e.mature_at)),...ds.filter(d=>['case','dispute','appeal'].includes(d.kind)).map(d=>time(d.updated_at)));
   label=0;reason=controlled?'受控双方已确认交付，仅用于测试模型；信誉仍按七天观察期结算':'真实交易完成且履约观察期结束，无待处理争议或有效卖家责任处罚';
  }
  if(!Number.isFinite(available)||available>Date.now()){collection.observing++;continue;}
  collection[label?'risk':'normal']++;
  rows.push({id:r.id,goodsId:r.goods_id,sellerId:r.owner_id,requesterId:r.peer_id,reviewerId:null,observedAt:b.asOf,reviewedAt:new Date(available).toISOString(),label,features:b.features,featureSchemaVersion:b.featureSchemaVersion,reviewReason:reason,datasetOrigin:controlled?'CONTROLLED_QA':b.datasetOrigin,labelSource:controlled?CONTROLLED_OUTCOME_SOURCE:OUTCOME_SOURCE,outcomeVerified:true,controlledPartition:controlled&&r.qa_cohort===r.peer_cohort?String(r.qa_cohort).match(/_(train|validation|test)$/)?.[1]||null:null,controlledCohort:controlled?r.qa_cohort:null,tradeId:r.trade_id,tradeKind:r.trade_kind,snapshot:b});
 }
 return{rows,collection};
}
