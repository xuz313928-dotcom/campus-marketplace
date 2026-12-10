// Only map known resources to local pages; server-provided links are never opened directly.
export function notificationTarget(item={}) {
  const kind=String(item.relatedType||(item.type==='GOODS'?'goods':'')).toLowerCase(),id=String(item.relatedId||'');
  if(kind==='post'&&/^[1-9]\d*$/.test(id))return '/pages/community/detail?id='+id;
  if(kind==='goods'&&/^[1-9]\d*$/.test(id))return '/pages/goods/detail?id='+id;
  if(['meetup','reservation'].includes(kind)&&/^[1-9]\d*$/.test(id))return '/pages/reservations/detail?id='+id;
  if(kind==='order'||String(item.type||'').startsWith('ORDER_')){
    const match=String(item.link||'').match(/^\/orders\/([A-Za-z0-9_-]{1,64})$/);
    return match?'/pages/orders/detail?orderNo='+encodeURIComponent(match[1]):'';
  }
  if(kind==='dispute'||String(item.type||'').startsWith('DISPUTE_'))return '/pages/disputes/index'+(/^[1-9]\d*$/.test(id)?'?id='+id:'');
  if(kind==='credit')return '/pages/credit/index';
  return '';
}
export function notificationCategory(item={}){
  const type=String(item.type||''),kind=String(item.relatedType||'').toLowerCase();
  if(['meetup','reservation'].includes(kind))return '预约进展';
  if(kind==='goods'||type==='GOODS')return '商品动态';
  if(kind==='post')return '校园动态';
  if(type.startsWith('GOODS_'))return '商品动态';
  if(type.startsWith('ORDER_'))return '订单进展';
  if(kind==='dispute'||type==='DISPUTE'||type.startsWith('DISPUTE_'))return '售后处理';
  if(type==='MESSAGE_RECEIVED')return '交易消息';
  return '平台通知';
}

export const notificationId=value=>typeof value==='string'&&/^[1-9]\d{0,18}$/.test(value)?value:typeof value==='number'&&Number.isSafeInteger(value)&&value>0?String(value):'';
export const notificationPath=item=>notificationId(item?.id)?'/pages/notifications/detail?id='+encodeURIComponent(notificationId(item.id)):'';
export function notificationActionLabel(item){
 const path=notificationTarget(item);
 if(path.startsWith('/pages/goods/'))return '查看商品';
 if(path.startsWith('/pages/orders/'))return '查看订单';
 if(path.startsWith('/pages/reservations/'))return '查看预约';
 if(path.startsWith('/pages/community/'))return '查看动态';
 if(path.startsWith('/pages/disputes/'))return '查看处理进度';
 if(path.startsWith('/pages/credit/'))return '查看信用';
 return '';
}
