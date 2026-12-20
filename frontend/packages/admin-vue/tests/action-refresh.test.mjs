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
function workbench(api,confirm=async()=>{}){
  const scope=effectScope(),messages=[],session=ref({userInfo:{id:'1'}}),sessionVersion=ref(0);
  const dependencies={...workspace,resources:{},can:()=>true,refreshAccess:async()=>{},defineAsyncComponent,computed,onMounted:()=>{},onBeforeUnmount:()=>{},reactive,ref,watch,api,session,sessionVersion,saveSession:value=>{sessionVersion.value++;session.value=value;},date:String,amount:String,label:String,tone:()=>'',safeUrl:String,ElMessage:{success:message=>messages.push(message),error:message=>messages.push(message),warning:message=>messages.push(message)},ElMessageBox:{confirm},...Object.fromEntries(['Shop','Tickets','Warning','Refresh','User','Medal','SwitchButton','Search','CircleCheck','ChatLineSquare','DataAnalysis','Grid','School','PriceTag','Key','Wallet','Van','Bell','Document','Star','Picture'].map(name=>[name,{}]))};
  const page=scope.run(()=>new Function(...Object.keys(dependencies),source+';return {tab,rows,total,account,error,loading,drawer,detail,inspect,begin,form,action,actionBusy,submitAction,load,claim,logout};')(...Object.values(dependencies)));
  page.tab.value='goods';
  return {...page,messages,session,sessionVersion,switch:(id='2')=>{sessionVersion.value++;session.value={userInfo:{id}};},close:()=>scope.stop()};
}

test('线下裁决后抽屉显示服务器刷新后的结案状态，不能继续显示旧待裁决记录',async()=>{
  const before={id:'7',status:'PENDING',description:'约定后没有按时赴约'},after={...before,status:'REJECTED',decision:'REJECTED'};
  let saved=false;const requests=[];const page=workbench(async(path,method)=>{requests.push([path,method]);if(path.endsWith('/decide')){saved=true;return null;}if(path==='/admin/meetups/cases/7')return saved?after:before;return path.includes('?')?[after]:null;});
  try{page.tab.value='meetups';page.rows.value=[before];await page.inspect(before);page.begin('decide',page.detail.value);Object.assign(page.form,{result:'REJECTED',reason:'核对双方凭证后不支持投诉'});await page.submitAction();assert.equal(page.detail.value.status,'REJECTED');assert.equal(page.detail.value.decision,'REJECTED');assert.equal(page.action.value,'');assert.ok(requests.some(r=>r[0]==='/admin/meetups/cases/7/decide'));assert.equal(requests.filter(r=>r[0]==='/admin/meetups/cases/7').length,2);}finally{page.close();}
});
test('封禁保存后用户详情显示新状态和原因，而不是保存前的正常状态',async()=>{
  const before={id:'4',status:'NORMAL'},after={...before,status:'BANNED',banReason:'已核实的违规事实'};
  let saved=false;const page=workbench(async path=>{if(path==='/admin/users/ban'){saved=true;return null;}if(path==='/users/4')return saved?after:before;return path.startsWith('/users?')?{content:[after],totalElements:1}:null;});
  try{page.tab.value='users';page.rows.value=[before];await page.inspect(before);page.begin('ban',page.detail.value);page.form.reason='已核实的违规事实';await page.submitAction();assert.equal(page.detail.value.status,'BANNED');assert.equal(page.detail.value.banReason,'已核实的违规事实');}finally{page.close();}
});
test('处理请求仍在进行时重复提交不会再次发出审核请求',async()=>{
  const pending=deferred(),row={id:'9',status:'PENDING'};let mutationCount=0;
  const page=workbench(async(path,method)=>{if(method==='POST'){mutationCount++;await pending.promise;return null;}if(path.startsWith('/goods/pending?'))return{content:[],totalElements:0};return{...row,status:'APPROVED'};});
  try{page.rows.value=[row];await page.inspect(row);page.begin('approveGoods',row);const first=page.submitAction();await page.submitAction();assert.equal(mutationCount,1);pending.resolve();await first;assert.equal(page.detail.value.status,'APPROVED');assert.equal(page.actionBusy.value,false);}finally{page.close();}
});
test('处理成功但列表刷新失败时关闭过期详情，避免继续操作旧状态',async()=>{
  const row={id:'7',status:'PENDING'};
  const page=workbench(async(path,method)=>{if(method==='POST')return null;throw new Error('无法刷新最新数据');});
  try{page.tab.value='meetups';page.rows.value=[row];await page.inspect(row);page.begin('decide',row);Object.assign(page.form,{result:'REJECTED',reason:'根据双方提供的凭证结案'});await page.submitAction();assert.equal(page.drawer.value,false);assert.equal(page.detail.value,null);assert.equal(page.action.value,'');}finally{page.close();}
});
test('切换管理员清空列表和信用账户，旧列表晚到不回填也不解除新加载状态',async()=>{
  const old=deferred(),fresh=deferred();let calls=0;const page=workbench(()=>++calls===1?old.promise:fresh.promise);
  try{page.rows.value=[{id:'old'}];page.account.value={creditScore:90};page.error.value='旧错误';const first=page.load();page.switch();assert.deepEqual(page.rows.value,[]);assert.equal(page.account.value,null);assert.equal(page.error.value,'');assert.equal(page.total.value,0);const second=page.load();old.resolve({content:[{id:'previous'}],totalElements:1});await first;assert.deepEqual(page.rows.value,[]);assert.equal(page.loading.value,true);fresh.resolve({content:[{id:'current'}],totalElements:1});await second;assert.equal(page.rows.value[0].id,'current');assert.equal(page.loading.value,false);}finally{page.close();}
});
test('同一管理员重新登录也会清空上一次会话数据',()=>{
  const page=workbench(async()=>null);try{page.rows.value=[{id:'old'}];page.account.value={creditScore:90};page.error.value='旧错误';page.switch('1');assert.deepEqual(page.rows.value,[]);assert.equal(page.account.value,null);assert.equal(page.error.value,'');}finally{page.close();}
});
test('认领确认弹窗期间切换管理员，不以新管理员身份提交旧确认',async()=>{
  const pending=deferred(),calls=[];const page=workbench(async(...args)=>{calls.push(args);},()=>pending.promise);
  try{const result=page.claim({id:'7'});page.switch();pending.resolve();await result;assert.deepEqual(calls,[]);assert.deepEqual(page.messages,[]);}finally{page.close();}
});
test('旧审核请求完成后不清空新管理员正在提交的动作',async()=>{
  const old=deferred(),fresh=deferred();let mutations=0;const page=workbench(async(path,method)=>{if(method==='POST')return ++mutations===1?old.promise:fresh.promise;if(path.startsWith('/goods/pending?'))return{content:[],totalElements:0};return{id:'new',status:'APPROVED'};});
  try{page.begin('approveGoods',{id:'old'});const first=page.submitAction();page.switch();page.begin('approveGoods',{id:'new'});const second=page.submitAction();old.resolve();await first;assert.equal(page.action.value,'approveGoods');assert.equal(page.actionBusy.value,true);assert.deepEqual(page.messages,[]);fresh.resolve();await second;assert.equal(page.action.value,'');assert.equal(page.actionBusy.value,false);assert.deepEqual(page.messages,['处理结果已保存']);}finally{page.close();}
});
test('旧退出请求晚到不会退出刚切换的新管理员',async()=>{
  const pending=deferred(),calls=[];const page=workbench((...args)=>{calls.push(args);return pending.promise;});
  try{const result=page.logout();page.switch();pending.resolve();await result;assert.equal(page.session.value.userInfo.id,'2');assert.equal(calls.length,1);}finally{page.close();}
});

test('预约争议详情必须读取真实详情接口，不能直接将列表摘要当作详情',async()=>{
 const calls=[],page=workbench(async path=>{calls.push(path);return {id:9,status:'PENDING',buyerId:2,sellerId:3,evidence:[{id:'9-0',fileUrl:'/api/uploads/private.jpg'}]};});
 try{page.tab.value='meetups';await page.inspect({id:9,status:'PENDING'});assert.deepEqual(calls,['/admin/meetups/cases/9']);assert.equal(page.detail.value.evidence[0].id,'9-0');assert.equal(page.detail.value.buyerId,2);}finally{page.close();}
});
