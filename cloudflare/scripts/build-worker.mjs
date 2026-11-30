import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {Buffer} from 'node:buffer';
const root=fileURLToPath(new URL('../../',import.meta.url));
const require=createRequire(path.join(root,'frontend/packages/admin-vue/package.json'));
const viteRequire=createRequire(require.resolve('vite/package.json'));
const esbuild=viteRequire('esbuild');
const catalogue=await fs.readFile(path.join(root,'backend/src/main/java/com/campus/marketplace/common/security/PermissionCodes.java'),'utf8');
const codes=[...new Set([...catalogue.matchAll(/public static final String \w+\s*=\s*"([^"]+)"/g)].map(m=>m[1]))];
if(codes.length<20)throw new Error('未读到现有系统权限常量');
await fs.mkdir(path.join(root,'cloudflare/dist'),{recursive:true});
const output=path.join(root,'cloudflare/dist/worker.mjs');
await esbuild.build({entryPoints:[path.join(root,'cloudflare/src/index.mjs')],outfile:output,bundle:true,external:['cloudflare:sockets'],format:'esm',platform:'browser',target:'es2022',minify:false,sourcemap:false,plugins:[{name:'existing-permissions',setup(build){build.onLoad({filter:/[\\/]auth\.mjs$/},async args=>({contents:(await fs.readFile(args.path,'utf8')).replace('SYSTEM_ACCESS',codes.join(' ')),loader:'js'}));}}]});

// Cloudflare's module validator rejects a few control characters emitted inside
// esbuild's precompiled dictionary string. Keep the runtime value identical,
// while serializing the three literal arguments into parser-safe JSON strings.
function readStringExpression(source,index){
 const quote=source[index];
 if(!["'",'"','`'].includes(quote))throw new Error('宣传字典参数不是字符串字面量');
 let cursor=index+1,escaped=false;
 for(;cursor<source.length;cursor++){
  const character=source[cursor];
  if(escaped){escaped=false;continue;}
  if(character==='\\'){escaped=true;continue;}
  if(character===quote)return{end:cursor+1,expression:source.slice(index,cursor+1)};
 }
 throw new Error('宣传字典字符串未闭合');
}
function safeString(value){
 const encoded=Buffer.from(String(value),'utf8').toString('base64');
 const parts=[];
 for(let cursor=0;cursor<encoded.length;cursor+=1000)parts.push('"'+encoded.slice(cursor,cursor+1000)+'"');
 return 'new TextDecoder().decode(Uint8Array.from(atob('+parts.join('+\n        ')+'),character=>character.charCodeAt(0)))';
}
function normalizeDictionaryLiterals(source){
 let cursor=0,changed=0;
 while((cursor=source.indexOf('unpackDictionaryData(h2,',cursor))>=0){
  const argumentsStart=cursor+'unpackDictionaryData(h2,'.length;
  let position=argumentsStart;
  while(/\s/.test(source[position]))position++;
  const first=readStringExpression(source,position); position=first.end;
  while(/\s/.test(source[position]))position++;
  if(source[position]!==',')throw new Error('宣传字典第一个参数缺少分隔符');
  position++; while(/\s/.test(source[position]))position++;
  const second=readStringExpression(source,position); position=second.end;
  while(/\s/.test(source[position]))position++;
  if(source[position]!==',')throw new Error('宣传字典第二个参数缺少分隔符');
  position++; while(/\s/.test(source[position]))position++;
  const third=readStringExpression(source,position);
  const replacement=' '+[first,second,third].map(item=>safeString(runInNewContext(item.expression))).join(', ');
  source=source.slice(0,argumentsStart)+replacement+source.slice(third.end);
  cursor=argumentsStart+replacement.length; changed++;
 }
 return{source,changed};
}
const built=await fs.readFile(output,'utf8');
const normalized=normalizeDictionaryLiterals(built);
if(normalized.changed){
 const temporary=output+'.tmp';
 await fs.writeFile(temporary,normalized.source);
 await fs.rename(temporary,output);
}
console.log('Worker 已构建，复用 '+codes.length+' 个现有权限编号；规范化 '+normalized.changed+' 段 Cloudflare 字典字面量');
