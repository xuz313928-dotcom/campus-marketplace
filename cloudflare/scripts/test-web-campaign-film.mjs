// Run after build-frontends.mjs. Hold the actual MP4 beyond the old 12-second cutoff.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {layoutFixture} from './layout-fixture.mjs'

const {chromium}=createRequire(import.meta.url)('../../frontend/node_modules/.pnpm/playwright@1.56.1/node_modules/playwright')
const fixture=await layoutFixture()
const browser=await chromium.launch({channel:'chrome'})
try{
 fixture.db.db.prepare("UPDATE records SET title='校园风格影像',body=? WHERE kind='banner'").run(JSON.stringify({
  placement:'HOME',imageUrl:'/api/uploads/1a008430-320c-45f6-8b54-03938149cdfc.jpg',
  videoUrl:'/api/uploads/f8f9d9a2-b884-41ba-ad91-95f02be1b9d6.mp4',textTone:'NONE'
 }))
 const page=await browser.newPage({viewport:{width:927,height:1042}})
 let release,requests=0
 const hold=new Promise(resolve=>{release=resolve})
 await page.route('**/*',async route=>{
  if(route.request().url().endsWith('.mp4')){
   requests++
   await hold
  }
  return fixture.handle(route)
 })
 await page.goto(fixture.origin+'/#/pages/home/index',{waitUntil:'domcontentloaded'})
 const film=page.locator('.dept-hero .campus-book-film')
 await film.waitFor()
 await page.waitForFunction(()=>document.documentElement.dataset.webStartup!=='playing')
 const show=()=>film.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}))
 const video=film.locator('video')
 const playing=()=>page.waitForFunction(()=>{
  const v=document.querySelector('.dept-hero video')
  return v&&!v.paused&&v.currentTime>.15&&getComputedStyle(v).opacity==='1'
 })
 await film.evaluate(el=>window.scrollBy({top:el.getBoundingClientRect().top-innerHeight-2600,behavior:'instant'}))
 await video.waitFor({state:'attached'})
 assert.equal(await video.evaluate(v=>v.paused),true)
 await show()
 await page.locator('.dept-hero [data-playback-state="blocked"]').waitFor({timeout:16000})
 release()
 await playing()
 assert.equal(requests,1)
 assert.equal(await video.evaluate(v=>v.muted),true)
 await film.locator('.movie-sound-toggle').click()
 const original=await video.elementHandle()
 assert.equal(await original.evaluate(v=>v.muted),false)
 await page.mouse.wheel(0,-1800)
 await page.waitForFunction(v=>v.paused,original)
 const position=await original.evaluate(v=>v.currentTime)
 await show()
 await page.waitForFunction(({v,position})=>v.isConnected&&!v.paused&&!v.muted&&v.currentTime>position+.15,{v:original,position})
 assert.equal(requests,1)
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))})
 await page.waitForFunction(v=>v.paused,original)
 await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))})
 await playing()
 assert.equal(await original.evaluate(v=>v.isConnected&&!v.paused),true)
 console.log('Campaign video passed: preload, slow response, unmute, scroll resume and visibility changes')
}finally{
 await browser.close()
 fixture.close()
}
