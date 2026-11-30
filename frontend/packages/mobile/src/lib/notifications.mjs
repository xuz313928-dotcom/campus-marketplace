// Only map known resources to local pages; server-provided links are never opened directly.
export function notificationTarget(item) {
  const kind=String(item.relatedType||'').toLowerCase(),id=String(item.relatedId||'');
  if(kind==='post'&&/^[1-9]\d*$/.test(id))return '/pages/community/detail?id='+id;
  if(kind==='goods'&&/^[1-9]\d*$/.test(id))return '/pages/goods/detail?id='+id;
  if(['meetup','reservation'].includes(kind)&&/^[1-9]\d*$/.test(id))return '/pages/reservations/detail?id='+id;
  if(kind==='order'||String(item.type||'').startsWith('ORDER_')){
    const match=String(item.link||'').match(/^\/orders\/([A-Za-z0-9_-]{1,64})$/);
    return match?'/pages/orders/detail?orderNo='+encodeURIComponent(match[1]):'/pages/orders/index';
  }
  if(kind==='dispute'||String(item.type||'').startsWith('DISPUTE_'))return '/pages/disputes/index';
  if(kind==='credit')return '/pages/credit/index';
  return '';
}
export function notificationCategory(item){
  const type=String(item.type||'');
  if(type.startsWith('GOODS_'))return '商品动态';
  if(type.startsWith('ORDER_'))return '订单进展';
  if(type.startsWith('DISPUTE_'))return '售后处理';
  if(type==='MESSAGE_RECEIVED')return '交易消息';
  return '平台通知';
}
