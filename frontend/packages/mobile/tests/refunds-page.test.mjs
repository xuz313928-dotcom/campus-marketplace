import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {usePagedList} from '../src/lib/paged-list.mjs';
import {pageAccount} from '../src/lib/page-session.mjs';
const vue=createRequire(import.meta.url)('vue');
const source=fs.readFileSync(new URL('../src/pages/refunds/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'');
const row=(number='RFD1')=>({refundNo:number,orderNo:'ORD1',amount:'10.00',status:'APPLIED',reason:'商品有瑕疵'});
const response=(content=[row()],extra={})=>({content,totalElements:content.length,size:20,last:true,...extra});
const pending=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject};};
function page(request=async()=>response()) {
 const auth=vue.reactive({accessToken:'first',user:{id:1}}),hooks={},routes=[],scope=vue.effectScope();
 const value=scope.run(()=>vm.runInNewContext(source+';({expandedReasons,toggleReason,items,error,loading,load,status:typeof status===\'undefined\'?null:status,keyword:typeof keyword===\'undefined\'?null:keyword,refunds:typeof refunds===\'undefined\'?null:refunds,search:typeof search===\'undefined\'?null:search,openOrder:typeof openOrder===\'undefined\'?null:openOrder})',{
  ...vue,auth,request,usePagedList,pageAccount,requireAuth:()=>!!auth.accessToken,
  query:params=>'?'+new URLSearchParams(Object.entries(params).filter(([,value])=>value!==''&&value!=null)),
  go:path=>routes.push(path),money:String,time:String,
  onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onBeforeUnmount:fn=>hooks.unmount=fn
 }));
 return{...value,auth,hooks,routes,close:()=>scope.stop()};
}

test('售后记录按真实分页继续加载，不截断在前50条',async()=>{
 const calls=[];const h=page(async path=>{calls.push(path);return response([row(calls.length===1?'RFD1':'RFD2')],{totalElements:21,last:calls.length>1});});
 try{await h.load();assert.equal(new URL(calls[0],'https://local.test').searchParams.get('page'),'0');assert.ok(h.refunds);await h.refunds.more();assert.equal(new URL(calls[1],'https://local.test').searchParams.get('page'),'1');assert.deepEqual(Array.from(h.items.value,x=>x.refundNo),['RFD1','RFD2']);}finally{h.close();}
});
test('售后关键词与状态从第一页组合查询，翻页保留已提交关键词',async()=>{
 const calls=[];const h=page(async path=>{calls.push(path);return response([row()],{totalElements:40,last:false});});
 try{assert.ok(h.keyword&&h.status&&h.search);h.keyword.value=' ORD1 ';h.status.value='FAILED';await h.search();let url=new URL(calls[0],'https://local.test');assert.equal(url.searchParams.get('keyword'),'ORD1');assert.equal(url.searchParams.get('status'),'FAILED');h.keyword.value='未提交草稿';await h.refunds.more();url=new URL(calls.at(-1),'https://local.test');assert.equal(url.searchParams.get('keyword'),'ORD1');assert.equal(url.searchParams.get('page'),'1');}finally{h.close();}
});
test('切换账号立即移除旧售后记录与筛选，旧响应不能回填',async()=>{
 const wait=pending();let first=true;const h=page(()=>{if(first){first=false;return Promise.resolve(response());}return wait.promise;});
 try{await h.load();const task=h.load();h.auth.user={id:2};assert.equal(h.items.value.length,0);wait.resolve(response([row('OLD-PRIVATE')]));await task;assert.equal(h.items.value.length,0);assert.equal(h.error.value,'');assert.equal(h.loading.value,false);}finally{h.close();}
});
test('退出登录或离页后，不接受正在返回的私有售后记录',async()=>{
 for(const leave of [h=>{h.auth.accessToken='';},h=>h.hooks.hide(),h=>h.hooks.unmount()]){const wait=pending();const h=page(()=>wait.promise);try{const task=h.load();leave(h);wait.resolve(response());await task;assert.equal(h.items.value.length,0);assert.equal(h.loading.value,false);}finally{h.close();}}
});
test('畸形售后响应显示读取失败，不显示假空列表或零元记录',async()=>{
 for(const invalid of [null,{},response([{refundNo:'RFD1',orderNo:'ORD1',amount:null}]),response([{...row(),amount:false}]),response([row()],{totalElements:-1}),response([row()],{last:'no'})]){const h=page(async()=>invalid);try{await h.load();assert.equal(h.items.value.length,0);assert.ok(h.error.value);assert.equal(h.loading.value,false);}finally{h.close();}}
});
test('加载下一页失败保留当前记录，重试仍请求同一页',async()=>{
 let failing=true;const calls=[];const h=page(async path=>{calls.push(path);if(calls.length>1&&failing)throw Error('暂时无法读取');return response([row(calls.length===1?'RFD1':'RFD2')],{totalElements:21,last:calls.length>1});});
 try{await h.load();await h.refunds.more();assert.equal(h.items.value.length,1);assert.equal(h.refunds.moreError.value,'暂时无法读取');failing=false;await h.refunds.more();assert.equal(new URL(calls[1],'https://local.test').searchParams.get('page'),'1');assert.equal(new URL(calls[2],'https://local.test').searchParams.get('page'),'1');assert.equal(h.items.value.length,2);}finally{h.close();}
});
test('售后只跳转当前记录的订单号，并编码路由参数',()=>{
 const h=page();try{assert.ok(h.openOrder);h.openOrder({orderNo:'ORD1&x=2'});assert.deepEqual(h.routes,['/pages/orders/detail?orderNo=ORD1%26x%3D2']);h.auth.accessToken='';h.openOrder(row());assert.equal(h.routes.length,1);}finally{h.close();}
});


test('退款原因可展开全文、再次收起，切换账号或离页后清掉展开状态',async()=>{
 const full='完整原因'.repeat(40)+'\n原始换行保留';const h=page(async()=>response([{...row(),reason:full}]));
 try{await h.load();h.toggleReason('RFD1');assert.deepEqual(Array.from(h.expandedReasons.value),['RFD1']);assert.equal(h.items.value[0].reason,full);h.toggleReason('RFD1');assert.equal(h.expandedReasons.value.length,0);h.toggleReason('不存在');assert.equal(h.expandedReasons.value.length,0);h.toggleReason('RFD1');h.hooks.hide();assert.equal(h.expandedReasons.value.length,0);await h.load();h.toggleReason('RFD1');h.auth.user={id:2};assert.equal(h.expandedReasons.value.length,0);}finally{h.close();}
});

test('从订单进入售后时只查询该订单，可以清空筛选',async()=>{
 const paths=[],h=page(async path=>{paths.push(path);return response()});
 try{
  h.hooks.load({orderNo:'ORD1'});
  await h.load();
  assert.equal(new URL(paths[0],'https://local.test').searchParams.get('keyword'),'ORD1');
  assert.equal(h.keyword.value,'ORD1');
  h.keyword.value='';await h.search();
  assert.equal(paths[1].includes('keyword='),false);
 }finally{h.close()}
});
