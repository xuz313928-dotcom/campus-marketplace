import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {Worker,isMainThread,parentPort} from 'node:worker_threads'
import {adminFixture} from '../tests/admin-fixture.mjs'
import {hash} from '../src/auth.mjs'

const routes=[
 ['market','/goods?page=0&size=20'],
 ['search','/goods?keyword='+encodeURIComponent('手机')+'&size=20'],
 ['detail','/goods/11301'],
 ['orders','/orders/buyer?size=20','buyer'],
 ['meetups','/meetups?role=BUYER','buyer'],
 ['inventory','/admin/catalog/goods?page=1&size=20','admin'],
 ['trades','/admin/trades?type=ONLINE&page=1&size=20','admin'],
 ['appointments','/admin/trades?type=MEETUP&size=20','admin'],
 ['categories','/admin/statistics/categories','admin'],
 ['overview','/admin/statistics/overview','admin'],
 ['trend','/admin/statistics/trend?days=14','admin'],
 ['users','/users?size=20','admin']
]
const buyer='local-buyer',stamp=new Date().toISOString()
async function seed(f){
 const db=f.db.db
 f.env.SANDBOX_AUDIENCE='CONTROLLED'
 const insert=db.prepare('INSERT INTO records(id,kind,state,title,body,owner_id,peer_id,goods_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
 const session=db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)')
 const expires=new Date(Date.now()+3600000).toISOString()
 for(let i=0;i<=32;i++){
  const token=i?'race-'+i:buyer,id=i?10+i:2
  if(i)db.prepare("INSERT INTO users(id,username,email,password_hash,roles,profile,created_at,updated_at) SELECT ?,?,?,password_hash,roles,profile,created_at,updated_at FROM users WHERE id=2").run(id,token,token+'@example.test')
  session.run(await hash(token),await hash(token+'-r'),id,expires,expires,stamp)
 }
 for(let i=0;i<16;i++){
  const token='staff-'+i,id=51+i
  db.prepare("INSERT INTO users(id,username,email,password_hash,roles,profile,created_at,updated_at) SELECT ?,?,?,password_hash,roles,profile,created_at,updated_at FROM users WHERE id=1").run(id,token,token+'@example.test')
  session.run(await hash(token),await hash(token+'-r'),id,expires,expires,stamp)
 }
 const favorite=db.prepare("INSERT INTO relations(kind,user_id,target_id,created_at) VALUES('favorite',?,?,?)")
 for(let i=0;i<16;i++)insert.run(8000+i,'category','ACTIVE','分类'+i,'{}',1,null,null,stamp,stamp)
 for(let i=0;i<250;i++)insert.run(8500+i,'tag','ACTIVE','标签'+i,'{}',1,null,null,stamp,stamp)
 const goods={tagIds:[8500],categoryId:13,price:18,images:[],stock:1,description:'书籍及校园闲置，图书馆见面',goodsType:'PHYSICAL',deliveryMethod:'SELF_PICKUP'}
 for(let i=0;i<3300;i++){
  const time=new Date(Date.now()-i*900000).toISOString()
  goods.categoryId=i%2?13:8000+i%16
  insert.run(10000+i,'goods','APPROVED',(i%10?'教材':'手机')+i,JSON.stringify(goods),3,null,null,time,time)
  for(let u=11;u<15;u++)favorite.run(u,10000+i,time)
 }
 for(let i=0;i<1000;i++){
  const time=new Date(Date.now()-i*900000).toISOString()
  insert.run(4000+i,'order','COMPLETED','订单'+i,JSON.stringify({orderNo:'LOAD-'+i,actualAmount:18,completedAt:time}),2,3,10000+i,time,time)
  db.prepare("INSERT INTO credit_events(user_id,opponent_id,trade_type,trade_id,kind,state,completed_at,mature_at,month,reason,created_at) VALUES(2,3,'ORDER',?,'FULFILLMENT','SETTLED',?,?,'2026-12','隔离履约',?)").run(4000+i,time,time,time)
  if(i<300)insert.run(6000+i,'meetup','COMPLETED','预约'+i,JSON.stringify({actualAmount:18,completedAt:time}),2,3,11000+i,time,time)
  if(i<200)insert.run(7000+i,'dispute','ESCALATED','待处理'+i,JSON.stringify({tradeId:4000+i,tradeType:'ORDER'}),2,3,10000+i,time,time)
 }
}
async function supportRace(f){
 const db=f.db.db
 db.prepare("INSERT INTO records(id,kind,state,title,body,owner_id,created_at,updated_at) VALUES(9000,'support','WAITING','接待争用','{}',2,?,?)").run(stamp,stamp)
 const results=await Promise.all(Array.from({length:16},(_,i)=>f.request('/admin/support/conversations/9000/takeover','POST',{},'staff-'+i)))
 const counts=results.reduce((a,r)=>{a[r.status]=(a[r.status]||0)+1;return a},{})
 console.log('admin takeover race',counts)
 assert.deepEqual(counts,{200:1,409:15})
 const winner=51+results.findIndex(r=>r.status===200)
 assert.equal(db.prepare("SELECT json_extract(body,'$.assignedStaffId') id FROM records WHERE id=9000 AND state='HUMAN'").get().id,winner)
 assert.equal(db.prepare("SELECT COUNT(*) n FROM records WHERE kind='supportMessage' AND json_extract(body,'$.supportId')=9000").get().n,1)
}
async function race(f){
 const body={goodsId:64,meetupTime:new Date(Date.now()+3600000).toISOString(),meetupPlace:'图书馆'}
 const result=await Promise.all(Array.from({length:32},(_,i)=>f.request('/meetups','POST',body,'race-'+(i+1))))
 const counts=result.reduce((a,r)=>{a[r.status]=(a[r.status]||0)+1;return a},{})
 console.log('reservation race',counts)
 assert.deepEqual(counts,{200:1,409:31})
 assert.equal(f.db.db.prepare('SELECT count(*) n FROM trade_locks WHERE goods_id=64').get().n,1)
 for(const kind of ['risk','meetup'])assert.equal(f.db.db.prepare('SELECT count(*) n FROM records WHERE goods_id=64 AND kind=?').get(kind).n,1)
}
async function serve(){
 const service=await import('../dist/worker.mjs')
 const f=await adminFixture(service.default)
 await seed(f)
 const handle=async idx=>{
  const [,path,role]=routes[idx]
  return f.request(path,'GET',undefined,role==='admin'?f.token:role==='buyer'?buyer:null)
 }
 for(const [idx,[name]] of routes.entries()){
  const before=f.db.queryCount,r=await handle(idx)
  assert.equal(r.status,200,name+' '+r.message)
  if(r.data?.content)assert.equal(r.data.content.length,20,name)
  if(name==='market'){
   const item=r.data.content.find(row=>row.id>=10000)
   assert.equal(item.favoriteCount,4)
   assert.equal(item.tags[0].id,8500)
  }
  if(name==='meetups')assert.equal(r.data.length,100)
  const queries=f.db.queryCount-before
  if(['orders','meetups','trades','appointments'].includes(name))assert.ok(queries<=6,name+' exceeded SQL budget: '+queries)
  console.log(name,'SQL',queries)
 }
 const server=createServer(async(req,res)=>{
  const idx=Number(req.url.slice(1))
  if(!routes[idx])return res.writeHead(404).end()
  try{
   const result=await handle(idx)
   res.writeHead(result.status,{'Content-Type':'application/json'}).end(JSON.stringify(result.data))
  }catch{res.writeHead(500).end()}
 })
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 parentPort.postMessage(server.address().port)
 await once(parentPort,'message')
 server.close()
 await race(f)
 await supportRace(f)
 await Promise.all(f.pending)
 f.close()
}
function percentile(samples,ratio){
 const sorted=[...samples].sort((a,b)=>a-b)
 return Math.round(sorted[Math.ceil(ratio*sorted.length)-1])
}
async function run(port,concurrency,cycles){
 const times=routes.map(()=>[]),errors=[]
 let cursor=0
 const start=performance.now(),count=routes.length*cycles
 await Promise.all(Array.from({length:concurrency},async()=>{
  while(cursor<count){
   const idx=cursor++%routes.length,begin=performance.now()
   try{
    const res=await fetch('http://127.0.0.1:'+port+'/'+idx,{signal:AbortSignal.timeout(30000)})
    const value=await res.json()
    if(!res.ok||value==null)throw Error(String(res.status))
   }catch(e){errors.push([routes[idx][0],e.message])}
   times[idx].push(performance.now()-begin)
  }
 }))
 const all=times.flat()
 console.log(JSON.stringify({concurrency,count,errors:errors.length,rps:Math.round(1000*count/(performance.now()-start)),p50:percentile(all,.5),p95:percentile(all,.95),p99:percentile(all,.99),p95ByRoute:Object.fromEntries(routes.map(([k],i)=>[k,percentile(times[i],.95)]))}))
 assert.deepEqual(errors.slice(0,4),[])
}
if(isMainThread){
 const server=new Worker(new URL(import.meta.url))
 const exit=once(server,'exit').catch(e=>{console.error(e);return [1]})
 let listening=false
 try{
  const [port]=await once(server,'message')
  listening=true
  for(const concurrency of [1,20,80,150])await run(port,concurrency,concurrency===1?20:100)
 }finally{
  server.postMessage('close')
  if(listening)assert.equal((await exit)[0],0)
 }
}else await serve()
