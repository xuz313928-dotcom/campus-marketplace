import {consumeTabContext,queueTabContext} from '../src/lib/tab-context.mjs';
import {openDesktopPage} from '../src/lib/desktop-context.mjs';
import {consumeCommunityMode,queueCommunityMode,queueCommunityUpdate,consumeCommunityUpdate} from '../src/lib/community.mjs';
import {syncDesktopFilters,listenDesktopTabOptions} from '../src/lib/desktop-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as vue from 'vue';
const source=readFileSync(new URL('../src/pages/community/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};};
const query=params=>'?'+new URLSearchParams(params).toString();
const feed=id=>({content:[{id,title:'服务端返回的动态'}],last:false});
function page(handler=async()=>feed(1)){
 const hooks={},calls=[],requests=[],notices=[],paused=[],routes=[],stops=[],sheets=[],scrolls=[],scope=vue.effectScope();
 const auth=vue.reactive({user:{id:1,campusId:1},accessToken:'session'});
 const deps={sitePresentation:{banners:[]},loadSitePresentation:async()=>{},campaignsAt:rows=>rows,campusArtwork:"campus.jpg",styleArtwork:"style.jpg",consumeTabContext,consumeCommunityMode,consumeCommunityUpdate,syncDesktopFilters,listenDesktopTabOptions,ref:vue.ref,computed:vue.computed,watch:vue.watch,auth,query,requireAuth:()=>!!auth.accessToken,go:path=>routes.push(path),notify:message=>notices.push(message),uni:{pageScrollTo:options=>scrolls.push(options),createVideoContext:id=>({pause:()=>paused.push(id)}),showActionSheet:options=>sheets.push(options),hideKeyboard(){},stopPullDownRefresh(){stops.push(true);}},onReachBottom:fn=>hooks.bottom=fn,onPullDownRefresh:fn=>hooks.refresh=fn,onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onUnload:fn=>hooks.unload=fn,request:async(path,method,body)=>{calls.push(path);requests.push({path,method,body});return handler(path,method,body);}};
 const state=scope.run(()=>new Function(...Object.keys(deps),source+';return{keyword,items,page,loading,error,hasMore,searchFeed,load,changeMode,searchOpen,toggleSearch,closeSearch,appliedKeyword,loadMoreError,openPost,publish,mode,mediaFilter,filteredItems,changeMedia,openMediaFilters,browseTopic,scrollFeed,exploreTopic};')(...Object.values(deps)));
 return {...state,hooks,calls,requests,notices,paused,routes,stops,sheets,scrolls,auth,close(){hooks.unload();scope.stop();}};
}
test('动态搜索使用输入法确认值，翻页固定已提交关键词，未提交草稿不会混入结果',async()=>{
 const h=page();try{
  await h.hooks.show();h.keyword.value='旧草稿';await h.searchFeed({value:'手机'});
  h.keyword.value='未提交的篮球';await h.load(false);
  const first=new URLSearchParams(h.calls[1].split('?')[1]),more=new URLSearchParams(h.calls[2].split('?')[1]);
  assert.ok(h.calls.slice(1,3).every(route=>route.startsWith('/posts?')));
  assert.equal(first.get('keyword'),'手机');assert.equal(more.get('keyword'),'手机');assert.equal(more.get('page'),'1');
  await h.searchFeed({value:''});assert.equal(h.calls.at(-1).split('?')[0],'/posts');
 }finally{h.close();}
});
test('连续搜索时旧响应不能覆盖新结果，旧finally不能解除新请求加载状态',async()=>{
 const old=deferred(),recent=deferred();let count=0;
 const h=page(()=>++count===1?Promise.resolve(feed(1)):count===2?old.promise:recent.promise);
 try{
  await h.hooks.show();const first=h.searchFeed({value:'教材'}),second=h.searchFeed({value:'手机'});
  old.resolve(feed(90));await first;assert.equal(h.loading.value,true);assert.deepEqual(h.items.value,[]);
  recent.resolve(feed(2));await second;assert.deepEqual(h.items.value.map(item=>item.id),[2]);
 }finally{h.close();}
});
test('离页丢弃动态迟到响应，返回重新同步，后台不能继续翻页',async()=>{
 const late=deferred();let count=0;const h=page(()=>++count===1?late.promise:Promise.resolve(feed(2)));
 try{
  const loading=h.hooks.show();h.hooks.hide();late.resolve(feed(99));await loading;
  assert.deepEqual(h.items.value,[]);assert.equal(h.loading.value,false);
  await h.load(false);assert.equal(h.calls.length,1);
  await h.hooks.show();assert.deepEqual(h.items.value.map(item=>item.id),[2]);
 }finally{h.close();}
});
test('我的动态切换账号后清空私有结果，不向上一账号继续请求分页',async()=>{
 const h=page();try{
  h.hooks.load({mine:'1'});await h.hooks.show();assert.ok(h.calls[0].startsWith('/posts/user/1?'));
  h.auth.user={id:2,campusId:1};assert.deepEqual(h.items.value,[]);
  const count=h.calls.length;await h.load(false);assert.equal(h.calls.length,count);
  await h.hooks.show();assert.ok(h.calls.at(-1).startsWith('/posts/user/2?'));
 }finally{h.close();}
});

test('收藏读取真实收藏接口，访客不请求私有列表',async()=>{
 const h=page(async()=>({content:[{id:5,title:'公开动态',status:'APPROVED'},{id:6,authorId:9,status:'REJECTED'},{id:7,authorId:1,status:'PENDING'}],last:true}));
 try{await h.hooks.show();await h.changeMode('collected');assert.ok(h.calls.at(-1).startsWith('/posts/my-collects?'));assert.deepEqual(h.items.value.map(item=>item.id),[5,7]);h.auth.accessToken='';const count=h.calls.length;await h.load(true);assert.equal(h.calls.length,count);assert.deepEqual(h.items.value,[]);}finally{h.close();}
});
test('触底按服务端分页追加并去重，失败保留已加载动态，重试不跳页',async()=>{
 let count=0;const h=page(async()=>{count++;if(count===1)return{content:[{id:1}],last:false};if(count===2)throw new Error('网络中断');return{content:[{id:1},{id:2},{id:2}],last:true};});
 try{await h.hooks.show();await h.hooks.bottom();assert.deepEqual(h.items.value.map(item=>item.id),[1]);assert.equal(h.error.value,'');assert.equal(h.loadMoreError.value,'网络中断');assert.equal(h.page.value,1);await h.hooks.bottom();assert.equal(h.calls.length,2);await h.load(false);assert.deepEqual(h.items.value.map(item=>item.id),[1,2]);assert.equal(h.page.value,2);await h.hooks.bottom();assert.equal(h.calls.length,3);}finally{h.close();}
});
test('搜索收起与清除回到完整发现流，隐藏页面不接受搜索动作',async()=>{
 const h=page();try{await h.hooks.show();const count=h.calls.length;h.toggleSearch();assert.equal(h.searchOpen.value,true);assert.equal(h.calls.length,count);await h.searchFeed({value:'自行车'});assert.equal(h.appliedKeyword.value,'自行车');await h.closeSearch();assert.equal(h.keyword.value,'');assert.equal(h.appliedKeyword.value,'');assert.equal(h.searchOpen.value,false);assert.equal(h.calls.at(-1).split('?')[0],'/posts');h.hooks.hide();await h.searchFeed({value:'旧点击'});h.toggleSearch();assert.equal(h.keyword.value,'');assert.equal(h.searchOpen.value,false);}finally{h.close();}
});
test('收藏翻页不受未提交搜索内容影响，下拉刷新从第一页重读',async()=>{
 const h=page(async path=>path.startsWith('/posts/my-collects')?{content:[{id:1,status:'APPROVED'}],last:false}:feed(2));try{await h.hooks.show();await h.changeMode('collected');h.keyword.value='不该发送';await h.hooks.bottom();const call=h.calls.at(-1);assert.ok(call.startsWith('/posts/my-collects?'));assert.equal(new URLSearchParams(call.split('?')[1]).has('keyword'),false);await h.hooks.refresh();assert.equal(new URLSearchParams(h.calls.at(-1).split('?')[1]).get('page'),'0');}finally{h.close();}
});

test('下拉刷新请求失败也会停止原生加载动画',async()=>{
 let fails=false;const h=page(async()=>{if(fails)throw new Error('网络失败');return feed(1);});try{await h.hooks.show();fails=true;await h.hooks.refresh();assert.equal(h.stops.length,1);assert.equal(h.loading.value,false);assert.equal(h.error.value,'网络失败');}finally{h.close();}
});

test('发布入口统一进入内容编辑页，离页或切换账号后不产生旧回调',async()=>{
 const h=page();try{await h.hooks.show();h.publish();assert.equal(h.routes.at(-1),'/pages/community/publish');const count=h.routes.length;h.hooks.hide();h.publish();assert.equal(h.routes.length,count);await h.hooks.show();h.publish();assert.equal(h.routes.length,count+1);h.auth.user={id:8,campusId:1};h.publish();assert.equal(h.routes.length,count+2);}finally{h.close();}
});


test('内容类型筛选真实图文、视频和关联商品，不插入展示帖子',async()=>{
 const rows=[{id:1,images:['a.jpg']},{id:2,videoUrl:'v.mp4',images:['b.jpg']},{id:3,goodsId:8},{id:4}];const h=page(async()=>({content:rows,last:true}));
 try{await h.hooks.show();assert.equal(h.filteredItems.value.length,4);h.changeMedia('video');assert.deepEqual(h.filteredItems.value.map(x=>x.id),[2]);h.changeMedia('image');assert.deepEqual(h.filteredItems.value.map(x=>x.id),[1,3,4]);h.changeMedia('goods');assert.deepEqual(h.filteredItems.value.map(x=>x.id),[3]);await h.changeMode('mine');assert.equal(h.mediaFilter.value,'all');}finally{h.close();}
});

test('从我的动态入口切换到底部社区时消费一次筛选，后续普通进入不被旧筛选覆盖',async()=>{
 const h=page(async()=>({content:[],last:true}));try{queueCommunityMode('mine');await h.hooks.show();assert.equal(h.calls[0].split('?')[0],'/posts/user/1');assert.equal(consumeCommunityMode(),null);}finally{h.close();queueCommunityMode(null);}
});




test('主题入口只发起一次真实搜索，图文与视频发布入口带对应类型',async()=>{
 const h=page();try{await h.hooks.show();await h.changeMode('mine');const before=h.calls.length;await h.browseTopic('校园日常');assert.equal(h.calls.length,before+1);assert.equal(new URLSearchParams(h.calls.at(-1).split('?')[1]).get('keyword'),'校园日常');h.publish('video');assert.equal(h.routes.at(-1),'/pages/community/publish?type=video');h.publish('image');assert.equal(h.routes.at(-1),'/pages/community/publish?type=image');}finally{h.close();}
});


test('宣传入口滚动到真实动态区，话题入口搜索后定位内容且离页不响应',async()=>{
 const h=page(async()=>({content:[],last:true}));try{await h.hooks.show();h.scrollFeed();assert.deepEqual(h.scrolls,[{selector:'#community-feed',duration:240}]);await h.exploreTopic('校园日常');assert.equal(h.scrolls.length,2);assert.equal(new URLSearchParams(h.calls.at(-1).split('?')[1]).get('keyword'),'校园日常');h.hooks.hide();await h.exploreTopic('使用体验');assert.equal(h.scrolls.length,2);}finally{h.close();}
});




test('手机动态类型通过菜单选择，复用真实内容筛选且不重复请求',async()=>{
 const h=page(async()=>({content:[{id:1,images:['a.jpg']},{id:2,videoUrl:'v.mp4'},{id:3,goodsId:8}],last:true}));try{
  await h.hooks.show();const before=h.calls.length;h.openMediaFilters();assert.deepEqual(h.sheets[0].itemList,['✓ 全部','图文','视频','好物']);
  h.sheets[0].success({tapIndex:2});assert.equal(h.mediaFilter.value,'video');assert.deepEqual(h.filteredItems.value.map(item=>item.id),[2]);assert.equal(h.calls.length,before);
  h.openMediaFilters();assert.equal(h.sheets[1].itemList[2],'✓ 视频');h.sheets[1].success({tapIndex:0});assert.equal(h.filteredItems.value.length,3);
 }finally{h.close();}
});
test('关闭、离页或切换动态范围后，菜单旧选择不回填新页面',async()=>{
 const h=page();try{
  await h.hooks.show();h.openMediaFilters();await h.changeMode('mine');h.sheets[0].success({tapIndex:2});assert.equal(h.mediaFilter.value,'all');
  h.openMediaFilters();h.hooks.hide();h.sheets[1].success({tapIndex:2});assert.equal(h.mediaFilter.value,'all');
  h.openMediaFilters();assert.equal(h.sheets.length,2);
 }finally{h.close();}
});

test('游客只在推荐流中能打开动态类型筛选',async()=>{
 const h=page();
 try{
  h.auth.accessToken='';
  await h.hooks.show();
  h.openMediaFilters();
  assert.equal(h.sheets.length,1);
  await h.changeMode('collected');
  h.openMediaFilters();
  await h.changeMode('mine');
  h.openMediaFilters();
  assert.equal(h.sheets.length,1);
 }finally{h.close();}
});

test('点击视频封面直接进入带播放标记的详情，图文进入普通详情',async()=>{
 const h=page();try{await h.hooks.show();h.openPost({id:233,videoUrl:'/uploads/clip.mp4'});assert.equal(h.routes.at(-1),'/pages/community/detail?id=233&autoplay=1');h.openPost({id:234,images:['/uploads/image.jpg']});assert.equal(h.routes.at(-1),'/pages/community/detail?id=234');h.hooks.hide();const count=h.routes.length;h.openPost({id:235,videoUrl:'/uploads/clip.mp4'});assert.equal(h.routes.length,count);}finally{h.close();}
});

test('从详情返回保留已加载分页、媒体筛选与原列表，只合并同账号确认后的互动结果',async()=>{
 const h=page(async path=>({content:[{id:new URLSearchParams(path.split('?')[1]).get('page')==='1'?2:1,videoUrl:'/uploads/v.mp4',status:'APPROVED',likeCount:0}],last:false}));try{
  await h.hooks.show();await h.load(false);h.changeMedia('video');const calls=h.calls.length;h.openPost(h.items.value[0]);h.hooks.hide();queueCommunityUpdate({id:1,status:'APPROVED',videoUrl:'/uploads/v.mp4',isLiked:true,likeCount:1},1);await h.hooks.show();
  assert.equal(h.calls.length,calls);assert.deepEqual(h.items.value.map(post=>post.id),[1,2]);assert.equal(h.page.value,2);assert.equal(h.mediaFilter.value,'video');assert.equal(h.items.value[0].likeCount,1);assert.equal(h.items.value[0].isLiked,true);
 }finally{h.close();consumeCommunityUpdate(1);}
});
test('详情已删除或取消收藏的动态在返回时移除，其他帖子仍保留',async()=>{
 const h=page(async()=>({content:[{id:1,status:'APPROVED',isCollected:true},{id:2,status:'APPROVED',isCollected:true}],last:true}));try{
  await h.hooks.show();await h.changeMode('collected');h.openPost(h.items.value[0]);h.hooks.hide();queueCommunityUpdate({id:1,status:'APPROVED',isCollected:false},1);await h.hooks.show();assert.deepEqual(h.items.value.map(post=>post.id),[2]);
  h.openPost(h.items.value[0]);h.hooks.hide();queueCommunityUpdate({id:2,deleted:true},1);await h.hooks.show();assert.deepEqual(h.items.value,[]);
 }finally{h.close();consumeCommunityUpdate(1);}
});
