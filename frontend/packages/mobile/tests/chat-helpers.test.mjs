import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeChatMessages, chatTimeline, parseGoodsCard, canRecallMessage, chatReceiptBatch, mergeChatReceipts } from '../src/lib/chat.mjs';

const now = new Date(2026, 10, 4, 12, 0);
const message = (id, extra = {}) => ({ messageId: id, senderId: 1, content: '消息 ' + id, createdAt: '2026-11-04T11:59:30', status: 'UNREAD', isRecalled: false, ...extra });

test('新轮询保留已加载历史、合并重叠分页并按服务端 ID 排序', () => {
  const old = [message(2), message(1), message(3)];
  const fresh = [message(4), message(3, { status: 'READ', readAt: '2026-11-04T12:00:00' })];
  const result = mergeChatMessages(old, fresh);
  assert.deepEqual(result.map(row => row.messageId), [1, 2, 3, 4]);
  assert.equal(result[2].status, 'READ');
  assert.equal(result[2].readAt, '2026-11-04T12:00:00');
  assert.equal(old[2].status, 'UNREAD');
  assert.notEqual(result[0], old[1]);
});

test('乱序旧响应不能撤销已读状态、已读时间或复活撤回内容', () => {
  const readAt = '2026-11-04T12:00:00';
  const existing = [message(1, { status: 'READ', readAt }), message(2, { isRecalled: true, content: '撤回前的内容' })];
  const result = mergeChatMessages(existing, [message(1, { readAt: null }), message(2)]);
  assert.equal(result[0].status, 'READ');
  assert.equal(result[0].readAt, readAt);
  assert.equal(result[1].isRecalled, true);
  assert.equal(result[1].content, '');
  assert.equal(existing[1].content, '撤回前的内容');
  const recalled = mergeChatMessages(result, [{ messageId: 1, isRecalled: true }]);
  assert.equal(recalled[0].content, '');
  assert.equal(recalled[0].status, 'READ');
});

test('字符串和数字 ID 去重，大整数字符串排序不损失精度', () => {
  const result = mergeChatMessages([message('10'), message('9223372036854775807')], [message(10, { content: '服务端新内容' }), message('9007199254740993'), message('2')]);
  assert.deepEqual(result.map(row => String(row.messageId)), ['2', '10', '9007199254740993', '9223372036854775807']);
  assert.equal(result[1].content, '服务端新内容');
});

test('异常分页与无效消息 ID 被忽略，不制造临时服务端记录', () => {
  for (const value of [null, undefined, {}, 'unexpected']) assert.deepEqual(mergeChatMessages(value, null), []);
  const rows = [null, [], true, {}, message(0), message(-1), message(1.5), message('01'), message('1&x=2'), message(Number.MAX_SAFE_INTEGER + 1), message(1)];
  assert.deepEqual(mergeChatMessages(rows, []).map(row => row.messageId), [1]);
});

test('相邻消息未间隔五分钟不重复显示时间，恰好五分钟产生时标', () => {
  const rows = [
    message(1, { createdAt: '2026-11-04T09:00:00' }),
    message(2, { createdAt: '2026-11-04T09:04:59.999999' }),
    message(3, { createdAt: '2026-11-04T09:09:59.999999' }),
  ];
  const result = chatTimeline(rows, now);
  assert.deepEqual(result.filter(row => row.kind === 'time').map(row => row.label), ['09:00', '09:09']);
  assert.deepEqual(result.map(row => row.key), ['time-1', 'message-1', 'message-2', 'time-3', 'message-3']);
});

test('时标保留昨天、本年、跨年日期与真实时分', () => {
  const rows = [
    message(1, { createdAt: '2025-12-31T11:30:00' }),
    message(2, { createdAt: '2026-10-30T11:35:00' }),
    message(3, { createdAt: '2026-11-03T11:40:00' }),
    message(4, { createdAt: '2026-11-04T11:45:00' }),
  ];
  assert.deepEqual(chatTimeline(rows, now).filter(row => row.kind === 'time').map(row => row.label),
    ['2025-12-31 11:30', '10-30 11:35', '昨天 11:40', '11:45']);
  assert.equal(chatTimeline([message(1, { createdAt: '2025-12-31T23:59:59' })], new Date(2026, 0, 1, 1))[0].label, '昨天 23:59');
});

test('无效日期仍显示消息但不伪造时间，未知时钟保留完整日期', () => {
  const invalid = ['2026-02-29T12:00:00', '2026-04-31T12:00:00', '2026-11-04T24:00:00', undefined, 'not-time'];
  const result = chatTimeline(invalid.map((createdAt, index) => message(index + 1, { createdAt })), now);
  assert.equal(result.length, invalid.length);
  assert.ok(result.every(row => row.kind === 'message'));
  assert.equal(chatTimeline([message(1)], new Date(NaN))[0].label, '2026-11-04 11:59');
  assert.deepEqual(chatTimeline(null, now), []);
});

test('商品卡只读取实际协议字段，coverImage 优先并兼容旧 image', () => {
  const data = { goodsId: 20, sellerId: 7, title: '  校园二手台灯  ', price: '12.34', coverImage: '/uploads/goods/lamp.png', image: 'https://other.example/old.png', status: 'APPROVED', ignored: 'extra' };
  assert.deepEqual(parseGoodsCard(JSON.stringify(data)), { goodsId: '20', sellerId: '7', title: '校园二手台灯', price: 12.34, image: '/uploads/goods/lamp.png', status: 'APPROVED' });
  assert.equal(parseGoodsCard(JSON.stringify({ ...data, coverImage: '', image: 'https://cdn.example/lamp.png' })).image, 'https://cdn.example/lamp.png');
  assert.equal(parseGoodsCard(JSON.stringify({ ...data, goodsId: '9223372036854775807' })).goodsId, '9223372036854775807');
  assert.deepEqual(data.title, '  校园二手台灯  ');
});

test('任意 JSON、无效商品 ID、空标题或非数值价格不能变成可点击商品卡', () => {
  const base = { goodsId: 20, title: '校园二手台灯', price: 12.34 };
  for (const content of [null, {}, '', '普通文本', '[]', 'null', '"hello"', '{"id":20}', '{"goodsId":20}', '[' + JSON.stringify(base) + ']']) {
    assert.equal(parseGoodsCard(content), null, String(content));
  }
  for (const goodsId of [0, -1, 1.5, '01', ' 1 ', '1&x=2', Number.MAX_SAFE_INTEGER + 1])
    assert.equal(parseGoodsCard(JSON.stringify({ ...base, goodsId })), null);
  for (const title of ['', '  ', 123, '字'.repeat(101)])
    assert.equal(parseGoodsCard(JSON.stringify({ ...base, title })), null);
  for (const price of [null, true, {}, [], '', '免费', ' 12 ', '12元', '-1', '1e2', '12.345', 12.345, -1, 0, 100_000_000, Infinity, NaN])
    assert.equal(parseGoodsCard(JSON.stringify({ ...base, price })), null, String(price));
});

test('图片协议不可执行脚本或文件地址，未知状态不制造在售承诺', () => {
  const base = { goodsId: 20, title: '校园二手台灯', price: 12.34 };
  for (const coverImage of ['javascript:alert(1)', 'data:image/png;base64,AA', 'file:///secret', '//other.example/image.png', 'https://a.example/img\n.png', '\\\\server\\file']) {
    assert.equal(parseGoodsCard(JSON.stringify({ ...base, coverImage, status: 'UNKNOWN', sellerId: 'bad' })).image, '');
  }
  const unknown = parseGoodsCard(JSON.stringify(base));
  assert.equal(unknown.status, '');
  assert.equal(unknown.sellerId, '');
});

test('只向本人未撤回的一分钟内真实消息提供撤回入口', () => {
  assert.equal(canRecallMessage(message(1), '1', now), true);
  assert.equal(canRecallMessage(message(1, { status: 'READ' }), 1, now), true);
  assert.equal(canRecallMessage(message(1, { createdAt: '2026-11-04T11:59:00.001' }), 1, now.getTime()), true);
  assert.equal(canRecallMessage(message(1, { createdAt: '2026-11-04T11:59:00' }), 1, now), false);
  for (const row of [
    message(1, { senderId: 2 }), message(1, { isRecalled: true }), message(1, { createdAt: '2026-11-04T12:00:01' }),
    message(1, { createdAt: '2026-02-29T11:59:30' }), message(0), null,
  ]) assert.equal(canRecallMessage(row, 1, now), false);
  for (const viewer of [null, '01', 0, -1, true]) assert.equal(canRecallMessage(message(1), viewer, now), false);
  assert.equal(canRecallMessage(message(1), 1, new Date(NaN)), false);
});

test('回执候选仅包含本会话本人旧未读消息，100条上限且轮转不饿死后续消息',()=>{
  const rows=Array.from({length:250},(_,i)=>message(i+1,{conversationId:10}));
  rows.push(message(301,{conversationId:11}),message(302,{conversationId:10,senderId:2}),message(303,{conversationId:10,status:'READ'}),message(304,{conversationId:10,isRecalled:true}));
  const latest=Array.from({length:50},(_,i)=>String(201+i));
  const first=chatReceiptBatch(rows,1,10,latest);const next=chatReceiptBatch(rows,1,10,latest,first.at(-1));
  assert.deepEqual(first,Array.from({length:100},(_,i)=>String(i+1)));assert.deepEqual(next,Array.from({length:100},(_,i)=>String(i+101)));
});
test('批量回执只能修改已请求的本人消息实际状态，不插消息、不覆盖正文、不跨会话',()=>{
  const rows=[message(1,{conversationId:10}),message(2,{conversationId:10,senderId:2}),message(3,{conversationId:10,status:'READ',readAt:'2026-11-04T12:00:00'})];
  const result=mergeChatReceipts(rows,[{messageId:1,conversationId:10,status:'READ',readAt:'2026-11-04T12:01:00',content:'伪正文'},{messageId:2,conversationId:10,status:'READ'},{messageId:3,conversationId:10,status:'UNREAD'},{messageId:4,conversationId:10,status:'READ'},{messageId:1,conversationId:11,status:'UNREAD'}],1,10,['1','2','3','4']);
  assert.equal(result.length,3);assert.equal(result[0].content,'消息 1');assert.equal(result[0].status,'READ');assert.equal(result[0].readAt,'2026-11-04T12:01:00');assert.equal(result[1].status,'UNREAD');assert.equal(result[2].status,'READ');assert.equal(result[2].readAt,'2026-11-04T12:00:00');
});
