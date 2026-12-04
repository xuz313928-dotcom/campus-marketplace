import { pageInfo, mergeRows } from './paged-list.mjs';
export function creditNumber(value) {
  if (!['number', 'string'].includes(typeof value) || (typeof value === 'string' && !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function creditGrade(value) {
  const score = creditNumber(value);
  if (score === null || score < 0 || score > 100) return '待更新';
  return score >= 90 ? '优秀' : score >= 80 ? '良好' : score >= 60 ? '一般' : '待改善';
}

export function observationDescription(item) {
  if (item.creditStatus === 'BLOCKED') return '存在未决争议、申诉或退款，处理结束前暂缓结算。';
  if (!item.creditEligibleAt) return '观察期截止时间暂未返回，请刷新或查看交易详情。';
  return '观察期至 ' + String(item.creditEligibleAt).replace('T', ' ').slice(0, 16) + '，期满后以实际结算结果为准。';
}

const pending = item => ['OBSERVING','BLOCKED'].includes(item.creditStatus);
const emptyCursor = () => ({ page:-1, total:null, hasMore:true, checked:0 });
const asOnline = order => ({ ...order.creditInfo, id:'online:'+order.orderNo, source:'线上订单', title:order.goodsTitle, image:order.goodsImage||'', completedAt:order.completedAt, path:'/pages/orders/detail?orderNo='+encodeURIComponent(order.orderNo) });

// 每次只加载每个角色的一页；失败角色保留游标，下一次重试同一页。
export async function loadMoreObservations(request, cursors={buyer:emptyCursor(),seller:emptyCursor()}) {
  const next={...cursors}, data=[], errors=[];
  await Promise.all(['buyer','seller'].map(async role => {
    const cursor=cursors[role]||emptyCursor();
    if(!cursor.hasMore)return;
    try {
      const page=cursor.page+1;
      const result=await request('/orders/'+role+'?size=20&page='+page);
      const meta=pageInfo(result,page);
      next[role]={...meta,checked:cursor.checked+result.content.length};
      data.push(...result.content.map(asOnline).filter(pending));
    } catch(e) { next[role]=cursor; errors.push((role==='buyer'?'买入订单：':'卖出订单：')+(e.message||'读取失败，请重试')); }
  }));
  return {data:mergeRows([],data),error:errors.join('；'),cursors:next};
}
export function observationHasMore(cursors) {
  return Object.values(cursors||{}).some(cursor=>cursor.hasMore);
}
export function observationCoverage(cursors) {
  const rows=Object.values(cursors||{});
  if(!rows.length||rows.every(row=>row.page<0))return '线上订单尚未读取成功';
  const checked=rows.reduce((sum,row)=>sum+(row.checked||0),0);
  const total=rows.every(row=>row.total!==null)?rows.reduce((sum,row)=>sum+row.total,0):null;
  return '已检查线上订单 '+checked+(total===null?'':' / '+total)+' 笔（买入与卖出）';
}
export async function loadCreditSnapshot(request,{onAccount}={}) {
  const meetupsRequest=request('/meetups').then(rows=>{
    if(!Array.isArray(rows)||rows.some(row=>!row||typeof row!=='object'))throw new Error('预约列表响应异常，请重新读取');
    return rows;
  });
  const observations=Promise.allSettled([meetupsRequest,loadMoreObservations(request)]).then(results=>{
    const meetups=results[0].status==='fulfilled'?results[0].value||[]:[];
    const online=results[1].status==='fulfilled'?results[1].value:{data:[],error:results[1].reason?.message||'订单读取失败',cursors:{buyer:emptyCursor(),seller:emptyCursor()}};
    return {
      data:mergeRows(meetups.map(item=>({...item,source:'线下预约',id:'meetup:'+item.id,path:'/pages/reservations/detail?id='+encodeURIComponent(item.id)})).filter(pending),online.data),
      error:[results[0].status==='rejected'?(results[0].reason?.message||'预约读取失败'):'',online.error].filter(Boolean).join('；'),
      cursors:online.cursors,
      meetupError:results[0].status==='rejected'?(results[0].reason?.message||'预约读取失败'):'',
    };
  });
  const results=await Promise.allSettled([
    request('/credit/my').then(account=>{
      if(!account||typeof account!=='object'||Array.isArray(account))throw new Error('信用账户暂未返回，请重试');
      const score=creditNumber(account.bayesianScore??account.creditScore);
      if(score===null||score<0||score>100)throw new Error('信用账户分数缺失或异常，请重新读取');
      onAccount?.(account);
      return account;
    }),
    request('/credit/history?size=20&page=0').then(result=>({data:result.content,...pageInfo(result,0)})),
    observations,
  ]);
  const section=(result,fallback)=>result.status==='fulfilled'?{data:result.value,error:''}:{data:fallback,error:result.reason?.message||'读取失败，请重试'};
  return {
    account:section(results[0],null),
    history:results[1].status==='fulfilled'?{...results[1].value,error:''}:{data:[],page:-1,total:0,hasMore:false,error:results[1].reason?.message||'读取失败，请重试'},
    observing:results[2].status==='fulfilled'?results[2].value:{data:[],error:results[2].reason?.message||'读取失败，请重试',cursors:{}},
  };
}

// Presentation helpers keep raw scores, event snapshots and incomplete page counts distinct.
export function creditPendingCount({loaded=false,count=0,hasMore=false,error=''}) {
  if(!loaded)return '—';
  if(hasMore||error)return count>0?String(count)+'+':'—';
  return String(count);
}
function eligibilityTime(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value))return null;
  const iso=value.replace(' ','T');
  const result=Date.parse(/(?:[zZ]|[+-]\d{2}:\d{2})$/.test(iso)?iso:iso+'+08:00');
  return Number.isFinite(result)?result:null;
}
export function creditShortTime(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value))return '—';
  return value.replace('T',' ').slice(5,16);
}
export function creditPendingLabel(item,now=Date.now()) {
  if(item?.creditStatus==='BLOCKED')return '待处理';
  const deadline=eligibilityTime(item?.creditEligibleAt);
  return deadline!==null&&deadline<=now?'待结算':'观察中';
}
export function creditPendingWhen(item,now=Date.now()) {
  if(item?.creditStatus==='BLOCKED')return '售后处理完成后重新核对';
  const deadline=eligibilityTime(item?.creditEligibleAt);
  if(deadline===null)return '结算时间待更新';
  if(deadline<=now)return '观察期已结束，等待结算';
  return creditShortTime(item.creditEligibleAt)+' 观察期结束';
}
export function creditEventTitle(entry) {
  if(creditNumber(entry?.evidenceDelta)!==null){const kind=entry.eventType||entry.type;return entry.status==='REVOKED'?'履约证据已撤销':entry.status==='MONTHLY_LIMIT'?'当月已计入同一对手履约':entry.status==='PENDING'?'履约观察记录':kind==='FULFILLMENT'?'正履约证据':'责任违约证据';}
  return ({FULFILLMENT:'履约入账',PENALTY:'违规扣分',REVOKE:'奖励撤销',REVERSAL:'信用调整',REINSTATE:'信用恢复'})[entry?.changeType]||'信用调整';
}
export function creditEventDelta(value) {
  const number=creditNumber(value);
  return number===null?'—':(number>0?'+':'')+number;
}
export function creditEventAmount(entry) {
  return creditNumber(entry?.evidenceDelta)!==null?'证据 '+creditEventDelta(entry.evidenceDelta):creditEventDelta(entry?.changeValue);
}
export function creditEventSource(entry) {
  return entry?.sourceType==='MEETUP'||entry?.reservationId?'线下交易':['ONLINE','ORDER'].includes(entry?.sourceType)||entry?.orderId?'线上交易':'信用记录';
}
export function creditTradePath(entry) {
  const valid=value=>typeof value==='number'?Number.isSafeInteger(value)&&value>0:typeof value==='string'&&/^[1-9]\d*$/.test(value);
  const reservation=entry?.reservationId??(entry?.sourceType==='MEETUP'?entry.sourceId:null);
  if(valid(reservation))return '/pages/reservations/detail?id='+encodeURIComponent(reservation);
  if(typeof entry?.orderNo==='string'&&entry.orderNo.trim())return '/pages/orders/detail?orderNo='+encodeURIComponent(entry.orderNo.trim());
  if(valid(entry?.orderId))return '/pages/orders/index';
  return '';
}

export function creditGrowthState(info) {
  const value=info?.growth;
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const minimum=creditNumber(value.minimumEvidence),progress=creditNumber(value.referenceProgress),days=creditNumber(value.observationDays);
  if(minimum===null||minimum<=0||!Number.isInteger(progress)||progress<0||progress>100||!['LIMITED','REFERENCE','AVAILABLE'].includes(value.recordStatus)
      ||typeof value.emailVerified!=='boolean'||typeof value.phoneVerified!=='boolean'||!Number.isInteger(days)||days<0)return null;
  const count=value=>{const n=creditNumber(value);return Number.isSafeInteger(n)&&n>=0?n:null;};
  return {minimumEvidence:minimum,progress,recordStatus:value.recordStatus==='AVAILABLE'?'REFERENCE':value.recordStatus,emailVerified:value.emailVerified,phoneVerified:value.phoneVerified,
    observationDays:days,fulfilled:count(info.fulfillmentPoints),violations:count(info.penaltyPoints)};
}
