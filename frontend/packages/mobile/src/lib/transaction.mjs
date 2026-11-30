export function reservationGuidance(item) {
  if (item.pendingCaseCount > 0) return reservationDisputeNotice(item);
  if (item.cancelRequesterId) return '取消协商中，等待双方达成一致。';
  if (item.status === 'PENDING_SELLER') return item.viewerRole === 'SELLER' ? '核对见面地点和时间后接受预约。' : '预约已提交，等待卖家接受。';
  if (item.status === 'AWAITING_MEETUP') return '当面核对物品，完成结算后再确认。';
  if (item.status === 'PARTIALLY_CONFIRMED') return item.buyerConfirmed && item.sellerConfirmed ? '双方已确认，正在等待平台完成交易处理。' : '一方已确认，请另一方完成交付确认。';
  if (item.status === 'COMPLETED') return '交付已完成，可以互评并查看正履约证据进度。';
  return '该预约已结束，详细原因见交易记录。';
}
export function reservationDisputeNotice(item) {
  if (!(item.pendingCaseCount > 0)) return '';
  const count = `有 ${item.pendingCaseCount} 起争议待处理。`;
  if (['COMPLETED', 'REVIEWED'].includes(item.status)) return count + '交易已完成，当前为售后争议。未结算的正履约证据须等平台结案后再按规则处理；当前信用状态见下方。';
  return count + '争议处理期间暂停完成交易，即使双方已经确认，也需等全部争议结案。';
}
export function creditMessage(status) {
  return ({ OBSERVING: '交付已完成，正履约证据进入观察期，当前尚不形成正证据。', BLOCKED: '存在未决争议、申诉或退款，正履约证据暂缓入账。', REWARDED: '本笔交易的正履约证据已记入信用流水。', MONTHLY_LIMIT: '同一对用户本月已获得正履约证据，本笔不重复计入正证据。', REVOKED: '本笔正履约证据已撤销，可在信用流水查看原因。', NOT_COMPLETED: '交易尚未完成。' })[status] || '请查看信用页获取本笔交易的真实信用状态。';
}
export function canReviewReservation(item, now = Date.now()) {
  if (!['COMPLETED', 'REVIEWED'].includes(item.status) || item.hasReviewed) return false;
  if (item.reviewDeadline && Date.parse(item.reviewDeadline) < now) return false;
  return item.canReview === true || (item.canReview === undefined && item.actions?.includes('review'));
}
export function canConfirmOnline(order, isBuyer) {
  return !!isBuyer && ['SHIPPED', 'DELIVERED'].includes(order.status) && !order.receiptConfirmedAt;
}
export function isAllowedAlipayUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && (url.hostname === 'alipay.com' || url.hostname.endsWith('.alipay.com') || ['openapi-sandbox.dl.alipaydev.com', 'openapi.alipaydev.com'].includes(url.hostname)); } catch { return false; }
}

// List copy follows the actual delivery method; virtual orders never ask for logistics.
export function orderStatusLabel(item){
 if(item.goodsType!=='VIRTUAL'&&item.deliveryMethod!=='VIRTUAL')return '';
 return ({PAID:'待交付',SHIPPED:'待确认交付',DELIVERED:'待确认交付'})[item.status]||'';
}
export function orderNextAction(item,role){
 const buyer=role==='buyer',virtual=item.goodsType==='VIRTUAL'||item.deliveryMethod==='VIRTUAL';
 if(virtual){
  const copy={PENDING_PAYMENT:buyer?'付款后等待卖家交付':'等待买家付款',PAID:buyer?'等待卖家交付':'提交交付内容与说明',SHIPPED:buyer?'核验交付内容后确认':'等待买家确认交付',DELIVERED:buyer?'核验交付内容后确认':'等待买家确认交付'};
  if(copy[item.status])return copy[item.status];
 }
 return ({PENDING_PAYMENT:buyer?'填写收货信息后付款':'等待买家付款',PAID:buyer?'等待卖家发货':'填写物流信息并发货',SHIPPED:buyer?'收到商品后确认':'等待买家确认收货',DELIVERED:buyer?'收到商品后确认':'等待买家确认收货',COMPLETED:'交易已完成',REVIEWED:'已完成评价',REFUNDING:'查看退款进展'})[item.status]||'查看交易详情';
}
export function orderActionLabel(item,role){
 const virtual=item.goodsType==='VIRTUAL'||item.deliveryMethod==='VIRTUAL';
 if(item.status==='PENDING_PAYMENT')return role==='buyer'?'去付款':'查看订单';
 if(item.status==='PAID'&&role==='seller'&&!item.completionBlocked)return virtual?'去交付':'去发货';
 if(['SHIPPED','DELIVERED'].includes(item.status)&&role==='buyer')return virtual?'确认交付':'查看收货';
 if(item.canReview)return '去评价';
 return item.status==='REFUNDING'?'查看进度':'查看详情';
}
