import {computed,ref,watch} from 'vue';
import { isFinishedReservation, reservationNextStep } from './reservation-ui.mjs';

export const filters = [
  { value: 'all', label: '全部' },
  { value: 'action', label: '待处理' },
  { value: 'meetup', label: '待见面' },
  { value: 'review', label: '待评价' },
  { value: 'closed', label: '已结束' },
];

const closedStatuses = new Set(['CANCELLED', 'REJECTED', 'EXPIRED']);
const meetingStatuses = new Set(['AWAITING_MEETUP', 'PARTIALLY_CONFIRMED']);
const actionLabels = { accept: '处理预约', confirm: '去确认', respondCancel: '处理取消', review: '去评价' };
const isRecord = item => !!item && typeof item === 'object' && !Array.isArray(item);
const hasOpenCase = item => Number(item?.pendingCaseCount) > 0;
const hasAction = (item, action) => Array.isArray(item?.actions) && item.actions.includes(action);

function canReview(item) {
  return isFinishedReservation(item) && !hasOpenCase(item) && item?.canReview !== false && !item?.hasReviewed
    && (item?.canReview === true || hasAction(item, 'review'));
}

// Status narrows the operation; its permission still comes from the server, never from a local clock.
function availableAction(item) {
  if (!isRecord(item) || hasOpenCase(item) || closedStatuses.has(item.status)) return '';
  if (item.status === 'AWAITING_MEETUP' && hasAction(item, 'respondCancel')) return 'respondCancel';
  if (item.cancelRequesterId) return '';
  if (item.status === 'PENDING_SELLER' && hasAction(item, 'accept')) return 'accept';
  if (meetingStatuses.has(item.status) && hasAction(item, 'confirm')) return 'confirm';
  if (canReview(item)) return 'review';
  return '';
}

export function reservationNeedsAction(item) {
  return !!availableAction(item);
}

export function reservationListNextStep(item) {
  const knownStatus = item?.status === 'PENDING_SELLER' || meetingStatuses.has(item?.status)
    || closedStatuses.has(item?.status) || isFinishedReservation(item);
  if (!isRecord(item) || !knownStatus) return '查看预约和交付进度';
  const action = availableAction(item);
  // Reuse the transaction guidance with the same permitted action as the list button.
  return reservationNextStep({ ...item, actions: action ? [action] : [], canReview: action === 'review' });
}
export function reservationActionLabel(item) {
  if (hasOpenCase(item)) return '处理进展';
  if (closedStatuses.has(item?.status)) return '查看记录';
  const action = availableAction(item);
  if (action) return actionLabels[action];
  if (item?.status === 'PENDING_SELLER' || meetingStatuses.has(item?.status) || isFinishedReservation(item)) return '查看详情';
  return '查看预约';
}

export function matchesReservationFilter(item, key) {
  if (!isRecord(item)) return false;
  switch (key) {
    case 'all': return true;
    case 'action': return reservationNeedsAction(item);
    case 'meetup': return meetingStatuses.has(item.status) && !hasOpenCase(item) && !item.cancelRequesterId;
    case 'review': return canReview(item) && !item.cancelRequesterId;
    // A completed transaction may still be reviewable; these filters intentionally overlap.
    case 'closed': return isFinishedReservation(item) || closedStatuses.has(item.status);
    default: return false;
  }
}

export function reservationPartyLabel(item) {
  if (item?.viewerRole === 'BUYER') return '我买入的';
  if (item?.viewerRole === 'SELLER') return '我卖出的';
  return '预约记录';
}

export function reservationPrice(item) {
  const value = item?.price;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value.trim())) return null;
  const price = Number(value);
  return Number.isFinite(price) && price >= 0 && price <= Number.MAX_SAFE_INTEGER ? price.toFixed(2) : null;
}
// Keep counts and filtering on the complete response. Mount cards only near the viewport.
export function useReservationWindow(visibleItems,activeFilter,role) {
  const batch=16, limit=ref(batch), moreButton=ref(null);
  const renderedItems=computed(()=>visibleItems.value.slice(0,limit.value));
  const more=()=>{limit.value+=batch;};
  watch([activeFilter,role,()=>visibleItems.value.length===0],()=>{limit.value=batch;},{flush:'sync'});
  watch(moreButton,(button,_,cleanup)=>{
    if(!button||typeof IntersectionObserver==='undefined')return;
    const target=button.$el||button;
    const observer=new IntersectionObserver(entries=>{
      if(moreButton.value!==button||!entries.some(entry=>entry.isIntersecting))return;
      observer.disconnect();
      more();
    },{rootMargin:'320px'});
    observer.observe(target);
    cleanup(()=>observer.disconnect());
  },{flush:'post'});
  return {renderedItems,more,moreButton};
}
