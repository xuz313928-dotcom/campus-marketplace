import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import worker from '../src/index.mjs'

const env={ASSETS:{fetch:async()=>new Response('0123456789',{headers:{'Content-Type':'application/octet-stream','ETag':'"v1"'}})}}
for(const stem of ['/assets/campus-market-mobile-','/assets/campus-startup-','/mobile/assets/campus-market-mobile-']){
 test('宣传视频支持 Safari 首段、拖动、尾段和越界 '+stem,async()=>{
  const get=(range,extra={})=>worker.fetch(new Request('https://campus.test'+stem+'a_1-b.mp4',{headers:{range,...extra}}),env)
  for(const [range,status,slice,body] of [['0-1',206,'0-1','01'],['6-12',206,'6-9','6789'],['-3',206,'7-9','789'],['10-',416,'*','']]){
   const response=await get('bytes='+range)
   assert.equal(response.status,status)
   assert.equal(response.headers.get('content-range'),'bytes '+slice+'/10')
   assert.equal(response.headers.get('content-type'),'video/mp4')
   assert.equal(response.headers.get('content-length'),String(body.length))
   assert.equal(await response.text(),body)
  }
  assert.equal((await get('bytes=0-1',{'If-Range':'"v0"'})).status,200)
  const {assets}=JSON.parse(await readFile(new URL('../wrangler.jsonc',import.meta.url),'utf8'))
  assert.ok(assets.run_worker_first.includes(stem+'*'))
 })
}
