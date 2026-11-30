export const supportId=value=>typeof value==='number'?(Number.isSafeInteger(value)&&value>0?String(value):''):typeof value==='string'&&/^[1-9]\d{0,18}$/.test(value)?value:'';
export function supportContext(value={}) {
  const result={};
  if(supportId(value.goodsId))result.goodsId=supportId(value.goodsId);
  if(supportId(value.reservationId))result.reservationId=supportId(value.reservationId);
  if(/^[A-Za-z0-9_-]{1,64}$/.test(String(value.orderNo||'')))result.orderNo=String(value.orderNo);
  return result;
}
export function supportEntryPath(value={}) {
  const base='/pages/assistant/index?from=support',id=supportId(value.supportId??value.id);
  if(id)return base+'&supportId='+encodeURIComponent(id);
  const valid=supportContext(value),key=valid.orderNo?'orderNo':valid.reservationId?'reservationId':valid.goodsId?'goodsId':'';
  return base+(key?'&'+key+'='+encodeURIComponent(valid[key]):'');
}
// 旧客服深链要显式校验，不能把错误的交易编号悄悄丢掉后进入另一场咨询。
export function resolveSupportRoute(options={}) {
  const values=options&&typeof options==='object'?options:{};
  const supplied=key=>values[key]!==undefined&&values[key]!==null&&values[key]!=='';
  const context=supportContext(values),keys=['goodsId','orderNo','reservationId'].filter(supplied);
  if(keys.length>1||keys.some(key=>!context[key]))return{path:'',error:'关联信息不正确，一次咨询只能关联一个有效商品、订单或预约。请从原页面重新进入。'};
  const aliases=['id','supportId'].filter(supplied);
  if(aliases.some(key=>!supportId(values[key]))||aliases.length===2&&String(values.id)!==String(values.supportId))return{path:'',error:'客服会话编号不正确，请从历史咨询重新选择。'};
  return{path:supportEntryPath({...context,supportId:supportId(values.supportId??values.id)}),error:''};
}
export function supportContextLabel(value={}) {return value.orderNo?'关联订单 '+value.orderNo:value.reservationId?'关联预约 #'+value.reservationId:value.goodsId?'关联商品 #'+value.goodsId:'未关联交易';}
export function supportContextPath(value={}) {const valid=supportContext(value);return valid.orderNo?'/pages/orders/detail?orderNo='+encodeURIComponent(valid.orderNo):valid.reservationId?'/pages/reservations/detail?id='+valid.reservationId:valid.goodsId?'/pages/goods/detail?id='+valid.goodsId:'';}
export const supportStatusText=value=>({AI:'AI 客服',WAITING:'等待人工',HUMAN:'人工处理中',CLOSED:'已结束'}[value]||'状态待同步');
export function supportClientId(){return globalThis.crypto?.randomUUID?.()||'support-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);}
