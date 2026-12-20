import {all,one,DAY,chinaDate,now} from './db.mjs'

function midnight(){
 return Date.parse(chinaDate(now()).slice(0,10)+'T00:00:00+08:00')
}

export function overview(db){
 const start=new Date(midnight()).toISOString()
 return one(db,`SELECT
  (SELECT COUNT(*) FROM users) totalUsers,
  (SELECT COUNT(*) FROM users WHERE created_at>=?) todayNewUsers,
  (SELECT COUNT(*) FROM records WHERE kind='goods' AND deleted_at IS NULL) totalGoods,
  (SELECT COUNT(*) FROM records WHERE kind='goods' AND deleted_at IS NULL AND created_at>=?) todayNewGoods,
  (SELECT COUNT(*) FROM records WHERE kind='order' AND deleted_at IS NULL) totalOrders,
  (SELECT COUNT(*) FROM records WHERE kind='order' AND deleted_at IS NULL AND created_at>=?) todayNewOrders,
  (SELECT COALESCE(SUM(CAST(json_extract(body,'$.actualAmount') AS REAL)),0)
   FROM records WHERE kind='order' AND deleted_at IS NULL AND state='COMPLETED') totalRevenue`,[start,start,start])
}

export async function trend(db,params){
 const days=Math.max(1,Math.min(30,Math.trunc(Number(params.get('days'))||7)))
 const today=midnight()
 const windows=Array.from({length:days},(_,i)=>{
  const t=today-(days-i-1)*DAY
  return [new Date(t).toISOString(),new Date(t+DAY).toISOString()]
 })
 // Compare the indexed UTC timestamps directly. Empty days still produce a row.
 const points=await all(db,`WITH days AS MATERIALIZED (
  SELECT key, json_extract(value,'$[0]') lo, json_extract(value,'$[1]') hi FROM json_each(?)
 ) SELECT
  (SELECT COUNT(*) FROM users WHERE created_at>=d.lo AND created_at<d.hi) users,
  (SELECT COUNT(*) FROM records WHERE kind='goods' AND deleted_at IS NULL AND created_at>=d.lo AND created_at<d.hi) goods,
  (SELECT COUNT(*) FROM records WHERE kind='order' AND deleted_at IS NULL AND created_at>=d.lo AND created_at<d.hi) orders
 FROM days d ORDER BY d.key`,[JSON.stringify(windows)])
 return {
  dates:windows.map(([start])=>chinaDate(start).slice(0,10)),
  userCounts:points.map(r=>r.users),
  goodsCounts:points.map(r=>r.goods),
  orderCounts:points.map(r=>r.orders)
 }
}

export async function categoryTotals(db){
 // Aggregate once, keeping SQLite's numeric comparison for legacy string IDs.
 const records=await all(db,`WITH totals AS MATERIALIZED (
  SELECT json_extract(body,'$.categoryId') category_id, COUNT(*) n
  FROM records WHERE kind='goods' AND deleted_at IS NULL GROUP BY category_id
 ) SELECT c.title,COALESCE(SUM(t.n),0) n FROM records c
 LEFT JOIN totals t ON c.id=t.category_id
 WHERE c.kind='category' AND c.deleted_at IS NULL GROUP BY c.id ORDER BY c.id`)
 return Object.fromEntries(records.map(r=>[r.title,r.n]))
}
