import test from 'node:test';
import assert from 'node:assert/strict';
import {reactive} from 'vue';
import {loginPromptTarget,requestLoginPrompt,loginPromptEvent} from '../src/lib/login-prompt.mjs';
import {createAuthForm} from '../src/lib/auth-controller.mjs';
test('手动登录保留当前页面，私有操作保留原目标并拒绝外站返回',()=>{
 assert.equal(loginPromptTarget('/pages/auth/index','/pages/goods/detail?id=230'),'/pages/goods/detail?id=230');
 for(const target of ['/pages/orders/index','/pages/messages/index?section=reservations','/pages/search/index?keyword=%E7%AF%AE%E7%90%83']){
  assert.equal(loginPromptTarget('/pages/auth/index?redirect='+encodeURIComponent(target)),target);
  assert.equal(loginPromptTarget('/pages/auth/index?redirect='+encodeURIComponent(encodeURIComponent(target))),target);
 }
 assert.equal(loginPromptTarget('/pages/auth/index?redirect=https%3A%2F%2Fexample.com'),'/pages/mine/index');assert.equal(loginPromptTarget('/pages/home/index'),null);
});
test('只有网页外壳实际接收登录事件时才拦截，独立 H5 继续原路由',()=>{
 const priorWindow=globalThis.window,priorDocument=globalThis.document;
 try{
  globalThis.document={documentElement:{classList:{contains:()=>true}}};globalThis.window=new EventTarget();
  assert.equal(requestLoginPrompt('/pages/auth/index'),false);
  const listener=event=>{assert.equal(event.detail.path,'/pages/auth/index');event.preventDefault();};window.addEventListener(loginPromptEvent,listener);
  assert.equal(requestLoginPrompt('/pages/auth/index'),true);assert.equal(requestLoginPrompt('/pages/home/index'),false);
  document.documentElement.classList.contains=()=>false;assert.equal(requestLoginPrompt('/pages/auth/index'),false);
 }finally{if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow;if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;}
});
test('关闭弹窗后丢弃尚未返回的登录，重新打开字段为空',async()=>{
 let resolve;const pending=new Promise(done=>resolve=done),saved=[],routes=[];
 const dependencies={auth:reactive({accessToken:'',user:null}),request:async path=>path==='/captcha/verify'?{captchaToken:'proof'}:pending,saveAuth:value=>saved.push(value),notify(){},go:path=>routes.push(path)};
 const form=createAuthForm(dependencies);form.username.value='student';form.password.value='ExamplePass123';form.captcha.value={captchaId:'image'};form.captchaCode.value='test';const submitted=form.submit();await new Promise(done=>setImmediate(done));form.dispose();resolve({accessToken:'late'});await submitted;
 assert.equal(saved.length,0);assert.equal(routes.length,0);assert.equal(form.password.value,'');
 const reopened=createAuthForm(dependencies);assert.equal(reopened.username.value,'');assert.equal(reopened.password.value,'');assert.equal(reopened.captchaCode.value,'');reopened.dispose();
});
