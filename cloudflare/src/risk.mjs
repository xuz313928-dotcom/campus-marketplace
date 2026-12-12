import{controlledStatus,trainControlled,scoreForAudience,setControlledExposure}from'./controlled-risk.mjs';
import{outcomeDataset}from'./risk-outcomes.mjs';
import{feedbackResearchStatus,scenarioVerificationStatus}from'./feedback-research.mjs';
import{realTrade,realCreditEvent}from'./evidence-origin.mjs';
import{assessLinks,urlRiskStatus,urlRiskProof}from'./url-risk.mjs';
import{FEATURES,activeModel,scoreActive,trainRisk,ruleAssessment,loadRiskDataset,prepareDataset,datasetReadiness}from'./risk-model.mjs';
import{all,one,run,stmt,get,list,row,create,insertRecord,update,parse,text,id,fail,requireUser,requireAdmin,setting,now,later,DAY}from'./db.mjs';
import{goodsAccess}from'./catalog.mjs';
import{creditAccount}from'./credit.mjs';
export async function assess(ctx,goodsId,persist=true){const goods=await goodsAccess(ctx,goodsId),b=parse(goods.body),ended=now(),start=later(-30*DAY),uid=goods.owner_id;const qaSeller=await one(ctx.db,"SELECT 1 FROM users WHERE id=? AND json_extract(profile,'$.qaCohort') IS NOT NULL",[uid]);const tradeOrigin=qaSeller?'':' AND '+realTrade('records'),eventOrigin=qaSeller?'':' AND '+realCreditEvent('credit_events');const credit=await creditAccount(ctx.db,uid);const counts=await one(ctx.db,"SELECT COUNT(*) total,SUM(CASE WHEN state='CANCELLED' THEN 1 ELSE 0 END) cancelled,SUM(CASE WHEN owner_id=? AND created_at>=? THEN 1 ELSE 0 END) recent FROM records WHERE kind IN ('order','meetup') AND (owner_id=? OR peer_id=?) AND created_at>=? AND created_at<=? AND deleted_at IS NULL"+tradeOrigin,[uid,later(-DAY),uid,uid,start,ended]);const completed=await all(ctx.db,"SELECT id,owner_id,peer_id FROM records WHERE kind IN ('order','meetup') AND state='COMPLETED' AND (owner_id=? OR peer_id=?) AND json_extract(body,'$.completedAt')>=? AND json_extract(body,'$.completedAt')<=? AND deleted_at IS NULL"+tradeOrigin,[uid,uid,start,ended]);const breachRows=await all(ctx.db,"SELECT DISTINCT trade_id FROM credit_events WHERE user_id=? AND kind='BREACH' AND state='SETTLED' AND completed_at>=? AND completed_at<=?"+eventOrigin,[uid,start,ended]);const closed=new Set([...completed.map(r=>r.id),...breachRows.map(r=>r.trade_id)]),breaches={n:breachRows.length},peers=new Map();for(const r of completed){const peer=r.owner_id===uid?r.peer_id:r.owner_id;peers.set(peer,(peers.get(peer)||0)+1);}const prices=b.categoryId&&b.condition?(await all(ctx.db,"SELECT CAST(json_extract(t.body,'$.actualAmount') AS REAL) price FROM records t JOIN records g ON t.goods_id=g.id WHERE t.kind IN ('order','meetup') AND t.state='COMPLETED' AND t.goods_id<>? AND json_extract(t.body,'$.completedAt')>=? AND json_extract(t.body,'$.completedAt')<? AND json_extract(g.body,'$.categoryId')=? AND json_extract(g.body,'$.condition')=? AND "+realTrade('t')+" ORDER BY price",[goods.id,later(-90*DAY),ended,b.categoryId,b.condition])).map(r=>r.price).filter(n=>Number.isFinite(n)&&n>0):[];const median=prices.length<3?null:prices.length%2?prices[(prices.length-1)/2]:(prices[prices.length/2-1]+prices[prices.length/2])/2;const features={cancelRate30d:counts.total?Number(counts.cancelled||0)/counts.total:null,breachRate30d:closed.size?breaches.n/closed.size:null,counterpartyConcentration30d:completed.length?Math.max(0,...peers.values())/completed.length:null,orders24h:Number(counts.recent||0),priceDeviation:median?Math.abs(b.price-median)/median:null,creditProbability:credit.bayesianScore/100,creditEvidence:credit.evidenceAmount};const observedAt=now();
 const controlled=await one(ctx.db,"SELECT 1 FROM users WHERE id IN (?,?) AND json_extract(profile,'$.qaCohort') IS NOT NULL LIMIT 1",[goods.owner_id,ctx.user?.id||0]);
 const assessment={datasetOrigin:controlled?'CONTROLLED_QA':'CAMPUS_REVIEW',featureSchemaVersion:'RISK_FEATURES_V1',goodsId:goods.id,sellerId:goods.owner_id,features,...ruleAssessment(features),asOf:observedAt,observedAt,assessedAt:observedAt,priceReference:{sampleCount:prices.length,median,windowDays:90},sampleCounts:{trades30d:counts.total,cancelled:Number(counts.cancelled||0),breaches:breaches.n},support:{created30d:counts.total,cancelled30d:Number(counts.cancelled||0),closed30d:closed.size,completed30d:completed.length,featureWindowEndedAt:ended,responsibleBreaches30d:breaches.n,historicalPriceSamples:prices.length,historicalMedianPrice:median},calibration:'初始规则尚未校准；样本不足时禁用孤立森林与融合。',notice:'风险提示用于核验，不直接扣减信用。'};
 try{
  let scored;const active=await activeModel(ctx);
  if(active){
   if(ctx.env.PASSWORD_HASHER){const stub=ctx.env.PASSWORD_HASHER.get(ctx.env.PASSWORD_HASHER.idFromName('risk-score'));const response=await stub.fetch('https://tasks.internal/risk/score',{method:'POST',headers:{'Content-Type':'application/json',Authorization:ctx.request.headers.get('Authorization')},body:JSON.stringify({features})});if(response.ok)scored=(await response.json()).data;}
   else scored=await scoreActive(ctx,features);
   if(scored)Object.assign(scored,{trainingSource:'CAMPUS_PRODUCTION',servingScope:'SITE_WIDE',calibration:'参数仅在验证集选择，指标来自独立时间测试集；预警不改变信用。'});
  }
  if(!scored)scored=await scoreForAudience(ctx,features,!!controlled);
  if(scored)Object.assign(assessment,scored);
 }catch(error){console.warn('RISK_ADVISORY_UNAVAILABLE',error.name);assessment.modelFallback=true;assessment.calibration='模型暂不可用，已按交易规则完成核验。';}
 assessment.linkRisk=assessLinks(goods.title,b.description,ctx.env.PUBLIC_ORIGIN);
 if(assessment.linkRisk.flagged){assessment.assessmentStatus='REVIEW_SIGNALS';assessment.nextActions=['商品含需核对的站外链接，请留在站内沟通与付款',...(assessment.nextActions||[])];}
 assessment.requesterId=ctx.user?.id||null;
 if(persist&&ctx.user){const record=await create(ctx.db,'risk',assessment,{ownerId:goods.owner_id,peerId:ctx.user.id,goodsId:goods.id,title:goods.title,state:'UNREVIEWED'});assessment.assessmentId=record.id;}
 return assessment;
}
// Capture once with the transaction, before its outcome can enter the features.
export async function createAssessedTrade(ctx,kind,body,goods,state){
 const assessment=await assess(ctx,goods.id,false),captureKey=crypto.randomUUID();
 await ctx.db.batch([
  insertRecord(ctx.db,kind,{...body,riskSnapshotKey:captureKey},{ownerId:ctx.user.id,peerId:goods.owner_id,goodsId:goods.id,title:goods.title,state}),
  insertRecord(ctx.db,'risk',{...assessment,captureKey,collectionSource:'TRADE_CREATED',tradeKind:kind},{ownerId:goods.owner_id,peerId:ctx.user.id,goodsId:goods.id,title:goods.title,state:'UNREVIEWED'})
 ]);
 return one(ctx.db,"SELECT * FROM records WHERE kind=? AND json_extract(body,'$.riskSnapshotKey')=?",[kind,captureKey]);
}
async function collectionStatus(ctx,prepared,outcome){
 const records=await all(ctx.db,"SELECT * FROM records WHERE kind='risk' AND deleted_at IS NULL AND COALESCE(json_extract(body,'$.datasetOrigin'),'CAMPUS_REVIEW')<>'CONTROLLED_QA'");
 const pending=records.filter(r=>parse(r.body).independentLabel==null),reviewable=pending.filter(r=>reviewPolicy(r,parse(r.body),ctx.user.id).canReview);
 const totals=await one(ctx.db,`SELECT COUNT(*) total,COUNT(CASE WHEN ${realTrade('t')} THEN 1 END) ordinary
  FROM records t WHERE t.kind IN ('meetup','order') AND t.deleted_at IS NULL`);
 const intake={total:totals.total,ordinary:totals.ordinary,controlled:totals.total-totals.ordinary,
  unlinked:Math.max(0,totals.ordinary-outcome.collection.linkedSnapshots),manualPending:reviewable.length};
 return{intake,outcomeCollection:outcome.collection,automaticOutcomeLabels:prepared.data.filter(r=>r.labelSource==='TRADE_OUTCOME_V1').length,snapshots:records.length,uniqueGoods:new Set(records.map(r=>r.goods_id).filter(validId)).size,reviewableGoods:new Set(reviewable.map(r=>r.goods_id)).size,readOnlySnapshots:pending.length-reviewable.length,normalLabels:prepared.data.filter(r=>r.label===0).length,riskLabels:prepared.data.filter(r=>r.label===1).length,remainingGoods:Math.max(0,120-prepared.data.length),automaticCapture:true};
}
async function reviewEvidence(ctx,record){
 const trades=await all(ctx.db,"SELECT * FROM records WHERE kind IN ('order','meetup') AND goods_id=? AND deleted_at IS NULL ORDER BY id",[record.goods_id]);
 const decisions=await all(ctx.db,"SELECT * FROM records WHERE kind IN ('case','dispute','refund','appeal') AND goods_id=? AND deleted_at IS NULL ORDER BY id",[record.goods_id]);
 return{assessmentId:record.id,observedAt:parse(record.body).asOf,automaticLabel:false,trades:trades.map(r=>{const b=parse(r.body);return{id:r.id,kind:r.kind,status:r.state,createdAt:r.created_at,completedAt:b.completedAt||null,paymentVerified:b.paymentVerified===true,buyerConfirmed:b.buyerConfirmed===true,sellerConfirmed:b.sellerConfirmed===true,refundedAmount:b.refundedAmount||0};}),decisions:decisions.map(r=>{const b=parse(r.body);return{id:r.id,kind:r.kind,status:r.state,tradeId:b.tradeId||null,penaltyType:b.penaltyType||null,channelVerified:b.channelVerified===true,updatedAt:r.updated_at};})};
}
async function exportReviewed(ctx){
 const prepared=prepareDataset(await loadRiskDataset(ctx));
 // A private random namespace keeps groups stable across exports without revealing sequential goods IDs.
 await run(ctx.db,"INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES('riskExportKey',?,?)",[JSON.stringify({key:crypto.randomUUID()}),now()]);
 const secret=await setting(ctx.db,'riskExportKey'),encoder=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret.key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const probability=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1?x:null;
 const rows=await Promise.all(prepared.data.map(async r=>{
  const signature=await crypto.subtle.sign('HMAC',key,encoder.encode('risk-export-v1:'+r.goodsId));
  const groupId=[...new Uint8Array(signature)].map(x=>x.toString(16).padStart(2,'0')).join(''),b=r.snapshot;
  return{groupId,observedAt:r.observedAt,labelAvailableAt:r.reviewedAt,riskLabel:r.label,labelSource:r.labelSource||'independent_review',features:Object.fromEntries(FEATURES.map(k=>[k,r.features[k]])),creditCandidates:b.creditCandidates||null,predictions:{rule:probability(b.ruleScore),forest:probability(b.anomalyScore??b.isolationScore),fusion:b.mode==='VALIDATED_FUSION'?probability(b.riskScore??b.fusedScore):null}};
 }));
 return{datasetType:'REAL_REVIEWED_SNAPSHOTS',featureSchema:FEATURES,exportedAt:now(),rows,sampleFiltering:prepared.sampleFiltering,containsPersonalData:false,notice:'仅含本站已成熟交易结果与有效独立复核；保留交易前特征，标签随争议和申诉结果更新。'};
}
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const validId=value=>Number.isSafeInteger(value)&&value>0;
function snapshotEvidence(body){
 const features=body.features,object=features&&typeof features==='object'&&!Array.isArray(features);
 const missingFeatures=FEATURES.filter(name=>!finite(features?.[name]));
 let evidenceStatus;
 if(!object)evidenceStatus=features==null?'MISSING':'INCOMPATIBLE';
 else if(body.dataQualityStatus==='CONTAMINATED_QA'||body.featureSchemaVersion!=='RISK_FEATURES_V1'||Object.keys(features).length!==FEATURES.length||!FEATURES.every(name=>Object.hasOwn(features,name)&&(features[name]===null||finite(features[name]))))evidenceStatus='INCOMPATIBLE';
 else evidenceStatus=missingFeatures.length===FEATURES.length?'MISSING':missingFeatures.length?'PARTIAL':'COMPLETE';
 return{evidenceStatus,missingFeatures,features:object?Object.fromEntries(FEATURES.map(name=>[name,finite(features[name])?features[name]:null])):null,resultAvailable:['HIGH','MEDIUM','LOW','INSUFFICIENT_DATA'].includes(body.riskLevel)};
}
function reviewPolicy(record,body,operatorId){
 if(body.collectionSource==='TRADE_CREATED'&&body.datasetOrigin!=='CONTROLLED_QA')return{canReview:false,reviewBlockReason:'此记录按交易结算与最终裁决自动更新训练标签',status:400};
 if(body.datasetOrigin==='CONTROLLED_QA')return{canReview:false,reviewBlockReason:'受控测试记录不用于独立训练样本',status:400};
 const requesterId=record.peer_id||body.requesterId;
 if(operatorId===record.owner_id||operatorId===requesterId)return{canReview:false,reviewBlockReason:'发布者和核验发起人不能为本快照提供独立标签',status:403};
 if(body.independentLabel!=null)return{canReview:false,reviewBlockReason:'该快照已登记复核标签，不能覆盖独立真值',status:409};
 if(!validId(record.goods_id)||!validId(record.owner_id)||!validId(requesterId))return{canReview:false,reviewBlockReason:'历史快照缺少商品、发布者或核验发起人，不能登记用于独立训练的标签',status:400};
 const observed=Date.parse(body.asOf);
 if(!Number.isFinite(observed)||observed>Date.now())return{canReview:false,reviewBlockReason:'快照缺少有效决策时间，不能登记独立训练标签',status:400};
 const evidence=snapshotEvidence(body);
 if(evidence.evidenceStatus==='MISSING')return{canReview:false,reviewBlockReason:'快照缺少可核验的决策特征，不能登记独立结论',status:400};
 if(evidence.evidenceStatus==='INCOMPATIBLE')return{canReview:false,reviewBlockReason:'历史快照特征版本缺失或不兼容，不能作为独立训练证据',status:400};
 return{canReview:true,reviewBlockReason:null};
}
async function assessmentList(ctx){
 const originFilter=ctx.params.get('includeTest')==='true'?'':"COALESCE(json_extract(body,'$.datasetOrigin'),'CAMPUS_REVIEW')<>'CONTROLLED_QA'";
 const page=await list(ctx.db,'risk',ctx.params,originFilter,[],record=>record),records=page.content;
 const goodsIds=[...new Set(records.map(r=>r.goods_id).filter(validId))],userIds=[...new Set(records.flatMap(r=>[r.owner_id,r.peer_id||parse(r.body).requesterId]).filter(validId))];
 const marks=ids=>ids.map(()=>'?').join(',');
 const [goods,users]=await Promise.all([
  goodsIds.length?all(ctx.db,"SELECT id,title,state,deleted_at FROM records WHERE kind='goods' AND id IN ("+marks(goodsIds)+')',goodsIds):[],
  userIds.length?all(ctx.db,"SELECT id,COALESCE(NULLIF(trim(json_extract(profile,'$.nickname')),''),username) displayName FROM users WHERE id IN ("+marks(userIds)+')',userIds):[],
 ]);
 const automatic=new Map();
 if(records.some(r=>parse(r.body).collectionSource==='TRADE_CREATED')){
  for(const outcome of (await outcomeDataset(ctx)).rows)automatic.set(outcome.id,outcome);
 }
 const goodsById=new Map(goods.map(r=>[r.id,r])),usersById=new Map(users.map(r=>[r.id,r.displayName]));
 return{...page,content:records.map(record=>{
  const b=parse(record.body),goods=goodsById.get(record.goods_id),evidence=snapshotEvidence(b),policy=reviewPolicy(record,b,ctx.user.id),rawLabel=b.independentLabel;
  const auto=automatic.get(record.id);
  const reviewLabel=auto?.label??(['RISK','HIGH',1].includes(rawLabel)?1:['NORMAL','LOW',0].includes(rawLabel)?0:null);
  const goodsAvailability=!goods?'NOT_FOUND':goods.deleted_at?'DELETED':['APPROVED','LOCKED','SOLD'].includes(goods.state)?'AVAILABLE':'OFFLINE';
  return{...row(record),observedAt:b.asOf||b.observedAt||null,resultJson:JSON.stringify(b),reviewLabel,automatic:b.collectionSource==='TRADE_CREATED',reviewState:auto?'REVIEWED':rawLabel==null?'PENDING':reviewLabel==null?'INVALID':'REVIEWED',reviewReason:auto?.reviewReason||b.reviewNote||null,...evidence,goodsTitle:goods?.title||record.title||null,goodsStatus:goods?.state||null,goodsAvailability,sellerDisplayName:usersById.get(record.owner_id)||null,requesterDisplayName:usersById.get(record.peer_id||b.requesterId)||null,canReview:policy.canReview,reviewBlockReason:policy.reviewBlockReason};
 })};
}
export async function riskRoutes(ctx){
 const{path,method,db,body,params}=ctx;
 const match=path.match(/^\/algorithms\/risk\/goods\/(\d+)$/);
 if(match&&['GET','POST'].includes(method)){requireUser(ctx);return assess(ctx,id(match[1]),method==='POST');}
 if(path==='/admin/algorithms/status'&&method==='GET'){
  requireAdmin(ctx);
  const outcome=await outcomeDataset(ctx),prepared=prepareDataset(await loadRiskDataset(ctx,outcome)),trainingReadiness=datasetReadiness(prepared),model=await activeModel(ctx),trained=model?parse(model.body):null;
  const last=await one(db,"SELECT * FROM records WHERE kind='risk_model' AND deleted_at IS NULL ORDER BY id DESC LIMIT 1"),latestTraining=last?{id:last.id,status:last.state,...parse(last.body),activated:model?.id===last.id}:null;
  const counts=await one(db,"SELECT COALESCE(SUM(COALESCE(json_extract(body,'$.datasetOrigin'),'CAMPUS_REVIEW')<>'CONTROLLED_QA'),0) assessmentCount,COALESCE(SUM(COALESCE(json_extract(body,'$.datasetOrigin'),'CAMPUS_REVIEW')<>'CONTROLLED_QA' AND json_extract(body,'$.independentLabel') IS NULL),0) pendingSnapshots,COALESCE(SUM(COALESCE(json_extract(body,'$.datasetOrigin'),'CAMPUS_REVIEW')<>'CONTROLLED_QA' AND json_extract(body,'$.independentLabel') IS NOT NULL),0) reviewedSnapshots,COALESCE(SUM(json_extract(body,'$.datasetOrigin')='CONTROLLED_QA'),0) testSnapshots FROM records WHERE kind='risk' AND deleted_at IS NULL");
  return{controlledTraining:await controlledStatus(ctx,prepared),scenarioVerification:scenarioVerificationStatus(),feedbackPretraining:feedbackResearchStatus(),externalLinkModel:urlRiskStatus(),labelledSnapshots:prepared.sampleFiltering.rawLabelled,trainableSamples:trainingReadiness.samples,sampleFiltering:prepared.sampleFiltering,trainingReadiness,sampleCollection:await collectionStatus(ctx,prepared,outcome),automaticOutcomeCollection:true,minimumTrainingSamples:120,halfLifeDays:60,halfLifeCalibration:'六十天半衰期；参数尚未完成独立履约样本校准',assistant:await(await import('./ai.mjs')).modelStatus(ctx),mode:model?'VALIDATED_FUSION':'RULE_ONLY',riskMode:model?'VALIDATED_FUSION':'RULE_ONLY',activeModelId:model?.id??null,modelReady:!!model,trained:!!model,trainedAt:trained?.trainedAt,report:trained?.report||null,latestTraining,independentLabels:trainingReadiness.samples,...counts,calibrationStatus:model?'HELD_OUT_TESTED':trainingReadiness.code,message:model?'真实独立标签训练已完成，当前使用验证过的融合模型':trainingReadiness.reason};
 }
 if(path==='/admin/algorithms/link-risk/samples'&&method==='GET'){requireAdmin(ctx);return urlRiskProof();}
 if(path==='/admin/algorithms/assessments'&&method==='GET'){
  requireAdmin(ctx);
  return assessmentList(ctx);
 }
 const evidence=path.match(/^\/admin\/algorithms\/assessments\/(\d+)\/evidence$/);
 if(evidence&&method==='GET'){requireAdmin(ctx);return reviewEvidence(ctx,await get(db,'risk',id(evidence[1])));}
 const review=path.match(/^\/admin\/algorithms\/assessments\/(\d+)\/(review|label)$/);
 if(review&&method==='POST'){
  requireAdmin(ctx);const r=await get(db,'risk',id(review[1])),b=parse(r.body);
  const qaActor=await one(db,"SELECT 1 FROM users WHERE id IN (?,?,?) AND json_extract(profile,'$.qaCohort') IS NOT NULL LIMIT 1",[r.owner_id,r.peer_id||b.requesterId,ctx.user.id]);if(qaActor)fail(400,'验收账号及其记录不能登记为真实独立样本');const policy=reviewPolicy(r,b,ctx.user.id);if(!policy.canReview)fail(policy.status,policy.reviewBlockReason);
  const label=body.label??body.riskLabel;if(!['NORMAL','RISK','HIGH','LOW',0,1].includes(label))fail(400,'请选择有效的独立复核标签');
  return row(await update(db,r,{...b,independentLabel:label,reviewNote:text(body.note||body.reason||'',10,500),reviewedBy:ctx.user.id,reviewedAt:now()},'REVIEWED'));
 }
 if(path==='/admin/algorithms/controlled/exposure'&&method==='POST'){requireAdmin(ctx);return setControlledExposure(ctx);}
 if(path==='/admin/algorithms/controlled/train'&&method==='POST'){
  requireAdmin(ctx);
  if(ctx.env.PASSWORD_HASHER){const stub=ctx.env.PASSWORD_HASHER.get(ctx.env.PASSWORD_HASHER.idFromName('risk-controlled-training'));return stub.fetch('https://tasks.internal/risk/controlled/train',{method:'POST',headers:{Authorization:ctx.request.headers.get('Authorization'),'Content-Type':'application/json'},body:'{}'});}
  return trainControlled(ctx);
 }
 if(path==='/admin/algorithms/train'&&method==='POST'){
  requireAdmin(ctx);
  if(ctx.env.PASSWORD_HASHER){const stub=ctx.env.PASSWORD_HASHER.get(ctx.env.PASSWORD_HASHER.idFromName('risk-training'));return stub.fetch('https://tasks.internal/risk/train',{method:'POST',headers:{Authorization:ctx.request.headers.get('Authorization'),'Content-Type':'application/json'},body:'{}'});}
  return trainRisk(ctx);
 }
 if(path==='/admin/algorithms/knowledge'&&method==='GET'){requireAdmin(ctx);return{rules:[{id:'credit',title:'履约信用',text:'真实履约证据，七天观察期，六十天半衰期'},{id:'publish',title:'商品发布与巡查',text:'商品发布直接在售，管理员处理不合规内容'},{id:'risk',title:'风险核验',text:'风险提示不直接扣分，样本缺失明确展示'}]};}
 if(path==='/admin/algorithms/export'&&method==='GET'){requireAdmin(ctx);return exportReviewed(ctx);}
 return undefined;
}
