import { marketEntryVersion, takeMarketCategory } from '../src/lib/home-navigation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ref, computed, watch, reactive, effectScope } from 'vue';
import { parse } from 'vue/compiler-sfc';
import { availableTags, selectedTagIds } from '../src/lib/catalog-tags.mjs';
import { notificationTarget, notificationCategory } from '../src/lib/notifications.mjs';
import { createPageSession, pageAccount } from '../src/lib/page-session.mjs';
import { priceRangeError, flattenCategories } from '../src/lib/form-validation.mjs';
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const query=params=>'?'+Object.entries(params).filter(([,v])=>v!=='').map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
function page(path,request,exposed){
 const src=parse(readFileSync(new URL('../src/pages/'+path,import.meta.url),'utf8')).descriptor.scriptSetup.content.replace(/^import .*;$/gm,'');
 const auth=reactive({user:{id:1},accessToken:'a'}),hooks={},scope=effectScope(),routes=[];
 const deps={ref,computed,watch,auth,request,query,createPageSession,pageAccount,notificationTarget,notificationCategory,marketEntryVersion,takeMarketCategory,availableTags,selectedTagIds,priceRangeError,flattenCategories,
 onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onTabItemTap:fn=>hooks.tab=fn,onReachBottom:fn=>hooks.bottom=fn,onPullDownRefresh:fn=>hooks.pull=fn,go:p=>routes.push(p),notify:()=>{},time:x=>x,money:x=>x,media:x=>x,uni:{showTabBar(){},hideTabBar(){}}};
 const result=scope.run(()=>new Function(...Object.keys(deps),src+';return {'+exposed+'};')(...Object.values(deps)));
 return {...result,auth,hooks,routes,close:()=>scope.stop()};
}
const expose='load,loadCount,items,unread,error,countError,actionError,loading,busy,filterIndex,hasMore,open,selected,markAll,changeFilter';
test('标签选择保留字符串大编号、去重、过滤停用并限制最多十项',()=>{
 const tags=Array.from({length:12},(_,i)=>({id:String(900+i),name:'标签'+i}));
 assert.equal(selectedTagIds(tags.map(t=>t.id),tags).length,10);
 assert.deepEqual(selectedTagIds(['9007199254740993'],[{id:'9007199254740993',name:'大编号'}]),['9007199254740993']);
 assert.deepEqual(availableTags([{id:1,name:'停用',enabled:false}]),[]);
});
test('通知跳转只映射受支持的本地资源，不打开外部或脚本链接',()=>{
 assert.equal(notificationTarget({relatedType:'goods',relatedId:38,link:'https://evil.test'}),'/pages/goods/detail?id=38');
 assert.equal(notificationTarget({type:'ORDER_PAID',link:'/orders/O123'}),'/pages/orders/detail?orderNo=O123');
 assert.equal(notificationTarget({type:'ORDER_PAID',relatedId:5,link:'https://evil.test'}),'/pages/orders/index');
 for(const link of ['javascript:alert(1)','//evil.test','https://evil.test','/admin/users'])assert.equal(notificationTarget({link}), '');
 assert.equal(notificationTarget({relatedType:'goods',relatedId:'1&x=2'}),'');
});
test('首页应用标签与价格后，加载更多保留同一查询快照',async()=>{
 const calls=[];const h=page('home/index.vue',async path=>{calls.push(path);return {content:[{id:calls.length}],last:calls.length>1};},'tags,draftTags,minPrice,maxPrice,applyFilters,loadMore,keyword,appliedTags');
 try{h.tags.value=[{id:3,name:'数码'},{id:7,name:'好物'}];h.draftTags.value=[3,7];h.minPrice.value='2';h.maxPrice.value='20';await h.applyFilters();h.keyword.value='未点击搜索的草稿';await h.loadMore();assert.ok(calls[0].includes('tags=3%2C7'));assert.ok(calls[1].includes('tags=3%2C7'));assert.ok(calls[1].includes('minPrice=2'));assert.ok(calls[1].includes('page=1'));assert.ok(!calls[1].includes(encodeURIComponent('未点击搜索')));}finally{h.close();}
});
test('通知列表失败不伪装为空列表，未读计数失败不伪装为零',async()=>{
 const h=page('notifications/index.vue',async()=>{throw Error('网络中断');},expose);
 try{await h.load();await h.loadCount();assert.equal(h.error.value,'网络中断');assert.equal(h.unread.value,null);assert.ok(h.countError.value);}finally{h.close();}
});
test('标记已读失败保留未读状态并展示完整通知及重试错误',async()=>{
 const h=page('notifications/index.vue',async()=>{throw Error('暂不可用');},expose);
 try{const item={id:1,status:'UNREAD',content:'完整内容'};await h.open(item);assert.equal(item.status,'UNREAD');assert.equal(h.selected.value.content,'完整内容');assert.match(h.actionError.value,/标记已读失败/);assert.equal(h.busy.value,false);}finally{h.close();}
});
test('未读列表标记后从第一页刷新，避免分页移动漏掉下一条',async()=>{
 const calls=[];const h=page('notifications/index.vue',async(path,method)=>{calls.push([path,method]);if(path.includes('unread-count'))return 1;if(method==='PUT')return null;return {content:[{id:2,status:'UNREAD'}],last:true};},expose);
 try{h.filterIndex.value=1;await h.open({id:1,status:'UNREAD'});assert.equal(h.selected.value.status,'READ');assert.equal(h.items.value[0].id,2);assert.ok(calls.some(([p])=>p.includes('status=UNREAD&page=0')));}finally{h.close();}
});
test('换账号或离开页面后，旧通知请求和已读结果不得回写',async()=>{
 for(const action of ['switch','hide']){
  const pending=defer();const h=page('notifications/index.vue',()=>pending.promise,expose);
  try{const work=h.open({id:1,status:'UNREAD'});if(action==='switch')h.auth.user={id:2};else h.hooks.hide();pending.resolve(null);await work;assert.equal(h.items.value.length,0);assert.equal(h.busy.value,false);if(action==='switch')assert.equal(h.selected.value,null);}finally{h.close();}
 }
});
test('快速切换通知筛选时，较慢的旧列表不能覆盖当前筛选',async()=>{
 const slow=defer();const h=page('notifications/index.vue',path=>path.includes('unread-count')?Promise.resolve(1):path.includes('status=UNREAD')?Promise.resolve({content:[{id:2}],last:true}):slow.promise,expose);
 try{const first=h.load();await h.changeFilter({currentIndex:1});slow.resolve({content:[{id:1}],last:true});await first;assert.equal(h.items.value[0].id,2);}finally{h.close();}
});
test('全部已读失败不清空角标，成功后重新读取服务端结果',async()=>{
 let fail=true;const h=page('notifications/index.vue',async(path,method)=>{if(method==='PUT'&&fail)throw Error('失败');if(path.includes('unread-count'))return 0;return {content:[],last:true};},expose);
 try{h.unread.value=3;await h.markAll();assert.equal(h.unread.value,3);assert.equal(h.actionError.value,'失败');fail=false;await h.markAll();await h.loadCount();assert.equal(h.unread.value,0);}finally{h.close();}
});

test('键盘搜索使用确认事件中的最新文本，而不是旧 v-model 值',async()=>{
 const calls=[];const h=page('home/index.vue',async path=>{calls.push(path);return {content:[{id:1}],totalElements:2,last:false};},'keyword,search,appliedKeyword,total');
 try{h.keyword.value='旧词';await h.search({value:'手机'});assert.ok(calls[0].includes('keyword='+encodeURIComponent('手机')));assert.equal(h.appliedKeyword.value,'手机');assert.equal(h.total.value,2);}finally{h.close();}
});
test('无结果时清除筛选保留搜索词；没有筛选时才恢复全部商品',async()=>{
 const calls=[];const h=page('home/index.vue',async path=>{calls.push(path);return {content:[],totalElements:0,last:true};},'keyword,categoryId,appliedPrice,appliedTags,broadenSearch');
 try{h.keyword.value='手机';h.categoryId.value=2;h.appliedPrice.value={min:'1',max:'2'};h.appliedTags.value=[9];await h.broadenSearch();const params=new URLSearchParams(calls[0].split('?')[1]);assert.equal(params.get('keyword'),'手机');assert.equal(params.has('categoryId'),false);assert.equal(params.has('minPrice'),false);assert.equal(params.has('tags'),false);await h.broadenSearch();assert.equal(h.keyword.value,'');}finally{h.close();}
});
test('较慢的旧搜索不得覆盖新关键词结果和数量，分页沿用当前关键词',async()=>{
 const old=defer(),calls=[];const h=page('home/index.vue',path=>{calls.push(path);return path.includes(encodeURIComponent('旧词'))?old.promise:Promise.resolve({content:[{id:calls.length}],totalElements:2,last:false});},'search,loadMore,appliedKeyword,total,goods');
 try{const first=h.search({value:'旧词'});await h.search({value:'手机'});old.resolve({content:[{id:99}],totalElements:99,last:true});await first;assert.equal(h.appliedKeyword.value,'手机');assert.equal(h.total.value,2);assert.notEqual(h.goods.value[0].id,99);await h.loadMore();assert.ok(calls.at(-1).includes('keyword='+encodeURIComponent('手机')));}finally{h.close();}
});
