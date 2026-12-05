// Opt-in live acceptance CLI. prepare writes private admin provisioning input; it does not register or verify email.
// Run from the project root with node --use-env-proxy; credentials and raw results stay in ignored .runtime.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {passwordHash,random,hash} from '../src/auth.mjs';
const runName=process.env.CAMPUS_QA_RUN||'';
assert.ok(!runName||/^[a-z][a-z0-9_]{2,7}$/.test(runName),'QA run name must be 3–8 lowercase letters/digits/underscores');
const runtime=path.resolve('cloudflare/.runtime',runName),origin='https://campus-marketplace.campus-xuz313928.workers.dev',cohort=runName||'live-extreme-20261204';
await fs.mkdir(runtime,{recursive:true});
const privateFile=path.join(runtime,'live-extreme-private.json'),reportFile=path.join(runtime,'live-extreme-results.json');
async function atomic(file,value){const text=JSON.stringify(value,null,2);JSON.parse(text);await fs.writeFile(file+'.tmp',text);await fs.rename(file+'.tmp',file);}
let state;try{state=JSON.parse(await fs.readFile(privateFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;state={origin,cohort,accounts:{},goods:{},trades:{},results:[],createdAt:new Date().toISOString()};}
assert.equal(state.origin,origin);assert.equal(state.cohort,cohort);
const save=()=>atomic(privateFile,state);
const selectedChecks=new Set((process.env.CAMPUS_QA_CHECKS||'').split('|').filter(Boolean));
async function report(){await atomic(reportFile,{origin,cohort,checkedAt:new Date().toISOString(),accounts:Object.values(state.accounts).map(x=>({username:x.username,id:x.id})),passed:state.results.filter(x=>x.passed).length,failed:state.results.filter(x=>!x.passed).length,results:state.results,limitations:['QA scenarios are not independent real-world training labels','No real payments or external user messages','Time maturity verified in isolated lifecycle tests, not by changing live timestamps']});}
async function check(name,run){if(selectedChecks.size&&!selectedChecks.has(name))return;const started=Date.now();try{const details=await run();const previous=state.results.find(x=>x.name===name);const value={name,passed:true,elapsedMs:Date.now()-started,...(details?{details}:{}),...(previous&&!previous.passed?{previousFailure:previous.error}:{})};state.results=state.results.filter(x=>x.name!==name);state.results.push(value);console.log('PASS '+name);}catch(e){state.results=state.results.filter(x=>x.name!==name);state.results.push({name,passed:false,error:String(e.message).slice(0,350),elapsedMs:Date.now()-started});console.log('FAIL '+name+' '+String(e.message).slice(0,180));}await save();await report();}
async function request(url,options){const r=await fetch(url,{...options,signal:AbortSignal.timeout(55000)});let payload;try{payload=await r.json();}catch{throw Error('Non-JSON API response '+r.status+' '+new URL(url).pathname);}return{status:r.status,data:payload.data,message:payload.message||payload.msg||'',code:payload.code};}
async function call(p,method='GET',body,who='buyerA'){
 const actor=who?state.accounts[who]:null;assert.ok(!who||actor,'Unknown actor '+who);
 const execute=()=>request(origin+'/api'+p,{method,headers:{...(actor?{Authorization:'Bearer '+actor.accessToken}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 let r=await execute();if(r.status===401&&actor?.refreshToken){const renewed=await request(origin+'/api/auth/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refreshToken:actor.refreshToken})});if(renewed.status===200){Object.assign(actor,renewed.data);await save();r=await execute();}}
 return r;
}
async function ok(p,method='GET',body,who='buyerA'){const r=await call(p,method,body,who);assert.equal(r.status,200,p+' '+r.message);return r.data;}
function rejected(r,statuses=[400,403,409]){assert.ok(statuses.includes(r.status),'expected '+statuses+' got '+r.status+' '+r.message);}
const image='/static/branding/campus.svg';
async function listing(key,extra={}){if(state.goods[key])return state.goods[key];const id=await ok('/goods','POST',{title:'[极端验收] '+key,description:'受控功能测试，不对外交易，不作为真实训练样本。',price:2.35,categoryId:state.categories[0].id,images:[image],goodsType:'PHYSICAL',deliveryMethod:'BOTH',condition:'二手',...extra},'seller');state.goods[key]=id;await save();return id;}
async function rememberUnexpected(key,r){if(r.status===200&&Number.isSafeInteger(r.data)){state.goods[key]=r.data;await save();await ok('/goods/'+r.data+'/offline','POST',{},'seller');}}
async function meetup(key,extra={}){if(state.trades[key])return state.trades[key];const goodsId=await listing(key);const data=await ok('/meetups','POST',{goodsId,meetupTime:new Date(Date.now()+3600000).toISOString(),meetupPlace:'受控QA验收点，无实际约见',...extra});state.trades[key]={id:data.id,kind:'meetup',actor:'buyerA'};await save();return state.trades[key];}
async function order(key,extra={}){if(state.trades[key])return state.trades[key];const goodsId=await listing(key,extra),number=await ok('/orders','POST',{goodsId});state.trades[key]={number,kind:'order',actor:'buyerA'};await save();return state.trades[key];}
async function identities(){
 for(const who of ['seller','buyerA','buyerB'])await check('普通测试账号 '+who,async()=>{const p=await ok('/users/profile','GET',undefined,who);state.accounts[who].id=p.id;assert.deepEqual(p.roles,['USER']);assert.equal(p.emailVerified,false);return{username:p.username,id:p.id,emailVerified:p.emailVerified};});
 await check('普通账号无后台权限',async()=>{for(const who of ['seller','buyerA','buyerB'])rejected(await call('/admin/algorithms/status','GET',undefined,who),[403]);});
 await check('游客不能发布或下单',async()=>{rejected(await call('/goods','POST',{},null),[401]);rejected(await call('/orders','POST',{},null),[401]);});
 await check('资料更新不能扩权或伪造邮箱验证',async()=>{await ok('/users/profile','PUT',{nickname:'极端验收·买家甲',roles:['ADMIN'],permissions:['*'],emailVerified:true,qaCohort:null});const p=await ok('/users/profile');assert.deepEqual(p.roles,['USER']);assert.equal(p.emailVerified,false);});
}
async function catalog(){
 if(!state.categories){const tree=await ok('/categories/tree','GET',undefined,null);const flatten=nodes=>nodes.flatMap(n=>[n,...flatten(n.children||[])]);state.categories=flatten(tree);assert.ok(state.categories.length);await save();}
 for(const category of state.categories)await check('分类发布 '+category.name,async()=>{const id=await listing('category_'+category.id,{categoryId:category.id,title:'[极端验收] '+category.name+'分类测试'});const g=await ok('/goods/'+id,'GET',undefined,'seller');assert.equal(g.categoryId,category.id);assert.equal(g.goodsType,'PHYSICAL');await ok('/goods/'+id+'/offline','POST',{},'seller');return{goodsId:id,category:category.name};});
 for(const mode of ['DIGITAL_FILE','SERVICE','ACCOUNT_ITEM'])await check('虚拟类型 '+mode,async()=>{const id=await listing('virtual_'+mode,{goodsType:'VIRTUAL',virtualDeliveryMode:mode});const g=await ok('/goods/'+id,'GET',undefined,'seller');assert.equal(g.virtualDeliveryMode,mode);assert.equal(g.deliveryMethod,'VIRTUAL');await ok('/goods/'+id+'/offline','POST',{},'seller');});
 for(const [name,value]of [['零价',0],['负价',-1],['超上限',1000000.01]])await check('拒绝非法价格 '+name,async()=>rejected(await call('/goods','POST',{title:'[极端验收]价格',description:'QA',price:value,categoryId:state.categories[0].id,images:[image]},'seller'),[400]));
 for(const [name,extra]of [['未知商品类型',{goodsType:'UNKNOWN'}],['未知虚拟交付',{goodsType:'VIRTUAL',virtualDeliveryMode:'UNKNOWN'}],['未知实物交付',{deliveryMethod:'UNKNOWN'}],['空标题',{title:' '}],['超长标题',{title:'字'.repeat(101)}],['空图片',{images:[]}],['超过九张图片',{images:Array(10).fill(image)}]])await check('拒绝非法商品 '+name,async()=>{const r=await call('/goods','POST',{title:'[极端验收]非法参数',description:'QA输入校验',price:1,categoryId:state.categories[0].id,images:[image],...extra},'seller');await rememberUnexpected('invalid_'+name,r);rejected(r,[400]);});
 await check('分页与负价格筛选边界',async()=>{const p=await ok('/goods?page=-3&size=1000000','GET',undefined,null);assert.equal(p.number,0);assert.ok(p.content.length<=100);rejected(await call('/goods?minPrice=-1','GET',undefined,null),[400]);});
}
async function messages(){
 await check('私信中文换行表情与双向记录',async()=>{const sent=await ok('/messages/send','POST',{receiverId:state.accounts.seller.id,messageType:'TEXT',content:'[受控测试] 中文、emoji😀\n第二行'});state.conversation=sent.conversationId;const read=await ok('/messages/conversations/'+sent.conversationId+'/messages','GET',undefined,'seller');assert.ok(JSON.stringify(read).includes('第二行'));rejected(await call('/messages/conversations/'+sent.conversationId+'/messages','GET',undefined,'buyerB'),[403]);});
 await check('私信长度和自发消息边界',async()=>{rejected(await call('/messages/send','POST',{receiverId:state.accounts.seller.id,content:'字'.repeat(2001)}),[400]);rejected(await call('/messages/send','POST',{receiverId:state.accounts.buyerA.id,content:'自发测试'}),[400]);const sent=await ok('/messages/send','POST',{receiverId:state.accounts.seller.id,content:'字'.repeat(2000)});await ok('/messages/messages/'+sent.messageId+'/recall','POST',{});});
}
async function trades(){
 await check('拒绝自购与过近预约时间',async()=>{const id=await listing('self');rejected(await call('/orders','POST',{goodsId:id},'seller'),[400]);rejected(await call('/meetups','POST',{goodsId:id,meetupTime:new Date(Date.now()+60000).toISOString(),meetupPlace:'QA'}),[400]);});
 await check('单库存并发下单仅一人成功',async()=>{const key='race_'+(state.raceRuns||0);state.raceRuns=(state.raceRuns||0)+1;await save();const goodsId=await listing(key);const results=await Promise.all(['buyerA','buyerB'].map(async actor=>({actor,...await call('/orders','POST',{goodsId},actor)})));const wins=results.filter(r=>r.status===200);for(const r of wins){state.trades[key+'_'+r.actor]={number:r.data,kind:'order',actor:r.actor};await save();}assert.equal(wins.length,1);assert.equal(results.find(r=>r.status!==200).status,409);await ok('/orders/'+wins[0].data+'/cancel','POST',{},wins[0].actor);const g=await ok('/goods/'+goodsId,'GET',undefined,'seller');assert.equal(g.status,'APPROVED');});
 await check('锁定商品不能下架破坏交易',async()=>{const t=await order('locked_offline');rejected(await call('/goods/'+state.goods.locked_offline+'/offline','POST',{},'seller'),[409]);});
 await check('未付款订单不能发货收货退款',async()=>{const t=await order('unpaid');for(const [action,actor,body]of [['ship','seller',{company:'QA',trackingNumber:'QA12345'}],['confirm-receipt','buyerA',{}],['refunds','buyerA',{note:'受控测试未付款退款'}]])rejected(await call('/orders/'+t.number+'/'+action,'POST',body,actor),[409]);rejected(await call('/orders/'+t.number,'GET',undefined,'buyerB'),[403]);});
 await check('虚拟订单不能改为快递配送',async()=>{const t=await order('virtual_unpaid',{goodsType:'VIRTUAL',virtualDeliveryMode:'DIGITAL_FILE'});const r=await call('/orders/'+t.number+'/delivery','POST',{deliveryMethod:'EXPRESS',receiverName:'QA验收',receiverPhone:'00000000',receiverAddress:'受控测试地址，不实际寄送'});rejected(r,[400,409]);});
 await check('未付款虚拟订单禁止交付',async()=>{const t=await order('virtual_unpaid',{goodsType:'VIRTUAL',virtualDeliveryMode:'DIGITAL_FILE'});await ok('/orders/'+t.number+'/delivery','POST',{deliveryMethod:'VIRTUAL'});rejected(await call('/orders/'+t.number+'/virtual-delivery','POST',{deliveryNote:'受控测试无真实数字内容'},'seller'),[409]);});
 await check('线下双确认完成与重复确认幂等',async()=>{const t=await meetup('complete');let r=await ok('/meetups/'+t.id,'GET');if(r.status==='COMPLETED')return;rejected(await call('/meetups/'+t.id+'/accept','POST',{}),[409]);rejected(await call('/meetups/'+t.id,'GET',undefined,'buyerB'),[403]);r=await ok('/meetups/'+t.id+'/accept','POST',{},'seller');assert.equal(r.status,'AWAITING_MEETUP');r=await ok('/meetups/'+t.id+'/confirm','POST',{});assert.equal(r.status,'PARTIALLY_CONFIRMED');r=await ok('/meetups/'+t.id+'/confirm','POST',{},'seller');assert.equal(r.status,'COMPLETED');r=await ok('/meetups/'+t.id+'/confirm','POST',{});assert.equal(r.status,'COMPLETED');assert.equal(r.creditStatus,'OBSERVING');});
 await check('双向评价发布与重复提交拦截',async()=>{const t=state.trades.complete;assert.ok(t?.id);let r=await ok('/meetups/'+t.id,'GET');if(!r.hasReviewed)await ok('/meetups/'+t.id+'/reviews','POST',{rating:1,content:'[受控测试] 一星边界，非真实消费评价',isAnonymous:true});rejected(await call('/meetups/'+t.id+'/reviews','POST',{rating:5,content:'[受控测试]重复评价'}),[409]);r=await ok('/meetups/'+t.id,'GET',undefined,'seller');if(!r.hasReviewed)await ok('/meetups/'+t.id+'/reviews','POST',{rating:5,content:'[受控测试] 五星边界，非真实消费评价'},'seller');const p=await ok('/goods/'+state.goods.complete+'/public-reviews');assert.equal(p.summary.totalCount,2);assert.equal(p.summary.averageRating,3);const anon=p.content.find(x=>x.anonymous);assert.equal(anon.reviewerName,'匿名用户');assert.equal(anon.reviewerId,null);});
 await check('协商取消双方同意后释放库存',async()=>{const t=await meetup('cancel');let r=await ok('/meetups/'+t.id);if(r.status==='CANCELLED')return;if(r.status==='PENDING_SELLER')await ok('/meetups/'+t.id+'/accept','POST',{},'seller');await ok('/meetups/'+t.id+'/cancel','POST',{reason:'受控测试协商取消'});rejected(await call('/meetups/'+t.id+'/cancel-respond','POST',{agree:true}),[409]);r=await ok('/meetups/'+t.id+'/cancel-respond','POST',{agree:true},'seller');assert.equal(r.status,'CANCELLED');const g=await ok('/goods/'+state.goods.cancel,'GET',undefined,'seller');assert.equal(g.status,'APPROVED');});
}
async function adminCall(p,method='GET',body){
 const file=path.join(runtime,'live-extreme-admin-session-private.json'),secret=JSON.parse(await fs.readFile(file,'utf8'));
 const execute=()=>request(origin+'/api'+p,{method,headers:{Authorization:'Bearer '+secret.bootstrapAccessToken,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 let r=await execute();if(r.status===401)throw Error('当前后台会话过期，请从已登录后台重新复用凭证；不轮换或更改管理员凭据');assert.equal(r.status,200,p+' '+r.message);return r.data;
}
async function cases(manualReview=false){
 const key='case_regression_'+(state.caseRuns||0);state.caseRuns=(state.caseRuns||0)+1;await save();const t=await meetup(key);let trade=await ok('/meetups/'+t.id);if(trade.status==='PENDING_SELLER')await ok('/meetups/'+t.id+'/accept','POST',{},'seller');
 {const c=await ok('/meetups/'+t.id+'/cases','POST',{description:'[受控测试] 验证争议暂停与处理流程，无真实违约事实',attachments:[]});state.cases??=[];state.cases.push(c.id);await save();}
 await check('同一用户不能重复提交待处理争议',async()=>{const r=await call('/meetups/'+t.id+'/cases','POST',{description:'[受控测试] 同一争议的重复提交验证',attachments:[]});if(r.status===200){state.cases.push(r.data.id);await save();}rejected(r,[409]);});
 await check('待处理争议期间不能确认交付',async()=>{rejected(await call('/meetups/'+t.id+'/confirm','POST',{}),[409]);});
 if(manualReview){state.rehearsalCase={tradeId:t.id,caseId:state.cases.at(-1)};await save();console.log(JSON.stringify({awaitingAdminReview:true,...state.rehearsalCase}));return;}
 await check('管理员处理测试争议后解除暂停',async()=>{for(const id of state.cases){const record=await adminCall('/admin/meetups/cases/'+id);if(['PENDING','ESCALATED','PROCESSING'].includes(record.status))await adminCall('/admin/meetups/cases/'+id+'/decide','POST',{decision:'INSUFFICIENT',reason:'[受控测试] 流程验证结束，无真实违约事实，不处罚账号'});}const r=await ok('/meetups/'+t.id);assert.equal(r.completionBlocked,false);assert.equal(r.pendingCaseCount,0);});
 await check('争议结束后双确认可正常完成',async()=>{await ok('/meetups/'+t.id+'/confirm','POST',{});const r=await ok('/meetups/'+t.id+'/confirm','POST',{},'seller');assert.equal(r.status,'COMPLETED');assert.equal(r.creditStatus,'OBSERVING');});
 await check('测试评价与交付不跳过七天信用观察期',async()=>{const a=await ok('/credit/my');const b=await ok('/credit/my','GET',undefined,'seller');assert.equal(a.bayesianScore,50);assert.equal(b.bayesianScore,50);});
}
async function verifyReviewedCase(){
 assert.ok(state.rehearsalCase?.tradeId,'Prepare the current QA dispute first');
 const id=state.rehearsalCase.tradeId;
 await check('当前后台处理后争议暂停解除',async()=>{const r=await ok('/meetups/'+id);assert.equal(r.completionBlocked,false);assert.equal(r.pendingCaseCount,0);});
 await check('当前后台处理后双方确认交付成功',async()=>{let r=await ok('/meetups/'+id);if(r.status!=='COMPLETED'){await ok('/meetups/'+id+'/confirm','POST',{});r=await ok('/meetups/'+id+'/confirm','POST',{},'seller');}assert.equal(r.status,'COMPLETED');assert.equal(r.creditStatus,'OBSERVING');});
 await check('当前演练账号保持七天观察期',async()=>{for(const who of ['buyerA','seller']){const c=await ok('/credit/my','GET',undefined,who);assert.equal(c.bayesianScore,50);assert.ok(c.pendingEventCount>=2);}});
}
async function prepareAppeal(){
 assert.ok(state.rehearsalCase?.tradeId,'Prepare the current QA dispute first');
 const {tradeId,caseId}=state.rehearsalCase;
 await check('线上测试裁决产生卖家责任记录',async()=>{const c=await ok('/credit/my','GET',undefined,'seller');assert.equal(c.settledBreachCount,1);assert.ok(c.bayesianScore<50);return{score:c.bayesianScore,breaches:c.settledBreachCount};});
 await check('卖家实际提交申诉并拦截重复申请',async()=>{const p=await ok('/appeals/my','GET',undefined,'seller');let a=p.content.find(x=>x.targetId===caseId&&x.status==='PENDING');if(!a)a=await ok('/meetups/cases/'+caseId+'/appeal','POST',{reason:'[受控QA] 申请撤销本轮测试裁决，验证申诉冲正，不代表真实违约事实'},'seller');state.rehearsalCase.appealId=a.id;await save();rejected(await call('/meetups/cases/'+caseId+'/appeal','POST',{reason:'[受控QA]重复申诉应被拦截'},'seller'),[409]);return{appealId:a.id};});
 await check('申诉待处理时交付保持暂停',async()=>{const t=await ok('/meetups/'+tradeId);assert.equal(t.completionBlocked,true);const r=await call('/meetups/'+tradeId+'/confirm','POST',{});if(t.status==='COMPLETED'){assert.equal(r.status,200);assert.equal(r.data.status,'COMPLETED');assert.equal(r.data.completionBlocked,true);}else rejected(r,[409]);});
 console.log(JSON.stringify({awaitingAppealReview:true,...state.rehearsalCase}));
}
async function prepareRepeatedCase(){
 if(state.repeatCasePrepared){console.log(JSON.stringify({awaitingAdminReview:true,...state.rehearsalCase}));return;}
 const previous=state.rehearsalCase;assert.ok(previous?.appealId,'Complete the first appeal before repeating responsibility');
 const p=await ok('/appeals/my','GET',undefined,'seller');assert.equal(p.content.find(a=>a.id===previous.appealId)?.status,'APPROVED');
 const t=await ok('/meetups/'+previous.tradeId);assert.equal(t.status,'COMPLETED');assert.equal(t.pendingCaseCount,0);
 const c=await ok('/meetups/'+previous.tradeId+'/cases','POST',{description:'[受控QA] 同笔交易申诉撤销后的再次责任场景，仅测试账本重激活与再次冲正，无真实违约事实',attachments:[]});
 state.previousRehearsalCase=previous;state.rehearsalCase={tradeId:previous.tradeId,caseId:c.id};state.cases.push(c.id);state.repeatCasePrepared=true;await save();console.log(JSON.stringify({awaitingAdminReview:true,...state.rehearsalCase}));
}
async function verifyAppeal(){
 assert.ok(state.rehearsalCase?.appealId,'Submit the QA appeal first');
 await check('线上申诉改判已同步给交易双方',async()=>{const p=await ok('/appeals/my','GET',undefined,'seller'),a=p.content.find(x=>x.id===state.rehearsalCase.appealId);assert.equal(a?.status,'APPROVED');const t=await ok('/meetups/'+state.rehearsalCase.tradeId);assert.equal(t.completionBlocked,false);assert.equal(t.pendingCaseCount,0);});
 await check('线上改判撤销责任证据并恢复初始信誉',async()=>{const c=await ok('/credit/my','GET',undefined,'seller');assert.equal(c.settledBreachCount,0);assert.equal(c.bayesianScore,50);return{score:c.bayesianScore,breaches:c.settledBreachCount};});
 await verifyReviewedCase();
}
async function riskIsolation(){
 await check('受控账号核验记录不混入独立训练与日常复核',async()=>{const before=await adminCall('/admin/algorithms/status');const goodsId=await listing('risk_marker');const result=await ok('/algorithms/risk/goods/'+goodsId,'POST',{});assert.equal(result.datasetOrigin,'CONTROLLED_QA');state.riskAssessment=result.assessmentId;await save();const r=await request(origin+'/api/admin/algorithms/assessments/'+result.assessmentId+'/review',{method:'POST',headers:{Authorization:'Bearer '+JSON.parse(await fs.readFile(path.join(runtime,'live-extreme-admin-session-private.json'),'utf8')).bootstrapAccessToken,'Content-Type':'application/json'},body:JSON.stringify({label:0,reason:'[受控测试] 验证隔离，不能登记真实独立标签'})});rejected(r,[400]);const after=await adminCall('/admin/algorithms/status');assert.equal(after.trainableSamples,before.trainableSamples);assert.equal(after.assessmentCount,before.assessmentCount);assert.ok(after.testSnapshots>=1);return{trainableSamples:after.trainableSamples,testSnapshots:after.testSnapshots};});
}
async function cleanup(){
 for(const t of Object.values(state.trades)){if(t.kind==='order'){const r=await call('/orders/'+t.number,'GET',undefined,t.actor);if(r.status===200&&r.data.status==='PENDING_PAYMENT')await ok('/orders/'+t.number+'/cancel','POST',{},t.actor);}}
 for(const id of Object.values(state.goods)){const r=await call('/goods/'+id,'GET',undefined,'seller');if(r.status===200&&r.data.status==='APPROVED')await ok('/goods/'+id+'/offline','POST',{},'seller');}
 await check('受控验收收尾后没有在售商品或未结交易',async()=>{const counts={goods:0,sold:0,offline:0,closedTrades:0};for(const id of Object.values(state.goods)){const r=await ok('/goods/'+id,'GET',undefined,'seller');assert.ok(['OFFLINE','SOLD'].includes(r.status),'QA listing still active: '+id+' '+r.status);counts.goods++;counts[r.status==='SOLD'?'sold':'offline']++;}for(const t of Object.values(state.trades)){if(t.kind==='order'){const r=await ok('/orders/'+t.number,'GET',undefined,t.actor);assert.ok(['CANCELLED','EXPIRED'].includes(r.status));counts.closedTrades++;}else if(t.kind==='meetup'){const r=await ok('/meetups/'+t.id);assert.ok(['COMPLETED','CANCELLED','REJECTED','EXPIRED'].includes(r.status));assert.equal(r.pendingCaseCount||0,0);counts.closedTrades++;}}return counts;});await save();await report();console.log('Cleanup: pending unpaid orders cancelled; available QA goods offline. Completed records retained.');
}
async function exportVerification(){
 const live=JSON.parse(await fs.readFile(reportFile,'utf8'));
 const local=JSON.parse(await fs.readFile(path.join(runtime,'credit-training-rehearsal.json'),'utf8'));
 assert.equal(live.cohort,cohort);assert.equal(local.cohort,cohort);assert.equal(local.completed,true);
 assert.equal(live.origin,origin);assert.ok(live.results.length>=40&&local.results.length>=7);
 assert.ok(live.results.some(r=>r.name==='受控验收收尾后没有在售商品或未结交易'&&r.passed));
 const training=local.results.find(r=>r.details?.scope==='ISOLATED_SOFTWARE_REGRESSION');assert.ok(training?.passed&&training.details.passed>0);
 const creditChecks=local.results.filter(r=>r!==training);
 const publicChecks=rows=>rows.map(r=>({name:r.name,passed:r.passed}));
 const value={schemaVersion:1,scope:'CONTROLLED_SYSTEM_ACCEPTANCE',checkedAt:new Date().toISOString(),completed:live.failed===0&&local.failed===0,accounts:live.accounts.length,source:'LIVE_API_AND_ISOLATED_RECORD_COPY',
  live:{passed:live.passed,failed:live.failed,checks:publicChecks(live.results)},
  creditReplay:{passed:creditChecks.filter(r=>r.passed).length,failed:creditChecks.filter(r=>!r.passed).length,clockAdvancedOnlyInCopy:true,checks:publicChecks(creditChecks)},
  trainingRegression:{passed:training.details.passed,scope:'ISOLATED_SOFTWARE_REGRESSION'},
  liveTimestampsChanged:false,productionActivationAttempted:false,campusIndependentLabelsAdded:0};
 await atomic(path.resolve('backend/src/main/resources/models/scenario-verification.json'),value);
 console.log(JSON.stringify({exported:true,livePassed:value.live.passed,creditPassed:value.creditReplay.passed,trainingRegressions:value.trainingRegression.passed}));
}
if(process.argv[2]==='prepare'){
 const definitions={seller:[runName?runName+'_seller':'qa_ext_seller','极端验收·卖家'],buyerA:[runName?runName+'_buyer_a':'qa_ext_buyer_a','极端验收·买家甲'],buyerB:[runName?runName+'_buyer_b':'qa_ext_buyer_b','极端验收·买家乙']};const batch=[];const stamp=new Date().toISOString();
 for(const[key,[username,nickname]]of Object.entries(definitions)){if(!state.accounts[key])state.accounts[key]={username,password:random().slice(0,22)+'Aa9',accessToken:random(),refreshToken:random()};const a=state.accounts[key];a.passwordHash=await passwordHash(a.password);const profile={nickname,bio:'受控测试账号，不对外交易，不用于独立训练样本',emailVerified:false,qaCohort:cohort};batch.push({sql:'INSERT INTO users(username,email,password_hash,roles,profile,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM users WHERE username=?)',params:[username,username+'@qa.invalid',a.passwordHash,'["USER"]',JSON.stringify(profile),stamp,stamp,username]});batch.push({sql:"INSERT OR IGNORE INTO sessions(access_hash,refresh_hash,user_id,expires_at,refresh_expires_at,created_at) SELECT ?,?,id,?,?,? FROM users WHERE username=? AND json_extract(profile,'$.qaCohort')=?",params:[await hash(a.accessToken),await hash(a.refreshToken),new Date(Date.now()+1800000).toISOString(),new Date(Date.now()+14*86400000).toISOString(),stamp,username,cohort]});}
 await save();await atomic(path.join(runtime,'live-extreme-provision-private.json'),{batch});console.log('Prepared 3 ordinary QA accounts; private provisioning payload saved.');
}else if(process.argv[2]==='export'){await exportVerification();}else{const stage=process.argv[2]||'all';assert.ok(['all','identity','catalog','messages','trades','cases','cases-prepare','cases-verify','repeat-case-prepare','appeal-prepare','appeal-verify','risk','cleanup'].includes(stage),'Unknown stage');try{if(stage==='identity'||stage==='all')await identities();if(stage==='catalog'||stage==='all')await catalog();if(stage==='messages'||stage==='all')await messages();if(stage==='trades'||stage==='all')await trades();if(stage==='cases'||stage==='all')await cases();if(stage==='cases-prepare')await cases(true);if(stage==='cases-verify')await verifyReviewedCase();if(stage==='repeat-case-prepare')await prepareRepeatedCase();if(stage==='appeal-prepare')await prepareAppeal();if(stage==='appeal-verify')await verifyAppeal();if(stage==='risk'||stage==='all')await riskIsolation();if(stage==='cleanup')await cleanup();}finally{await save();await report();}const failed=state.results.filter(x=>!x.passed).length;console.log(JSON.stringify({passed:state.results.filter(x=>x.passed).length,failed}));if(failed)process.exitCode=1;}
