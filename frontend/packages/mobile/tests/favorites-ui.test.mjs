import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { usePagedList } from '../src/lib/paged-list.mjs';
import { createPageSession, pageAccount } from '../src/lib/page-session.mjs';
const vue=createRequire(import.meta.url)('vue');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const row=id=>({id,title:'商品'+id,status:'APPROVED',price:25});
const data=(rows,total=rows.length,last=true)=>({content:rows,totalElements:total,size:20,last});
function setup(bindings={}){
 const auth=vue.reactive({accessToken:'test-token',user:{id:1,campusId:1}}),hooks={},calls=[],notices=[],routes=[];
 const source=fs.readFileSync(new URL('../src/pages/mine/favorites.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import\s.*?from\s*['"][^'"]+['"];?\s*$/gm,'');
 const request=bindings.request|| (async(...args)=>{calls.push(args);return data([]);});
 const h=vm.runInNewContext(source+'\n;({load,remove,more,openGoods,goodsState,items,total,error,loading,loadingMore,hasMore,removingId,actionError})',{
  ...vue,auth,loadFavoritePage:(path)=>request(path),usePagedList,createPageSession,pageAccount,query:p=>'?'+new URLSearchParams(p),request:async(...args)=>{calls.push(args);return data([]);},requireAuth:()=>!!auth.accessToken,confirm:async()=>true,notify:t=>notices.push(t),go:r=>routes.push(r),onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onBeforeUnmount:fn=>hooks.unmount=fn,...bindings
 });
 return {...h,auth,hooks,calls,notices,routes};
}
test('收藏读取真实分页，加载更多保留前页并按服务端总数显示',async()=>{
 const paths=[];const h=setup({request:async path=>{paths.push(path);return path.includes('page=1')?data([row(2)],2):data([row(1)],2,false);}});
 await h.load();assert.equal(h.items.value.length,1);assert.equal(h.total.value,2);assert.equal(h.hasMore.value,true);
 await h.more();assert.deepEqual(h.items.value.map(x=>x.id),[1,2]);assert.equal(h.hasMore.value,false);
 assert.deepEqual(paths,['/favorites?page=0&size=20','/favorites?page=1&size=20']);
});
test('取消收藏使用DELETE方法，成功后从第一页真实重载',async()=>{
 const calls=[];let removed=false;const h=setup({request:async(path,method)=>{calls.push([path,method]);if(method==='DELETE'){removed=true;return null;}return data(removed?[row(2)]:[row(1),row(2)]);}});
 await h.load();await h.remove(row(1));assert.equal(h.items.value.length,1);assert.equal(h.items.value[0].id,2);assert.equal(h.total.value,1);
 assert.deepEqual(calls,[['/favorites?page=0&size=20',undefined],['/favorites/1','DELETE'],['/favorites?page=0&size=20',undefined]]);assert.deepEqual(h.notices,['已取消收藏']);assert.equal(h.removingId.value,'');
});
test('取消确认只弹一次，拒绝后不删除',async()=>{
 const answer=deferred();let confirms=0;const h=setup({confirm:()=>{confirms++;return answer.promise;}});
 const removing=h.remove(row(1));await h.remove(row(1));await h.remove(row(2));assert.equal(confirms,1);
 answer.resolve(false);await removing;assert.deepEqual(h.calls,[]);assert.equal(h.removingId.value,'');
});
test('取消失败保留收藏并显示错误，不伪造成功',async()=>{
 const h=setup({request:async(path,method)=>{if(method==='DELETE')throw Error('服务暂不可用');return data([row(1)]);}});
 await h.load();await h.remove(row(1));assert.equal(h.items.value.length,1);assert.equal(h.actionError.value,'服务暂不可用');assert.deepEqual(h.notices,[]);assert.equal(h.removingId.value,'');
});
test('确认期间切换账号或校区不发送旧账号删除请求',async()=>{
 for(const change of [h=>{h.auth.user={id:2,campusId:1};},h=>{h.auth.user.campusId=2;}]){
  const answer=deferred();const h=setup({confirm:()=>answer.promise});const removing=h.remove(row(1));change(h);answer.resolve(true);await removing;assert.deepEqual(h.calls,[]);assert.equal(h.removingId.value,'');
 }
});
test('离页后删除响应不回填、不发通知或重新拉列表',async()=>{
 const pending=deferred(),started=deferred(),calls=[];const h=setup({request:async(path,method)=>{calls.push([path,method]);if(method==='DELETE'){started.resolve();return pending.promise;}return data([row(1)]);}});
 await h.load();const removing=h.remove(row(1));await started.promise;h.hooks.hide();pending.resolve(null);await removing;
 assert.equal(h.items.value.length,0);assert.equal(calls.length,2);assert.deepEqual(h.notices,[]);
});
test('账号切换丢弃迟到收藏列表',async()=>{
 const pending=deferred();const h=setup({request:()=>pending.promise});const loading=h.load();h.auth.user={id:2,campusId:1};pending.resolve(data([row(1)]));await loading;assert.equal(h.items.value.length,0);assert.equal(h.total.value,0);
});
test('畸形收藏行和分页响应提示错误，不显示为正常空列表',async()=>{
 for(const result of [null,{content:[]},data([null]),data([{id:0,title:'x'}]),{...data([]),totalElements:'oops'},{...data([]),last:'true'},{...data([]),size:0}]){
  const h=setup({request:async()=>result});await h.load();assert.ok(h.error.value);assert.equal(h.items.value.length,0);
 }
});
test('游客不读取私有收藏，商品状态与详情入口沿用真实字段',async()=>{
 const h=setup();h.auth.accessToken='';await h.load();assert.deepEqual(h.calls,[]);
 h.openGoods(row(13));h.openGoods({id:'../secret'});assert.deepEqual(h.routes,['/pages/goods/detail?id=13']);
 assert.equal(h.goodsState({status:'SOLD'}),'已售出');assert.equal(h.goodsState({status:'OFFLINE'}),'已下架');assert.equal(h.goodsState({status:'APPROVED'}),'在售');assert.equal(h.goodsState({status:'UNKNOWN'}),'暂不可交易');
});
test('重复进入时进行中的收藏读取不重复发起，主动刷新绕过短期缓存',async()=>{const pending=deferred(),modes=[];const h=setup({loadFavoritePage:(path,force)=>{modes.push(force);return modes.length===1?pending.promise:Promise.resolve(data([]));}});const showing=h.hooks.show();await h.hooks.show();assert.deepEqual(modes,[false]);pending.resolve(data([]));await showing;await h.load();assert.deepEqual(modes,[false,true]);});
