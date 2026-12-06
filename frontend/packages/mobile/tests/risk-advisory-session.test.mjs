import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {pageAccount} from '../src/lib/page-session.mjs';
const vue=createRequire(import.meta.url)('vue');
const source=fs.readFileSync(new URL('../src/components/RiskAdvisory.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}};
function component(request){
 const auth=vue.reactive({accessToken:'one',user:{id:1}}),props=vue.reactive({goodsId:721}),scope=vue.effectScope();
 const component=scope.run(()=>vm.runInNewContext(source+';({check,result,error,busy,closePopup})',{...vue,request,auth,pageAccount,defineProps:()=>props,requireAuth:()=>true,onHide:()=>{},onBeforeUnmount:()=>{},document:{removeEventListener(){},activeElement:null}}));
 return{...component,auth,props,close:()=>scope.stop()};
}
test('refresh clears the previous assessment while loading and after access fails',async()=>{
 const next=deferred();let calls=0;const p=component(()=>++calls===1?Promise.resolve({features:{creditProbability:.5}}):next.promise);
 try{await p.check();assert.ok(p.result.value);const job=p.check();assert.equal(p.result.value,null);next.reject(Error('商品已下架或不可查看'));await job;assert.equal(p.result.value,null);assert.match(p.error.value,/已下架/);assert.equal(p.busy.value,false);assert.equal(calls,2);}finally{p.close()}
});
test('a late result from the previous account cannot replace the current assessment',async()=>{
 const pending=deferred(),p=component(()=>pending.promise);
 try{const job=p.check();p.auth.user={id:2};pending.resolve({features:{creditProbability:.9}});await job;assert.equal(p.result.value,null);assert.equal(p.error.value,'');assert.equal(p.busy.value,false);}finally{p.close()}
});
