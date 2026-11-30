import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as vue from 'vue';
import * as authForm from '../src/lib/auth-form.mjs';
import {createAuthForm} from '../src/lib/auth-controller.mjs';
const source=fs.readFileSync(new URL('../src/pages/auth/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
function page(handler=async()=>({})){const hooks={},calls=[],routes=[],notices=[],saved=[],titles=[],auth=vue.reactive({accessToken:'',user:null});const state=vm.runInNewContext(source+';({vAuthField,mode,username,password,email,captchaCode,captcha,captchaLoading,busy,error,needs2FA,twoFactorCode,loadCaptcha,changeMode,submit,verifyTwoFactor,confirmation,emailCode,returnTo,capabilities,codeSent,countdown,sending,success,sendEmailCode,openReset,codeError,codeNotice})',{
 uni:{setNavigationBarTitle:({title})=>titles.push(title)},...vue,...authForm,createAuthForm:deps=>createAuthForm({...deps,setInterval:(fn,ms)=>{const timer=setInterval(fn,ms);timer.unref();return timer;}}),setInterval:(fn,ms)=>{const timer=setInterval(fn,ms);timer.unref();return timer;},clearInterval,auth,onLoad:fn=>hooks.load=fn,onUnload:fn=>hooks.unload=fn,
 request:async(...args)=>{calls.push(args);return handler(...args);},saveAuth:value=>saved.push(value),go:path=>routes.push(path),notify:x=>notices.push(x)
});return{...state,hooks,calls,routes,notices,saved,titles,auth};}
function loginDraft(h){h.username.value='student';h.password.value='ExamplePass123';h.captcha.value={captchaId:'challenge'};h.captchaCode.value='ABCD';}

test('验证码验证期间退出登录页，不再发送登录请求或恢复敏感输入',async()=>{
 const pending=deferred(),h=page(()=>pending.promise);loginDraft(h);const action=h.submit();h.hooks.unload();pending.resolve({captchaToken:'test-proof'});await action;
 assert.equal(h.calls.length,1);assert.equal(h.saved.length,0);assert.equal(h.routes.length,0);assert.equal(h.password.value,'');assert.equal(h.busy.value,false);
});
test('登录响应晚于页面卸载或换账号，不保存旧会话也不抢导航',async()=>{
 for(const reason of ['unload','account']){const pending=deferred(),h=page(async path=>path==='/captcha/verify'?{captchaToken:'test-proof'}:pending.promise);loginDraft(h);const action=h.submit();await new Promise(r=>setImmediate(r));
 if(reason==='unload')h.hooks.unload();else{h.auth.accessToken='new-session';h.auth.user={id:2};}
 pending.resolve({accessToken:'old-response',userInfo:{id:1}});await action;assert.equal(h.saved.length,0);assert.equal(h.routes.length,0);assert.equal(h.notices.length,0);
 }
});
test('验证码换到注册模式后旧失败不能打断注册，切回登录重新加载',async()=>{
 const pending=deferred();let n=0;const h=page(path=>path==='/auth/capabilities'?{}:++n===1?pending.promise:Promise.resolve({captchaId:'new-image',imageBase64:'image'}));
 const first=h.hooks.load();h.changeMode({currentIndex:1});pending.reject(Error('旧验证码加载失败'));await first;assert.equal(h.error.value,'');assert.equal(h.captchaLoading.value,false);
 await h.changeMode({currentIndex:0});await new Promise(r=>setImmediate(r));assert.equal(h.captcha.value.captchaId,'new-image');
});
test('注册成功晚于离页不弹通知，登录成功只保存一次并清空敏感字段',async()=>{
 const pending=deferred(),h=page(()=>pending.promise);loginDraft(h);h.mode.value='register';h.confirmation.value=h.password.value;h.email.value='test@campus.edu.cn';const action=h.submit();h.hooks.unload();pending.resolve({});await action;assert.equal(h.notices.length,0);assert.equal(h.password.value,'');
 const okay=page(async path=>path==='/captcha/verify'?{captchaToken:'test-proof'}:{accessToken:'login-session',userInfo:{id:1}});loginDraft(okay);const a=okay.submit();await okay.submit();await a;assert.equal(okay.saved.length,1);assert.deepEqual(okay.routes,['/pages/mine/index']);assert.equal(okay.password.value,'');assert.equal(okay.busy.value,false);
});
test('两步验证离页响应不能保存登录，响应缺少有效令牌则允许重试',async()=>{
 const pending=deferred(),h=page(()=>pending.promise);loginDraft(h);h.needs2FA.value=true;h.twoFactorCode.value='123456';const action=h.verifyTwoFactor();h.hooks.unload();pending.resolve({accessToken:'old-response'});await action;assert.equal(h.saved.length,0);assert.equal(h.twoFactorCode.value,'');
 const bad=page(async()=>({accessToken:'   '}));loginDraft(bad);bad.needs2FA.value=true;bad.twoFactorCode.value='123456';await bad.verifyTwoFactor();assert.equal(bad.saved.length,0);assert.ok(bad.error.value);assert.equal(bad.busy.value,false);
});

test('账号状态切换会解除旧页面操作锁，旧验证码与失败不能污染新状态',async()=>{
 const pending=deferred(),h=page(()=>pending.promise);const captcha=h.hooks.load();h.password.value='ExamplePass123';h.auth.accessToken='new-session';h.auth.user={id:9};
 assert.equal(h.captchaLoading.value,false);assert.equal(h.password.value,'');pending.reject(Error('旧会话网络失败'));await captcha;assert.equal(h.error.value,'');assert.equal(Object.keys(h.captcha.value).length,0);
 const verify=deferred(),h2=page(()=>verify.promise);loginDraft(h2);const action=h2.submit();h2.auth.accessToken='new-session';assert.equal(h2.busy.value,false);verify.resolve({captchaToken:'old-proof'});await action;assert.equal(h2.calls.length,1);assert.equal(h2.saved.length,0);
});


test('注册确认密码和密码强度先校验，不提交无效数据',async()=>{
 const h=page();loginDraft(h);h.mode.value='register';h.email.value='me@campus.edu.cn';h.confirmation.value='different';await h.submit();assert.equal(h.calls.length,0);assert.match(h.error.value,/不一致/);h.password.value='weak';h.confirmation.value='weak';await h.submit();assert.match(h.error.value,/大小写/);assert.equal(h.calls.length,0);
});
test('注册可直接登录并返回原商品，外站跳转被拒绝',async()=>{
 const h=page(async p=>p==='/captcha/verify'?{captchaToken:'proof'}:{accessToken:'registration-session',registered:true,userInfo:{id:1}});loginDraft(h);h.mode.value='register';h.email.value='me@campus.edu';h.confirmation.value=h.password.value;h.returnTo.value=authForm.safeReturnPath(encodeURIComponent('/pages/goods/detail?id=49'));await h.submit();assert.equal(h.saved.length,1);assert.deepEqual(h.routes,['/pages/goods/detail?id=49']);assert.equal(h.confirmation.value,'');for(const bad of ['https://evil.test','//evil.test','/pages/auth/index','/pages/../admin','%'])assert.equal(authForm.safeReturnPath(bad),'/pages/mine/index');
});
test('未配置发信不假报发送成功；发送失败不启动倒计时',async()=>{
 const h=page();h.mode.value='reset';h.email.value='me@campus.edu';await h.sendEmailCode();assert.equal(h.calls.length,0);assert.equal(h.countdown.value,0);assert.match(h.error.value,/尚未开通/);
 const bad=page(async p=>{if(p==='/captcha/verify')return{captchaToken:'proof'};if(p==='/captcha/image')return{captchaId:'new'};throw Error('邮件未能发送');});loginDraft(bad);bad.mode.value='reset';bad.email.value='me@campus.edu';bad.capabilities.value={emailCodeAvailable:true,passwordResetAvailable:true};await bad.sendEmailCode();assert.equal(bad.codeSent.value,false);assert.equal(bad.countdown.value,0);assert.equal(bad.success.value,'');assert.match(bad.error.value,/邮件未能发送/);
});
test('验证码发送与重置密码完成后返回登录，不保留敏感输入',async()=>{
 const h=page(async p=>p==='/captcha/verify'?{captchaToken:'proof'}:p.includes('/code/email')?{accepted:true,resendAfterSeconds:60}:p==='/captcha/image'?{captchaId:'new'}:{reset:true});loginDraft(h);h.mode.value='reset';h.email.value='me@campus.edu';await vue.nextTick();h.capabilities.value={emailCodeAvailable:true,passwordResetAvailable:true};await h.sendEmailCode();assert.equal(h.codeSent.value,true);assert.equal(h.countdown.value,60);h.confirmation.value=h.password.value;h.emailCode.value='123456';await h.submit();assert.equal(h.mode.value,'login');assert.equal(h.username.value,'me@campus.edu');assert.equal(h.password.value,'');assert.match(h.success.value,/密码已重置/);h.hooks.unload();
});


test('桌面深链重复编码后，登录仍返回原订单或预约，并保留目标查询编码',async()=>{
 for(const path of ['/pages/orders/index','/pages/messages/index?section=reservations','/pages/goods/detail?id=49','/pages/search/index?keyword=%E7%AF%AE%E7%90%83']){
  for(const depth of [0,1,2,3]){
   let redirect=path;for(let i=0;i<depth;i++)redirect=encodeURIComponent(redirect);
   const h=page(async p=>p==='/captcha/verify'?{captchaToken:'proof'}:p==='/auth/login'?{accessToken:'session'}:{});
   await h.hooks.load({redirect});loginDraft(h);await h.submit();assert.deepEqual(h.routes,[path]);h.hooks.unload();
  }
 }
});

test('重复编码的外站地址、畸形地址和认证页不能成为登录返回位置',()=>{
 for(const path of ['https://example.com','//example.com','/pages/auth/index','/pages/AUTH/index','/pages/../admin','%']){
  for(const depth of [0,1,2]){
   let value=path;for(let i=0;i<depth;i++)value=encodeURIComponent(value);
   assert.equal(authForm.safeReturnPath(value),'/pages/mine/index');
  }
 }
});

test('普通邮箱获取验证码走真实发送接口，结果紧邻发送按钮，修改邮箱清空旧结果',async()=>{
 const h=page(async p=>p==='/captcha/verify'?{captchaToken:'proof'}:p==='/auth/register/code'?{accepted:true,resendAfterSeconds:60}:{});
 loginDraft(h);h.mode.value='register';h.email.value='reader@gmail.com';await vue.nextTick();h.capabilities.value={emailCodeAvailable:true,registrationEmailCodeRequired:true,campusEmailOnly:false};
 await h.sendEmailCode();assert.equal(h.calls[1][0],'/auth/register/code');assert.equal(h.calls[1][2].email,'reader@gmail.com');assert.equal(h.countdown.value,60);assert.match(h.codeNotice.value,/已发送/);assert.equal(h.codeError.value,'');
 h.email.value='other@163.com';await vue.nextTick();assert.equal(h.codeNotice.value,'');assert.equal(h.countdown.value,0);h.hooks.unload();
});
test('域名限制、缺图形验证码和发信失败均在按钮附近明确提示，不假报成功',async()=>{
 const h=page();h.mode.value='register';h.email.value='reader@gmail.com';await vue.nextTick();h.capabilities.value={emailCodeAvailable:true,campusEmailOnly:true};await h.sendEmailCode();assert.match(h.codeError.value,/校园/);assert.equal(h.calls.length,0);
 h.capabilities.value={emailCodeAvailable:true,campusEmailOnly:false};await h.sendEmailCode();assert.match(h.codeError.value,/图形验证码/);assert.equal(h.countdown.value,0);h.hooks.unload();
 const fail=page(async p=>{if(p==='/captcha/verify')return{captchaToken:'proof'};if(p==='/captcha/image')return{captchaId:'new'};throw Error('邮件未能发送');});loginDraft(fail);fail.mode.value='register';fail.email.value='reader@qq.com';await vue.nextTick();fail.capabilities.value={emailCodeAvailable:true,campusEmailOnly:false};await fail.sendEmailCode();assert.match(fail.codeError.value,/邮件未能发送/);assert.equal(fail.codeNotice.value,'');assert.equal(fail.countdown.value,0);fail.hooks.unload();
});


function nativeField(){
 const input=Object.assign(new EventTarget(),{value:'',readOnly:false});
 return{input,element:{querySelector:()=>input}};
}
test('前台账号密码首次只允许主动输入，鼠标、触屏或键盘焦点均能解锁',()=>{
 for(const type of ['pointerdown','focus']){
  const h=page(),{input,element}=nativeField();
  h.vAuthField(element,{value:{name:'username',autocomplete:'username',manualEntry:true}});
  assert.equal(input.id,'auth-username');assert.equal(input.name,'campus-market-username');
  assert.equal(input.autocomplete,'section-campusmarket username');assert.equal(input.readOnly,true);
  input.dispatchEvent(new Event(type));assert.equal(input.readOnly,false);
  input.value='student';
  h.vAuthField(element,{value:{name:'username',autocomplete:'username',manualEntry:true}});
  assert.equal(input.readOnly,false);assert.equal(input.value,'student');
 }
});
test('注册、重置、验证码保持原生输入语义，更新表单不会锁住已输入密码',()=>{
 const h=page(),{input,element}=nativeField();
 h.vAuthField(element,{value:{name:'password',autocomplete:'current-password',manualEntry:true}});
 assert.equal(input.readOnly,true);input.dispatchEvent(new Event('focus'));input.value='ExamplePass123';
 h.vAuthField(element,{value:{name:'password',autocomplete:'current-password',manualEntry:true}});
 assert.equal(input.value,'ExamplePass123');assert.equal(input.readOnly,false);
 for(const [name,autocomplete] of [['password','new-password'],['email','email'],['email-code','one-time-code'],['captcha','off']]){
  const field=nativeField();h.vAuthField(field.element,{value:{name,autocomplete}});
  assert.equal(field.input.readOnly,false);
  assert.equal(field.input.autocomplete,autocomplete==='off'?'off':'section-campusmarket '+autocomplete);
 }
 h.vAuthField(element,{value:{name:'password',autocomplete:'new-password'}});
 assert.equal(input.readOnly,false);
});
test('后台表单拥有独立的账号标识，仍支持正确的密码管理器语义',()=>{
 const admin=fs.readFileSync(new URL('../../admin-vue/src/App.vue',import.meta.url),'utf8');
 assert.match(admin,/name="campus-admin-login"/);
 assert.match(admin,/name="campus-admin-username"[^>]*autocomplete="section-campusadmin username"/);
 assert.match(admin,/name="campus-admin-password"[^>]*autocomplete="section-campusadmin current-password"/);
});


test('mobile navigation title follows registration and password reset', async () => {
 const h=page();assert.equal(h.titles.at(-1),'登录校园集市');
 h.mode.value='register';await vue.nextTick();assert.equal(h.titles.at(-1),'创建账号');
 h.mode.value='reset';await vue.nextTick();assert.equal(h.titles.at(-1),'找回密码');
 h.hooks.unload();
});
