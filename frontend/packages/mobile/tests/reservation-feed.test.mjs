import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as vue from 'vue';
import * as display from '../src/lib/reservation-ui.mjs';
import * as list from '../src/lib/reservation-list.mjs';
import {pageAccount,createPageSession} from '../src/lib/page-session.mjs';
const source=fs.readFileSync(new URL('../src/pages/reservations/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const row=(id,extra={})=>({id:String(id),status:'PENDING_SELLER',viewerRole:'BUYER',title:'测试预约',actions:[],...extra});
function page(request=async()=>[]){
 const auth=vue.reactive({accessToken:'token-a',user:{id:1,campusId:1}}),hooks={},calls=[],routes=[],scope=vue.effectScope();
 const deps={ref:vue.ref,computed:vue.computed,watch:vue.watch,...display,...list,pageAccount,createPageSession,auth,query:params=>'?'+new URLSearchParams(Object.entries(params).filter(([,value])=>value!=='')).toString(),request:async(path,...args)=>{calls.push(path);return request(path,...args);},go:path=>routes.push({url:path}),media:value=>value,time:value=>value||'待定',statusText:value=>value,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onBeforeUnmount:fn=>hooks.unmount=fn,uni:{navigateTo:options=>routes.push(options)}};
 const state=scope.run(()=>new Function(...Object.keys(deps),source+';return {items,visibleItems,renderedItems,more,roleIndex,activeFilter,filterCounts,loading,loaded,error,load,changeRole,changeFilter,openReservation,contact,canContact,navigating,navigationError,expandedPlaces,togglePlace,failedImages,failedAvatars};')(...Object.values(deps)));
 return {...state,auth,hooks,calls,routes,close:()=>{hooks.unmount();scope.stop();}};
}
test('按完整真实数组筛选预约和计数，不请求假状态分页',async()=>{
 const rows=[row(1,{viewerRole:'SELLER',actions:['accept','reject']}),row(2,{status:'AWAITING_MEETUP',actions:['confirm']}),row(3,{status:'COMPLETED',canReview:true,actions:['review']}),row(4,{status:'EXPIRED',meetupTime:'2099-12-31T12:00:00'})];const h=page(async()=>rows);
 try{await h.hooks.show();assert.equal(h.filterCounts.value.all,4);assert.equal(h.filterCounts.value.action,3);h.changeFilter('review');assert.deepEqual(h.visibleItems.value.map(x=>x.id),['3']);h.changeFilter('closed');assert.deepEqual(h.visibleItems.value.map(x=>x.id),['3','4']);h.changeFilter('meetup');assert.deepEqual(h.visibleItems.value.map(x=>x.id),['2']);assert.equal(h.calls.length,1);}finally{h.close();}
});
test('身份切换先清旧列表，丢弃之前返回且校验身份索引',async()=>{
 const slow=deferred();const h=page(path=>path.includes('role=seller')?Promise.resolve([row(2,{viewerRole:'SELLER'})]):slow.promise);
 try{const first=h.hooks.show();h.changeFilter('closed');await h.changeRole({currentIndex:2});assert.equal(h.activeFilter.value,'all');assert.equal(h.roleIndex.value,2);slow.resolve([row(99)]);await first;assert.deepEqual(h.items.value.map(x=>x.id),['2']);const count=h.calls.length;await h.changeRole({currentIndex:9});assert.equal(h.calls.length,count);assert.equal(h.roleIndex.value,2);}finally{h.close();}
});
test('刷新失败保留上次记录并明确报错，恢复后覆盖缓存',async()=>{
 let call=0;const h=page(async()=>{if(++call===2)throw Error('网络中断');return [row(call)];});
 try{await h.hooks.show();await h.load();assert.equal(h.error.value,'网络中断');assert.deepEqual(h.items.value.map(x=>x.id),['1']);await h.load();assert.equal(h.error.value,'');assert.deepEqual(h.items.value.map(x=>x.id),['3']);}finally{h.close();}
});
test('接口结构异常显示错误，不能伪装没有预约',async()=>{
 for(const payload of [{content:[]},null,[null],[{title:'缺少ID'}]]){const h=page(async()=>payload);try{await h.hooks.show();assert.match(h.error.value,/数据未完整/);assert.equal(h.loaded.value,false);assert.equal(h.items.value.length,0);}finally{h.close();}}
});
test('切换账号立即清空地点展开状态和旧数据，迟到数据不能回写',async()=>{
 const slow=deferred();let call=0;const h=page(()=>++call===1?slow.promise:Promise.resolve([row(2)]));
 try{const first=h.hooks.show();h.expandedPlaces.value={'99':true};h.auth.user={id:2,campusId:1};assert.equal(h.items.value.length,0);assert.deepEqual(h.expandedPlaces.value,{});await flush();slow.resolve([row(99)]);await first;assert.deepEqual(h.items.value.map(x=>x.id),['2']);}finally{h.close();}
});
test('普通令牌续期保留列表，不重复加载；退出不读取私有记录',async()=>{
 const h=page(async()=>[row(1)]);try{await h.hooks.show();h.auth.accessToken='token-refreshed';await flush();assert.equal(h.calls.length,1);assert.equal(h.items.value.length,1);h.auth.accessToken='';h.auth.user=null;await flush();assert.equal(h.items.value.length,0);assert.equal(h.calls.length,1);await h.load();assert.equal(h.calls.length,1);}finally{h.close();}
});
test('离页丢弃加载与导航迟到回调，返回重新同步',async()=>{
 const slow=deferred();let n=0;const h=page(()=>++n===1?Promise.resolve([row(1)]):n===2?slow.promise:Promise.resolve([row(3)]));
 try{await h.hooks.show();h.openReservation(h.items.value[0]);assert.equal(h.routes.length,1);h.openReservation(h.items.value[0]);assert.equal(h.routes.length,1);const load=h.load();h.hooks.hide();h.routes[0].fail();h.routes[0].complete();slow.resolve([row(99)]);await load;assert.equal(h.navigationError.value,'');assert.deepEqual(h.items.value.map(x=>x.id),['1']);await h.hooks.show();assert.deepEqual(h.items.value.map(x=>x.id),['3']);}finally{h.close();}
});
test('联系对方使用服务端真实身份与商品，上下文安全编码且失败可重试',async()=>{
 const h=page(async()=>[row(1,{counterpartyId:'2',counterpartyName:'同学 & A',goodsId:28})]);
 try{await h.hooks.show();const item=h.items.value[0];h.contact(item);assert.equal(h.routes.length,1);const query=new URLSearchParams(h.routes[0].url.split('?')[1]);assert.equal(query.get('userId'),'2');assert.equal(query.get('name'),'同学 & A');assert.equal(query.get('goodsId'),'28');h.routes[0].fail();h.routes[0].complete();assert.match(h.navigationError.value,/重试/);h.contact(item);assert.equal(h.routes.length,2);assert.equal(h.navigationError.value,'');}finally{h.close();}
});
test('缺失、非法或本人身份不可联系，地点展开不触发跳转',async()=>{
 const h=page(async()=>[row(1,{meetupPlace:'完整地点文字'})]);try{await h.hooks.show();const item=h.items.value[0];for(const counterpartyId of [null,0,'','2&x=1',1]){h.contact({...item,counterpartyId});}assert.equal(h.routes.length,0);h.togglePlace(item);assert.equal(h.expandedPlaces.value['1'],true);assert.equal(h.routes.length,0);h.togglePlace(item);assert.equal(h.expandedPlaces.value['1'],false);}finally{h.close();}
});

test('预约长列表分批展示，切换筛选恢复首批并保留完整计数',async()=>{
 const h=page(async()=>Array.from({length:100},(_,i)=>row(i+1)));
 try{
  await h.hooks.show();
  assert.equal(h.filterCounts.value.all,100);
  assert.equal(h.renderedItems.value.length,16);
  h.more();assert.equal(h.renderedItems.value.length,32);
  h.activeFilter.value='action';h.activeFilter.value='all';
  assert.equal(h.renderedItems.value.length,16);
  for(let i=0;i<6;i++)h.more();
  assert.deepEqual(h.renderedItems.value,h.visibleItems.value);
  assert.equal(h.calls.length,1);
 }finally{h.close();}
});
