import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as vue from 'vue';
import { supportEntryPath,resolveSupportRoute,supportId } from '../src/lib/support-client.mjs';

const source=fs.readFileSync(new URL('../src/pages/support/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
function page(options={}){
  const hooks={},routes=[];
  const deps={ref:vue.ref,resolveSupportRoute,supportEntryPath,uni:{redirectTo:args=>routes.push(args)},onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onUnload:fn=>hooks.unload=fn};
  const state=new Function(...Object.keys(deps),source+';return {target,redirectError,opening,redirect,retry};')(...Object.values(deps));
  hooks.load(options);return{...state,hooks,routes};
}

test('客服入口统一到聊天页，仅传支持的商品或交易上下文',()=>{
  assert.equal(supportEntryPath(),'/pages/assistant/index?from=support');
  assert.equal(supportEntryPath({goodsId:8,privateAddress:'不传递',token:'不传递'}),'/pages/assistant/index?from=support&goodsId=8');
  assert.equal(supportEntryPath({orderNo:'ORD-1',goodsId:8}),'/pages/assistant/index?from=support&orderNo=ORD-1');
  assert.equal(supportEntryPath({reservationId:'9007199254740993'}),'/pages/assistant/index?from=support&reservationId=9007199254740993');
});

test('历史会话ID使用新参数并让真实会话提供关联记录',()=>{
  assert.equal(supportEntryPath({id:'12',goodsId:8}),'/pages/assistant/index?from=support&supportId=12');
  assert.equal(resolveSupportRoute({id:'12',goodsId:'8'}).path,'/pages/assistant/index?from=support&supportId=12');
  assert.equal(resolveSupportRoute({id:'12',supportId:'12'}).error,'');
});

test('旧客服链接打开后替换到统一聊天页，不创建任何会话',()=>{
  const h=page({goodsId:'8'});assert.equal(h.routes.length,0);h.hooks.show();
  assert.equal(h.routes.length,1);assert.equal(h.routes[0].url,'/pages/assistant/index?from=support&goodsId=8');
  assert.equal(h.opening.value,true);h.redirect();assert.equal(h.routes.length,1);
});

test('无效、冲突上下文及冲突会话ID保留错误，不静默降级',()=>{
  for(const route of [{goodsId:'8',reservationId:'9'},{goodsId:'-1'},{goodsId:'1&admin=1'},{orderNo:'bad?url=x'},{id:'0'},{id:'12',supportId:'13'},{id:'javascript:bad'}]){
    const h=page(route);h.hooks.show();assert.equal(h.routes.length,0);assert.ok(h.redirectError.value);assert.equal(h.target.value,'');
  }
});

test('明确点击打开助手首页后才能从无效旧链接恢复',()=>{
  const h=page({goodsId:'invalid'});h.hooks.show();h.retry();assert.equal(h.routes.length,1);assert.equal(h.routes[0].url,'/pages/assistant/index?from=support');assert.equal(h.redirectError.value,'');
});

test('导航失败可重试且保留原来的客服会话ID',()=>{
  const h=page({id:'17'});h.hooks.show();h.routes[0].fail();h.routes[0].complete();assert.ok(h.redirectError.value);assert.equal(h.opening.value,false);
  h.retry();assert.equal(h.routes.length,2);assert.equal(h.routes[1].url,'/pages/assistant/index?from=support&supportId=17');assert.equal(h.redirectError.value,'');
});

test('离页后的失败回调不污染新一次跳转状态',()=>{
  const h=page({id:'17'});h.hooks.show();const old=h.routes[0];h.hooks.hide();h.hooks.show();assert.equal(h.routes.length,2);
  old.fail();old.complete();assert.equal(h.redirectError.value,'');assert.equal(h.opening.value,true);
  h.routes[1].complete();assert.equal(h.opening.value,false);
});

test('数字ID拒绝不安全整数，字符串长ID精确保留',()=>{
  assert.equal(supportId(Number.MAX_SAFE_INTEGER+1),'');assert.equal(supportId('9007199254740993'),'9007199254740993');
  assert.ok(resolveSupportRoute({id:Number.MAX_SAFE_INTEGER+1}).error);
});
