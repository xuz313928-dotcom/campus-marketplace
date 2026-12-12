<template>
  <view class="page reservation-detail" :class="{ 'has-trade-bar': hasTradeAction }">
    <PageHeader title="预约详情"><template #actions>
      <view class="detail-toolbar"><button class="reservation-back quiet-button" role="button" tabindex="0" aria-label="返回预约列表" @keydown.enter.prevent="go('/pages/messages/index?section=reservations')" @keydown.space.prevent="go('/pages/messages/index?section=reservations')" @click="go('/pages/messages/index?section=reservations')"><text>预约</text></button><text class="reservation-reference">#{{ id || '—' }}</text><button class="quiet-button" role="button" tabindex="0" aria-label="刷新预约" :disabled="busy || loading" @keydown.enter.prevent="load" @keydown.space.prevent="load" @click="load"><uni-icons type="refreshempty" size="18" color="var(--brand-muted)"/><text>刷新</text></button></view>
    </template></PageHeader>
    <view v-if="needsSync" class="inline-notice sync-notice" role="status">正在核对上次操作结果，请稍候</view>
    <StatePanel v-if="loading" state="loading" title="正在同步预约" />
    <StatePanel v-else-if="error" state="error" title="预约加载失败" :description="error" action-text="重新加载" @action="load"/>
    <template v-else-if="item">
      <view class="trade-spread">
      <view class="status-panel" :class="{ 'status-closed': progress.closed }">
        <view class="status-heading"><view class="status-icon"><uni-icons :type="progress.closed ? 'closeempty' : finished ? 'checkmarkempty' : 'calendar'" :size="24" color="var(--brand-ink)"/></view><view class="status-copy"><text class="status-title" role="heading" aria-level="2">{{ item.statusLabel || statusText(item.status) }}</text><text v-if="!finished&&!progress.closed" class="next-step">{{ nextStep }}</text></view></view>
        <view class="status-meta"><text>{{ item.viewerRole === 'SELLER' ? '我是卖家' : item.viewerRole === 'BUYER' ? '我是买家' : '交易查看' }}</text></view>
        <view class="progress-steps"><uni-steps :options="progress.options" :active="progress.active" :active-icon="progress.closed ? 'closeempty' : 'checkbox-filled'" :active-color="progress.closed ? 'var(--brand-muted)' : 'var(--brand-ink)'" deactive-color="var(--brand-muted)"/></view>
      </view>

      <view class="reservation-layout">
        <view class="reservation-main">
      <view v-scroll-reveal="{key:'meeting:'+id,replay:true}" class="detail-card meeting-card">
        <view class="section-heading"><text>见面安排</text></view>
        <view class="meeting-row"><view class="meeting-icon"><uni-icons type="calendar" size="20" color="var(--brand-accent-ink)"/></view><view class="meeting-copy"><text class="meeting-label">见面时间</text><text class="meeting-value meeting-time">{{ time(item.meetupTime) }}</text></view></view>
        <view class="meeting-row"><view class="meeting-icon"><uni-icons type="location" size="20" color="var(--brand-accent-ink)"/></view><view class="meeting-copy"><text class="meeting-label">见面地点</text><text class="meeting-value">{{ item.meetupPlace || '暂未填写' }}</text><text v-if="item.meetupAddress&&item.meetupAddress!==item.meetupPlace" class="meeting-address">{{item.meetupAddress}}</text></view></view>
        <view class="meeting-location-actions"><button v-if="hasNavigation" class="location-navigate-button" :disabled="busy||loading||locationBusy" :loading="locationAction==='navigate'" @click="navigateMeetup"><uni-icons type="paperplane" size="17" color="var(--brand-ink)"/><text>导航到见面地点</text></button><button class="location-copy-button" :disabled="busy||loading||locationBusy||!locationText" :loading="locationAction==='copy'" @click="copyMeetupPlace"><uni-icons type="link" size="16" color="var(--brand-muted)"/><text>复制地点</text></button></view>
        <view v-if="locationError" class="error location-error" role="alert">{{locationError}}</view>
        <view v-if="item.expireAt && item.status === 'PENDING_SELLER'" class="deadline"><uni-icons type="info" size="15" color="var(--brand-accent-ink)"/><text>卖家需在 {{ time(item.expireAt) }} 前接受</text></view>
        <button class="goods-link" @click="go('/pages/goods/detail?id=' + item.goodsId)"><image v-if="item.goodsCoverImage && failedCover !== item.goodsCoverImage" class="meeting-cover" :src="media(item.goodsCoverImage)" mode="aspectFill" @error="failedCover=item.goodsCoverImage"/><view v-else class="goods-icon"><uni-icons type="shop" size="22" color="var(--brand-muted)"/></view><view class="goods-copy"><text class="goods-name">{{ item.title }}</text><text class="goods-amount">线下结算 <text>¥{{ money(item.price) }}</text></text></view></button>
      </view>

      <view v-if="finished" class="detail-card review-card">
        <ReviewComposer v-if="canReviewReservation(item)" v-model:rating="stars" v-model:content="content" :disabled="busy" :submitting="operation === 'reviews'" :require-content="false" :target-label="item.viewerRole === 'SELLER' ? '买家' : '卖家'" :deadline-text="item.reviewDeadline ? '评价截止：' + time(item.reviewDeadline) : ''" :error="actionArea === 'review' ? actionError : ''" @submit="review">
          <template #tags><text class="form-label">体验标签 <text>选填</text></text><view class="suggested-tags"><button v-for="tag in suggestedTags" :key="tag" class="tag-choice" :class="{ chosen: selectedTags.includes(tag) }" :disabled="busy" @click="toggleTag(tag)"><uni-icons v-if="selectedTags.includes(tag)" type="checkmarkempty" size="12" color="var(--brand-accent-ink)"/>{{ tag }}</button></view><uni-easyinput v-model="tags" :cursor-spacing="32" :adjust-position="true" @focus="focusField('tags')" @blur="blurField('tags')" :maxlength="200" :disabled="busy" primary-color="var(--brand-accent)" placeholder="也可自填，用顿号或逗号分隔"/></template>
        </ReviewComposer>
        <template v-else><view class="section-heading"><text>交易互评</text><uni-icons type="star" size="20" color="var(--brand-accent-ink)"/></view><view class="review-unavailable">{{ reviewUnavailableText(item) }}</view></template>
        
        <view v-if="!item.reviews?.length" class="review-empty">暂无公开评价</view>
        <view v-for="(entry, index) in item.reviews" :key="index" v-scroll-reveal="{key:'reservation-review:'+id+':'+index,replay:true,stagger:true}" class="review-entry"><view class="review-heading"><view class="review-author">{{ reviewRole(entry) === 'BUYER' ? '买家评价' : reviewRole(entry) === 'SELLER' ? '卖家评价' : '交易评价' }}<text v-if="reviewRole(entry) === item.viewerRole" class="my-review">我的评价</text></view><uni-rate :value="Number(entry.stars)" :size="16" :margin="3" readonly active-color="var(--brand-accent-ink)"/></view><view v-if="entry.tags" class="review-tags"><uni-tag v-for="tag in splitTags(entry.tags)" :key="tag" :text="tag" custom-style="background:#fff8df;border-color:#fff8df;color:#7b662c;font-size:12px;"/></view><view class="safe-text review-content">{{ entry.content || '未填写文字评价' }}</view></view>
      </view>

      <view v-if="finished" class="detail-card credit-card">
        <view class="section-heading"><text>履约信用</text><button class="quiet-button" @click="go('/pages/credit/index')">我的信用</button></view>
        <text class="credit-message">{{ creditMessage }}</text><view v-if="item.creditEligibleAt" class="credit-deadline"><uni-icons type="calendar" size="16" color="var(--brand-accent-ink)"/><text>观察期截止 {{ time(item.creditEligibleAt) }}</text></view>
      </view>

        </view>
        <view class="reservation-actions">
      <view v-if="!progress.closed" class="detail-card confirmation-card">
        <view class="section-heading"><text>双方交付确认</text><text class="section-meta">{{ Number(!!item.buyerConfirmed) + Number(!!item.sellerConfirmed) }} / 2 已确认</text></view>
        <view class="confirmation-grid">
          <view class="confirmation-person" :class="{ confirmed: item.buyerConfirmed }"><view class="confirmation-heading"><uni-icons :type="item.buyerConfirmed ? 'checkbox-filled' : 'person'" size="21" :color="item.buyerConfirmed ? 'var(--brand-accent-ink)' : 'var(--brand-muted)'"/><text>买家{{ item.viewerRole === 'BUYER' ? ' · 我' : '' }}</text></view><text class="confirmation-status">{{ item.buyerConfirmed ? '已确认收到物品' : item.status === 'PENDING_SELLER' ? '接受预约后再确认' : '待验货并确认收到' }}</text></view>
          <view class="confirmation-person" :class="{ confirmed: item.sellerConfirmed }"><view class="confirmation-heading"><uni-icons :type="item.sellerConfirmed ? 'checkbox-filled' : 'shop'" size="21" :color="item.sellerConfirmed ? 'var(--brand-accent-ink)' : 'var(--brand-muted)'"/><text>卖家{{ item.viewerRole === 'SELLER' ? ' · 我' : '' }}</text></view><text class="confirmation-status">{{ item.sellerConfirmed ? '已确认交付并收款' : item.status === 'PENDING_SELLER' ? '接受预约后再确认' : '待交付并确认收款' }}</text></view>
        </view>
        <view v-if="item.pendingCaseCount > 0" class="inline-notice">{{ reservationDisputeNotice(item) }}</view>
        <view v-if="item.cancelRequesterId" class="inline-notice">取消申请：{{ item.cancelReason || '申请取消本次预约' }}<text v-if="!has('respondCancel')" class="cancel-response-note">等待对方处理</text></view>
        
        
        <view v-if="actionArea === 'trade' && actionError" class="error action-error">{{ actionError }}</view>
        <view v-if="has('reject') || has('cancel') || has('requestCancel')" class="cancel-section">
          <button class="details-toggle cancel-toggle" :disabled="busy" @click="toggleCancel"><text>{{ has('reject') ? '无法赴约？处理预约' : '计划有变？取消预约' }}</text></button>
          <view v-if="cancelOpen" class="cancel-form"><text class="form-label">{{ has('reject') ? '拒绝' : '取消' }}原因 <text>选填</text></text><uni-easyinput v-model="reason" :cursor-spacing="32" :adjust-position="true" @focus="focusField('reason')" @blur="blurField('reason')" :maxlength="200" :disabled="busy" primary-color="var(--brand-accent)" placeholder="原因（选填）"/><button class="secondary-button wide-button" :disabled="busy" :loading="operation === 'reject' || operation === 'cancel'" @click="cancelReservation">{{ has('reject') ? '拒绝预约' : has('requestCancel') ? '申请协商取消' : '取消预约' }}</button></view>
        </view>
      </view>

    <view v-if="showTradeBar" class="trade-action-bar"><view class="trade-action-inner"><template v-if="tradeAction === 'respondCancel'"><button class="secondary-button" :disabled="busy" :loading="operation === 'cancel-respond' && cancelResponse === true" @click="respondCancel(true)">同意取消</button><button class="primary-button" :disabled="busy" :loading="operation === 'cancel-respond' && cancelResponse === false" @click="respondCancel(false)">继续交易</button></template><button v-else-if="tradeAction === 'accept'" class="primary-button" :loading="operation === 'accept'" :disabled="busy" @click="acceptReservation">接受预约</button><button v-else-if="tradeAction === 'confirm'" class="primary-button" :loading="operation === 'confirm'" :disabled="busy" @click="confirmDelivery">{{ item.viewerRole === 'SELLER' ? '确认已交付并收款' : '确认已验货并收到' }}</button></view></view>
      <view class="detail-card assistant-card"><SupportEntry :reservation-id="item.id" compact/></view>
      <view class="reservation-history">
      <view class="detail-card case-card">
        <view class="case-toolbar"><button class="details-toggle" @click="toggleCases"><view><text class="section-title">争议与证据</text><text class="section-description">{{ item.cases?.length ? item.cases.length + ' 条记录' : '' }}{{ item.pendingCaseCount > 0 ? ' · ' + item.pendingCaseCount + ' 起待处理' : '' }}</text></view></button><button v-if="has('report')" class="quiet-button case-open-button" :disabled="busy" @click="toggleCaseForm">{{ caseOpen ? '收起表单' : '提交争议' }}</button></view>
        <view v-if="casesOpen || caseOpen" class="case-details">
          <text v-if="!item.cases?.length && !caseOpen" class="field-note">暂无争议记录</text>
          <view v-if="caseOpen && has('report')" class="case-form"><text class="form-label">发生了什么？</text><uni-easyinput v-model="caseDescription" :cursor-spacing="32" :adjust-position="true" @focus="focusField('caseDescription')" @blur="blurField('caseDescription')" type="textarea" :maxlength="1000" :disabled="busy" primary-color="var(--brand-accent)" placeholder="问题经过和诉求"/><view class="thumbs"><view v-for="(url, index) in evidence" :key="url" class="evidence-item"><ProtectedImage class="thumb" :src="url"/><button class="remove-image" :disabled="busy" @click="evidence.splice(index, 1)">移除</button></view></view><view v-if="actionArea === 'case' && actionError" class="error action-error">{{ actionError }}</view><view class="form-actions"><button class="secondary-button" :disabled="busy || evidence.length >= 6" :loading="operation === 'upload'" @click="addEvidence"><uni-icons type="camera" size="17" color="var(--brand-muted)"/>上传凭证 {{ evidence.length }}/6</button><button class="primary-button" :disabled="busy" :loading="operation === 'case'" @click="submitCase">提交平台处理</button></view><text class="field-note"></text></view>
          <view v-for="entry in item.cases || []" :key="entry.id" class="case-entry"><view class="case-heading"><StatusPill :text="caseStatus(entry)" :tone="entry.status === 'PENDING' ? 'warning' : 'neutral'"/><text class="field-note">{{ time(entry.createdAt) }}</text></view><view class="safe-text case-description">{{ entry.description }}</view><view class="thumbs"><ProtectedImage v-for="attachment in entry.evidence || []" :key="attachment.url || attachment" class="thumb" :src="attachment.url || attachment"/></view><view v-for="(attachment, index) in entry.evidence || []" :key="attachment.id || index" class="evidence-caption">{{ evidenceLabels[attachment.validity] || '待评估' }} · {{ attachment.reviewReason || attachment.description || '图片凭证' }}</view><button v-if="entry.status === 'PENDING' || entry.appealStatus === 'PENDING'" class="secondary-button inline-button" :disabled="busy" :loading="operation === 'append-evidence'" @click="appendEvidence(entry.id)">补充证据</button><view v-if="entry.decisionReason" class="inline-notice">处理说明：{{ entry.decisionReason }}</view><view v-if="entry.appealStatus" class="inline-notice">申诉状态：{{ appealLabels[entry.appealStatus] || entry.appealStatus }}<view v-if="entry.appealReason">{{ entry.appealReason }}</view><view v-if="entry.appealNote">复核说明：{{ entry.appealNote }}</view></view><button v-else-if="canRequestCaseAppeal(entry)" class="secondary-button inline-button" :disabled="busy" @click="openAppeal(entry.id)">{{ appealId === entry.id ? '收起申诉' : '申请复核' }}</button><view v-if="appealId === entry.id" class="appeal-form"><text class="form-label">复核理由</text><uni-easyinput v-model="appealReason" :cursor-spacing="32" :adjust-position="true" @focus="focusField('appealReason')" @blur="blurField('appealReason')" type="textarea" :maxlength="500" :disabled="busy" primary-color="var(--brand-accent)" placeholder="复核理由"/><button class="primary-button wide-button" :disabled="busy" :loading="operation === 'appeal'" @click="appeal(entry.id)">提交申诉</button></view></view>
          <view v-if="actionArea === 'appeal' && actionError" class="error action-error">{{ actionError }}</view>
        </view>
      </view>
      <view class="detail-card records-card"><button class="details-toggle" @click="recordsOpen = !recordsOpen"><view><text class="section-title">交易记录</text></view><view class="record-count"><text>{{ item.events?.length || 0 }}</text></view></button><view v-if="recordsOpen" class="records-content"><view v-if="item.events?.length" class="timeline"><view v-for="(event, index) in item.events" :key="index" v-scroll-reveal="{key:'reservation-event:'+id+':'+index,replay:true,stagger:true}" class="timeline-item"><text class="safe-text">{{ event.note }}</text><text class="event-time">{{ time(event.createdAt) }}</text></view></view><text v-else class="field-note">暂无交易记录</text></view></view>
      </view>
        </view>
      </view>
      </view>
    </template>
  </view>
</template>
<script setup>
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import SupportEntry from '../../components/SupportEntry.vue';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { onLoad, onShow, onHide } from '@dcloudio/uni-app';
import PageHeader from '../../components/PageHeader.vue';
import ProtectedImage from '../../components/ProtectedImage.vue';
import ReviewComposer from '../../components/ReviewComposer.vue';
import StatePanel from '../../components/StatePanel.vue';
import StatusPill from '../../components/StatusPill.vue';
import { reservationGuidance, reservationDisputeNotice, creditMessage as describeCredit, canReviewReservation } from '../../lib/transaction.mjs';
import { reservationProgress, reservationNextStep, isFinishedReservation, normalizeReviewTags, buildReservationReview, reviewUnavailableText, reservationReviewRole, reservationCaseStatus, canRequestCaseAppeal } from '../../lib/reservation-ui.mjs';
import { auth, request, requireAuth, go, media, money, time, statusText, confirm, notify, uploadImages } from '../../lib/api';
import { pageAccount, createPageSession } from '../../lib/page-session.mjs';
import { navigateToMeetup, navigationAvailable } from '../../lib/meetup-location.mjs';

const evidenceLabels = { VALID: '证据已采纳', INVALID: '证据未采纳', DOUBTFUL: '证据存疑' };
const appealLabels = { PENDING: '待复核', OVERTURNED: '已改判', MAINTAINED: '维持原裁决' };
const suggestedTags = ['守时守约', '描述真实', '沟通顺畅', '交易顺利'];

const failedCover = ref('');
const id = ref(''), item = ref(null), loading = ref(false), operation = ref(''), error = ref('');
const actionError = ref(''), actionArea = ref(''), reason = ref(''), cancelOpen = ref(false);
const stars = ref(5), tags = ref(''), content = ref(''), caseOpen = ref(false), caseDescription = ref(''), evidence = ref([]), appealId = ref(''), appealReason = ref('');
const needsSync = ref(false);
const busy = computed(() => !!operation.value || needsSync.value);
const has = action => !!item.value?.actions?.includes(action);
const progress = computed(() => reservationProgress(item.value));
const finished = computed(() => isFinishedReservation(item.value));
const guidance = computed(() => item.value ? reservationGuidance(item.value) : '');
const creditMessage = computed(() => describeCredit(item.value?.creditStatus));
const selectedTags = computed(() => splitTags(tags.value));
const casesOpen = ref(false), recordsOpen = ref(false), cancelResponse = ref(null);
const locationAction=ref(''),locationError=ref('');
const locationBusy=computed(()=>!!locationAction.value);
const hasNavigation=computed(()=>navigationAvailable(item.value));
const locationText=computed(()=>[item.value?.meetupPlace,item.value?.meetupAddress].map(value=>String(value||'').trim()).filter((value,index,values)=>value&&values.indexOf(value)===index).join('\n'));
const nextStep = computed(() => {
  const value = item.value;
  if (!value) return '';
  if (value.pendingCaseCount > 0 || value.cancelRequesterId) return reservationNextStep(value);
  if (finished.value) return canReviewReservation(value) ? '交付已完成，写下你的真实体验' : '查看双方评价与履约信用进度';
  return reservationNextStep(value);
});
const tradeAction = computed(() => {
  if (!item.value || progress.value.closed || finished.value) return '';
  return has('respondCancel') ? 'respondCancel' : has('accept') ? 'accept' : has('confirm') ? 'confirm' : '';
});
const editingField = ref('');
const hasTradeAction = computed(() => !!tradeAction.value && !loading.value && !error.value);
const showTradeBar = computed(() => hasTradeAction.value && !editingField.value);
function focusField(field) { editingField.value = field; }
function blurField(field) { if (editingField.value === field) editingField.value = ''; }
function dismissEditor(fields) {
  if (!fields.includes(editingField.value)) return;
  editingField.value = '';
  if (typeof uni !== 'undefined' && typeof uni.hideKeyboard === 'function') uni.hideKeyboard();
}
function toggleCancel() {
  cancelOpen.value = !cancelOpen.value;
  if (!cancelOpen.value) dismissEditor(['reason']);
}
function toggleCaseForm() {
  caseOpen.value = !caseOpen.value;
  casesOpen.value = true;
  if (!caseOpen.value) dismissEditor(['caseDescription']);
}
let loadVersion = 0, visible = false, operationVersion = 0, decisionPending = false, locationVersion = 0, detachedOperation = 0;
const session = createPageSession(() => pageAccount(auth));

async function fetchItem() {
  const version = ++loadVersion, ticket = session.capture();
  if (!id.value) { error.value = '预约编号缺失，请返回预约列表重新进入。'; return; }
  if (!requireAuth()) { item.value = null; return; }
  loading.value = true;
  error.value = '';
  try {
    const result = await request('/meetups/' + id.value);
    if (version === loadVersion && session.isCurrent(ticket)) item.value = result;
  } catch (e) {
    if (version === loadVersion && session.isCurrent(ticket)) { item.value = null; error.value = e.message || '预约加载失败，请重试'; }
  } finally {
    if (version === loadVersion && session.isCurrent(ticket)) loading.value = false;
  }
}
function load() { if (!busy.value && !loading.value) return fetchItem(); }
function clearLocationInteraction(){
  locationVersion++;locationAction.value='';locationError.value='';
}
async function navigateMeetup(){
  if(busy.value||loading.value||locationBusy.value||!item.value||!navigationAvailable(item.value))return;
  const ticket=session.capture(),reservationId=id.value,version=++locationVersion,record=item.value;
  const current=()=>session.isCurrent(ticket)&&id.value===reservationId&&locationVersion===version;
  locationAction.value='navigate';locationError.value='';
  try{await navigateToMeetup(record);}
  catch(e){if(current()){locationError.value=e.message||'暂时无法打开地图，请复制地点后在地图中搜索。';notify(locationError.value);}}
  finally{if(current())locationAction.value='';}
}
async function copyMeetupPlace(){
  if(busy.value||loading.value||locationBusy.value||!locationText.value)return;
  const ticket=session.capture(),reservationId=id.value,version=++locationVersion,text=locationText.value;
  const current=()=>session.isCurrent(ticket)&&id.value===reservationId&&locationVersion===version;
  locationAction.value='copy';locationError.value='';
  try{
    await new Promise((resolve,reject)=>uni.setClipboardData({data:text,success:resolve,fail:reject}));
    if(current())notify('地点已复制，可粘贴到地图中搜索');
  }catch(e){if(current()){locationError.value='复制地点失败，请长按地点文字复制或稍后重试。';notify(locationError.value);}}
  finally{if(current())locationAction.value='';}
}
function showActionError(message, area) { actionError.value = message; actionArea.value = area; notify(message); }
async function runOperation(key, area, work, prompt, refreshOnError = true) {
  if (busy.value || loading.value || !item.value) return;
  const ticket = session.capture(), reservationId = id.value, version = ++operationVersion;
  const operationCurrent = () => session.isCurrent(ticket) && id.value === reservationId && version === operationVersion;
  const isCurrent = () => operationCurrent() && detachedOperation !== version;
  operation.value = key;
  actionError.value = '';
  actionArea.value = area;
  try {
    if (prompt) {
      decisionPending = true;
      const accepted = await confirm(prompt.title, prompt.content);
      if (!isCurrent()) return;
      decisionPending = false;
      if (!accepted) return;
    }
    if (!isCurrent()) return;
    await work(isCurrent);
  } catch (e) {
    if (!isCurrent() || /^choose(?:Image|Media):fail(?:\s+|:)cancel(?:led)?$/i.test(String(e?.errMsg || '').trim())) return;
    showActionError(e.message || '操作未完成，请稍后重试', area);
    if (refreshOnError) await fetchItem();
  } finally {
    if (operationCurrent()) {
      // 已发送的请求继续保留操作锁；离页结果只在重新取到真实预约后开放下一步。
      if (detachedOperation === version) {
        needsSync.value = true;
        if (visible) {
          await fetchItem();
          if (operationCurrent() && visible) needsSync.value = false;
        }
      }
      if (operationCurrent()) { operation.value = ''; decisionPending = false; }
    }
  }
}
function act(action, body = {}, prompt) {
  const allowed = action === 'cancel' ? has('cancel') || has('requestCancel') : action === 'cancel-respond' ? has('respondCancel') : has(action);
  if (!allowed) { notify('当前状态已变化，请刷新后重试'); return; }
  return runOperation(action, 'trade', async isCurrent => {
    const result = await request(`/meetups/${id.value}/${action}`, 'POST', body);
    if (!isCurrent()) return;
    item.value = result;
    cancelOpen.value = false;
    dismissEditor(['reason']);
    reason.value = '';
    notify(action === 'confirm' ? '你的交付确认已记录' : '预约已更新');
  }, prompt);
}
function acceptReservation() { if (!item.value || !has('accept')) return; return act('accept', {}, { title: '接受这次预约', content: `请确认可以在 ${time(item.value.meetupTime)} 到 ${item.value.meetupPlace} 见面。接受后取消需要双方协商。` }); }
function confirmDelivery() { if (!item.value || !has('confirm')) return; return act('confirm', {}, { title: '确认线下交付', content: item.value.viewerRole === 'SELLER' ? '请核实已交付商品，并且约定款项确已到账。确认后不可撤回。' : '请核实已当面验货并收到商品。确认后不可撤回。' }); }
function cancelReservation() {
  const reject = has('reject'), negotiate = has('requestCancel');
  return act(reject ? 'reject' : 'cancel', { reason: reason.value.trim() }, {
    title: reject ? '拒绝这次预约' : negotiate ? '申请协商取消' : '取消这次预约',
    content: negotiate ? '申请后需要对方同意，预约才会取消。协商期间不能确认交付。是否发起申请？' : '操作后本次预约结束，商品会释放。之后仍需交易时，需要重新预约。是否继续？',
  });
}
function respondCancel(accept) { if (busy.value || loading.value) return; cancelResponse.value = accept; return act('cancel-respond', { accept }, { title: accept ? '同意取消预约' : '继续这次交易', content: accept ? '同意后预约结束，商品会释放。双方仍需交易时，需要重新预约。' : '将拒绝本次取消申请，继续原预约的交付流程。请先与对方沟通好见面安排。' }); }
function splitTags(value) { return normalizeReviewTags(value).split('、').filter(Boolean); }
function toggleTag(tag) {
  if (busy.value) return;
  const current = splitTags(tags.value);
  const result = current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag];
  if (result.join('、').length > 200) { notify('评价标签不能超过 200 字'); return; }
  tags.value = result.join('、');
}
async function review() {
  if (busy.value || loading.value) return;
  if (!item.value || !canReviewReservation(item.value)) { notify('当前暂不可评价，请刷新交易状态'); return; }
  let body;
  try { body = buildReservationReview(stars.value, tags.value, content.value); } catch (e) { showActionError(e.message, 'review'); return; }
  return runOperation('reviews', 'review', async isCurrent => {
    if (!item.value || !canReviewReservation(item.value)) throw Error('评价窗口已结束或状态已变化，请查看最新预约');
    const result = await request(`/meetups/${id.value}/reviews`, 'POST', body);
    if (!isCurrent()) return;
    item.value = result;
    tags.value = ''; content.value = '';
    notify('评价已提交，按互评规则公开');
  }, { title: `提交 ${body.stars} 星评价`, content: '评价提交后不支持修改。双方都评价后，或评价窗口结束后公开。确认提交吗？' });
}
function addEvidence() {
  if (evidence.value.length >= 6) return;
  return runOperation('upload', 'case', async isCurrent => {
    const urls = await uploadImages('general', 6 - evidence.value.length);
    if (isCurrent()) evidence.value.push(...urls);
  }, null, false);
}
function submitCase() {
  if (!has('report')) return;
  if (!caseDescription.value.trim() || caseDescription.value.trim().length > 1000) { showActionError('请填写 1000 字以内的争议说明', 'case'); return; }
  return runOperation('case', 'case', async isCurrent => {
    await request(`/meetups/${id.value}/cases`, 'POST', { description: caseDescription.value.trim(), attachments: evidence.value });
    if (!isCurrent()) return;
    caseOpen.value = false; dismissEditor(['caseDescription']); caseDescription.value = ''; evidence.value = [];
    notify('争议已提交'); await fetchItem();
  });
}
function toggleCases() {
  const close = casesOpen.value || caseOpen.value;
  casesOpen.value = !close;
  if (close) { caseOpen.value = false; dismissEditor(['caseDescription', 'appealReason']); }
}
function openAppeal(caseId) { dismissEditor(['appealReason']); if (appealId.value !== caseId) appealReason.value = ''; appealId.value = appealId.value === caseId ? '' : caseId; }
function appeal(caseId) {
  if (!appealReason.value.trim() || appealReason.value.trim().length > 500) { showActionError('请填写 500 字以内的复核理由', 'appeal'); return; }
  return runOperation('appeal', 'appeal', async isCurrent => {
    await request(`/meetups/cases/${caseId}/appeal`, 'POST', { reason: appealReason.value.trim() });
    if (!isCurrent()) return;
    appealId.value = ''; dismissEditor(['appealReason']); appealReason.value = ''; notify('申诉已提交'); await fetchItem();
  });
}
function appendEvidence(caseId) {
  return runOperation('append-evidence', 'appeal', async isCurrent => {
    const urls = await uploadImages('general', 3);
    for (const url of urls) {
      if (!isCurrent()) return;
      await request(`/meetups/cases/${caseId}/evidence`, 'POST', { url, description: '补充交易凭证' });
    }
    if (!isCurrent()) return;
    await fetchItem();
    if (isCurrent()) notify('补充证据已提交');
  });
}
const caseStatus = reservationCaseStatus;
const reviewRole = entry => reservationReviewRole(entry, item.value);
onLoad(options => { if(id.value!==(options.id||''))clearLocationInteraction();id.value = options.id || ''; });
watch(() => pageAccount(auth), () => {
  session.invalidate(); loadVersion++;clearLocationInteraction();
  item.value = null; loading.value = false; operation.value = ''; error.value = ''; editingField.value = ''; needsSync.value = false;
  actionError.value = ''; actionArea.value = ''; reason.value = ''; cancelOpen.value = false;
  stars.value = 5; tags.value = ''; content.value = ''; caseOpen.value = false;
  caseDescription.value = ''; evidence.value = []; appealId.value = ''; appealReason.value = '';
  casesOpen.value = false; recordsOpen.value = false; cancelResponse.value = null; decisionPending = false;
  if (visible && auth.accessToken) load();
}, { flush: 'sync' });
onShow(async () => {
  visible = true;
  if (operation.value) return;
  if (needsSync.value) {
    const ticket = session.capture();
    await fetchItem();
    if (visible && session.isCurrent(ticket)) needsSync.value = false;
  } else await load();
});
onHide(() => {
  visible = false; loadVersion++; loading.value = false; editingField.value = '';clearLocationInteraction();
  // 离开页面后不再接受旧确认框；图片选择器的临时隐藏不会打断上传。
  if (decisionPending) { operationVersion++; decisionPending = false; operation.value = ''; }
  else if (operation.value && !['upload', 'append-evidence'].includes(operation.value)) {
    detachedOperation = operationVersion;
    needsSync.value = true;
  }
});
onBeforeUnmount(() => { session.invalidate(); loadVersion++;clearLocationInteraction(); });
</script>
<style scoped>
.meeting-cover{flex:none;width:80px;height:80px}
.meeting-address{display:block;margin-top:5px;font-size:14px;line-height:1.6;color:var(--brand-muted);overflow-wrap:anywhere}
.meeting-location-actions{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px 46px}
.reservation-detail .location-navigate-button,.reservation-detail .location-copy-button{display:flex;align-items:center;justify-content:center;gap:5px;min-height:44px;padding:9px 12px;border-radius:8px;font-size:14px;font-weight:500;line-height:1.5}
.reservation-detail .location-navigate-button{background:var(--brand-accent);color:var(--brand-paper)}.reservation-detail .location-copy-button{background:var(--brand-fill);color:var(--brand-muted)}
.location-unmarked{display:block;margin:-2px 0 12px 46px;font-size:14px;color:var(--brand-muted);line-height:1.65}.location-error{margin:9px 0 14px}
@media(max-width:360px){.meeting-location-actions{margin-left:0}.location-unmarked{margin-left:0}}
.reservation-detail.page{box-sizing:border-box;max-width:720px;padding:0 12px calc(24px + env(safe-area-inset-bottom));color:var(--brand-ink);font-size:14px;line-height:1.6;background:var(--brand-canvas)}
.reservation-detail.page.has-trade-bar{padding-bottom:calc(100px + env(safe-area-inset-bottom))}
.detail-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 3px;color:var(--brand-muted);font-size:14px}.reservation-number{font-variant-numeric:tabular-nums;color:var(--brand-ink);margin-left:4px}
.reservation-detail .quiet-button{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:44px;margin:0;padding:6px 3px;background:transparent;color:var(--brand-muted);font-size:14px;font-weight:400;line-height:1.5;border-radius:6px}
.status-panel{padding:16px 14px;background:var(--brand-paper);border-radius:6px;margin-bottom:10px;}.status-heading{display:flex;align-items:flex-start;gap:12px}.status-icon{width:34px;height:34px;border-radius:5px;display:flex;align-items:center;justify-content:center;background:var(--brand-canvas);flex-shrink:0;}.status-copy{min-width:0;flex:1}.status-title{display:block;color:var(--brand-ink);font-size:21px;line-height:1.35;font-weight:650;overflow-wrap:anywhere;}.next-step{display:block;margin-top:7px;color:var(--brand-accent-ink);font-size:14px;line-height:1.7}.status-meta{display:flex;justify-content:space-between;gap:12px;margin-top:17px;font-size:14px;color:var(--brand-muted);flex-wrap:wrap}.status-closed{background:var(--brand-paper)}.status-closed .status-icon{background:var(--brand-fill)}.status-closed .next-step,.status-closed .status-meta{color:var(--brand-muted)}
.progress-steps{margin:14px -4px 0;padding-top:12px;border-top:1px solid var(--brand-line);}.status-closed .progress-steps{border-color:var(--brand-line)}.progress-steps :deep(.uni-steps__row-title){font-size:14px}.progress-steps :deep(.uni-steps__row-desc){margin-top:0}
.detail-card{padding:14px;margin-bottom:8px;border-radius:6px;background:var(--brand-paper);min-width:0;}.reservation-detail .section-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 15px;font-size:14px;line-height:1.5;font-weight:650;color:var(--brand-ink);flex-wrap:wrap;margin-bottom:12px;}.section-meta{font-size:14px;font-weight:400;color:var(--brand-muted)}.section-title{display:block;font-size:15px;font-weight:650;color:var(--brand-ink);line-height:1.5}.section-description{display:block;font-size:14px;font-weight:400;color:var(--brand-muted);margin-top:3px;line-height:1.6}
.meeting-row{display:flex;align-items:center;gap:12px;margin:16px 0}.meeting-icon{width:34px;height:34px;border-radius:8px;background:var(--brand-fill);display:flex;align-items:center;justify-content:center;flex-shrink:0}.meeting-copy{min-width:0;flex:1}.meeting-label{display:block;font-size:14px;line-height:1.5;color:var(--brand-muted)}.meeting-value{display:block;margin-top:3px;font-size:14px;color:var(--brand-ink);line-height:1.6;overflow-wrap:anywhere}.meeting-time{font-size:17px;font-weight:650;font-variant-numeric:tabular-nums}.deadline{display:flex;align-items:flex-start;gap:6px;padding:10px 11px;border-radius:8px;background:var(--brand-fill);color:var(--brand-accent-ink);font-size:14px;line-height:1.6}.deadline>text:not(.uni-icons){min-width:0;flex:1}
.reservation-detail .goods-link{display:flex;align-items:center;gap:11px;width:100%;min-height:64px;margin:16px 0 0;padding:14px 0 6px;border-top:1px solid var(--brand-line);border-radius:0;background:transparent;text-align:left;line-height:1.5}.goods-icon{width:42px;height:42px;border-radius:8px;background:var(--brand-canvas);display:flex;align-items:center;justify-content:center;flex-shrink:0}.goods-copy{min-width:0;flex:1}.goods-name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;font-weight:600;line-height:1.6;overflow-wrap:anywhere;color:var(--brand-ink)}.goods-amount{display:block;overflow-wrap:anywhere;font-size:14px;color:var(--brand-muted);margin-top:3px;font-weight:400}.goods-amount>text{font-size:16px;font-weight:700;color:var(--brand-ink);margin-left:5px;font-variant-numeric:tabular-nums}.reservation-detail .field-note{display:block;font-size:14px;color:var(--brand-muted);line-height:1.7;margin:9px 0 0;overflow-wrap:anywhere}.amount-note{margin-top:7px!important}
.confirmation-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.confirmation-person{padding:13px 10px;border-radius:8px;background:var(--brand-canvas);min-width:0}.confirmation-heading{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;color:var(--brand-ink)}.confirmation-status{display:block;margin-top:9px;font-size:14px;line-height:1.7;color:var(--brand-muted);overflow-wrap:anywhere}.confirmation-person.confirmed{background:var(--brand-fill)}.confirmed .confirmation-status,.confirmed .confirmation-heading{color:var(--brand-accent-ink)}.inline-notice{padding:11px 12px;margin-top:13px;background:var(--brand-fill);border-radius:8px;color:var(--brand-muted);font-size:14px;line-height:1.8;overflow-wrap:anywhere}.closed-note{display:flex;align-items:flex-start;gap:7px;padding:6px 5px 16px;color:var(--brand-muted);font-size:14px;line-height:1.8}.closed-note>text:not(.uni-icons){min-width:0;flex:1}
.reservation-detail .details-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:44px;margin:0;padding:0;border-radius:0;background:transparent;text-align:left;line-height:1.6;font-weight:400;color:var(--brand-muted);font-size:14px}.details-toggle>view:first-child{min-width:0;flex:1}.cancel-section{margin-top:13px;border-top:1px solid var(--brand-line)}.reservation-detail .cancel-toggle{min-height:45px;color:var(--brand-muted);font-size:14px}.cancel-form{padding:0 0 3px}.form-label{display:block;margin:15px 0 9px;font-size:14px;font-weight:600;color:var(--brand-ink)}.form-label>text{font-size:14px;font-weight:400;color:var(--brand-muted);margin-left:5px}
.reservation-detail .primary-button,.reservation-detail .secondary-button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:44px;min-width:0;margin:0;padding:10px 13px;border-radius:4px;font-size:14px;font-weight:600;line-height:1.6;overflow-wrap:anywhere;}.reservation-detail .primary-button{background:var(--brand-accent);color:var(--brand-paper)}.reservation-detail .secondary-button{background:var(--brand-fill);color:var(--brand-muted)}.reservation-detail .wide-button{width:100%;margin-top:14px}.reservation-detail .inline-button{margin-top:12px;border-radius:8px;min-height:44px;font-size:14px}.form-actions{display:flex;flex-wrap:wrap;gap:9px;margin-top:15px}.form-actions>button{flex:1;min-width:120px!important}
.review-card :deep(.review-composer){margin-top:0}.suggested-tags{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 10px}.reservation-detail .tag-choice{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:44px;margin:0;padding:8px 10px;border:1px solid var(--brand-line);border-radius:6px;background:var(--brand-paper);color:var(--brand-muted);font-size:14px;font-weight:400;line-height:1.6}.reservation-detail .tag-choice.chosen{background:var(--brand-fill);border-color:var(--brand-accent-line);color:var(--brand-accent-ink)}.review-unavailable{font-size:14px;color:var(--brand-muted);line-height:1.8}.review-empty{margin-top:13px;color:var(--brand-muted);font-size:14px;line-height:1.8}.review-entry{border-top:1px solid var(--brand-line);margin-top:16px;padding-top:14px}.review-heading{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center}.review-author{font-size:14px;font-weight:600;color:var(--brand-ink);display:flex;align-items:center;gap:6px}.my-review{font-size:14px;font-weight:400;color:var(--brand-muted);background:var(--brand-canvas);padding:2px 5px;border-radius:4px}.review-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.review-content{margin-top:10px;color:var(--brand-ink);font-size:14px;line-height:1.8;overflow-wrap:anywhere}
.credit-card .section-heading{margin-bottom:8px}.credit-message{display:block;color:var(--brand-ink);font-size:14px;line-height:1.8}.credit-deadline{display:flex;align-items:flex-start;gap:6px;padding:10px 0 2px;font-size:14px;line-height:1.7;color:var(--brand-accent-ink)}.credit-deadline>text:not(.uni-icons){min-width:0;flex:1}.assistant-card{padding:0 14px;}.assistant-card :deep(.support-entry){padding:10px 0;border:0;margin:0;width:100%;border-radius:0}
.case-toolbar{display:flex;align-items:center;gap:8px}.case-toolbar>.details-toggle{flex:1;min-width:0}.reservation-detail .case-open-button{flex-shrink:0;color:var(--brand-accent-ink);padding:6px 8px;border-radius:8px;background:var(--brand-fill)}.case-details{padding-top:4px}.case-entry{border-top:1px solid var(--brand-line);padding-top:15px;margin-top:15px;font-size:14px}.case-heading{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap}.case-heading .field-note{margin:0}.case-description{margin-top:11px;color:var(--brand-ink);font-size:14px;line-height:1.8;overflow-wrap:anywhere}.reservation-detail .thumbs{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.evidence-item{width:80px}.reservation-detail .thumb{width:80px;height:80px;border-radius:8px}.reservation-detail .remove-image{display:flex;align-items:center;justify-content:center;min-height:44px;width:100%;margin:0;padding:4px;border-radius:6px;font-size:14px;font-weight:400;line-height:1.6;background:transparent;color:var(--brand-accent-ink)}.evidence-caption{font-size:14px;color:var(--brand-muted);line-height:1.8;overflow-wrap:anywhere;margin-top:6px}.reservation-detail .action-error{padding:11px 12px;margin:12px 0 0;border-radius:8px;font-size:14px;line-height:1.8;overflow-wrap:anywhere}
.record-count{display:flex;gap:8px;align-items:center;color:var(--brand-muted);font-size:14px}.records-content{padding-top:17px}.reservation-detail .timeline{margin:0 0 0 4px;padding-left:17px;border-left:1px solid var(--brand-line)}.timeline-item{position:relative;padding-bottom:18px;color:var(--brand-muted);font-size:14px;line-height:1.8;overflow-wrap:anywhere}.timeline-item:before{position:absolute;content:'';width:5px;height:5px;background:var(--brand-accent);border-radius:50%;left:-20px;top:8px;color:var(--brand-paper)}.timeline-item:last-child{padding-bottom:0}.event-time{display:block;margin-top:4px;font-size:14px;color:var(--brand-muted);font-variant-numeric:tabular-nums}
.trade-action-bar{position:fixed;bottom:var(--window-bottom,0px);left:0;right:0;z-index:25;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:var(--brand-paper);border-top:1px solid var(--brand-line);box-shadow:none}.trade-action-inner{display:flex;gap:10px;max-width:664px;margin:auto}.trade-action-inner>button{flex:1;min-width:0}.trade-action-bar .primary-button,.trade-action-bar .secondary-button{min-height:46px;font-size:14px;border-radius:4px;}
.reservation-detail :deep(.uni-easyinput__content){min-height:44px}.reservation-detail :deep(.uni-easyinput__content-input){font-size:14px;background:transparent}
@media(max-width:360px){.reservation-detail.page{padding-left:10px;padding-right:10px}.detail-card{padding:14px;margin-bottom:8px;border-radius:6px;}.status-panel{padding:16px 14px;border-radius:6px;background:var(--brand-paper);}.status-title{font-size:21px;font-weight:650;color:var(--brand-ink);}.status-heading{gap:10px}.confirmation-grid{gap:7px}.confirmation-person{padding:12px 8px}.confirmation-heading{gap:4px}.meeting-time{font-size:16px}.section-meta{font-size:14px}.trade-action-bar{padding-left:12px;padding-right:12px}.form-actions{gap:7px}.form-actions>button{min-width:115px!important;font-size:14px;padding:10px 7px}.assistant-card{padding-top:0;padding-bottom:0;padding:0 14px;}}
@media(min-width:768px){.reservation-detail.page{padding:8px 24px calc(32px + env(safe-area-inset-bottom))}.reservation-detail.page.has-trade-bar{padding-bottom:calc(110px + env(safe-area-inset-bottom))}.detail-card{padding:14px;margin-bottom:8px;border-radius:6px;}.status-panel{padding:16px 14px;border-radius:6px;background:var(--brand-paper);}.assistant-card{padding:0 14px;}}

.reservation-detail.page{width:100%;max-width:1180px;margin:0 auto;padding:24px 24px 40px;min-height:0;background:var(--brand-paper)}
.reservation-detail .detail-toolbar{display:flex;justify-content:flex-start;gap:14px;padding:0 0 16px;font-size:15px}.reservation-reference{color:var(--brand-muted);font-variant-numeric:tabular-nums}.detail-toolbar>.quiet-button:last-child{margin-left:auto}.reservation-detail .quiet-button{font-size:14px;min-height:44px;padding:8px}
.reservation-detail .status-panel{margin:0 0 28px;padding:28px;background:var(--brand-accent-soft);border:0;border-radius:12px}.reservation-detail .status-heading{align-items:center}.reservation-detail .status-title{font-size:30px;font-weight:750}.reservation-detail .next-step{font-size:15px;color:var(--brand-muted)}.reservation-detail .status-meta{margin-top:16px;font-size:14px}.reservation-detail .progress-steps{margin:18px 0 0;padding-top:18px}.reservation-detail .progress-steps :deep(.uni-steps__row-title){font-size:14px}
.reservation-layout{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:32px;align-items:start}.reservation-main,.reservation-actions{min-width:0}.reservation-detail .detail-card{margin:0 0 20px;padding:24px;border:1px solid var(--brand-line);border-radius:12px;box-shadow:none}.reservation-detail .section-heading{font-size:18px;margin-bottom:22px}.reservation-detail .section-title{font-size:16px}.reservation-detail .section-meta,.reservation-detail .section-description{font-size:14px}.reservation-detail .section-description:empty{display:none}
.reservation-detail .meeting-row{margin:22px 0}.reservation-detail .meeting-label{font-size:14px}.reservation-detail .meeting-value{font-size:17px}.reservation-detail .meeting-time{font-size:22px}.reservation-detail .meeting-location-actions{margin-bottom:0}.reservation-detail .location-copy-button,.reservation-detail .location-navigate-button{font-size:14px}.reservation-detail .deadline{margin-top:20px;font-size:14px}.reservation-detail .goods-name{font-size:16px}.reservation-detail .goods-amount{font-size:14px}.reservation-detail .goods-amount>text{font-size:18px}
.reservation-detail .confirmation-grid{gap:12px}.reservation-detail .confirmation-person{padding:18px 14px}.reservation-detail .confirmation-heading{font-size:15px}.reservation-detail .confirmation-status{font-size:14px}.reservation-detail .inline-notice,.reservation-detail .field-note{font-size:14px}.cancel-response-note{display:block;margin-top:4px}.reservation-detail .details-toggle,.reservation-detail .cancel-toggle{font-size:14px;min-height:48px}.reservation-detail .primary-button,.reservation-detail .secondary-button{font-size:15px;min-height:48px;border-radius:24px}.reservation-detail :deep(input),.reservation-detail :deep(textarea){font-size:16px}
.reservation-detail .trade-action-bar{position:static;width:auto;margin:0 0 20px;padding:0;border:0;background:transparent;box-shadow:none}.reservation-detail .trade-action-inner{max-width:none}.reservation-detail .assistant-card{padding:8px 24px}.reservation-history{margin-top:0}.reservation-history>.detail-card{margin:0;padding:20px 0;border:0;border-bottom:1px solid var(--brand-line);border-radius:0}.reservation-detail .records-content{padding:18px 0 4px}.reservation-detail .timeline-item{font-size:14px}.reservation-detail .event-time{font-size:14px}.reservation-detail.page.has-trade-bar{padding-bottom:40px}
@media(max-width:767px){.reservation-detail.page{padding:14px 16px 28px}.reservation-layout{grid-template-columns:minmax(0,1fr);gap:0}.reservation-detail .status-panel{padding:22px 18px;margin-bottom:20px}.reservation-detail .status-title{font-size:26px}.reservation-detail .detail-card{padding:20px 18px}.reservation-detail .meeting-time{font-size:20px}.reservation-detail .section-heading{font-size:17px}.reservation-detail.page.has-trade-bar{padding-bottom:calc(96px + env(safe-area-inset-bottom))}.reservation-detail .trade-action-bar{position:fixed;left:0;right:0;bottom:var(--window-bottom,0px);z-index:95;margin:0;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:var(--brand-paper);border-top:1px solid var(--brand-line)}.reservation-history>.detail-card{padding:18px 0}.reservation-detail .assistant-card{padding:6px 18px}}
</style>

