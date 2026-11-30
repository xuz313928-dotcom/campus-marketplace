import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import * as helpers from '../src/lib/credit.mjs';
import {createPageSession,pageAccount} from '../src/lib/page-session.mjs';
import {pageInfo,mergeRows} from '../src/lib/paged-list.mjs';
const vue=createRequire(import.meta.url)('vue');
const requireHelper=name=>{assert.equal(typeof helpers[name],'function',name+' should be available');return helpers[name];};
const account={bayesianScore:66.51,creditScore:67,evidenceAmount:.99,insufficientEvidence:true,asOf:'2026-11-05T00:24:00',fulfillmentPoints:1,penaltyPoints:0,growth:{minimumEvidence:3,referenceProgress:33,recordStatus:'LIMITED',emailVerified:true,phoneVerified:false,observationDays:7}};
const ledger={id:9,changeType:'FULFILLMENT',changeValue:17,scoreBefore:50,scoreAfter:67,reason:'双方履约记录已结算',sourceType:'MEETUP',reservationId:6,createdAt:'2026-11-03T19:37:00'};
function page(){
 const source=fs.readFileSync(new URL('../src/pages/credit/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import\s.*?from\s*['"][^'"]+['"];?\s*$/gm,'');
 const auth=vue.reactive({accessToken:'first',user:{id:1}}),hooks={},routes=[],scope=vue.effectScope();
 const state=scope.run(()=>vm.runInNewContext(source+';({load,info,history,observing,snapshotLoaded,activeTab,selectTab,openLedger,openRules,openGrowth,growthState,closeSheet,sheet,sheetMode,selectedEntry,openEntryTrade,pendingCountText,historyCountText})',{
  ...vue,...helpers,auth,createPageSession,pageAccount,pageInfo,mergeRows,
  request:async path=>path==='/credit/my'?account:path==='/meetups'?[{id:8,title:'教材',creditStatus:'OBSERVING',creditEligibleAt:'2026-11-11T22:26:00'}]:path.startsWith('/credit/history')?{content:[ledger],last:true,totalElements:1}:{content:[],last:true,totalElements:0},
  onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onBeforeUnmount:fn=>hooks.unmount=fn,
  requireAuth:()=>!!auth.accessToken,time:String,go:path=>routes.push(path)
 }));
 return {...state,auth,hooks,routes,close:()=>scope.stop()};
}

test('待入账数量保留分页边界，不把已找到的条数当成全部交易',()=>{
 const count=requireHelper('creditPendingCount');
 assert.equal(count({loaded:true,count:1,hasMore:false,error:''}),'1');
 assert.equal(count({loaded:true,count:1,hasMore:true,error:''}),'1+');
 assert.equal(count({loaded:true,count:0,hasMore:true,error:''}),'—');
 assert.equal(count({loaded:true,count:0,hasMore:false,error:'读取失败'}),'—');
 assert.equal(count({loaded:false,count:0,hasMore:false,error:''}),'—');
 assert.equal(count({loaded:true,count:0,hasMore:false,error:''}),'0');
});
test('观察中、到期待结算、争议暂停分别显示，不承诺已经加分',()=>{
 const line=requireHelper('creditPendingLabel'),when=requireHelper('creditPendingWhen'),now=Date.parse('2026-11-05T00:00:00+08:00');
 assert.equal(line({creditStatus:'OBSERVING',creditEligibleAt:'2026-11-11T22:26:00'},now),'观察中');
 assert.equal(line({creditStatus:'OBSERVING',creditEligibleAt:'2026-11-03T22:26:00'},now),'待结算');
 assert.equal(line({creditStatus:'BLOCKED'},now),'待处理');
 assert.match(when({creditStatus:'OBSERVING',creditEligibleAt:'2026-11-11T22:26:00'},now),/11-11.*22:26/);
 assert.match(when({creditStatus:'OBSERVING',creditEligibleAt:'2026-11-03T22:26:00'},now),/等待结算/);
 assert.match(when({creditStatus:'BLOCKED'},now),/售后/);
 assert.doesNotMatch(when({creditStatus:'OBSERVING'},now),/已加分|已入账/);
});
test('记录的增减值使用真实记账值，零值、缺失值和撤销状态不会混淆',()=>{
 const title=requireHelper('creditEventTitle'),delta=requireHelper('creditEventDelta');
 assert.equal(title(ledger),'履约入账');assert.equal(delta(17),'+17');assert.equal(delta(-12),'-12');assert.equal(delta(0),'0');assert.equal(delta(null),'—');assert.equal(delta(false),'—');
 assert.equal(title({changeType:'REVOKE'}),'奖励撤销');assert.equal(title({changeType:'REVERSAL'}),'信用调整');
});
test('关联交易使用真实标识，线上只有内部ID时打开订单列表',()=>{
 const path=requireHelper('creditTradePath');
 assert.equal(path({reservationId:6}),'/pages/reservations/detail?id=6');
 assert.equal(path({orderId:42}),'/pages/orders/index');
 assert.equal(path({orderNo:'ORD1&x=2'}),'/pages/orders/detail?orderNo=ORD1%26x%3D2');
 assert.equal(path({reservationId:'javascript:bad'}),'');assert.equal(path({}),'');
});
test('信用卡保留当前66.51分，记录详情保留当时50到67的快照',async()=>{
 const h=page();try{await h.load();h.openLedger({id:9,changeValue:999});assert.equal(h.info.value.bayesianScore,66.51);assert.equal(h.selectedEntry.value.changeValue,17);assert.equal(h.selectedEntry.value.scoreBefore,50);assert.equal(h.selectedEntry.value.scoreAfter,67);h.openEntryTrade();assert.deepEqual(h.routes,['/pages/reservations/detail?id=6']);}finally{h.close();}
});
test('切换记录与待入账页签保留真实数据，非法页签不生效',async()=>{
 const h=page();try{await h.load();h.selectTab('history');assert.equal(h.activeTab.value,'history');h.selectTab('pending');assert.equal(h.activeTab.value,'pending');h.selectTab('other');assert.equal(h.activeTab.value,'pending');assert.equal(h.history.value.length,1);assert.equal(h.observing.value.length,1);}finally{h.close();}
});
test('退出或换账号立即关闭记录弹层并清除旧信用详情',async()=>{
 const h=page();try{await h.load();let closed=0;h.sheet.value={open:()=>{},close:()=>closed++};h.openLedger(ledger);h.auth.user={id:2};assert.equal(h.selectedEntry.value,null);assert.equal(h.info.value,null);assert.equal(h.history.value.length,0);assert.ok(closed>0);}finally{h.close();}
});
test('离开信用页关闭弹层，旧交易入口不再可点',async()=>{
 const h=page();try{await h.load();h.openLedger(ledger);h.hooks.hide();assert.equal(h.selectedEntry.value,null);h.openEntryTrade();assert.equal(h.routes.length,0);}finally{h.close();}
});


test('多维信用只使用后端真实状态，账号核验不改动履约分',()=>{
 const parse=requireHelper('creditGrowthState');const value=parse(account);
 assert.equal(value.fulfilled,1);assert.equal(value.violations,0);assert.equal(value.progress,33);assert.equal(value.emailVerified,true);assert.equal(value.phoneVerified,false);assert.equal(value.recordStatus,'LIMITED');assert.equal(account.bayesianScore,66.51);
});
test('资料缺失或认证值不明确时不伪造已认证和成长进度',()=>{
 const parse=requireHelper('creditGrowthState');
 assert.equal(parse({}),null);assert.equal(parse({...account,growth:null}),null);
 assert.equal(parse({...account,growth:{...account.growth,referenceProgress:200}}),null);
 assert.equal(parse({...account,growth:{...account.growth,emailVerified:'true'}}),null);
});
test('信用分析可打开真实档案，切换账号后立即清除',async()=>{
 const h=page();try{await h.load();h.openGrowth();assert.equal(h.sheetMode.value,'growth');assert.equal(h.growthState.value.fulfilled,1);h.auth.user={id:2};assert.equal(h.growthState.value,null);assert.equal(h.sheetMode.value,'');}finally{h.close();}
});
