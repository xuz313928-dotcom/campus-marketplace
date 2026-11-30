import test from 'node:test';
import assert from 'node:assert/strict';
import {searchHistoryScope,normalizeSearchTerm,readSearchHistory,rememberSearch,clearSearchHistory} from '../src/lib/goods-search-history.mjs';

function localStore() {
  const data=new Map(),calls=[];
  return {data,calls,getStorageSync(key){calls.push(['get',key]);return data.get(key);},setStorageSync(key,value){calls.push(['set',key]);data.set(key,value);},removeStorageSync(key){calls.push(['remove',key]);data.delete(key);}};
}

test('搜索历史按访客与稳定账号隔离，续期不会创建令牌命名空间',()=>{
  const storage=localStore(),secret='sensitive-access-token';
  const guest=searchHistoryScope({user:{id:1}}),one=searchHistoryScope({accessToken:secret,user:{id:1}}),two=searchHistoryScope({accessToken:secret,user:{id:2}});
  assert.equal(guest,'guest');assert.equal(one,'user:1');assert.equal(two,'user:2');
  assert.equal(searchHistoryScope({accessToken:'refreshed-secret',user:{id:1}}),one);
  assert.equal(searchHistoryScope({accessToken:secret,user:{id:'9223372036854775807'}}),'user:9223372036854775807');
  rememberSearch(storage,guest,'访客搜索');rememberSearch(storage,one,'手机');rememberSearch(storage,two,'教材');
  assert.deepEqual(readSearchHistory(storage,guest),['访客搜索']);assert.deepEqual(readSearchHistory(storage,one),['手机']);assert.deepEqual(readSearchHistory(storage,two),['教材']);
  assert.equal(JSON.stringify(storage.calls).includes(secret),false);
  clearSearchHistory(storage,one);
  assert.deepEqual(readSearchHistory(storage,one),[]);assert.deepEqual(readSearchHistory(storage,two),['教材']);assert.deepEqual(readSearchHistory(storage,guest),['访客搜索']);
  assert.equal(storage.calls.filter(([kind])=>kind==='remove').length,1);
});

test('账号缺失时不以令牌替代身份，用户名可作为稳定回退',()=>{
  assert.equal(searchHistoryScope({accessToken:'private',user:{username:' student1 '}}),'name:student1');
  for(const user of [null,{}, {id:0}, {id:true}, {id:{}}, {id:Number.MAX_SAFE_INTEGER+1}, {username:'  '}]) assert.equal(searchHistoryScope({accessToken:'private',user}),'');
  const storage=localStore();rememberSearch(storage,'','手机');readSearchHistory(storage,'');clearSearchHistory(storage,'');
  assert.deepEqual(storage.calls,[]);
  rememberSearch(storage,'private','手机');assert.deepEqual(storage.calls,[]);
});

test('输入仅规范空白，不截断关键词或将非字符串转换成搜索词',()=>{
  assert.equal(normalizeSearchTerm('  苹果手机\n  128G\t '),'苹果手机 128G');
  const long='手'.repeat(101);assert.equal(normalizeSearchTerm(long),long);
  for(const value of [null,undefined,123,true,[],{}]) assert.equal(normalizeSearchTerm(value),'');
});

test('只记录真实有效提交词，去重置顶并保留最近八条',()=>{
  const storage=localStore();
  for(let n=1;n<=10;n++)rememberSearch(storage,'guest','搜索'+n);
  assert.deepEqual(readSearchHistory(storage,'guest'),['搜索10','搜索9','搜索8','搜索7','搜索6','搜索5','搜索4','搜索3']);
  assert.deepEqual(rememberSearch(storage,'guest',' 搜索5 '),['搜索5','搜索10','搜索9','搜索8','搜索7','搜索6','搜索4','搜索3']);
  const before=readSearchHistory(storage,'guest'),writes=storage.calls.filter(([kind])=>kind==='set').length;
  for(const value of ['', '   ', '手'.repeat(101), 1, null]) assert.deepEqual(rememberSearch(storage,'guest',value),before);
  assert.equal(storage.calls.filter(([kind])=>kind==='set').length,writes);
  assert.equal(rememberSearch(storage,'guest','手'.repeat(100))[0].length,100);
});

test('读取损坏存储不造历史，过滤非法项且不改写原数组',()=>{
  const saved=[' 手机 ',null,{},'手机','教\n材','教 材',2,'手'.repeat(101),'电脑'];
  const original=saved.slice(),storage={getStorageSync:()=>saved};
  assert.deepEqual(readSearchHistory(storage,'guest'),['手机','教 材','电脑']);assert.deepEqual(saved,original);
  for(const value of [null,undefined,'["手机"]',{},2]) assert.deepEqual(readSearchHistory({getStorageSync:()=>value},'guest'),[]);
});

test('存储读取、写入或删除被拒绝时不会阻断搜索操作',()=>{
  const unavailable={getStorageSync(){throw Error('denied');},setStorageSync(){throw Error('denied');},removeStorageSync(){throw Error('denied');}};
  assert.deepEqual(readSearchHistory(unavailable,'guest'),[]);
  assert.deepEqual(rememberSearch(unavailable,'guest','手机'),['手机']);
  assert.deepEqual(clearSearchHistory(unavailable,'guest'),[]);
  assert.deepEqual(readSearchHistory(null,'guest'),[]);
  assert.deepEqual(rememberSearch(null,'guest','教材'),['教材']);
  assert.deepEqual(clearSearchHistory(null,'guest'),[]);
});
