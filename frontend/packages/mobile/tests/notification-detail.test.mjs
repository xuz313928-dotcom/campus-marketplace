import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ref,computed,watch,reactive,effectScope} from 'vue';
import {parse,compileTemplate} from 'vue/compiler-sfc';
import {createPageSession,pageAccount} from '../src/lib/page-session.mjs';
import {notificationId,notificationPath,notificationTarget,notificationCategory,notificationActionLabel} from '../src/lib/notifications.mjs';
import {goodsConditionText,goodsDeliveryText} from '../src/lib/goods-labels.mjs';
import {webSection,webWorkspace} from '../src/web/navigation.mjs';
const source=readFileSync(new URL('../src/pages/notifications/detail.vue',import.meta.url),'utf8');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const notice=(extra={})=>({id:41,title:'交付安排已更新',content:'第一段完整内容。\n\n第二段保留换行。',type:'ORDER_PAID',relatedType:'order',link:'/orders/ORD123',status:'UNREAD',createdAt:'2026-12-03T10:30:00',...extra});
function page(request,{previous='pages/notifications/index'}={}){
 const script=parse(source).descriptor.scriptSetup.content.replace(/^import .*;$/gm,'');
 const auth=reactive({accessToken:'fixture',user:{id:1}}),hooks={},routes=[],backCalls=[],redirects=[],feedback=[],calls=[],scope=effectScope();
 const deps={ref,computed,watch,onBeforeUnmount:fn=>hooks.unmount=fn,onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,
  auth,request:(...args)=>{calls.push(args);return request(...args);},go:path=>routes.push(path),time:value=>value,notify:value=>feedback.push(value),createPageSession,pageAccount,
  notificationId,notificationTarget,notificationCategory,notificationActionLabel,goodsConditionText,goodsDeliveryText,
  money:value=>Number(value||0).toFixed(2),media:value=>'/resolved'+value,statusText:value=>({APPROVED:'在售',SOLD:'已售出',OFFLINE:'已下架'}[value]||value),
  getCurrentPages:()=>previous?[{route:previous},{route:'pages/notifications/detail'}]:[{route:'pages/notifications/detail'}],uni:{navigateBack:options=>backCalls.push(options),redirectTo:options=>redirects.push(options)}};
 const result=scope.run(()=>new Function(...Object.keys(deps),script+';return{noticeId,notice,loading,error,readError,marking,target,goodsTarget,goods,goodsLoading,goodsError,goodsImage,goodsImageFailed,goodsPrice,goodsStatus,goodsAttributes,load,loadGoods,markRead,openTarget,back,login};')(...Object.values(deps)));
 hooks.load({id:'41'});return{...result,auth,hooks,routes,backCalls,redirects,feedback,calls,show:async()=>{hooks.show();await flush();},close:()=>{hooks.unmount();scope.stop();}};
}

test('详情读取全文后复用已读接口，正文换行和可信订单入口完整保留',async()=>{
 const h=page(async(path,method)=>method==='PUT'?null:notice());
 try{await h.show();assert.equal(h.notice.value.content,notice().content);assert.equal(h.notice.value.status,'READ');assert.equal(h.target.value,'/pages/orders/detail?orderNo=ORD123');assert.deepEqual(h.calls.map(c=>c.slice(0,2)),[['/notifications/41'],['/notifications/mark-read','PUT']]);assert.deepEqual(h.calls[1][2],['41']);}finally{h.close();}
});
test('详情读取失败或被删除不标记已读、不残留旧正文，可重新读取',async()=>{
 let fail=true;const h=page(async()=>{if(fail)throw Error('通知不存在或已删除');return notice({status:'READ'});});
 try{await h.show();assert.equal(h.notice.value,null);assert.match(h.error.value,/已删除/);assert.equal(h.calls.some(c=>c[1]==='PUT'),false);fail=false;await h.load();assert.equal(h.notice.value.status,'READ');assert.equal(h.error.value,'');}finally{h.close();}
});
test('标记已读失败保留真实正文和未读状态，重试成功才更新状态',async()=>{
 let fail=true;const h=page(async(path,method)=>{if(method==='PUT'){if(fail)throw Error('暂时不可用');return null;}return notice();});
 try{await h.show();assert.equal(h.notice.value.content,notice().content);assert.equal(h.notice.value.status,'UNREAD');assert.ok(h.readError.value);assert.equal(h.marking.value,false);fail=false;await h.markRead();assert.equal(h.notice.value.status,'READ');assert.equal(h.readError.value,'');}finally{h.close();}
});
test('换账号和离开页面后，迟到的详情或已读响应不回写',async()=>{
 for(const action of ['switch','hide']){
  const late=deferred();const h=page(path=>path==='/notifications/41'?late.promise:Promise.resolve(null));
  try{h.hooks.show();if(action==='switch'){h.auth.accessToken='';h.auth.user={id:2};}else h.hooks.hide();late.resolve(notice());await flush();assert.equal(h.notice.value,null);assert.equal(h.loading.value,false);assert.equal(h.calls.some(c=>c[1]==='PUT'),false);}finally{h.close();}
 }
 const late=deferred();const h=page((path,method)=>method==='PUT'?late.promise:Promise.resolve(notice()));
 try{await h.show();h.auth.user={id:2};h.auth.accessToken='';late.resolve(null);await flush();assert.equal(h.notice.value,null);assert.equal(h.marking.value,false);}finally{h.close();}
});
test('错误编号和不完整响应不打开关联入口、不写已读',async()=>{
 const h=page(async()=>({id:41,title:'缺少正文',status:'UNREAD'}));
 try{h.hooks.load({id:'41&x=2'});await h.show();assert.match(h.error.value,/链接不完整/);assert.equal(h.calls.length,0);h.hooks.load({id:'41'});await h.load();assert.match(h.error.value,/未完整/);assert.equal(h.target.value,'');assert.equal(h.calls.some(c=>c[1]==='PUT'),false);}finally{h.close();}
});
test('列表返回复用历史栈，直接打开详情也有稳定通知列表返回路径',()=>{
 const a=page(async()=>notice());a.back();assert.equal(a.backCalls.length,1);a.backCalls[0].fail();assert.deepEqual(a.routes,['/pages/notifications/index']);a.close();
 const b=page(async()=>notice(),{previous:''});b.back();assert.equal(b.backCalls.length,0);assert.deepEqual(b.routes,['/pages/notifications/index']);b.close();
});
test('关联入口只接受可信资源，不直接打开外部、脚本或无订单号的链接',()=>{
 assert.equal(notificationTarget(notice({link:'https://evil.invalid/orders/ORD123'})),'');assert.equal(notificationTarget(notice({link:'javascript:alert(1)'})),'');
 assert.equal(notificationActionLabel({relatedType:'goods',relatedId:8}),'查看商品');assert.equal(notificationTarget({type:'GOODS',relatedId:8}),'/pages/goods/detail?id=8');
 assert.equal(notificationPath({id:'9007199254740993'}),'/pages/notifications/detail?id=9007199254740993');assert.equal(notificationPath({id:'1#bad'}),'');
});
test('注册独立详情路由，消息主导航归属正确且不套用列表侧栏',()=>{
 const config=JSON.parse(readFileSync(new URL('../src/pages.json',import.meta.url),'utf8'));assert.ok(config.pages.some(p=>p.path==='pages/notifications/detail'));
 assert.equal(webSection('/pages/notifications/detail'),'messages');assert.equal(webWorkspace('/pages/notifications/detail'),'');
 const descriptor=parse(source).descriptor;assert.equal(compileTemplate({id:'notification-detail',source:descriptor.template.content,filename:'detail.vue'}).errors.length,0);
 assert.ok(!descriptor.template.content.includes('v-html'));assert.ok(!descriptor.template.content.includes('rich-text'));assert.ok(descriptor.template.content.includes('{{notice.content}}'));
 const list=readFileSync(new URL('../src/pages/notifications/index.vue',import.meta.url),'utf8');assert.ok(!list.includes('selected?.id'));assert.ok(!list.includes('notification-content"'));
});

const goodsNotice=(extra={})=>notice({type:'GOODS',relatedType:null,relatedId:466,link:null,...extra});
const fullGoods=(extra={})=>({id:466,title:'真实关联商品',price:'128.50',status:'APPROVED',images:['/uploads/goods/actual.jpg'],condition:'LIGHTLY_USED',categoryName:'数码电子',deliveryMethod:'BOTH',description:'第一段商品描述。\n\n'+('完整描述保持原文。'.repeat(180)),...extra});
test('本人商品通知内并行读取已读和真实商品，保留全文与原通知URL且不自动导航',async()=>{
 const read=deferred(),product=deferred();const h=page((path,method)=>method==='PUT'?read.promise:path==='/goods/466'?product.promise:Promise.resolve(goodsNotice()));
 try{await h.show();assert.deepEqual(h.calls.map(c=>c[0]),['/notifications/41','/notifications/mark-read','/goods/466']);assert.equal(h.notice.value.content,notice().content);assert.equal(h.loading.value,false);assert.equal(h.marking.value,true);assert.equal(h.goodsLoading.value,true);assert.equal(h.goods.value,null);product.resolve(fullGoods());await flush();assert.equal(h.goods.value.description,fullGoods().description);assert.equal(h.goodsPrice.value,'128.50');assert.equal(h.goodsStatus.value,'在售');assert.deepEqual(h.goodsAttributes.value.map(a=>a.value),['轻微使用痕迹','数码电子','当面 / 快递']);assert.equal(h.goodsImage.value,'/uploads/goods/actual.jpg');assert.equal(h.notice.value.status,'UNREAD');read.resolve(null);await flush();assert.equal(h.notice.value.status,'READ');assert.deepEqual(h.routes,[]);assert.deepEqual(h.redirects,[]);}finally{h.close();}
});
test('旧467深链接内展示466真实商品，只有主动查看完整商品才普通导航并可回到通知',async()=>{
 const h=page(async path=>path==='/goods/466'?fullGoods():goodsNotice({id:467,status:'READ'}),{previous:''});
 try{h.hooks.load({id:'467'});await h.show();assert.equal(h.calls[0][0],'/notifications/467');assert.equal(h.calls.some(c=>c[1]==='PUT'),false);assert.equal(h.goods.value.id,466);assert.equal(h.routes.length,0);h.openTarget();assert.deepEqual(h.routes,['/pages/goods/detail?id=466']);assert.equal(h.redirects.length,0);h.hooks.hide();await h.show();assert.equal(h.noticeId.value,'467');assert.equal(h.notice.value.id,467);assert.equal(h.goods.value.id,466);assert.equal(h.routes.length,1);}finally{h.close();}
});
test('商品404或服务故障只显示局部错误，保留通知正文并可局部重试',async()=>{
 for(const message of ['商品不存在或已删除','服务暂时不可用']){
  let fail=true;const h=page(async(path,method)=>{if(method==='PUT')return null;if(path==='/goods/466'){if(fail)throw Error(message);return fullGoods();}return goodsNotice();});
  try{await h.show();assert.equal(h.notice.value.content,notice().content);assert.equal(h.notice.value.status,'READ');assert.equal(h.error.value,'');assert.equal(h.goods.value,null);assert.equal(h.goodsError.value,message);assert.equal(h.goodsLoading.value,false);fail=false;await h.loadGoods();assert.equal(h.goods.value.description,fullGoods().description);assert.equal(h.goodsError.value,'');assert.equal(h.calls.filter(c=>c[0]==='/notifications/41').length,1);assert.equal(h.calls.filter(c=>c[0]==='/goods/466').length,2);assert.equal(h.routes.length,0);}finally{h.close();}
 }
});
test('商品响应编号或标题不符时不展示错商品，也不允许打开完整商品',async()=>{
 for(const value of [fullGoods({id:468}),fullGoods({title:' '}),fullGoods({description:{html:'不是正文'}})]){
  const h=page(async(path,method)=>method==='PUT'?null:path==='/goods/466'?value:goodsNotice());
  try{await h.show();assert.equal(h.goods.value,null);assert.match(h.goodsError.value,/未完整/);assert.equal(h.notice.value.content,notice().content);h.openTarget();assert.equal(h.routes.length,0);}finally{h.close();}
 }
});
test('标记已读失败不挡商品读取和主动查看，已读重试不会重读商品',async()=>{
 let fail=true;const h=page(async(path,method)=>{if(method==='PUT'){if(fail)throw Error('暂时不可用');return null;}return path==='/goods/466'?fullGoods():goodsNotice();});
 try{await h.show();assert.equal(h.goods.value.title,fullGoods().title);assert.equal(h.notice.value.status,'UNREAD');assert.ok(h.readError.value);h.openTarget();assert.deepEqual(h.routes,['/pages/goods/detail?id=466']);assert.equal(h.redirects.length,0);fail=false;await h.markRead();assert.equal(h.notice.value.status,'READ');assert.equal(h.calls.filter(c=>c[0]==='/goods/466').length,1);}finally{h.close();}
});
test('商品读取期间离页或换账号，迟到响应不回写私有通知和商品',async()=>{
 for(const action of ['hide','account']){
  const pending=deferred();const h=page((path,method)=>path==='/goods/466'?pending.promise:Promise.resolve(method==='PUT'?null:goodsNotice()));
  try{await h.show();if(action==='hide')h.hooks.hide();else{h.auth.accessToken='';h.auth.user={id:2};}pending.resolve(fullGoods());await flush();assert.equal(h.goods.value,null);assert.equal(h.goodsLoading.value,false);assert.equal(h.routes.length,0);assert.equal(h.redirects.length,0);if(action==='account')assert.equal(h.notice.value,null);}finally{h.close();}
 }
});
test('重新读取通知切换关联商品时，旧商品请求不能覆盖新商品',async()=>{
 const old=deferred();let count=0;const h=page(async(path,method)=>{if(method==='PUT')return null;if(path==='/goods/466')return old.promise;if(path==='/goods/468')return fullGoods({id:468,title:'新的关联商品'});return goodsNotice({relatedId:++count===1?466:468});});
 try{await h.show();await h.load();await flush();assert.equal(h.goods.value.id,468);old.resolve(fullGoods());await flush();assert.equal(h.goods.value.id,468);assert.equal(h.goods.value.title,'新的关联商品');}finally{h.close();}
});
test('缺失或无效价格不伪装为零，确实为零才展示0.00',async()=>{
 for(const price of [null,undefined,'',NaN,'无价格',-1,false]){
  const h=page(async(path,method)=>method==='PUT'?null:path==='/goods/466'?fullGoods({price}):goodsNotice());
  try{await h.show();assert.ok(h.goods.value);assert.equal(h.goodsPrice.value,'');assert.equal(h.goodsError.value,'');}finally{h.close();}
 }
 const h=page(async(path,method)=>method==='PUT'?null:path==='/goods/466'?fullGoods({price:0}):goodsNotice());try{await h.show();assert.equal(h.goodsPrice.value,'0.00');}finally{h.close();}
});
test('主图以详情images为准并可重试，缺图与未知状态不伪造商品信息',async()=>{
 const h=page(async(path,method)=>method==='PUT'?null:path==='/goods/466'?fullGoods({coverImage:'/uploads/goods/cover.jpg'}):goodsNotice());
 try{await h.show();assert.equal(h.goodsImage.value,'/uploads/goods/actual.jpg');h.goodsImageFailed.value=true;assert.ok(h.goods.value);h.goodsImageFailed.value=false;assert.equal(h.goodsImage.value,'/uploads/goods/actual.jpg');}finally{h.close();}
 const missing=page(async(path,method)=>method==='PUT'?null:path==='/goods/466'?fullGoods({images:[],status:'UNKNOWN'}):goodsNotice());
 try{await missing.show();assert.equal(missing.goodsImage.value,'');assert.equal(missing.goodsStatus.value,'');}finally{missing.close();}
});
test('普通通知和无效商品关联保持全文，不请求商品也不自动跳转',async()=>{
 for(const item of [notice({type:'SYSTEM_ANNOUNCEMENT',relatedType:null,relatedId:null,link:null}),notice(),goodsNotice({relatedId:'466&x=1'}),goodsNotice({relatedId:'1'.repeat(20)})]){
  const h=page(async(path,method)=>method==='PUT'?null:item);try{await h.show();assert.equal(h.calls.some(c=>c[0].startsWith('/goods/')),false);assert.equal(h.notice.value.content,item.content);assert.equal(h.notice.value.status,'READ');assert.equal(h.goods.value,null);assert.equal(h.routes.length,0);assert.equal(h.redirects.length,0);}finally{h.close();}
 }
});
test('商品区域只保留一个完整商品入口，全文纯文本且不注入购买推荐等操作',()=>{
 const template=parse(source).descriptor.template.content,script=parse(source).descriptor.scriptSetup.content;
 assert.equal((template.match(/查看完整商品/g)||[]).length,1);assert.ok(template.includes("target&&!target.startsWith('/pages/goods/')"));assert.ok(template.includes('{{goods.description'));
 for(const forbidden of ['v-html','rich-text','立即购买','收藏商品','相似好物'])assert.ok(!template.includes(forbidden));assert.ok(!script.includes('redirectTo'));assert.ok(!script.includes('openTarget();'));
});


test('已解析的争议通知直达对应案件，线下争议保留预约入口',()=>{
 assert.equal(notificationTarget({type:'DISPUTE',relatedType:'dispute',relatedId:25}),'/pages/disputes/index?id=25');
 assert.equal(notificationActionLabel({type:'DISPUTE',relatedType:'dispute',relatedId:25}),'查看处理进度');
 assert.equal(notificationCategory({type:'DISPUTE'}),'售后处理');
 assert.equal(notificationTarget({type:'DISPUTE',relatedType:'reservation',relatedId:26}),'/pages/reservations/detail?id=26');
 assert.equal(notificationTarget({type:'DISPUTE',relatedId:27}),'');
 assert.equal(notificationTarget({relatedType:'dispute',relatedId:'1&bad=2'}),'/pages/disputes/index');
});
