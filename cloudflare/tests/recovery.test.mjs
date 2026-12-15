import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { backup, DatabaseSync } from 'node:sqlite'
import worker from '../dist/worker.mjs'
import { adminFixture } from './admin-fixture.mjs'
import { rewardStatements, settle } from '../src/credit.mjs'

test('隔离恢复业务库和媒体库后交易锁、信用结算和文件权限保持一致', async t=>{
 const f=await adminFixture(worker)
 const runtime=fileURLToPath(new URL('../.runtime/',import.meta.url))
 await fs.mkdir(runtime,{recursive:true})
 const temp=await fs.mkdtemp(path.join(runtime,'restore-test-'))
 const copies=[path.join(temp,'business.sqlite'),path.join(temp,'media.sqlite')]
 t.after(async()=>{
  await Promise.all(f.pending)
  f.close()
  for(const file of copies)await fs.rm(file,{force:true})
  await fs.rmdir(temp)
 })
 const photo=await fs.readFile(new URL('../../frontend/packages/mobile/src/static/branding/campus.png',import.meta.url))
 async function upload(category){
  const form=new FormData()
  form.set('category',category)
  form.set('file',new File([photo],'campus.png',{type:'image/png'}))
  return (await f.api('/files/upload','POST',form)).url.slice(4)
 }
 const image=await upload('goods'),privateFile=await upload('messages')
 const sql=f.db.db
 const completed=new Date(Date.now()-8*86400000).toISOString()
 sql.prepare("UPDATE records SET body=json_set(body,'$.completedAt',?,'$.goodsImage',?) WHERE id=102").run(completed,'/api'+image)
 await f.db.batch(rewardStatements(f.db,sql.prepare('SELECT * FROM records WHERE id=102').get(),completed))
 assert.equal(await settle(f.db),2)
 const before=sql.prepare('SELECT * FROM trade_locks ORDER BY trade_id').all()
 assert.ok(before.length>=2)
 await Promise.all(f.pending)
 await backup(sql,copies[0])
 await backup(f.media.db,copies[1])
 // An update made after the checkpoint must not leak into the restored snapshot.
 sql.prepare("UPDATE records SET state='CANCELLED' WHERE id=100").run()
 assert.equal(sql.prepare('SELECT count(*) n FROM trade_locks WHERE trade_id=100').get().n,0)
 for(const [i,store] of [f.db,f.media].entries()){
  const restored=new DatabaseSync(copies[i])
  store.close()
  store.db=restored
  assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
  assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(),[])
 }
 assert.deepEqual(f.db.db.prepare('SELECT * FROM trade_locks ORDER BY trade_id').all(),before)
 assert.equal(f.db.db.prepare('SELECT state FROM records WHERE id=100').get().state,'PAID')
 assert.equal(await settle(f.db),0)
 assert.equal(f.db.db.prepare("SELECT count(*) n FROM credit_events WHERE state='SETTLED'").get().n,2)
 assert.equal(f.db.db.prepare('SELECT count(*) n FROM pair_rewards').get().n,2)
 assert.equal((await f.api('/admin/logistics/101')).trackingNumber,'AUDIT-TRACK-101')
 const url=JSON.parse(f.db.db.prepare('SELECT body FROM records WHERE id=102').get().body).goodsImage
 const publicRead=await f.request(url.slice(4),'GET',undefined,'')
 assert.equal(publicRead.status,200)
 assert.deepEqual(Buffer.from(await publicRead.response.arrayBuffer()),photo)
 assert.equal((await f.request(privateFile,'GET',undefined,'')).status,401)
 const ownerRead=await f.request(privateFile)
 assert.equal(ownerRead.status,200)
 assert.deepEqual(Buffer.from(await ownerRead.response.arrayBuffer()),photo)
})
