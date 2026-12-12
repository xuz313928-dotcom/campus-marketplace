import test from 'node:test';
import assert from 'node:assert/strict';
import {marketScenes, headerPosition} from '../src/web/business.mjs';

test('专题仅使用有图且有站内目标的排期，按目标去重并控制数量',()=>{
 const rows=[{id:1,imageUrl:'a',linkUrl:'/a'},{id:2,imageUrl:'b',linkUrl:'/a'},{id:3,linkUrl:'/b'},{id:4,imageUrl:'d'},{id:5,desktopImageUrl:'e',linkUrl:'/e'}];
 const selected=marketScenes(rows,row=>row.linkUrl);
 assert.deepEqual(selected.map(x=>x.id),[1,5]);
 assert.equal(rows.length,5);
 assert.equal(marketScenes(Array.from({length:10},(_,i)=>({imageUrl:'img',linkUrl:'/goods/'+i})),x=>x.linkUrl).length,6);
});

test('滚过首屏导航后向下收起，轻微抖动不闪烁，向上恢复紧凑导航',()=>{
 assert.equal(headerPosition(0,10,'compact'),'full');
 assert.equal(headerPosition(130,150,'full'),'away');
 assert.equal(headerPosition(150,148,'away'),'away');
 assert.equal(headerPosition(148,126,'away'),'compact');
 assert.equal(headerPosition(126,128,'compact'),'compact');
 assert.equal(headerPosition(126,-1,'compact'),'full');
});
