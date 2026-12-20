import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../src/',import.meta.url));
function vueFiles(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?vueFiles(join(dir,e.name)):e.name.endsWith('.vue')?[join(dir,e.name)]:[]);}
test('后台按需注册覆盖所有现有模板组件和服务样式',()=>{const main=readFileSync(join(root,'main.ts'),'utf8');const registry=main.match(/const components=\[([^\]]+)\]/)?.[1]||'';for(const file of vueFiles(root)){const source=readFileSync(file,'utf8')
 const local=[...source.matchAll(/import\s*\{([^}]+)\}\s*from ['"]element-plus['"]/g)].flatMap(m=>m[1].split(',').map(name=>name.trim()))
 for(const [tag] of source.matchAll(/<el-[a-z-]+/g)){const name=tag.slice(1).split('-').map(s=>s[0].toUpperCase()+s.slice(1)).join('');if(registry.split(',').map(s=>s.trim()).includes(name))continue
 assert.ok(local.includes(name),name+' missing for '+file)
 assert.ok(source.includes('components/'+tag.slice(4)+'/style/css.mjs'),name+' missing lazy style for '+file)}}for(const style of ['message','message-box','loading'])assert.ok(main.includes('components/'+style+'/style/css.mjs'));assert.ok(main.includes("app.directive('loading',ElLoading.directive)"));assert.ok(main.includes('locale:zhCn'));});
