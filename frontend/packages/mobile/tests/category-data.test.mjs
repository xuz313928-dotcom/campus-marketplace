import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/lib/category-data.mjs',import.meta.url),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
function setup(request){let now=1000;const state=new Function('request','Date',source+';return {loadCategoryTree};')(request,{now:()=>now});return {...state,advance:ms=>now+=ms};}
test('分类并发读取合并，30秒内复用原树',async()=>{let calls=0,finish;const h=setup(()=>{calls++;return new Promise(r=>finish=r);});const one=h.loadCategoryTree(),two=h.loadCategoryTree();const rows=[{id:1,children:[{id:2}]}];finish(rows);assert.equal(await one,rows);assert.equal(await two,rows);assert.equal(await h.loadCategoryTree(),rows);h.advance(29999);assert.equal(await h.loadCategoryTree(),rows);assert.equal(calls,1);});
test('过期重新读取，主动刷新绕过有效缓存且合并进行中的刷新',async()=>{let calls=0;const h=setup(async()=>[{id:++calls}]);assert.equal((await h.loadCategoryTree())[0].id,1);h.advance(30000);assert.equal((await h.loadCategoryTree())[0].id,2);const rows=await Promise.all([h.loadCategoryTree(true),h.loadCategoryTree(true)]);assert.equal(calls,3);assert.equal(rows[0],rows[1]);assert.equal((await h.loadCategoryTree())[0].id,3);});
test('首次失败或无效数据后允许重试，不缓存失败结果',async()=>{let calls=0;const h=setup(async()=>{calls++;if(calls===1)throw Error('网络失败');if(calls===2)return {};return [{id:3}];});await assert.rejects(h.loadCategoryTree(),/网络失败/);await assert.rejects(h.loadCategoryTree(),/分类加载失败/);assert.equal((await h.loadCategoryTree())[0].id,3);assert.equal(calls,3);});
