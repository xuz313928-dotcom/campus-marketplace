import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url),origin='https://campus-marketplace.campus-xuz313928.workers.dev';
const current=JSON.parse(await fs.readFile(new URL('dist/assets-manifest.json',root),'utf8'));
const deployed=JSON.parse(await fs.readFile(new URL('dist/assets-deploy-manifest.json',root),'utf8'));
const pages=JSON.parse(await fs.readFile(new URL('../frontend/packages/mobile/src/pages.json',root),'utf8')).pages;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex').slice(0,32);
for(const row of pages){const prefix='/assets/'+row.path.replaceAll('/','-')+'.';assert.ok(Object.keys(current).some(path=>path.startsWith(prefix)&&path.endsWith('.js')),'Missing route chunk: '+row.path);}
for(const path of ['/index.html','/mobile/index.html','/admin/index.html']){
 const response=await fetch(origin+(path==='/index.html'?'/':path),{cache:'no-store',signal:AbortSignal.timeout(20000)});assert.equal(response.status,200,path);const body=Buffer.from(await response.arrayBuffer());assert.equal(hash(body),current[path].hash,path);
}
const targets=Object.keys(deployed).filter(path=>/^\/(?:mobile\/|admin\/)?assets\//.test(path)&&/\.(?:js|css)$/.test(path));
let cursor=0,checked=0;
await Promise.all(Array.from({length:8},async()=>{
 while(cursor<targets.length){
  const path=targets[cursor++],response=await fetch(origin+path,{signal:AbortSignal.timeout(20000)});assert.equal(response.status,200,path);
  assert.match(response.headers.get('content-type')||'',path.endsWith('.css')?/text\/css/:/(?:java|ecma)script/,path);
  assert.equal(hash(Buffer.from(await response.arrayBuffer())),deployed[path].hash,path);
  checked++;if(checked%100===0)console.log('Verified '+checked+'/'+targets.length+' current and retained JS/CSS resources');
 }
}));
console.log(JSON.stringify({registeredRoutes:pages.length,verifiedScriptAndStyleResources:checked,retainedResources:Object.keys(deployed).filter(path=>!current[path]).length,currentEntryDocuments:3,allResourcesReturned200AndMatchedHashes:true,browserUiVerified:false}));
