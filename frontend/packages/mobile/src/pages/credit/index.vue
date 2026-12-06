<template>
  <view class="page customer-page trust-page">
    <view class="credit-toolbar"><view class="credit-brand"><uni-icons type="medal" :size="17" color="var(--brand-accent-ink)"/><text role="heading" aria-level="1">校园信用档案</text></view><button class="refresh-button" :disabled="loading" :loading="loading" @click="load" aria-label="刷新信用记录"><uni-icons v-if="!loading" type="refreshempty" :size="17" color="var(--brand-muted)"/><text>{{loading?'更新中':'刷新'}}</text></button></view>
    <view v-if="info" class="credit-summary-card">
      <view v-scroll-reveal="{key:'credit-summary',replay:true}" class="credit-summary-score"><text class="credit-summary-score-label">当前履约信用</text><view><text class="credit-summary-score-value">{{decimalText(info.bayesianScore??info.creditScore)}}</text><text class="credit-summary-score-unit">/ 100</text></view><text class="credit-summary-grade">{{grade}}</text><view class="credit-summary-metrics"><view><text>{{historyCountText}}</text><text>信用记录</text></view><view><text>{{pendingCountText}}</text><text>待入账</text></view></view></view>
      <button class="credit-rules-link" @click="openRules">计分规则<uni-icons type="right" :size="14" color="currentColor"/></button>
    </view>
    <StatePanel v-if="error" state="error" title="信用暂未更新" :description="error" :action-text="loading?'':'重试'" @action="load"/>
    <view v-else-if="loading||!snapshotLoaded" class="credit-skeleton"><view class="skeleton-label"/><view class="skeleton-score"/><view class="skeleton-stats"/></view>
    <view class="credit-content">
      <view v-if="info?.creditAssessment?.summary" class="credit-assessment-copy">{{info.creditAssessment.summary}}</view>
      <view class="record-tabs" aria-label="信用记录分类"><button :class="['record-tab',activeTab==='history'&&'is-active']" :aria-pressed="activeTab==='history'" @click="selectTab('history')">信用记录<view v-if="activeTab==='history'" class="tab-mark"/></button><button :class="['record-tab',activeTab==='pending'&&'is-active']" :aria-pressed="activeTab==='pending'" @click="selectTab('pending')">待入账<view v-if="activeTab==='pending'" class="tab-mark"/></button><button v-if="!info" class="tab-help" @click="openRules" aria-label="查看信用说明"><uni-icons type="help" :size="18" color="var(--brand-muted)"/></button></view>
      <template v-if="activeTab==='history'">
        <StatePanel v-if="loading||!snapshotLoaded" compact state="loading" title="正在读取信用记录"/>
        <StatePanel v-else-if="historyError" compact state="error" title="记录读取失败" :description="historyError" action-text="重试" @action="load"/>
        <StatePanel v-else-if="!history.length" compact title="暂无信用记录"/>
        <template v-else>
          <view class="history-filter"><uni-segmented-control :current="historyFilter" :values="['全部','履约','违约 / 调整']" style-type="text" active-color="var(--brand-ink)" @clickItem="historyFilter=$event.currentIndex"/></view>
          <StatePanel v-if="!visibleHistory.length" compact title="暂无已加载记录" />
          <button v-for="entry in visibleHistory" :key="entry.id" v-scroll-reveal="{key:'credit-history:'+entry.id,replay:true,stagger:true}" class="ledger-row" @click="openLedger(entry)">
            <view :class="['ledger-symbol',deltaTone(entry)]"><uni-icons :type="entry.reversed||entry.reversesEventId?'refreshempty':creditNumber(entry.evidenceDelta??entry.changeValue)>0?'checkmarkempty':creditNumber(entry.evidenceDelta??entry.changeValue)<0?'minus':'list'" :size="20" :color="deltaTone(entry)==='positive'?'var(--brand-accent-ink)':deltaTone(entry)==='negative'?'var(--brand-accent-ink)':'var(--brand-muted)'"/></view>
            <view class="ledger-main"><view class="ledger-top"><text>{{creditEventTitle(entry)}}</text><text :class="['ledger-amount',deltaTone(entry),entry.reversed&&'is-reversed']">{{creditEventAmount(entry)}}</text></view><view class="ledger-sub"><text>{{creditEventSource(entry)}} · {{creditShortTime(entry.createdAt)}}</text><view class="ledger-state"><text>{{entry.reversed?'已撤销':'详情'}}</text><uni-icons type="right" :size="10" color="var(--brand-muted)"/></view></view></view>
          </button>
          <ListPager :count="history.length" :total="historyTotal" :has-more="historyHasMore" :loading="historyLoadingMore" :error="historyMoreError" @more="loadMoreHistory"/>
        </template>
      </template>
      <template v-else>
        <StatePanel v-if="loading||!snapshotLoaded" compact state="loading" title="正在查询待入账记录"/>
        <template v-else>
          <StatePanel v-if="observingError" compact state="error" :title="observing.length?'部分记录读取失败':'待入账记录读取失败'" :description="observingError" action-text="重试" @action="load"/>
          <StatePanel v-if="!observingError&&!observing.length" compact :title="hasMoreObservations?'当前已查记录中暂无待入账':'暂无待入账记录'" />
          <button v-for="item in visibleObservations" :key="item.id" v-scroll-reveal="{key:'credit-pending:'+item.id,replay:true,stagger:true}" class="pending-row" @click="go(item.path)">
            <ProtectedImage v-if="item.image||item.goodsImage" class="pending-image" :src="item.image||item.goodsImage"/><view v-else :class="['pending-placeholder',item.creditStatus==='BLOCKED'&&'is-blocked']"><uni-icons :type="item.creditStatus==='BLOCKED'?'info':'calendar'" :size="23" :color="item.creditStatus==='BLOCKED'?'var(--brand-accent-ink)':'var(--brand-accent-ink)'"/></view>
            <view class="pending-main"><view class="pending-top"><text class="pending-title">{{item.title||'交易记录'}}</text><text :class="['pending-state',item.creditStatus==='BLOCKED'&&'is-blocked']">{{creditPendingLabel(item)}}</text></view><text class="pending-channel">{{item.source}}</text><view class="pending-bottom"><text>{{creditPendingWhen(item)}}</text><uni-icons type="right" :size="12" color="var(--brand-muted)"/></view></view>
          </button>
          <view v-if="hasMoreObservations||observingMoreError" class="pending-pager"><text class="earlier-label">更早的交易</text><ListPager :has-more="hasMoreObservations" :loading="observingLoadingMore" :error="observingMoreError" @more="loadMoreObserving"/></view>
        </template>
      </template>
    </view>
    <view class="credit-footer"><button @click="openGrowth">信用分析</button><text>·</text><button @click="contactSupport">对记录有疑问</button></view>

    <uni-popup ref="sheet" type="bottom" background-color="var(--brand-paper)" border-radius="18px 18px 0 0" :safe-area="false" @change="sheetChanged">
      <view class="credit-sheet"><view class="sheet-handle"/><view class="sheet-heading"><text>{{sheetMode==='entry'?'记录详情':sheetMode==='rules'?'信用说明':sheetMode==='growth'?'信用分析':''}}</text><button @click="closeSheet" aria-label="关闭信用详情"><uni-icons type="closeempty" :size="22" color="var(--brand-muted)"/></button></view>
        <scroll-view scroll-y class="sheet-scroll">
          <view v-if="sheetMode==='entry'&&selectedEntry" class="entry-detail">
            <view class="entry-result"><text :class="['entry-delta',deltaTone(selectedEntry)]">{{creditEventAmount(selectedEntry)}}</text><text>{{creditEventTitle(selectedEntry)}}</text><text v-if="selectedEntry.reversed" class="entry-reversed">原记录已撤销</text></view>
            <view v-if="creditNumber(selectedEntry.scoreBefore)!==null&&creditNumber(selectedEntry.scoreAfter)!==null" class="snapshot-box"><text>记账时分数</text><view><text>{{selectedEntry.scoreBefore}}</text><uni-icons type="arrow-right" :size="18" color="var(--brand-muted)"/><text>{{selectedEntry.scoreAfter}}</text></view><text>当前分数会随记录权重衰减重新计算。</text></view>
            <view class="detail-field"><text>记录时间</text><text>{{time(selectedEntry.createdAt)}}</text></view><view class="detail-field"><text>交易类型</text><text>{{creditEventSource(selectedEntry)}}</text></view><view class="detail-field"><text>流水编号</text><text>#{{selectedEntry.id}}</text></view><view v-if="selectedEntry.ruleVersion" class="detail-field"><text>规则版本</text><text>{{selectedEntry.ruleVersion}}</text></view>
            <view v-if="selectedEntry.reservationId" class="detail-field"><text>关联预约</text><text>#{{selectedEntry.reservationId}}</text></view><view v-else-if="selectedEntry.orderId" class="detail-field"><text>关联订单</text><text>#{{selectedEntry.orderId}}</text></view><view v-if="selectedEntry.reversesEventId||selectedEntry.relatedEventId" class="detail-field"><text>关联流水</text><text>#{{selectedEntry.reversesEventId||selectedEntry.relatedEventId}}</text></view>
            <view class="entry-reason"><text>变动说明</text><text>{{selectedEntry.reason||'说明暂未返回'}}</text></view><button v-if="entryTradePath" class="entry-trade" @click="openEntryTrade">{{selectedEntry.reservationId?'查看关联预约':'查看订单'}}<uni-icons type="right" :size="14" color="var(--brand-accent-ink)"/></button><button class="sheet-support" @click="contactSupport">对此记录有疑问，咨询客服</button>
          </view>
          <view v-else-if="sheetMode==='growth'" class="growth-content">
            <StatePanel v-if="!growthState" compact state="error" title="信用分析待更新"  action-text="刷新资料" @action="load"/>
            <template v-else>
              <view class="growth-section"><view class="growth-title"><text>履约表现</text><text>以已结算记录为准</text></view><view class="growth-counts"><view><text>{{growthState.fulfilled===null?'—':growthState.fulfilled}}</text><text>有效履约记录</text></view><view><text>{{growthState.violations===null?'—':growthState.violations}}</text><text>确认违约记录</text></view></view><button class="growth-link" @click="selectTab('history');closeSheet()">查看变动记录<uni-icons type="right" :size="12" color="var(--brand-muted)"/></button></view>
              <view class="growth-section"><view class="growth-title"><text>记录参考度</text><text>{{growthState.recordStatus==='REFERENCE'?'已达到参考门槛':'还需积累记录'}}</text></view><view class="reference-track"><view :style="{width:growthState.progress+'%'}"/></view><text class="growth-note">表示有效记录的积累程度，不代表信用好坏。历史记录的权重会随时间衰减。</text><button class="growth-link" @click="selectTab('pending');closeSheet()">查看待入账交易<uni-icons type="right" :size="12" color="var(--brand-muted)"/></button></view>
              <view class="growth-section"><view class="growth-title"><text>账号核验</text><text>核验本身不加分</text></view><view class="verification-row"><text>邮箱核验</text><text :class="growthState.emailVerified&&'is-verified'">{{growthState.emailVerified?'已核验':'未核验'}}</text></view><view class="verification-row"><text>手机核验</text><text :class="growthState.phoneVerified&&'is-verified'">{{growthState.phoneVerified?'已核验':'未核验'}}</text></view><button class="growth-link" @click="closeSheet();go('/pages/mine/settings')">查看账号信息<uni-icons type="right" :size="12" color="var(--brand-muted)"/></button></view>
            </template>
          </view>
          <view v-else-if="sheetMode==='rules'" class="rules-content">
            <view class="rule-item"><view class="rule-step">1</view><view><text class="rule-title">完成交易，进入观察期</text><text>截止时间以交易详情为准。观察期结束且售后已处理完后，平台核对入账。</text></view></view><view class="rule-item"><view class="rule-step">2</view><view><text class="rule-title">信用记录有据可查</text><text>每笔入账、扣分和撤销均保留记录，可打开详情查看原因与关联交易。</text></view></view><view class="rule-item"><view class="rule-step">3</view><view><text class="rule-title">评价与信用分别记录</text><text>账号核验、登录、发帖和评价星级不直接加减分。同账号交易不计履约证据。</text></view></view>
            <button class="calculation-toggle" @click="showCalculation=!showCalculation"><text>计算参数与完整规则</text><uni-icons :type="showCalculation?'up':'down'" :size="13" color="var(--brand-muted)"/></button>
            <view v-if="showCalculation" class="calculation-data">
              <template v-if="info&&!loading"><view class="calculation-grid"><view><text>{{decimalText(info.positiveEvidence)}}</text><text>正履约证据</text></view><view><text>{{decimalText(info.negativeEvidence)}}</text><text>负履约证据</text></view><view><text>{{decimalText(info.evidenceAmount)}}</text><text>有效证据量</text></view></view><view v-if="growthState" class="detail-field"><text>记录参考门槛</text><text>{{growthState.minimumEvidence}} 有效证据量</text></view><view class="detail-field"><text>证据半衰期</text><text>{{creditNumber(info.halfLifeDays)===null?'—':info.halfLifeDays+' 天'}}</text></view><view v-if="info.asOf" class="detail-field"><text>计算时间</text><text>{{time(info.asOf)}}</text></view><view class="detail-field"><text>算法版本</text><text>{{info.algorithmVersion||'—'}}</text></view><text class="full-rule">{{info.ruleText||'完整规则暂未返回，请刷新后重试。'}}</text></template><text v-else class="full-rule">{{loading?'正在更新信用资料。':'信用资料暂未读取成功，请刷新后查看。'}}</text>
              <view class="coverage-data"><text>{{!snapshotLoaded||loading?'交易记录尚未读取完成':meetupError?'线下预约尚未完整同步':'线下预约已同步'}}</text><text>{{observationCoverage(observingCursors)}}</text></view>
            </view>
          </view>
        </scroll-view>
      </view>
    </uni-popup>
  </view>
</template>
<script setup>
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { onShow, onHide } from '@dcloudio/uni-app';
import StatePanel from '../../components/StatePanel.vue';
import { auth, request, requireAuth, time, go } from '../../lib/api';
import { pageAccount, createPageSession } from '../../lib/page-session.mjs';
import { loadCreditSnapshot, loadMoreObservations, observationHasMore, observationCoverage, creditNumber, creditPendingCount, creditPendingLabel, creditPendingWhen, creditShortTime, creditEventTitle, creditEventDelta, creditEventAmount, creditEventSource, creditTradePath, creditGrowthState } from '../../lib/credit.mjs';

import ListPager from '../../components/ListPager.vue';
import ProtectedImage from '../../components/ProtectedImage.vue';
import { pageInfo, mergeRows } from '../../lib/paged-list.mjs';
const historyPage=ref(-1),historyTotal=ref(0),historyHasMore=ref(false),historyLoadingMore=ref(false),historyMoreError=ref('');
const observingCursors=ref({}),observingLoadingMore=ref(false),observingMoreError=ref(''),meetupError=ref('');
const hasMoreObservations=computed(()=>observationHasMore(observingCursors.value));
const info = ref(null), history = ref([]), observing = ref([]);
const snapshotLoaded=ref(false);
const error = ref(''), historyError = ref(''), observingError = ref(''), loading = ref(false), historyFilter = ref(0);
const grade = computed(() => info.value?.creditAssessment?.title||(info.value?.insufficientEvidence===true?'履约记录较少':info.value?.insufficientEvidence===false?'已有履约记录':'记录待更新'));
const visibleObservations=computed(()=>[...observing.value].sort((a,b)=>Number(b.creditStatus==='BLOCKED')-Number(a.creditStatus==='BLOCKED')));
const visibleHistory = computed(() => history.value.filter(entry => historyFilter.value === 0 || (historyFilter.value === 1 ? (entry.eventType??entry.changeType??entry.type) === 'FULFILLMENT' : (entry.eventType??entry.changeType??entry.type) !== 'FULFILLMENT')));
const decimalText = value => creditNumber(value) === null ? '—' : creditNumber(value).toFixed(2);
const deltaTone = entry => creditNumber(entry.evidenceDelta??entry.changeValue) > 0 ? 'positive' : creditNumber(entry.evidenceDelta??entry.changeValue) < 0 ? 'negative' : 'neutral';

const activeTab=ref('history'),sheet=ref(null),sheetMode=ref(''),selectedEntry=ref(null),showCalculation=ref(false);
let tabChosen=false;
const pendingCountText=computed(()=>creditPendingCount({loaded:snapshotLoaded.value&&!loading.value,count:observing.value.length,hasMore:hasMoreObservations.value,error:observingError.value||observingMoreError.value}));
const historyCountText=computed(()=>snapshotLoaded.value&&!loading.value&&!historyError.value?String(historyTotal.value):'—');
const growthState=computed(()=>creditGrowthState(info.value));
const entryTradePath=computed(()=>creditTradePath(selectedEntry.value));
function selectTab(value){if(!['history','pending'].includes(value))return;activeTab.value=value;tabChosen=true;}
function closeSheet(){sheet.value?.close();sheetMode.value='';selectedEntry.value=null;showCalculation.value=false;}
function sheetChanged(event){if(!event.show){sheetMode.value='';selectedEntry.value=null;showCalculation.value=false;}}
function openGrowth(){selectedEntry.value=null;sheetMode.value='growth';showCalculation.value=false;sheet.value?.open();}
function openRules(){selectedEntry.value=null;sheetMode.value='rules';showCalculation.value=false;sheet.value?.open();}
function openLedger(entry){
  if(!auth.accessToken||loading.value||!snapshotLoaded.value)return;
  const current=history.value.find(row=>String(row.id)===String(entry?.id));
  if(!current)return;selectedEntry.value=current;sheetMode.value='entry';sheet.value?.open();
}
function openEntryTrade(){const path=entryTradePath.value;if(!auth.accessToken||!path)return;closeSheet();go(path);}
function contactSupport(){closeSheet();go('/pages/assistant/index?from=support');}

let loadVersion = 0, visible = false;
const session = createPageSession(() => pageAccount(auth));
function clearSnapshot() {
  closeSheet();activeTab.value='history';tabChosen=false;
  snapshotLoaded.value=false; info.value = null; history.value = []; observing.value = [];
  resetPaging();
  error.value = ''; historyError.value = ''; observingError.value = ''; historyFilter.value = 0;
}
function resetPaging(){
  historyPage.value=-1;historyTotal.value=0;historyHasMore.value=false;historyLoadingMore.value=false;historyMoreError.value='';
  observingCursors.value={};observingLoadingMore.value=false;observingMoreError.value='';meetupError.value='';
}
async function loadMoreHistory(){
  if(loading.value||historyLoadingMore.value||!historyHasMore.value||!requireAuth())return;
  const version=loadVersion,ticket=session.capture(),next=historyPage.value+1;
  const current=()=>version===loadVersion&&session.isCurrent(ticket);
  historyLoadingMore.value=true;historyMoreError.value='';
  try{
    const result=await request('/credit/history?size=20&page='+next);
    if(!current())return;
    const meta=pageInfo(result,next);
    history.value=mergeRows(history.value,result.content);
    historyPage.value=next;historyTotal.value=meta.total;historyHasMore.value=meta.hasMore;
  }catch(e){if(current())historyMoreError.value=e.message||'流水加载失败';}
  finally{if(current())historyLoadingMore.value=false;}
}
async function loadMoreObserving(){
  if(loading.value||observingLoadingMore.value||!hasMoreObservations.value||!requireAuth())return;
  const version=loadVersion,ticket=session.capture();
  const current=()=>version===loadVersion&&session.isCurrent(ticket);
  observingLoadingMore.value=true;observingMoreError.value='';
  try{
    const result=await loadMoreObservations(request,observingCursors.value);
    if(!current())return;
    observing.value=mergeRows(observing.value,result.data);observingCursors.value=result.cursors;observingMoreError.value=result.error;
    observingError.value=meetupError.value;
  }catch(e){if(current())observingMoreError.value=e.message||'观察期加载失败';}
  finally{if(current())observingLoadingMore.value=false;}
}
async function load() {
  if (loading.value || !requireAuth()) return;
  const version = ++loadVersion, ticket = session.capture();
  closeSheet();loading.value = true; snapshotLoaded.value=false; resetPaging();
  error.value = ''; historyError.value = ''; observingError.value = '';
  try {
    const result = await loadCreditSnapshot(request,{onAccount:account=>{if(version===loadVersion&&session.isCurrent(ticket))info.value=account;}});
    if (version !== loadVersion || !session.isCurrent(ticket)) return;
    info.value = result.account.data; error.value = result.account.error;
    history.value = result.history.data; historyError.value = result.history.error;
    historyPage.value=result.history.page;historyTotal.value=result.history.total;historyHasMore.value=result.history.hasMore;
    observing.value = result.observing.data; observingError.value = result.observing.error;
    observingCursors.value=result.observing.cursors;meetupError.value=result.observing.meetupError||'';
    snapshotLoaded.value=true;
    if(!tabChosen)activeTab.value=observing.value.length||observingError.value?'pending':'history';
  } finally {
    if (version === loadVersion && session.isCurrent(ticket)) loading.value = false;
  }
}
watch(() => pageAccount(auth), () => {
  session.invalidate(); loadVersion++; loading.value = false; clearSnapshot();
  if (visible && auth.accessToken) load();
}, { flush: 'sync' });
onShow(() => { visible = true; load(); });
onHide(() => { closeSheet();visible = false; session.invalidate(); loadVersion++; loading.value = false;historyLoadingMore.value=false;observingLoadingMore.value=false; });
onBeforeUnmount(() => { closeSheet();visible=false; session.invalidate(); loadVersion++; loading.value=false; historyLoadingMore.value=false; observingLoadingMore.value=false; });
</script>
<style scoped>
.credit-assessment-copy{font-size:14px;line-height:1.8;padding:0 0 18px;color:var(--brand-muted)}
.trust-page{max-width:760px;margin:0 auto;padding:4px 12px 24px;background:var(--brand-canvas);color:var(--brand-ink);min-height:100%;font-size:14px}
.credit-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;height:43px;padding:0 3px}
.credit-brand{display:flex;align-items:center;gap:5px;color:var(--brand-muted);font-size:14px}
.trust-page .refresh-button{display:flex;align-items:center;justify-content:center;gap:4px;min-height:42px;padding:6px 0 6px 12px;margin:0;border:0;border-radius:0;background:transparent;font-size:14px;font-weight:400;color:var(--brand-muted)}
.credit-content{background:var(--brand-paper);border-radius:10px;overflow:hidden;min-height:210px}
.record-tabs{display:flex;align-items:center;gap:25px;padding:0 15px;border-bottom:1px solid var(--brand-line);min-height:49px}
.trust-page .record-tab{position:relative;min-height:49px;display:flex;align-items:center;padding:9px 0;margin:0;border-radius:0;background:transparent;color:var(--brand-muted);font-size:15px;font-weight:500;white-space:nowrap}
.trust-page .record-tab.is-active{color:var(--brand-ink);font-weight:700}
.tab-mark{position:absolute;width:20px;height:3px;bottom:0;left:50%;margin-left:-10px;border-radius:2px;background:var(--brand-accent);color:var(--brand-paper)}
.trust-page .tab-help{display:flex;align-items:center;justify-content:flex-end;min-height:45px;margin:0 0 0 auto;padding:8px 0 8px 12px;background:transparent;border-radius:0}
.history-filter{padding:3px 10px 0}
.history-filter :deep(.segmented-control){height:37px}
.history-filter :deep(.segmented-control__text){font-size:14px}
.history-filter :deep(.segmented-control__item){border-width:0!important}
.trust-page .ledger-row{display:flex;align-items:center;gap:11px;width:calc(100% - 28px);padding:15px 0;margin:0 14px;border:0;border-bottom:1px solid var(--brand-line);border-radius:0;background:var(--brand-paper);text-align:left;font-weight:400;line-height:1.5}
.ledger-symbol{width:36px;height:36px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:var(--brand-fill);border-radius:10px}
.ledger-symbol.positive{background:var(--brand-fill)}
.ledger-symbol.negative{background:var(--brand-fill)}
.ledger-main{min-width:0;flex:1}
.ledger-top{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:14px;font-weight:600;color:var(--brand-ink)}
.ledger-amount{font-size:21px;font-weight:650;font-variant-numeric:tabular-nums;line-height:1.3}
.ledger-amount.positive,.entry-delta.positive{color:var(--brand-success)}
.ledger-amount.negative,.entry-delta.negative{color:var(--brand-danger)}
.ledger-amount.neutral{color:var(--brand-muted)}
.ledger-amount.is-reversed{text-decoration:line-through;color:var(--brand-muted)}
.ledger-sub{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:5px;color:var(--brand-muted);font-size:14px;font-weight:400}
.ledger-state{display:flex;align-items:center;gap:3px;flex-shrink:0;font-size:14px}
.trust-page .pending-row{display:flex;align-items:center;gap:11px;width:calc(100% - 28px);margin:0 14px;padding:16px 0;border:0;border-radius:0;border-bottom:1px solid var(--brand-line);background:var(--brand-paper);text-align:left;line-height:1.5;font-weight:400}
.pending-image,.pending-placeholder{width:53px;height:57px;flex-shrink:0;border-radius:6px;overflow:hidden;background:var(--brand-fill)}
.pending-placeholder{display:flex;align-items:center;justify-content:center}
.pending-placeholder.is-blocked{background:var(--brand-fill)}
.pending-main{min-width:0;flex:1}
.pending-top{display:flex;align-items:center;justify-content:space-between;gap:7px}
.pending-title{display:block;flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;font-size:14px;font-weight:600;color:var(--brand-ink)}
.pending-state{flex-shrink:0;font-size:14px;color:var(--brand-warning)}
.pending-state.is-blocked{color:var(--brand-warning)}
.pending-channel{display:block;font-size:14px;color:var(--brand-muted);margin-top:4px}
.pending-bottom{display:flex;justify-content:space-between;align-items:center;gap:7px;margin-top:7px;font-size:14px;color:var(--brand-muted)}
.pending-bottom>text{min-width:0;line-height:1.6}
.pending-pager{padding:14px 12px 0}
.earlier-label{display:block;text-align:center;font-size:14px;color:var(--brand-muted)}
.credit-content :deep(.state-panel){background:transparent}
.credit-content :deep(.state-title){font-size:14px}
.credit-content :deep(.state-description){font-size:14px}
.credit-content :deep(.list-pager){padding:14px 10px 17px;gap:5px}
.credit-content :deep(.pager-count),.credit-content :deep(.pager-end){font-size:14px;color:var(--brand-muted)}
.credit-content :deep(.pager-button){min-height:42px;border-color:var(--brand-line);border-radius:5px;color:var(--brand-muted)}
.credit-footer{display:flex;align-items:center;justify-content:center;gap:12px;padding:8px 0;color:var(--brand-muted);font-size:14px}
.trust-page .credit-footer button{min-height:42px;margin:0;padding:8px 0;background:transparent;border-radius:0;font-size:14px;font-weight:400;color:var(--brand-muted)}
.credit-skeleton{height:168px;padding:18px;margin-bottom:12px;border-radius:13px;background:var(--brand-fill)}
.skeleton-label,.skeleton-score,.skeleton-stats{background:var(--brand-fill);border-radius:4px}
.skeleton-label{width:70px;height:13px}
.skeleton-score{width:165px;height:48px;margin-top:13px}
.skeleton-stats{width:100%;height:20px;margin-top:21px}
.credit-sheet{padding:9px 18px max(16px,env(safe-area-inset-bottom));background:var(--brand-paper);color:var(--brand-ink);border-radius:18px 18px 0 0}
.sheet-handle{width:28px;height:3px;border-radius:2px;background:var(--brand-fill);margin:0 auto 6px}
.sheet-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;padding-bottom:6px;font-size:17px;font-weight:650}
.trust-page .sheet-heading button{display:flex;align-items:center;justify-content:center;min-width:40px;min-height:40px;padding:8px;margin:0 -8px 0 0;border-radius:50%;background:transparent}
.sheet-scroll{height:57vh;max-height:550px}
.entry-result{display:flex;align-items:center;flex-direction:column;gap:6px;padding:16px 0 19px;font-size:14px;color:var(--brand-muted)}
.entry-delta{font-size:43px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--brand-muted);line-height:1.1}
.entry-reversed{color:var(--brand-muted);font-size:14px}
.snapshot-box{padding:12px 13px;background:var(--brand-canvas);border-radius:8px;margin-bottom:6px;font-size:14px;color:var(--brand-muted);line-height:1.7}
.snapshot-box>view{display:flex;justify-content:center;align-items:center;gap:24px;padding:6px 0;font-size:25px;font-weight:650;color:var(--brand-accent-ink);font-variant-numeric:tabular-nums}
.snapshot-box>text:last-child{display:block;text-align:center;font-size:14px}
.detail-field{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:11px 0;border-bottom:1px solid var(--brand-line);font-size:14px;color:var(--brand-muted);line-height:1.7}
.detail-field>text:last-child{max-width:70%;text-align:right;color:var(--brand-muted);overflow-wrap:anywhere}
.entry-reason{padding:14px 0;font-size:14px;color:var(--brand-muted);line-height:1.8}
.entry-reason>text{display:block}
.entry-reason>text:last-child{margin-top:5px;color:var(--brand-muted);white-space:pre-wrap;overflow-wrap:anywhere}
.trust-page .entry-trade{display:flex;align-items:center;justify-content:center;gap:5px;width:100%;min-height:44px;padding:10px 13px;margin:4px 0;background:var(--brand-fill);border:1px solid var(--brand-line);border-radius:6px;color:var(--brand-accent-ink);font-size:14px;font-weight:550}
.trust-page .sheet-support{min-height:44px;width:100%;margin:0;padding:10px 5px;background:transparent;color:var(--brand-muted);font-size:14px;font-weight:400}
.rules-content{padding:10px 0 16px}
.rule-item{display:flex;gap:10px;padding:10px 0 18px}
.rule-step{display:flex;align-items:center;justify-content:center;flex-shrink:0;width:23px;height:23px;border-radius:7px;background:var(--brand-fill);color:var(--brand-accent-ink);font-size:14px;font-weight:600}
.rule-item>view:last-child{min-width:0;flex:1}
.rule-title{display:block;font-size:14px;color:var(--brand-accent-ink);font-weight:600;line-height:23px}
.rule-item>view:last-child>text:last-child{display:block;font-size:14px;line-height:1.8;color:var(--brand-muted);margin-top:5px}
.trust-page .calculation-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:47px;border-top:1px solid var(--brand-line);border-radius:0;margin:3px 0 0;padding:12px 0;background:transparent;color:var(--brand-muted);font-size:14px;font-weight:400}
.calculation-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:14px 0;background:var(--brand-canvas);border-radius:7px;text-align:center}
.calculation-grid>view>text{display:block;font-size:14px;color:var(--brand-muted)}
.calculation-grid>view>text:first-child{margin-bottom:3px;font-size:20px;font-weight:650;color:var(--brand-muted);font-variant-numeric:tabular-nums}
.full-rule{display:block;padding:15px 0;font-size:14px;color:var(--brand-muted);line-height:1.9;white-space:pre-wrap;overflow-wrap:anywhere}
.coverage-data{padding:10px;border-radius:5px;background:var(--brand-canvas);font-size:14px;color:var(--brand-muted);line-height:1.8}
.coverage-data text{display:block}
.trust-page [data-scroll-reveal]{opacity:1!important}
.trust-page button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:-2px}
.growth-content{padding:4px 0 16px}.growth-section{margin:8px 0 13px;padding:14px;background:var(--brand-canvas);border:1px solid var(--brand-line);border-radius:9px}.growth-title{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:14px;font-weight:600;color:var(--brand-accent-ink)}.growth-title>text:last-child{font-size:14px;color:var(--brand-muted);font-weight:400}.growth-counts{display:grid;grid-template-columns:1fr 1fr;text-align:center;gap:12px;padding:17px 0 8px}.growth-counts>view>text{display:block;font-size:14px;color:var(--brand-muted)}.growth-counts>view>text:first-child{font-size:29px;font-weight:650;color:var(--brand-accent-ink);font-variant-numeric:tabular-nums;margin-bottom:2px}.trust-page .growth-link{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:42px;padding:10px 0 0;margin:4px 0 0;border-top:1px solid var(--brand-line);border-radius:0;background:transparent;font-size:14px;font-weight:400;color:var(--brand-muted)}.reference-track{height:5px;border-radius:3px;background:var(--brand-fill);margin:17px 0 11px;overflow:hidden}.reference-track>view{height:100%;border-radius:3px;background:var(--brand-accent);color:var(--brand-paper)}.growth-note{display:block;color:var(--brand-muted);font-size:14px;line-height:1.8}.verification-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0 2px;font-size:14px;color:var(--brand-muted)}.verification-row .is-verified{color:var(--brand-accent-ink)}
@media(max-width:360px){.trust-page{padding-left:9px;padding-right:9px}
.record-tabs{gap:22px}
.credit-sheet{padding-left:14px;padding-right:14px}
.pending-title{font-size:14px}
}
@media(min-width:768px){.trust-page{max-width:760px;padding:16px 22px 30px}
.credit-toolbar{height:43px}
.credit-content{border-radius:10px}
.sheet-scroll{max-height:520px}
}

</style>
