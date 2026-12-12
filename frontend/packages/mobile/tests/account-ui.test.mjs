import {consumeTabContext,queueTabContext} from '../src/lib/tab-context.mjs';
import {openDesktopPage} from '../src/lib/desktop-context.mjs';
import {queueCommunityMode,consumeCommunityMode} from '../src/lib/community.mjs';
import {syncDesktopFilters} from '../src/lib/desktop-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createPageSession, pageAccount } from '../src/lib/page-session.mjs';
import { createSessionRequest } from '../src/lib/session-request.mjs';
import { createFavoriteReads } from '../src/lib/favorite-reads.mjs';
import { usePagedList, pageInfo, mergeRows } from '../src/lib/paged-list.mjs';
import * as creditHelpers from '../src/lib/credit.mjs';
import * as meetupLocationHelpers from '../src/lib/meetup-location.mjs';
const require=createRequire(import.meta.url);
const vue=require('vue');
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return{promise,resolve};};
const stripImports=source=>source.replace(/^import\s.*?from\s*['"][^'"]+['"];?\s*$/gm,'');
function page(path, bindings, exposed){
  const source=fs.readFileSync(new URL('../src/pages/'+path,import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const auth=vue.reactive({accessToken:'a',user:{id:1}});
  const hooks={};
  const result=vm.runInNewContext(stripImports(source)+'\n;({'+exposed+'})',{
    preparePage:()=>{},openDesktopPage,consumeTabContext,queueCommunityMode,syncDesktopFilters,...vue,...creditHelpers,...meetupLocationHelpers,auth,createPageSession,pageAccount,usePagedList,pageInfo,mergeRows,onBeforeUnmount:fn=>hooks.unmount=fn,query:params=>'?'+new URLSearchParams(Object.entries(params).filter(([,v])=>v!=='')).toString(),
    onShow:fn=>hooks.show=fn,onPullDownRefresh:fn=>hooks.pull=fn,onHide:fn=>hooks.hide=fn,onLoad:fn=>hooks.load=fn,
    go:()=>{},money:()=>'',media:v=>v,time:v=>v,statusText:v=>v,notify:()=>{},
    clearAuth:()=>{auth.accessToken='';auth.user=null;},requireAuth:()=>!!auth.accessToken,
    uni:{pageScrollTo:()=>{}},confirm:()=>Promise.resolve(true),...bindings
  });
  return {auth,hooks,...result};
}
test('个人主页资料与信用独立读取，商品展示复用发布组件',async()=>{
  const calls=[];
  const h=page('mine/index.vue',{request:path=>{calls.push(path);return Promise.reject(new Error('temporary failure'));}},'load,profileError,creditError,loading');
  await h.load();
  assert.equal(h.profileError.value,'temporary failure');assert.equal(h.creditError.value,'temporary failure');assert.equal(h.loading.value,false);
  assert.deepEqual(calls,['/users/profile','/credit/my']);
  const source=fs.readFileSync(new URL('../src/pages/mine/index.vue',import.meta.url),'utf8');assert.match(source,/<MyPublicationsPanel\b[^>]*showcase/);
});

test('我的发布入口在资料加载失败时仍可打开，访客先登录',async()=>{
  const routes=[];
  const h=page('mine/index.vue',{uni:{navigateTo:options=>routes.push(options.url)},request:()=>Promise.reject(new Error('资料暂未同步'))},'load,openPublications');
  await h.hooks.show();h.openPublications();
  assert.deepEqual(routes,['/pages/mine/publications']);
  h.auth.accessToken='';h.auth.user=null;h.openPublications();
  assert.deepEqual(routes,['/pages/mine/publications','/pages/auth/index?redirect=%2Fpages%2Fmine%2Fpublications']);
});

test('个人中心刷新某项失败时清空对应旧数据，保留另一项的新结果',async()=>{
 for(const failedPath of ['/users/profile','/credit/my']){
  let refreshing=false;
  const h=page('mine/index.vue',{request:async path=>{
   if(refreshing&&path===failedPath)throw Error('本次读取失败');
   return path==='/users/profile'?{username:refreshing?'current':'previous'}:{creditScore:refreshing?81:70};
  }},'load,profile,credit,profileError,creditError,creditScoreText,loading');
  await h.load();assert.equal(h.profile.value.username,'previous');assert.equal(h.creditScoreText.value,'70.00');
  refreshing=true;await h.load();
  if(failedPath==='/users/profile'){
   assert.equal(Object.keys(h.profile.value).length,0);assert.equal(h.profileError.value,'本次读取失败');
   assert.equal(h.creditScoreText.value,'81.00');assert.equal(h.creditError.value,'');
  }else{
   assert.equal(h.credit.value,null);assert.equal(h.creditScoreText.value,'');assert.equal(h.creditError.value,'本次读取失败');
   assert.equal(h.profile.value.username,'current');assert.equal(h.profileError.value,'');
  }
  assert.equal(h.loading.value,false);
 }
});

test('个人资料返回空值、数组或非对象时显示错误并清空旧资料',async()=>{
 for(const invalid of [null,undefined,[],['unexpected'],'unexpected',42,true]){
  let response={username:'previous',avatar:'/old-avatar.jpg'};
  const h=page('mine/index.vue',{request:async path=>path==='/users/profile'?response:{creditScore:50}},'load,profile,profileError,creditScoreText,loading');
  await h.load();response=invalid;await h.load();
  assert.equal(Object.keys(h.profile.value).length,0);assert.ok(h.profileError.value);
  assert.equal(h.creditScoreText.value,'50.00');assert.equal(h.loading.value,false);
 }
});

test('信用接口缺少有效分数时清空旧信用并提示错误，不显示虚假的零分',async()=>{
 for(const invalid of [null,[],{}, {creditScore:''},{creditScore:'not-a-score'},{creditScore:-1},{creditScore:101},{creditScore:Infinity},{creditScore:false}]){
  let response={creditScore:80};
  const h=page('mine/index.vue',{request:async path=>path==='/users/profile'?{username:'current'}:response},'load,credit,creditError,creditScoreText,profile,loading');
  await h.load();assert.equal(h.creditScoreText.value,'80.00');response=invalid;await h.load();
  assert.equal(h.credit.value,null);assert.equal(h.creditScoreText.value,'');assert.ok(h.creditError.value);
  assert.equal(h.profile.value.username,'current');assert.equal(h.loading.value,false);
 }
});

test('个人中心信用分只格式化有限的0至100分，真实零分与缺失值有区分',()=>{
 const h=page('mine/index.vue',{request:async()=>({})},'credit,creditScoreText');
 for(const value of [null,undefined,'','  ','NaN','Infinity',NaN,Infinity,-Infinity,-0.1,100.1,true,false,{},[]]){
  h.credit.value={creditScore:value};assert.equal(h.creditScoreText.value,'',String(value));
 }
 for(const [value,expected] of [[0,'0.00'],['0','0.00'],[50,'50.00'],['85.25','85.25'],[65.66,'65.66'],[100,'100.00']]){
  h.credit.value={creditScore:value};assert.equal(h.creditScoreText.value,expected);
 }
 h.credit.value={bayesianScore:62.5,creditScore:90};assert.equal(h.creditScoreText.value,'62.50');
 h.credit.value={bayesianScore:null,creditScore:77};assert.equal(h.creditScoreText.value,'77.00');
});

test('头像地址变化同步清除失败状态，新头像可重新加载',()=>{
 const h=page('mine/index.vue',{request:async()=>({})},'profile,avatarSource,avatarFailed');
 h.profile.value={avatar:'/first-avatar.jpg'};assert.equal(h.avatarSource.value,'/first-avatar.jpg');
 h.avatarFailed.value=true;h.profile.value={avatar:'/second-avatar.jpg'};
 assert.equal(h.avatarSource.value,'/second-avatar.jpg');assert.equal(h.avatarFailed.value,false);
 h.avatarFailed.value=true;h.profile.value={};assert.equal(h.avatarFailed.value,false);
});

test('退出登录在确认期间锁定重复点击，取消后允许重试',async()=>{
 const modal=deferred();let confirms=0;
 const h=page('mine/index.vue',{request:async()=>({}),confirm:()=>{confirms++;return modal.promise;}},'logout,logoutBusy');
 const first=h.logout();assert.equal(h.logoutBusy.value,true);
 await h.logout();assert.equal(confirms,1);
 modal.resolve(false);await first;assert.equal(h.logoutBusy.value,false);assert.equal(h.auth.accessToken,'a');
 await h.logout();assert.equal(confirms,2);assert.equal(h.logoutBusy.value,false);assert.equal(h.auth.accessToken,'a');
});

test('退出确认成功后清空当前账号的资料与信用',async()=>{
 const h=page('mine/index.vue',{request:async path=>path==='/users/profile'?{username:'current'}:{creditScore:80}},'load,logout,logoutBusy,profile,credit,creditScoreText');
 await h.load();await h.logout();
 assert.equal(h.auth.accessToken,'');assert.equal(h.auth.user,null);assert.equal(Object.keys(h.profile.value).length,0);
 assert.equal(h.credit.value,null);assert.equal(h.creditScoreText.value,'');assert.equal(h.logoutBusy.value,false);
});

test('退出确认弹窗期间换账号，旧确认结果不能退出新账号',async()=>{
 const modal=deferred();
 const h=page('mine/index.vue',{request:async()=>({}),confirm:()=>modal.promise},'logout,logoutBusy');
 const first=h.logout();h.auth.accessToken='new-token';h.auth.user={id:2};
 modal.resolve(true);await first;
 assert.equal(h.auth.accessToken,'new-token');assert.equal(h.auth.user.id,2);assert.equal(h.logoutBusy.value,false);
});
test('a previous account profile and credit response is discarded after switching accounts',async()=>{
  const pending=deferred();
  const h=page('mine/index.vue',{request:()=>pending.promise},'load,profile,credit');
  const loading=h.load();h.auth.user={id:2};
  pending.resolve({username:'previous',creditScore:80});await loading;
  assert.equal(h.profile.value.username,undefined);assert.equal(h.credit.value,null);
});
test('a delayed purchase confirmation cannot create an order for the new account',async()=>{
  const modal=deferred(),calls=[];
  const h=page('goods/detail.vue',{confirm:()=>modal.promise,request:(...args)=>{calls.push(args);return Promise.resolve('ORDER');}},'buy,id,goods,busy');
  h.id.value='36';h.goods.value={status:'APPROVED',seller:{id:9},price:12};
  const action=h.buy();h.auth.user={id:2};modal.resolve(true);await action;
  assert.equal(calls.length,0);assert.equal(h.busy.value,false);
});
test('已售商品可取消原收藏，但只有在售商品可以新增收藏',async()=>{
 const calls=[];
 const h=page('goods/detail.vue',{request:async(...args)=>{calls.push(args);return {};}},'favorite,id,goods,favorited,favoriteBusy');
 h.id.value='36';h.goods.value={status:'SOLD',seller:{id:9}};h.favorited.value=true;
 await h.favorite();
 assert.deepEqual(calls,[['/favorites/36','DELETE']]);assert.equal(h.favorited.value,false);assert.equal(h.favoriteBusy.value,false);
 await h.favorite();
 assert.equal(calls.length,1);assert.equal(h.favorited.value,false);
 h.goods.value={status:'APPROVED',seller:{id:9}};
 await h.favorite();
 assert.deepEqual(calls,[['/favorites/36','DELETE'],['/favorites/36','POST']]);assert.equal(h.favorited.value,true);assert.equal(h.favoriteBusy.value,false);
});

test('hidden goods page cannot be populated by a late detail response',async()=>{
  const pending=deferred();
  const h=page('goods/detail.vue',{request:()=>pending.promise},'load,id,goods,loading');
  h.id.value='36';const loading=h.load();h.hooks.hide();
  pending.resolve({id:36,seller:{id:9}});await loading;
  assert.equal(h.goods.value,null);assert.equal(h.loading.value,false);
});
function uploadHarness(uni){
  let source=stripImports(fs.readFileSync(new URL('../src/lib/api.js',import.meta.url),'utf8'));
  source=source.replaceAll('export ','').replace('import.meta.env.VITE_API_BASE_URL','undefined');
  return vm.runInNewContext(source+'\n;({uploadImages,saveAuth})',{
    ...vue,favoriteReads:createFavoriteReads(),createSessionRequest,uni:{getStorageSync:()=>({accessToken:'a',refreshToken:'ra',user:{id:1}}),setStorageSync:()=>{},...uni}
  });
}
test('changing account during image selection prevents any upload',async()=>{
  let chosen;let uploads=0;
  const h=uploadHarness({chooseImage:options=>{chosen=options;},uploadFile:()=>{uploads++;}});
  const result=h.uploadImages();h.saveAuth({accessToken:'b',user:{id:2}});
  chosen.success({tempFilePaths:['one.jpg']});
  await assert.rejects(result,/账号已切换/);assert.equal(uploads,0);
});
test('changing account during the first upload prevents uploading the remaining images',async()=>{
  let upload;let uploads=0;const started=deferred();
  const h=uploadHarness({
    chooseImage:options=>options.success({tempFilePaths:['one.jpg','two.jpg']}),
    uploadFile:options=>{upload=options;uploads++;started.resolve();}
  });
  const result=h.uploadImages();await started.promise;h.saveAuth({accessToken:'b',user:{id:2}});
  upload.success({statusCode:200,data:JSON.stringify({data:{url:'/uploads/goods/one.jpg'}})});
  await assert.rejects(result,/账号已切换/);assert.equal(uploads,1);
});

test('订单入口的合法角色与状态进入第一页查询',async()=>{
 for(const options of [{role:'buyer',status:'PENDING_PAYMENT'},{role:'seller',status:'DELIVERED'}]){
  const calls=[];
  const h=page('orders/index.vue',{request:async path=>{calls.push(path);return {content:[],totalElements:0,last:true};}},'role,status');
  h.hooks.load(options);await h.hooks.show();
  assert.equal(h.role.value,options.role);assert.equal(h.status.value,options.status);
  assert.deepEqual(calls,['/orders/'+options.role+'?status='+options.status+'&page=0&size=20']);
 }
});

test('订单入口忽略未知或恶意角色与状态，不污染请求路径和参数',async()=>{
 for(const options of [{role:'admin',status:'ARCHIVED'},{role:'../../admin/users',status:'PAID&size=9999'}]){
  const calls=[];
  const h=page('orders/index.vue',{request:async path=>{calls.push(path);return {content:[],totalElements:0,last:true};}},'role,status');
  h.hooks.load(options);await h.hooks.show();
  assert.equal(h.role.value,'buyer');assert.equal(h.status.value,'');
  assert.deepEqual(calls,['/orders/buyer?page=0&size=20']);
 }
});

test('订单筛选保留翻页条件；换账号和离页后丢弃慢请求',async()=>{
 const slow=deferred(),calls=[];let block=false;
 const h=page('orders/index.vue',{request:async path=>{calls.push(path);return block?slow.promise:{content:[{orderNo:'O'+calls.length}],totalElements:3,last:false};}},'load,orders,items,role,status,filters,loading');
 h.role.value='seller';h.status.value='DELIVERED';await h.load();await h.orders.more();
 assert.ok(calls[1].includes('/orders/seller?'));assert.ok(calls[1].includes('status=DELIVERED'));assert.ok(calls[1].includes('page=1'));
 assert.ok(h.filters.some(t=>t.value==='REVIEWED'));
 block=true;const work=h.load();h.auth.user={id:2};slow.resolve({content:[{orderNo:'OLD'}],totalElements:1,last:true});await work;
 assert.equal(h.items.value.length,0);assert.equal(h.loading.value,false);assert.equal(h.role.value,'buyer');assert.equal(h.status.value,'');
});
test('订单页面离开后迟到响应不能重新显示旧订单',async()=>{
 const slow=deferred();const h=page('orders/index.vue',{request:()=>slow.promise},'load,items,loading');
 const work=h.load();h.hooks.hide();slow.resolve({content:[{orderNo:'OLD'}],last:true});await work;
 assert.equal(h.items.value.length,0);assert.equal(h.loading.value,false);
});

test('信用流水可加载完整历史，翻页失败保留记录并重试相同页',async()=>{
 const calls=[];let fail=true;
 const rows=Array.from({length:61},(_,i)=>({id:String(i+1),changeType:i===60?'FULFILLMENT':'PENALTY'}));
 const h=page('credit/index.vue',{request:async path=>{
  if(path==='/credit/my')return {creditScore:80};
  if(path==='/meetups')return [];
  if(!path.startsWith('/credit/history'))return {content:[],last:true,totalElements:0};
  const n=Number(new URLSearchParams(path.split('?')[1]).get('page'));calls.push(n);
  if(n===1&&fail)throw Error('流水超时');
  return {content:rows.slice(n*20,(n+1)*20),totalElements:61,last:n===3};
 }},'load,loadMoreHistory,history,historyMoreError,historyPage,historyHasMore,historyTotal,historyFilter,visibleHistory');
 await h.load();await h.loadMoreHistory();assert.equal(h.history.value.length,20);assert.equal(h.historyPage.value,0);assert.equal(h.historyMoreError.value,'流水超时');
 fail=false;await h.loadMoreHistory();while(h.historyHasMore.value)await h.loadMoreHistory();
 assert.equal(h.history.value.length,61);assert.equal(h.historyTotal.value,61);assert.equal(calls.join(','),'0,1,1,2,3');
 h.historyFilter.value=1;assert.equal(h.visibleHistory.value[0].id,'61');
});
test('信用页切换账号后迟到的历史翻页不得回写',async()=>{
 const slow=deferred();const h=page('credit/index.vue',{request:async path=>{
  if(path==='/credit/my')return {creditScore:80};
  if(path==='/meetups')return [];
  if(path.startsWith('/credit/history'))return path.includes('page=1')?slow.promise:{content:[{id:1}],totalElements:2,last:false};
  return {content:[],last:true,totalElements:0};
 }},'load,loadMoreHistory,history,historyLoadingMore,info');
 await h.load();const work=h.loadMoreHistory();h.auth.user={id:2};slow.resolve({content:[{id:2}],last:true,totalElements:2});await work;
 assert.equal(h.history.value.length,0);assert.equal(h.info.value,null);assert.equal(h.historyLoadingMore.value,false);
});

const pickedMeetupPoint={name:'测试图书馆正门',address:'测试校区图书馆南侧入口',latitude:31.2304,longitude:121.4737,coordinateSystem:'GCJ02'};
function goodsLocationPage(bindings={}){
 const detail={id:'36',status:'APPROVED',seller:{id:9},price:12};
 const h=page('goods/detail.vue',{request:async path=>path==='/goods/36'?detail:path==='/meetups'?[]:path.includes('/reviews')?{content:[]}: {},...bindings},'id,goods,reserveOpen,place,date,clock,reserve,busy,loading,meetupLocation,locationPickerHandlers,locationPickerVersion,nativeLocationPicking,editMeetupPlace,closeReserve');
 h.hooks.load({id:'36'});h.goods.value=detail;h.reserveOpen.value=true;h.place.value='手填地点';
 const day=new Date(Date.now()+2*86400000);h.date.value=day.getFullYear()+'-'+String(day.getMonth()+1).padStart(2,'0')+'-'+String(day.getDate()).padStart(2,'0');h.clock.value='12:30';
 return h;
}

test('预约选点同步地点名称并提交真实 GCJ02 坐标与地址',async()=>{
 const calls=[],h=goodsLocationPage({request:async(path,method,body)=>{calls.push({path,method,body});return {id:7};}});
 try{
  h.locationPickerHandlers.value.update(pickedMeetupPoint);assert.equal(h.place.value,pickedMeetupPoint.name);
  await h.reserve();assert.equal(calls.length,1);assert.equal(calls[0].path,'/meetups');assert.equal(calls[0].method,'POST');
  assert.equal(calls[0].body.meetupPlace,pickedMeetupPoint.name);assert.equal(calls[0].body.meetupAddress,pickedMeetupPoint.address);assert.equal(calls[0].body.meetupLatitude,pickedMeetupPoint.latitude);assert.equal(calls[0].body.meetupLongitude,pickedMeetupPoint.longitude);assert.equal(calls[0].body.meetupCoordinateSystem,'GCJ02');
 }finally{h.hooks.unmount?.();}
});

test('手动修改见面地点清除旧坐标并拒绝迟到选点，文本预约不发送伪坐标',async()=>{
 const calls=[],h=goodsLocationPage({request:async(path,method,body)=>{calls.push(body);return {id:7};}});
 try{
  const old=h.locationPickerHandlers.value;old.update(pickedMeetupPoint);
  h.editMeetupPlace('测试食堂入口');old.update({...pickedMeetupPoint,name:'旧搜索结果'});
  assert.equal(h.place.value,'测试食堂入口');assert.equal(h.meetupLocation.value,null);
  await h.reserve();assert.equal(calls.length,1);assert.equal(calls[0].meetupPlace,'测试食堂入口');
  for(const key of ['meetupAddress','meetupLatitude','meetupLongitude','meetupCoordinateSystem'])assert.equal(Object.hasOwn(calls[0],key),false);
 }finally{h.hooks.unmount?.();}
});

test('原生地图临时隐藏后返回，刷新未完成也可接收同一表单的有效坐标',async()=>{
 const wait=deferred(),h=goodsLocationPage({request:async path=>path==='/goods/36'?wait.promise:path==='/meetups'?[]:path.includes('/reviews')?{content:[]}:{}});const handlers=h.locationPickerHandlers.value;
 try{
  handlers.native(true);const version=h.locationPickerVersion.value;h.hooks.hide();assert.equal(h.locationPickerVersion.value,version);
  const refresh=h.hooks.show();assert.equal(h.loading.value,true);handlers.update(pickedMeetupPoint);handlers.native(false);
  assert.equal(h.place.value,pickedMeetupPoint.name);assert.equal(h.meetupLocation.value.longitude,pickedMeetupPoint.longitude);
  wait.resolve({id:'36',status:'APPROVED',seller:{id:9},price:12});await refresh;
  assert.equal(h.meetupLocation.value.latitude,pickedMeetupPoint.latitude);assert.equal(h.nativeLocationPicking.value,false);
 }finally{h.hooks.unmount?.();}
});

test('真正离页后旧地图结果不能回填，返回后可重新选点',async()=>{
 const h=goodsLocationPage();
 try{
  const old=h.locationPickerHandlers.value;h.hooks.hide();await h.hooks.show();old.update(pickedMeetupPoint);
  assert.equal(h.place.value,'手填地点');assert.equal(h.meetupLocation.value,null);
  h.locationPickerHandlers.value.update(pickedMeetupPoint);assert.equal(h.place.value,pickedMeetupPoint.name);
 }finally{h.hooks.unmount?.();}
});

test('选点期间换账号、换商品或收起表单都丢弃旧坐标',()=>{
 for(const invalidate of [h=>{h.auth.user={id:2}},h=>h.hooks.load({id:'37'}),h=>h.closeReserve()]){
  const h=goodsLocationPage();
  try{
   const old=h.locationPickerHandlers.value;old.native(true);invalidate(h);old.update(pickedMeetupPoint);old.native(false);
   assert.equal(h.meetupLocation.value,null);assert.notEqual(h.place.value,pickedMeetupPoint.name);assert.equal(h.nativeLocationPicking.value,false);
  }finally{h.hooks.unmount?.();}
 }
});



test('个人中心收藏、足迹和资料设置入口统一校验登录，不依赖资料读取成功',async()=>{
 const destinations=['/pages/mine/favorites','/pages/mine/history','/pages/mine/settings'];const routes=[];
 const h=page('mine/index.vue',{request:async()=>({}),uni:{navigateTo:options=>routes.push(options.url)}},'openPage');
 for(const path of destinations){await h.hooks.show();h.openPage(path);h.hooks.hide();}assert.deepEqual(routes,destinations);
 h.auth.accessToken='';for(const path of destinations){await h.hooks.show();h.openPage(path);h.hooks.hide();}
 assert.deepEqual(routes.slice(3),destinations.map(path=>'/pages/auth/index?redirect='+encodeURIComponent(path)));
});

test('个人中心订单快捷入口由订单页接受并请求相同买家状态',async()=>{
 const hub=page('mine/index.vue',{request:async()=>({})},'orderShortcuts');
 for(const entry of hub.orderShortcuts){
  const calls=[];const orders=page('orders/index.vue',{request:async path=>{calls.push(path);return {content:[],totalElements:0,last:true};}},'load,role,status');
  orders.hooks.load({role:'buyer',status:entry.status});await orders.load();
  assert.equal(orders.role.value,'buyer');assert.equal(orders.status.value,entry.status);
  assert.match(calls[0],new RegExp('^/orders/buyer\\?status='+entry.status+'&'));
 }
});

test('退出确认期间刷新资料不会解除重复点击锁或取消退出操作',async()=>{
 const modal=deferred();let confirms=0;
 const h=page('mine/index.vue',{request:async path=>path==='/users/profile'?{username:'current'}:{creditScore:50},confirm:()=>{confirms++;return modal.promise;}},'load,logout,logoutBusy');
 const action=h.logout();await h.load();assert.equal(h.logoutBusy.value,true);await h.logout();assert.equal(confirms,1);
 modal.resolve(true);await action;assert.equal(h.auth.accessToken,'');assert.equal(h.logoutBusy.value,false);
});


test('个人资料接口先返回时立即同步，不等待较慢的信用接口',async()=>{
 const creditRead=deferred();const h=page('mine/index.vue',{request:path=>path==='/users/profile'?Promise.resolve({username:'same-account',nickname:'新资料昵称'}):creditRead.promise},'load,profile,loading');
 const loading=h.load();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.profile.value.nickname,'新资料昵称');assert.equal(h.loading.value,true);
 creditRead.resolve({creditScore:50});await loading;assert.equal(h.loading.value,false);
});

test('我的入口防连点，导航失败可重试，离页旧失败不弹错或解锁新导航',async()=>{
 const routes=[],notices=[];
 const h=page('mine/index.vue',{uni:{navigateTo:options=>routes.push(options)},notify:x=>notices.push(x),request:async path=>path==='/users/profile'?{username:'current'}:{creditScore:80}},'openPage,openingPage');
 await h.hooks.show();h.openPage('/pages/mine/publications');h.openPage('/pages/mine/settings');assert.equal(routes.length,1);
 routes[0].fail();assert.equal(h.openingPage.value,false);assert.equal(notices.length,1);
 h.openPage('/pages/mine/publications');const old=routes[1];h.hooks.hide();await h.hooks.show();h.openPage('/pages/mine/favorites');
 old.fail();assert.equal(h.openingPage.value,true);assert.equal(notices.length,1);assert.equal(routes.at(-1).url,'/pages/mine/favorites');
 routes.at(-1).fail();assert.equal(h.openingPage.value,false);h.hooks.hide();h.openPage('/pages/mine/settings');assert.equal(routes.length,3);
});
test('我的页面下拉刷新读真实资料与信用，失败也停止刷新，离页响应不回填',async()=>{
 const stopped=[],pending=deferred();let loading=false;
 const h=page('mine/index.vue',{uni:{stopPullDownRefresh:()=>stopped.push(true)},request:async path=>loading?pending.promise:path==='/users/profile'?{username:'current'}:{creditScore:80}},'profile,credit,creditScoreText');
 await h.hooks.show();loading=true;const pull=h.hooks.pull();h.hooks.hide();assert.equal(stopped.length,1);
 pending.resolve({username:'late',creditScore:99});await pull;assert.equal(h.profile.value.username,'current');assert.equal(h.creditScoreText.value,'80.00');assert.equal(stopped.length,1);
 loading=false;await h.hooks.show();await h.hooks.pull();assert.equal(stopped.length,2);assert.equal(h.creditScoreText.value,'80.00');
});


test('商品详情操作定位到正文评价和预约区域，遵循减少动态效果设置',()=>{
 const scrolls=[];
 let reduced=false;
 const h=page('goods/detail.vue',{request:async()=>({}),window:{matchMedia:()=>({matches:reduced})}},'detailRoot,scrollToSection');
 h.detailRoot.value={querySelector:selector=>({scrollIntoView:options=>scrolls.push({selector,...options})})};
 h.scrollToSection('#goods-reviews');
 reduced=true;
 h.scrollToSection('#reservation-form');
 assert.deepEqual(scrolls,[
  {selector:'#goods-reviews',block:'start',behavior:'smooth'},
  {selector:'#reservation-form',block:'start',behavior:'instant'},
 ]);
});

test('手机我的动态使用底部tab导航，并传递我的筛选；失败不会遗留筛选',async()=>{
 const routes=[];let options;
 const h=page('mine/index.vue',{uni:{switchTab:value=>{options=value;routes.push(value.url);}},request:()=>Promise.reject(Error('暂不可用'))},'openPage,openingPage');
 await h.hooks.show();h.openPage('/pages/community/index?mine=1');assert.deepEqual(routes,['/pages/community/index']);assert.equal(consumeTabContext('/pages/community/index').mine,'1');
 h.hooks.hide();await h.hooks.show();h.openPage('/pages/community/index?mine=1');options.fail();assert.equal(h.openingPage.value,false);assert.equal(consumeTabContext('/pages/community/index'),null);h.hooks.hide();
});

test('个人主页游客登录入口直接打开登录页，不嵌套登录回跳',async()=>{
 const routes=[];const h=page('mine/index.vue',{uni:{navigateTo:options=>routes.push(options.url)},request:async()=>({})},'openPage');h.auth.accessToken='';h.auth.user=null;await h.hooks.show();h.openPage('/pages/auth/index');assert.deepEqual(routes,['/pages/auth/index']);await h.hooks.show();h.openPage('/pages/search/index');assert.deepEqual(routes,['/pages/auth/index','/pages/search/index']);
});

test('订单列表从详情返回时重新同步当前买卖角色与状态',async()=>{
 const synced=[];const h=page('orders/index.vue',{request:async()=>({content:[],totalElements:0,last:true}),syncDesktopFilters:(path,filters)=>synced.push({path,role:filters.role,status:filters.status})},'role,status');h.hooks.load({role:'seller',status:'CANCELLED'});await h.hooks.show();h.hooks.hide();await h.hooks.show();assert.equal(synced.length,2);assert.deepEqual(synced[1],{path:'/pages/orders/index',role:'seller',status:'CANCELLED'});
});

test('商品主信息就绪后解除操作等待，卖家信用慢响应不阻塞主信息',async()=>{const credit=deferred();const h=page('goods/detail.vue',{request:async path=>path.startsWith('/goods/')?{id:36,title:'台灯',seller:{id:2},status:'APPROVED'}:credit.promise},'load,id,goods,loading,sellerCredit');h.id.value='36';await vue.nextTick();const job=h.load();await new Promise(setImmediate);assert.equal(h.goods.value.title,'台灯');assert.equal(h.loading.value,false);credit.resolve({bayesianScore:60});await job;assert.equal(h.sellerCredit.value.bayesianScore,60);});


test('guest account page browses the public market and keeps private feature return paths',async()=>{
 const routes=[];const h=page('mine/index.vue',{request:async()=>({}),uni:{switchTab:o=>routes.push(o.url),navigateTo:o=>routes.push(o.url)}},'openPage');
 h.auth.accessToken='';h.auth.user=null;await h.hooks.show();h.openPage('/pages/home/index');assert.deepEqual(routes,['/pages/home/index']);
 h.hooks.hide();await h.hooks.show();h.openPage('/pages/mine/favorites');assert.equal(routes.at(-1),'/pages/auth/index?redirect=%2Fpages%2Fmine%2Ffavorites');
});

test('手机个人中心服务行保留预约、售后和帮助的真实入口，游客回跳到所选功能',async()=>{
 const routes=[];const h=page('mine/index.vue',{request:async()=>({}),uni:{navigateTo:o=>routes.push(o.url)}},'openPage,tradeLinks,serviceLinks');h.auth.accessToken='';h.auth.user=null;
 const entries=[...h.tradeLinks,...h.serviceLinks];
 for(const path of ['/pages/messages/index?section=reservations','/pages/refunds/index','/pages/assistant/index','/pages/disputes/index'])assert.ok(entries.some(entry=>entry.path===path));
 for(const entry of entries){await h.hooks.show();h.openPage(entry.path);assert.equal(routes.at(-1),'/pages/auth/index?redirect='+encodeURIComponent(entry.path));h.hooks.hide();}
});


test('个人中心我的动态原地切换，返回保留栏目，换账号同步复位',async()=>{
 const routes=[],h=page('mine/index.vue',{request:async path=>path==='/credit/my'?{creditScore:50}:{username:'本人'},uni:{navigateTo:o=>routes.push(o.url)}},'showCollection,collectionTab,openWork');
 await h.hooks.show();h.showCollection('works');assert.equal(h.collectionTab.value,'works');assert.equal(routes.length,0);
 h.openWork({id:42,videoUrl:'/clip.mp4'});assert.equal(routes[0],'/pages/community/detail?id=42&from=mine&autoplay=1');
 h.hooks.hide();await h.hooks.show();assert.equal(h.collectionTab.value,'works');
 h.auth.user={id:2};assert.equal(h.collectionTab.value,'goods');
});

test('确认订单只能在明确提交后创建，取消不请求接口',async()=>{
 const calls=[];
 const h=page('goods/detail.vue',{request:async(...args)=>{calls.push(args);return 'ORD1'}},'buy,id,goods,checkout');
 h.id.value='36';h.goods.value={status:'APPROVED',seller:{id:9},price:12};
 h.checkout.value={open:async()=>false};await h.buy();assert.equal(calls.length,0);
 h.checkout.value={open:async()=>true};await h.buy();assert.equal(calls.length,1);
 assert.equal(calls[0][0],'/orders');assert.equal(calls[0][2].goodsId,'36');
});

test('网页个人主页默认展示作品，交易和服务按需互斥展开，切换账号后收起',()=>{
 const h=page('mine/index.vue',{__CAMPUS_WEB__:true},'drawer,toggleDrawer');
 assert.equal(h.drawer.value,'');
 h.toggleDrawer('trade');assert.equal(h.drawer.value,'trade');
 h.toggleDrawer('services');assert.equal(h.drawer.value,'services');
 h.toggleDrawer('services');assert.equal(h.drawer.value,'');
 h.toggleDrawer('trade');h.auth.user={id:3};assert.equal(h.drawer.value,'');
});
