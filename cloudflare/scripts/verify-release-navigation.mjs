import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url);
const gateway=process.argv.includes('--gateway');
const origin=gateway?'https://campus-market-xuz313928.pages.dev':'https://campus-marketplace.campus-xuz313928.workers.dev';
const published=process.argv.includes('--published');
const manifest=async path=>JSON.parse(await fs.readFile(new URL(path,root),'utf8'));
const deployed=await manifest(gateway?'dist/assets-manifest.json':published?'.runtime/online-assets-manifest.json':'dist/assets-deploy-manifest.json');
const current=published?deployed:await manifest('dist/assets-manifest.json');
const pages=JSON.parse(await fs.readFile(new URL('../frontend/packages/mobile/src/pages.json',root),'utf8')).pages;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex').slice(0,32);
// Retry a transient transport failure once, never a bad HTTP response or hash.
async function readAsset(path){
 for(let attempt=0;;attempt++){
  try{
   const response=await fetch(origin+path,{cache:'no-store',signal:AbortSignal.timeout(gateway?60000:20000)});
   assert.equal(response.status,200,path);
   return {bytes:Buffer.from(await response.arrayBuffer()),type:response.headers.get('content-type')||''};
  }catch(error){
   const reason=error.cause?.code||error.name;
   const transient=reason==='ECONNRESET'||(gateway&&['UND_ERR_CONNECT_TIMEOUT','TimeoutError'].includes(reason));
   if(attempt||!transient)throw new Error('Resource failed: '+path,{cause:error});
   console.warn('Retrying interrupted GET',path,reason);
  }
 }
}
// Check the entry that is actually served. Older retained chunks cannot prove a route is mounted.
const entries=new Map();
for(const path of ['/index.html','/mobile/index.html','/admin/index.html']){
 const {bytes:body}=await readAsset(path.replace('index.html',''));
 assert.equal(hash(body),current[path].hash,path);
 const entry=body.toString().match(/<script\b[^>]*\bsrc="([^"]+\.js)"/)?.[1];
 assert.ok(entry&&deployed[entry],path+' missing entry script');
 entries.set(entry,path);
}
const targets=Object.keys(deployed).filter(path=>/^\/(?:mobile\/|admin\/)?assets\//.test(path)&&/\.(?:js|css)$/.test(path));
assert.equal(entries.size,3);
for(const entry of entries.keys())assert.ok(targets.includes(entry),'Entry outside the static asset set: '+entry);
let cursor=0,checked=0;
await Promise.all(Array.from({length:gateway?3:8},async()=>{
 while(cursor<targets.length){
  const path=targets[cursor++],{bytes,type}=await readAsset(path);
  assert.match(type,path.endsWith('.css')?/text\/css/:/(?:java|ecma)script/,path);
  assert.equal(hash(bytes),deployed[path].hash,path);
  if(entries.has(path)&&!path.startsWith('/admin/')){
   const source=bytes.toString();
   for(const row of pages){
    assert.ok(source.includes('"/'+row.path+'"'),'Missing route in '+path+': '+row.path);
    const prefix=row.path.replaceAll('/','-')+'.';
    const start=source.indexOf('import("./'+prefix);
    if(start<0&&row.path==='pages/home/index'&&source.includes('alias:"/pages/home/index"'))continue;
    assert.ok(start>=0,'Missing route import: '+row.path);
    const chunk=source.slice(start+'import("./'.length).split('"',1)[0];
    assert.ok(deployed[path.slice(0,path.lastIndexOf('/')+1)+chunk],'Unknown route chunk '+chunk);
   }
  }
  checked++;if(checked%100===0)console.log('Verified '+checked+'/'+targets.length+' '+(gateway?'current':'current and retained')+' JS/CSS resources');
 }
}));
console.log(JSON.stringify({registeredRoutes:pages.length,verifiedScriptAndStyleResources:checked,retainedResources:published?undefined:Object.keys(deployed).filter(path=>!current[path]).length,currentEntryDocuments:3,allResourcesReturned200AndMatchedHashes:true,browserUiVerified:false}));
