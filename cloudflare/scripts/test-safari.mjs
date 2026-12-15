// Apple Safari on a disposable macOS runner, using the platform WebDriver.
// https://developer.apple.com/documentation/safari-developer-tools/macos-enabling-webdriver
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {isolatedSite} from './isolated-site.mjs'

assert.equal(process.platform,'darwin','Requires Safari on macOS')
const site=await isolatedSite()
const driver=spawn('/usr/bin/safaridriver',['--port','4723'],{stdio:'inherit'})
let session
async function command(path,body,method=body?'POST':'GET'){
 // A cold Safari on an Intel runner may need longer to create its first window.
 const timeout=path==='/session'?150000:60000
 const res=await fetch('http://127.0.0.1:4723'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(timeout)}).catch(e=>{throw Error(method+' '+path+' '+e.message)})
 const {value}=await res.json()
 if(!res.ok)throw Error(path+' '+value.error+': '+value.message)
 return value
}
async function until(label,probe){
 for(let n=0;n<100;n++){
  if(await probe()){console.log('PASS',label);return}
  await delay(350)
 }
 throw Error('Timed out: '+label)
}
const visit=path=>command(session+'/url',{url:site.origin+path})
const evaluate=(script,...args)=>command(session+'/execute/sync',{script,args})
const visible=selector=>evaluate('const el=document.querySelector(arguments[0]);return !!el && el.getBoundingClientRect().width>0',selector)
try{
 await until('Safari driver',()=>command('/status').then(s=>s.ready).catch(()=>false))
 const info=await command('/session',{capabilities:{alwaysMatch:{browserName:'safari'}}})
 session='/session/'+info.sessionId
 console.log('Safari session',info.capabilities.browserName,info.capabilities.browserVersion)
 await command(session+'/window/rect',{width:1350,height:840})
 await visit('/#/pages/home/index')
 await until('home',()=>visible('.dept-hero'))
 await until('campaign video',()=>evaluate(`const hero=document.querySelector('.dept-hero')
  hero.scrollIntoView({block:'center'})
  const video=hero.querySelector('video')
  return !!video&&video.currentTime>0.3&&video.videoWidth>0&&!video.error`))
 await evaluate("document.querySelector('.web-search-toggle').click()")
 await until('search',()=>visible('#campus-product-search'))
 await evaluate("localStorage.setItem('campus.admin.vue.session',JSON.stringify(arguments[0]))",site.admin)
 await visit('/admin/#/refunds')
 await until('refund records',()=>evaluate("return document.querySelector('main.content')?.innerText.includes('CHECK-REFUNDED')"))
 for(const [route,text] of [['logistics','物流'],['risk-training','风险模型']]){
  await visit('/admin/#/'+route)
  await until(route,()=>evaluate("return document.querySelector('main.content')?.innerText.includes(arguments[0]) && document.documentElement.scrollWidth<=innerWidth+1",text))
 }
}finally{
 if(session)await command(session,undefined,'DELETE').catch(()=>{})
 driver.kill()
 site.close()
}
