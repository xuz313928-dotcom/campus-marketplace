import {createRequire} from 'node:module';
import {mkdir,writeFile,rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import path from 'node:path';

const root=fileURLToPath(new URL('../../',import.meta.url));
const require=createRequire(new URL('../../frontend/package.json',import.meta.url));
const {chromium,firefox,webkit}=require(path.join(root,'frontend/node_modules/.pnpm/playwright@1.56.1/node_modules/playwright'));
const output=path.join(root,'cloudflare/.runtime/ui-qa');
await mkdir(output,{recursive:true});
const fixture=!process.argv.includes('--isolated')?null:process.argv.includes('--webkit')
 ?await (await import('./isolated-site.mjs')).isolatedSite()
 :await (await import('./layout-fixture.mjs')).layoutFixture()
const origin=fixture?.origin||process.env.LAYOUT_ORIGIN||'https://campus-marketplace.campus-xuz313928.workers.dev';
const results=[];
async function layoutPage(browser,width){
 const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1,serviceWorkers:'block'})
 if(fixture?.handle)await page.route('**/*',fixture.handle)
 if(fixture)page.setDefaultTimeout(15000)
 return page
}

async function adminRefunds(browser){
 const page=await layoutPage(browser,1440)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 try{
  await page.goto(origin+'/admin/#/refunds')
  await page.locator('#admin-username').waitFor()
  assert.equal(await page.locator('#admin-password').getAttribute('type'),'password')
  await page.evaluate(value=>localStorage.setItem('campus.admin.vue.session',JSON.stringify(value)),fixture.admin)
  await page.reload()
  for(const state of ['REFUNDED','EXECUTING']){
   const row=page.getByRole('row').filter({hasText:'CHECK-'+state})
   await row.getByRole('button',{name:'查看详情'}).click()
   const detail=page.getByRole('dialog',{name:/退款处理/})
   await detail.getByText('CHECK-'+state,{exact:true}).waitFor()
   const check=detail.getByRole('button',{name:'核对原退款单'})
   assert.equal(await detail.getByRole('button',{name:/驳回申请|审批并退款/}).count(),0)
   if(state==='EXECUTING'){
    await check.waitFor()
    const sent=page.waitForRequest(r=>r.method()==='PUT'&&r.url().endsWith('/refunds/CHECK-EXECUTING/approve'))
    await check.click()
    // Only inspect the request. The isolated transport refuses all writes.
    assert.deepEqual((await sent).postDataJSON(),{operation:'check'})
   }else{
    await detail.getByText('已核验',{exact:true}).waitFor()
    assert.equal(await check.count(),0)
    await page.keyboard.press('Escape')
    await detail.waitFor({state:'hidden'})
   }
  }
  assert.deepEqual(errors,[])
  console.log('PASS isolated admin refund details and receipt-only request')
 }finally{await page.close()}
}

async function navigation(browser){
 const page=await layoutPage(browser,1440);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(origin+'/#/pages/home/index',{waitUntil:'domcontentloaded'});
  await page.locator('.dept-hero').waitFor();
  const categories=page.locator('.web-categories-trigger')
  const menu=page.locator('#web-category-menu')
  await categories.hover()
  await menu.waitFor()
  await menu.locator('.web-category-menu-grid a').first().focus()
  await page.keyboard.press('Escape')
  await menu.waitFor({state:'hidden'})
  assert.ok(await categories.evaluate(el=>el===document.activeElement),'Escape should return keyboard focus')
  await page.locator('.web-search-toggle').click()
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
  // A partially scrolled masthead must not move under the pointer on focus.
  await page.evaluate(()=>window.scrollTo({top:60,behavior:'instant'}))
  await page.waitForFunction(()=>scrollY===60&&document.documentElement.dataset.marketHeader==='full')
  const community=page.locator('.web-nav-link').filter({hasText:'校园动态'})
  await community.hover()
  const beforePress=await community.boundingBox()
  await page.mouse.down()
  const pressed=await community.boundingBox()
  await page.mouse.up()
  assert.ok(Math.abs(pressed.y-beforePress.y)<1,'pressing a nav link must not move the masthead')
  await page.locator('.community-page').waitFor();
  await page.waitForFunction(()=>document.documentElement.dataset.webSection==='community');
  await page.locator('.web-nav-support').click();
  const dialog=page.locator('.campus-login-dialog')
  await dialog.waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  await page.locator('.web-nav-link').filter({hasText:'我的订单'}).click()
  await dialog.waitFor()
  await page.locator('#auth-username').waitFor();
  assert.equal(await page.locator('#campus-product-search').evaluate(i=>i.form.id),'campus-search-form');
  assert.equal(await page.locator('#auth-username').evaluate(i=>i.form.name),'campus-market-login');
  assert.equal(await page.locator('#auth-password').getAttribute('autocomplete'),'section-campusmarket current-password');
  assert.equal(await page.locator('#auth-username').getAttribute('autocomplete'),'section-campusmarket username');
  await page.locator('#auth-username').click()
  await page.locator('#auth-username').fill('sample_student');
  await page.locator('#auth-password').click()
  await page.locator('#auth-password').fill('ExamplePass123');
  assert.equal(await page.locator('#campus-product-search').inputValue(),'');
  let loginRequests=0;page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/auth/login'))loginRequests++;});
  await page.getByRole('tab',{name:'注册账号'}).click()
  await page.locator('#auth-email').waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  await page.locator('.web-search-toggle').click()
  await page.locator('#campus-product-search').fill('教材');
  await page.locator('#campus-product-search').press('Enter');
  await page.locator('.search-page').waitFor();
  assert.equal(loginRequests,0,'商品搜索不能触发登录提交');
  assert.deepEqual(errors,[]);
  console.log('PASS navigation: search, home return, community, protected routes and separate auth/search forms');
 }catch(error){console.error('Navigation failure '+page.url());await page.screenshot({path:path.join(output,'navigation-error.png')});throw error;}finally{await page.close();}
}

async function inspect(browser,label,width,mobile=false){
 const page=await layoutPage(browser,width);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(origin+(mobile?'/mobile/':'/')+'#/pages/home/index',{waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('.dept-hero').waitFor({state:'visible',timeout:30000});
  if(!mobile)await page.locator('.dept-category-shortcuts > *').nth(1).waitFor({state:'visible'});
  if(!mobile)await page.waitForFunction(()=>[...document.querySelectorAll('.dept-hero-image')].some(image=>image.complete&&image.naturalWidth>0),null,{timeout:30000});
  if(!fixture)await page.screenshot({path:path.join(output,label+'-top.png')})
  let playback=null;
  if(width===1440||mobile){
   await page.locator('.dept-hero').scrollIntoViewIfNeeded()
   const video=page.locator('video.movie-native, .movie-native video').first();
   await video.waitFor({state:'attached'});
   await page.waitForFunction(()=>{const v=document.querySelector('video.movie-native, .movie-native video');return v&&(v.currentTime>.1||v.error);},null,{timeout:20000}).catch(()=>{});
   const first=await video.evaluate(v=>({time:v.currentTime,paused:v.paused,error:v.error?.code||null,ready:v.readyState}));
   if(first.time>.1){
    await page.waitForFunction(t=>document.querySelector('video.movie-native, .movie-native video')?.currentTime>t+.3,first.time,{timeout:10000});
    playback={...first,advanced:true};
   }else playback={...first,advanced:false};
   assert.ok(playback.advanced,`${label}: video did not advance ${JSON.stringify(playback)}`);
  }
  const metrics=await page.evaluate(()=>{
   const rect=selector=>{const el=document.querySelector(selector);if(!el)return null;const r=el.getBoundingClientRect();return{top:r.top+scrollY,bottom:r.bottom+scrollY,height:r.height,display:getComputedStyle(el).display};};
   return{viewport:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,app:rect('#app'),tools:rect('#campus-shell-tools'),footer:rect('.web-footer'),service:rect('.department-home'),heroCount:document.querySelectorAll('.dept-hero').length,campaignCount:document.querySelectorAll('.campaign-hero').length,blocks:[...document.querySelectorAll('.department-home > section,.department-home > nav,.department-home > .dept-promo-strip')].map(e=>({name:e.className,top:e.getBoundingClientRect().top+scrollY,bottom:e.getBoundingClientRect().bottom+scrollY,height:e.getBoundingClientRect().height}))};
  });
  assert.ok(metrics.overflow<=1,`${label}: horizontal overflow ${metrics.overflow}`);
  if(!mobile){
   assert.equal(metrics.heroCount,1,`${label}: duplicate desktop hero`);
   assert.equal(metrics.campaignCount,0,`${label}: mobile poster mounted on web`);
   assert.equal(metrics.tools.height,0,`${label}: empty shell reserves height`);
   assert.ok(Math.abs(metrics.footer.top-metrics.service.bottom)<=100,`${label}: footer gap ${metrics.footer.top-metrics.service.bottom}`);
   const visible=metrics.blocks.filter(b=>b.height>0);
   for(let i=1;i<visible.length;i++)assert.ok(visible[i].top>=visible[i-1].top,`${label}: inconsistent section order`);
  }else{assert.equal(metrics.heroCount,1);assert.equal(metrics.campaignCount,0);assert.equal(metrics.footer,null)}

  if(!mobile){
   const footer=page.locator('.web-footer')
   await footer.scrollIntoViewIfNeeded()
   assert.ok(await footer.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight+1))
   if(!fixture)await page.screenshot({path:path.join(output,label+'-bottom.png')});
  }
  assert.deepEqual(errors,[],`${label}: page errors`);
  results.push({label,...metrics,playback,errors});
  console.log('PASS '+label+' '+JSON.stringify({overflow:metrics.overflow,footerGap:metrics.footer&&metrics.service?metrics.footer.top-metrics.service.bottom:null,heroCount:metrics.heroCount,campaignCount:metrics.campaignCount}));
 }finally{await page.close();}
}

const engine=process.argv.includes('--webkit')?'webkit':process.argv.includes('--firefox')?'firefox':'chromium';
if(engine==='webkit'&&!fixture)throw Error('WebKit checks require --isolated');
const browser=await ({firefox,webkit,chromium})[engine].launch(engine==='chromium'?{headless:true,channel:'chrome'}:{headless:true});
console.log('Testing',engine,browser.version(),origin)
try{
 for(const width of [1440,990,495])await inspect(browser,engine+'-'+width,width);
 await inspect(browser,engine+'-mobile',390,true);
 await navigation(browser);
 if(fixture)await adminRefunds(browser)
}finally{await browser.close();fixture?.close()}
const target=path.join(output,engine+(fixture?'-isolated':'')+'-layout.json');
await writeFile(target+'.tmp',JSON.stringify({origin,checkedAt:new Date().toISOString(),results},null,2));
await rename(target+'.tmp',target);
