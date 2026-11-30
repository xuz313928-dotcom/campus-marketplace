import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
const hashedPath=/^\/(?:mobile\/|admin\/)?assets\/[A-Za-z0-9_./-]+[.-][A-Za-z0-9_-]{6,}\.(?:js|mjs|css|json|svg|png|jpg|jpeg|webp|avif|gif|ico|woff2?|ttf|otf|mp4|webm|mp3)$/i;
export function immutableAssetPath(path){return hashedPath.test(path)&&!path.split('/').includes('..');}
function fingerprint(manifest){return createHash('sha256').update(JSON.stringify(Object.entries(manifest).sort(([a],[b])=>a.localeCompare(b)))).digest('hex');}
export function prepareAssetRetention(current,history={},limit=4){
 if(!current||typeof current!=='object'||Array.isArray(current)||!Object.keys(current).length)throw Error('Current static manifest is empty');
 for(const [path,entry] of Object.entries(current))if(!path.startsWith('/')||path.split('/').includes('..')||!/^[a-f0-9]{32}$/.test(entry?.hash)||!Number.isSafeInteger(entry.size)||entry.size<0)throw Error('Invalid static manifest entry');
 const releases=[],seen=new Set();
 for(const row of [{manifest:current},...(Array.isArray(history.releases)?history.releases:[])]){
  if(!row?.manifest||typeof row.manifest!=='object'||Array.isArray(row.manifest))continue;
  const id=fingerprint(row.manifest);if(seen.has(id))continue;seen.add(id);releases.push({id,manifest:row.manifest});if(releases.length>=limit)break;
 }
 const manifest={};
 for(const row of releases.slice(1).reverse())for(const [path,entry] of Object.entries(row.manifest)){
  if(immutableAssetPath(path)&&/^[a-f0-9]{32}$/.test(entry?.hash)&&Number.isSafeInteger(entry.size)&&entry.size>=0)manifest[path]=entry;
 }
 Object.assign(manifest,current);
 return {manifest,history:{releases},currentFiles:Object.keys(current).length,retainedFiles:Object.keys(manifest).length-Object.keys(current).length};
}

async function atomicJSON(file,value){
 const text=JSON.stringify(value,null,2)+'\n';JSON.parse(text);
 await mkdir(path.dirname(file),{recursive:true});
 await writeFile(file+'.tmp',text);JSON.parse(await readFile(file+'.tmp','utf8'));await rename(file+'.tmp',file);
}
async function readJSON(file,fallback){
 try{return JSON.parse(await readFile(file,'utf8'));}catch(error){if(error.code==='ENOENT'&&fallback!==undefined)return fallback;throw error;}
}
export async function stageAssetRelease(root,current){
 const history=await readJSON(path.join(root,'.runtime/asset-release-history.json'),{});
 const retained=prepareAssetRetention(current,history);
 await atomicJSON(path.join(root,'dist/assets-deploy-manifest.json'),retained.manifest);
 // A local build is only a candidate. Failed or abandoned builds never enter live history.
 await atomicJSON(path.join(root,'dist/asset-release-history.json'),retained.history);
 return retained;
}
export async function recordAssetRelease(root,release){
 const deployment=release?.deployment,version=deployment?.versions?.[0];
 if(!release?.success||!deployment?.id||deployment.versions.length!==1||version?.percentage!==100||!version.version_id)throw Error('Only a successful 100% deployment can be recorded');
 const current=await readJSON(path.join(root,'dist/assets-manifest.json'));
 const history=await readJSON(path.join(root,'dist/asset-release-history.json'));
 const published=await readJSON(path.join(root,'dist/assets-deploy-manifest.json'));
 if(fingerprint(current)!==fingerprint(history.releases?.[0]?.manifest||{}))throw Error('Current build differs from the deployed candidate');
 const build=await readJSON(path.join(root,'dist/frontend-build.json'));
 Object.assign(build,{scope:'FRONTEND_ONLY_DEPLOYED',deployed:true,deploymentId:deployment.id,versionId:version.version_id,verifiedAt:new Date().toISOString()});
 await atomicJSON(path.join(root,'.runtime/asset-release-history.json'),history);
 await atomicJSON(path.join(root,'.runtime/online-assets-manifest.json'),published);
 await atomicJSON(path.join(root,'dist/frontend-build.json'),build);
 return {deploymentId:deployment.id,versionId:version.version_id,files:Object.keys(current).length,retainedFiles:Object.keys(published).length-Object.keys(current).length};
}
