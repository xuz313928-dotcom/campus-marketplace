import {createRequire} from 'node:module';
import {mkdir,writeFile,rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import path from 'node:path';

const root=fileURLToPath(new URL('../../',import.meta.url));
const require=createRequire(new URL('../../frontend/package.json',import.meta.url));
const {chromium,firefox}=require(path.join(root,'frontend/node_modules/.pnpm/playwright@1.56.1/node_modules/playwright'));
const output=path.join(root,'cloudflare/.runtime/ui-qa');
await mkdir(output,{recursive:true});
const origin=process.env.LAYOUT_ORIGIN||'https://campus-marketplace.campus-xuz313928.workers.dev';
const results=[];

async function navigation(browser){
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(origin+'/#/pages/home/index',{waitUntil:'domcontentloaded'});
  await page.locator('.dept-hero').waitFor();
  await page.getByRole('searchbox',{name:'搜索校园闲置'}).fill('耳机');
  await page.locator('.web-search-submit').click();
  await page.waitForURL(/pages\/search\/index/);
  await page.locator('.search-page').waitFor();
  await page.waitForFunction(()=>document.documentElement.dataset.webSection==='catalog');
  await page.locator('.web-brand').click();
  await page.waitForURL(/#\/(?:pages\/home\/index)?$/);
  await page.locator('.dept-hero').waitFor();
  await page.waitForFunction(()=>document.documentElement.dataset.webSection==='home');
  assert.equal(await page.locator('.campaign-hero').count(),0);
  await page.locator('.web-nav-link').filter({hasText:'校园动态'}).click();
  await page.locator('.community-page').waitFor();
  await page.waitForFunction(()=>document.documentElement.dataset.webSection==='community');
  await page.locator('.web-nav-support').click();
  await page.locator('.auth-page').waitFor();
  assert.match(decodeURIComponent(new URL(page.url()).hash),/assistant/);
  await page.waitForFunction(()=>document.documentElement.dataset.webExperience==='auth');
  await page.locator('.web-brand').click();
  await page.locator('.dept-hero').waitFor();
  await page.waitForFunction(()=>document.documentElement.dataset.webSection==='home');
  await page.locator('.web-nav-link').filter({hasText:'我的订单'}).click();
  await page.locator('.auth-page').waitFor();
  assert.match(page.url(),/redirect=/);
  await page.locator('#auth-username').waitFor();
  assert.equal(await page.locator('#campus-product-search').evaluate(i=>i.form.id),'campus-search-form');
  assert.equal(await page.locator('#auth-username').evaluate(i=>i.form.id),'campus-auth-form');
  assert.equal(await page.locator('#auth-password').getAttribute('autocomplete'),'current-password');
  assert.equal(await page.locator('#auth-username').getAttribute('autocomplete'),'username');
  await page.locator('#auth-username').fill('sample_student');
  await page.locator('#auth-password').fill('ExamplePass123');
  assert.equal(await page.locator('#campus-product-search').inputValue(),'');
  let loginRequests=0;page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/auth/login'))loginRequests++;});
  await page.locator('#campus-product-search').fill('教材');
  await page.locator('#campus-product-search').press('Enter');
  await page.locator('.search-page').waitFor();
  assert.equal(loginRequests,0,'商品搜索不能触发登录提交');
  assert.deepEqual(errors,[]);
  console.log('PASS navigation: search, home return, community, protected routes and separate auth/search forms');
 }catch(error){console.error('Navigation failure '+page.url());await page.screenshot({path:path.join(output,'navigation-error.png')});throw error;}finally{await page.close();}
}

async function inspect(browser,label,width,mobile=false){
 const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(origin+(mobile?'/mobile/':'/')+'#/pages/home/index',{waitUntil:'domcontentloaded',timeout:60000});
  await page.locator(mobile?'.campaign-hero':'.dept-service').waitFor({state:'visible',timeout:30000});
  if(!mobile)await page.locator('.dept-category-shortcuts > *').nth(1).waitFor({state:'visible'});
  if(!mobile)await page.waitForFunction(()=>[...document.querySelectorAll('.dept-hero-image')].some(image=>image.complete&&image.naturalWidth>0),null,{timeout:30000});
  let playback=null;
  if(width===1440||mobile){
   const video=page.locator('.movie-native video');
   await video.waitFor({state:'attached'});
   await page.waitForFunction(()=>{const v=document.querySelector('.movie-native video');return v&&(v.currentTime>.1||v.error);},null,{timeout:20000}).catch(()=>{});
   const first=await video.evaluate(v=>({time:v.currentTime,paused:v.paused,error:v.error?.code||null,ready:v.readyState}));
   if(first.time>.1){
    await page.waitForFunction(t=>document.querySelector('.movie-native video')?.currentTime>t+.3,first.time,{timeout:10000});
    playback={...first,advanced:true};
   }else playback={...first,advanced:false};
   if(label.startsWith('chromium'))assert.ok(playback.advanced,`${label}: video did not advance ${JSON.stringify(playback)}`);
  }
  const metrics=await page.evaluate(()=>{
   const rect=selector=>{const el=document.querySelector(selector);if(!el)return null;const r=el.getBoundingClientRect();return{top:r.top+scrollY,bottom:r.bottom+scrollY,height:r.height,display:getComputedStyle(el).display};};
   return{viewport:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,app:rect('#app'),tools:rect('#campus-shell-tools'),footer:rect('.web-footer'),service:rect('.dept-service'),heroCount:document.querySelectorAll('.dept-hero').length,campaignCount:document.querySelectorAll('.campaign-hero').length,blocks:[...document.querySelectorAll('.department-home > section,.department-home > nav,.department-home > .dept-promo-strip')].map(e=>({name:e.className,top:e.getBoundingClientRect().top+scrollY,bottom:e.getBoundingClientRect().bottom+scrollY,height:e.getBoundingClientRect().height}))};
  });
  assert.ok(metrics.overflow<=1,`${label}: horizontal overflow ${metrics.overflow}`);
  if(!mobile){
   assert.equal(metrics.heroCount,1,`${label}: duplicate desktop hero`);
   assert.equal(metrics.campaignCount,0,`${label}: mobile poster mounted on web`);
   assert.equal(metrics.tools.height,0,`${label}: empty shell reserves height`);
   assert.ok(metrics.footer.top-metrics.service.bottom<=100,`${label}: footer gap ${metrics.footer.top-metrics.service.bottom}`);
   const visible=metrics.blocks.filter(b=>b.height>0);
   for(let i=1;i<visible.length;i++)assert.ok(visible[i].top>=visible[i-1].top,`${label}: inconsistent section order`);
  }else{assert.equal(metrics.heroCount,0);assert.equal(metrics.campaignCount,1);}
  await page.screenshot({path:path.join(output,label+'-top.png')});
  if(!mobile){
   await page.locator('.web-footer').scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(output,label+'-bottom.png')});
  }
  assert.deepEqual(errors,[],`${label}: page errors`);
  results.push({label,...metrics,playback,errors});
  console.log('PASS '+label+' '+JSON.stringify({overflow:metrics.overflow,footerGap:metrics.footer&&metrics.service?metrics.footer.top-metrics.service.bottom:null,heroCount:metrics.heroCount,campaignCount:metrics.campaignCount}));
 }finally{await page.close();}
}

const engine=process.argv.includes('--firefox')?'firefox':'chromium';
const browser=await (engine==='firefox'?firefox:chromium).launch(engine==='chromium'?{headless:true,channel:'chrome'}:{headless:true});
try{
 for(const width of [1440,990,495])await inspect(browser,engine+'-'+width,width);
 await inspect(browser,engine+'-mobile',390,true);
 await navigation(browser);
}finally{await browser.close();}
const target=path.join(output,engine+'-layout.json');
await writeFile(target+'.tmp',JSON.stringify({origin,checkedAt:new Date().toISOString(),results},null,2));
await rename(target+'.tmp',target);
