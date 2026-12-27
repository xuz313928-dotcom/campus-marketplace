import fs from'node:fs/promises';
import path from'node:path';
import{fileURLToPath}from'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),assetRoot=path.join(root,'dist/assets');
const session=JSON.parse(await fs.readFile(path.join(root,'.runtime/assets-upload-private.json'),'utf8'));
let manifest;try{manifest=JSON.parse(await fs.readFile(path.join(root,'dist/assets-deploy-manifest.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;manifest=JSON.parse(await fs.readFile(path.join(root,'dist/assets-manifest.json'),'utf8'));}
const byHash=new Map(Object.entries(manifest).map(([name,value])=>[value.hash,name]));
const current=JSON.parse(await fs.readFile(path.join(root,'dist/assets-manifest.json'),'utf8'));for(const[name,value]of Object.entries(current))byHash.set(value.hash,name);
const mimes={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.mp4':'video/mp4','.mp3':'audio/mpeg','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.txt':'text/plain','.md':'text/markdown'};
let completed=session.buckets.length?null:session.jwt;
for(let i=0;i<session.buckets.length;i++){
 const form=new FormData();
 for(const hash of session.buckets[i]){const name=byHash.get(hash);if(!name)throw new Error('上传清单缺少资源');const filename=path.join(assetRoot,name);const relative=path.relative(assetRoot,filename);if(relative.startsWith('..')||path.isAbsolute(relative))throw new Error('静态资源路径超出云端输出目录');const bytes=await fs.readFile(filename);form.append(hash,new Blob([bytes.toString('base64')],{type:mimes[path.extname(name).toLowerCase()]||'application/octet-stream'}),hash);}
 const response=await fetch('https://api.cloudflare.com/client/v4/accounts/b0ea3d953afe1791f1b28d9192b0fce2/workers/assets/upload?base64=true',{method:'POST',headers:{Authorization:'Bearer '+session.jwt},body:form,signal:AbortSignal.timeout(90000)});
 const payload=await response.json();if(!response.ok||!payload.success){console.error(JSON.stringify({status:response.status,errors:payload.errors?.map(e=>({code:e.code,message:String(e.message).slice(0,200)}))}));throw new Error('Cloudflare 资源上传失败');}if(payload.result?.jwt)completed=payload.result.jwt;console.log(`静态资源批次 ${i+1}/${session.buckets.length} 已上传 (${session.buckets[i].length} 个文件)`);
}
if(!completed)throw new Error('未取得资源上传完成凭证');
const destination=path.join(root,'.runtime/assets-complete-private.json');const value=JSON.stringify({jwt:completed,uploadedAt:new Date().toISOString()});JSON.parse(value);await fs.writeFile(destination+'.tmp',value);await fs.rename(destination+'.tmp',destination);console.log('静态资源上传完成，发布凭证已私密保存。');
