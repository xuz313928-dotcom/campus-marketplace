// Local-only built assets. No requests to the live service or authenticated data.
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {extname,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('../../frontend/node_modules/.pnpm/playwright@1.56.1/node_modules/playwright')
const root=fileURLToPath(new URL('../dist/assets/',import.meta.url))
let unavailable=false
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost')
 const file=resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''))
 if(!file.startsWith(root+(!root.endsWith(sep)?sep:''))){res.writeHead(404).end();return}
 if(unavailable){res.writeHead(503).end();return}
 if(url.pathname.startsWith('/api/')){res.writeHead(401,{'content-type':'application/json'}).end('{"code":401}');return}
 try{
  const data=await readFile(file)
  const type={'.html':'text/html','.js':'application/javascript','.css':'text/css'}[extname(file)]||'application/octet-stream'
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'}).end(data)
 }catch{res.writeHead(404).end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 for(const path of ['/','/admin/','/mobile/']){
  const context=await browser.newContext()
  await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
  const page=await context.newPage()
  page.setDefaultTimeout(7000)
  unavailable=false
  await page.goto(origin+path,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await page.waitForFunction(async path=>{
   const cache=await caches.open((await caches.keys()).find(k=>k.startsWith('campus-shell-')))
   const urls=[path,...Array.from(document.querySelectorAll('script[src],link[rel=stylesheet],link[rel=modulepreload]'),e=>e.src||e.href)]
   return (await Promise.all(urls.map(url=>cache.match(url)))).every(Boolean)
  },path)
  unavailable=true
  const response=await page.goto(origin+path+'?v=slow',{waitUntil:'domcontentloaded'})
  assert.equal(response.status(),200)
  assert.ok(response.fromServiceWorker())
  await page.locator(path==='/admin/'?'#admin-login-form, .login-card input':'#app uni-page-body').first().waitFor({state:'attached'})
  assert.equal(await page.evaluate(async()=> (await fetch('/api/admin/statistics/overview')).status),503)
  assert.equal(await page.evaluate(async()=> (await fetch('/api/orders',{method:'POST'})).status),503)
  assert.equal(await page.evaluate(async()=> !!await caches.match('/api/admin/statistics/overview')),false)
  await context.setOffline(true)
  assert.equal((await page.goto(origin+path,{waitUntil:'domcontentloaded'})).status(),200)
  await context.close()
  console.log('PASS',path,'warm entry, 503, offline navigation, API and writes bypass')
 }
}finally{await browser.close();server.close()}
