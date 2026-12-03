import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ref,computed,watch,reactive,effectScope} from 'vue';
import {parse,compileTemplate} from 'vue/compiler-sfc';
import {createPageSession,pageAccount} from '../src/lib/page-session.mjs';
import {notificationId,notificationPath,notificationTarget,notificationCategory,notificationActionLabel} from '../src/lib/notifications.mjs';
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
  notificationId,notificationTarget,notificationCategory,notificationActionLabel,
  getCurrentPages:()=>previous?[{route:previous},{route:'pages/notifications/detail'}]:[{route:'pages/notifications/detail'}],uni:{navigateBack:options=>backCalls.push(options),redirectTo:options=>redirects.push(options)}};
 const result=scope.run(()=>new Function(...Object.keys(deps),script+';return{noticeId,notice,loading,error,readError,marking,target,goodsTarget,redirecting,redirectError,load,markRead,openTarget,back,login};')(...Object.values(deps)));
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
test('商品通知先等待已读完成，再替换中转页进入真实商品详情',async()=>{
 const read=deferred();const h=page(async(path,method)=>method==='PUT'?read.promise:goodsNotice());
 try{h.hooks.show();await flush();assert.equal(h.redirects.length,0);assert.equal(h.marking.value,true);read.resolve(null);await flush();assert.equal(h.notice.value.status,'READ');assert.equal(h.redirects.length,1);assert.equal(h.redirects[0].url,'/pages/goods/detail?id=466');assert.equal(h.routes.length,0);assert.equal(h.redirecting.value,true);}finally{h.close();}
});
test('已读商品通知与旧通知深链接直接替换进入商品，不重复写已读',async()=>{
 const h=page(async()=>goodsNotice({id:467,status:'READ'}),{previous:''});
 try{h.hooks.load({id:'467'});await h.show();assert.equal(h.calls[0][0],'/notifications/467');assert.equal(h.calls.some(c=>c[1]==='PUT'),false);assert.equal(h.redirects[0].url,'/pages/goods/detail?id=466');assert.equal(h.routes.length,0);}finally{h.close();}
});
test('标记已读失败给出简短反馈，仍可进入商品；跳转失败保留通知和替换重试',async()=>{
 const h=page(async(path,method)=>{if(method==='PUT')throw Error('网络失败');return goodsNotice();});
 try{await h.show();assert.equal(h.redirects.length,1);assert.equal(h.notice.value.status,'UNREAD');assert.deepEqual(h.feedback,['已读状态暂未同步']);h.redirects[0].fail();assert.equal(h.redirecting.value,false);assert.match(h.redirectError.value,/重试/);assert.equal(h.notice.value.content,notice().content);await h.openTarget();assert.equal(h.redirects.length,2);assert.equal(h.redirects[1].url,'/pages/goods/detail?id=466');assert.equal(h.routes.length,0);}finally{h.close();}
});
test('读取或已读等待期间离页和换账号都不能产生迟到商品跳转',async()=>{
 for(const stage of ['get','read'])for(const action of ['hide','account']){
  const pending=deferred();const h=page((path,method)=>stage==='get'&&method!=='PUT'?pending.promise:method==='PUT'?pending.promise:Promise.resolve(goodsNotice()));
  try{h.hooks.show();await flush();if(action==='hide')h.hooks.hide();else{h.auth.accessToken='';h.auth.user={id:2};}pending.resolve(stage==='get'?goodsNotice():null);await flush();assert.equal(h.redirects.length,0);assert.equal(h.routes.length,0);}finally{h.close();}
 }
});
test('普通通知保持全文页，商品关联编号无效时不自动跳转',async()=>{
 for(const item of [notice({type:'SYSTEM_ANNOUNCEMENT',relatedType:null,relatedId:null,link:null}),goodsNotice({relatedId:'466&x=1'}),goodsNotice({relatedId:'1'.repeat(20)})]){
  const h=page(async(path,method)=>method==='PUT'?null:item);try{await h.show();assert.equal(h.redirects.length,0);assert.equal(h.notice.value.content,item.content);assert.equal(h.notice.value.status,'READ');}finally{h.close();}
 }
});
