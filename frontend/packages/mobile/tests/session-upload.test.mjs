import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSessionRequest } from '../src/lib/session-request.mjs';
const api = readFileSync(new URL('../src/lib/api.js',import.meta.url),'utf8');
const source = api.slice(api.indexOf('export function uploadRequest'),api.indexOf('export async function uploadImages')).replace('export function','function');
const okay = data => ({statusCode:200,data:{code:200,data}});
function setup(transport=async()=>okay({accessToken:'new'})) {
 let session={version:1,accessToken:'old',refreshToken:'refresh'},refreshes=0,cleared=0;
 const files=[];
 const request=createSessionRequest({getSession:()=>session,transport:async(...args)=>{if(args[0]==='/auth/refresh')refreshes++;return transport(...args);},saveRefreshedAuth:data=>session={...session,...data},clearSession:()=>{cleared++;session={version:session.version+1,accessToken:''};}});
 const uni={uploadFile:options=>{files.push(options);return{abort(){},onProgressUpdate(fn){options.progress=fn;}};}};
 const upload=new Function('request','uni','API_BASE',source+';return uploadRequest;')(request,uni,'/api');
 return {upload,request,files,get refreshes(){return refreshes;},get cleared(){return cleared;},switch(){session={version:session.version+1,accessToken:'other',refreshToken:'other-refresh'};}};
}
const tick=()=>new Promise(setImmediate);
const answer=(entry,data)=>entry.success({statusCode:200,data:JSON.stringify({code:200,data})});
test('图片搜索上传401复用JSON续期通道，换新令牌只重试一次且保留文件',async()=>{
 const p=setup();const work=p.upload('/goods/image-search',{filePath:'book.png',name:'file',timeout:120000});
 assert.equal(p.files[0].header.Authorization,'Bearer old');p.files[0].success({statusCode:401,data:JSON.stringify({code:2005})});await tick();
 assert.equal(p.refreshes,1);assert.equal(p.files.length,2);assert.equal(p.files[1].header.Authorization,'Bearer new');assert.equal(p.files[1].filePath,'book.png');assert.equal(p.files[1].timeout,120000);answer(p.files[1],{content:[{id:71}]});assert.deepEqual(await work,{content:[{id:71}]});
});
test('并发JSON与视频上传共享一次续期，刷新仍走JSON接口',async()=>{
 let finishRefresh;const p=setup((path,method,data,token)=>path==='/auth/refresh'?new Promise(resolve=>finishRefresh=resolve):Promise.resolve(token==='old'?{statusCode:401,data:{code:2005}}:okay({id:2})));
 const file=p.upload('/files/upload',{filePath:'clip.mp4',name:'file'}),profile=p.request('/users/profile');p.files[0].success({statusCode:401,data:'{"code":2005}'});await tick();finishRefresh(okay({accessToken:'new'}));await tick();answer(p.files[1],{url:'/uploads/posts/clip.mp4'});assert.equal((await file).url,'/uploads/posts/clip.mp4');assert.deepEqual(await profile,{id:2});assert.equal(p.refreshes,1);
});
test('上传断网不自动重发，不清登录且保留不确定写入提示',async()=>{
 const p=setup(),work=p.upload('/files/upload',{filePath:'a.jpg'});p.files[0].fail();await assert.rejects(work,/操作可能已提交/);assert.equal(p.files.length,1);assert.equal(p.cleared,0);assert.equal(p.refreshes,0);
});
test('上传期间换账号忽略旧401，不刷新或影响新账号',async()=>{
 const p=setup(),work=p.upload('/files/upload',{filePath:'a.jpg'});p.switch();p.files[0].success({statusCode:401,data:'{"code":2005}'});await assert.rejects(work,/账号已切换/);assert.equal(p.refreshes,0);assert.equal(p.cleared,0);
});
test('取消的图片搜索即使续期成功也不发送第二次文件',async()=>{
 let resolveRefresh,cancelled=false;const p=setup(()=>new Promise(resolve=>resolveRefresh=resolve));
 const work=p.upload('/goods/image-search',{filePath:'a.jpg',assertCurrent(){if(cancelled)throw new Error('已取消');}});p.files[0].success({statusCode:401,data:'{"code":2005}'});await tick();cancelled=true;resolveRefresh(okay({accessToken:'new'}));await assert.rejects(work,/操作可能已提交/);assert.equal(p.files.length,1);
});
test('有效响应才返回服务端结果，业务失败不重试且上传进度继续反馈',async()=>{
 const p=setup(),progress=[],work=p.upload('/files/upload',{filePath:'a.jpg',onProgress:n=>progress.push(n)});p.files[0].progress({progress:50});p.files[0].success({statusCode:400,data:'{"code":400,"message":"文件过大"}'});await assert.rejects(work,/文件过大/);assert.deepEqual(progress,[50]);assert.equal(p.files.length,1);assert.equal(p.refreshes,0);
});