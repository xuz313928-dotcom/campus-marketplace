import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import worker from '../dist/worker.mjs'
import {adminFixture} from './admin-fixture.mjs'

async function fixture(t){
 const f=await adminFixture(worker)
 t.after(()=>f.close())
 const batches=[],batch=f.db.batch.bind(f.db)
 f.db.batch=statements=>{batches.push(statements.map(s=>s.sql));return batch(statements)}
 return {...f,sql:f.db.db,batches}
}

test('商品分页和关联数据分批读取，收藏按当前用户隔离，标签按需获取',async t=>{
 const f=await fixture(t)
 f.sql.exec(`
  INSERT INTO records(id,kind,title,body,created_at,updated_at) VALUES(800,'tag','教材','{}','2025','2025');
  UPDATE records SET body=json_set(body,'$.tagIds',json('[800]')) WHERE id=64;
  INSERT INTO relations VALUES('favorite',1,64,'2025'),('favorite',2,64,'2025');
 `)
 const path='/goods?size=100'
 const page=await f.api(path)
 const item=page.content.find(r=>r.id===64)
 assert.equal(item.tags[0].name,'教材')
 assert.equal(item.favoriteCount,2)
 assert.equal(item.isFavorited,true)
 assert.equal((await f.request(path,'GET',undefined,null)).data.content.find(r=>r.id===64).isFavorited,false)
 assert.ok(f.batches.some(sql=>sql.length===2&&sql[0].includes('COUNT(*)')))
 assert.ok(f.batches.some(sql=>sql.some(q=>q.includes('relations'))&&sql.some(q=>q.includes("'category','tag'")&&q.includes('id IN'))))
})

test('统计按北京时间自然日计数，保留空分类、历史字符串分类，排除软删除',async t=>{
 const f=await fixture(t)
 const d=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
 const start=new Date(d+'T00:00:00+08:00').getTime()
 const before=await f.api('/admin/statistics/trend?days=2')
 const overview=await f.api('/admin/statistics/overview')
 f.sql.exec("INSERT INTO records(id,kind,title,created_at,updated_at) VALUES(880,'category','新增','2025','2025'),(881,'category','为空','2025','2025')")
 const insert=f.sql.prepare("INSERT INTO records(kind,title,body,created_at,updated_at,deleted_at) VALUES('goods','书',?,?,'2025',?)")
 for(const [id,time,deleted] of [[880,start-1,null],['880',start,null],[880,start+1,'2026']])insert.run(JSON.stringify({categoryId:id}),new Date(time).toISOString(),deleted)
 const dist=await f.api('/admin/statistics/categories')
 assert.equal(dist.新增,2)
 assert.equal(dist.为空,0)
 const now=await f.api('/admin/statistics/overview')
 assert.equal(now.totalGoods,overview.totalGoods+2)
 assert.equal(now.todayNewGoods,overview.todayNewGoods+1)
 assert.equal(now.totalRevenue,overview.totalRevenue)
 const trend=await f.api('/admin/statistics/trend?days=2')
 assert.deepEqual(trend.goodsCounts,before.goodsCounts.map(n=>n+1))
 assert.equal(trend.dates.at(-1),d)
})

test('增量索引可重复应用，交易、客服、商品、信用和统计查询走索引',async t=>{
 const {sql}=await fixture(t)
 const migration=await readFile(new URL('../migrations/0001_read_paths.sql',import.meta.url),'utf8')
 const indexes=sql.prepare("SELECT name FROM sqlite_master WHERE type='index'").all().map(x=>x.name)
 for(const [,name] of migration.matchAll(/INDEX IF NOT EXISTS (\w+)/g))assert.ok(indexes.includes(name),name)
 sql.exec(migration);sql.exec(migration)
 for(const [index,query] of [
  ['record_feed',"SELECT * FROM records WHERE kind='order' AND deleted_at IS NULL ORDER BY created_at DESC,id DESC LIMIT 20"],
  ['credit_by_trade','SELECT state,kind FROM credit_events WHERE trade_id=3'],
  ['record_trade_ref',"SELECT id FROM records WHERE deleted_at IS NULL AND CAST(json_extract(body,'$.tradeId') AS INTEGER)=3"],
  ['support_thread',"SELECT id FROM records WHERE kind='supportMessage' AND deleted_at IS NULL AND CAST(json_extract(body,'$.supportId') AS INTEGER)=3 ORDER BY id"],
  ['relations_by_target',"SELECT user_id FROM relations WHERE kind='favorite' AND target_id=31"],
  ['goods_by_category',"SELECT id FROM records WHERE kind='goods' AND state='APPROVED' AND deleted_at IS NULL AND CAST(json_extract(body,'$.categoryId') AS INTEGER)=13"],
  ['user_signup',"SELECT count(*) FROM users WHERE created_at>='2025'"]
 ]){
  const plan=sql.prepare('EXPLAIN QUERY PLAN '+query).all().map(step=>step.detail).join(' ')
  assert.ok(plan.includes(index),plan)
  assert.doesNotMatch(plan,/TEMP B-TREE/)
 }
})
