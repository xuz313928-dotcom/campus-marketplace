import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as vue from 'vue';
const source=readFileSync(new URL('../src/pages/community/detail.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const deferred=()=>{let resolve,reject;const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail;});return{promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(handler=async()=>{},browser){
 const scope=vue.effectScope(),hooks={},calls=[],toasts=[],backs=[],tabs=[],updates=[],auth=vue.reactive({accessToken:'test',user:{id:2}});
 const deps={queueCommunityUpdate:(post,accountId)=>updates.push({post:{...post},accountId}),window:browser,onShow:fn=>hooks.show=fn,ref:vue.ref,computed:vue.computed,watch:vue.watch,auth,onLoad:fn=>hooks.load=fn,onHide:fn=>hooks.hide=fn,onUnload:fn=>hooks.unload=fn,requireAuth:()=>!!auth.accessToken,notify:x=>toasts.push(x),confirm:async()=>true,request:async(path,method='GET',body)=>{calls.push({path,method,body});if(path==='/posts/1'&&method==='GET')return{id:1,authorId:2,title:'现有动态',content:'正文',status:'APPROVED',isCollected:false,collectCount:0,isLiked:false,likeCount:0,replyCount:0};if(path.startsWith('/replies/post/'))return{content:[],last:true};return handler(path,method,body);},go:path=>tabs.push({url:path}),uni:{navigateBack:x=>backs.push(x),switchTab:x=>tabs.push(x),pageScrollTo(){},createVideoContext:()=>({pause(){}})}};
 const state=scope.run(()=>new Function(...Object.keys(deps),source+';return{post,error,comment,collect,collecting,remove,removing,sendComment,like,videoRatio,videoMetadata,autoplay,videoMuted,backToCollection,fromMyWorks};')(...Object.values(deps)));
 return{...state,auth,hooks,calls,toasts,backs,tabs,updates,async show(options={}){hooks.load({id:'1',...options});hooks.show?.();await tick();},close(){hooks.unload();scope.stop();}};
}
test('收藏等待真实写入成功才更新，重复点击只提交一次，取消后回到未收藏状态',async()=>{
 const wait=deferred();let writes=0;const p=setup(async()=>{if(++writes===1)return wait.promise;});try{await p.show();const pending=p.collect();await p.collect();assert.equal(writes,1);assert.equal(p.post.value.isCollected,false);wait.resolve();await pending;assert.equal(p.post.value.isCollected,true);assert.equal(p.post.value.collectCount,1);await p.collect();assert.equal(p.post.value.isCollected,false);assert.equal(p.post.value.collectCount,0);assert.deepEqual(p.calls.filter(call=>call.path.endsWith('/collect')).map(call=>call.method),['POST','DELETE']);}finally{p.close();}
});
test('收藏失败保留状态，访客不能写入',async()=>{
 const p=setup(async()=>{throw new Error('暂时无法收藏');});try{await p.show();await p.collect();assert.equal(p.post.value.isCollected,false);assert.equal(p.post.value.collectCount,0);assert.equal(p.toasts.at(-1),'暂时无法收藏');p.auth.accessToken='';await tick();const count=p.calls.length;await p.collect();assert.equal(p.calls.length,count);}finally{p.close();}
});
test('切换账号后旧收藏响应不得污染新账号或发出成功提示',async()=>{
 const wait=deferred();const p=setup(()=>wait.promise);try{await p.show();const pending=p.collect();p.auth.user={id:3};await tick();wait.resolve();await pending;assert.equal(p.post.value.isCollected,false);assert.equal(p.collecting.value,false);assert.deepEqual(p.toasts,[]);}finally{p.close();}
});
test('删除动态只能由作者操作，并返回来源页而非重定向到不支持的 tab 路由',async()=>{
 const p=setup();try{await p.show();await p.remove();assert.ok(p.calls.some(call=>call.path==='/posts/1'&&call.method==='DELETE'));assert.equal(p.backs.length,1);p.backs[0].fail();assert.equal(p.tabs[0].url,'/pages/community/index');p.auth.user={id:3};await tick();const count=p.calls.length;await p.remove();assert.equal(p.calls.length,count);}finally{p.close();}
});
test('评论失败保留输入和真实计数，成功后清空并重新读取评论',async()=>{
 let attempt=0;const p=setup(async()=>{if(++attempt===1)throw new Error('发送失败');return 8;});try{await p.show();p.comment.value='想了解商品';await p.sendComment();assert.equal(p.comment.value,'想了解商品');assert.equal(p.post.value.replyCount,0);await p.sendComment();assert.equal(p.comment.value,'');assert.equal(p.post.value.replyCount,1);assert.equal(p.calls.filter(call=>call.path.startsWith('/replies/post/')).length,2);}finally{p.close();}
});

test('同账号续期与资料更新保留评论草稿和点赞请求结果',async()=>{
 const wait=deferred(),p=setup(()=>wait.promise);
 try{await p.show();p.comment.value='视频细节不错';const work=p.like();p.auth.accessToken='renewed';p.auth.user={id:2,nickname:'同账号'};assert.equal(p.comment.value,'视频细节不错');assert.equal(p.post.value.id,1);wait.resolve();await work;assert.equal(p.post.value.isLiked,true);assert.equal(p.post.value.likeCount,1);}finally{p.close();}
});
function browserRoute(){const listeners=new Map();return {location:{hash:'#/pages/community/detail?id=1'},listeners,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);},change(id){this.location.hash='#/pages/community/detail?id='+id;listeners.get('hashchange')?.();}};}

test('浏览器切换动态编号时加载对应内容，清空上一条草稿，隐藏页在返回时同步最新编号',async()=>{
 const browser=browserRoute(),p=setup(async path=>({id:Number(path.split('/').at(-1)),authorId:2,title:'新动态',status:'APPROVED'}),browser);try{await p.show();p.comment.value='上一条草稿';browser.change(2);await tick();assert.equal(p.post.value.id,2);assert.equal(p.comment.value,'');p.hooks.hide();const before=p.calls.length;browser.change(3);await tick();assert.equal(p.calls.length,before);p.hooks.show();await tick();assert.equal(p.post.value.id,3);}finally{p.close();assert.equal(browser.listeners.size,0);}
});
test('连续切换动态编号时旧详情响应不能覆盖新动态',async()=>{
 const browser=browserRoute(),late=deferred(),p=setup(path=>path==='/posts/2'?late.promise:Promise.resolve({id:3,authorId:2,title:'最新动态',status:'APPROVED'}),browser);try{await p.show();browser.change(2);browser.change(3);await tick();assert.equal(p.post.value.id,3);late.resolve({id:2,authorId:2,title:'过时动态'});await tick();assert.equal(p.post.value.id,3);}finally{p.close();}
});

test('缺失动态编号显示明确错误，不留下空白详情或发起无效读取',()=>{const p=setup();try{p.hooks.load({});assert.equal(p.error.value,'动态编号无效');assert.equal(p.post.value,null);assert.equal(p.calls.length,0);}finally{p.close();}});


test('详情播放器按真实横竖视频比例展示，切换动态重置比例',async()=>{const browser=browserRoute(),p=setup(async()=>({id:2,authorId:2,title:'横版视频',status:'APPROVED'}),browser);try{await p.show();p.videoMetadata({detail:{width:1080,height:1920}});assert.equal(p.videoRatio.value,1080/1920);p.videoMetadata({detail:{width:0,height:0}});assert.equal(p.videoRatio.value,1080/1920);browser.change(2);await tick();assert.equal(p.videoRatio.value,16/9);p.videoMetadata({detail:{width:1920,height:1080}});assert.equal(p.videoRatio.value,1920/1080);}finally{p.close();}});

test('只有带播放意图的视频详情入口请求自动播放，普通或无效标记保持手动播放',async()=>{
 for(const [value,expected] of [['1',true],[undefined,false],['0',false],['true',false]]){const p=setup();try{await p.show({autoplay:value});assert.equal(p.autoplay.value,expected);}finally{p.close();}}
});

test('详情只在真实互动成功后同步列表状态，声音选择在同条视频返回时保留',async()=>{
 const browser=browserRoute();browser.location.hash+='&autoplay=1';const p=setup(async()=>{},browser);try{
  await p.show({autoplay:'1'});assert.equal(p.videoMuted.value,true);p.videoMuted.value=false;p.hooks.hide();p.hooks.show();assert.equal(p.videoMuted.value,false);
  await p.like();assert.equal(p.updates.at(-1).post.isLiked,true);assert.equal(p.updates.at(-1).accountId,2);await p.collect();assert.equal(p.updates.at(-1).post.isCollected,true);await p.remove();assert.equal(p.updates.at(-1).post.deleted,true);
 }finally{p.close();}
});


test('从个人中心打开作品后返回原页，直接访问详情时回到个人中心',async()=>{
 const p=setup();try{await p.show({from:'mine'});assert.equal(p.fromMyWorks.value,true);p.backToCollection();assert.equal(p.backs.length,1);p.backs[0].fail();assert.equal(p.tabs.at(-1).url,'/pages/mine/index');await p.remove();p.backs.at(-1).fail();assert.equal(p.tabs.at(-1).url,'/pages/mine/index');}finally{p.close();}
});
