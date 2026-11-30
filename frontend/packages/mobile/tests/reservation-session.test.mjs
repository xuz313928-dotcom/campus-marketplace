import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as vue from 'vue';
import * as transaction from '../src/lib/transaction.mjs';
import * as reservationUi from '../src/lib/reservation-ui.mjs';
import * as meetupLocationHelpers from '../src/lib/meetup-location.mjs';
import { pageAccount, createPageSession } from '../src/lib/page-session.mjs';
import { createSessionRequest } from '../src/lib/session-request.mjs';

const source = readFileSync(new URL('../src/pages/reservations/detail.vue', import.meta.url), 'utf8')
  .match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm, '');
const ok = data => ({ statusCode: 200, data: { code: 200, data } });

test('实际预约评价遇到续期断网保留输入，恢复后只写入一次评价', async () => {
  const auth = vue.reactive({ accessToken: 'initial', user: { id: 'buyer' } });
  let version = 1, offline = true, reviews = 0;
  const trade = { id: 3, status: 'COMPLETED', viewerRole: 'BUYER', canReview: true, hasReviewed: false, actions: ['review'] };
  const request = createSessionRequest({
    getSession: () => ({ version, accessToken: auth.accessToken, refreshToken: 'refresh' }),
    clearSession: () => { version++; auth.accessToken = ''; },
    saveRefreshedAuth: data => { auth.accessToken = data.accessToken; },
    transport: async (path, method, data, token) => {
      if (path === '/auth/refresh') {
        if (offline) throw new Error('网络连接失败');
        return ok({ accessToken: 'renewed' });
      }
      if (token === 'initial') return { statusCode: 401, data: { code: 401 } };
      if (method === 'POST') {
        reviews++;
        assert.equal(data.content, '当面验货，沟通顺畅');
        return ok({ ...trade, hasReviewed: true, canReview: false, actions: [] });
      }
      return ok(trade);
    },
  });
  const hooks = {}, notices = [], scope = vue.effectScope();
  const dependencies = {
    ref: vue.ref, computed: vue.computed, watch: vue.watch, ...reservationUi, ...meetupLocationHelpers, reservationGuidance: transaction.reservationGuidance, reservationDisputeNotice: transaction.reservationDisputeNotice, canReviewReservation: transaction.canReviewReservation, describeCredit: transaction.creditMessage,
    auth, request, pageAccount, createPageSession, requireAuth: () => !!auth.accessToken,
    confirm: async () => true, notify: value => notices.push(value), uploadImages: async () => [],
    go: () => {}, money: String, time: String, statusText: String,
    onLoad: fn => { hooks.load = fn; }, onShow: () => {}, onHide: () => {}, onBeforeUnmount: fn => { hooks.unmount = fn; },
  };
  const p = scope.run(() => new Function(...Object.keys(dependencies), source + ';return {item,content,tags,stars,review,load,busy,actionError};')(...Object.values(dependencies)));
  try {
    hooks.load({ id: '3' });
    p.item.value = trade;
    p.content.value = '当面验货，沟通顺畅';
    p.tags.value = '沟通顺畅';
    p.stars.value = 4;
    await p.review();
    assert.equal(auth.accessToken, 'initial');
    assert.equal(p.content.value, '当面验货，沟通顺畅');
    assert.equal(p.tags.value, '沟通顺畅');
    assert.equal(p.stars.value, 4);
    assert.equal(p.busy.value, false);
    assert.equal(reviews, 0);
    assert.match(p.actionError.value, /网络/);
    offline = false;
    await p.load();
    await p.review();
    assert.equal(reviews, 1);
    assert.equal(p.content.value, '');
    assert.equal(p.item.value.hasReviewed, true);
    assert.ok(notices.includes('评价已提交，按互评规则公开'));
  } finally { hooks.unmount(); scope.stop(); }
});

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function reservationPage(options = {}) {
  const auth = options.auth || vue.reactive({ accessToken: 'session', user: { id: 'seller' } });
  const hooks = {}, notices = [], scope = vue.effectScope();
  const dependencies = {
    ref: vue.ref, computed: vue.computed, watch: vue.watch,
    ...reservationUi, ...meetupLocationHelpers,
    reservationGuidance: transaction.reservationGuidance,
    reservationDisputeNotice: transaction.reservationDisputeNotice,
    canReviewReservation: value => transaction.canReviewReservation(value, options.now ? options.now() : Date.now()),
    describeCredit: transaction.creditMessage,
    auth, request: options.request || (async () => options.item), pageAccount, createPageSession,
    requireAuth: () => !!auth.accessToken,
    confirm: options.confirm || (async () => true), notify: value => notices.push(value),
    uploadImages: options.uploadImages || (async () => []),
    navigateToMeetup: options.navigateToMeetup || meetupLocationHelpers.navigateToMeetup,
    uni: options.uni || { setClipboardData: value => value.success({}) },
    go: () => {}, money: String, time: String, statusText: String,
    onLoad: fn => { hooks.load = fn; }, onShow: fn => { hooks.show = fn; },
    onHide: fn => { hooks.hide = fn; }, onBeforeUnmount: fn => { hooks.unmount = fn; },
  };
  const p = scope.run(() => new Function(...Object.keys(dependencies), source + ';return {item,content,tags,stars,review,load,busy,operation,loading,error,actionError,actionArea,reason,evidence,tradeAction,showTradeBar,hasTradeAction,needsSync,editingField,focusField,blurField,caseOpen,casesOpen,cancelOpen,appealId,toggleCases,toggleCancel,toggleCaseForm,openAppeal,acceptReservation,cancelReservation,confirmDelivery,addEvidence,navigateMeetup,copyMeetupPlace,hasNavigation,locationText,locationAction,locationBusy,locationError};')(...Object.values(dependencies)));
  hooks.load({ id: '3' });
  p.item.value = options.item;
  return { p, hooks, notices, auth, close: () => { hooks.unmount(); scope.stop(); } };
}

const pendingSeller = { id: '3', status: 'PENDING_SELLER', viewerRole: 'SELLER', meetupTime: '2026-10-27T10:00:00', meetupPlace: '图书馆', actions: ['accept', 'reject'] };

test('固定操作栏只展示服务端允许的当前下一步，等待与终态不留空栏', () => {
  const page = reservationPage({ item: pendingSeller });
  try {
    assert.equal(page.p.tradeAction.value, 'accept');
    assert.equal(page.p.showTradeBar.value, true);
    page.p.item.value = { ...pendingSeller, viewerRole: 'BUYER', actions: ['cancel'] };
    assert.equal(page.p.showTradeBar.value, false);
    page.p.item.value = { ...pendingSeller, status: 'AWAITING_MEETUP', actions: ['confirm', 'requestCancel'] };
    assert.equal(page.p.tradeAction.value, 'confirm');
    page.p.item.value = { ...pendingSeller, status: 'AWAITING_MEETUP', actions: ['respondCancel'] };
    assert.equal(page.p.tradeAction.value, 'respondCancel');
    page.p.loading.value = true;
    assert.equal(page.p.showTradeBar.value, false);
    page.p.loading.value = false;
    page.p.error.value = '状态同步失败';
    assert.equal(page.p.showTradeBar.value, false);
    page.p.error.value = '';
    page.p.item.value = { ...pendingSeller, status: 'COMPLETED', actions: ['review'] };
    assert.equal(page.p.showTradeBar.value, false);
    page.p.item.value = { ...pendingSeller, status: 'CANCELLED', actions: [] };
    assert.equal(page.p.showTradeBar.value, false);
  } finally { page.close(); }
});

test('接受预约在确认框等待期间防重复提交，取消确认不发送请求', async () => {
  const decision = deferred();
  let prompts = 0, writes = 0;
  const page = reservationPage({ item: pendingSeller, confirm: () => { prompts++; return decision.promise; }, request: async () => { writes++; return pendingSeller; } });
  try {
    const first = page.p.acceptReservation();
    await page.p.acceptReservation();
    assert.equal(prompts, 1);
    assert.equal(page.p.busy.value, true);
    decision.resolve(false);
    await first;
    assert.equal(writes, 0);
    assert.equal(page.p.busy.value, false);
  } finally { page.close(); }
});

test('离开页面使旧确认框失效，旧结果不能提交或清除返回后的新操作', async () => {
  const firstDecision = deferred(), secondDecision = deferred();
  let prompts = 0, writes = 0;
  const accepted = { ...pendingSeller, status: 'AWAITING_MEETUP', actions: ['confirm', 'requestCancel'] };
  const page = reservationPage({
    item: pendingSeller,
    confirm: () => ++prompts === 1 ? firstDecision.promise : secondDecision.promise,
    request: async (path, method) => { if (method === 'POST') { writes++; return accepted; } return pendingSeller; },
  });
  try {
    const oldOperation = page.p.acceptReservation();
    page.hooks.hide();
    assert.equal(page.p.busy.value, false);
    await page.p.load();
    const newOperation = page.p.acceptReservation();
    firstDecision.resolve(true);
    await oldOperation;
    assert.equal(writes, 0);
    assert.equal(page.p.busy.value, true);
    secondDecision.resolve(true);
    await newOperation;
    assert.equal(writes, 1);
    assert.equal(page.p.item.value.status, 'AWAITING_MEETUP');
    assert.equal(page.p.busy.value, false);
  } finally { page.close(); }
});

test('图片选择器临时隐藏页面时仍保留真实上传结果', async () => {
  const upload = deferred();
  const page = reservationPage({ item: pendingSeller, uploadImages: () => upload.promise });
  try {
    const operation = page.p.addEvidence();
    page.hooks.hide();
    assert.equal(page.p.busy.value, true);
    upload.resolve(['/uploads/evidence-one.jpg']);
    await operation;
    assert.deepEqual([...page.p.evidence.value], ['/uploads/evidence-one.jpg']);
    assert.equal(page.p.busy.value, false);
  } finally { page.close(); }
});

test('业务错误包含 cancel 字样时仍可见且保留取消原因', async () => {
  let writes = 0, reloads = 0;
  const trade = { ...pendingSeller, viewerRole: 'BUYER', actions: ['cancel'] };
  const page = reservationPage({ item: trade, request: async (path, method) => {
    if (method === 'POST') { writes++; throw new Error('cancel request failed'); }
    reloads++; return trade;
  } });
  try {
    page.p.reason.value = '临时有课';
    await page.p.cancelReservation();
    assert.equal(writes, 1);
    assert.equal(reloads, 1);
    assert.equal(page.p.actionError.value, 'cancel request failed');
    assert.equal(page.p.actionArea.value, 'trade');
    assert.equal(page.p.reason.value, '临时有课');
    assert.equal(page.p.busy.value, false);
    assert.ok(page.notices.includes('cancel request failed'));
  } finally { page.close(); }
});

test('主动取消选图不误报失败，仍可重新上传', async () => {
  let attempts = 0;
  const page = reservationPage({ item: pendingSeller, uploadImages: async () => {
    if (++attempts === 1) throw { errMsg: 'chooseImage:fail cancel' };
    return ['/uploads/evidence-two.jpg'];
  } });
  try {
    await page.p.addEvidence();
    assert.equal(page.p.actionError.value, '');
    assert.equal(page.p.busy.value, false);
    assert.equal(page.notices.length, 0);
    await page.p.addEvidence();
    assert.deepEqual([...page.p.evidence.value], ['/uploads/evidence-two.jpg']);
  } finally { page.close(); }
});

test('账号切换丢弃待完成的预约确认响应和旧表单', async () => {
  const response = deferred();
  const trade = { ...pendingSeller, status: 'AWAITING_MEETUP', actions: ['confirm'] };
  const page = reservationPage({ item: trade, request: () => response.promise });
  try {
    page.p.content.value = '旧账号评价草稿';
    const operation = page.p.confirmDelivery();
    await Promise.resolve();
    page.auth.user = { id: 'another-student' };
    response.resolve({ ...trade, status: 'PARTIALLY_CONFIRMED', sellerConfirmed: true });
    await operation;
    assert.equal(page.p.item.value, null);
    assert.equal(page.p.content.value, '');
    assert.equal(page.p.busy.value, false);
    assert.equal(page.notices.length, 0);
  } finally { page.close(); }
});

const locatedTrade={...pendingSeller,meetupAddress:'测试校区图书馆南门',meetupLatitude:31.2304,meetupLongitude:121.4737,meetupCoordinateSystem:'GCJ02'};

test('带有效坐标的预约只打开一次导航，保留真实目的地',async()=>{
 const wait=deferred(),destinations=[];
 const page=reservationPage({item:locatedTrade,navigateToMeetup:async value=>{destinations.push(value);return wait.promise;}});
 try{
  assert.equal(page.p.hasNavigation.value,true);const first=page.p.navigateMeetup();await page.p.navigateMeetup();
  assert.equal(destinations.length,1);assert.equal(destinations[0].meetupLatitude,locatedTrade.meetupLatitude);assert.equal(destinations[0].meetupAddress,locatedTrade.meetupAddress);assert.equal(page.p.locationBusy.value,true);
  wait.resolve();await first;assert.equal(page.p.locationBusy.value,false);assert.equal(page.p.locationError.value,'');
 }finally{page.close();}
});

test('旧预约没有坐标不提供导航，复制真实地点和地址供手动搜索',async()=>{
 const copied=[];let navigation=0;
 const page=reservationPage({item:{...pendingSeller,meetupAddress:'测试校园图书馆正门'},navigateToMeetup:async()=>{navigation++;},uni:{setClipboardData:value=>{copied.push(value.data);value.success({});}}});
 try{
  assert.equal(page.p.hasNavigation.value,false);await page.p.navigateMeetup();assert.equal(navigation,0);
  await page.p.copyMeetupPlace();assert.deepEqual(copied,['图书馆\n测试校园图书馆正门']);assert.equal(page.p.locationBusy.value,false);assert.ok(page.notices.some(value=>value.includes('地点已复制')));
 }finally{page.close();}
});

test('导航失败保留预约页面并提供可理解错误，重试清除旧提示',async()=>{
 let attempts=0;
 const page=reservationPage({item:locatedTrade,navigateToMeetup:async()=>{if(++attempts===1)throw Error('暂时无法打开地图，请重试或复制地点到地图中搜索。');}});
 try{
  await page.p.navigateMeetup();assert.equal(page.p.item.value.id,locatedTrade.id);assert.match(page.p.locationError.value,/复制地点/);assert.equal(page.p.locationBusy.value,false);
  await page.p.navigateMeetup();assert.equal(attempts,2);assert.equal(page.p.locationError.value,'');assert.equal(page.p.item.value.meetupPlace,locatedTrade.meetupPlace);
 }finally{page.close();}
});

test('离页返回后旧导航失败不覆盖新导航状态',async()=>{
 const old=deferred(),current=deferred();let attempts=0;
 const page=reservationPage({item:locatedTrade,navigateToMeetup:()=>++attempts===1?old.promise:current.promise});
 try{
  const previous=page.p.navigateMeetup();page.hooks.hide();await page.p.load();const active=page.p.navigateMeetup();
  old.reject(Error('旧导航失败'));await previous;assert.equal(page.p.locationBusy.value,true);assert.equal(page.p.locationError.value,'');assert.equal(page.notices.length,0);
  current.resolve();await active;assert.equal(page.p.locationBusy.value,false);
 }finally{page.close();}
});

test('换账号丢弃旧导航失败和复制回执，不将旧地点提示带入新账号',async()=>{
 for(const action of ['navigate','copy']){
  const wait=deferred();let clipboard;
  const page=reservationPage({item:locatedTrade,navigateToMeetup:()=>wait.promise,uni:{setClipboardData:value=>{clipboard=value;}}});
  try{
   const job=action==='navigate'?page.p.navigateMeetup():page.p.copyMeetupPlace();page.auth.user={id:'another-user'};
   if(action==='navigate')wait.reject(Error('旧地图结果'));else clipboard.success({});
   await job;assert.equal(page.p.item.value,null);assert.equal(page.p.locationError.value,'');assert.equal(page.p.locationBusy.value,false);assert.equal(page.notices.length,0);
  }finally{page.close();}
 }
});



test('编辑预约原因或争议文字时隐藏交付栏，旧输入框失焦不会打断新的编辑', () => {
  const page = reservationPage({ item: pendingSeller });
  try {
    assert.equal(page.p.showTradeBar.value, true);
    page.p.focusField('reason');
    assert.equal(page.p.hasTradeAction.value, true);
    assert.equal(page.p.showTradeBar.value, false);
    page.p.focusField('caseDescription');
    page.p.blurField('reason');
    assert.equal(page.p.showTradeBar.value, false);
    page.p.blurField('caseDescription');
    assert.equal(page.p.showTradeBar.value, true);
    page.p.focusField('reason');
    page.hooks.hide();
    assert.equal(page.p.editingField.value, '');
    page.p.focusField('reason');
    page.auth.user = { id: 'new-account' };
    assert.equal(page.p.editingField.value, '');
    assert.equal(page.p.showTradeBar.value, false);
  } finally { page.close(); }
});


test('收起正在输入的争议区域不依赖原生blur，立即恢复交易操作栏', () => {
  const page = reservationPage({ item: pendingSeller });
  try {
    page.p.cancelOpen.value = true;page.p.focusField('reason');page.p.toggleCancel();
    assert.equal(page.p.cancelOpen.value,false);assert.equal(page.p.editingField.value,'');
    page.p.caseOpen.value = true;page.p.focusField('caseDescription');page.p.toggleCaseForm();
    assert.equal(page.p.caseOpen.value,false);assert.equal(page.p.editingField.value,'');
    page.p.casesOpen.value = true;page.p.caseOpen.value = true;
    page.p.focusField('caseDescription');page.p.toggleCases();
    assert.equal(page.p.caseOpen.value, false);assert.equal(page.p.casesOpen.value, false);
    assert.equal(page.p.editingField.value, '');assert.equal(page.p.showTradeBar.value, true);
    page.p.casesOpen.value = true;page.p.appealId.value = 'case-1';page.p.focusField('appealReason');
    page.p.openAppeal('case-1');assert.equal(page.p.editingField.value, '');assert.equal(page.p.showTradeBar.value, true);
  } finally { page.close(); }
});


test('预约写入离页后保持在途锁，返回真实核对后才恢复操作且不弹旧提示', async () => {
  for (const returnBeforeResponse of [true, false]) {
    const response=deferred(),started=deferred();let latest=pendingSeller,writes=0,reads=0;
    const accepted={...pendingSeller,status:'AWAITING_MEETUP',actions:['confirm','requestCancel']};
    const page=reservationPage({item:pendingSeller,request:async(path,method)=>{
      if(method==='POST'){writes++;started.resolve();return response.promise;}reads++;return latest;
    }});
    try {
      const job=page.p.acceptReservation();await started.promise;page.hooks.hide();
      assert.equal(page.p.busy.value,true);assert.equal(page.p.needsSync.value,true);
      await page.p.acceptReservation();assert.equal(writes,1);
      if(returnBeforeResponse)await page.hooks.show();
      latest=accepted;response.resolve(accepted);await job;
      if(!returnBeforeResponse){
        assert.equal(page.p.item.value.status,'PENDING_SELLER');assert.equal(page.p.busy.value,true);
        await page.hooks.show();
      }
      assert.equal(reads,1);assert.equal(page.p.item.value.status,'AWAITING_MEETUP');assert.equal(page.notices.length,0);
      assert.equal(page.p.busy.value,false);assert.equal(page.p.needsSync.value,false);
    }finally{page.close();}
  }
});

test('预约评价在确认弹窗等待到截止后停止提交并保留评分和草稿', async () => {
  let now=Date.now(),writes=0;const deadline=now+1000,modal=deferred();
  const trade={id:'3',status:'COMPLETED',viewerRole:'BUYER',actions:['review'],hasReviewed:false,canReview:true,reviewDeadline:new Date(deadline).toISOString()};
  const page=reservationPage({item:trade,now:()=>now,confirm:()=>modal.promise,request:async(path,method)=>{
    if(method==='POST')writes++;return {...trade,canReview:now<=deadline};
  }});
  try {
    page.p.stars.value=4;page.p.content.value='尚未提交的交易体验';page.p.tags.value='沟通顺畅';
    const job=page.p.review();now=deadline+1;modal.resolve(true);await job;
    assert.equal(writes,0);assert.match(page.p.actionError.value,/评价窗口已结束/);
    assert.equal(page.p.stars.value,4);assert.equal(page.p.content.value,'尚未提交的交易体验');assert.equal(page.p.tags.value,'沟通顺畅');
  }finally{page.close();}
});


test('预约刷新已清空内容后的迟到按钮事件不抛错也不发送请求', async () => {
  let writes=0;const page=reservationPage({item:pendingSeller,request:async()=>{writes++;return pendingSeller;}});
  try {
    page.p.item.value=null;await page.p.acceptReservation();await page.p.confirmDelivery();
    assert.equal(writes,0);assert.equal(page.p.busy.value,false);
  }finally{page.close();}
});
