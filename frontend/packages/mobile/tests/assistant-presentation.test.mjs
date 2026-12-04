import test from 'node:test';
import assert from 'node:assert/strict';
import {assistantSources,assistantReadableText} from '../src/lib/assistant-commerce.mjs';
import {goodsConditionText,goodsDeliveryText} from '../src/lib/goods-labels.mjs';
test('参考资料移除内部路径，保留信用公式与原始事实',()=>{
 const [source]=assistantSources([{id:'KB-1',title:'校园集市交易与信用规则',text:'贝叶斯信用与证据量\n采用 Beta(1,1) 先验，C=100×(1+r)/(2+r+f)。\n页面：/pages/credit/index'}]);
 assert.equal(source.title,'贝叶斯信用与证据量');assert.equal(source.path,'/pages/credit/index');assert.match(source.text,/C=100/);assert.doesNotMatch(source.text,/\/pages\//);assert.equal(source.documentTitle,'校园集市交易与信用规则');
});
test('同一资料的不同章节保留，完全重复的引用合并',()=>{
 const sources=assistantSources([{id:'KB-1',title:'规则',text:'第一节\n事实一'},{id:'KB-1',title:'规则',text:'第二节\n事实二'},{id:'KB-2',title:'规则',text:'第一节\n事实一'}]);assert.equal(sources.length,2);assert.deepEqual(sources.map(s=>s.text),['事实一','事实二']);
});
test('引用正文不会被截断，不把完整句子误判为章节标题',()=>{
 const body='这是完整规则。'.repeat(100),[source]=assistantSources([{title:'资料原文',text:body,path:'https://example.com/'}]);assert.equal(source.title,'资料原文');assert.equal(source.text,body);assert.equal(source.path,'');
});
test('商品属性使用中文，未知枚举不直接暴露给用户',()=>{assert.equal(goodsConditionText('LIGHTLY_USED'),'轻微使用痕迹');assert.equal(goodsDeliveryText('BOTH'),'当面 / 快递');assert.equal(goodsDeliveryText('VIRTUAL'),'虚拟交付');assert.equal(goodsDeliveryText('MEET,FACE_TO_FACE'),'当面交付');assert.equal(goodsConditionText('UNKNOWN'),'');});

test('回答将内部页面路径换为页面名称，保留用户需要的业务内容',()=>{
 const text=assistantReadableText('预约入口在 /pages/reservations/index，买卖双方确认后完成。',{'/pages/reservations/index':'线下预约'});assert.equal(text,'预约入口在 线下预约，买卖双方确认后完成。');assert.equal(assistantReadableText('[查看预约](/pages/reservations/detail?id=5)'),'查看预约');assert.equal(assistantReadableText('详情见 `/pages/unknown/index`'),'详情见 相关页面');
});
