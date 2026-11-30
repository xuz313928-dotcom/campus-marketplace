import test from 'node:test';
import assert from 'node:assert/strict';
import {claimWebStartup} from '../src/web/startup.mjs';

test('每次首页加载都播放开场，不读取上次会话状态',()=>{
 assert.equal(claimWebStartup('/pages/home/index'),true);
 assert.equal(claimWebStartup('/pages/home/index'),true);
});

test('商品和登录深链直接打开目标页面',()=>{
 for(const path of ['/pages/goods/detail','/pages/auth/index','/pages/messages/index'])assert.equal(claimWebStartup(path),false);
});
