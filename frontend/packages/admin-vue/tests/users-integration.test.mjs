import * as workspace from '../src/workspace.ts'
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defineAsyncComponent,computed,onMounted,reactive,ref,watch,effectScope } from 'vue';
import { parse } from 'vue/compiler-sfc';
import ts from 'typescript';

const setup=parse(readFileSync(new URL('../src/App.vue',import.meta.url),'utf8')).descriptor.scriptSetup.content.replace(/^import .*$/gm,'');
const source=ts.transpileModule(setup,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};
function workbench(api,confirm=async()=>{},browser,permission=()=>true,formatLabel=String,cloud=false){
  const scope=effectScope(),messages=[],session=ref({userInfo:{id:'1'}}),sessionVersion=ref(0);
  const dependencies={...workspace,__CAMPUS_CLOUD_ADMIN__:cloud,window:browser,resources:{},can:permission,refreshAccess:async()=>{},defineAsyncComponent,computed,onMounted:()=>{},onBeforeUnmount:()=>{},reactive,ref,watch,api,session,sessionVersion,saveSession:value=>{sessionVersion.value++;session.value=value;},date:String,amount:String,label:formatLabel,tone:()=>'',safeUrl:String,ElMessage:{success:message=>messages.push(message),error:message=>messages.push(message),warning:message=>messages.push(message)},ElMessageBox:{confirm},...Object.fromEntries(['Shop','Tickets','Warning','Refresh','User','Medal','SwitchButton','Search','CircleCheck','ChatLineSquare','DataAnalysis','Grid','School','PriceTag','Key','Wallet','Van','Bell','Document','Star','Picture'].map(name=>[name,{}]))};
  const page=scope.run(()=>new Function(...Object.keys(dependencies),source+';return {relatedLinks,openRelated,returnToSource,areaPages,accessReady,recentPages,reopen,changeListPage,searchRecords,resetSearch,initAccess,accessError,changeTradeType,changeTradeStatus,tradeStatus,creditDraft,searchCredit,editCredit,groupOpen,toggleGroup,menuSearch,currentGroup,openSearchHit,navigationKey,tab,page,query,userStatus,userKeyword,refundStatus,refundKeyword,searchRefunds,filtered,rows,total,account,error,loading,drawer,detail,detailError,details,selected,inspect,begin,form,canArbitrate,changeRefundResult,actionValid,action,actionBusy,submitAction,load,claim,logout,searchUsers,refreshView,openCredit,userId,navigate,navGroups,locationTarget,syncLocation,chooseAlgorithmSection,rowStatus,tradeType,tradeNumber,listAmount,mobileFields,showMeetupConfirmation,fieldText,refundSummary,confirmLabel,actionTitle,needsReason,canApproveRefund,canRejectRefund,actionError,creditTitle,hasScoreSnapshots};')(...Object.values(dependencies)));
  page.tab.value='goods';
  return {...page,messages,session,sessionVersion,switch:(id='2')=>{sessionVersion.value++;session.value={userInfo:{id}};},close:()=>scope.stop()};
}


test('用户搜索向服务器传入账号关键词和状态，提交后从第一页开始，翻页保留条件',async()=>{
 const calls=[];const page=workbench(async path=>{calls.push(path);return {content:[{id:46,username:'later_page_user',nickname:'最新昵称'}],totalElements:36};});
 try{page.tab.value='users';page.page.value=4;page.query.value=' later_page_user ';page.userStatus.value='ACTIVE';await page.searchUsers();assert.equal(page.page.value,1);let url=new URL(calls.at(-1),'https://local.test');assert.equal(url.pathname,'/users');assert.equal(url.searchParams.get('keyword'),'later_page_user');assert.equal(url.searchParams.get('status'),'ACTIVE');assert.equal(url.searchParams.get('page'),'0');assert.equal(page.filtered.value.length,1);assert.equal(page.total.value,36);
 page.page.value=2;page.query.value='尚未提交的新草稿';await page.load();url=new URL(calls.at(-1),'https://local.test');assert.equal(url.searchParams.get('page'),'1');assert.equal(url.searchParams.get('keyword'),'later_page_user');assert.equal(page.filtered.value.length,1);
 }finally{page.close();}
});
test('用户搜索清空条件重新读全部用户，账号切换清除筛选条件',async()=>{
 const calls=[];const page=workbench(async path=>{calls.push(path);return{content:[],totalElements:0};});
 try{page.tab.value='users';page.query.value='name';page.userStatus.value='BANNED';await page.searchUsers();page.query.value='';page.userStatus.value='';await page.searchUsers();const url=new URL(calls.at(-1),'https://local.test');assert.equal(url.searchParams.has('keyword'),false);assert.equal(url.searchParams.has('status'),false);page.query.value='name';page.userStatus.value='BANNED';await page.searchUsers();page.switch();assert.equal(page.userKeyword.value,'');assert.equal(page.userStatus.value,'');}finally{page.close();}
});
test('用户详情读取最新接口资料，不把列表旧昵称和简介当作当前数据',async()=>{
 const calls=[];const page=workbench(async path=>{calls.push(path);return{id:4,username:'student',nickname:'学生端刚保存',bio:'真实简介',avatar:'/uploads/avatar/new.png',email:'s***@test.invalid',campusName:'北校区',status:'ACTIVE'};});
 try{page.tab.value='users';await page.inspect({id:4,nickname:'旧昵称',bio:'旧简介'});assert.deepEqual(calls,['/users/4']);assert.equal(page.detail.value.nickname,'学生端刚保存');assert.equal(page.detail.value.bio,'真实简介');assert.ok(page.details.value.some(([key])=>key==='nickname'));assert.ok(page.details.value.some(([key])=>key==='bio'));assert.ok(page.details.value.some(([key])=>key==='campusName'));}finally{page.close();}
});
test('用户详情返回错误用户或空资料时显示失败，不能继续处理旧资料',async()=>{
 for(const value of [null,[],{id:999,username:'another'}]){const page=workbench(async()=>value);try{page.tab.value='users';await page.inspect({id:4,nickname:'old'});assert.equal(page.detail.value,null);assert.match(page.detailError.value,/异常/);}finally{page.close();}}
});
test('全局刷新同步已打开的用户详情，刷新失败不保留旧详情',async()=>{
 let latest=false,fail=false;const page=workbench(async path=>{if(fail&&path.startsWith('/users?'))throw Error('列表网络失败');const row={id:4,username:'student',nickname:latest?'新昵称':'旧昵称',status:'ACTIVE'};return path.startsWith('/users?')?{content:[row],totalElements:1}:row;});
 try{page.tab.value='users';await page.inspect({id:4});latest=true;await page.refreshView();assert.equal(page.detail.value.nickname,'新昵称');fail=true;await page.refreshView();assert.equal(page.drawer.value,false);assert.equal(page.detail.value,null);assert.equal(page.error.value,'列表网络失败');}finally{page.close();}
});
test('刷新列表等待中打开另一个用户，不会把抽屉切回旧用户',async()=>{
 const pending=deferred();const page=workbench(async path=>path.startsWith('/users?')?pending.promise:{id:Number(path.split('/').at(-1)),username:'user'});
 try{page.tab.value='users';await page.inspect({id:4});const refresh=page.refreshView();await Promise.resolve();await page.inspect({id:5});pending.resolve({content:[{id:4},{id:5}],totalElements:2});await refresh;assert.equal(page.detail.value.id,5);}finally{page.close();}
});
test('用户详情慢响应不能回填切换后的管理员会话',async()=>{
 const pending=deferred();const page=workbench(()=>pending.promise);try{page.tab.value='users';const result=page.inspect({id:4});page.switch();pending.resolve({id:4,username:'previous'});await result;assert.equal(page.detail.value,null);assert.equal(page.drawer.value,false);}finally{page.close();}
});
test('用户资料进入履约信用时使用真实用户编号并查询对应账户',async()=>{
 const calls=[];const page=workbench(async path=>{calls.push(path);return{account:{bayesianScore:55},events:{content:[],totalElements:0}};});try{page.tab.value='users';page.openCredit({id:46});await Promise.resolve();await Promise.resolve();assert.equal(page.tab.value,'credit');assert.equal(page.userId.value,'46');assert.ok(calls.some(path=>path.startsWith('/admin/trades/credit?userId=46&')));}finally{page.close();}
});


test('从另一个用户进入信用档案时立即清旧分数，只查询新用户',async()=>{
 const pending=deferred(),calls=[];const page=workbench(path=>{calls.push(path);return pending.promise;});
 try{page.tab.value='users';page.userId.value='9';page.account.value={bayesianScore:99};page.rows.value=[{id:'old-event'}];page.openCredit({id:46});assert.equal(page.account.value,null);assert.deepEqual(page.rows.value,[]);assert.equal(calls.length,1);assert.match(calls[0],/^\/admin\/trades\/credit\?userId=46&/);pending.resolve({account:{bayesianScore:50},events:{content:[],totalElements:0}});await Promise.resolve();await Promise.resolve();assert.equal(page.account.value.bayesianScore,50);}finally{page.close();}
});


test('退款关键词和状态向服务器查询全部记录，翻页保留已提交条件',async()=>{
 const calls=[];const page=workbench(async path=>{calls.push(path);return {content:[{id:33,refundNo:'RFD-later',status:'FAILED'}],totalElements:25};});
 try{page.tab.value='refunds';page.page.value=3;page.query.value=' RFD-later ';page.refundStatus.value='FAILED';await page.searchRefunds();assert.equal(page.page.value,1);let url=new URL(calls.at(-1),'https://local.test');assert.equal(url.pathname,'/admin/refunds');assert.equal(url.searchParams.get('keyword'),'RFD-later');assert.equal(url.searchParams.get('status'),'FAILED');assert.equal(page.total.value,25);
 page.page.value=2;page.query.value='尚未提交的草稿';await page.load();url=new URL(calls.at(-1),'https://local.test');assert.equal(url.searchParams.get('page'),'1');assert.equal(url.searchParams.get('keyword'),'RFD-later');assert.equal(page.filtered.value.length,1);
 }finally{page.close();}
});

test('退款清空条件和管理员切换不会遗留旧筛选或列表',async()=>{
 const calls=[];const page=workbench(async path=>{calls.push(path);return {content:[],totalElements:0};});
 try{page.tab.value='refunds';page.query.value='RFD';page.refundStatus.value='FAILED';await page.searchRefunds();page.query.value='';page.refundStatus.value='';await page.searchRefunds();let url=new URL(calls.at(-1),'https://local.test');assert.equal(url.searchParams.has('keyword'),false);assert.equal(url.searchParams.has('status'),false);page.query.value='RFD';page.refundStatus.value='APPLIED';await page.searchRefunds();page.switch();assert.equal(page.refundKeyword.value,'');assert.equal(page.refundStatus.value,'');assert.deepEqual(page.rows.value,[]);
 }finally{page.close();}
});


test('后台模块地址支持刷新恢复、浏览器返回和未知模块回到概览',async()=>{
 const history=[],browser={location:{hash:'#/users'},history:{pushState(_s,_t,hash){history.push(hash);browser.location.hash=hash;},replaceState(_s,_t,hash){browser.location.hash=hash;}}};
 const p=workbench(async()=>({content:[],totalElements:0}),async()=>{},browser);
 try{p.syncLocation();assert.equal(p.tab.value,'users');p.navigate('refunds');assert.equal(browser.location.hash,'#/refunds');browser.location.hash='#/users';p.syncLocation();assert.equal(p.tab.value,'users');assert.deepEqual(history,['#/refunds']);browser.location.hash='#/missing';p.syncLocation();assert.equal(p.tab.value,'dashboard');assert.equal(browser.location.hash,'#/dashboard');}finally{p.close();}
});
test('模型子页地址可恢复，虚拟订单与实物订单的状态不会混用',()=>{
 const browser={location:{hash:'#/algorithms?section=assistant'},history:{pushState(_s,_t,hash){browser.location.hash=hash;},replaceState(_s,_t,hash){browser.location.hash=hash;}}};const p=workbench(async()=>({content:[],totalElements:0}),async()=>{},browser);
 try{p.syncLocation();assert.equal(p.tab.value,'ai-settings');assert.equal(browser.location.hash,'#/ai-settings');assert.equal(p.locationTarget().section,'assistant');p.chooseAlgorithmSection('model');assert.equal(browser.location.hash,'#/risk-training');p.tab.value='trades';p.tradeType.value='ONLINE';assert.equal(p.rowStatus({goodsType:'VIRTUAL',status:'PAID'}),'待交付');assert.equal(p.rowStatus({deliveryMethod:'VIRTUAL',status:'SHIPPED'}),'待确认交付');assert.equal(p.rowStatus({goodsType:'PHYSICAL',status:'PAID'}),'PAID');}finally{p.close();}
});


test('访问无权限模块时仍加载当前可访问页面并规范地址，避免空白',async()=>{
 const calls=[],browser={location:{hash:'#/community'},history:{replaceState(_s,_t,hash){browser.location.hash=hash;},pushState(_s,_t,hash){browser.location.hash=hash;}}};
 const p=workbench(async path=>{calls.push(path);return{content:[],totalElements:0};},async()=>{},browser,permission=>permission!=='system:post:approve');
 try{p.tab.value='users';p.syncLocation();await Promise.resolve();assert.equal(p.tab.value,'users');assert.equal(browser.location.hash,'#/users');assert.ok(calls.some(path=>path.startsWith('/users?')));assert.equal(calls.some(path=>path.includes('/posts')),false);}finally{p.close();}
});

test('线下预约列表显示真实预约编号，线上交易保持订单号',()=>{const p=workbench(async()=>({}));try{p.tab.value='trades';p.tradeType.value='MEETUP';assert.equal(p.tradeNumber({id:35}),'预约 #35');assert.equal(p.mobileFields({id:35,title:'教材',buyerId:7,sellerId:8}).find(f=>f.label==='交易编号').value,'预约 #35');p.tradeType.value='ONLINE';assert.equal(p.tradeNumber({id:36,orderNo:'ORDER-36'}),'ORDER-36');}finally{p.close();}});


test('预约详情只显示一次商品名称，交易结束后不再提示待交付确认',()=>{
 const p=workbench(async()=>({}));
 try{
  p.tab.value='trades';p.tradeType.value='MEETUP';
  p.detail.value={id:238,title:'黑色针织无袖上衣',goodsTitle:'黑色针织无袖上衣',status:'CANCELLED',buyerConfirmed:false,sellerConfirmed:false};
  assert.deepEqual(p.details.value.filter(([,name])=>name==='商品名称').map(([key])=>key),['title']);
  assert.equal(p.showMeetupConfirmation.value,false);
  for(const status of ['PENDING_SELLER','CANCEL_PENDING','CANCELLED','EXPIRED']){p.detail.value.status=status;assert.equal(p.showMeetupConfirmation.value,false,status);}
  for(const status of ['ACCEPTED','COMPLETED']){p.detail.value.status=status;assert.equal(p.showMeetupConfirmation.value,true,status);}
  p.tradeType.value='ONLINE';assert.equal(p.showMeetupConfirmation.value,false);
  p.detail.value={goodsTitle:'仅关联商品名称'};assert.ok(p.details.value.some(([key])=>key==='goodsTitle'));
 }finally{p.close();}
});

test('交易详情的商品类型通过已有标签显示中文',()=>{
 const labels={PHYSICAL:'实物商品',VIRTUAL:'虚拟商品'},p=workbench(async()=>({}),undefined,undefined,undefined,value=>labels[value]||String(value));
 try{assert.equal(p.fieldText('goodsType','PHYSICAL'),'实物商品');assert.equal(p.fieldText('goodsType','VIRTUAL'),'虚拟商品');assert.equal(p.fieldText('title','PHYSICAL'),'PHYSICAL');}finally{p.close();}
});


test('算法旧地址兼容七个独立页面，刷新和后退保留各自位置',()=>{
 const browser={location:{hash:''},history:{pushState(_s,_t,hash){browser.location.hash=hash;},replaceState(_s,_t,hash){browser.location.hash=hash;}}};const p=workbench(async()=>({}),async()=>{},browser);
 const pages={risk:'risk-reviews',model:'risk-training',external:'delivery-priority',models:'delivery-models',assistant:'ai-settings',rules:'platform-rules',services:'service-settings'};
 try{for(const [section,key] of Object.entries(pages)){browser.location.hash='#/algorithms?section='+section;p.syncLocation();assert.equal(p.tab.value,key);assert.equal(browser.location.hash,'#/'+key);p.syncLocation();assert.equal(p.tab.value,key)}browser.location.hash='#/risk-reviews';p.syncLocation();assert.equal(p.tab.value,'risk-reviews');browser.location.hash='#/algorithms?section=unknown';p.syncLocation();assert.equal(p.tab.value,'risk-reviews')}finally{p.close()}
});
test('独立功能在侧栏仅有一个入口，不再提供算法大杂烩页面',()=>{
 const p=workbench(async()=>({}));try{const keys=p.navGroups.value.flatMap(g=>g.items.map(i=>i.key));assert.equal(keys.length,new Set(keys).size);assert.equal(keys.includes('algorithms'),false);for(const key of ['risk-reviews','risk-training','delivery-priority','delivery-models','ai-settings','platform-rules','service-settings'])assert.equal(keys.filter(k=>k===key).length,1)}finally{p.close()}
});

test('客服设置检索测试与宣传独立地址支持刷新，侧栏入口不重复且仍受管理员限制',()=>{
 const browser={location:{hash:''},history:{pushState(_s,_t,hash){browser.location.hash=hash},replaceState(_s,_t,hash){browser.location.hash=hash}}};const p=workbench(async()=>({}),async()=>{},browser);try{p.session.value={userInfo:{id:1,roles:['ADMIN']}};for(const key of ['support','support-settings','knowledge','knowledge-search','presentation','promotions']){browser.location.hash='#/'+key;p.syncLocation();assert.equal(p.tab.value,key);p.syncLocation();assert.equal(p.tab.value,key);assert.equal(p.navGroups.value.flatMap(x=>x.items).filter(x=>x.key===p.navigationKey.value).length,1);assert.ok(p.areaPages.value.some(x=>x.key===key))}p.session.value={userInfo:{id:2,roles:['STUDENT']}};for(const key of ['support-settings','knowledge-search','promotions']){assert.equal(p.navigate(key),undefined);assert.ok(!p.navGroups.value.flatMap(x=>x.items).some(x=>x.key===key))}}finally{p.close()}
})


test('交易详情按权限关联退款、争议和双方信用，返回时恢复筛选并重新读取原详情',async()=>{
 const calls=[]
 const p=workbench(async path=>{calls.push(path);return {content:[],totalElements:0}},undefined,undefined,perm=>perm==='system:order:view',String,true)
 try{
  p.navigate('trades',true,{page:2,keyword:'检索词',status:'SHIPPED'})
  p.detail.value={id:12,orderNo:'ABC-123',cases:[{id:89}],buyerId:2,sellerId:3}
  assert.deepEqual(p.relatedLinks.value.map(link=>link.name),['查退款','买家信用','卖家信用'])
  p.openRelated(p.relatedLinks.value[0])
  assert.equal(p.tab.value,'refunds')
  assert.equal(p.refundKeyword.value,'ABC-123')
  assert.equal(new URL(calls.at(-1),'https://local.test').searchParams.get('keyword'),'ABC-123')
  p.returnToSource()
  assert.equal(p.page.value,2);assert.equal(p.query.value,'检索词');assert.equal(p.tradeStatus.value,'SHIPPED')
  assert.equal(calls.at(-1),'/admin/trades/ONLINE/12')
  p.detail.value={id:12,orderNo:'ABC-123',paymentStarted:true,trackingNumber:'LOG-1'}
  assert.deepEqual(p.relatedLinks.value.map(link=>link.name),['查支付','查退款'])
  p.openRelated(p.relatedLinks.value[0])
  assert.equal(p.tab.value,'payments')
  p.navigate('trades',true,{type:'MEETUP'})
  p.detail.value={id:67,buyerId:2}
  assert.deepEqual(p.relatedLinks.value.map(link=>link.name),['买家信用'])
 }finally{p.close()}
})

test('交付子页面独立保留地址并高亮主入口，权限不被子地址绕过',()=>{
 const browser={location:{hash:''},history:{pushState(_s,_t,hash){browser.location.hash=hash},replaceState(_s,_t,hash){browser.location.hash=hash}}};const p=workbench(async()=>({}),async()=>{},browser)
 try{for(const key of ['delivery-import','delivery-report','delivery-check']){browser.location.hash='#/'+key;p.syncLocation();assert.equal(p.tab.value,key);assert.equal(browser.location.hash,'#/'+key);assert.equal(p.navigationKey.value,key==='delivery-check'?'delivery-priority':'delivery-models');assert.ok(!p.navGroups.value.flatMap(g=>g.items).some(item=>item.key===key))}}finally{p.close()}
 const denied=workbench(async()=>({}),async()=>{},browser,()=>false)
 try{for(const key of ['delivery-import','delivery-report','delivery-check'])assert.equal(denied.navigate(key),undefined)}finally{denied.close()}
})


test('AI配置子页支持直接刷新与返回，导航仍高亮AI接入，链接识别单独受配置权限保护',()=>{
 const browser={location:{hash:'#/ai-configuration'},history:{pushState(_s,_t,hash){browser.location.hash=hash},replaceState(_s,_t,hash){browser.location.hash=hash}}};const p=workbench(async()=>({}),async()=>{},browser)
 try{p.syncLocation();assert.equal(p.tab.value,'ai-configuration');assert.equal(p.navigationKey.value,'ai-settings');assert.equal(p.navGroups.value.flatMap(g=>g.items).some(item=>item.key==='ai-configuration'),false);p.chooseAlgorithmSection('links');assert.equal(p.tab.value,'link-safety-model');browser.location.hash='#/risk-training';p.syncLocation();assert.equal(p.tab.value,'risk-training')}finally{p.close()}
 const denied=workbench(async()=>({}),async()=>{},browser,()=>false);try{assert.equal(denied.navigate('ai-configuration'),undefined);assert.equal(denied.navigate('link-safety-model'),undefined)}finally{denied.close()}
})

test('线上申诉改判后的详情明确原裁决已撤销，保留原结果作为历史',()=>{
 const p=workbench(async()=>({}),undefined,undefined,undefined,value=>({UPHELD:'投诉成立'}[value]||value));
 try{p.detail.value={status:'COMPLETED',appealStatus:'OVERTURNED',decision:'UPHELD'};assert.equal(p.fieldText('decision','UPHELD'),'已撤销（原裁决：投诉成立）');assert.equal(p.detail.value.decision,'UPHELD');p.detail.value={status:'COMPLETED',decision:'UPHELD'};assert.equal(p.fieldText('decision','UPHELD'),'投诉成立');}finally{p.close();}
});


test('pending and uncertain channel refunds expose the correct original-request actions',()=>{
 const p=workbench(async()=>({}));
 try{p.tab.value='refunds';for(const status of ['APPLIED','APPROVED','FAILED','PROCESSING']){p.detail.value={status};assert.equal(p.canApproveRefund.value,true,status);assert.equal(p.canRejectRefund.value,status==='APPLIED',status);}for(const status of ['REFUNDED','REJECTED','CANCELLED']){p.detail.value={status};assert.equal(p.canApproveRefund.value,false,status);assert.equal(p.canRejectRefund.value,false,status);}p.detail.value={status:'APPLIED',disputeId:1};assert.equal(p.canRejectRefund.value,false);}finally{p.close();}
});

test('uncertain arbitration failure stays visible with original request values and no automatic replay',async()=>{
 let posts=0;const p=workbench(async(path,method)=>{if(method==='POST'){posts++;throw Error('渠道结果待核对，请保留原退款单');}return path.includes('?')?{content:[],totalElements:0}:{id:6,status:'ARBITRATING'};});
 try{p.tab.value='disputes';p.begin('arbitrate',{id:6,amount:2.35,initiatorId:19,respondentId:18});p.form.result='FULL_REFUND';p.form.reason='受控退款尚待渠道核对，必须保留原请求号并且不可自动重发';await p.submitAction();assert.equal(posts,1);assert.equal(p.action.value,'arbitrate');assert.match(p.actionError.value,/原退款单/);assert.equal(p.form.refundAmount,2.35);p.begin('appeal',{id:7});assert.equal(p.actionError.value,'');}finally{p.close();}
});


test('credit titles accept both deployed and shared DTO fields without blank goods cells',()=>{
 const p=workbench(async()=>({}));try{assert.equal(p.creditTitle({id:1,title:'云端商品'}),'云端商品');assert.equal(p.creditTitle({id:2,goodsTitle:'共享商品'}),'共享商品');assert.equal(p.creditTitle({id:3}),'交易记录 #3');}finally{p.close()}
});
test('evidence-only credit lists hide the empty score column while zero-valued snapshots remain visible',()=>{
 const p=workbench(async()=>({}));try{p.tab.value='credit';p.rows.value=[{id:1,eventType:'BREACH',evidenceDelta:0,status:'REVOKED'}];assert.equal(p.hasScoreSnapshots.value,false);p.rows.value.push({id:2,scoreBefore:0,scoreAfter:5});assert.equal(p.hasScoreSnapshots.value,true);p.rows.value=[{id:3,scoreBefore:null,scoreAfter:null}];assert.equal(p.hasScoreSnapshots.value,false);}finally{p.close()}
});

function navigationBrowser(hash=''){
 const b={location:{hash},history:{pushState(_s,_t,url){b.location.hash=url},replaceState(_s,_t,url){b.location.hash=url}}};
 return b;
}
test('交易入口默认线上，切换预约清空旧订单并按状态查询，历史导航只加载一次',async()=>{
 const calls=[],b=navigationBrowser(),p=workbench(async path=>{calls.push(path);return {content:[{id:1}],totalElements:1}},undefined,b);
 try{
  p.navigate('trades');await Promise.resolve();assert.match(calls[0],/type=ONLINE/);
  p.query.value='遗留查询';p.drawer.value=true;p.changeTradeType('MEETUP');
  assert.equal(p.query.value,'');assert.equal(p.drawer.value,false);assert.deepEqual(p.rows.value,[]);
  await Promise.resolve();p.changeTradeStatus('ACCEPTED');await Promise.resolve();
  assert.match(calls[2],/type=MEETUP.*status=AWAITING_MEETUP/);
  const previous=b.location.hash;p.navigate('dashboard');b.location.hash=previous;p.syncLocation();
  assert.equal(calls.length,4);assert.equal(p.tradeType.value,'MEETUP');assert.equal(p.tradeStatus.value,'AWAITING_MEETUP');
  p.changeTradeType('ONLINE');assert.equal(p.tradeStatus.value,'');assert.doesNotMatch(calls.at(-1),/status=/);
 }finally{p.close()}
});
test('信用查询不展示旧用户或迟到的响应，刷新保留已确认用户',async()=>{
 const b=navigationBrowser(),pending=deferred(),calls=[];
 const p=workbench(async path=>{calls.push(path);return path.includes('userId=12&')?pending.promise:{account:{id:35},events:{content:[],totalElements:0}}},undefined,b);
 try{
  p.openCredit({id:12});p.editCredit('35');pending.resolve({account:{id:12},events:{content:[{id:21}],totalElements:1}});await new Promise(r=>setTimeout(r,0));
  assert.equal(p.account.value,null);assert.deepEqual(p.rows.value,[]);assert.equal(p.loading.value,false);
  await p.searchCredit();assert.equal(p.account.value.id,35);assert.equal(b.location.hash,'#/credit?userId=35');
  p.syncLocation();assert.match(calls.at(-1),/userId=35&/);
  p.editCredit('0');await p.searchCredit();assert.equal(p.account.value,null);assert.match(p.error.value,/用户编号/);
 }finally{p.close()}
});
test('侧栏分组随页面定位，清除搜索后恢复当前页面分组',()=>{
 const p=workbench(async()=>({content:[],totalElements:0}));
 try{
  p.navigate('trades');assert.ok(p.groupOpen('商品与交易'));p.toggleGroup('模型管理');
  assert.ok(p.groupOpen('模型管理'));assert.equal(p.groupOpen('商品与交易'),false);
  p.menuSearch.value='交易';p.menuSearch.value='';assert.ok(p.groupOpen('商品与交易'));
  p.navigate('risk-training');assert.ok(p.groupOpen('模型管理'));assert.equal(p.groupOpen('商品与交易'),false);
 }finally{p.close()}
});

test('按前台名称检索不改变所在分组，仅唯一结果可直接打开，遵守菜单权限',()=>{
 const p=workbench(async()=>({}),async()=>{},{location:{hash:''},history:{pushState(){}}})
 try{
  p.session.value={userInfo:{roles:['ADMIN']}}
  p.tab.value='trades'
  p.menuSearch.value='首页'
  assert.equal(p.currentGroup.value,'商品与交易')
  p.openSearchHit()
  assert.equal(p.tab.value,'trades')
  p.menuSearch.value=' 轮播 '
  p.openSearchHit()
  assert.equal(p.tab.value,'promotions')
  assert.equal(p.currentGroup.value,'前台内容')
  assert.equal(p.menuSearch.value,'')
  p.menuSearch.value='校园视频'
  assert.deepEqual(p.navGroups.value.flatMap(g=>g.items.map(i=>i.key)),['community'])
  p.session.value={userInfo:{roles:['STUDENT']}}
  p.menuSearch.value='轮播'
  assert.equal(p.navGroups.value.flatMap(g=>g.items).length,0)
 }finally{p.close()}
})

test('云端加载权限后依照可用菜单选择落点，拒绝无权访问的直达地址',async()=>{
 const p=workbench(async()=>({}),async()=>{},undefined,key=>key==='system:order:view',String,true)
 try{
  p.tab.value='dashboard'
  p.menuSearch.value='校园视频'
  await p.initAccess()
  assert.equal(p.accessError.value,'')
  assert.equal(p.tab.value,'trades')
  p.menuSearch.value=''
  assert.ok(!p.navGroups.value.flatMap(g=>g.items).some(t=>['dashboard','users','promotions','community'].includes(t.key)))
  assert.equal(p.navigate('users'),undefined)
  assert.equal(p.tab.value,'trades')
 }finally{p.close()}
})

test('预约按两端实际状态查询，协商取消时不提示交付，单方确认后展示双方进度',async()=>{
 const calls=[],p=workbench(async path=>{calls.push(path);return {content:[],totalElements:0}},undefined,navigationBrowser())
 try{
  p.changeTradeType('MEETUP')
  for(const status of ['AWAITING_MEETUP','PARTIALLY_CONFIRMED']){
   p.changeTradeStatus(status)
   await Promise.resolve()
   assert.ok(calls.at(-1).includes('status='+status))
   p.detail.value={status}
   assert.ok(p.showMeetupConfirmation.value)
  }
  p.detail.value={status:'AWAITING_MEETUP',cancelRequesterId:5}
  assert.equal(p.showMeetupConfirmation.value,false)
  assert.equal(p.rowStatus(p.detail.value),'CANCEL_PENDING')
  p.changeTradeType('ONLINE')
  p.changeTradeStatus('REVIEWED')
  assert.match(calls.at(-1),/type=ONLINE.*status=REVIEWED/)
 }finally{p.close()}
})

test('退款审批核对原单金额与订单号，详情显示实际渠道回执',()=>{
 const p=workbench(async()=>({}))
 try{
  p.tab.value='refunds'
  const refund={status:'APPLIED',orderNo:'ORD-1',refundNo:'REF-1',amount:20,refundAmount:0.02}
  p.detail.value=refund
  p.begin('refundApprove',refund)
  assert.equal(p.refundSummary.value,'订单 ORD-1 · 原路退款 0.02')
  p.detail.value={...refund,status:'REFUNDED',channelVerified:true,refundedAt:'2026-12-15'}
  assert.ok(p.details.value.some(([k])=>k==='channelVerified'))
  assert.equal(p.fieldText('channelVerified',true),'已核验')
  assert.equal(p.fieldText('channelVerified',false),'未核验')
  assert.ok(p.details.value.some(([k])=>k==='refundedAt'))
  p.begin('refundApprove',{amount:9,orderNo:'ORD-2'})
  assert.equal(p.refundSummary.value,'订单 ORD-2 · 原路退款 9')
 }finally{p.close()}
})

test('从详情认领后自动刷新同一纠纷，展示可仲裁状态',async()=>{
 let claimed=false
 const page=workbench(async path=>{
  if(path.endsWith('/claim')){claimed=true;return}
  const row={id:6,status:claimed?'ARBITRATING':'PENDING_ARBITRATION'}
  return path.includes('?')?{content:[row],totalElements:1}:row
 })
 try{page.tab.value='disputes';await page.inspect({id:6});await page.claim(page.detail.value);assert.equal(page.detail.value.status,'ARBITRATING')}finally{page.close()}
})
test('仲裁不能把全款当成部分退款，按分校验，切换结果清除旧值',()=>{
 const p=workbench(async()=>{})
 try{
  p.begin('arbitrate',{id:6,amount:0.02});p.form.reason='受控场景核对退款上限和每次切换仲裁类型的默认金额'
  p.changeRefundResult('PARTIAL_REFUND');assert.equal(p.form.refundAmount,undefined)
  for(const value of [.02,.001,0,.03]){p.form.refundAmount=value;assert.equal(p.actionValid.value,false)}
  p.form.refundAmount=.01;assert.equal(p.actionValid.value,true)
  p.form.result='FULL_REFUND';assert.equal(p.actionValid.value,false)
  p.changeRefundResult('FULL_REFUND');assert.equal(p.form.refundAmount,.02);assert.equal(p.actionValid.value,true)
  p.begin('arbitrate',{id:7,amount:0.01});p.form.reason='最低金额的一分订单不允许选择部分退款，只能全额退款';p.form.result='PARTIAL_REFUND';assert.equal(p.actionValid.value,false)
 }finally{p.close()}
})

test('仲裁入口仅向当前认领人开放，切换管理员不保留操作权限',()=>{
 const page=workbench(async()=>{})
 try{
  const row={status:'ARBITRATING',arbitratorId:1}
  assert.equal(page.canArbitrate(row),true)
  assert.equal(page.canArbitrate({...row,status:'COMPLETED'}),false)
  assert.equal(page.canArbitrate({status:'ARBITRATING'}),false)
  page.switch('4');assert.equal(page.canArbitrate(row),false)
 }finally{page.close()}
})

test('退款超时刷新详情并撤下旧确认框，必须从原单再次核对',async()=>{
 const row={id:7,status:'APPLIED',orderNo:'ORD-7',refundNo:'REF-7',refundAmount:0.02}
 let sends=0
 const p=workbench(async(path,method)=>{
  if(method==='PUT'){sends++;throw Error('渠道待核对')}
  const updated={...row,status:'PROCESSING'}
  return path.includes('?')?{content:[updated],totalElements:1}:updated
 })
 try{
  p.tab.value='refunds';p.drawer.value=true;p.detail.value=row
  p.begin('refundApprove',p.detail.value)
  await p.submitAction()
  assert.equal(p.action.value,'')
  assert.equal(p.detail.value.status,'PROCESSING')
  assert.equal(p.detail.value.refundNo,'REF-7')
  assert.equal(sends,1)
 }finally{p.close()}
})

test('云端退款先只查回执，明确确认后才允许按原单重试',async()=>{
 const calls=[]
 const row={id:7,status:'PROCESSING',orderNo:'ORD-7',refundNo:'REF-7',refundAmount:0.02,revision:3}
 const p=workbench(async(path,method,body)=>{
  if(method==='PUT'){
   calls.push(body)
   return calls.length===1?{status:'PROCESSING',retryAllowed:true,revision:3}:{status:'REFUNDED'}
  }
  return {content:[],totalElements:0}
 },undefined,undefined,undefined,undefined,true)
 try{
  p.tab.value='refunds'
  p.begin('refundApprove',row)
  assert.equal(p.confirmLabel.value,'仅核对结果')
  await p.submitAction()
  assert.deepEqual(calls,[{operation:'check'}])
  assert.equal(p.confirmLabel.value,'确认按原单重试')
  await p.submitAction()
  assert.deepEqual(calls[1],{operation:'retry',revision:3})
  p.begin('refundApprove',{...row,refundNo:'REF-8'})
  assert.equal(p.confirmLabel.value,'仅核对结果')
 }finally{p.close()}
})
test('等待渠道回执时不会重复退款或提示已完成',async()=>{
 const calls=[]
 const p=workbench(async(path,method,body)=>{
  if(method==='PUT'){calls.push(body);return {status:'PROCESSING',retryAllowed:false,revision:4}}
  return {content:[],totalElements:0}
 },undefined,undefined,undefined,undefined,true)
 try{
  p.tab.value='refunds'
  p.begin('refundApprove',{status:'PROCESSING',refundNo:'REF-7'})
  await p.submitAction()
  assert.deepEqual(calls,[{operation:'check'}])
  assert.equal(p.action.value,'')
  assert.ok(p.messages.some(m=>m.includes('回执')))
  assert.ok(!p.messages.includes('处理结果已保存'))
 }finally{p.close()}
})

test('退款列表按本次退款额展示，切到交易列表仍显示订单总额',()=>{
 const p=workbench(async()=>({}))
 const row={orderNo:'ORD-1',amount:20,refundAmount:0.02}
 try{
  p.tab.value='refunds'
  assert.equal(p.mobileFields(row).find(f=>f.label==='退款金额').value,'0.02')
  p.tab.value='trades'
  assert.equal(p.mobileFields(row).find(f=>f.label==='金额').value,'20')
 }finally{p.close()}
})

test('操作确认框显示退款、用户和审核目标，并校验封禁期限',async()=>{
 const {compile,h,createSSRApp,proxyRefs}=await import('vue')
 const {renderToString}=await import('vue/server-renderer')
 const {ElAlert,ElButton,ElForm,ElFormItem,ElInput,ElInputNumber,ElSelect,ElOption}=await import('element-plus')
 const template=parse(readFileSync(new URL('../src/App.vue',import.meta.url),'utf8')).descriptor.template.content
 const start=template.indexOf('<el-dialog :model-value="!!action"')
 assert.ok(start>=0)
 const render=compile(template.slice(start,template.indexOf('</el-dialog>',start)+12))
 const p=workbench(async()=>({}))
 async function markup(status,kind='refundApprove',row={status,orderNo:'ORD-7',refundNo:'REF-7',amount:20,refundAmount:0.02}){
  p.begin(kind,row)
  const app=createSSRApp({setup:()=>proxyRefs(p),render})
  // Render the actual action slots inline without a browser teleport target.
  app.component('ElDialog',{inheritAttrs:false,props:['title'],setup:(props,{slots})=>()=>h('section',[props.title,slots.default(),slots.footer()])})
  for(const component of [ElAlert,ElButton,ElForm,ElFormItem,ElInput,ElInputNumber,ElSelect,ElOption])app.component(component.name,component)
  return renderToString(app)
 }
 try{
  p.tab.value='refunds'
  const first=await markup('APPLIED')
  assert.match(first,/审批并执行退款/)
  assert.match(first,/确认提交/)
  const pending=await markup('PROCESSING')
  assert.match(pending,/核对原退款单/)
  assert.match(pending,/按原单核对并重试/)
  assert.doesNotMatch(pending,/确认提交/)
  for(const html of [first,pending]){
   assert.match(html,/订单 ORD-7 · 原路退款 0\.02/)
   assert.match(html,/退款单 REF-7/)
  }
  p.tab.value='users'
  const user={id:4,username:'audit_other'}
  for(const kind of ['unban','ban']){
   const html=await markup(null,kind,user)
   assert.match(html,/audit_other/)
   assert.match(html,/#4/)
   assert.match(html,kind==='ban'?/确认封禁/:/确认解封/)
  }
  p.form.reason='已核实的违规事实'
  for(const days of [null,undefined,'',-1,1.2,3651]){p.form.days=days;assert.equal(p.actionValid.value,false)}
  for(const days of [0,1,3650]){p.form.days=days;assert.equal(p.actionValid.value,true)}
  p.form.reason='禁'.repeat(201)
  assert.equal(p.actionValid.value,false)
  p.tab.value='goods'
  assert.match(await markup(null,'approveGoods',{id:21,title:'待审课本'}),/待审课本/)
 }finally{p.close()}
})

test('交易列表按实际金额与预约编号展示，零元与部分退款分别处理',()=>{
 const p=workbench(async()=>({}))
 try{
  p.tab.value='trades';p.tradeType.value='MEETUP'
  assert.equal(p.tradeNumber({id:9,tradeNo:'MEET-9'}),'MEET-9')
  assert.equal(p.listAmount({actualAmount:0,price:9}),0)
  assert.equal(p.listAmount({actualAmount:12}),12)
  p.tab.value='refunds';assert.equal(p.listAmount({refundAmount:2,actualAmount:12}),2)
 }finally{p.close()}
})
test('最后一页记录移除后自动读取最后有效页',async()=>{
 const p=workbench(async url=>({totalElements:20,content:url.includes('page=0')?[{id:1}]:[]}))
 try{p.tab.value='users';p.page.value=2;await p.load();assert.equal(p.page.value,1);assert.equal(p.rows.value[0].id,1)}finally{p.close()}
})

test('云端跨页搜索按提交值翻页，清除及切换页面不会携带上次查询',async()=>{
 const calls=[],p=workbench(async path=>{calls.push(new URL(path,'https://local.test'));return {content:[{id:120}],totalElements:25}},undefined,undefined,undefined,undefined,true)
 try{
  p.tab.value='meetups';p.page.value=2;p.query.value=' 预约 & #110 '
  await p.searchRecords()
  assert.equal(calls.at(-1).searchParams.get('page'),'0')
  assert.equal(calls.at(-1).searchParams.get('keyword'),'预约 & #110')
  p.page.value=2;p.query.value='未提交';await p.load()
  assert.equal(calls.at(-1).searchParams.get('keyword'),'预约 & #110')
  assert.equal(p.filtered.value.length,1)
  await p.resetSearch()
  assert.equal(calls.at(-1).searchParams.has('keyword'),false)
  p.query.value='110';await p.searchRecords();p.navigate('disputes',false)
  assert.equal(calls.at(-1).searchParams.has('keyword'),false)
 }finally{p.close()}
})

test('原单重试失败保留原因，下一步只能重新查单',async()=>{
 const calls=[]
 const p=workbench(async(path,method,body)=>{
  if(method==='PUT'){
   calls.push(body.operation)
   if(body.operation==='retry')throw new Error('渠道超时')
   return {status:'PROCESSING',retryAllowed:true,revision:3}
  }
  return {content:[],totalElements:0}
 },undefined,undefined,undefined,undefined,true)
 try{
  p.tab.value='refunds'
  p.begin('refundApprove',{status:'PROCESSING',refundNo:'REF-7'})
  await p.submitAction();await p.submitAction()
  assert.equal(p.action.value,'refundApprove')
  assert.equal(p.actionError.value,'渠道超时')
  assert.equal(p.confirmLabel.value,'仅核对结果')
  await p.submitAction()
  assert.deepEqual(calls,['check','retry','check'])
 }finally{p.close()}
})

test('订单状态与关键词组合筛选，重置后两项同时清空',async()=>{
 const calls=[],p=workbench(async path=>{calls.push(path);return{content:[],totalElements:0}},undefined,undefined,()=>true,String,true)
 try{
  p.navigate('trades');p.query.value=' ORD123 ';await p.searchRecords()
  p.changeTradeStatus('PAID')
  assert.match(calls.at(-1),/status=PAID/)
  assert.match(calls.at(-1),/keyword=ORD123/)
  assert.equal(p.query.value.trim(),'ORD123')
  await p.resetSearch()
  assert.doesNotMatch(calls.at(-1),/keyword=|status=/)
 }finally{p.close()}
})
test('快速重复刷新只启动一次查询，切到其他页面后旧刷新不能影响新页面',async()=>{
 const waiting=deferred(),calls=[],p=workbench(path=>{calls.push(path);return waiting.promise})
 try{
  p.tab.value='users'
  const a=p.refreshView(),b=p.refreshView()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls.length,1)
  p.navigate('refunds');waiting.resolve({content:[],totalElements:0})
  await Promise.all([a,b]);assert.equal(p.tab.value,'refunds')
 }finally{p.close()}
})

test('跨模块返回恢复已提交的筛选和页码，重新读取数据且退出后不留记录',async()=>{
 const b=navigationBrowser(),calls=[]
 const p=workbench(async url=>{calls.push(url);return {content:[{id:calls.length}],totalElements:61}},undefined,b,()=>true,String,true)
 try{
  p.accessReady.value=true
  p.navigate('users')
  p.query.value='student';p.userStatus.value='ACTIVE';await p.searchUsers()
  p.page.value=2;p.query.value='未提交'
  p.navigate('dashboard')
  assert.ok(!b.location.hash.includes('student'))
  const entry=p.recentPages.value.find(e=>e.key==='users')
  p.reopen(entry.key,entry.options)
  await Promise.resolve()
  assert.equal(p.page.value,2)
  assert.equal(p.query.value,'student')
  assert.equal(p.userStatus.value,'ACTIVE')
  assert.match(calls.at(-1),/page=1.*keyword=student.*status=ACTIVE/)
  assert.ok(!b.location.hash.includes('student'))
  assert.equal(p.rows.value[0].id,calls.length)
  p.switch()
  assert.deepEqual(p.recentPages.value,[])
 }finally{p.close()}
})
test('刷新撤销用户权限时释放列表和最近访问，并切换到可用功能',async()=>{
 let users=true
 const p=workbench(async()=>({content:[{id:2}],totalElements:1}),undefined,navigationBrowser(),k=>k==='system:order:view'||users&&k==='system:user:view',String,true)
 try{
  p.accessReady.value=true;p.navigate('users');p.navigate('refunds');p.navigate('users')
  await Promise.resolve()
  users=false;await p.initAccess()
  assert.equal(p.tab.value,'trades')
  assert.deepEqual(p.rows.value,[])
  assert.equal(p.recentPages.value.some(e=>e.key==='users'),false)
  p.navigate('users');assert.equal(p.tab.value,'trades')
 }finally{p.close()}
})
