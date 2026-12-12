import test from 'node:test';
import assert from 'node:assert/strict';
import {tradeTime} from '../src/lib/trade-time.mjs';
test('跨日截止时间按北京时间展示，保留无时区的本地时间',()=>{
 assert.equal(tradeTime('2026-12-12T16:30:00.000Z'),'2026-12-13 00:30');
 assert.equal(tradeTime('2026-12-13T00:30:00+08:00'),'2026-12-13 00:30');
 assert.equal(tradeTime('2026-12-12T16:30:00'),'2026-12-12 16:30');
 assert.equal(tradeTime(null),'待定');
});
