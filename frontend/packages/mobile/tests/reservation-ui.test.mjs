import test from 'node:test';
import assert from 'node:assert/strict';
import { reservationCaseStatus, reservationReviewRole, canRequestCaseAppeal, reservationProgress, reservationNextStep, buildReservationReview, reviewUnavailableText, reservationTone } from '../src/lib/reservation-ui.mjs';

test('取消、拒绝和过期的预约以关闭节点结束，不再显示待成交进度', () => {
  for (const status of ['CANCELLED', 'REJECTED', 'EXPIRED']) {
    const progress = reservationProgress({ status });
    assert.equal(progress.closed, true);
    assert.equal(progress.active, progress.options.length - 1);
    assert.doesNotMatch(progress.options.at(-1).title, /完成互评|双方确认/);
    assert.match(reservationNextStep({ status }), /已结束/);
  }
  assert.equal(reservationProgress({ status: 'PARTIALLY_CONFIRMED' }).active, 2);
  assert.equal(reservationProgress({ status: 'COMPLETED' }).active, 3);
});

test('对不同参与方显示真实下一步，协商和争议优先于交付', () => {
  assert.match(reservationNextStep({ status: 'AWAITING_MEETUP', viewerRole: 'SELLER', actions: ['confirm'] }), /收到款项/);
  assert.match(reservationNextStep({ status: 'AWAITING_MEETUP', viewerRole: 'BUYER', actions: ['confirm'] }), /验货/);
  assert.match(reservationNextStep({ status: 'PARTIALLY_CONFIRMED', actions: [] }), /等待对方/);
  assert.match(reservationNextStep({ status: 'PARTIALLY_CONFIRMED', buyerConfirmed: true, sellerConfirmed: true, actions: [] }), /等待交易处理/);
  assert.match(reservationNextStep({ status: 'AWAITING_MEETUP', cancelRequesterId: '1', actions: ['respondCancel'] }), /等待你处理/);
  assert.match(reservationNextStep({ status: 'COMPLETED', pendingCaseCount: 1, canReview: true }), /争议/);
  assert.equal(reservationTone({ status: 'COMPLETED', pendingCaseCount: 1 }), 'danger');
});

test('评价授权被明确关闭或已经评价时，不提示再次评价；观察期不误报已加分', () => {
  assert.doesNotMatch(reservationNextStep({ status: 'COMPLETED', canReview: false, actions: ['review'] }), /写下/);
  assert.doesNotMatch(reservationNextStep({ status: 'COMPLETED', hasReviewed: true, canReview: true }), /写下/);
  assert.match(reservationNextStep({ status: 'COMPLETED', creditStatus: 'OBSERVING' }), /当前不加分/);
  assert.match(reviewUnavailableText({ hasReviewed: true }), /双方互评或评价期结束/);
  assert.doesNotMatch(reviewUnavailableText({ canReview: false }), /窗口已结束/);
});

test('评价只提交整数星级、去重后的标签和不超过后端上限的文字', () => {
  assert.deepEqual(buildReservationReview('5', '守时， 描述真实、守时;沟通顺畅', '  物品与描述一致。  '), {
    stars: 5, tags: '守时、描述真实、沟通顺畅', content: '物品与描述一致。',
  });
  for (const stars of [0, 6, 4.5, NaN, 'bad']) assert.throws(() => buildReservationReview(stars, '', ''), /整数评分/);
  assert.equal(buildReservationReview(4, '', '字'.repeat(500)).content.length, 500);
  assert.throws(() => buildReservationReview(4, '', '字'.repeat(501)), /500/);
  assert.throws(() => buildReservationReview(4, '字'.repeat(201), ''), /200/);
});test('兼容两种后端的评价方字段，不把未知评价方冒充为卖家',()=>{
 assert.equal(reservationReviewRole({role:'BUYER'}),'BUYER');assert.equal(reservationReviewRole({reviewerRole:'BUYER'}),'BUYER');assert.equal(reservationReviewRole({reviewerId:18},{buyerId:19,sellerId:18}),'SELLER');assert.equal(reservationReviewRole({}), '');
});
test('改判优先于原裁决，待复核与已处理申诉不会再提供重复入口',()=>{
 for(const entry of [{status:'OVERTURNED',decision:'UPHELD'},{status:'DECIDED',decision:'UPHELD',appealStatus:'OVERTURNED'},{status:'OVERTURNED',decision:'UPHELD',appealResult:'OVERTURNED'}]){assert.equal(reservationCaseStatus(entry),'原裁决已撤销');assert.equal(canRequestCaseAppeal(entry),false);}
 assert.equal(reservationCaseStatus({status:'UPHELD',appealStatus:'PENDING'}),'申诉复核中');assert.equal(canRequestCaseAppeal({status:'UPHELD',appealStatus:'PENDING'}),false);assert.equal(canRequestCaseAppeal({status:'DECIDED',decision:'UPHELD'}),true);assert.equal(canRequestCaseAppeal({status:'PENDING'}),false);
});
