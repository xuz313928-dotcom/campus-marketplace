import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createInterface} from 'node:readline/promises';
// Local integration uses real services. Credentials and tokens stay in memory only.
const base=process.env.PLATFORM_TEST_API||'http://127.0.0.1:8200/api';
const runtime=path.resolve('backend/.runtime');
const stateFile=path.join(runtime,'platform-integration-state.json');
const reportFile=path.join(runtime,'platform-integration-verification.json');
let state=fs.existsSync(stateFile)?JSON.parse(fs.readFileSync(stateFile,'utf8')):null;
if(!state||state.complete)state={runId:'accept-'+Date.now().toString(36),passed:[],startedAt:new Date().toISOString()};
function persist(file,value){const text=JSON.stringify(value,null,2);JSON.parse(text);fs.writeFileSync(file+'.tmp',text);fs.renameSync(file+'.tmp',file);}
function checkpoint(){persist(stateFile,state);}
async function response(route,session,method='GET',body){
 const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json',...(session?.accessToken?{Authorization:'Bearer '+session.accessToken}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(45000)});
 let value;try{value=await r.json();}catch{throw Error('Invalid response: '+route.split('?')[0]);}return {http:r.status,value};
}
async function raw(route,session,method='GET',body){
 let r=await response(route,session,method,body);
 if(session?.refreshToken&&(r.http===401||r.value.code===401)){
  const refreshed=await response('/auth/refresh',null,'POST',{refreshToken:session.refreshToken});
  if(refreshed.value.code===200){Object.assign(session,refreshed.value.data);r=await response(route,session,method,body);}
 }return r;
}
async function api(route,session,method='GET',body){const r=await raw(route,session,method,body);if(r.http>=400||r.value.code!==200)throw Error('API failed '+route.split('?')[0]+': HTTP '+r.http+', code '+r.value.code);return r.value.data;}
async function denied(route,session,method='GET',body,codes=[403,404,40403,40301,40421]){const r=await raw(route,session,method,body);assert.ok(codes.includes(r.value.code)||[401,403,404].includes(r.http),'Expected access rejection at '+route.split('?')[0]+' (HTTP '+r.http+', code '+r.value.code+')');}
async function login(label,username,password){
 assert.ok(password,'Supply '+label+' credential in process environment');const c=await api('/captcha/image');
 const image=Buffer.from(c.imageBase64.replace(/^data:image\/[^;]+;base64,/,''),'base64');const imagePath=path.join(runtime,'platform-captcha-'+label+'.png');
 assert.ok(image.length>100);fs.writeFileSync(imagePath+'.tmp',image);fs.renameSync(imagePath+'.tmp',imagePath);console.log('CAPTCHA '+label);
 const input=createInterface({input:process.stdin,output:process.stdout});let code;try{code=await input.question(label+' captcha: ');}finally{input.close();}
 const verified=await api('/captcha/verify',null,'POST',{type:'image',captchaId:c.captchaId,captchaCode:code.trim()});
 const session=await api('/auth/login',null,'POST',{username,password,captchaToken:verified.captchaToken});assert.ok(session.accessToken&&session.refreshToken);return session;
}
async function step(name,fn){if(state.passed.includes(name)){console.log('RECORDED '+name);return;}await fn();state.passed.push(name);checkpoint();console.log('PASS '+name);}
const same=(left,right,keys)=>keys.forEach(key=>assert.equal(left[key]??(key==='sellerId'?left.seller?.id:undefined)??null,right[key]??(key==='sellerId'?right.seller?.id:undefined)??null,'Field mismatch: '+key));
const included=(list,id)=>list.some(row=>String(row.id)===String(id));
try{
 const admin=await login('admin',process.env.PLATFORM_TEST_ADMIN||'admin',process.env.PLATFORM_TEST_ADMIN_PASSWORD);
 const buyer=await login('buyer',process.env.PLATFORM_TEST_BUYER||'student1',process.env.PLATFORM_TEST_STUDENT_PASSWORD);
 const seller=await login('seller',process.env.PLATFORM_TEST_SELLER||'student2',process.env.PLATFORM_TEST_STUDENT_PASSWORD);
 async function runChecks(){
 const b=await api('/users/profile',buyer),s=await api('/users/profile',seller);assert.notEqual(b.id,s.id);assert.ok(b.campusId&&b.campusId===s.campusId);
 await step('student-admin-profile-consistency',async()=>{for(const [session,profile] of [[buyer,b],[seller,s]]){const current=await api('/users/profile',session),managed=await api('/users/'+profile.id,admin);same(current,managed,['id','username','nickname','avatar','bio','campusId','status']);const list=await api('/users?keyword='+encodeURIComponent(profile.username)+'&page=0&size=20',admin);assert.ok(included(list.content,profile.id));}await denied('/users?page=0&size=20',buyer);});
 await step('publish-directly-for-sale-and-admin-visible',async()=>{
  if(!state.goodsId){const own=await api('/goods/my?page=0&size=100',seller);const source=own.content.find(g=>g.categoryId&&(g.images?.length||g.coverImage));assert.ok(source,'Seller needs an existing uploaded product image for this test');
   state.title='联调验收教材 '+state.runId;state.goodsId=await api('/goods',seller,'POST',{title:state.title,description:'本地前后台联调验收专用记录，用于核对直接上架、后台巡查可见、预约、双方确认及评价闭环。',price:12.34,categoryId:source.categoryId,images:[source.images?.[0]||source.coverImage],tagIds:[],condition:'LIKE_NEW'});checkpoint();}
  const published=await api('/goods/'+state.goodsId,seller);assert.equal(published.status,'APPROVED','A newly published product must be for sale immediately');
  const detail=await api('/goods/'+state.goodsId,buyer);assert.equal(detail.status,'APPROVED');const found=await api('/goods?keyword='+encodeURIComponent(state.runId)+'&page=0&size=20',buyer);assert.ok(included(found.content,state.goodsId));
  const managed=await api('/admin/catalog/goods?keyword='+encodeURIComponent(state.runId)+'&page=0&size=20',admin),managedGoods=managed.content.find(row=>String(row.id)===String(state.goodsId));assert.ok(managedGoods,'The published product must be visible in admin goods management');same(detail,managedGoods,['id','sellerId','status']);await denied('/admin/catalog/goods?page=0&size=20',buyer);
 });
 await step('favorites-account-isolation-and-live-removal',async()=>{
  if(!await api('/favorites/'+state.goodsId+'/check',buyer))await api('/favorites/'+state.goodsId,buyer,'POST');
  const mine=await api('/favorites?page=0&size=100',buyer);assert.ok(included(mine.content,state.goodsId));assert.equal((await api('/goods/'+state.goodsId,buyer)).isFavorited,true);assert.equal((await api('/goods/'+state.goodsId,seller)).isFavorited,false);
  await api('/favorites/'+state.goodsId,buyer,'DELETE');assert.equal(await api('/favorites/'+state.goodsId+'/check',buyer),false);assert.equal(included((await api('/favorites?page=0&size=100',buyer)).content,state.goodsId),false);assert.equal((await api('/goods/'+state.goodsId,buyer)).isFavorited,false);
 });
 await step('history-records-real-detail-views',async()=>{await api('/goods/'+state.goodsId,buyer);let history=[];for(let n=0;n<6;n++){history=await api('/goods/view-history?limit=50',buyer);if(included(history,state.goodsId))break;await new Promise(r=>setTimeout(r,300));}assert.ok(included(history,state.goodsId));assert.equal(new Set(history.map(g=>g.id)).size,history.length);});
 await step('risk-and-assistant-use-real-context',async()=>{const context=await api('/algorithms/assistant/context?goodsId='+state.goodsId,buyer);assert.ok(context&&typeof context==='object');const risk=await api('/algorithms/risk/goods/'+state.goodsId,buyer);assert.ok(risk&&typeof risk==='object');const answer=await api('/algorithms/assistant',buyer,'POST',{question:'这件商品有哪些已知信息？卖家信用应该怎么看？',goodsId:state.goodsId});assert.ok(['FIXED_GUIDANCE','GROUNDED_MODEL'].includes(answer.mode));assert.ok(answer.answer&&answer.facts);state.assistantMode=answer.mode;});
 await step('reservation-create-and-admin-visible',async()=>{
  if(!state.reservationId){const meetupTime=new Date(Date.now()+9*3600000).toISOString().slice(0,19);const row=await api('/meetups',buyer,'POST',{goodsId:String(state.goodsId),meetupPlace:'校内图书馆门口（本地验收）',meetupTime});state.reservationId=row.id;checkpoint();}
  const row=await api('/meetups/'+state.reservationId,seller);assert.equal(row.status,'PENDING_SELLER');const managed=await api('/admin/trades/MEETUP/'+state.reservationId,admin);same(row,managed,['goodsId','status','meetupPlace','buyerConfirmed','sellerConfirmed']);await denied('/admin/trades?type=MEETUP',buyer);
 });
 await step('seller-accept-and-two-party-confirmation',async()=>{
  let row=await api('/meetups/'+state.reservationId,seller);if(row.status==='PENDING_SELLER')row=await api('/meetups/'+state.reservationId+'/accept',seller,'POST');
  if(!row.buyerConfirmed){row=await api('/meetups/'+state.reservationId+'/confirm',buyer,'POST');assert.equal(row.status,'PARTIALLY_CONFIRMED');assert.equal(row.buyerConfirmed,true);assert.equal(row.sellerConfirmed,false);assert.equal((await api('/admin/trades/MEETUP/'+state.reservationId,admin)).status,'PARTIALLY_CONFIRMED');}
  if(!row.sellerConfirmed)row=await api('/meetups/'+state.reservationId+'/confirm',seller,'POST');assert.equal(row.status,'COMPLETED');assert.ok(row.buyerConfirmed&&row.sellerConfirmed);
  const repeat=await api('/meetups/'+state.reservationId+'/confirm',buyer,'POST');assert.equal(repeat.status,'COMPLETED');assert.equal((await api('/goods/'+state.goodsId,buyer)).status,'SOLD');
 });
 await step('double-blind-reviews-and-admin-sync',async()=>{
  let row=await api('/meetups/'+state.reservationId,buyer);if(!row.hasReviewed)await api('/meetups/'+state.reservationId+'/reviews',buyer,'POST',{stars:5,tags:'守约',content:'本地验收：双方交付确认与评价记录同步正常。'});
  row=await api('/meetups/'+state.reservationId,seller);if(!row.hasReviewed){assert.equal(row.reviews.length,0);await api('/meetups/'+state.reservationId+'/reviews',seller,'POST',{stars:5,tags:'沟通顺畅',content:'本地验收：按约定完成交付，核对双向评价展示。'});}
  for(const session of [buyer,seller]){row=await api('/meetups/'+state.reservationId,session);assert.equal(row.reviews.length,2);assert.equal(row.hasReviewed,true);assert.equal(row.canReview,false);}
  const managed=await api('/admin/trades/MEETUP/'+state.reservationId,admin);assert.equal(managed.reviews.length,2);assert.equal(managed.status,'COMPLETED');
 });
 await step('seven-day-observation-and-credit-consistency',async()=>{
  const row=await api('/meetups/'+state.reservationId,buyer);assert.equal(row.creditStatus,'OBSERVING');assert.equal(new Date(row.creditEligibleAt)-new Date(row.completedAt),7*86400000);state.creditStatus=row.creditStatus;state.creditEligibleAt=row.creditEligibleAt;
  for(const [session,profile] of [[buyer,b],[seller,s]]){const own=await api('/credit/my',session),managed=await api('/admin/trades/credit?userId='+profile.id+'&page=0&size=20',admin);same(own,managed.account,['userId','creditScore','fulfillmentPoints','penaltyPoints']);assert.ok(Array.isArray(managed.events.content));}
 });
 await step('support-request-and-human-waiting',async()=>{
  const body={subject:'本地联调客服 '+state.runId,reservationId:Number(state.reservationId),clientRequestId:state.runId,initialMessage:'这笔预约已完成，信用观察期怎么查看？',requestHuman:false};const row=await api('/support/conversations',buyer,'POST',body);state.supportId=row.id;checkpoint();
  const handoff=await api('/support/conversations/'+row.id+'/handoff',buyer,'POST');assert.equal(handoff.status,'WAITING');const repeated=await api('/support/conversations/'+row.id+'/handoff',buyer,'POST');assert.equal(repeated.status,'WAITING');
  const queue=await api('/admin/support/conversations?status=WAITING&page=0&size=50',admin);assert.ok(included(queue.content,row.id));await denied('/support/conversations/'+row.id,seller);
  const waiting=await api('/support/conversations/'+row.id+'/messages',buyer,'POST',{content:'等待人工期间，帮我解释七天观察期。',clientMessageId:state.runId+'-waiting'});assert.equal(waiting.status,'WAITING');assert.ok(waiting.messages.some(m=>m.role==='AI'||m.role==='ASSISTANT'),'Waiting assistant should provide a grounded response');state.waitingReplyMode=waiting.messages.filter(m=>m.role==='AI'||m.role==='ASSISTANT').at(-1)?.mode;
 });
 await step('admin-takeover-reply-and-history-sync',async()=>{
  const route='/support/conversations/'+state.supportId,staff='/admin/support/conversations/'+state.supportId;
  let row=await api(staff+'/takeover',admin,'POST');assert.equal(row.status,'HUMAN');assert.equal((await api(route,buyer)).status,'HUMAN');
  const before=(await api(route,buyer)).messages.filter(m=>m.role==='AI'||m.role==='ASSISTANT').length;
  row=await api(route+'/messages',buyer,'POST',{content:'请人工确认这笔预约的信用观察状态。',clientMessageId:state.runId+'-human'});assert.equal(row.status,'HUMAN');assert.equal(row.messages.filter(m=>m.role==='AI'||m.role==='ASSISTANT').length,before);
  const reply='已核对预约完成状态，信用仍在七天观察期内，请以信用档案显示为准。';await api(staff+'/messages',admin,'POST',{content:reply,clientMessageId:state.runId+'-staff'});
  const received=await api(route,buyer);assert.ok(received.messages.some(m=>m.role==='STAFF'&&m.content===reply));
  const retry=await api(staff+'/messages',admin,'POST',{content:reply,clientMessageId:state.runId+'-staff'});assert.equal(retry.messages.filter(m=>m.role==='STAFF'&&m.content===reply).length,1);
  await api(staff+'/close',admin,'POST');assert.equal((await api(route,buyer)).status,'CLOSED');const history=await api('/support/conversations?status=CLOSED&page=0&size=50',buyer);assert.ok(included(history.content,state.supportId));const archived=await api(staff,admin);assert.equal(archived.status,'CLOSED');assert.equal(archived.messages.length,(await api(route,buyer)).messages.length);
 });
 await step('matured-credit-observation-readback',async()=>{
  const old=await api('/meetups/6',buyer);
  assert.ok(old.completedAt&&old.creditEligibleAt,'Previous observation record must remain readable');
  state.previousCredit={reservationId:String(old.id),status:old.creditStatus,eligibleAt:old.creditEligibleAt};
  if(new Date(old.creditEligibleAt).getTime()<=Date.now())assert.equal(old.creditStatus,'REWARDED','Matured eligible reservation credit must settle without modifying its timestamps');
  const managed=await api('/admin/trades/MEETUP/6',admin);same(old,managed,['status','creditStatus','creditEligibleAt']);
 });
 await step('admin-panels-use-live-endpoints',async()=>{
  state.adminPanels=[];
  const routes=['/admin/statistics/overview','/admin/statistics/trend?days=7','/admin/statistics/categories','/admin/catalog/goods?page=0&size=1','/admin/catalog/reviews?page=0&size=1','/admin/campuses','/admin/categories','/admin/tags?page=0&size=1','/admin/roles','/admin/payments?page=0&size=1','/admin/logistics?page=0&size=1','/admin/catalog/reports?page=0&size=1','/admin/catalog/notifications?page=0&size=1','/audit-logs?page=0&size=1','/posts/manage?page=0&size=1','/admin/meetups/cases?page=0&size=1','/admin/disputes?page=0&size=1','/admin/refunds?page=0&size=1','/admin/appeals/pending?page=0&size=1','/admin/algorithms/status','/admin/algorithms/assessments?page=0&size=1','/admin/algorithms/knowledge','/admin/algorithms/assistant/config','/admin/knowledge/status','/admin/knowledge/documents?page=0&size=1'];
  for(const route of routes){const value=await api(route,admin);assert.ok(value!==null&&value!==undefined,'Missing admin data: '+route);state.adminPanels.push(route.split('?')[0]);}
 });
 await step('admin-category-changes-reach-student',async()=>{
  if(!state.categoryId){const row=await api('/admin/categories',admin,'POST',{name:'验收分类'+state.runId.slice(-6),description:'本地联调临时分类',enabled:false,sortOrder:999});state.categoryId=row.id??row;checkpoint();}
  let managed=await api('/admin/categories',admin),category=managed.find(row=>String(row.id)===String(state.categoryId));assert.ok(category);assert.equal(category.enabled,false);
  let shown=await api('/categories/tree',buyer);assert.ok(!included(shown,state.categoryId));
  await api('/admin/categories/'+state.categoryId,admin,'PUT',{name:category.name,description:category.description,enabled:true,sortOrder:999});shown=await api('/categories/tree',buyer);assert.ok(included(shown,state.categoryId));
  await api('/admin/categories/'+state.categoryId,admin,'DELETE');shown=await api('/categories/tree',buyer);assert.ok(!included(shown,state.categoryId));
 });
 await step('admin-video-review-student-publication-sync',async()=>{
  if(!state.videoPostId){
   if(!state.videoFile){const clip=fs.readFileSync(path.join(runtime,'community-video-test.mp4'));assert.ok(clip.length>1000);const form=new FormData();form.set('category','post');form.set('file',new Blob([clip],{type:'video/mp4'}),'acceptance.mp4');const result=await fetch(base+'/files/upload',{method:'POST',headers:{Authorization:'Bearer '+buyer.accessToken},body:form});const body=await result.json();assert.equal(body.code,200);state.videoFile=body.data.url;checkpoint();}
   state.videoPostId=await api('/posts',buyer,'POST',{title:'视频联调 '+state.runId,content:'前后台视频发布、审核、展示联调，完成后移除测试动态。',videoUrl:state.videoFile,images:[]});checkpoint();
  }
  const pending=await api('/posts/'+state.videoPostId,buyer);assert.equal(pending.status,'PENDING');
  const queue=await api('/posts/manage?status=PENDING&page=0&size=100',admin);assert.ok(included(queue.content,state.videoPostId));
  assert.equal(included((await api('/posts/search?keyword='+state.runId+'&page=0&size=20',seller)).content,state.videoPostId),false);
  await api('/posts/'+state.videoPostId+'/approve?approved=true',admin,'POST');
  const visible=await api('/posts/search?keyword='+state.runId+'&page=0&size=20',seller);assert.ok(included(visible.content,state.videoPostId));
  const read=await api('/posts/'+state.videoPostId,seller);assert.equal(read.videoUrl,state.videoFile);
  const media=await fetch(base+state.videoFile,{headers:{Range:'bytes=0-127'}});assert.equal(media.status,206);await media.arrayBuffer();
  await api('/posts/'+state.videoPostId,buyer,'DELETE');await api('/files?url='+encodeURIComponent(state.videoFile),buyer,'DELETE');state.videoTestCleaned=true;
 });
 await step('online-order-read-consistency',async()=>{const list=await api('/orders/buyer?page=0&size=20',buyer);assert.ok(Array.isArray(list.content));if(list.content.length){const row=list.content[0],adminPage=await api('/admin/trades?type=ONLINE&page=0&size=100',admin);const match=adminPage.content.find(o=>o.orderNo===row.orderNo);assert.ok(match);assert.equal(match.status,row.status);}});
 state.complete=true;checkpoint();persist(reportFile,{...state,mode:'real-local-api',browserVerified:false,finishedAt:new Date().toISOString()});console.log('INTEGRATION_COMPLETE '+JSON.stringify({goodsId:state.goodsId,reservationId:state.reservationId,supportId:state.supportId,creditStatus:state.creditStatus,creditEligibleAt:state.creditEligibleAt,checks:state.passed.length,assistantMode:state.assistantMode}));
 }
 while(!state.complete){
  try{await runChecks();}
  catch(error){checkpoint();persist(reportFile,{...state,complete:false,mode:'real-local-api',browserVerified:false,error:String(error.message).slice(0,250),finishedAt:new Date().toISOString()});console.error('CHECK_FAILED '+error.message);const retry=createInterface({input:process.stdin,output:process.stdout});let choice;try{choice=await retry.question('Enter retry after fixing the issue, or stop: ');}finally{retry.close();}if(choice.trim()!=='retry')throw error;}
 }
}catch(error){checkpoint();console.error('INTEGRATION_STOP '+error.message);process.exitCode=1;}
