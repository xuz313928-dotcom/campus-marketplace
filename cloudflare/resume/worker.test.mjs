import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from './worker.mjs'
import {testEnv} from './local.mjs'

const valid = {name:'验收', phone:'13800000001', job:'设计师', experience:'应届生', ticket:crypto.randomUUID(), consent:true}
const env=testEnv()
async function call(path,body,key='') {
  const headers = {'Content-Type':'application/json', Authorization:'Bearer '+key}
  return worker.fetch(new Request('https://example.org/api/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body)}), env)
}
test('无凭据时不能读取、更新或删除简历', async()=>{
  assert.equal((await call('list')).status,401)
  assert.equal((await call('manage',{id:1,action:'delete'},'bad')).status,401)
  assert.equal((await call('manage',{id:1,action:'已联系'})).status,401)
})
test('校验联系方式、必填项、同意状态和长度',async()=>{
  for (const fields of [{name:'   '},{job:''},{phone:'123'},{email:'invalid'},{consent:false},{details:'长'.repeat(3001)}])
    assert.equal((await call('apply',{...valid,...fields})).status,400)
})
test('重复请求只保存一条，后台能修改状态、查询和删除',async()=>{
  for(let i=0;i<2;i++)assert.ok((await call('apply',valid)).ok)
  const list = async()=> (await (await call('list',undefined,'local-only')).json()).items
  const rows = await list()
  assert.equal(rows.length,1)
  assert.equal(rows[0].profile.name,valid.name)
  const id=rows[0].id
  assert.ok((await call('manage',{id,action:'已联系'},'local-only')).ok)
  assert.equal((await list())[0].state,'已联系')
  assert.ok((await call('manage',{id,action:'delete'},'local-only')).ok)
  assert.equal((await list()).length,0)
})
