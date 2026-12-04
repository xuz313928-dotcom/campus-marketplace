import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as vue from 'vue';
import * as creditHelpers from '../src/lib/credit.mjs';
import { createPageSession, pageAccount } from '../src/lib/page-session.mjs';
import { pageInfo, mergeRows } from '../src/lib/paged-list.mjs';
import { loadCreditSnapshot, loadMoreObservations, observationHasMore, observationCoverage, creditNumber, creditGrade, observationDescription } from '../src/lib/credit.mjs';

test('观察期请求失败不会被当作没有记录，也不会污染成功的信用流水', async () => {
  const result = await loadCreditSnapshot(async path => {
    if (path === '/credit/my') return { creditScore: 80 };
    if (path.startsWith('/credit/history')) return { content: [{ id: '9007199254740993', changeValue: 1 }] };
    if (path === '/meetups') throw new Error('预约读取失败');
    return { content: [] };
  });
  assert.equal(result.account.data.creditScore, 80);
  assert.equal(result.history.error, '');
  assert.equal(result.history.data.length, 1);
  assert.equal(result.observing.error, '预约读取失败');
  assert.deepEqual(result.observing.data, []);
});

test('历史流水失败时仍展示真实待结算交易，线上订单去重且保留字符串编号', async () => {
  const id = '9007199254740993';
  const online = { orderNo: 'O202610190001', goodsTitle: '教材', creditInfo: { creditStatus: 'BLOCKED' } };
  const result = await loadCreditSnapshot(async path => {
    if (path === '/credit/my') return { creditScore: 80 };
    if (path.startsWith('/credit/history')) throw new Error('流水读取失败');
    if (path === '/meetups') return [{ id, title: '台灯', creditStatus: 'OBSERVING' }, { id: '2', creditStatus: 'REWARDED' }];
    return { content: [online] };
  });
  assert.equal(result.history.error, '流水读取失败');
  assert.equal(result.observing.error, '');
  assert.equal(result.observing.data.length, 2);
  assert.equal(result.observing.data[0].path, '/pages/reservations/detail?id=' + id);
  assert.equal(result.observing.data[1].creditStatus, 'BLOCKED');
});

test('账户失败不会隐藏已读取的流水，部分观察期失败仍保留其他真实交易', async () => {
  const result = await loadCreditSnapshot(async path => {
    if (path === '/credit/my') throw new Error('账户读取超时');
    if (path.startsWith('/credit/history')) return { content: [{ id: '10', changeValue: 0, scoreBefore: 100, scoreAfter: 100 }] };
    if (path === '/meetups') return [{ id: '9007199254740993', title: '相机', creditStatus: 'OBSERVING' }];
    if (path.startsWith('/orders/buyer')) throw new Error('买入订单读取超时');
    return { content: [{ orderNo: 'O001', goodsTitle: '教材', creditInfo: { creditStatus: 'BLOCKED' } }] };
  });
  assert.equal(result.account.data, null);
  assert.equal(result.account.error, '账户读取超时');
  assert.equal(result.history.data[0].changeValue, 0);
  assert.match(result.observing.error, /买入订单读取超时/);
  assert.equal(result.observing.data.length, 2);
  assert.equal(result.observing.data[0].source, '线下预约');
  assert.equal(result.observing.data[1].source, '线上订单');
});

test('真实零分保留，缺失分数不冒充零分或信用等级', () => {
  assert.equal(creditNumber(0), 0);
  assert.equal(creditNumber('0'), 0);
  assert.equal(creditGrade(0), '待改善');
  for (const value of [null, undefined, '', ' ', false, [], {}, NaN]) {
    assert.equal(creditNumber(value), null);
    assert.equal(creditGrade(value), '待更新');
  }
  assert.equal(creditGrade(80), '良好');
  assert.equal(creditGrade(100), '优秀');
});

test('观察期未返回日期时明确提示未知，争议优先显示暂缓而不是许诺加分', () => {
  assert.match(observationDescription({ creditStatus: 'OBSERVING' }), /截止时间暂未返回/);
  assert.match(observationDescription({ creditStatus: 'OBSERVING', creditEligibleAt: '2026-10-26T23:00:22' }), /2026-10-26 23:00.*以实际结算结果为准/);
  assert.match(observationDescription({ creditStatus: 'BLOCKED', creditEligibleAt: '2026-10-01T10:00:00' }), /暂缓结算/);
});

test('空账户响应明确报错，不冒充已经加载的空账户', async () => {
  const result = await loadCreditSnapshot(async path => path === '/credit/my' ? null : path === '/meetups' ? [] : { content: [] });
  assert.equal(result.account.data, null);
  assert.match(result.account.error, /信用账户暂未返回/);
  assert.equal(result.observing.error, '');
});
test('观察期第 61 笔订单可通过继续加载找到，不再截断前 50 条',async()=>{
 const request=async path=>{
   if(path==='/credit/my')return {creditScore:80};
   if(path==='/meetups')return [];
   if(path.startsWith('/credit/history'))return {content:[],last:true,totalElements:0};
   const params=new URLSearchParams(path.split('?')[1]),page=Number(params.get('page')),size=Number(params.get('size'));
   const rows=path.startsWith('/orders/buyer')?Array.from({length:61},(_,i)=>({orderNo:'O'+i,creditInfo:{creditStatus:i===60?'BLOCKED':'REWARDED'}})):[];
   return {content:rows.slice(page*size,(page+1)*size),totalElements:rows.length,last:(page+1)*size>=rows.length};
 };
 let {observing}=await loadCreditSnapshot(request);assert.equal(observing.data.length,0);assert.equal(observationHasMore(observing.cursors),true);
 const found=[];while(observationHasMore(observing.cursors)){observing=await loadMoreObservations(request,observing.cursors);found.push(...observing.data);}
 assert.equal(found.length,1);assert.equal(found[0].id,'online:O60');assert.match(observationCoverage(observing.cursors),/61 \/ 61/);
});
test('观察期部分翻页失败保留该角色页码，重试不会跳页',async()=>{
 let failed=true;const calls=[];
 const request=async path=>{calls.push(path);if(path.startsWith('/orders/buyer')&&failed)throw Error('网络中断');return {content:[{orderNo:path.startsWith('/orders/buyer')?'B':'S',creditInfo:{creditStatus:'OBSERVING'}}],last:true,totalElements:1};};
 const first=await loadMoreObservations(request);
 assert.equal(first.data[0].id,'online:S');assert.equal(first.cursors.buyer.page,-1);assert.equal(first.cursors.seller.page,0);assert.match(first.error,/网络中断/);
 failed=false;const retry=await loadMoreObservations(request,first.cursors);
 assert.equal(retry.data[0].id,'online:B');assert.equal(retry.error,'');assert.equal(calls.at(-1),'/orders/buyer?size=20&page=0');assert.equal(calls.length,3);
});

test('空或异常预约响应不能冒充零条，也不丢弃成功的线上观察记录', async () => {
  for (const meetups of [null, {}, '']) {
    const result=await loadCreditSnapshot(async path=>{
      if(path==='/credit/my')return {bayesianScore:50};
      if(path==='/meetups')return meetups;
      if(path.startsWith('/orders/buyer'))return {content:[{orderNo:'O-REAL',goodsTitle:'真实交易',creditInfo:{creditStatus:'OBSERVING'}}],last:true,totalElements:1};
      return {content:[],last:true,totalElements:0};
    });
    assert.match(result.observing.error,/预约.*异常/);
    assert.match(result.observing.meetupError,/预约.*异常/);
    assert.equal(result.observing.data.length,1);
    assert.equal(result.observing.data[0].id,'online:O-REAL');
    assert.equal(result.observing.cursors.buyer.checked,1);
  }
});

test('缺失或非法信用数值按读取失败处理，同时保留成功的其他分区', async () => {
  for(const account of [{},[],{creditScore:null},{bayesianScore:'invalid'},{creditScore:101}]){
    const result=await loadCreditSnapshot(async path=>{
      if(path==='/credit/my')return account;
      if(path==='/meetups')return [];
      return {content:path.startsWith('/credit/history')?[{id:'kept'}]:[],last:true,totalElements:path.startsWith('/credit/history')?1:0};
    });
    assert.equal(result.account.data,null);
    assert.match(result.account.error,/信用账户/);
    assert.equal(result.history.data[0].id,'kept');
    assert.equal(result.observing.error,'');
  }
});

test('尚未成功读取订单时不展示伪造的 0 / 0 统计',()=>{
  assert.match(observationCoverage({}),/尚未读取/);
  assert.match(observationCoverage({buyer:{page:-1,total:null,checked:0,hasMore:true},seller:{page:-1,total:null,checked:0,hasMore:true}}),/尚未读取/);
  assert.match(observationCoverage({buyer:{page:0,total:0,checked:0,hasMore:false},seller:{page:0,total:0,checked:0,hasMore:false}}),/0 \/ 0/);
});
function creditPage(request){
  const source=fs.readFileSync(new URL('../src/pages/credit/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import\s.*?from\s*['"][^'"]+['"];?\s*$/gm,'');
  const auth=vue.reactive({accessToken:'session-a',user:{id:'1'}}),hooks={},scope=vue.effectScope();
  const state=scope.run(()=>vm.runInNewContext(source+'\n;({load,loadMoreHistory,info,history,snapshotLoaded,loading,historyLoadingMore,historyHasMore})',{
    ...vue,...creditHelpers,auth,request,createPageSession,pageAccount,pageInfo,mergeRows,
    onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onBeforeUnmount:fn=>hooks.unmount=fn,
    requireAuth:()=>!!auth.accessToken,time:value=>value,go:()=>{},
  }));
  return {...state,auth,hooks,dispose:()=>scope.stop()};
}
const delayed=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};};

test('信用页离开后到达的整页结果不回写，也不伪装为已加载',async()=>{
  const account=delayed();const h=creditPage(async path=>path==='/credit/my'?account.promise:path==='/meetups'?[]:{content:[],last:true,totalElements:0});
  try{
    const work=h.load();assert.equal(h.snapshotLoaded.value,false);h.hooks.hide();
    account.resolve({bayesianScore:50});await work;
    assert.equal(h.info.value,null);assert.equal(h.snapshotLoaded.value,false);assert.equal(h.loading.value,false);
  }finally{h.dispose();}
});

test('刷新替换流水后，上一轮迟到的翻页不能混入新记录',async()=>{
  const oldPage=delayed();let initialCalls=0;
  const h=creditPage(async path=>{
    if(path==='/credit/my')return {bayesianScore:50};
    if(path==='/meetups')return [];
    if(!path.startsWith('/credit/history'))return {content:[],last:true,totalElements:0};
    if(path.includes('page=1'))return oldPage.promise;
    return ++initialCalls===1?{content:[{id:'old-first'}],last:false,totalElements:2}:{content:[{id:'fresh-first'}],last:true,totalElements:1};
  });
  try{
    await h.load();const more=h.loadMoreHistory();await h.load();
    oldPage.resolve({content:[{id:'old-second'}],last:true,totalElements:2});await more;
    assert.equal(h.history.value.length,1);assert.equal(h.history.value[0].id,'fresh-first');
    assert.equal(h.historyHasMore.value,false);assert.equal(h.historyLoadingMore.value,false);assert.equal(h.snapshotLoaded.value,true);
  }finally{h.dispose();}
});
test('信用账户先就绪时先显示真实分数，不等待附属流水完成',async()=>{const history=delayed(),h=creditPage(async path=>path==='/credit/my'?{bayesianScore:60}:path.startsWith('/credit/history')?history.promise:path==='/meetups'?[]:{content:[],last:true,totalElements:0});try{const job=h.load();await Promise.resolve();await Promise.resolve();await Promise.resolve();assert.equal(h.info.value.bayesianScore,60);assert.equal(h.snapshotLoaded.value,false);history.resolve({content:[],last:true,totalElements:0});await job;assert.equal(h.snapshotLoaded.value,true);}finally{h.dispose();}});


test('云端已充分记录的AVAILABLE口径可读取，不将真实信誉分析当成失败',()=>{
 const value=creditHelpers.creditGrowthState({fulfillmentPoints:4,penaltyPoints:0,growth:{minimumEvidence:3,referenceProgress:100,recordStatus:'AVAILABLE',emailVerified:true,phoneVerified:false,observationDays:7}});
 assert.equal(value.recordStatus,'REFERENCE');assert.equal(value.fulfilled,4);assert.equal(value.emailVerified,true);
});
test('云端履约与违约流水显示证据单位并可打开实际交易，不冒充一分变化',()=>{
 const e={eventType:'FULFILLMENT',evidenceDelta:1,status:'SETTLED',sourceType:'MEETUP',sourceId:20};
 assert.equal(creditHelpers.creditEventTitle(e),'正履约证据');assert.equal(creditHelpers.creditEventAmount(e),'证据 +1');assert.equal(creditHelpers.creditTradePath(e),'/pages/reservations/detail?id=20');
 assert.equal(creditHelpers.creditEventAmount({...e,eventType:'BREACH',evidenceDelta:-1}),'证据 -1');assert.equal(creditHelpers.creditEventTitle({...e,status:'REVOKED'}),'履约证据已撤销');
 const order={eventType:'FULFILLMENT',evidenceDelta:1,sourceType:'ORDER',orderId:22,orderNo:'REAL-ORDER-22'};assert.equal(creditHelpers.creditEventSource(order),'线上交易');assert.equal(creditHelpers.creditTradePath(order),'/pages/orders/detail?orderNo=REAL-ORDER-22');
 assert.equal(creditHelpers.creditEventAmount({changeValue:5}),'+5');
});
