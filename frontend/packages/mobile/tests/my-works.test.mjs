import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {pageAccount} from '../src/lib/page-session.mjs';
import {usePagedList} from '../src/lib/paged-list.mjs';
const vue=createRequire(import.meta.url)('vue');
const source=fs.readFileSync(new URL('../src/components/MyWorksPanel.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import\s.*?from\s*['"][^'"]+['"];?\s*$/gm,'');
const flush=()=>new Promise(setImmediate),response=(rows=[],last=true)=>({content:rows,totalElements:last?rows.length:24,size:12,last});
function panel(handler=async()=>response()){
 const auth=vue.reactive({accessToken:'token',user:{id:6,campusId:1}}),props=vue.reactive({active:true}),calls=[],events=[],scope=vue.effectScope();let unmount;
 const deps={...vue,defineProps:()=>props,defineEmits:()=>((...args)=>events.push(args)),onBeforeUnmount:fn=>unmount=fn,auth,pageAccount,usePagedList,query:o=>'?'+new URLSearchParams(o),request:p=>{calls.push(p);return handler(p);},go:()=>{}};
 const state=scope.run(()=>new Function(...Object.keys(deps),source+';return {items,total,load,loadMore,openPost,error,moreError,loading,hasMore};')(...Object.values(deps)));
 return {...state,auth,props,calls,events,destroy:()=>{unmount();scope.stop();}};
}
test('我的动态只读取当前账号作品，完整翻页并保留本人未上架作品',async()=>{
 const h=panel(async p=>p.includes('page=0')?response([{id:1,status:'APPROVED'},{id:2,status:'PENDING'}],false):response([{id:3,status:'OFFLINE'}]));
 try{await flush();await h.loadMore();assert.deepEqual(h.calls,['/posts/user/6?page=0&size=12','/posts/user/6?page=1&size=12']);assert.deepEqual(h.items.value.map(x=>x.id),[1,2,3]);h.openPost(h.items.value[0]);assert.equal(h.events[0][0],'open');}finally{h.destroy();}
});
test('切换账号丢弃旧账号迟到作品，退出立即清空',async()=>{
 let release;const slow=new Promise(r=>release=r);const h=panel(p=>p.startsWith('/posts/user/6?')?slow:Promise.resolve(response([{id:8,authorId:7}])));
 try{await flush();h.auth.user={id:7};assert.equal(h.items.value.length,0);await flush();release(response([{id:6,authorId:6}]));await flush();assert.deepEqual(h.items.value.map(x=>x.id),[8]);assert.ok(h.calls[1].startsWith('/posts/user/7?'));h.auth.accessToken='';assert.equal(h.items.value.length,0);await h.load();await h.loadMore();assert.equal(h.calls.length,2);}finally{h.destroy();}
});
test('未登录或缺少账号ID不请求作品，资料稳定后读取一次',async()=>{
 const h=panel();h.auth.accessToken='';h.auth.user=null;
 try{await flush();assert.equal(h.calls.length,0);h.auth.accessToken='new';h.auth.user={username:'name'};await flush();assert.equal(h.calls.length,0);h.auth.user={id:9};await flush();assert.deepEqual(h.calls,['/posts/user/9?page=0&size=12']);}finally{h.destroy();}
});
test('失败可重试，离页和卸载阻止迟到回填及打开作品',async()=>{
 let reject=true;const h=panel(async()=>{if(reject)throw Error('读取失败');return response([{id:1}]);});
 try{await flush();assert.equal(h.error.value,'读取失败');reject=false;await h.load();assert.equal(h.error.value,'');assert.equal(h.items.value.length,1);h.props.active=false;h.openPost({id:1});await h.load();assert.equal(h.events.length,0);assert.equal(h.calls.length,2);}finally{h.destroy();}
 let release;const slow=new Promise(r=>release=r),gone=panel(()=>slow);await flush();gone.destroy();release(response([{id:99}]));await flush();assert.equal(gone.items.value.length,0);
});
