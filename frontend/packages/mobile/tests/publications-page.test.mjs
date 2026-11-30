import {requestLoginPrompt} from '../src/lib/login-prompt.mjs';
import {openDesktopPage} from '../src/lib/desktop-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ref,reactive,watch,effectScope,computed} from 'vue';
import {pageAccount} from '../src/lib/page-session.mjs';
import {usePagedList} from '../src/lib/paged-list.mjs';

const read=path=>fs.readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
const script=path=>read(path).match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const flush=()=>new Promise(setImmediate);
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const response=rows=>({content:rows,totalElements:rows.length,last:true,size:20});

function standalone(request,{loggedIn=true}={}){
  const hooks={},scope=effectScope(),calls=[];
  const auth=reactive({accessToken:loggedIn?'token':'',user:loggedIn?{id:1}:null});
  const deps={ref,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onUnload:fn=>hooks.unload=fn};
  const page=scope.run(()=>new Function(...Object.keys(deps),script('pages/mine/publications.vue')+';return {pageVisible};')(...Object.values(deps)));
  let disposePanel;
  const panelDeps={ref,computed,watch,onBeforeUnmount:fn=>disposePanel=fn,defineProps:()=>({get active(){return page.pageVisible.value;}}),auth,pageAccount,usePagedList,
    request:async path=>{calls.push(path);return request(path);},query:params=>'?'+new URLSearchParams(params).toString(),go:()=>{},money:String,media:String,statusText:String};
  const panel=scope.run(()=>new Function(...Object.keys(panelDeps),script('components/MyPublicationsPanel.vue')+';return {goods,load,loading};')(...Object.values(panelDeps)));
  return{...page,...panel,auth,calls,hooks,close:()=>{hooks.unload();disposePanel();scope.stop();}};
}

test('我的发布注册为可返回的独立页面，导航不会增加或切换底部栏目',()=>{
  const pages=JSON.parse(read('pages.json'));
  assert.equal(pages.pages.filter(page=>page.path==='pages/mine/publications').length,1);
  assert.equal(pages.pages.find(page=>page.path==='pages/mine/publications').style.navigationBarTitleText,'我的发布');
  assert.equal(pages.tabBar.list.some(tab=>tab.pagePath==='pages/mine/publications'),false);
  assert.deepEqual(pages.tabBar.list.map(tab=>tab.text),['集市','消息','动态','我的']);
  const body=read('lib/api.js').match(/export function go\(path\) \{([\s\S]*?)\n\}/)[1];
  const calls=[],uni={navigateTo:args=>calls.push(['push',args.url]),switchTab:args=>calls.push(['tab',args.url])};
  const go=new Function('requestLoginPrompt','openDesktopPage','notify','markMarketEntry','uni','path',body).bind(null,requestLoginPrompt,openDesktopPage,()=>{},()=>{},uni);
  go('/pages/mine/publications');go('/pages/mine/index');
  assert.deepEqual(calls,[['push','/pages/mine/publications'],['tab','/pages/mine/index']]);
  assert.match(read('pages/mine/publications.vue'),/<MyPublicationsPanel :active="pageVisible"\s*\/>/);
});

test('独立发布页显示才取真实本人接口，离页隔离迟到数据，返回重新同步',async()=>{
  const slow=deferred();let count=0;
  const h=standalone(()=>++count===1?slow.promise:response([{id:2,status:'APPROVED'}]));
  try{
    await flush();assert.equal(h.calls.length,0);
    h.hooks.show();await flush();assert.deepEqual(h.calls,['/goods/my?page=0&size=20']);
    h.hooks.hide();slow.resolve(response([{id:99,status:'PENDING'}]));await flush();
    assert.equal(h.goods.value.length,0);assert.equal(h.loading.value,false);
    h.hooks.show();await flush();assert.equal(h.goods.value[0].id,2);assert.equal(h.goods.value[0].status,'APPROVED');
    h.hooks.unload();await h.load();assert.equal(h.calls.length,2);
  }finally{h.close();}
});

test('从商品详情返回发布页会同步巡查下架后的商品状态',async()=>{
  let count=0;const h=standalone(async()=>response([{id:1,status:++count===1?'APPROVED':'OFFLINE'}]));
  try{h.hooks.show();await flush();assert.equal(h.goods.value[0].status,'APPROVED');h.hooks.hide();h.hooks.show();await flush();assert.equal(h.goods.value[0].status,'OFFLINE');assert.equal(h.calls.length,2);}finally{h.close();}
});

test('访客直接打开新页不读私有商品，完成登录后显示本人的列表',async()=>{
  const h=standalone(async()=>response([{id:7}]),{loggedIn:false});
  try{h.hooks.show();await flush();assert.equal(h.calls.length,0);h.auth.accessToken='new-token';h.auth.user={id:7};await flush();assert.deepEqual(h.calls,['/goods/my?page=0&size=20']);assert.equal(h.goods.value[0].id,7);}finally{h.close();}
});
