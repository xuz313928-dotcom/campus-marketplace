import test from 'node:test';
import assert from 'node:assert/strict';
import { messageTime, messagePreview, unreadCount, positiveId, conversationName, matchesConversation } from '../src/lib/message-inbox.mjs';

const today = new Date(2026, 9, 27, 12, 30);

test('消息时间按真实日期显示今天、昨天、本年及往年', () => {
  assert.equal(messageTime('2026-10-27T09:05:12.123456', today), '09:05');
  assert.equal(messageTime('2026-10-26 23:59:59', today), '昨天 23:59');
  assert.equal(messageTime('2026-09-02T11:10', today), '09-02');
  assert.equal(messageTime('2025-12-31T11:10:00', today), '2025-12-31');
  assert.equal(messageTime('2025-12-31T23:59:59', new Date(2026, 0, 1, 1)), '昨天 23:59');
});

test('未来消息显示实际日期或时间，不伪装为刚刚收到', () => {
  assert.equal(messageTime('2026-10-27T23:30:00', today), '23:30');
  assert.equal(messageTime('2026-10-28T10:00:00', today), '10-28');
  assert.equal(messageTime('2027-01-02T10:00:00', today), '2027-01-02');
});

test('日期验证包含闰年、无效日期与缺失值，不补造当前时间', () => {
  for (const value of [null, undefined, '', ' ', true, 0, [], {}, '2026-02-29T12:00:00', '2026-04-31T12:00:00', '2026-13-01T12:00:00', '2026-10-27T24:00:00', '2026-10-27T12:60:00', '2026-10-27T12:00:60', '2026-10-27', '0000-01-01T00:00:00', '1900-02-29T12:00:00']) {
    assert.equal(messageTime(value, today), '', String(value));
  }
  assert.equal(messageTime('2024-02-29T12:00:00', today), '2024-02-29');
  assert.equal(messageTime('2000-02-29T12:00:00', today), '2000-02-29');
  assert.equal(messageTime('2026-10-27T12:00:00', new Date('invalid')), '2026-10-27');
});

test('摘要保留真实文字、撤回与图片状态，只压缩空白', () => {
  assert.equal(messagePreview({lastMessageContent:'  明天下午\n 在校门口\t见  '}), '明天下午 在校门口 见');
  assert.equal(messagePreview({lastMessageContent:'/uploads/message/example.png'}), '[图片]');
  assert.equal(messagePreview({lastMessageContent:'/api/uploads/message/example.png'}), '[图片]');
  assert.equal(messagePreview({lastMessageContent:'[消息已撤回]'}), '[消息已撤回]');
  assert.equal(messagePreview({lastMessageContent:'可以发 /uploads/ 的图片吗'}), '可以发 /uploads/ 的图片吗');
  assert.equal(messagePreview({lastMessageContent:'<img src=x onerror=alert(1)>'}), '<img src=x onerror=alert(1)>');
  for (const entry of [null, {}, {lastMessageContent:'\n '}, {lastMessageContent:123}]) assert.equal(messagePreview(entry), '暂无消息，点击开始聊天');
});

test('未读数只接受可信非负整数，不将异常值制造为红点', () => {
  for (const [value, expected] of [[0,0],[12,12],['12',12],['0012',12],['0',0]]) assert.equal(unreadCount(value), expected);
  for (const value of [null, undefined, true, false, [], {}, -1, 1.2, NaN, Infinity, Number.MAX_SAFE_INTEGER+1, '1e2', '1.2', '-1', ' 2 ', '+2', '9007199254740992']) assert.equal(unreadCount(value), 0);
});

test('会话 ID 拒绝非法与不精确数值，保留大整数字符串', () => {
  assert.equal(positiveId(12), '12');
  assert.equal(positiveId('9223372036854775807'), '9223372036854775807');
  for (const value of [null, undefined, 0, -1, 1.5, true, [], {}, Number.MAX_SAFE_INTEGER+1, '0', '01', '1&name=x', ' 1 ', '1e2', '+1']) assert.equal(positiveId(value), '');
});

test('名称和筛选均依赖当前会话字段，未读与搜索条件同时生效', () => {
  const entry = {otherUsername:'  Alice 同学 ',lastMessageContent:'明天下午\n图书馆见',unreadCount:'2'};
  assert.equal(conversationName(entry), 'Alice 同学');
  for (const value of [null, {}, {otherUsername:'  '}, {otherUsername:123}]) assert.equal(conversationName(value), '校园同学');
  assert.equal(matchesConversation(entry, 'alice', true), true);
  assert.equal(matchesConversation(entry, '图书馆', true), true);
  assert.equal(matchesConversation(entry, '明天下午 图书馆', false), true);
  assert.equal(matchesConversation(entry, '小明', false), false);
  assert.equal(matchesConversation({...entry,unreadCount:0}, 'alice', true), false);
  assert.equal(matchesConversation(entry, '   ', true), true);
  assert.equal(matchesConversation({}, '暂无消息', false), false);
  assert.equal(matchesConversation(null, '', false), false);
  assert.deepEqual(entry, {otherUsername:'  Alice 同学 ',lastMessageContent:'明天下午\n图书馆见',unreadCount:'2'});
});
