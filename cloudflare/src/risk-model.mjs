import{outcomeDataset,OUTCOME_SOURCE,CONTROLLED_OUTCOME_SOURCE}from'./risk-outcomes.mjs';
// Port of the project's Java IsolationForest, RiskRules and temporal validation workflow.
import{all,one,stmt,create,get,parse,setting,saveSetting,now,fail}from'./db.mjs';
export const FEATURES=['cancelRate30d','breachRate30d','counterpartyConcentration30d','orders24h','priceDeviation','creditProbability','creditEvidence'];
export function normalizer(n){if(n<=1)return 0;let h=0;for(let i=1;i<n;i++)h+=1/i;return 2*h-2*(n-1)/n;}
const numeric=v=>typeof v==='number'&&Number.isFinite(v);
const vector=f=>FEATURES.map(k=>numeric(f?.[k])?f[k]:NaN);
function median(v){v=v.filter(numeric).sort((a,b)=>a-b);return!v.length?0:v.length%2?v[(v.length-1)/2]:(v[v.length/2-1]+v[v.length/2])/2;}
export function impute(v,medians){if(v.length!==medians.length)throw Error('Feature schema mismatch');return[...v.map((x,i)=>numeric(x)?x:medians[i]),...v.map(x=>numeric(x)?0:1)];}
class JavaRandom{constructor(seed){this.seed=(BigInt(seed)^0x5deece66dn)&((1n<<48n)-1n);}next(bits){this.seed=(this.seed*0x5deece66dn+11n)&((1n<<48n)-1n);return Number(this.seed>>(48n-BigInt(bits)));}int(n){if((n&-n)===n)return Math.floor(n*this.next(31)/2147483648);let x,r;do{x=this.next(31);r=x%n;}while(x-r+n-1>=2147483648);return r;}double(){return(this.next(26)*134217728+this.next(27))/9007199254740992;}}
export function fit(raw,count=64,sampleSize=128,seed=20261022){if(raw.length<2||!raw[0].length)throw Error('Insufficient forest samples');const width=raw[0].length;if(raw.some(x=>x.length!==width))throw Error('Feature width mismatch');const medians=Array.from({length:width},(_,i)=>median(raw.map(x=>x[i]))),rows=raw.map(x=>impute(x,medians)),random=new JavaRandom(seed),n=Math.min(sampleSize,rows.length),depth=Math.ceil(Math.log2(n));function build(rows,d){if(rows.length<=1||d>=depth)return{feature:-1,size:rows.length};const ranges=rows[0].map((_,j)=>{let lo=Infinity,hi=-Infinity;for(const row of rows){lo=Math.min(lo,row[j]);hi=Math.max(hi,row[j]);}return{feature:j,lo,hi};}).filter(x=>x.hi>x.lo);if(!ranges.length)return{feature:-1,size:rows.length};const range=ranges[random.int(ranges.length)],split=range.lo+random.double()*(range.hi-range.lo),left=[],right=[];for(const row of rows)(row[range.feature]<=split?left:right).push(row);if(!left.length||!right.length)return{feature:-1,size:rows.length};return{feature:range.feature,split,size:rows.length,left:build(left,d+1),right:build(right,d+1)};}const trees=[];for(let i=0;i<count;i++){const subset=[...rows];for(let j=subset.length;j>1;j--){const k=random.int(j);[subset[j-1],subset[k]]=[subset[k],subset[j-1]];}trees.push(build(subset.slice(0,n),0));}return{sampleSize:n,medians,trees};}
export function score(forest,raw){const x=impute(raw,forest.medians);let sum=0;for(const root of forest.trees){let node=root,depth=0;while(node.feature>=0){node=x[node.feature]<=node.split?node.left:node.right;depth++;}sum+=depth+normalizer(node.size);}return Math.pow(2,-sum/forest.trees.length/normalizer(forest.sampleSize));}
export function ruleResult(v,profile=0){
 if(v.length!==FEATURES.length)throw Error('Feature schema mismatch');
 const ramp=(x,a,b)=>numeric(x)?Math.max(0,Math.min(1,(x-a)/(b-a))):0;
 const weights=profile?[1,3,1,1,2,2,0]:[2,3,1,1,2,2,0];
 const severity=[ramp(v[0],.3,.8),ramp(v[1],.05,.5),ramp(v[2],.6,1),ramp(v[3],5,20),ramp(v[4],.3,1),numeric(v[6])&&v[6]>=3?ramp(1-v[5],.5,.85):0,0];
 const labels=['近30日取消率','责任违约占结案交易比例','单一对手成交占比','近24小时建单数','同类同成色成交中位价偏离','历史履约概率','信用证据量'];
 let sum=0,total=0;const hits=[],missing=[];
 for(let i=0;i<v.length;i++){
  if(!numeric(v[i])){missing.push(FEATURES[i]);continue;}
  sum+=weights[i]*severity[i];total+=weights[i];
  if(severity[i]>0)hits.push({feature:FEATURES[i],label:labels[i],value:v[i],severity:severity[i],weight:weights[i],reason:labels[i]+'偏离参考区间，仅供核验，不构成违约裁决'});
 }
 return{score:total?sum/total:0,hits,missing};
}
export const ruleScore=(v,profile=0)=>ruleResult(v,profile).score;
export function riskDecision(features,riskScore,threshold=.65){
 const insufficientEvidence=!numeric(features.creditEvidence)||features.creditEvidence<3||FEATURES.filter(k=>!numeric(features[k])).length>2;
 let riskLevel=riskScore>=threshold?'HIGH':riskScore>=threshold*.6?'MEDIUM':'LOW';
 if(riskLevel==='LOW'&&insufficientEvidence)riskLevel='INSUFFICIENT_DATA';
 const hasSignals=riskLevel==='HIGH'||riskLevel==='MEDIUM'||ruleResult(vector(features)).hits.length>0;
 const assessmentStatus=hasSignals?'REVIEW_SIGNALS':insufficientEvidence?'VERIFY_DETAILS':'NO_RULE_ALERT';
 const assessmentSummary=hasSignals?'已有记录出现需核对的交易信号，请逐项核实；信誉仍按实际履约和裁决计分。':insufficientEvidence?'履约记录较少，请核对商品、卖家身份与交付约定，交易完成后会按真实记录更新信誉。':'已核对现有履约记录，当前未触发风险规则。';
 const nextActions=['核对商品实物、成色与约定的交付方式','保留站内沟通和交付凭证'];
 if(!numeric(features.priceDeviation))nextActions.unshift('同类成交参考不足，请结合成色对照商品价格');
 if(hasSignals)nextActions.unshift('逐项核对下方已记录的风险信号');
 return{riskLevel,insufficientEvidence,assessmentStatus,assessmentSummary,nextActions};
}
export function ruleAssessment(features){
 const rule=ruleResult(vector(features));
 return{mode:'RULE_ONLY',modelReady:false,riskScore:rule.score,ruleScore:rule.score,fusedScore:null,anomalyScore:null,isolationScore:null,lambda:1,threshold:.65,ruleHits:rule.hits,missingFeatures:rule.missing,...riskDecision(features,rule.score)};
}
export function classification(labels,scores,threshold){let tp=0,fp=0,tn=0,fn=0;if(!labels.length||labels.length!==scores.length)throw Error('Invalid evaluation set');labels.forEach((label,i)=>{if(![0,1].includes(label)||!numeric(scores[i])||scores[i]<0||scores[i]>1)throw Error('Invalid classification');if(scores[i]>=threshold){if(label)tp++;else fp++;}else{if(label)fn++;else tn++;}});const precision=tp+fp?tp/(tp+fp):0,recall=tp+fn?tp/(tp+fn):0;return{tp,fp,tn,fn,precision,recall,f1:precision+recall?2*precision*recall/(precision+recall):0,falsePositiveRate:fp+tn?fp/(fp+tn):0};}
// One eligibility path is shared by status, export and training. Labels never come from model predictions.
export function prepareDataset(source,asOf=Date.now(),controlled=false){
 const excluded={invalidIdentity:0,dependentReviewer:0,invalidLabel:0,invalidTime:0,incompatibleFeatures:0,invalidReviewReason:0,duplicateGoods:0};
 const unique=new Map();
 const rows=[...source].sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt)||a.id-b.id);
 for(const r of rows){
  let reason=null;
  if(controlled?(r.datasetOrigin!=='CONTROLLED_QA'||r.labelSource!==CONTROLLED_OUTCOME_SOURCE):(r.datasetOrigin==='CONTROLLED_QA'||r.snapshot?.datasetOrigin==='CONTROLLED_QA'))reason='testData';
  else if(![r.goodsId,r.sellerId,r.requesterId,...([OUTCOME_SOURCE,CONTROLLED_OUTCOME_SOURCE].includes(r.labelSource)&&r.outcomeVerified===true?[]:[r.reviewerId])].every(n=>Number.isSafeInteger(n)&&n>0))reason='invalidIdentity';
  else if(![OUTCOME_SOURCE,CONTROLLED_OUTCOME_SOURCE].includes(r.labelSource)&&(r.reviewerId===r.sellerId||r.reviewerId===r.requesterId))reason='dependentReviewer';
  else if(![0,1].includes(r.label))reason='invalidLabel';
  else if(!numeric(Date.parse(r.observedAt))||!numeric(Date.parse(r.reviewedAt))||Date.parse(r.reviewedAt)<Date.parse(r.observedAt)||Date.parse(r.reviewedAt)>asOf)reason='invalidTime';
  else if(r.snapshot?.dataQualityStatus==='CONTAMINATED_QA'||r.featureSchemaVersion!=='RISK_FEATURES_V1'||!r.features||typeof r.features!=='object'||Object.keys(r.features).length!==FEATURES.length||!FEATURES.every(k=>Object.hasOwn(r.features,k)&&(r.features[k]===null||numeric(r.features[k]))))reason='incompatibleFeatures';
  else if(typeof r.reviewReason!=='string'||r.reviewReason.trim().length<10||r.reviewReason.trim().length>500)reason='invalidReviewReason';
  else if(unique.has(r.goodsId))reason='duplicateGoods';
  if(reason)excluded[reason]=(excluded[reason]||0)+1;else unique.set(r.goodsId,r);
 }
 const data=[...unique.values()];
 return{data,sampleFiltering:{rawLabelled:source.length,eligibleUnique:data.length,excluded}};
}
// Fixed chronological boundaries; omit labels unavailable at the next decision boundary.
// The held-out outcomes never select boundaries or the number of omitted records.
export function temporalSplit(data,minimum=120){
 minimum=Math.max(120,minimum);
 const end=Math.floor(data.length*.6),ve=Math.floor(data.length*.8),rawTrain=data.slice(0,end),rawValid=data.slice(end,ve),test=data.slice(ve);
 const validationCutoff=rawValid[0]?.observedAt,testCutoff=test[0]?.observedAt;
 const before=(r,cutoff)=>Date.parse(r.observedAt)<Date.parse(cutoff)&&Date.parse(r.reviewedAt)<Date.parse(cutoff);
 const train=rawTrain.filter(r=>before(r,validationCutoff)),valid=rawValid.filter(r=>before(r,testCutoff));
 const minimumSizes={train:Math.floor(minimum*.6),validation:Math.floor(minimum*.8)-Math.floor(minimum*.6),test:minimum-Math.floor(minimum*.8)};
 const metadata={policy:'LABEL_AVAILABILITY_PURGE_V1',nominalRatios:[.6,.2,.2],rawSamples:data.length,retainedSamples:train.length+valid.length+test.length,purgedTraining:rawTrain.length-train.length,purgedValidation:rawValid.length-valid.length,minimumSizes,validationCutoff:validationCutoff||null,testCutoff:testCutoff||null};
 const overlappingBoundaries=rawTrain.length&&rawValid.length&&test.length&&!(Date.parse(rawTrain.at(-1).observedAt)<Date.parse(validationCutoff)&&Date.parse(rawValid.at(-1).observedAt)<Date.parse(testCutoff));
 return{train,valid,test,metadata,overlappingBoundaries};
}
export function datasetReadiness(prepared,minimum=120){
 const {data,sampleFiltering}=prepared;minimum=Math.max(120,minimum);
 const split=temporalSplit(data,minimum),{train,valid,test,metadata}=split;
 const result=(available,code,reason)=>({available,samples:data.length,minimumTrainingSamples:minimum,code,reason,sampleFiltering,temporalSplit:metadata});
 if(data.length<minimum)return result(false,'INSUFFICIENT_LABELS',`本站成熟履约结果与独立复核样本不足，至少需要${minimum}件不同商品的有效独立标签才能重新训练。`);
 if(train.length<metadata.minimumSizes.train||valid.length<metadata.minimumSizes.validation||test.length<metadata.minimumSizes.test){
  if(split.overlappingBoundaries)return result(false,'TEMPORAL_OVERLAP','移除跨时间边界的同刻快照后，独立时间分区样本不足。');
  if(train.length<metadata.minimumSizes.train&&metadata.purgedTraining)return result(false,'LATE_TRAINING_LABELS','已移除验证时尚不可用的训练标签，训练区间样本仍不足。');
  return result(false,'LATE_VALIDATION_LABELS','已移除测试时尚不可用的验证标签，独立评估区间样本仍不足。');
 }
 if(new Set(valid.map(r=>r.label)).size<2||new Set(test.map(r=>r.label)).size<2)return result(false,'MISSING_CLASSES','验证集和测试集必须同时包含正常与风险标签。');
 return result(true,'READY','有效独立样本与时间隔离已满足训练条件，尚需执行训练与独立测试。');
}
// Parameter selection sees validation data only. Feasible operating points take
// precedence over a higher-F1 point that exceeds the production false-alarm cap.
export function meetsReleaseMetrics(m){return !!m&&['precision','recall','f1','falsePositiveRate'].every(k=>numeric(m[k])&&m[k]>=0&&m[k]<=1)&&m.precision>=.6&&m.recall>=.5&&m.f1>=.6&&m.falsePositiveRate<=.2;}
export function betterValidation(candidate,current){
 if(!current)return true;
 const safe=meetsReleaseMetrics(candidate),incumbent=meetsReleaseMetrics(current);
 if(safe!==incumbent)return safe;
 return candidate.f1>current.f1||candidate.f1===current.f1&&candidate.falsePositiveRate<current.falsePositiveRate;
}
export function selectValidationCandidate(labels,profiles,forest){
 let best,bestMetrics,baseline,baselineMetrics,eligible=0,candidates=0;
 for(let profile=0;profile<profiles.length;profile++)for(const lambda of[0,.25,.5,.75,1]){
  const scores=profiles[profile].map((r,i)=>lambda*r+(1-lambda)*forest[i]);
  const thresholds=[...new Set([1,...scores.filter(s=>numeric(s)&&s>0&&s<=1)])].sort((a,b)=>b-a);
  for(const threshold of thresholds){
   const m=classification(labels,scores,threshold);candidates++;if(meetsReleaseMetrics(m))eligible++;
   if(lambda===1&&betterValidation(m,baselineMetrics)){baseline={threshold,ruleProfile:profile};baselineMetrics=m;}
   if(betterValidation(m,bestMetrics)){best={lambda,threshold,ruleProfile:profile,featureSchema:FEATURES};bestMetrics=m;}
  }
 }
 return{best,bestMetrics,baseline,baselineMetrics,selection:{policy:'VALIDATION_CONSTRAINTS_V2',thresholdSource:'VALIDATION_OBSERVED_SCORES',candidates,eligible,feasible:meetsReleaseMetrics(bestMetrics)}};
}
export function trainDataset(source){
 const prepared=prepareDataset(source);return trainPartition(prepared,datasetReadiness(prepared),temporalSplit(prepared.data));
}
export function trainPartition(prepared,readiness,split){
 if(!readiness.available)return{...readiness,mode:'RULE_ONLY'};
 const {train,valid,test}=split,used=[...train,...valid,...test];
 const forest=fit(train.map(r=>vector(r.features))),validForest=valid.map(r=>score(forest,vector(r.features)));
 const choice=selectValidationCandidate(valid.map(r=>r.label),[0,1].map(profile=>valid.map(r=>ruleScore(vector(r.features),profile))),validForest);
 const{best,bestMetrics,baseline,baselineMetrics,selection}=choice;
 const report={dataset:'本站交易结果与独立复核标签',labelSources:{outcome:used.filter(r=>r.labelSource===OUTCOME_SOURCE).length,manual:used.filter(r=>r.labelSource!==OUTCOME_SOURCE).length},temporalSplit:split.metadata,trainSize:train.length,validationSize:valid.length,testSize:test.length,validationStart:valid[0].observedAt,testStart:test[0].observedAt,featureSchema:FEATURES,...best,validation:bestMetrics,selection,testEvaluated:selection.feasible,testFusion:null,ruleBaseline:{...baseline,validation:baselineMetrics},testRuleOnly:null,testForestOnly:null,creditBrier:'未计算：需要独立履约结果标签，不能用风险标签冒充。'};
 // Keep the held-out outcomes sealed when validation cannot support deployment.
 if(selection.feasible){
  const tf=test.map(r=>score(forest,vector(r.features))),tr=test.map(r=>ruleScore(vector(r.features),best.ruleProfile)),labels=test.map(r=>r.label);
  report.testFusion=classification(labels,tr.map((r,i)=>best.lambda*r+(1-best.lambda)*tf[i]),best.threshold);
  report.testRuleOnly=classification(labels,test.map(r=>ruleScore(vector(r.features),baseline.ruleProfile)),baseline.threshold);
  report.testForestOnly=classification(labels,tf,best.threshold);
 }
 return{...readiness,available:true,model:{...best,forest},report};
}
// Fixed release checks; test-set outcomes never choose model parameters.
// Reference: https://scikit-learn.org/stable/common_pitfalls.html
export function deploymentGate(report){
 const failures=[];
 for(const [name,m] of [['验证集',report.validation],['测试集',report.testFusion]]){
  if(!meetsReleaseMetrics(m))failures.push(name+'未达到精确率60%、召回率50%、F1 60%、误报率不超过20%的上线条件');
 }
 if(report.testEvaluated===false)failures.push('验证集没有合格候选，未评估独立测试集');
 if(report.testFusion&&report.testRuleOnly&&report.testFusion.f1+1e-12<report.testRuleOnly.f1)failures.push('独立测试效果低于规则基线');
 return{passed:failures.length===0,failures,policyVersion:'RISK_RELEASE_V1',thresholds:{precision:.6,recall:.5,f1:.6,falsePositiveRate:.2}};
}
export async function activeModel(ctx){
 const selected=await setting(ctx.db,'riskActive');if(!selected?.modelId)return null;
 try{
  const record=await get(ctx.db,'risk_model',selected.modelId),b=parse(record.body),p=b.parameters;
  if(record.state!=='VALIDATED'||b.report?.deploymentGate?.passed!==true||!p||JSON.stringify(p.featureSchema)!==JSON.stringify(FEATURES)||!numeric(p.lambda)||p.lambda<0||p.lambda>1||!numeric(p.threshold)||p.threshold<=0||p.threshold>1||![0,1].includes(p.ruleProfile)||!Array.isArray(b.medians)||b.medians.length!==FEATURES.length||b.medians.some(x=>!numeric(x))||!Number.isInteger(b.treeCount)||b.treeCount<1||!numeric(b.sampleSize)||b.sampleSize<2)return null;
  if(b.outcomeSources?.length&&!await outcomeSourcesCurrent(ctx,b.outcomeSources))return null;
  const count=await one(ctx.db,"SELECT COUNT(*) n FROM records WHERE kind='risk_tree' AND json_extract(body,'$.modelId')=? AND deleted_at IS NULL",[record.id]);
  return count.n===b.treeCount?record:null;
 }catch{return null;}
}
export async function loadRiskDataset(ctx,observed){
 const records=await all(ctx.db,"SELECT r.*,EXISTS(SELECT 1 FROM users qa WHERE qa.id IN(r.owner_id,r.peer_id,CAST(json_extract(r.body,'$.reviewedBy') AS INTEGER)) AND json_extract(qa.profile,'$.qaCohort') IS NOT NULL) controlledActor FROM records r WHERE r.kind='risk' AND r.deleted_at IS NULL AND json_extract(r.body,'$.independentLabel') IS NOT NULL ORDER BY r.created_at,r.id");
 const linked=await all(ctx.db,`SELECT DISTINCT goods_id FROM records r WHERE kind='risk' AND deleted_at IS NULL AND json_extract(body,'$.collectionSource')='TRADE_CREATED'
  AND COALESCE(json_extract(body,'$.datasetOrigin'),'CAMPUS_REVIEW')<>'CONTROLLED_QA'
  AND NOT EXISTS(SELECT 1 FROM users qa WHERE qa.id IN(r.owner_id,r.peer_id) AND json_extract(qa.profile,'$.qaCohort') IS NOT NULL)`);
 const linkedGoods=new Set(linked.map(r=>r.goods_id));
 const manual=records.filter(r=>parse(r.body).collectionSource!=='TRADE_CREATED'&&!linkedGoods.has(r.goods_id)).map(r=>{const b=parse(r.body);return{id:r.id,goodsId:r.goods_id,sellerId:r.owner_id,requesterId:r.peer_id||b.requesterId,reviewerId:b.reviewedBy,observedAt:b.asOf,reviewedAt:b.reviewedAt,label:['RISK','HIGH',1].includes(b.independentLabel)?1:['NORMAL','LOW',0].includes(b.independentLabel)?0:null,features:b.features,featureSchemaVersion:b.featureSchemaVersion,reviewReason:b.reviewNote,datasetOrigin:r.controlledActor?'CONTROLLED_QA':b.datasetOrigin,snapshot:b};});
 const outcomes=observed??await outcomeDataset(ctx);return[...manual,...outcomes.rows];
}
export async function trainRisk(ctx){
 const data=ctx.riskDataset||await loadRiskDataset(ctx),result=trainDataset(data);
 if(!result.available){const active=await activeModel(ctx);return{...result,mode:active?'VALIDATED_FUSION':'RULE_ONLY',activeModelRetained:!!active};}
 const{forest,...parameters}=result.model;
 const gate=deploymentGate(result.report);result.report.deploymentGate=gate;
 const split=temporalSplit(prepareDataset(data).data),used=[...split.train,...split.valid,...split.test];
 const model=await create(ctx.db,'risk_model',{parameters,sampleSize:forest.sampleSize,medians:forest.medians,treeCount:forest.trees.length,report:result.report,trainedAt:now(),sourceSnapshots:result.samples,outcomeSources:used.filter(r=>r.labelSource===OUTCOME_SOURCE).map(outcomeSignature)},{ownerId:ctx.user?.id??null,title:'本站履约结果风险模型',state:gate.passed?'VALIDATED':'REJECTED'});
 if(gate.passed)for(let start=0;start<forest.trees.length;start+=16)await ctx.db.batch(forest.trees.slice(start,start+16).map((tree,i)=>stmt(ctx.db,"INSERT INTO records(kind,owner_id,state,title,body,created_at,updated_at) VALUES('risk_tree',?,'ACTIVE',?,?,?,?)",[ctx.user?.id??null,String(start+i),JSON.stringify({modelId:model.id,tree}),now(),now()])));
 if(gate.passed)await saveSetting(ctx.db,'riskActive',{modelId:model.id});
 return{available:true,activated:gate.passed,deploymentGate:gate,reason:gate.passed?'验证通过，模型已启用':gate.failures.join('；'),modelId:model.id,mode:await activeModel(ctx)?'VALIDATED_FUSION':'RULE_ONLY',samples:result.samples,sampleFiltering:result.sampleFiltering,report:result.report};
}
const outcomeSignature=r=>[r.id,r.label,r.reviewedAt];
async function outcomeSourcesCurrent(ctx,sources){
 const current=new Map((await outcomeDataset(ctx)).rows.map(r=>[r.id,JSON.stringify(outcomeSignature(r))]));
 return sources.every(s=>current.get(s[0])===JSON.stringify(s));
}
export async function maintainRiskModel(ctx){
 const data=await loadRiskDataset(ctx),prepared=prepareDataset(data),readiness=datasetReadiness(prepared);
 const bytes=new TextEncoder().encode(JSON.stringify(prepared.data.map(r=>[r.id,r.label,r.reviewedAt,r.labelSource||'independent_review'])));
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 const last=await setting(ctx.db,'riskOutcomeTraining');
 if(!readiness.available)return{...readiness,automatic:true};
 if(last?.fingerprint===fingerprint)return{available:true,skipped:true,reason:'样本及结论未变化，本轮不重复训练'};
 const result=await trainRisk({...ctx,riskDataset:data});
 await saveSetting(ctx.db,'riskOutcomeTraining',{fingerprint,checkedAt:now(),samples:prepared.data.length,activated:result.activated===true,modelId:result.modelId,reason:result.reason});
 return result;
}
export async function scoreActive(ctx,features){
 const model=await activeModel(ctx);if(!model)return null;
 const b=parse(model.body),trees=await all(ctx.db,"SELECT body FROM records WHERE kind='risk_tree' AND json_extract(body,'$.modelId')=? AND deleted_at IS NULL ORDER BY CAST(title AS INTEGER)",[model.id]);
 if(trees.length!==b.treeCount)fail(503,'模型树记录不完整，请重新训练');
 const v=vector(features),a=score({sampleSize:b.sampleSize,medians:b.medians,trees:trees.map(r=>parse(r.body).tree)},v),rule=ruleResult(v,b.parameters.ruleProfile),riskScore=b.parameters.lambda*rule.score+(1-b.parameters.lambda)*a;
 return{modelId:model.id,mode:'VALIDATED_FUSION',modelReady:true,isolationScore:a,anomalyScore:a,ruleScore:rule.score,riskScore,fusedScore:riskScore,threshold:b.parameters.threshold,lambda:b.parameters.lambda,ruleHits:rule.hits,missingFeatures:rule.missing,...riskDecision(features,riskScore,b.parameters.threshold),featureDeviations:FEATURES.map((feature,i)=>({feature,value:numeric(v[i])?v[i]:null,trainingMedian:b.medians[i],relativeDeviation:numeric(v[i])?Math.abs(v[i]-b.medians[i])/Math.max(1,Math.abs(b.medians[i])):0})).filter(x=>x.value!==null).sort((a,b)=>b.relativeDeviation-a.relativeDeviation).slice(0,3),deviationNote:'以训练集特征中位数作解释，不能视为因果判断。'};
}
