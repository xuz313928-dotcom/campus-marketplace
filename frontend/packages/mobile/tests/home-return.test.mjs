import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as vue from 'vue';
import { pageAccount } from '../src/lib/page-session.mjs';
import { marketEntryVersion,markMarketEntry,selectMarketCategory,takeMarketCategory } from '../src/lib/home-navigation.mjs';
import { availableTags,selectedTagIds } from '../src/lib/catalog-tags.mjs';
import { priceRangeError,flattenCategories } from '../src/lib/form-validation.mjs';
const source=fs.readFileSync(new URL('../src/pages/home/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject};};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const feed=(id=1,last=false)=>({content:[{id,title:'真实返回商品'+id}],last,totalElements:3});
const query=values=>'?'+Object.entries(values).filter(([,value])=>value!==''&&value!==undefined&&value!==null).map(([key,value])=>encodeURIComponent(key)+'='+encodeURIComponent(value)).join('&');
function page(handler=async path=>path.startsWith('/goods?')?feed():[],web=false){
 const auth=vue.reactive({accessToken:'first',user:{id:1,campusId:1}}),calls=[],hooks={},scrolls=[],scope=vue.effectScope();
 const stopped=[];
 const deps={__CAMPUS_WEB__:web,ref:vue.ref,computed:vue.computed,watch:vue.watch,auth,pageAccount,marketEntryVersion,takeMarketCategory,availableTags,selectedTagIds,priceRangeError,flattenCategories,query,go(){},request:async(path,...args)=>{calls.push(path);return handler(path,...args);},onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onTabItemTap:fn=>hooks.tab=fn,onReachBottom:fn=>hooks.bottom=fn,onPullDownRefresh:fn=>hooks.pull=fn,uni:{stopPullDownRefresh:()=>stopped.push(true),showTabBar(){},hideTabBar(){},pageScrollTo:args=>scrolls.push(args)}};
deps.loadCategoryTree=()=>deps.request('/categories/tree');
 const state=scope.run(()=>new Function(...Object.keys(deps),source+';return{search,refresh,loadMore,loadCategories,loadTags,load,goods,page,hasMore,loading,error,keyword,categoryId,sort,appliedKeyword,appliedPrice,appliedTags,total,categories,tags,tagsLoading,feedMode,setFeedMode,publicationsActive,showAllGoods,selectCategory};')(...Object.values(deps)));
 return{...state,auth,calls,hooks,scrolls,stopped,goodsCalls:()=>calls.filter(path=>path.startsWith('/goods?')),close:()=>{hooks.hide();scope.stop();}};
}
test('同账号返回保留所有已展开页及查询结果，不发新搜索也不改滚动位置',async()=>{
 const h=page(async path=>path.startsWith('/goods?')?feed(new URLSearchParams(path.split('?')[1]).get('page')==='1'?2:1):[]);
 try{await h.hooks.show();await h.loadMore();const before=h.goods.value;h.keyword.value='尚未提交的草稿';h.hooks.hide();await h.hooks.show();assert.equal(h.goodsCalls().length,2);assert.equal(h.goods.value,before);assert.deepEqual(h.goods.value.map(row=>row.id),[1,2]);assert.equal(h.page.value,1);assert.equal(h.hasMore.value,true);assert.equal(h.keyword.value,'尚未提交的草稿');assert.equal(h.scrolls.length,0);}finally{h.close();}
});
test('成功的空结果也是已加载结果，普通返回不会反复请求',async()=>{
 const h=page(async path=>path.startsWith('/goods?')?{content:[],last:true,totalElements:0}:[]);try{await h.hooks.show();h.hooks.hide();await h.hooks.show();assert.equal(h.goodsCalls().length,1);assert.equal(h.goods.value.length,0);assert.equal(h.error.value,'');}finally{h.close();}
});

test('从分类页返回只更新分类，保留排序与价格；再次返回不重复查询',async()=>{
 const h=page();
 try{
  h.sort.value=2;h.appliedPrice.value={min:'10',max:'100'};
  await h.hooks.show();
  h.hooks.hide();selectMarketCategory(11);await h.hooks.show();
  const queryOfLastCall=()=>new URLSearchParams(h.goodsCalls().at(-1).split('?')[1]);
  assert.equal(h.categoryId.value,11);
  assert.equal(queryOfLastCall().get('categoryId'),'11');
  assert.equal(queryOfLastCall().get('maxPrice'),'100');
  assert.equal(queryOfLastCall().get('sortBy'),'price');
  assert.equal(queryOfLastCall().get('sortDirection'),'DESC');
  h.hooks.hide();selectMarketCategory('11');await h.hooks.show();
  assert.equal(h.goodsCalls().length,2);
  h.hooks.hide();selectMarketCategory('');await h.hooks.show();
  assert.equal(h.goodsCalls().length,3);
  assert.equal(queryOfLastCall().has('categoryId'),false);
  assert.equal(queryOfLastCall().get('maxPrice'),'100');
 }finally{takeMarketCategory();h.close();}
});
test('初始失败后返回重试最后已提交查询，保留筛选而不提交新草稿',async()=>{
 let attempts=0;const h=page(async path=>{if(!path.startsWith('/goods?'))return [];if(++attempts===1)throw Error('网络暂不可用');return feed();});
 try{h.keyword.value='手机';h.categoryId.value=3;h.appliedPrice.value={min:'10',max:'99'};h.appliedTags.value=[5];await h.hooks.show();assert.equal(h.error.value,'网络暂不可用');h.keyword.value='未提交的草稿';h.hooks.hide();await h.hooks.show();assert.equal(h.goodsCalls().length,2);const p=new URLSearchParams(h.goodsCalls()[1].split('?')[1]);assert.equal(p.get('keyword'),'手机');assert.equal(p.get('categoryId'),'3');assert.equal(p.get('minPrice'),'10');assert.equal(p.get('tags'),'5');assert.equal(h.appliedKeyword.value,'手机');}finally{h.close();}
});
test('初始请求未完成就离页，迟到数据被弃用且返回重新拉取',async()=>{
 const old=deferred();let attempts=0;const h=page(path=>!path.startsWith('/goods?')?Promise.resolve([]):++attempts===1?old.promise:Promise.resolve(feed(2)));
 try{const first=h.hooks.show();h.hooks.hide();old.resolve(feed(99));await first;assert.equal(h.goods.value.length,0);assert.equal(h.loading.value,false);await h.hooks.show();assert.deepEqual(h.goods.value.map(row=>row.id),[2]);assert.equal(h.goodsCalls().length,2);}finally{h.close();}
});
test('加载更多时离页保留已成功页，返回重试同一下一页而非从头加载',async()=>{
 const old=deferred();let attempts=0;const h=page(path=>{if(!path.startsWith('/goods?'))return Promise.resolve([]);return ++attempts===2?old.promise:Promise.resolve(feed(attempts));});
 try{await h.hooks.show();const more=h.loadMore();h.hooks.hide();old.resolve(feed(99));await more;await h.hooks.show();assert.equal(h.goodsCalls().length,2);assert.deepEqual(h.goods.value.map(row=>row.id),[1]);assert.equal(h.page.value,0);await h.loadMore();assert.equal(new URLSearchParams(h.goodsCalls()[2].split('?')[1]).get('page'),'1');assert.deepEqual(h.goods.value.map(row=>row.id),[1,3]);}finally{h.close();}
});
test('账号切换清除旧结果，按原筛选重新读取新账号商品',async()=>{
 let sequence=0;const h=page(async path=>path.startsWith('/goods?')?feed(++sequence):[]);
 try{h.keyword.value='教材';h.categoryId.value=4;h.appliedPrice.value={min:'1',max:'50'};await h.hooks.show();await h.loadMore();h.auth.user={id:2,campusId:1};assert.equal(h.goods.value.length,0);assert.equal(h.page.value,0);await flush();assert.deepEqual(h.goods.value.map(row=>row.id),[3]);const p=new URLSearchParams(h.goodsCalls().at(-1).split('?')[1]);assert.equal(p.get('keyword'),'教材');assert.equal(p.get('categoryId'),'4');assert.equal(p.get('maxPrice'),'50');assert.equal(p.get('page'),'0');}finally{h.close();}
});
test('校区变化后离页不在后台请求，返回时读取新校区且旧响应不能覆盖',async()=>{
 const old=deferred();let attempts=0;const h=page(path=>!path.startsWith('/goods?')?Promise.resolve([]):++attempts===1?old.promise:Promise.resolve(feed(2)));
 try{const first=h.hooks.show();h.hooks.hide();h.auth.user.campusId=2;await flush();assert.equal(h.goodsCalls().length,1);await h.hooks.show();old.resolve(feed(99));await first;assert.deepEqual(h.goods.value.map(row=>row.id),[2]);assert.equal(h.loading.value,false);}finally{h.close();}
});
test('正常令牌刷新不清空列表也不触发重新搜索',async()=>{
 const h=page();try{await h.hooks.show();const rows=h.goods.value;h.auth.accessToken='refreshed';await flush();assert.equal(h.goods.value,rows);assert.equal(h.goodsCalls().length,1);}finally{h.close();}
});
test('显式刷新沿用当前结果的筛选，主动搜索则提交最新关键词',async()=>{
 const h=page();try{h.keyword.value='电脑';await h.hooks.show();h.keyword.value='手机';await h.refresh();assert.equal(new URLSearchParams(h.goodsCalls().at(-1).split('?')[1]).get('keyword'),'电脑');await h.search();assert.equal(new URLSearchParams(h.goodsCalls().at(-1).split('?')[1]).get('keyword'),'手机');assert.equal(h.appliedKeyword.value,'手机');}finally{h.close();}
});
test('旧请求 finally 不会结束新账号正在进行的加载',async()=>{
 const old=deferred(),current=deferred();let attempts=0;const h=page(path=>!path.startsWith('/goods?')?Promise.resolve([]):++attempts===1?old.promise:current.promise);
 try{const first=h.hooks.show();h.auth.user={id:2,campusId:2};await flush();old.resolve(feed(99));await first;assert.equal(h.loading.value,true);assert.equal(h.goods.value.length,0);current.resolve(feed(2));await flush();assert.equal(h.loading.value,false);assert.deepEqual(h.goods.value.map(row=>row.id),[2]);}finally{h.close();}
});
test('旧账号或离页迟到的分类与标签不能回填，也不影响新请求忙碌状态',async()=>{
 const oldCategories=deferred(),oldTags=deferred();let categoryCalls=0,tagCalls=0;
 const h=page(path=>path==='/categories/tree'?(++categoryCalls===1?oldCategories.promise:Promise.resolve([{id:2,name:'新分类'}])):path==='/tags'?(++tagCalls===1?oldTags.promise:Promise.resolve([{id:2,name:'新标签'}])):Promise.resolve(feed()));
 try{await h.hooks.show();void h.loadTags();h.hooks.hide();h.auth.user={id:2,campusId:2};await h.hooks.show();void h.loadTags();oldCategories.resolve([{id:99,name:'旧分类'}]);oldTags.resolve([{id:99,name:'旧标签'}]);await flush();assert.deepEqual(h.categories.value.map(row=>row.id),[2]);assert.deepEqual(h.tags.value.map(row=>row.id),[2]);assert.equal(h.tagsLoading.value,false);}finally{h.close();}
});

test('切到我的发布不调用公共搜索，返回全部保留已加载分页与筛选',async()=>{
 const h=page(async path=>path.startsWith('/goods?')?feed(new URLSearchParams(path.split('?')[1]).get('page')==='1'?2:1):[]);
 try{h.keyword.value='手机';await h.hooks.show();await h.loadMore();const rows=h.goods.value;await h.setFeedMode({currentIndex:1});assert.equal(h.feedMode.value,'mine');assert.equal(h.publicationsActive.value,true);assert.equal(h.goodsCalls().length,2);await h.search();await h.loadMore();assert.equal(h.goodsCalls().length,2);await h.setFeedMode({currentIndex:0});assert.equal(h.publicationsActive.value,false);assert.equal(h.goods.value,rows);assert.equal(h.page.value,1);assert.equal(h.appliedKeyword.value,'手机');assert.equal(h.goodsCalls().length,2);}finally{h.close();}
});
test('切到我的发布期间公共列表迟到响应不能回填，切回重新完成查询',async()=>{
 const old=deferred();let attempts=0;const h=page(path=>!path.startsWith('/goods?')?Promise.resolve([]):++attempts===1?old.promise:Promise.resolve(feed(2)));
 try{h.keyword.value='教材';const first=h.hooks.show();await h.setFeedMode({currentIndex:1});old.resolve(feed(99));await first;assert.equal(h.goods.value.length,0);await h.setFeedMode({currentIndex:0});assert.deepEqual(h.goods.value.map(r=>r.id),[2]);assert.equal(h.appliedKeyword.value,'教材');}finally{h.close();}
});
test('个人发布模式在页面隐藏时停止激活，返回仍停留个人发布',async()=>{
 const h=page();try{await h.hooks.show();await h.setFeedMode({currentIndex:1});assert.equal(h.publicationsActive.value,true);h.hooks.hide();assert.equal(h.publicationsActive.value,false);await h.hooks.show();assert.equal(h.publicationsActive.value,true);assert.equal(h.feedMode.value,'mine');assert.equal(h.goodsCalls().length,1);}finally{h.close();}
});
test('我的发布模式换账号不在后台搜索，切回全部按新账号重新获取',async()=>{
 let n=0;const h=page(async path=>path.startsWith('/goods?')?feed(++n):[]);
 try{await h.hooks.show();await h.setFeedMode({currentIndex:1});h.auth.user={id:2,campusId:2};await flush();assert.equal(h.goods.value.length,0);assert.equal(h.goodsCalls().length,1);await h.setFeedMode({currentIndex:0});assert.deepEqual(h.goods.value.map(r=>r.id),[2]);assert.equal(h.goodsCalls().length,2);}finally{h.close();}
});
test('访客可进入我的发布的登录提示，重复或无效切换不会请求',async()=>{
 const h=page();try{h.auth.accessToken='';h.auth.user=null;await h.hooks.show();await h.setFeedMode({currentIndex:1});assert.equal(h.feedMode.value,'mine');const count=h.calls.length;await h.setFeedMode({currentIndex:1});await h.setFeedMode({currentIndex:9});assert.equal(h.feedMode.value,'mine');assert.equal(h.calls.length,count);}finally{h.close();}
});

test('首次进入集市读取全部在售商品，不默认选择第一类或继承筛选',async()=>{
 const h=page();try{
  await h.hooks.show();
  const params=new URLSearchParams(h.goodsCalls()[0].split('?')[1]);
  assert.equal(params.get('status'),'APPROVED');assert.equal(params.has('categoryId'),false);
  assert.equal(params.has('keyword'),false);assert.equal(params.has('tags'),false);
 }finally{h.close();}
});
test('点击底部集市清空分类价格标签和关键词，从第一页展示全部商品',async()=>{
 const h=page();try{
  h.categoryId.value=1;h.keyword.value='手机';h.appliedPrice.value={min:'10',max:'100'};h.appliedTags.value=['5'];h.sort.value=1;
  await h.hooks.show();await h.hooks.tab();
  const params=new URLSearchParams(h.goodsCalls().at(-1).split('?')[1]);
  for(const key of ['categoryId','keyword','tags','minPrice','maxPrice'])assert.equal(params.has(key),false,key);
  assert.equal(params.get('page'),'0');assert.equal(params.get('sortBy'),'createdAt');
  assert.equal(h.categoryId.value,'');assert.equal(h.keyword.value,'');assert.equal(h.sort.value,0);
  assert.equal(h.scrolls.at(-1).scrollTop,0);
 }finally{h.close();}
});
test('主动打开集市与商品页普通返回有区别，主动进入恢复全部',async()=>{
 const h=page();try{
  h.categoryId.value=2;await h.hooks.show();const calls=h.goodsCalls().length;
  h.hooks.hide();await h.hooks.show();
  assert.equal(h.categoryId.value,2);assert.equal(h.goodsCalls().length,calls);
  h.hooks.hide();markMarketEntry();await h.hooks.show();
  assert.equal(h.categoryId.value,'');assert.equal(new URLSearchParams(h.goodsCalls().at(-1).split('?')[1]).has('categoryId'),false);
 }finally{h.close();}
});
test('分类请求未返回时切换全部，迟到分类不能把首页重新缩为该类',async()=>{
 const late=deferred();const h=page(path=>!path.startsWith('/goods?')?Promise.resolve([]):path.includes('categoryId=1')?late.promise:Promise.resolve(feed(33)));
 try{
  h.categoryId.value=1;const old=h.hooks.show();await h.showAllGoods();
  late.resolve(feed(1));await old;
  assert.equal(h.categoryId.value,'');assert.deepEqual(h.goods.value.map(row=>row.id),[33]);
 }finally{h.close();}
});
test('首页初始全部请求与紧接的tab事件不重复查询，触底按原查询连续加载且防重入',async()=>{
 const more=deferred();let n=0;const h=page(path=>!path.startsWith('/goods?')?Promise.resolve([]):++n===1?Promise.resolve(feed(1)):more.promise);
 try{
  const first=h.hooks.show();const tap=h.hooks.tab();await Promise.all([first,tap]);
  assert.equal(h.goodsCalls().length,1);
  const bottom=h.hooks.bottom();h.hooks.bottom();
  assert.equal(h.goodsCalls().length,2);assert.equal(new URLSearchParams(h.goodsCalls()[1].split('?')[1]).get('page'),'1');
  more.resolve(feed(2,true));await bottom;await flush();
  assert.deepEqual(h.goods.value.map(row=>row.id),[1,2]);assert.equal(h.hasMore.value,false);
  h.hooks.bottom();assert.equal(h.goodsCalls().length,2);
 }finally{h.close();}
});
test('分页结构不完整时显示错误，不能把缺失last字段当成全部展示完成',async()=>{
 const h=page(async path=>path.startsWith('/goods?')?{content:[{id:1}],totalElements:33}:[]);
 try{await h.hooks.show();assert.match(h.error.value,/数据|响应/);assert.equal(h.goods.value.length,0);}
 finally{h.close();}
});

test('手机下拉刷新沿用已提交筛选，成功前保留商品并结束原生刷新状态',async()=>{
 const pending=deferred();let n=0;
 const h=page(path=>!path.startsWith('/goods?')?Promise.resolve([]):++n===1?Promise.resolve(feed(1)):pending.promise);
 try{
  h.categoryId.value=3;h.keyword.value='手机';h.appliedPrice.value={min:'10',max:'99'};
  await h.hooks.show();h.keyword.value='未提交的草稿';const rows=h.goods.value;
  const pull=h.hooks.pull();assert.equal(h.goods.value,rows);assert.equal(h.stopped.length,0);
  const p=new URLSearchParams(h.goodsCalls().at(-1).split('?')[1]);assert.equal(p.get('keyword'),'手机');assert.equal(p.get('categoryId'),'3');assert.equal(p.get('minPrice'),'10');
  pending.resolve(feed(2,true));await pull;assert.deepEqual(h.goods.value.map(row=>row.id),[2]);assert.equal(h.stopped.length,1);
 }finally{h.close();}
});
test('刷新断网保留已经加载的商品，不留下旋转中的下拉指示',async()=>{
 let n=0;const h=page(async path=>{if(!path.startsWith('/goods?'))return [];if(++n===1)return feed(1);throw Error('网络暂不可用');});
 try{await h.hooks.show();const rows=h.goods.value;await h.hooks.pull();assert.equal(h.goods.value,rows);assert.equal(h.error.value,'网络暂不可用');assert.equal(h.stopped.length,1);}finally{h.close();}
});
test('刷新中离开后取消原生状态，迟到响应不影响返回后的商品',async()=>{
 const pending=deferred();let n=0;const h=page(path=>!path.startsWith('/goods?')?Promise.resolve([]):++n===1?Promise.resolve(feed(1)):pending.promise);
 try{await h.hooks.show();const pull=h.hooks.pull();h.hooks.hide();assert.equal(h.stopped.length,1);await h.hooks.show();pending.resolve(feed(99));await pull;assert.deepEqual(h.goods.value.map(row=>row.id),[1]);assert.equal(h.stopped.length,1);}finally{h.close();}
});

test('网页到达页底不自动追加商品，继续浏览按钮仍可加载；手机保留自动分页',async()=>{
 for(const web of [true,false]){const h=page(undefined,web);try{await h.hooks.show();await h.hooks.bottom();assert.equal(h.goodsCalls().length,web?1:2);if(web){await h.loadMore();assert.equal(h.goodsCalls().length,2);}}finally{h.close();}}
});
