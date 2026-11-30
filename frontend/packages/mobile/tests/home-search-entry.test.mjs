import {requestLoginPrompt} from '../src/lib/login-prompt.mjs';
import {openDesktopPage} from '../src/lib/desktop-context.mjs';
import { marketEntryVersion,markMarketEntry,takeMarketCategory } from '../src/lib/home-navigation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ref,computed,watch,reactive,effectScope} from 'vue';
import {pageAccount} from '../src/lib/page-session.mjs';
import {availableTags,selectedTagIds} from '../src/lib/catalog-tags.mjs';
import {priceRangeError,flattenCategories} from '../src/lib/form-validation.mjs';
const read=path=>fs.readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
const source=read('pages/home/index.vue').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');

function home(webPortal=false){
  const auth=reactive({accessToken:'session',user:{id:1,campusId:1}}),calls=[],hooks={},routes=[],toasts=[],timers=[],scope=effectScope();
  const deps={__CAMPUS_WEB__:webPortal,setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout(){},ref,computed,watch,auth,pageAccount,marketEntryVersion,takeMarketCategory,availableTags,selectedTagIds,priceRangeError,flattenCategories,
    query:values=>'?'+new URLSearchParams(Object.entries(values).filter(([,value])=>value!==''&&value!=null)).toString(),go(){},
    request:async path=>{calls.push(path);return path.startsWith('/goods?')?{content:[{id:1}],last:true,totalElements:1}:[];},
    onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onTabItemTap:fn=>hooks.tab=fn,onReachBottom:fn=>hooks.bottom=fn,onPullDownRefresh:fn=>hooks.pull=fn,uni:{showTabBar(){},hideTabBar(){},navigateTo:options=>routes.push(options),showToast:options=>toasts.push(options)}};
deps.loadCategoryTree=()=>deps.request('/categories/tree');
  const state=scope.run(()=>new Function(...Object.keys(deps),source+';return {openSearch,openingSearch,openPage,openingDestination,goods,keyword,refresh,openFilters};')(...Object.values(deps)));
  return {...state,calls,hooks,routes,toasts,runTimers:async()=>{for(const timer of timers.splice(0))timer();await Promise.resolve();},close:()=>{hooks.hide();scope.stop();}};
}

test('首页整个搜索入口使用独立普通页面，底栏仍为四个栏目',()=>{
  const config=JSON.parse(read('pages.json'));
  assert.equal(config.pages.filter(page=>page.path==='pages/search/index').length,1);
  assert.equal(config.tabBar.list.some(tab=>tab.pagePath==='pages/search/index'),false);
  assert.deepEqual(config.tabBar.list.map(tab=>tab.text),['集市','消息','动态','我的']);
  assert.match(read('pages/home/index.vue'),/<button[^>]*class="market-search"[^>]*@click="openSearch"/);
  assert.doesNotMatch(read('pages/home/index.vue'),/<uni-search-bar\b/);
  const body=read('lib/api.js').match(/export function go\(path\) \{([\s\S]*?)\n\}/)[1],routes=[];
  new Function('requestLoginPrompt','openDesktopPage','notify','markMarketEntry','uni','path',body)(requestLoginPrompt,openDesktopPage,()=>{},()=>{},{navigateTo:args=>routes.push(['push',args.url]),switchTab:args=>routes.push(['tab',args.url])},'/pages/search/index');
  assert.deepEqual(routes,[['push','/pages/search/index']]);
});

test('点击搜索入口只跳转且防连点，返回集市保留商品并刷新后台分类',async()=>{
  const h=home();try{await h.hooks.show();const calls=h.calls.length,rows=h.goods.value,goodsCalls=h.calls.filter(path=>path.startsWith('/goods?')).length;h.keyword.value='未提交的首页草稿';h.openSearch();h.openSearch();assert.equal(h.routes.length,1);assert.equal(h.routes[0].url,'/pages/search/index');assert.equal(h.calls.length,calls);h.hooks.hide();h.openSearch();assert.equal(h.routes.length,1);await h.hooks.show();assert.equal(h.goods.value,rows);assert.equal(h.calls.filter(path=>path.startsWith('/goods?')).length,goodsCalls);assert.equal(h.calls.length,calls+1);assert.equal(h.calls.at(-1),'/categories/tree');h.openSearch();assert.equal(h.routes.length,2);}finally{h.close();}
});

test('搜索页跳转失败可重新点击，后台失败不会弹提示',async()=>{
  const h=home();try{await h.hooks.show();h.openSearch();h.routes[0].fail();assert.equal(h.openingSearch.value,false);assert.equal(h.toasts.length,1);h.openSearch();assert.equal(h.routes.length,2);h.hooks.hide();h.routes[1].fail();assert.equal(h.toasts.length,1);}finally{h.close();}
});

test('返回首页后旧导航失败不能解除新导航锁或弹旧错误，新失败仍可重试',async()=>{
  const h=home();
  try{
    await h.hooks.show();h.openSearch();const first=h.routes[0];
    h.hooks.hide();await h.hooks.show();h.openSearch();const second=h.routes[1];
    assert.equal(h.openingSearch.value,true);assert.equal(h.routes.length,2);
    first.fail();
    assert.equal(h.openingSearch.value,true);assert.equal(h.toasts.length,0);
    h.openSearch();assert.equal(h.routes.length,2);
    second.fail();
    assert.equal(h.openingSearch.value,false);assert.equal(h.toasts.length,1);
    h.openSearch();assert.equal(h.routes.length,3);assert.equal(h.openingSearch.value,true);
  }finally{h.close();}
});


test('其他页面主动打开首页记录全部商品意图，普通页面与其他tab不影响首页筛选',()=>{
  const body=read('lib/api.js').match(/export function go\(path\) \{([\s\S]*?)\n\}/)[1],routes=[];
  const invoke=new Function('requestLoginPrompt','openDesktopPage','notify','uni','path','markMarketEntry',body).bind(null,requestLoginPrompt,openDesktopPage,()=>{});
  const uni={navigateTo:args=>routes.push(['push',args.url]),switchTab:args=>routes.push(['tab',args.url])};
  const version=marketEntryVersion();
  invoke(uni,'/pages/messages/index',markMarketEntry);
  invoke(uni,'/pages/search/index',markMarketEntry);
  assert.equal(marketEntryVersion(),version);
  invoke(uni,'/pages/home/index',markMarketEntry);
  assert.equal(marketEntryVersion(),version+1);
  assert.deepEqual(routes.at(-1),['tab','/pages/home/index']);
});

test('首页发布识图和商品入口共享导航锁，快速连点仅打开一页，失败可重试',async()=>{
 const h=home();try{
  await h.hooks.show();h.openPage('/pages/search/image');h.openSearch();h.openPage('/pages/publish/index');assert.equal(h.routes.length,1);
  h.routes[0].fail();assert.equal(h.openingDestination.value,false);assert.equal(h.toasts.length,1);
  h.openPage('/pages/publish/index');const old=h.routes[1];h.hooks.hide();await h.hooks.show();h.openPage('/pages/goods/detail?id=10');old.fail();
  assert.equal(h.openingDestination.value,true);assert.equal(h.toasts.length,1);assert.equal(h.routes.at(-1).url,'/pages/goods/detail?id=10');
 }finally{h.close();}
});


test('mobile market does not fetch community videos on entry or refresh; public web keeps its existing feed',async()=>{
 const h=home();try{await h.hooks.show();await h.runTimers();await h.refresh();await h.runTimers();assert.ok(h.calls.some(p=>p.startsWith('/goods?')));assert.equal(h.calls.some(p=>p.startsWith('/posts?')),false);}finally{h.close();}
 const web=home(true);try{await web.hooks.show();await web.runTimers();assert.ok(web.calls.some(p=>p.startsWith('/posts?')));}finally{web.close();}
});

test('筛选标签按需读取并复用，主动刷新才重新加载已使用的标签',async()=>{
 const h=home();try{
  await h.hooks.show();assert.equal(h.calls.includes('/tags'),false);
  h.openFilters();await Promise.resolve();await Promise.resolve();
  assert.equal(h.calls.filter(path=>path==='/tags').length,1);
  h.openFilters();await Promise.resolve();assert.equal(h.calls.filter(path=>path==='/tags').length,1);
  await h.refresh();assert.equal(h.calls.filter(path=>path==='/tags').length,2);
 }finally{h.close();}
});
