import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ref,computed,watch,reactive,effectScope} from 'vue';
import {communityDraftError,postVideoError} from '../src/lib/community.mjs';
import {notificationTarget} from '../src/lib/notifications.mjs';
test('社区动态必须有真实媒体并保留标题正文边界',()=>{assert.match(communityDraftError({title:'分享',content:'使用感受'}),/图片或视频/);assert.equal(communityDraftError({title:'分享',content:'使用感受',videoUrl:'/uploads/posts/clip.mp4'}),'');assert.match(communityDraftError({title:'分享',content:'使用感受',images:Array(10).fill('a.jpg')}),/9/);});
test('视频超限不上传，审核通知回到对应动态',()=>{assert.match(postVideoError({tempFilePath:'clip.mp4',size:51*1024*1024}),/50MB/);assert.match(postVideoError({tempFilePath:'clip.mp4',size:100,duration:61}),/60/);assert.equal(postVideoError({tempFilePath:'clip.mp4',size:100,duration:5}),'');assert.equal(notificationTarget({relatedType:'POST',relatedId:8}),'/pages/community/detail?id=8');});
const source=fs.readFileSync(new URL('../src/pages/community/publish.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
function setup(){const scope=effectScope(),auth=reactive({accessToken:'test',user:{id:1}}),posts=[],redirects=[],uploadCalls=[],hooks={};let uploadResolve,postResolve;
 const deps={ref,computed,watch,auth,communityDraftError,onLoad:fn=>hooks.load=fn,onHide:fn=>hooks.hide=fn,onUnload:fn=>hooks.unload=fn,request:(path,method,body)=>{posts.push({path,method,body});return new Promise(r=>postResolve=r);},uploadImages:()=>Promise.resolve([]),uploadPostVideo:(onProgress,options)=>{uploadCalls.push({onProgress,options});return new Promise(r=>uploadResolve=r);},media:x=>x,money:x=>x,notify(){},go(){},uni:{redirectTo:x=>redirects.push(x)}};
 const state=scope.run(()=>new Function(...Object.keys(deps),source+';return {title,content,images,videoUrl,selectedGoods,pickVideo,removeVideo,publishType,videoProgress,submit,busy,uploading,error};')(...Object.values(deps)));
 return{...state,auth,posts,redirects,uploadCalls,hooks,finishUpload:url=>uploadResolve(url),finishPost:id=>postResolve(id),close:()=>scope.stop()};}
test('商品视频与封面按真实上传地址提交，切换账号后丢弃旧视频',async()=>{const p=setup();try{const pending=p.pickVideo(['album']);p.auth.user={id:2};p.finishUpload('/uploads/posts/old.mp4');await pending;assert.equal(p.videoUrl.value,'');p.title.value='台灯使用体验';p.content.value='自己拍摄的开灯效果';p.images.value=['/uploads/posts/cover.jpg'];p.videoUrl.value='/uploads/posts/lamp.mp4';p.selectedGoods.value={id:28};const submitted=p.submit();assert.equal(p.posts[0].path,'/posts');assert.equal(p.posts[0].body.goodsId,28);assert.equal(p.posts[0].body.videoUrl,'/uploads/posts/lamp.mp4');assert.deepEqual(p.posts[0].body.images,['/uploads/posts/cover.jpg']);p.finishPost(42);await submitted;assert.equal(p.redirects[0].url,'/pages/community/detail?id=42');}finally{p.close();}});
test('发布等待期间切换账号，旧结果不得跳转新账号',async()=>{const p=setup();try{p.title.value='台灯';p.content.value='实拍';p.images.value=['photo.jpg'];const pending=p.submit();p.auth.user={id:3};p.finishPost(42);await pending;assert.equal(p.redirects.length,0);assert.equal(p.title.value,'');assert.equal(p.busy.value,false);}finally{p.close();}});

test('视频发布入口必须上传视频，不能把封面图误当成视频发布',async()=>{
 const p=setup();try{p.hooks.load({type:'video'});p.title.value='实拍';p.content.value='开机演示';p.images.value=['cover.jpg'];await p.submit();assert.equal(p.posts.length,0);assert.match(p.error.value,/视频/);assert.equal(p.publishType.value,'video');}finally{p.close();}
});
test('拍摄来源与真实进度传给上传服务，替换完成前保留旧视频',async()=>{
 const p=setup();try{p.videoUrl.value='/uploads/posts/original.mp4';const pending=p.pickVideo(['camera']);assert.deepEqual(p.uploadCalls[0].options.sourceType,['camera']);p.uploadCalls[0].onProgress(42);assert.equal(p.videoProgress.value,42);assert.equal(p.videoUrl.value,'/uploads/posts/original.mp4');p.finishUpload('/uploads/posts/new.mp4');await pending;assert.equal(p.videoUrl.value,'/uploads/posts/new.mp4');assert.equal(p.publishType.value,'video');p.removeVideo();assert.equal(p.videoUrl.value,'');assert.equal(p.publishType.value,'video');}finally{p.close();}
});
test('旧账号的上传进度不能影响新账号，也不能提交已清空的视频',async()=>{
 const p=setup();try{const pending=p.pickVideo(['album']);p.auth.user={id:9};p.uploadCalls[0].onProgress(91);assert.equal(p.videoProgress.value,null);p.finishUpload('/uploads/posts/old.mp4');await pending;assert.equal(p.videoUrl.value,'');assert.equal(p.uploading.value,false);}finally{p.close();}
});
test('非MP4文件在上传前给出格式提示',()=>{
 assert.match(postVideoError({tempFilePath:'blob:local',name:'camera.MOV',size:1024,duration:5}),/MP4/);
 assert.equal(postVideoError({tempFilePath:'blob:local',name:'camera.MP4',size:1024,duration:5}),'');
});

test('详情返回结果仅供同一账号消费一次，不将私人互动状态带到其他账号',async()=>{
 const {queueCommunityUpdate,consumeCommunityUpdate}=await import('../src/lib/community.mjs');
 const post={id:1,isLiked:true};queueCommunityUpdate(post,2);post.isLiked=false;assert.equal(consumeCommunityUpdate(2).isLiked,true);assert.equal(consumeCommunityUpdate(2),null);
 queueCommunityUpdate({id:1,isCollected:true},2);assert.equal(consumeCommunityUpdate(3),null);assert.equal(consumeCommunityUpdate(2),null);
});
