import test from 'node:test';
import assert from 'node:assert/strict';
import {claimWebStartup, openingFrame, initialStartup} from '../src/web/startup.mjs';

test('每次首页加载都播放开场，不读取上次会话状态',()=>{
 assert.equal(claimWebStartup('/pages/home/index'),true);
 assert.equal(claimWebStartup('/pages/home/index'),true);
});

test('商品和登录深链直接打开目标页面',()=>{
 for(const path of ['/pages/goods/detail','/pages/auth/index','/pages/messages/index'])assert.equal(claimWebStartup(path),false);
});

test('减弱动效的首页也有安静的斜切开场，明确查看完整版则播放原版',()=>{
 const home='/pages/home/index';
 assert.equal(initialStartup(home,true,''),'gentle');
 assert.equal(initialStartup(home,true,'?v=abc&intro=1'),'auto');
 assert.equal(initialStartup(home,true,'?intro=0'),'gentle');
 assert.equal(initialStartup('/pages/orders/index',true,'?intro=1'),null);
});

test('浏览器侧栏伸缩时按实际正方形主图重新计算，极矮窗口也不丢失开场',()=>{
 for(const [w,h] of [[695,781],[696,779],[480,290]]){
  const fit=openingFrame({left:0,top:304,width:w,height:w},w,h);
  assert.ok(fit.scale*w>=h-.01);
  assert.equal(304+fit.y+w/2,h/2);
 }
});

test('斜切画面始终铺满窗口，收幕时回到原图位置且不拉伸',()=>{
 for (const [width,height] of [[1440,900],[2560,1080],[1024,1366],[820,680]]) {
  const rect={left:width/32,top:width*.24,width:width*15/16,height:width*.528};
  const {scale,x,y}=openingFrame(rect,width,height);
  assert.ok(rect.width*scale>=width-.01&&rect.height*scale>=height-.01);
  assert.ok(Math.abs(rect.left+rect.width/2+x-width/2)<.01);
  assert.ok(Math.abs(rect.top+rect.height/2+y-height/2)<.01);
 }
});

test('普通首页和旧开场链接直接播放，没有等待封面',()=>{
 const home='/pages/home/index';
 assert.equal(initialStartup(home,false,'?v=abc'),'auto');
 assert.equal(initialStartup(home,false,'?intro=1'),'auto');
 assert.equal(initialStartup(home,false,'?intro=0'),'auto');
 assert.equal(initialStartup('/pages/orders/index',false,'?intro=1'),null);
});

test('首图尚未布局或已滚出屏幕时不播放',()=>{
 assert.equal(openingFrame({width:0,height:0},1440,900),null);
 assert.equal(openingFrame({left:40,top:-900,width:1200,height:720},1440,900),null);
});
