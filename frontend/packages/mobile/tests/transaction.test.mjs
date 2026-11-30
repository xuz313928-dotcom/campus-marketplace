import test from 'node:test';
import assert from 'node:assert/strict';
import { reservationGuidance, reservationDisputeNotice, creditMessage, canReviewReservation, canConfirmOnline, isAllowedAlipayUrl, orderNextAction, orderActionLabel, orderStatusLabel } from '../src/lib/transaction.mjs';

test('双方已确认但有未结争议时说明暂停原因', () => {
  assert.match(reservationGuidance({ status: 'PARTIALLY_CONFIRMED', buyerConfirmed: true, sellerConfirmed: true, pendingCaseCount: 1 }), /争议/);
  assert.doesNotMatch(reservationGuidance({ status: 'PARTIALLY_CONFIRMED', buyerConfirmed: true, sellerConfirmed: true, pendingCaseCount: 0 }), /另一方/);
});
test('完成与观察期入账明确分开', () => {
  assert.match(creditMessage('OBSERVING'), /尚不形成正证据/);
  assert.match(creditMessage('BLOCKED'), /暂缓/);
  assert.match(creditMessage('REWARDED'), /已记入/);
  assert.match(creditMessage('MONTHLY_LIMIT'), /不重复/);
});
test('只有完成且本人未评且未超时才可互评', () => {
  const item = { status: 'COMPLETED', canReview: true, hasReviewed: false, reviewDeadline: '2026-10-26T12:00:00' };
  const now = Date.parse('2026-10-20T12:00:00');
  assert.equal(canReviewReservation(item, now), true);
  assert.equal(canReviewReservation({ ...item, hasReviewed: true }, now), false);
  assert.equal(canReviewReservation({ ...item, status: 'PARTIALLY_CONFIRMED' }, now), false);
  assert.equal(canReviewReservation(item, Date.parse('2026-10-27T12:00:00')), false);
  assert.equal(canReviewReservation({ ...item, canReview: false, actions: ['review'] }, now), false);
});
test('未发货不可确认收货且重复确认入口隐藏', () => {
  assert.equal(canConfirmOnline({ status: 'PAID' }, true), false);
  assert.equal(canConfirmOnline({ status: 'SHIPPED' }, true), true);
  assert.equal(canConfirmOnline({ status: 'SHIPPED' }, false), false);
  assert.equal(canConfirmOnline({ status: 'DELIVERED', receiptConfirmedAt: '2026-10-20T12:00:00' }, true), false);
});
test('支付宝跳转拒绝HTTP、脚本和相似伪装域名', () => {
  assert.equal(isAllowedAlipayUrl('https://openapi-sandbox.dl.alipaydev.com/gateway.do'), true);
  assert.equal(isAllowedAlipayUrl('https://openapi.alipay.com/gateway.do'), true);
  assert.equal(isAllowedAlipayUrl('https://openapi-sandbox.dl.alipaydev.com.evil.test/gateway.do'), false);
  assert.equal(isAllowedAlipayUrl('https://alipay.com.evil.test'), false);
  assert.equal(isAllowedAlipayUrl('http://openapi.alipay.com'), false);
  assert.equal(isAllowedAlipayUrl('javascript:alert(1)'), false);
});


test('历史已评价订单仍允许服务端授权的另一方评价', () => {
  const now = Date.parse('2026-10-20T12:00:00');
  const order = { status: 'REVIEWED', canReview: true, hasReviewed: false, reviewDeadline: '2026-10-26T12:00:00' };
  assert.equal(canReviewReservation(order, now), true);
  assert.equal(canReviewReservation({ ...order, hasReviewed: true }, now), false);
  assert.equal(canReviewReservation({ ...order, canReview: false }, now), false);
  assert.equal(canReviewReservation(order, Date.parse('2026-10-27T12:00:00')), false);
  assert.match(creditMessage('BLOCKED'), /退款/);
});
test('售后争议保持交易已完成，区别于交付前暂停完成', () => {
  const item = { status: 'COMPLETED', pendingCaseCount: 2, creditStatus: 'BLOCKED' };
  assert.match(reservationDisputeNotice(item), /交易已完成/);
  assert.match(reservationDisputeNotice(item), /售后争议/);
  assert.match(reservationDisputeNotice(item), /未结算的正履约证据/);
  assert.doesNotMatch(reservationGuidance(item), /暂停完成交易/);
  assert.match(reservationDisputeNotice({ ...item, status: 'PARTIALLY_CONFIRMED' }), /暂停完成交易/);
  assert.match(reservationDisputeNotice({ ...item, status: 'REVIEWED' }), /交易已完成/);
  assert.equal(reservationDisputeNotice({ ...item, pendingCaseCount: 0 }), '');
});

test('虚拟订单按买卖双方展示交付动作，不索取地址或物流',()=>{
 for(const delivery of [{goodsType:'VIRTUAL'},{deliveryMethod:'VIRTUAL'}]){
  assert.equal(orderStatusLabel({...delivery,status:'PAID'}),'待交付');
  assert.equal(orderStatusLabel({...delivery,status:'SHIPPED'}),'待确认交付');
  assert.equal(orderActionLabel({...delivery,status:'PAID'},'seller'),'去交付');
  assert.equal(orderActionLabel({...delivery,status:'SHIPPED'},'buyer'),'确认交付');
  for(const status of ['PENDING_PAYMENT','PAID','SHIPPED','DELIVERED'])for(const role of ['buyer','seller'])assert.doesNotMatch(orderNextAction({...delivery,status},role),/收货信息|物流|发货/);
 }
});
test('实物订单保留发货流程，争议中的订单不提供交付捷径',()=>{
 assert.equal(orderStatusLabel({goodsType:'PHYSICAL',status:'PAID'}),'');
 assert.equal(orderActionLabel({goodsType:'PHYSICAL',status:'PAID'},'seller'),'去发货');
 assert.match(orderNextAction({goodsType:'PHYSICAL',status:'PAID'},'seller'),/物流/);
 assert.equal(orderActionLabel({goodsType:'VIRTUAL',status:'PAID',completionBlocked:true},'seller'),'查看详情');
});
