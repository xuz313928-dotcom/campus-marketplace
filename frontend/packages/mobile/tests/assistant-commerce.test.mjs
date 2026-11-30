import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {assistantId,assistantPrice,assistantActionPath,assistantPrompts,assistantReplyValid,withoutPageMetadata} from '../src/lib/assistant-commerce.mjs';

test('资料展示只移除独立的内部页面元数据，保留计分依据、期限与正文',()=>{
  const source='信用计分\r\n采用 Beta(1,1)，C=100×(1+r)/(2+r+f)。\r\n页面：/pages/credit/index\r\n\r\n\r\n7 天无异议自动确认。\r\n路由：/pages/orders/detail?orderNo=123\r\n正文示例 /pages/credit/index 保留。';
  const result=withoutPageMetadata(source);
  assert.doesNotMatch(result,/(?:^|\n)(?:页面|路由)：/);
  assert.match(result,/采用 Beta\(1,1\)，C=100×\(1\+r\)\/\(2\+r\+f\)。/);
  assert.match(result,/7 天无异议自动确认。/);
  assert.match(result,/正文示例 \/pages\/credit\/index 保留。/);
  assert.equal(withoutPageMetadata(null),'');
});

test('助手ID保留大整数原文，拒绝零、负数、精度丢失和任意文本',()=>{
  assert.equal(assistantId('9007199254740993'),'9007199254740993');assert.equal(assistantId(28),'28');
  for(const value of [0,-1,'0','01',' 28 ','2e3','1.2','abc',true,null,undefined,{},[],Number.MAX_SAFE_INTEGER+1,'1'.repeat(20)])assert.equal(assistantId(value),'');
});

test('零元真实展示，缺失、空白、布尔值和集合不能被伪造为零元',()=>{
  assert.equal(assistantPrice(0),'0.00');assert.equal(assistantPrice('0'),'0.00');assert.equal(assistantPrice('12.3'),'12.30');
  for(const value of [null,undefined,'','   ',true,false,[],{},NaN,Infinity,-1,'无价格'])assert.equal(assistantPrice(value),'',String(value));
});

test('导航仅允许现有站内功能，拒绝外站、脚本、未知页面及混淆分隔符',()=>{
  assert.equal(assistantActionPath('/pages/goods/detail?id=28'),'/pages/goods/detail?id=28');
  assert.equal(assistantActionPath('/pages/chat/index?userId=2&goodsId=28'),'/pages/chat/index?userId=2&goodsId=28');
  for(const path of ['https://example.com','javascript:alert(1)','//example.com','/pages/unknown/index','/pages/goods/detail#x','/pages/goods/detail?id=28?redirect=evil','/pages/goods/detail?redirect=https://evil','/pages/goods/detail\\evil',' /pages/search/index','/pages/search/index\n',null,{},'/pages/goods/detail?id='+('x'.repeat(600))])assert.equal(assistantActionPath(path),'');
});

test('允许的动作路由均已在UniApp注册',()=>{
  const pages=JSON.parse(fs.readFileSync(new URL('../src/pages.json',import.meta.url),'utf8')).pages.map(page=>'/'+page.path);
  const allowed=['/pages/home/index','/pages/search/index','/pages/publish/index','/pages/mine/publications','/pages/goods/detail','/pages/reservations/index','/pages/reservations/detail','/pages/orders/index','/pages/orders/detail','/pages/credit/index','/pages/chat/index','/pages/refunds/index','/pages/disputes/index','/pages/notifications/index','/pages/support/index'];
  for(const route of allowed){assert.ok(pages.includes(route),route);assert.equal(assistantActionPath(route),route);}
});

test('不同上下文提供商品信誉、交易进度或通用流程的真实提问',()=>{
  const goods=assistantPrompts('GOODS'),trade=assistantPrompts('MEETUP'),general=assistantPrompts('GENERAL');
  assert.equal(goods.length,4);assert.match(goods.map(item=>item.question).join(' '),/卖家.*信用证据/);assert.match(goods.map(item=>item.question).join(' '),/价格.*样本/);
  assert.deepEqual(assistantPrompts('ONLINE'),trade);assert.match(trade.map(item=>item.question).join(' '),/观察期/);
  assert.equal(general[0].selectProduct,true);assert.ok(!general[0].question);assert.deepEqual(assistantPrompts('UNKNOWN'),general);
  for(const item of [...goods,...trade,...general])if(item.question)assert.ok(item.question.length<=600&&item.question.trim());
});

test('只有明确来源且非空的回答才可显示成功',()=>{
  assert.equal(assistantReplyValid({mode:'FIXED_GUIDANCE',answer:'平台指引'}),true);assert.equal(assistantReplyValid({mode:'GROUNDED_MODEL',answer:'已核对真实依据'}),true);
  for(const value of [null,{},'回答',{mode:'UNKNOWN',answer:'回答'},{mode:'GROUNDED_MODEL',answer:'  '},{mode:'FIXED_GUIDANCE',answer:50}])assert.equal(assistantReplyValid(value),false);
});
