// Run assertions inside the compiled site on a disposable Mac. No driver, remote
// automation settings, external service calls or production credentials required.
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {isolatedSite} from './isolated-site.mjs'

async function inspect(route,admin){
 let step='start'
 async function report(label){
  const r=await fetch(route+'?step='+encodeURIComponent(label),{cache:'no-store'})
  if(!r.ok)throw Error('Probe disconnected')
 }
 async function check(label,probe){
  step=label
  for(let i=0;i<180;i++){
   if(probe()){await report(label);return}
   await new Promise(resolve=>setTimeout(resolve,200))
  }
  throw Error('timeout')
 }
 try{
  if(location.pathname==='/'){
   await report('home-loaded')
   await check('home',()=>document.querySelector('.dept-hero')?.offsetWidth>0)
   await check('campaign-playback',()=>{
    const hero=document.querySelector('.dept-hero')
    hero.scrollIntoView({block:'center',behavior:'instant'})
    const video=hero.querySelector('video')
    return video?.currentTime>.3&&video.videoWidth>0&&!video.error
   })
   document.querySelector('.web-search-toggle')?.click()
   await check('search',()=>document.querySelector('#campus-product-search')?.offsetWidth>0)
   localStorage.setItem('campus.admin.vue.session',JSON.stringify(admin))
   location.replace('/admin/#/refunds')
  }else{
   for(const [route,label] of [['refunds','CHECK-REFUNDED'],['logistics','查询服务设置'],['risk-training','风险模型']]){
    location.hash='/'+route
    await check(route,()=>document.querySelector('main.content')?.innerText.includes(label)&&document.documentElement.scrollWidth<=innerWidth+1)
   }
  }
 }catch{await report('failed-'+step)}
}

const stages=['home-loaded','home','campaign-playback','search','refunds','logistics','risk-training']
const path='/check-'+crypto.randomUUID()
const {promise,resolve,reject}=Promise.withResolvers()
const site=await isolatedSite({
 script:admin=>'<script>('+inspect.toString()+')('+JSON.stringify(path)+','+JSON.stringify(admin)+')</script>',
 receive(url,req,res){
  if(url.pathname!==path)return false
  const step=url.searchParams.get('step')
  const ua=req.headers['user-agent']||''
  res.writeHead(200,{'cache-control':'no-store'}).end('ok')
  if(step==='home-loaded')console.log('Browser:',ua)
  if(!/Version\/[\d.]+.*Safari\//.test(ua)||step!==stages[0]){
   reject(Error('Expected Safari '+stages[0]+', received '+step))
  }else{
   console.log('PASS',stages.shift())
   if(!stages.length)resolve()
  }
  return true
 }
})
const timer=setTimeout(()=>reject(Error('No response for '+stages[0])),150000)
let browser
try{
 const url=site.origin+'/#/pages/home/index'
 if(process.argv.includes('--local-webkit')){
  const {webkit}=await import('../../frontend/node_modules/.pnpm/playwright@1.56.1/node_modules/playwright/index.mjs')
  browser=await webkit.launch()
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  await page.goto(url)
 }else{
  assert.equal(process.platform,'darwin','Requires Safari on macOS')
  execFileSync('/usr/bin/open',['-a','Safari',url])
 }
 await promise
}finally{
 clearTimeout(timer)
 await browser?.close()
 site.close()
}
