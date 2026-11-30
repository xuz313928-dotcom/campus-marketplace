import test from 'node:test';
import assert from 'node:assert/strict';
import {useKnowledgeDocument} from '../src/lib/knowledge-document.mjs';
import {assistantActionPath,assistantCitationLabel,assistantRetrievalText} from '../src/lib/assistant-commerce.mjs';
const doc=(id=1,count=2)=>({id,title:'真实资料',revision:'v1',chunks:Array.from({length:count},(_,chunkNo)=>({chunkNo,text:'资料原文 '+chunkNo}))});
const deferred=()=>{let resolve;return{promise:new Promise(r=>resolve=r),resolve:(v)=>resolve(v)};};
test('knowledge source links accept only a positive document ID',()=>{
  assert.equal(assistantActionPath('/pages/knowledge/detail?id=12'),'/pages/knowledge/detail?id=12');
  for(const path of ['/pages/knowledge/detail','/pages/knowledge/detail?id=0','/pages/knowledge/detail?id=12&url=evil','/pages/knowledge/detail?id=12%26x','https://evil.test'])assert.equal(assistantActionPath(path),'');
  assert.equal(assistantCitationLabel({id:'KB-12-v1-0'}),'查看资料原文');
});
test('retrieval wording distinguishes success, no match and service failure',()=>{
  assert.match(assistantRetrievalText({vectorUsed:true,matchedCount:2}),/已检索/);
  assert.match(assistantRetrievalText({vectorUsed:true,matchedCount:0}),/未找到/);
  assert.match(assistantRetrievalText({status:'UNAVAILABLE'}),/暂时无法/);
  assert.equal(assistantRetrievalText(null),'');
});
test('reader paginates real chunks and clears stale content before refresh',async()=>{
  let requestCount=0;const reader=useKnowledgeDocument({account:()=> 'u:1',request:async()=>{requestCount++;if(requestCount===1)return doc(1,42);throw Error('资料已停用');}});
  assert.equal(await reader.load('1'),true);assert.equal(reader.visibleChunks.value.length,30);assert.equal(reader.hasMore.value,true);
  reader.more();assert.equal(reader.visibleChunks.value.length,42);assert.equal(reader.hasMore.value,false);
  assert.equal(await reader.load('1'),false);assert.equal(reader.document.value,null);assert.match(reader.error.value,/停用/);
});
test('old response cannot reappear after leaving or switching accounts',async()=>{
  const wait=deferred();let account='u:1';const reader=useKnowledgeDocument({account:()=>account,request:()=>wait.promise});
  const pending=reader.load('1');account='u:2';reader.reset();wait.resolve(doc());await pending;
  assert.equal(reader.document.value,null);assert.equal(reader.loading.value,false);
});
test('out of order document loads and invalid server shapes never show wrong source',async()=>{
  const wait=deferred();const reader=useKnowledgeDocument({account:()=> 'u:1',request:async path=>path.endsWith('/1')?wait.promise:doc(2)});
  const first=reader.load('1');await reader.load('2');wait.resolve(doc(1));await first;assert.equal(reader.document.value.id,2);
  const invalid=useKnowledgeDocument({account:()=> 'u:1',request:async()=>({...doc(2),chunks:[{chunkNo:0,text:null}]})});
  assert.equal(await invalid.load('2'),false);assert.equal(invalid.document.value,null);assert.match(invalid.error.value,/暂不可用/);
});
test('invalid IDs and signed-out readers never send a request',async()=>{
  let calls=0;const reader=useKnowledgeDocument({account:()=> '',request:async()=>{calls++;return doc();}});
  await reader.load('../1');await reader.load('1');assert.equal(calls,0);assert.match(reader.error.value,/登录/);
});
