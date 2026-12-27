// Run after building the three frontends. Keep the full cover pending until
// the reveal is visible to reproduce the former network-dependent skip.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {layoutFixture} from './layout-fixture.mjs'

const {chromium}=createRequire(import.meta.url)('../../frontend/node_modules/.pnpm/playwright@1.56.1/node_modules/playwright')
const fixture=await layoutFixture()
const browser=await chromium.launch({channel:'chrome'})
try{
 for(const mode of ['slow','reduced','full']){
  const page=await browser.newPage({
   viewport:{width:695,height:781},deviceScaleFactor:1.5,serviceWorkers:'block',
   reducedMotion:mode==='slow'?'no-preference':'reduce'
  })
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  let release
  const photo=new Promise(resolve=>{release=resolve})
  await page.route('**/*',async route=>{
   if(mode==='slow'&&route.request().url().includes('edition-ride-'))await photo
   await fixture.handle(route)
  })
  await page.addInitScript(()=>{
   window.openingEvents=[]
   document.addEventListener('animationstart',event=>{
    if(event.animationName.startsWith('startup-'))window.openingEvents.push(event.animationName)
   },true)
  })
  const layer=page.locator('.web-startup.is-playing')
  await page.goto(fixture.origin+(mode==='full'?'/?intro=1':'/')+'#/pages/home/index',{waitUntil:'domcontentloaded'})
  await layer.waitFor({state:'attached',timeout:8000})
  if(mode==='slow'){
   await page.setViewportSize({width:696,height:779})
   await page.waitForTimeout(1050)
   assert.equal(await layer.count(),1)
   const frame=page.locator('.startup-frame')
   assert.match(await frame.evaluate(el=>getComputedStyle(el).backgroundImage),/data:image\/webp/)
   assert.equal(await frame.locator('.startup-photo').evaluate(el=>el.naturalWidth),0)
  }
  release()
  await layer.waitFor({state:'detached',timeout:4000})
  const events=await page.evaluate(()=>window.openingEvents)
  const ran=name=>events.some(e=>e.startsWith('startup-'+name))
  if(mode==='reduced')assert.ok(ran('dissolve')&&!ran('land'))
  else assert.ok(ran('slice')&&ran('light')&&ran('land'))
  assert.equal(await page.locator('#app[inert],html[data-web-startup],.startup-poster').count(),0)
  if(mode==='slow'){
   await page.locator('.web-header .web-brand').click()
   await layer.waitFor({timeout:4000})
   await page.keyboard.press('Escape')
   await layer.waitFor({state:'detached',timeout:1500})
  }
  assert.deepEqual(errors,[])
  await page.close()
  console.log('PASS 695x781 opening',mode)
 }
}finally{
 await browser.close()
 fixture.close()
}
