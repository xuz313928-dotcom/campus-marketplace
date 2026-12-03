import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createPageSession, pageAccount } from '../src/lib/page-session.mjs';
const require=createRequire(import.meta.url),vue=require('vue');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const personal=()=>({id:1,username:'tester',nickname:'原昵称',bio:'原简介',avatar:'https://images.example.com/old.jpg',email:'t***@example.com',phone:'138****1234',campusName:'测试校区'});
function page(bindings={}){
  const source=fs.readFileSync(new URL('../src/pages/mine/settings.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import\s.*?from\s*['"][^'"]+['"];?\s*$/gm,'');
  const auth=vue.reactive({accessToken:'test-token',refreshToken:'refresh',user:{id:1,username:'tester'}}),hooks={},routes=[],toasts=[],writes=[];
  const state=vm.runInNewContext(source+'\n;({profile,loaded,loading,loadError,nickname,bio,avatar,avatarFailed,baseline,uploading,saving,profileError,savedMessage,passwordOpen,oldPassword,newPassword,repeatPassword,passwordError,changingPassword,dirty,load,chooseAvatar,saveProfile,togglePassword,changePassword,reset})',{
    ...vue,auth,createPageSession,pageAccount,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onBeforeUnmount:fn=>hooks.unmount=fn,
    request:async(path,method,data)=>{if(method){writes.push({path,method,data:JSON.parse(JSON.stringify(data))});return null;}return personal();},
    requireAuth:()=>!!auth.accessToken,uploadImages:async()=>['/uploads/avatar/new.png'],media:v=>v,
    saveAuth:data=>{auth.accessToken=data.accessToken;auth.refreshToken=data.refreshToken;auth.user=data.userInfo;},
    clearAuth:()=>{auth.accessToken='';auth.refreshToken='';auth.user=null;},go:path=>routes.push(path),notify:message=>toasts.push(message),...bindings
  });
  return {auth,hooks,routes,toasts,writes,...state};
}
function password(h){h.oldPassword.value='OldValue123';h.newPassword.value='NewValue123';h.repeatPassword.value='NewValue123';}

test('资料编辑仅提交改变的公开字段，不回传脱敏联系方式与未改外部头像',async()=>{
  const h=page();await h.load();h.nickname.value=' 新昵称 ';h.bio.value='新简介';await h.saveProfile();
  assert.deepEqual(h.writes,[{path:'/users/profile',method:'PUT',data:{nickname:'新昵称',bio:'新简介'}}]);
  assert.equal(h.profile.value.email,'t***@example.com');assert.equal(h.auth.user.nickname,'新昵称');assert.equal(h.dirty.value,false);assert.equal(h.savedMessage.value,'资料已保存');
});
test('可清空简介，已有空昵称不妨碍仅修改简介',async()=>{
  const calls=[];const h=page({request:async(path,method,data)=>{if(method){calls.push(JSON.parse(JSON.stringify(data)));return;}return {...personal(),nickname:null};}});
  await h.load();h.bio.value='';await h.saveProfile();assert.deepEqual(calls,[{bio:''}]);
});
test('昵称空白与超长简介不提交，保存失败保留用户输入允许重试',async()=>{
  const h=page();await h.load();h.nickname.value='  ';await h.saveProfile();assert.match(h.profileError.value,/昵称/);assert.equal(h.writes.length,0);
  h.nickname.value='新昵称';h.bio.value='文'.repeat(201);await h.saveProfile();assert.match(h.profileError.value,/200/);assert.equal(h.writes.length,0);
  const failing=page({request:async(path,method)=>{if(method)throw Error('保存暂不可用');return personal();}});await failing.load();failing.nickname.value='修改';await failing.saveProfile();assert.equal(failing.nickname.value,'修改');assert.equal(failing.dirty.value,true);assert.equal(failing.saving.value,false);assert.equal(failing.profileError.value,'保存暂不可用');
});
test('资料响应异常或不是当前账号时不允许编辑保存',async()=>{
  for(const response of [null,[],{}, {...personal(),id:2}]){
    const h=page({request:async()=>response});await h.load();assert.equal(h.loaded.value,false);assert.ok(h.loadError.value);assert.equal(h.loading.value,false);
  }
});
test('头像复用avatar上传，只接受本站图片路径，取消选择不报错',async()=>{
  const calls=[];const h=page({uploadImages:async(...args)=>{calls.push(args);return ['/uploads/avatar/new.png'];}});await h.load();await h.chooseAvatar();assert.deepEqual(calls,[['avatar',1]]);assert.equal(h.avatar.value,'/uploads/avatar/new.png');await h.saveProfile();assert.deepEqual(h.writes[0].data,{avatar:'/uploads/avatar/new.png'});
  for(const url of ['https://example.com/a.jpg','/uploads/../private.png','javascript:alert(1)','/uploads/avatar/file.svg']){
    const bad=page({uploadImages:async()=>[url]});await bad.load();await bad.chooseAvatar();assert.equal(bad.avatar.value,personal().avatar);assert.ok(bad.profileError.value);
  }
  const cancelled=page({uploadImages:async()=>{throw {errMsg:'chooseImage:fail cancel'};}});await cancelled.load();await cancelled.chooseAvatar();assert.equal(cancelled.profileError.value,'');assert.equal(cancelled.uploading.value,false);
});
test('云端返回的/api/uploads头像可预览和保存，不再误判为上传结果异常',async()=>{
  const url='/api/uploads/4c2a9865-1f3b-47f9-b49e-a8120d5db465.webp';
  const h=page({uploadImages:async()=>[url]});await h.load();h.avatarFailed.value=true;await h.chooseAvatar();
  assert.equal(h.avatar.value,url);assert.equal(h.avatarFailed.value,false);assert.equal(h.profileError.value,'');assert.equal(h.dirty.value,true);
  await h.saveProfile();assert.deepEqual(h.writes[0],{path:'/users/profile',method:'PUT',data:{avatar:url}});assert.equal(h.auth.user.avatar,url);assert.equal(h.dirty.value,false);
  const bad=page({uploadImages:async()=>['/api/uploads/../secret.png']});await bad.load();await bad.chooseAvatar();assert.equal(bad.avatar.value,personal().avatar);assert.ok(bad.profileError.value);assert.equal(bad.writes.length,0);
});

test('原生选择头像临时隐藏后可继续，隐藏期间结果延迟到页面显示',async()=>{
  const upload=deferred(),h=page({uploadImages:()=>upload.promise});await h.load();const choosing=h.chooseAvatar();h.hooks.hide();upload.resolve(['/uploads/avatar/picked.jpg']);await choosing;
  assert.equal(h.avatar.value,personal().avatar);h.hooks.show();assert.equal(h.avatar.value,'/uploads/avatar/picked.jpg');assert.equal(h.uploading.value,false);
  const upload2=deferred(),h2=page({uploadImages:()=>upload2.promise});await h2.load();const choosing2=h2.chooseAvatar();h2.hooks.hide();h2.hooks.show();upload2.resolve(['/uploads/avatar/returned.jpg']);await choosing2;assert.equal(h2.avatar.value,'/uploads/avatar/returned.jpg');
});
test('头像上传期间切账号或真实卸载丢弃结果，不恢复私人草稿',async()=>{
  for(const reason of ['account','unmount']){
    const upload=deferred(),h=page({uploadImages:()=>upload.promise});await h.load();const choosing=h.chooseAvatar();
    if(reason==='account')h.auth.user={id:2,username:'new'};else h.hooks.unmount();
    upload.resolve(['/uploads/avatar/late.jpg']);await choosing;assert.equal(h.avatar.value,'');assert.equal(h.loaded.value,false);assert.equal(h.uploading.value,false);
  }
});
test('资料保存期间重复点击只写一次，切账号后的响应不覆盖新账号',async()=>{
  const save=deferred();let calls=0;const h=page({request:async(path,method)=>{if(method){calls++;return save.promise;}return personal();}});await h.load();h.nickname.value='待保存';const pending=h.saveProfile();await h.saveProfile();assert.equal(calls,1);h.auth.user={id:2,username:'new'};save.resolve(null);await pending;assert.equal(h.auth.user.username,'new');assert.equal(h.savedMessage.value,'');assert.equal(h.loaded.value,false);
});
test('资料读取期间切账号及保存期间离页丢弃迟到响应',async()=>{
  const read=deferred(),h=page({request:()=>read.promise});const pending=h.load();h.auth.user={id:2,username:'new'};read.resolve(personal());await pending;assert.equal(h.loaded.value,false);assert.equal(h.nickname.value,'');
  const save=deferred(),h2=page({request:async(path,method)=>method?save.promise:personal()});await h2.load();h2.nickname.value='待保存';const saving=h2.saveProfile();h2.hooks.hide();save.resolve(null);await saving;assert.equal(h2.savedMessage.value,'');assert.equal(h2.loaded.value,false);assert.equal(h2.auth.user.nickname,undefined);
});
test('修改密码校验长度、大小写数字、一致性及与旧密码不同',async()=>{
  const h=page();await h.load();password(h);h.newPassword.value='weak';await h.changePassword();assert.match(h.passwordError.value,/8–32/);
  password(h);h.repeatPassword.value='different';await h.changePassword();assert.match(h.passwordError.value,/不一致/);
  password(h);h.newPassword.value=h.oldPassword.value;h.repeatPassword.value=h.oldPassword.value;await h.changePassword();assert.match(h.passwordError.value,/相同/);assert.equal(h.writes.length,0);
});
test('修改密码真实PUT成功后清除密码和登录状态，跳转重新登录',async()=>{
  const h=page();await h.load();password(h);await h.changePassword();assert.equal(h.writes.length,1);assert.equal(h.writes[0].path,'/users/password');assert.equal(h.writes[0].method,'PUT');assert.deepEqual(Object.keys(h.writes[0].data).sort(),['newPassword','oldPassword']);assert.equal(h.auth.accessToken,'');assert.equal(h.newPassword.value,'');assert.equal(h.oldPassword.value,'');assert.deepEqual(h.routes,['/pages/auth/index']);
});
test('密码请求失败清空敏感输入并可再次提交，不退出账号',async()=>{
  const h=page({request:async(path,method)=>{if(method)throw Error('旧密码不正确');return personal();}});await h.load();password(h);await h.changePassword();assert.equal(h.oldPassword.value,'');assert.equal(h.newPassword.value,'');assert.equal(h.repeatPassword.value,'');assert.equal(h.passwordError.value,'旧密码不正确');assert.equal(h.changingPassword.value,false);assert.equal(h.auth.accessToken,'test-token');
});
test('密码提交期间临时隐藏保留操作锁，成功清会话且回到本页才跳登录',async()=>{
  const write=deferred();let calls=0;const h=page({request:async(path,method)=>{if(method){calls++;return write.promise;}return personal();}});await h.load();password(h);const pending=h.changePassword();h.hooks.hide();assert.equal(h.changingPassword.value,true);assert.equal(h.oldPassword.value,'');await h.changePassword();assert.equal(calls,1);write.resolve(null);await pending;assert.equal(h.auth.accessToken,'');assert.deepEqual(h.routes,[]);h.hooks.show();assert.deepEqual(h.routes,['/pages/auth/index']);
});
test('密码提交期间换账号不能退出新账号，卸载后成功仍清同账号且不抢导航',async()=>{
  for(const reason of ['account','unmount']){
    const write=deferred(),h=page({request:async(path,method)=>method?write.promise:personal()});await h.load();password(h);const pending=h.changePassword();
    if(reason==='account')h.auth.user={id:2,username:'new'};else h.hooks.unmount();
    write.resolve(null);await pending;assert.equal(h.auth.accessToken,reason==='account'?'test-token':'');assert.deepEqual(h.routes,[]);assert.equal(h.oldPassword.value,'');
  }
});

test('密码请求页面卸载后出现新登录会话，旧成功响应不清新令牌',async()=>{
  const write=deferred(),h=page({request:async(path,method)=>method?write.promise:personal()});await h.load();password(h);const pending=h.changePassword();h.hooks.unmount();h.auth.accessToken='new-login-token';write.resolve(null);await pending;assert.equal(h.auth.accessToken,'new-login-token');assert.deepEqual(h.routes,[]);
});


test('未编辑资料时回到设置页重新读取后台最新数据',async()=>{
 let current=personal(),reads=0;const h=page({request:async()=>{reads++;return {...current};}});
 await h.load();current={...current,nickname:'后台已更新',bio:'最新简介'};
 await h.hooks.show();assert.equal(reads,2);assert.equal(h.nickname.value,'后台已更新');assert.equal(h.bio.value,'最新简介');
});

test('设置页返回时保留未保存资料，不用服务器内容覆盖草稿',async()=>{
 let reads=0;const h=page({request:async()=>{reads++;return personal();}});await h.load();h.nickname.value='未保存的输入';
 h.hooks.hide();await h.hooks.show();assert.equal(reads,1);assert.equal(h.nickname.value,'未保存的输入');
});
