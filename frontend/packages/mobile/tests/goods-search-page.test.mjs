import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ref,computed,watch,reactive,effectScope} from 'vue';
import {usePagedList} from '../src/lib/paged-list.mjs';
import {leafCategories,activeCampaigns,catalogPath} from '../src/web/department.mjs';
import {categoryArtwork} from '../src/lib/category-artwork.mjs';
import * as historyTools from '../src/lib/goods-search-history.mjs';

const source=fs.readFileSync(new URL('../src/pages/search/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const result=(rows=[],last=true,total=rows.length)=>({content:rows,last,totalElements:total,size:16});
const params=path=>new URLSearchParams(path.split('?')[1]);
function searchPage(handler=async()=>result([]),loggedIn=true,desktopPortal=false,viewport){
  const auth=reactive({accessToken:loggedIn?'session-a':'',user:loggedIn?{id:1,campusId:2}:null});
  const hooks={},calls=[],routes=[],store=new Map(),scope=effectScope();let hiddenKeyboard=0;
  const uni={getStorageSync:key=>store.get(key),setStorageSync:(key,value)=>store.set(key,value),removeStorageSync:key=>store.delete(key),hideKeyboard:()=>hiddenKeyboard++};
  const deps={window:viewport,ref,computed,watch,auth,usePagedList,...historyTools,__CAMPUS_WEB__:desktopPortal,leafCategories,activeCampaigns,catalogPath,categoryArtwork,sitePresentation:{banners:[]},loadSitePresentation:async()=>{},media:value=>value,
    request:async path=>{calls.push(path);return handler(path);},query:values=>'?'+new URLSearchParams(values).toString(),go:path=>routes.push(path),
    onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onUnload:fn=>hooks.unload=fn,uni};
deps.loadCategoryTree=()=>deps.request('/categories/tree');
  const state=scope.run(()=>new Function(...Object.keys(deps),source+';return {keyword,appliedKeyword,sort,focused,inputError,history,goods,total,page,hasMore,loading,loadingMore,error,moreError,loaded,submit,retry,loadMore,changeSort,clearSearch,clearHistory,openGoods,catalogueCategories,catalogueError,loadCatalogue,openCategory};')(...Object.values(deps)));
  return {...state,auth,hooks,calls,routes,store,uni,keyboardHides:()=>hiddenKeyboard,close:()=>{hooks.unload();scope.stop();}};
}

test('独立搜索页首次进入不查空词，匿名确认事件用最新关键词调用真实商品接口',async()=>{
  const h=searchPage(async()=>result([{id:1,title:'接口商品'}]),false);
  try{await h.hooks.show();assert.equal(h.calls.length,0);assert.equal(h.focused.value,true);h.keyword.value='旧输入';await h.submit({value:' 手机  128G '});
    const query=params(h.calls[0]);assert.ok(h.calls[0].startsWith('/goods?'));assert.equal(query.get('keyword'),'手机 128G');assert.equal(query.get('status'),'APPROVED');assert.equal(query.get('page'),'0');assert.equal(query.get('size'),'16');assert.equal(query.get('sortBy'),'createdAt');assert.equal(query.get('sortDirection'),'DESC');
    assert.equal(h.appliedKeyword.value,'手机 128G');assert.deepEqual(h.history.value,['手机 128G']);assert.equal(h.goods.value[0].id,1);assert.equal(h.keyboardHides(),1);
  }finally{h.close();}
});

test('排序、翻页及重试绑定已提交关键词，不被输入草稿替换',async()=>{
  const h=searchPage(async path=>result([{id:Number(params(path).get('page'))+1}],false,4));
  try{h.hooks.show();await h.submit({value:'手机'});h.keyword.value='未提交的电脑';await h.changeSort(1);await h.loadMore();
    assert.ok(h.calls.every(path=>params(path).get('keyword')==='手机'));assert.equal(params(h.calls[1]).get('sortBy'),'price');assert.equal(params(h.calls[1]).get('sortDirection'),'ASC');assert.equal(params(h.calls[2]).get('page'),'1');
    await h.changeSort(2);assert.equal(params(h.calls.at(-1)).get('sortDirection'),'DESC');await h.retry();assert.equal(params(h.calls.at(-1)).get('keyword'),'手机');
    const count=h.calls.length;await h.changeSort(9);assert.equal(h.calls.length,count);await h.submit({value:'教材'});assert.equal(h.sort.value,0);assert.equal(params(h.calls.at(-1)).get('keyword'),'教材');
  }finally{h.close();}
});

test('较慢旧搜索不能覆盖新词、新数量或后续分页',async()=>{
  const old=deferred();const h=searchPage(path=>params(path).get('keyword')==='旧词'?old.promise:Promise.resolve(result([{id:2}],false,7)));
  try{h.hooks.show();const first=h.submit({value:'旧词'});await h.submit({value:'手机'});old.resolve(result([{id:99}],true,99));await first;
    assert.equal(h.appliedKeyword.value,'手机');assert.equal(h.total.value,7);assert.deepEqual(h.goods.value.map(row=>row.id),[2]);await h.loadMore();assert.equal(params(h.calls.at(-1)).get('keyword'),'手机');
  }finally{h.close();}
});

test('清空搜索立即回到搜索入口，迟到结果不能回填',async()=>{
  const slow=deferred();const h=searchPage(()=>slow.promise);
  try{h.hooks.show();const pending=h.submit({value:'手机'});h.clearSearch();assert.equal(h.appliedKeyword.value,'');assert.equal(h.keyword.value,'');assert.equal(h.focused.value,true);slow.resolve(result([{id:99}]));await pending;
    assert.deepEqual(h.goods.value,[]);assert.equal(h.total.value,0);assert.equal(h.loaded.value,false);assert.equal(h.loading.value,false);await h.loadMore();await h.retry();assert.equal(h.calls.length,1);
  }finally{h.close();}
});

test('空词与超长词不发请求、不制造历史，最大长度词可正常搜索',async()=>{
  const h=searchPage();try{h.hooks.show();await h.submit({value:'  \n '});await h.submit({value:'手'.repeat(101)});assert.equal(h.calls.length,0);assert.match(h.inputError.value,/100/);assert.deepEqual(h.history.value,[]);await h.submit({value:'手'.repeat(100)});assert.equal(h.calls.length,1);assert.equal(h.inputError.value,'');}finally{h.close();}
});

test('列表或数量响应异常显示错误，不能伪装为零条搜索结果',async()=>{
  for(const payload of [null,{}, {content:null,totalElements:0},result([null]),result([{}]),{content:[],last:true,totalElements:null},{content:[],last:true,totalElements:false},{content:[],last:true,totalElements:'invalid'}]){
    const h=searchPage(async()=>payload);try{h.hooks.show();await h.submit({value:'手机'});assert.match(h.error.value,/结果未完整/);assert.equal(h.loaded.value,false);assert.deepEqual(h.goods.value,[]);}finally{h.close();}
  }
});

test('网络错误保留提交词供重试，真实空结果才进入已加载状态',async()=>{
  let attempts=0;const h=searchPage(async()=>{if(++attempts===1)throw Error('网络断开');return result([]);});
  try{h.hooks.show();await h.submit({value:'手机'});assert.equal(h.error.value,'网络断开');assert.equal(h.loaded.value,false);assert.equal(h.appliedKeyword.value,'手机');h.keyword.value='草稿';await h.retry();assert.equal(h.error.value,'');assert.equal(h.loaded.value,true);assert.equal(h.total.value,0);assert.equal(params(h.calls.at(-1)).get('keyword'),'手机');}finally{h.close();}
});

test('连续翻页只查一次，失败保留已加载商品且重试同页',async()=>{
  const slow=deferred();let nextAttempts=0;const h=searchPage(path=>params(path).get('page')==='0'?Promise.resolve(result([{id:1}],false,2)):++nextAttempts===1?slow.promise:Promise.resolve(result([{id:2}],true,2)));
  try{h.hooks.show();await h.submit({value:'手机'});const more=h.loadMore();await h.loadMore();assert.equal(h.calls.length,2);slow.reject(Error('翻页断网'));await more;assert.deepEqual(h.goods.value.map(row=>row.id),[1]);assert.equal(h.moreError.value,'翻页断网');await h.loadMore();assert.equal(h.calls[1],h.calls[2]);assert.deepEqual(h.goods.value.map(row=>row.id),[1,2]);assert.equal(h.hasMore.value,false);}finally{h.close();}
});

test('账号切换清空旧结果并隔离本机历史与迟到响应',async()=>{
  const slow=deferred();let n=0;const h=searchPage(()=>++n===1?slow.promise:Promise.resolve(result([{id:2}])));
  try{historyTools.rememberSearch(h.uni,'user:2','新账号旧记录');h.hooks.show();const first=h.submit({value:'账号一搜索'});h.auth.user={id:2,campusId:3};assert.equal(h.appliedKeyword.value,'');assert.deepEqual(h.goods.value,[]);assert.deepEqual(h.history.value,['新账号旧记录']);slow.resolve(result([{id:99}]));await first;assert.deepEqual(h.goods.value,[]);await h.submit({value:'账号二搜索'});assert.deepEqual(h.history.value,['账号二搜索','新账号旧记录']);assert.deepEqual(historyTools.readSearchHistory(h.uni,'user:1'),['账号一搜索']);assert.deepEqual(h.goods.value.map(row=>row.id),[2]);}finally{h.close();}
});

test('正常令牌续期不清空关键词、分页或历史',async()=>{
  const h=searchPage(async()=>result([{id:1}]));try{h.hooks.show();await h.submit({value:'手机'});const rows=h.goods.value;h.auth.accessToken='refreshed-session';assert.equal(h.goods.value,rows);assert.equal(h.appliedKeyword.value,'手机');assert.deepEqual(h.history.value,['手机']);assert.equal(h.calls.length,1);}finally{h.close();}
});

test('隐藏页不接受迟到响应，返回重试未完成查询而非草稿',async()=>{
  const slow=deferred();let n=0;const h=searchPage(()=>++n===1?slow.promise:Promise.resolve(result([{id:2}])));
  try{h.hooks.show();const first=h.submit({value:'手机'});h.keyword.value='隐藏前草稿';h.hooks.hide();slow.resolve(result([{id:99}]));await first;assert.deepEqual(h.goods.value,[]);assert.equal(h.loading.value,false);await h.submit({value:'后台操作'});assert.equal(h.calls.length,1);await h.hooks.show();assert.deepEqual(h.goods.value.map(row=>row.id),[2]);assert.equal(params(h.calls[1]).get('keyword'),'手机');}finally{h.close();}
});

test('商品详情返回搜索页保留成功加载的所有分页和位置，不重复请求',async()=>{
  const h=searchPage(async path=>result([{id:Number(params(path).get('page'))+1}],params(path).get('page')==='1',2));
  try{h.hooks.show();await h.submit({value:'手机'});await h.loadMore();const rows=h.goods.value;h.openGoods({id:2});assert.deepEqual(h.routes,['/pages/goods/detail?id=2']);h.hooks.hide();h.openGoods({id:1});await h.hooks.show();assert.equal(h.goods.value,rows);assert.equal(h.calls.length,2);assert.equal(h.page.value,1);assert.equal(h.routes.length,1);}finally{h.close();}
});

test('同关键词加载中重复提交不并发，清历史仅清当前账号',async()=>{
  const slow=deferred();const h=searchPage(()=>slow.promise);
  try{historyTools.rememberSearch(h.uni,'guest','访客记录');h.hooks.show();const first=h.submit({value:'手机'});await h.submit({value:'手机'});assert.equal(h.calls.length,1);h.clearHistory();assert.deepEqual(h.history.value,[]);assert.deepEqual(historyTools.readSearchHistory(h.uni,'guest'),['访客记录']);slow.resolve(result([]));await first;}finally{h.close();}
});


test('桌面搜索入口携带关键词，首次展示后自动搜索一次，返回保留结果',async()=>{
 const h=searchPage(async()=>result([{id:9,title:'手机'}]));
 try{h.hooks.load({keyword:' 手机 128G '});assert.equal(h.calls.length,0);await h.hooks.show();assert.equal(params(h.calls[0]).get('keyword'),'手机 128G');assert.equal(h.appliedKeyword.value,'手机 128G');h.hooks.hide();await h.hooks.show();assert.equal(h.calls.length,1);}finally{h.close();}
});


test('分类导航保留真实分类编号，排序与翻页不会丢失分类',async()=>{const h=searchPage(async()=>result([{id:9}],false,4),false);try{h.hooks.load({categoryId:'7',categoryName:'生活用品'});await h.hooks.show();assert.equal(params(h.calls[0]).get('categoryId'),'7');await h.changeSort(1);await h.loadMore();assert.ok(h.calls.every(p=>params(p).get('categoryId')==='7'));h.clearSearch();const n=h.calls.length;await h.hooks.show();assert.equal(h.calls.length,n);}finally{h.close();}});


test('网页集市空词入口直接读取真实在售商品，分类来自后台且不弹出输入焦点',async()=>{
 const h=searchPage(async path=>path==='/categories/tree'?[{id:3,name:'数码',children:[{id:8,name:'手机',iconUrl:'/api/uploads/category.jpg'}]}]:result([{id:10,title:'真实接口商品'}],false,21),false,true);
 try{await h.hooks.show();assert.equal(h.focused.value,false);assert.equal(h.goods.value[0].id,10);assert.equal(h.total.value,21);assert.equal(h.catalogueCategories.value[0].id,8);const list=h.calls.find(x=>x.startsWith('/goods?'));assert.equal(params(list).get('keyword'),'');assert.equal(params(list).get('status'),'APPROVED');assert.equal(params(list).get('size'),'20');h.openCategory(h.catalogueCategories.value[0]);assert.equal(h.routes[0],'/pages/search/index?categoryId=8&categoryName='+encodeURIComponent('手机'));await h.changeSort(1);assert.equal(params(h.calls.at(-1)).get('sortBy'),'price');await h.loadMore();assert.equal(params(h.calls.at(-1)).get('page'),'1');}finally{h.close();}
});

test('网页清除搜索重新读取全部商品，空库存不制造替代商品',async()=>{
 const h=searchPage(async path=>path==='/categories/tree'?[]:params(path).get('keyword')?result([{id:9}]):result([]),false,true);
 try{await h.hooks.show();assert.equal(h.loaded.value,true);assert.equal(h.total.value,0);assert.deepEqual(h.goods.value,[]);await h.submit({value:'手机'});assert.equal(h.goods.value[0].id,9);await h.clearSearch();assert.equal(h.appliedKeyword.value,'');assert.deepEqual(h.goods.value,[]);assert.equal(params(h.calls.at(-1)).get('keyword'),'');assert.equal(h.focused.value,false);}finally{h.close();}
});

test('网页离页后的旧分类不能覆盖返回后的新配置，分类失败可独立重试',async()=>{
 const slow=deferred();let attempts=0;
 const h=searchPage(async path=>path==='/categories/tree'?(++attempts===1?slow.promise:attempts===2?Promise.reject(Error('分类断网')):[{id:4,name:'图书'}]):result([]),false,true);
 try{await h.hooks.show();h.hooks.hide();await h.hooks.show();slow.resolve([{id:99,name:'旧分类'}]);await new Promise(r=>setImmediate(r));assert.deepEqual(h.catalogueCategories.value,[]);assert.equal(h.catalogueError.value,'分类断网');await h.loadCatalogue();assert.equal(h.catalogueCategories.value[0].id,4);assert.equal(h.catalogueError.value,'');assert.equal(h.total.value,0);}finally{h.close();}
});

test('窄屏网页直接进入分类后仍可在当前集市连续切换，独立手机端保持原搜索流程',async()=>{
 const rows=[{id:4,name:'图书教材'},{id:5,name:'运动户外'}];
 const handler=async path=>path==='/categories/tree'?rows:result([{id:9}]);
 for(const web of [true,false]){
  const h=searchPage(handler,false,web,{innerWidth:390});
  try{
   h.hooks.load({categoryId:'4',categoryName:'图书教材'});
   await h.hooks.show();
   assert.equal(h.calls.includes('/categories/tree'),web);
   assert.equal(h.catalogueCategories.value.length,web?2:0);
   assert.equal(params(h.calls.find(path=>path.startsWith('/goods?'))).get('categoryId'),'4');
  }finally{h.close();}
 }
});
