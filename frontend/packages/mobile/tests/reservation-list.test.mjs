import test from 'node:test';
import assert from 'node:assert/strict';
import { filters, matchesReservationFilter, reservationActionLabel, reservationNeedsAction, reservationPartyLabel, reservationPrice, reservationListNextStep } from '../src/lib/reservation-list.mjs';

const row = (status, other = {}) => ({ id: '7', status, ...other });

test('筛选项与真实预约状态分组一致，未知状态保留在全部中', () => {
  assert.deepEqual(filters.map(filter => [filter.value, filter.label]), [['all','全部'],['action','待处理'],['meetup','待见面'],['review','待评价'],['closed','已结束']]);
  assert.equal(matchesReservationFilter(row('FUTURE_STATUS'), 'all'), true);
  for (const key of ['action','meetup','review','closed','bad']) assert.equal(matchesReservationFilter(row('FUTURE_STATUS'), key), false);
  for (const value of [null, undefined, 5, [], 'record']) assert.equal(matchesReservationFilter(value, 'all'), false);
});

test('卖家接受与双方确认必须有真实服务端动作和对应进行状态', () => {
  for (const [item, label] of [[row('PENDING_SELLER',{actions:['accept']}),'处理预约'],[row('AWAITING_MEETUP',{actions:['confirm']}),'去确认'],[row('PARTIALLY_CONFIRMED',{actions:['confirm']}),'去确认']]) {
    assert.equal(reservationNeedsAction(item), true);
    assert.equal(matchesReservationFilter(item,'action'), true);
    assert.equal(reservationActionLabel(item), label);
  }
  for (const item of [row('PENDING_SELLER'),row('PARTIALLY_CONFIRMED',{actions:[]}),row('FUTURE_STATUS',{actions:['confirm']}),row('PENDING_SELLER',{actions:['confirm']})]) assert.equal(reservationNeedsAction(item), false);
});

test('取消协商优先于确认，等待对方回应不伪装成本人的待办', () => {
  const pending = row('AWAITING_MEETUP',{cancelRequesterId:'2',actions:['confirm','respondCancel']});
  assert.equal(reservationActionLabel(pending),'处理取消');
  assert.equal(reservationNeedsAction(pending),true);
  assert.equal(matchesReservationFilter(pending,'meetup'),false);
  const waiting = row('AWAITING_MEETUP',{cancelRequesterId:'1',actions:['confirm']});
  assert.equal(reservationNeedsAction(waiting),false);
  assert.equal(reservationActionLabel(waiting),'查看详情');
});

test('未决争议只展示处理进展，不提示确认、评价或用户待办', () => {
  for(const status of ['AWAITING_MEETUP','PARTIALLY_CONFIRMED','COMPLETED','EXPIRED']) {
    const item=row(status,{pendingCaseCount:1,actions:['confirm','accept','review'],canReview:true});
    assert.equal(reservationActionLabel(item),'处理进展');
    assert.equal(reservationNeedsAction(item),false);
    for(const filter of ['action','meetup','review']) assert.equal(matchesReservationFilter(item,filter),false);
  }
});

test('待见面仅来自真实进行态，不根据预约日期改变状态', () => {
  for (const status of ['AWAITING_MEETUP','PARTIALLY_CONFIRMED']) {
    assert.equal(matchesReservationFilter(row(status,{meetupTime:'2000-01-01T10:00:00'}),'meetup'),true);
    assert.equal(matchesReservationFilter(row(status,{cancelRequesterId:'1'}),'meetup'),false);
    assert.equal(matchesReservationFilter(row(status,{pendingCaseCount:2}),'meetup'),false);
  }
  assert.equal(matchesReservationFilter(row('PENDING_SELLER'),'meetup'),false);
  assert.equal(matchesReservationFilter(row('EXPIRED',{meetupTime:'2099-01-01T10:00:00'}),'meetup'),false);
});

test('评价依赖已完成和授权，显式不可评或已评覆盖残留review动作', () => {
  for (const status of ['COMPLETED','REVIEWED']) {
    for (const permission of [{canReview:true},{actions:['review']}]) {
      const item=row(status,permission);
      assert.equal(reservationActionLabel(item),'去评价');
      assert.equal(reservationNeedsAction(item),true);
      assert.equal(matchesReservationFilter(item,'review'),true);
      assert.equal(matchesReservationFilter(item,'closed'),true);
    }
    for(const permission of [{canReview:false,actions:['review']},{canReview:true,hasReviewed:true},{actions:[]}]) {
      const item=row(status,permission);
      assert.equal(reservationActionLabel(item),'查看详情');
      assert.equal(matchesReservationFilter(item,'review'),false);
    }
  }
  assert.equal(matchesReservationFilter(row('AWAITING_MEETUP',{canReview:true,actions:['review']}),'review'),false);
});

test('取消拒绝过期一律展示记录，异常动作不能重新激活交易', () => {
  for(const status of ['CANCELLED','REJECTED','EXPIRED']) {
    const item=row(status,{actions:['accept','confirm','respondCancel','review'],canReview:true});
    assert.equal(reservationActionLabel(item),'查看记录');
    assert.equal(reservationNeedsAction(item),false);
    assert.equal(matchesReservationFilter(item,'closed'),true);
    assert.equal(matchesReservationFilter(item,'action'),false);
  }
});

test('非数组动作和伪造includes方法不被当作可执行权限', () => {
  for(const actions of [null,undefined,'confirm',{includes:()=>true},42,[null,42,{}]]) {
    const item=row('AWAITING_MEETUP',{actions});
    assert.doesNotThrow(()=>reservationActionLabel(item));
    assert.equal(reservationNeedsAction(item),false);
    assert.equal(reservationActionLabel(item),'查看详情');
  }
  assert.equal(reservationActionLabel(row('UNKNOWN',{actions:['accept']})),'查看预约');
});

test('交易身份严格使用viewerRole，未知角色不冒充买家或卖家', () => {
  assert.equal(reservationPartyLabel({viewerRole:'BUYER'}),'我买入的');
  assert.equal(reservationPartyLabel({viewerRole:'SELLER'}),'我卖出的');
  for(const item of [null,{}, {viewerRole:'ADMIN'}, {viewerRole:'buyer'}]) assert.equal(reservationPartyLabel(item),'预约记录');
});

test('约定金额使用真实数值，零元有效，缺失和非法值不显示成零', () => {
  for(const [value, expected] of [[480,'480.00'],['12.34','12.34'],[0,'0.00'],['0.00','0.00'],[' 65.5 ','65.50']]) assert.equal(reservationPrice({price:value}),expected);
  for(const value of [null,undefined,'','   ',false,true,[],{},-1,'-1','not-a-price',NaN,Infinity,'1e309']) assert.equal(reservationPrice({price:value}),null);
  assert.equal(reservationPrice(null),null);
});

test('展示助手不修改真实预约字段或动作', () => {
  const item=row('PARTIALLY_CONFIRMED',{actions:['confirm'],price:'12.34',viewerRole:'SELLER'});
  const before=structuredClone(item);
  for(const filter of filters) matchesReservationFilter(item,filter.value);
  reservationActionLabel(item);reservationNeedsAction(item);reservationPartyLabel(item);reservationPrice(item);
  assert.deepEqual(item,before);
});
test('列表下一步对非数组动作安全降级，不因异常返回导致整页报错', () => {
  for(const actions of [{}, {includes:()=>true}, 'confirm', null, 42]) {
    const item=row('AWAITING_MEETUP',{actions});
    assert.doesNotThrow(()=>reservationListNextStep(item));
    assert.equal(reservationListNextStep(item),'查看预约和交付进度');
  }
});

test('未知状态和已评价记录的残留动作不能产生确认或再次评价指引', () => {
  assert.equal(reservationListNextStep(row('UNKNOWN',{actions:['confirm']})),'查看预约和交付进度');
  assert.equal(reservationListNextStep(row('COMPLETED',{hasReviewed:true,canReview:true,actions:['confirm','review']})),'查看评价与信用结果');
  assert.equal(reservationListNextStep(row('COMPLETED',{canReview:'invalid',actions:[]})),'查看评价与信用结果');
  assert.equal(reservationListNextStep(null),'查看预约和交付进度');
});

test('安全列表指引保留真实争议、取消协商、观察期及合法评价提示', () => {
  assert.match(reservationListNextStep(row('PARTIALLY_CONFIRMED',{pendingCaseCount:1,actions:{}})),/争议处理中/);
  assert.match(reservationListNextStep(row('AWAITING_MEETUP',{cancelRequesterId:'1',actions:{}})),/等待对方处理/);
  assert.match(reservationListNextStep(row('AWAITING_MEETUP',{cancelRequesterId:'2',actions:['respondCancel','confirm']})),/等待你处理/);
  assert.match(reservationListNextStep(row('COMPLETED',{hasReviewed:true,creditStatus:'OBSERVING',actions:['confirm']})),/当前不加分/);
  assert.match(reservationListNextStep(row('COMPLETED',{canReview:true,actions:['confirm']})),/写下你的评价/);
  assert.match(reservationListNextStep(row('EXPIRED',{actions:['confirm']})),/预约已结束/);
  assert.match(reservationListNextStep(row('AWAITING_MEETUP',{viewerRole:'SELLER',actions:['confirm']})),/收到款项后/);
});