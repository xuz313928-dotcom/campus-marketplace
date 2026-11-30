import test from 'node:test';
import assert from 'node:assert/strict';
import {usePagedList,pageInfo} from '../src/lib/paged-list.mjs';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
test('翻页失败保留旧内容与页码，重试仍取原页并去重',async()=>{
 let fail=true;const calls=[];const pager=usePagedList({account:()=> 'a',path:n=>String(n),request:async path=>{
  calls.push(path);if(path==='1'&&fail)throw Error('网络中断');
  return {content:path==='0'?[{id:'1'}]:[{id:'1'},{id:'2'}],totalElements:2,last:path==='1'};
 }});
 await pager.reload();await pager.more();assert.equal(pager.items.value.length,1);assert.equal(pager.page.value,0);assert.equal(pager.moreError.value,'网络中断');
 fail=false;await pager.more();assert.deepEqual(calls,['0','1','1']);assert.equal(pager.items.value.length,2);assert.equal(pager.hasMore.value,false);
});
test('连续点加载更多仅发送一次；刷新使迟到翻页失效',async()=>{
 const slow=deferred();let calls=0;
 const pager=usePagedList({account:()=> 'a',path:n=>String(n),request:async path=>{calls++;return path==='1'?slow.promise:{content:[{id:'new'}],totalElements:3,last:false};}});
 await pager.reload();const pending=pager.more();await pager.more();assert.equal(calls,2);
 await pager.reload();slow.resolve({content:[{id:'old'}],totalElements:3,last:true});await pending;
 assert.deepEqual(pager.items.value.map(x=>x.id),['new']);assert.equal(pager.page.value,0);assert.equal(pager.loadingMore.value,false);
});
test('账号变化与取消使慢响应失效，空账号不请求',async()=>{
 const slow=deferred();let account='a',calls=0;
 const pager=usePagedList({account:()=>account,path:n=>String(n),request:()=>{calls++;return slow.promise;}});
 const pending=pager.reload();account='b';pager.cancel(true);slow.resolve({content:[{id:1}],last:true});await pending;
 assert.equal(pager.items.value.length,0);assert.equal(pager.loading.value,false);
 account='';await pager.reload();assert.equal(calls,1);
});
test('列表响应缺失时明确报错，不把异常误当作空列表',async()=>{
 const pager=usePagedList({account:()=> 'a',path:()=>'',request:async()=>null});
 await pager.reload();assert.match(pager.error.value,/响应异常/);assert.equal(pager.items.value.length,0);
 assert.equal(pageInfo({content:[],last:true,totalElements:0}).hasMore,false);
});
