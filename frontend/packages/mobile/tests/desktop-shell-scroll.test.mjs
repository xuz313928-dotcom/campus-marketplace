import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {restoreList} from '../src/web/list-return.mjs';
import {syncDesktopFilters} from '../src/lib/desktop-context.mjs';
import {webRoute,webTarget,webSection,webWorkspace} from '../src/web/navigation.mjs';
import {editorialRoute} from '../src/web/page-glide.mjs';
import {webPageLayout} from '../src/web/page-layout.mjs';
const source=readFileSync(new URL('../src/web/DesktopShell.vue',import.meta.url),'utf8');
const syncSource=source.match(/function syncRoute\([^)]*\)\{[\s\S]*?\n\}\r?\nfunction navigate/)[0].replace(/\r?\nfunction navigate$/,'');
const pagesConfig=JSON.parse(readFileSync(new URL('../src/pages.json',import.meta.url),'utf8'));
function shell(hash){
 const oldWindow=globalThis.window,oldDocument=globalThis.document;
 const route={value:webRoute(hash,pagesConfig.pages)},currentTarget={value:webTarget(hash)},scrolls=[],focus=[],presentation=[],frames=[];
 let sync;
 globalThis.document={documentElement:{classList:{contains:()=>true},dataset:{},toggleAttribute(name,on){this[name]=on}}};
 globalThis.window={location:{hash},scrollY:710,matchMedia:()=>({matches:true}),history:{state:{router:'existing'},replaceState(state,title,url){window.location.hash=url;}},dispatchEvent:event=>sync(event),scrollTo:options=>{scrolls.push(options);window.scrollY=options.top;}};
 Object.assign(window,{document,innerHeight:800,requestAnimationFrame:fn=>frames.push(fn),cancelAnimationFrame(){},addEventListener(){},removeEventListener(){}});
 document.documentElement.scrollHeight=4000;
 const deps={window,document,cancelReturn:undefined,restoreList,editorialRoute,route,currentTarget,webTarget,webRoute,pagesConfig,webPageLayout,keyword:{value:''},webSearchKeyword:()=>null,getCurrentPages:()=>[],section:{get value(){return webSection(route.value.path);}},layout:{get value(){return webWorkspace(route.value.path);}},mobileDockVisible:{value:true},applySiteHead(){},unlock(){},mobileMenuOpen:{value:false},searchOpen:{value:true},requestAnimationFrame:fn=>frames.push(fn),focusContent:()=>focus.push(true),loadSitePresentation:()=>{presentation.push(true);return Promise.resolve();}};
 sync=new Function(...Object.keys(deps),syncSource+';return syncRoute;')(...Object.values(deps));
 return{sync,scrolls,focus,presentation,route,currentTarget,searchOpen:deps.searchOpen,flush:()=>{while(frames.length)frames.shift()();},close(){if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;}};
}
test('社区推荐、收藏、我的更新地址时保留滚动位置和焦点，不重新请求宣传配置',()=>{
 const h=shell('#/pages/community/index');try{for(const filters of [{mine:null,collected:'1'},{mine:'1',collected:null},{mine:null,collected:null}]){assert.equal(syncDesktopFilters('/pages/community/index',filters),true);h.flush();assert.equal(window.scrollY,710);assert.equal(h.route.value.path,'/pages/community/index');assert.equal(h.currentTarget.value,webTarget(window.location.hash));}assert.deepEqual(h.scrolls,[]);assert.deepEqual(h.focus,[]);assert.deepEqual(h.presentation,[]);}finally{h.close();}
});
test('消息与预约在页内切换也不回到页首',()=>{
 const h=shell('#/pages/messages/index');try{syncDesktopFilters('/pages/messages/index',{section:'reservations'});h.flush();assert.equal(window.scrollY,710);assert.equal(window.location.hash,'#/pages/messages/index?section=reservations');assert.equal(h.scrolls.length,0);}finally{h.close();}
});
test('实际打开其他页面或另一件商品仍回到页首并聚焦主内容',()=>{
 for(const [before,after] of [['#/pages/messages/index','#/pages/chat/index?userId=2'],['#/pages/community/index','#/pages/community/publish?type=image'],['#/pages/goods/detail?id=230','#/pages/goods/detail?id=226']]){const h=shell(before);try{window.location.hash=after;h.sync({type:'hashchange'});h.flush();assert.equal(document.documentElement['data-editorial-page'],!after.includes('/chat/index'));assert.equal(window.scrollY,0);assert.equal(h.searchOpen.value,false);assert.equal(h.scrolls.length,1);assert.equal(h.focus.length,1);assert.equal(h.presentation.length,1);h.sync({type:'popstate'});h.flush();assert.equal(h.scrolls.length,1);}finally{h.close();}}
});
test('浏览器从商品详情返回列表时使用历史记录中的滚动位置',()=>{
 const h=shell('#/pages/goods/detail?id=451');
 try{
  window.location.hash='#/pages/search/index?categoryId=3';
  h.sync({type:'popstate',state:{scroll:{left:0,top:1246}}});
  h.sync({type:'hashchange'});
  h.flush();
  assert.equal(window.scrollY,1246);
  assert.equal(h.scrolls.length,1);
 }finally{h.close();}
});
