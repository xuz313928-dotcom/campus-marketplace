const paid=new Set(['PAID','SHIPPED','DELIVERED','COMPLETED','REVIEWED','REFUNDING','REFUNDED']);
const id=value=>/^[1-9]\d*$/.test(String(value??''))?String(value):'';
export function chatPurchases(rows,viewer,peer){
 const me=id(viewer),other=id(peer);if(!me||!other||me===other||!Array.isArray(rows))return [];
 const seen=new Set();return rows.flatMap(row=>{
  if(!row||!paid.has(row.status)||!id(row.goodsId)||typeof row.orderNo!=='string'||!/^[A-Za-z0-9_-]{1,50}$/.test(row.orderNo)||seen.has(row.orderNo))return [];
  const buyer=id(row.buyerId),seller=id(row.sellerId),price=row.actualAmount;
  if(!((buyer===me&&seller===other)||(seller===me&&buyer===other))||!(typeof price==='number'||typeof price==='string'&&price.trim())||!Number.isFinite(Number(price))||Number(price)<0)return [];
  seen.add(row.orderNo);return [{id:id(row.goodsId),orderNo:row.orderNo,title:typeof row.goodsTitle==='string'&&row.goodsTitle.trim()?row.goodsTitle:'订单商品',coverImage:typeof row.goodsImage==='string'?row.goodsImage:'',price:Number(price),status:row.status,buyerId:buyer,sellerId:seller}];
 });
}
