import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareAssetRetention,immutableAssetPath,stageAssetRelease,recordAssetRelease} from '../scripts/asset-retention.mjs';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import worker from '../src/index.mjs';

test('保留的后台模块和样式即使存储类型为二进制也可由浏览器加载',async()=>{
 const {assets}=JSON.parse(await readFile(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
 assert.ok(assets.run_worker_first===true||assets.run_worker_first.includes('/admin/assets/*'));
 const env={ASSETS:{fetch:async()=>new Response('retained',{headers:{'Content-Type':'application/octet-stream',ETag:'"old"'}})}};
 for(const [path,type] of [['panel-v1.js','application/javascript'],['panel-v1.css','text/css']]){
  const r=await worker.fetch(new Request('https://campus.test/admin/assets/'+path),env);
  assert.equal(r.headers.get('content-type').split(';')[0],type);
  assert.equal(r.headers.get('etag'),'"old"');
  assert.equal(await r.text(),'retained');
 }
});

const record=n=>({hash:n.toString(16).padStart(32,'0'),size:n});

test('发布保留旧网页、H5和后台的版本脚本与样式，首页文档始终使用新版',()=>{
 const current={'/index.html':record(1),'/assets/index-new12345.js':record(2)};
 const old={'/index.html':record(3),'/assets/pages-auth.old12345.js':record(4),'/assets/api.old12345.js':record(5),'/assets/page.old12345.css':record(6),'/mobile/assets/pages-chat.old12345.js':record(7),'/admin/assets/index-old12345.js':record(8),'/static/logo.svg':record(9)};
 const result=prepareAssetRetention(current,{releases:[{manifest:old}]});
 assert.deepEqual(result.manifest['/index.html'],record(1));assert.equal(result.retainedFiles,5);
 for(const path of Object.keys(old).filter(immutableAssetPath))assert.deepEqual(result.manifest[path],old[path]);
 assert.equal(result.manifest['/static/logo.svg'],undefined);
});

test('重复构建不挤掉历史，最多保留当前与前三个版本的清单',()=>{
 const entries=Array.from({length:7},(_,n)=>({manifest:{['/assets/page.release0'+n+'.js']:record(n+1)}}));
 const current=entries[0].manifest;
 const result=prepareAssetRetention(current,{releases:entries});assert.equal(result.history.releases.length,4);assert.equal(result.retainedFiles,3);assert.equal(result.manifest['/assets/page.release06.js'],undefined);
 const repeated=prepareAssetRetention(current,result.history);assert.deepEqual(repeated,result);
});

test('旧清单不能覆盖新版同名资源或带入目录穿越与私密文件',()=>{
 const current={'/assets/shared.same12345.js':record(1)};
 const result=prepareAssetRetention(current,{releases:[{manifest:{'/assets/shared.same12345.js':record(2),'/assets/../private.abcdef12.js':record(3),'/assets/private.abcdef12.pem':record(4),'/assets/source.abcdef12.map':record(5)}}]});
 assert.deepEqual(result.manifest,current);assert.equal(result.retainedFiles,0);
 assert.throws(()=>prepareAssetRetention({'/../secret':record(1)}));assert.throws(()=>prepareAssetRetention({'/index.html':{hash:'invalid',size:2}}));
});

const runtime=fileURLToPath(new URL('../.runtime/',import.meta.url));
const deployment=id=>({success:true,deployment:{id,versions:[{version_id:'version-'+id,percentage:100}]}});
async function fixture(t){
 await mkdir(runtime,{recursive:true});const root=await mkdtemp(path.join(runtime,'asset-release-test-'));
 t.after(async()=>{assert.equal(path.dirname(root),path.resolve(runtime));await rm(root,{recursive:true});});
 await mkdir(path.join(root,'dist'),{recursive:true});
 const json=async(file,value)=>writeFile(path.join(root,file),JSON.stringify(value));
 const build=async manifest=>{await json('dist/assets-manifest.json',manifest);await json('dist/frontend-build.json',{files:Object.keys(manifest).length,deployed:false});return stageAssetRelease(root,manifest);};
 const read=async file=>JSON.parse(await readFile(path.join(root,file),'utf8'));
 return{root,build,read,json};
}
test('连续构建但未发布的中间版本不进入真实发布历史和后续上传清单',async t=>{
 const f=await fixture(t),a={'/index.html':record(1),'/assets/page.publishedA.js':record(2)},b={'/index.html':record(3),'/assets/page.abandonedB.js':record(4)},c={'/index.html':record(5),'/assets/page.finalbuildC.js':record(6)};
 await f.build(a);await assert.rejects(f.read('.runtime/asset-release-history.json'),{code:'ENOENT'});
 await recordAssetRelease(f.root,deployment('a'));const live=await f.read('.runtime/asset-release-history.json');
 await f.build(b);const candidate=await f.build(c);
 assert.deepEqual(await f.read('.runtime/asset-release-history.json'),live);
 assert.deepEqual(candidate.manifest['/assets/page.publishedA.js'],record(2));assert.equal(candidate.manifest['/assets/page.abandonedB.js'],undefined);
 await recordAssetRelease(f.root,deployment('c'));const history=await f.read('.runtime/asset-release-history.json');
 assert.equal(history.releases.length,2);assert.deepEqual(history.releases[0].manifest,c);assert.deepEqual(history.releases[1].manifest,a);
 assert.equal((await f.read('dist/frontend-build.json')).versionId,'version-c');
});
test('失败发布、部分流量及构建已变化都不能提交为已上线版本',async t=>{
 const f=await fixture(t),a={'/index.html':record(1)},b={'/index.html':record(2)};
 await f.build(a);await recordAssetRelease(f.root,deployment('a'));const live=await f.read('.runtime/online-assets-manifest.json');
 await f.build(b);
 await assert.rejects(recordAssetRelease(f.root,{...deployment('b'),success:false}),/successful/);
 const partial=deployment('b');partial.deployment.versions[0].percentage=50;await assert.rejects(recordAssetRelease(f.root,partial),/successful/);
 await f.json('dist/assets-manifest.json',{'/index.html':record(3)});
 await assert.rejects(recordAssetRelease(f.root,deployment('b')),/differs/);
 assert.deepEqual(await f.read('.runtime/online-assets-manifest.json'),live);assert.equal((await f.read('dist/frontend-build.json')).deployed,false);
});
