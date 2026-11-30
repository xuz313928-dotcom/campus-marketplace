import test from 'node:test';
import assert from 'node:assert/strict';
import {createNavigationRecovery,isModuleLoadFailure} from '../src/lib/navigation-recovery.mjs';
import {openDesktopPage} from '../src/lib/desktop-context.mjs';
const failure=new Error('Failed to fetch dynamically imported module: https://example.test/assets/pages-order.old12345.js');
function fixture(options={}){const values=new Map(),reloads=[];const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};return {values,reloads,recovery:createNavigationRecovery({storage,reload:path=>reloads.push(path),now:()=>100000,...options}),storage};}

test('旧页面模块404只恢复一次，并完整保留用户原本要打开的订单链接',()=>{
 const h=fixture();h.recovery.start('/pages/orders/detail?orderNo=example');assert.equal(h.recovery.recover(failure),true);assert.deepEqual(h.reloads,['/pages/orders/detail?orderNo=example']);assert.equal(h.recovery.recover(failure),true);assert.equal(h.reloads.length,1);assert.ok(![...h.values.values()][0].includes('example'));
 const next=fixture({storage:h.storage});next.recovery.start('/pages/orders/detail?orderNo=other');assert.equal(next.recovery.recover(failure),false);assert.equal(next.reloads.length,0);
});

test('普通接口错误、离线、非页面链接和无待跳转页面时不刷新表单',()=>{
 for(const error of [Error('登录失败'),Error('网络连接失败'),Error('提交订单失败')]){const h=fixture();h.recovery.start('/pages/publish/index');assert.equal(h.recovery.recover(error),false);assert.equal(h.reloads.length,0);}
 const offline=fixture({online:()=>false});offline.recovery.start('/pages/orders/index');assert.equal(offline.recovery.recover(failure),false);
 const h=fixture();assert.equal(h.recovery.recover(failure),false);for(const path of ['https://example.test','//example.test','javascript:alert(1)']){h.recovery.start(path);assert.equal(h.recovery.recover(failure),false);}
 h.recovery.start('/pages/orders/index');h.recovery.finish();assert.equal(h.recovery.recover(failure),false);
});

test('不处理旧导航的迟到错误，禁止存储时也不造成自动刷新循环',()=>{
 const h=fixture();h.recovery.start('/pages/orders/index');h.recovery.start('/pages/mine/settings');assert.equal(h.recovery.recover(failure,'/pages/orders/index'),false);assert.equal(h.reloads.length,0);
 const blocked=fixture({storage:{getItem(){throw Error('unavailable')},setItem(){}}});blocked.recovery.start('/pages/orders/index');assert.equal(blocked.recovery.recover(failure),false);
 for(const message of ['Importing a module script failed.','Loading chunk 12 failed.','Unable to preload CSS for /assets/a.css'])assert.equal(isModuleLoadFailure(Error(message)),true);
});

test('所有网页非tab导航均传递失败回调，同页搜索使用替换导航',()=>{
 const calls=[],failures=[],complete=()=>{},onFail=error=>failures.push(error),navigation=Object.fromEntries(['navigateTo','redirectTo','switchTab'].map(method=>[method,options=>calls.push({method,options})]));
 openDesktopPage('/pages/orders/index',navigation,{onFail,onComplete:complete});assert.equal(calls[0].method,'navigateTo');calls[0].options.fail(failure);assert.equal(failures[0],failure);assert.equal(calls[0].options.complete,complete);
 openDesktopPage('/pages/search/index?keyword=phone',navigation,{currentPath:'/pages/search/index',onFail});assert.equal(calls[1].method,'redirectTo');
 let home=0;openDesktopPage('/pages/home/index',navigation,{onFail,onMarketEntry:()=>home++});assert.equal(calls[2].method,'switchTab');assert.equal(home,1);calls[2].options.fail(failure);assert.equal(failures.at(-1),failure);
 openDesktopPage('/pages/mine/index',navigation,{onFail});assert.equal(calls[3].method,'switchTab');
 openDesktopPage('/pages/messages/index?section=reservations',navigation,{onFail});assert.equal(calls[4].method,'switchTab');assert.equal(calls[4].options.url,'/pages/messages/index');calls[4].options.fail(failure);assert.equal(failures.at(-1),failure);
});
