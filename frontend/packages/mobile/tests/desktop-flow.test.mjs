import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { taskGroups, taskHeader } from '../src/web/task-links.mjs';
import { restoreList } from '../src/web/list-return.mjs';
const routes=JSON.parse(readFileSync(new URL('../src/pages.json',import.meta.url),'utf8')).pages;

test('工作区导航每组只保留一个当前项，每个入口都能回到同组',()=>{
 for(const group of taskGroups){
  assert.equal(new Set(group.map(x=>x.path)).size,group.length);
  for(const item of group){
   assert.ok(routes.some(p=>'/'+p.path===item.path),item.path);
   const header=taskHeader(item.id);
   assert.equal(header.current,item);
   assert.equal(header.links,group);
  }
 }
 assert.equal(taskHeader('missing'),null);
 assert.deepEqual(taskHeader('orders').links.map(x=>x.id),['orders','refunds','disputes']);
});
function setup(){
 const env=new EventTarget(),frames=new Map(),positions=[];
 let id=0;
 Object.assign(env,{innerHeight:800,document:{documentElement:{scrollHeight:920}},
  requestAnimationFrame(fn){frames.set(++id,fn);return id},
  cancelAnimationFrame(id){frames.delete(id)},scrollTo({top}){positions.push(top)}});
 return {env,positions,paint(){for(const [id,fn] of [...frames]){frames.delete(id);fn()}}};
}
test('浏览器返回时等待商品占位高度恢复，滚动到原位置',()=>{
 const {env,positions,paint}=setup();
 const cancel=restoreList(env,1246);
 paint();paint();env.document.documentElement.scrollHeight=4200;
 paint();paint();paint();cancel();
 assert.equal(positions.at(-1),1246);
});
test('用户操作和下一次导航会取消延迟恢复，避免抢回滚动位置',()=>{
 for(const stop of ['wheel','pointerdown','keydown','touchstart','navigate']){
  const {env,positions,paint}=setup();
  const cancel=restoreList(env,1246);
  if(stop==='navigate')cancel();else env.dispatchEvent(new Event(stop));
  env.document.documentElement.scrollHeight=4200;
  paint();paint();paint();assert.deepEqual(positions,[]);
 }
});
