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

test('减少动态效果时不拦截首页',()=>{
 assert.equal(claimWebStartup('/pages/home/index',true),false);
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

test('首页直达预览等用户操作，系统减少动效只阻止自动开场',()=>{
 const home='/pages/home/index';
 assert.equal(initialStartup(home,false,'?v=abc'),'auto');
 assert.equal(initialStartup(home,true,''),null);
 assert.equal(initialStartup(home,true,'?v=abc&intro=1'),'preview');
 assert.equal(initialStartup(home,false,'?intro=1'),'preview');
 assert.equal(initialStartup(home,false,'?intro=0'),'auto');
 assert.equal(initialStartup('/pages/orders/index',false,'?intro=1'),null);
});

test('首图尚未布局或已滚出屏幕时不播放',()=>{
 assert.equal(openingFrame({width:0,height:0},1440,900),null);
 assert.equal(openingFrame({left:40,top:-900,width:1200,height:720},1440,900),null);
});
