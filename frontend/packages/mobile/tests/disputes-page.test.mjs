import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {usePagedList} from '../src/lib/paged-list.mjs';
import {createPageSession,pageAccount} from '../src/lib/page-session.mjs';
const vue=createRequire(import.meta.url)('vue');
const source=fs.readFileSync(new URL('../src/pages/disputes/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/import[\s\S]*?from\s*['"][^'"]+['"];?/g,'');
const caseRow=(id=5,orderId=11)=>({id,orderId,disputeCode:'CASE-'+id,status:'NEGOTIATING'});
const response=(rows=[],extra={})=>({content:rows,totalElements:rows.length,size:20,last:true,...extra});
const pending=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject};};
function page(request=async path=>path.includes('?')?response():caseRow(),options={}) {
 const auth=vue.reactive({accessToken:'first',user:{id:1}}),hooks={},messages=[],scope=vue.effectScope();
 const value=scope.run(()=>vm.runInNewContext(source+';({items,selected,appeals,arbitrationText,disputeType,description,appealReason,busy,loading,detailLoading,error,actionError,load,select,backToList,create,addEvidence,escalate,appeal,cases:typeof cases===\'undefined\'?null:cases})',{
  ...vue,auth,request,usePagedList,createPageSession,pageAccount,requireAuth:()=>!!auth.accessToken,
  query:params=>'?'+new URLSearchParams(Object.entries(params).filter(([,value])=>value!==''&&value!=null)),
  notify:message=>messages.push(message),time:String,uploadImages:options.uploadImages||(async()=>[]),
  onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onBeforeUnmount:fn=>hooks.unmount=fn
 }));
 hooks.load({orderId:'11'});
 return{...value,auth,hooks,messages,close:()=>scope.stop()};
}

test('订单纠纷从服务器按订单过滤，分页不只查看前50条',async()=>{
 const calls=[];const h=page(async path=>{calls.push(path);return path.startsWith('/disputes?')?response([caseRow()],{totalElements:21,last:false}):response();});
 try{await h.load();const url=new URL(calls.find(x=>x.startsWith('/disputes?')),'https://local.test');assert.equal(url.searchParams.get('orderId'),'11');assert.equal(url.searchParams.get('page'),'0');assert.ok(h.cases);await h.cases.more();assert.ok(calls.some(x=>x.startsWith('/disputes?')&&new URL(x,'https://local.test').searchParams.get('page')==='1'));}finally{h.close();}
});
test('切换账号立即清掉纠纷、申诉、描述和证据详情',async()=>{
 const h=page(async path=>path.startsWith('/disputes?')?response([caseRow()]):path.startsWith('/appeals/my?')?response([{id:7,targetType:'DISPUTE_DECISION',targetId:5}]):caseRow());
 try{await h.load();await h.select(5);h.description.value='旧说明';h.appealReason.value='旧申诉';h.auth.user={id:2};assert.equal(h.items.value.length,0);assert.equal(h.appeals.value.length,0);assert.equal(h.selected.value,null);assert.equal(h.description.value,'');assert.equal(h.appealReason.value,'');}finally{h.close();}
});
test('离页后详情慢响应不能显示旧案件，也不能阻塞下次操作',async()=>{
 const wait=pending();const h=page(()=>wait.promise);try{const task=h.select(5);h.hooks.hide();wait.resolve(caseRow());await task;assert.equal(h.selected.value,null);assert.equal(h.detailLoading.value,false);}finally{h.close();}
});
test('提交纠纷途中换账号，不回填详情、不清掉新账号输入、不弹旧账号成功提示',async()=>{
 const wait=pending(),calls=[];const h=page((path,method)=>{calls.push([path,method]);return method==='POST'?wait.promise:Promise.resolve(response());});
 try{h.description.value='这是本次交易的真实问题说明，商品与约定描述存在明显差异。';const task=h.create();h.auth.user={id:2};h.description.value='新账号内容';wait.resolve(6);await task;assert.equal(h.description.value,'新账号内容');assert.equal(calls.length,1);assert.equal(h.messages.length,0);assert.equal(h.busy.value,false);}finally{h.close();}
});
test('上传凭证选择期间换账号，停止把文件提交到旧案件',async()=>{
 const wait=pending(),calls=[];const h=page(async(path,method)=>{calls.push([path,method]);return caseRow();},{uploadImages:()=>wait.promise});
 try{await h.select(5);const task=h.addEvidence();h.auth.user={id:2};wait.resolve([{url:'/private.png',name:'evidence.png',size:123}]);await task;assert.equal(calls.filter(([,method])=>method==='POST').length,0);assert.equal(h.messages.length,0);}finally{h.close();}
});
test('详情身份不符或响应畸形时清掉旧案件并显示错误',async()=>{
 let bad=false;const h=page(async()=>bad?{id:99}:caseRow());try{await h.select(5);bad=true;await h.select(5);assert.equal(h.selected.value,null);assert.ok(h.actionError.value);}finally{h.close();}
});


test('详情只读取当前案件的本人申诉，退款回执状态如实展示',async()=>{
 const calls=[];const h=page(async path=>{calls.push(path);return path.includes('?')?response():{...caseRow(),arbitrationResult:'FULL_REFUND',arbitration:{executed:false}};});
 try{await h.select(5);const url=new URL(calls.find(path=>path.startsWith('/appeals/my?')),'https://local.test');assert.equal(url.searchParams.get('targetType'),'DISPUTE_DECISION');assert.equal(url.searchParams.get('targetId'),'5');assert.match(h.arbitrationText.value,/等待渠道执行/);h.selected.value.arbitration.executed=true;assert.match(h.arbitrationText.value,/退款已执行/);assert.doesNotMatch(h.arbitrationText.value,/等待/);}finally{h.close();}
});
test('提交成功保留服务端案件编号，读取详情并刷新本订单列表',async()=>{
 const calls=[];const h=page(async(path,method,body)=>{calls.push([path,method,body]);if(method==='POST')return 6;if(path==='/disputes/6')return caseRow(6);return response();});
 try{h.disputeType.value='QUALITY_ISSUE';h.description.value='本次收到的商品与描述不同，屏幕有明显破损，已提供交易记录。';await h.create();assert.equal(calls[0][0],'/disputes');assert.equal(calls[0][2].orderId,'11');assert.equal(calls[0][2].disputeType,'QUALITY_ISSUE');assert.equal(h.selected.value.id,6);assert.equal(h.description.value,'');assert.equal(h.messages.length,1);assert.equal(h.busy.value,false);}finally{h.close();}
});
test('申诉记录读取失败时保留案件，禁止重复提交申诉',async()=>{
 let posts=0;const h=page(async(path,method)=>{if(method==='POST'){posts++;return 7;}if(path.startsWith('/appeals/my?'))throw Error('申诉暂不可读');return {...caseRow(),status:'COMPLETED'};});
 try{await h.select(5);h.appealReason.value='补充的证据足以证明原商品与描述不符。';await h.appeal();assert.equal(h.selected.value.id,5);assert.equal(posts,0);}finally{h.close();}
});
test('第一张凭证提交途中切换账号，后续凭证不再提交',async()=>{
 const wait=pending(),calls=[];const h=page(async(path,method)=>{calls.push([path,method]);if(method==='POST')return wait.promise;return path.includes('?')?response():caseRow();},{uploadImages:async()=>[{url:'/1.png',name:'1.png',size:1},{url:'/2.png',name:'2.png',size:2}]});
 try{await h.select(5);const task=h.addEvidence();await Promise.resolve();h.auth.user={id:2};wait.resolve(10);await task;assert.ok(calls.filter(([,method])=>method==='POST').length<=1);assert.equal(h.messages.length,0);assert.equal(h.selected.value,null);}finally{h.close();}
});

test('overturned dispute identifies former decision and preserves an executed refund',async()=>{
 const h=page(async path=>path.includes('?')?response():{...caseRow(),status:'COMPLETED',appealStatus:'OVERTURNED',arbitrationResult:'FULL_REFUND',arbitration:{executed:true}});
 try{await h.select(5);assert.match(h.arbitrationText.value,/已撤销.*原裁决.*全额退款/);assert.match(h.arbitrationText.value,/原退款结果保留/);assert.doesNotMatch(h.arbitrationText.value,/等待渠道执行/);}finally{h.close()}
});
test('overturned non-refund decision does not claim a payment action',async()=>{
 const h=page(async path=>path.includes('?')?response():{...caseRow(),status:'COMPLETED',appealStatus:'OVERTURNED',arbitrationResult:'REJECT'});
 try{await h.select(5);assert.equal(h.arbitrationText.value,'已撤销（原裁决：驳回申请）');}finally{h.close()}
});


test('通知携带案件编号可直接读取详情，返回列表后不会再次自动打开',async()=>{
 const calls=[];const h=page(async path=>{calls.push(path);return path.includes('?')?response([caseRow()]):caseRow();});
 try{h.hooks.load({id:'5'});await h.load();assert.equal(h.selected.value.id,5);assert.ok(calls.includes('/disputes/5'));await h.backToList();assert.equal(h.selected.value,null);assert.equal(calls.filter(path=>path==='/disputes/5').length,1);}finally{h.close();}
});
test('畸形案件通知链接不发起列表和详情请求',async()=>{
 let calls=0;const h=page(async()=>{calls++;return response();});try{h.hooks.load({id:'5&other=1'});await h.load();assert.ok(h.error.value);assert.equal(calls,0);}finally{h.close();}
});
