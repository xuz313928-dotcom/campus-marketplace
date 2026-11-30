import {tabTarget,consumeTabContext} from '../src/lib/tab-context.mjs';
import {openDesktopPage} from '../src/lib/desktop-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {syncDesktopFilters,openDesktopTab,listenDesktopTabOptions} from '../src/lib/desktop-context.mjs';
test('桌面分栏切换保留浏览器历史状态和其他参数，并通知侧栏更新',()=>{
 const previousWindow=globalThis.window,previousDocument=globalThis.document,calls=[];
 const location={hash:'#/pages/messages/index?section=reservations&from=mine'},state={routerKey:'existing'};
 globalThis.document={documentElement:{classList:{contains:()=>true}}};
 globalThis.window={location,matchMedia:()=>({matches:true}),history:{state,replaceState:(value,title,url)=>{calls.push({value,url});location.hash=url;}},dispatchEvent:event=>calls.push(event.type)};
 try{assert.equal(syncDesktopFilters('/pages/messages/index',{section:null}),true);assert.equal(location.hash,'#/pages/messages/index?from=mine');assert.equal(calls[0].value,state);assert.equal(calls[1],'campus-web-context');assert.equal(syncDesktopFilters('/pages/orders/index',{role:'seller'}),false);assert.equal(calls.length,2);window.matchMedia=()=>({matches:false});assert.equal(syncDesktopFilters('/pages/messages/index',{section:'reservations'}),false);assert.equal(calls.length,2);}finally{if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;}
});

test('底部导航先用无参数路径切换，成功后才同步公开分栏，失败不发出切换事件',()=>{
 const oldWindow=globalThis.window,oldDocument=globalThis.document,calls=[],listeners=new Map();let request;
 const location={hash:'#/pages/messages/index'};
 globalThis.document={documentElement:{classList:{contains:()=>true}}};globalThis.window={location,matchMedia:()=>({matches:true}),history:{state:{},replaceState:(state,title,url)=>{location.hash=url;}},addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);},dispatchEvent:event=>listeners.get(event.type)?.(event)};
 try{const stop=listenDesktopTabOptions('/pages/messages/index',options=>calls.push(options));assert.equal(openDesktopTab('/pages/messages/index?section=reservations',{switchTab:options=>{request=options}}),true);assert.equal(request.url,'/pages/messages/index');assert.equal(calls.length,0);request.success();assert.equal(location.hash,'#/pages/messages/index?section=reservations');assert.equal(calls[0].section,'reservations');let failed=false;openDesktopTab('/pages/messages/index',{switchTab:options=>{request=options}},()=>{failed=true;});request.fail();assert.equal(failed,true);assert.equal(calls.length,1);stop();assert.equal(listeners.size,0);assert.equal(openDesktopTab('/pages/orders/index',{}),false);}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;}
});


test('手机无DOM环境下，所有页签使用switchTab并保留预约和我的动态筛选',()=>{
 const previous=globalThis.window;delete globalThis.window;
 try{for(const [target,path,expected] of [
 ['/pages/messages/index?section=reservations','/pages/messages/index',{section:'reservations'}],
 ['/pages/community/index?mine=1','/pages/community/index',{mine:'1',collected:null}],
 ['/pages/community/index?collected=1','/pages/community/index',{mine:null,collected:'1'}],
 ]){let call;openDesktopPage(target,{switchTab:o=>{call=o;}});assert.equal(call.url,path);assert.deepEqual(consumeTabContext(path),expected);call.success();assert.equal(consumeTabContext(path),null);}
 }finally{if(previous!==undefined)globalThis.window=previous;}
});
test('认证返回、首页与个人页签不会把查询串传给switchTab，普通订单完整保留参数',()=>{
 const calls=[],navigation={switchTab:o=>calls.push(['tab',o.url]),navigateTo:o=>calls.push(['page',o.url])};
 openDesktopPage('/pages/mine/index?from=auth',navigation);openDesktopPage('/pages/home/index',navigation);openDesktopPage('/pages/orders/index?role=seller&status=PAID',navigation);
 assert.deepEqual(calls,[['tab','/pages/mine/index'],['tab','/pages/home/index'],['page','/pages/orders/index?role=seller&status=PAID']]);
 assert.equal(tabTarget('/pages/orders/index'),null);assert.deepEqual(tabTarget('/pages/messages/index?section=%ZZ&password=ignored').options,{section:'messages'});
});
test('先前页签的迟到成功或失败不能把新入口的筛选覆盖',()=>{
 let old,fresh;openDesktopPage('/pages/messages/index?section=reservations',{switchTab:o=>old=o});openDesktopPage('/pages/community/index?mine=1',{switchTab:o=>fresh=o});old.success();old.fail({errMsg:'late'});
 assert.equal(consumeTabContext('/pages/messages/index'),null);assert.deepEqual(consumeTabContext('/pages/community/index'),{mine:'1',collected:null});fresh.success();
});
test('预约切换失败清理待应用筛选，下次普通打开不会残留待评价或预约状态',()=>{
 let call,failed=0;openDesktopPage('/pages/messages/index?section=reservations',{switchTab:o=>call=o},{onFail:()=>failed++});call.fail({});assert.equal(failed,1);assert.equal(consumeTabContext('/pages/messages/index'),null);
 openDesktopPage('/pages/messages/index',{switchTab:o=>call=o});assert.deepEqual(consumeTabContext('/pages/messages/index'),{section:'messages'});
});
