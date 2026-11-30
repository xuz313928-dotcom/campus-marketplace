import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {postVideoError} from '../src/lib/community.mjs';
import {createSessionRequest} from '../src/lib/session-request.mjs';
const file=readFileSync(new URL('../src/lib/api.js',import.meta.url),'utf8');
const source=file.slice(file.indexOf('export async function uploadPostVideo')).replace('export async function','async function');
function setup(){let selection,uploaded,progress;const uploads=[],auth={accessToken:'test'};
 const uni={chooseVideo:options=>selection=options,uploadFile:options=>{uploads.push(options);uploaded=options;return{onProgressUpdate:callback=>progress=callback};}};
 const helper=file.slice(file.indexOf('export function uploadRequest'),file.indexOf('export async function uploadImages')).replace('export function','function');
 const state=new Function('uni','auth','postVideoError','API_BASE','createSessionRequest',"let sessionVersion=0;const request=createSessionRequest({getSession:()=>({version:sessionVersion,accessToken:auth.accessToken}),transport:async()=>{},saveRefreshedAuth(){},clearSession(){}});"+helper+source+';return{uploadPostVideo,changeAccount(){sessionVersion++;}};')(uni,auth,postVideoError,'/api',createSessionRequest);
 return{...state,uploads,selection:()=>selection,choose:file=>selection.success(file),progress:value=>progress?.({progress:value}),finish:()=>uploaded.success({statusCode:200,data:JSON.stringify({code:200,data:{url:'/uploads/posts/2026/11/04/actual.mp4'}})})};
}
const selected={tempFilePath:'camera.mp4',size:26417,duration:1};
test('视频上传保留拍摄来源、真实服务端URL和进度，使用post分类',async()=>{
 const p=setup(),updates=[];const pending=p.uploadPostVideo(x=>updates.push(x),{sourceType:['camera']});assert.deepEqual(p.selection().sourceType,['camera']);p.choose(selected);await Promise.resolve();assert.equal(p.uploads.length,1);assert.equal(p.uploads[0].formData.category,'post');assert.equal(p.uploads[0].filePath,'camera.mp4');p.progress(36);assert.deepEqual(updates,[36]);p.finish();assert.equal(await pending,'/uploads/posts/2026/11/04/actual.mp4');
});
test('视频超限不能调用上传接口，选择期间切换账号也不会上传',async()=>{
 const p=setup();const tooLarge=p.uploadPostVideo();p.choose({...selected,size:51*1024*1024});await assert.rejects(tooLarge,/50MB/);assert.equal(p.uploads.length,0);
 const stale=p.uploadPostVideo();p.changeAccount();p.choose(selected);await assert.rejects(stale,/账号已切换/);assert.equal(p.uploads.length,0);
});
