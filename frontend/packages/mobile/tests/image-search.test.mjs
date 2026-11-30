import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ref,watch,reactive,effectScope} from 'vue';
const source=fs.readFileSync(new URL('../src/pages/search/image.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
function setup(){
 const scope=effectScope(),auth=reactive({accessToken:'test',user:{id:1,campusId:1}}),uploads=[],picks=[],hooks={};let aborted=0;
 const deps={ref,watch,auth,API_BASE:'/api',go(){},onLoad(){},onUnload:fn=>hooks.unload=fn,uni:{chooseImage:args=>picks.push(args),uploadFile:args=>{uploads.push(args);return{abort(){aborted++;}};},previewImage(){}}};
 deps.uploadRequest=(path,options)=>new Promise((resolve,reject)=>{options.assertCurrent?.();const task=deps.uni.uploadFile({...options,url:'/api'+path,success:response=>resolve(JSON.parse(response.data).data),fail:()=>reject(new Error('上传失败'))});options.onTask?.(task);});
 const state=scope.run(()=>new Function(...Object.keys(deps),source+';return {choose,search,photo,goods,error,loading,choosing,cancel,clear};')(...Object.values(deps)));
 return{...state,auth,picks,uploads,get aborted(){return aborted;},close(){hooks.unload();scope.stop();}};
}
const flush=()=>new Promise(setImmediate);
const success=(id=28)=>({statusCode:200,data:JSON.stringify({code:200,data:{content:[{id}],searched:31,skipped:2,limited:false}})});
test('拍照选择使用真实上传接口，不把图片存入发布或搜索历史',async()=>{
 const p=setup();try{const choosing=p.choose('camera');assert.deepEqual(p.picks[0].sourceType,['camera']);p.picks[0].success({tempFilePaths:['photo.jpg'],tempFiles:[{size:1000}]});await flush();assert.equal(p.uploads[0].url,'/api/goods/image-search');assert.equal(p.uploads[0].name,'file');assert.equal(p.loading.value,true);p.uploads[0].success(success());await choosing;assert.deepEqual(p.goods.value,[{id:28}]);assert.equal(p.loading.value,false);}finally{p.close();}
});
test('切换账号后旧图片搜索结果不能写入新会话',async()=>{
 const p=setup();try{p.photo.value='a.jpg';const pending=p.search();p.auth.user={id:2,campusId:2};assert.equal(p.aborted,1);assert.equal(p.photo.value,'');p.uploads[0].success(success());await pending;assert.deepEqual(p.goods.value,[]);assert.equal(p.loading.value,false);}finally{p.close();}
});
test('超大图片不上传，取消选择不显示失败',async()=>{
 const p=setup();try{let pending=p.choose('album');p.picks[0].success({tempFilePaths:['large.jpg'],tempFiles:[{size:9*1024*1024}]});await pending;assert.match(p.error.value,/8MB/);assert.equal(p.uploads.length,0);p.clear();pending=p.choose('camera');p.picks[1].fail({errMsg:'chooseImage:fail cancel'});await pending;assert.equal(p.error.value,'');}finally{p.close();}
});
test('取消请求后晚到结果不覆盖下一次搜索',async()=>{
 const p=setup();try{p.photo.value='a.jpg';const first=p.search();p.cancel();const next=p.search();p.uploads[0].success(success(1));await first;assert.equal(p.loading.value,true);assert.deepEqual(p.goods.value,[]);p.uploads[1].success(success(2));await next;assert.deepEqual(p.goods.value,[{id:2}]);}finally{p.close();}
});

test('同账号续期保留检索图片与在途结果，校区变更才清空',async()=>{
 const p=setup();try{p.photo.value='a.jpg';const work=p.search();p.auth.accessToken='renewed';p.auth.user={id:1,campusId:1,nickname:'同账号'};assert.equal(p.aborted,0);assert.equal(p.photo.value,'a.jpg');p.uploads[0].success(success(28));await work;assert.deepEqual(p.goods.value,[{id:28}]);p.auth.user={id:1,campusId:2};assert.equal(p.photo.value,'');assert.deepEqual(p.goods.value,[]);}finally{p.close();}
});
