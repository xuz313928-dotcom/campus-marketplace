const finishedStatuses = ['COMPLETED', 'REVIEWED'];
const closedLabels = { CANCELLED: '预约已取消', REJECTED: '卖家已拒绝', EXPIRED: '预约已过期' };

export function isFinishedReservation(item) {
  return finishedStatuses.includes(item?.status);
}

export function reservationTone(item) {
  if (item?.pendingCaseCount > 0) return 'danger';
  if (closedLabels[item?.status]) return 'neutral';
  if (isFinishedReservation(item)) return 'success';
  return item?.cancelRequesterId ? 'warning' : 'info';
}

export function reservationProgress(item) {
  if (closedLabels[item?.status]) return {
    options: [{ title: '发起预约' }, { title: closedLabels[item.status] }],
    active: 1, closed: true,
  };
  return {
    options: [{ title: '发起预约' }, { title: '卖家接受' }, { title: '双方确认' }, { title: '交易完成' }],
    active: ({ PENDING_SELLER: 0, AWAITING_MEETUP: 1, PARTIALLY_CONFIRMED: 2, COMPLETED: 3, REVIEWED: 3 })[item?.status] ?? 0,
    closed: false,
  };
}

export function reservationNextStep(item) {
  if (item?.pendingCaseCount > 0) return '争议处理中，查看平台进展';
  if (closedLabels[item?.status]) return '预约已结束，可查看处理记录';
  if (item?.cancelRequesterId) return item.actions?.includes('respondCancel') ? '对方申请取消，等待你处理' : '已申请取消，等待对方处理';
  if (item?.actions?.includes('accept')) return '等待你核对并接受预约';
  if (item?.actions?.includes('confirm')) return item.viewerRole === 'SELLER' ? '交付并收到款项后，请确认' : '当面验货并收到物品后，请确认';
  if (isFinishedReservation(item) && item?.canReview !== false && !item?.hasReviewed && (item?.canReview || item?.actions?.includes('review'))) return '交易已完成，写下你的评价';
  if (item?.creditStatus === 'OBSERVING') return '履约奖励观察中，当前不加分';
  if (item?.creditStatus === 'BLOCKED') return '履约奖励暂缓，查看处理进展';
  if (isFinishedReservation(item)) return '查看评价与信用结果';
  if (item?.status === 'PARTIALLY_CONFIRMED') return item.buyerConfirmed && item.sellerConfirmed ? '双方已确认，等待交易处理' : '你已确认，等待对方确认';
  if (item?.status === 'PENDING_SELLER') return '等待卖家接受预约';
  return '查看预约和交付进度';
}

export function normalizeReviewTags(value) {
  return [...new Set(String(value || '').split(/[,，、;；\n]+/).map(tag => tag.trim()).filter(Boolean))].join('、');
}

export function buildReservationReview(stars, tags, content) {
  const rating = Number(stars);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('请选择 1 至 5 星的整数评分');
  const normalizedTags = normalizeReviewTags(tags);
  const normalizedContent = String(content || '').trim();
  if (normalizedTags.length > 200) throw new Error('评价标签不能超过 200 字');
  if (normalizedContent.length > 500) throw new Error('文字评价不能超过 500 字');
  return { stars: rating, tags: normalizedTags, content: normalizedContent };
}

export function reviewUnavailableText(item, now = Date.now()) {
  if (item?.hasReviewed) return '你已提交评价，无需重复提交。对方的评价在双方互评或评价期结束后公开。';
  if (item?.reviewDeadline && Date.parse(item.reviewDeadline) < now) return '评价窗口已结束，可以查看已公开的评价。';
  return '当前暂不可评价，请刷新查看最新交易状态。';
}export function reservationReviewRole(entry, item = {}) {
 const role = entry?.role || entry?.reviewerRole;
 if (['BUYER', 'SELLER'].includes(role)) return role;
 const user = entry?.reviewerId;
 if (user != null && item.buyerId != null && String(user) === String(item.buyerId)) return 'BUYER';
 if (user != null && item.sellerId != null && String(user) === String(item.sellerId)) return 'SELLER';
 return '';
}export function reservationCaseStatus(entry) {
 if (entry?.status === 'OVERTURNED' || entry?.appealStatus === 'OVERTURNED' || entry?.appealResult === 'OVERTURNED') return '原裁决已撤销';
 if (entry?.appealStatus === 'PENDING') return '申诉复核中';
 if (['PENDING', 'ESCALATED', 'PROCESSING'].includes(entry?.status)) return '平台处理中';
 return ({REJECTED:'争议不成立',UPHELD:'争议成立',INSUFFICIENT:'证据不足'})[entry?.decision || entry?.status] || '处理状态待更新';
}
export function canRequestCaseAppeal(entry) {
 return !entry?.appealStatus && !entry?.appealResult && entry?.status !== 'OVERTURNED'
   && ['UPHELD', 'REJECTED', 'INSUFFICIENT'].includes(entry?.decision || entry?.status);
}
