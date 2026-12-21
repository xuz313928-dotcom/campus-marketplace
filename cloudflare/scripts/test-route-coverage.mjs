import {layoutFixture} from './layout-fixture.mjs'
import {create} from '../src/db.mjs'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
const {firefox,webkit}=require('../../frontend/node_modules/.pnpm/playwright@1.56.1/node_modules/playwright')
const allowWrite=(method,path)=>method==='POST'&&(path==='/api/orders/LOCAL-ORDER/refunds'||/^\/api\/admin\/support\/conversations\/\d+\/(takeover|messages|close)$/.test(path))||
 method==='PUT'&&/^\/api\/admin\/refunds\/REF[\w-]+\/reject$/.test(path)
const fixture=await layoutFixture({allowWrite})
const {origin,db,admin,session,asset}=fixture
const member=await session('reader','USER'),seller=await session('owner','USER')
const ownerId=member.userInfo.id,peerId=seller.userInfo.id
const images=[asset('campus-campaign-'),asset('campus-bicycle-')]
const goods=await create(db,'goods',{description:'隔离测试商品',price:12,images,categoryId:1,stock:1,goodsType:'PHYSICAL',condition:'LIKE_NEW'},{ownerId:peerId,title:'校园单车',state:'APPROVED'})
const goodsId=goods.id
const shipped=await create(db,'goods',{price:12,images,categoryId:1},{ownerId:peerId,title:'已发货单车',state:'APPROVED'})
const trade={ownerId,peerId,goodsId:shipped.id,title:shipped.title}
const stamp=new Date().toISOString()
const order=await create(db,'order',{trackingNumber:'LOCAL-TRACK-001',company:'YUNDA',shippedAt:stamp,orderNo:'LOCAL-ORDER',actualAmount:12,deliveryMethod:'EXPRESS',paymentVerified:true,paidAt:stamp,goodsType:'PHYSICAL',pendingCaseCount:0},{...trade,state:'SHIPPED'})
const reserved=await create(db,'goods',{price:12,images,categoryId:1},{ownerId:peerId,title:'预约单车',state:'APPROVED'})
const meetup=await create(db,'meetup',{tradeNo:'LOCAL-MEET',appointmentTime:stamp,meetupLocation:'图书馆',actualAmount:12,events:[]},{...trade,goodsId:reserved.id,state:'AWAITING_MEETUP'})
const post=await create(db,'post',{content:'测试正文',images},{ownerId:peerId,title:'校园近况',state:'APPROVED'})
const notice=await create(db,'notification',{type:'GOODS',content:'商品消息',relatedId:goodsId,isRead:true},{ownerId,title:'交易提醒',state:'READ'})
const doc=await create(db,'knowledge',{filename:'rules.txt',enabled:true,chunks:[{chunkNo:0,text:'阅读测试',pageNumber:null}]},{ownerId:admin.userInfo.id,title:'帮助资料',state:'READY'})
const params={'orders/detail':'orderNo=LOCAL-ORDER','reservations/detail':'id='+meetup.id,'goods/detail':'id='+goodsId,'goods/reviews':'goodsId='+goodsId,'chat/index':'userId='+peerId+'&goodsId='+goodsId,'community/detail':'id='+post.id,'notifications/detail':'id='+notice.id,'knowledge/detail':'id='+doc.id}
const paths=JSON.parse(await readFile(new URL('../../frontend/packages/mobile/src/pages.json',import.meta.url))).pages.map(x=>x.path.slice(6))
const {pages}=await import('../../frontend/packages/admin-vue/src/pages.ts')
const tabs=pages.map(page=>page.key)
assert.ok(paths.includes('home/index')&&paths.includes('refunds/index')&&paths.length===new Set(paths).size)
assert.ok(tabs.includes('dashboard')&&tabs.includes('refunds')&&tabs.length===new Set(tabs).size)
const engine=process.argv.includes('--webkit')?webkit:firefox
const browser=await engine.launch({headless:true})
console.log('Testing',engine.name(),browser.version(),origin)
async function open(path,isAdmin,errors,mobile=false){
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},serviceWorkers:'block'})
 page.setDefaultTimeout(8000)
 page.on('pageerror',e=>errors.push(e.message.slice(0,150)))
 page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)})
 await page.route('**/*',async route=>{
  const r=route.request()
  if(r.method()!=='GET'&&!allowWrite(r.method(),new URL(r.url()).pathname))errors.push(r.method()+' '+new URL(r.url()).pathname)
  return fixture.handle(route)
 })
 await page.addInitScript(({admin,member})=>{
  if(admin)localStorage.setItem('campus.admin.vue.session',JSON.stringify(admin))
  if(member)localStorage.setItem('campus-mobile-auth',JSON.stringify({type:'object',data:{accessToken:member.accessToken,user:member.userInfo}}))
 },{admin:isAdmin?admin:null,member:!isAdmin&&path!=='auth/index'?member:null})
 return page
}
async function check(path,isAdmin,mobile=false){
 const errors=[],page=await open(path,isAdmin,errors,mobile)
 try{
  const dest=isAdmin?'/admin/#/'+path:(mobile?'/mobile/':'/')+'#/pages/'+path+(params[path]?'?'+params[path]:'')
  await page.goto(origin+dest,{waitUntil:'domcontentloaded'})
  await page.waitForSelector(isAdmin?'main.content':!mobile&&path==='auth/index'?'.campus-login-dialog':'uni-page-body .page')
  await page.waitForLoadState('networkidle')
  const info=await page.evaluate(isAdmin=>{
   const main=document.querySelector(isAdmin?'main.content':'.campus-login-dialog,uni-page-body .page')
   return [location.hash,main?.innerText.trim().replace(/\s+/g,' ').slice(0,55),document.documentElement.scrollWidth-innerWidth,...[...document.images].filter(i=>i.complete&&!i.naturalWidth&&i.getAttribute('src')&&i.clientWidth).map(i=>i.getAttribute('src').slice(0,40)).slice(0,2)]
  },isAdmin)
  const [hash,content,overflow,...broken]=info
  const expected=!mobile&&path==='auth/index'?'#/':path==='support/index'?'#/pages/assistant/index':dest.slice(dest.indexOf('#')).split('?')[0]
  assert.equal(hash.split('?')[0],expected,path)
  assert.ok(content&&!/加载失败|页面不存在|权限列表加载失败/.test(content),path+' '+content)
  assert.ok(overflow<=1,path+' overflow '+overflow)
  if(!isAdmin&&!mobile&&path==='home/categories'){
   const heading=await page.locator('.directory-name').boundingBox()
   const all=await page.locator('.market-category-all').boundingBox()
   assert.ok(heading.y<250&&all.y<heading.y+heading.height&&all.x>heading.x+heading.width,'compact category header')
   const tiles=page.locator('.market-category-list .market-category')
   const boxes=await tiles.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()))
   assert.ok(boxes.length>=6&&boxes[0].width<245&&boxes[0].y===boxes[4].y&&boxes[5].y>boxes[0].y,'five-column directory')
   const label=await tiles.first().getAttribute('aria-label')
   await tiles.first().click()
   await page.waitForURL('**/pages/search/index?categoryId=*')
   await page.locator('.catalogue-title').filter({hasText:label}).waitFor({state:'attached'})
  }
  if(!isAdmin&&path==='goods/detail'){
   assert.equal(await page.locator('.purchase-action-button:visible').count(),0)
   await page.getByRole('button',{name:'预约见面',exact:true}).click()
   await page.locator('#reservation-form .reserve-submit-button').click()
   await page.getByText('请填写见面地点、日期和时间',{exact:true}).waitFor()
  }
  if(!isAdmin&&path==='publish/index')assert.equal(await page.locator('#publish-type:visible').count(),0)
  if(isAdmin)assert.equal(await page.locator('main .el-pagination:visible').count(),0,path+' only one page')
  if(isAdmin&&path==='promotions')assert.match(await page.locator('main').innerText(),/顺序\s*\d+/)
  assert.deepEqual([...errors,...broken],[],path)
 }catch(error){failures.push([mobile?'mobile/'+path:path,error.message.slice(0,350)])}finally{await page.close()}
}
async function aftercare(){
 const errors=[],buyer=await open('orders/detail',false,errors),staff=await open('refunds',true,errors)
 const orderUrl=origin+'/#/pages/orders/detail?orderNo=LOCAL-ORDER'
 const state=()=>db.db.prepare("SELECT state,json_extract(body,'$.pendingCaseCount') pending FROM records WHERE id=?").get(order.id)
 try{
  await buyer.goto(origin+'/#/pages/goods/detail?id='+goodsId)
  await buyer.getByRole('button',{name:'查看第 2 张商品图片'}).click()
  await buyer.locator('.photo-counter').filter({hasText:'2 / 2'}).waitFor()
  await buyer.getByRole('button',{name:'查看第 1 张商品图片'}).click()
  await buyer.locator('.photo-counter').filter({hasText:'1 / 2'}).waitFor()
  console.log('PASS gallery')
  let releaseOrder
  const waiting=new Promise(resolve=>{releaseOrder=resolve})
  await buyer.route('**/api/orders/LOCAL-ORDER',async route=>{await waiting;return route.fallback()},{times:1})
  try{
   await buyer.goto(orderUrl)
   await buyer.locator('.purchase-page .state-panel-loading').waitFor()
   assert.ok(await buyer.locator('.web-footer').evaluate(el=>el.getBoundingClientRect().top>=innerHeight-1),
    'order details must reserve the viewport while loading')
  }finally{releaseOrder()}
  await buyer.getByText('LOCAL-TRACK-001',{exact:true}).waitFor()
  await buyer.locator('.tracking-unavailable').filter({hasText:'可凭运单号'}).waitFor()
  await buyer.locator('.refund-toggle').click()
  await buyer.locator('.refund-form textarea').fill('隔离测试申请核实商品情况')
  await buyer.locator('.refund-form .main-button').click()
  await buyer.locator('.refund-toggle').waitFor({state:'hidden'})
  assert.equal(state().pending,1)
  await staff.goto(origin+'/admin/#/refunds')
  const row=staff.getByRole('row').filter({hasText:'LOCAL-ORDER'})
  await row.getByRole('button',{name:'查看详情'}).click()
  await staff.getByRole('button',{name:'驳回申请'}).click()
  const dialog=staff.getByRole('dialog',{name:'驳回退款'})
  await dialog.locator('textarea').fill('已核对交付记录，请补充凭证')
  await dialog.getByRole('button',{name:'确认提交'}).click()
  await dialog.waitFor({state:'hidden'})
  await row.filter({hasText:/驳回|拒绝|未通过/}).waitFor()
  await buyer.goto(origin+'/#/pages/refunds/index')
  const card=buyer.locator('.refund-card').filter({hasText:'LOCAL-ORDER'})
  await card.getByText('未通过',{exact:true}).waitFor()
  assert.match(await card.innerText(),/已核对交付记录，请补充凭证/)
  assert.equal(state().pending,0)
  assert.equal(state().state,'SHIPPED')
  await buyer.goto(orderUrl)
  await buyer.locator('.refund-toggle').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS refund application, admin rejection and buyer status')

  const history={trackingNumber:'LOCAL-RETURN-002',company:'YUNDA',deliveryMethod:'EXPRESS',
   orderNo:'LOCAL-RETURN',actualAmount:12,shippedAt:stamp,logisticsStatus:'REJECTED',
   trackRecords:[{time:stamp,statusDesc:'包裹已退回寄件人',location:'图书馆'}]}
  const returned=await create(db,'goods',{price:12,images,categoryId:1,stock:1},{ownerId:peerId,title:'退件单车',state:'APPROVED'})
  const shipped=await create(db,'order',history,{...trade,goodsId:returned.id,state:'SHIPPED'})
  db.db.prepare("UPDATE records SET state='REFUNDED' WHERE id=?").run(shipped.id)
  await buyer.goto(origin+'/#/pages/orders/detail?orderNo=LOCAL-RETURN')
  await buyer.reload()
  await buyer.locator('.tracking-number').filter({hasText:history.trackingNumber}).waitFor()
  await buyer.getByText('查看物流轨迹',{exact:true}).click()
  await buyer.locator('.tracking-description').filter({hasText:'包裹已退回寄件人'}).waitFor()
  await staff.goto(origin+'/admin/#/logistics')
  const shipment=staff.getByRole('row').filter({hasText:history.trackingNumber})
  await shipment.getByRole('button').click()
  await staff.locator('.track-section').filter({hasText:'包裹已退回寄件人'}).waitFor()
  assert.equal(await staff.getByRole('button',{name:'同步承运商轨迹'}).isDisabled(),true)
  assert.deepEqual(errors,[])
  console.log('PASS refunded shipment history on buyer and admin screens')
 }finally{await buyer.close();await staff.close()}
}
async function supportInbox(){
 const errors=[],staff=await open('support',true,errors)
 const inbox=staff.locator('.support-layout'),rows=inbox.locator('.support-row')
 const filter=label=>inbox.locator('.support-filters button').filter({hasText:label})
 const button=name=>inbox.getByRole('button',{name,exact:true})
 try{
  await staff.goto(origin+'/admin/#/support')
  await inbox.getByText('暂无客服会话',{exact:true}).waitFor()
  assert.equal(await inbox.locator('.support-conversation,.el-pagination').count(),0)
  const waiting=await create(db,'support',{lastMessagePreview:'需要帮助'},{ownerId,state:'WAITING',title:'预约交付咨询'})
  for(const title of ['退款进度','如何发布闲置','商品详情','订单确认','更改资料']){
   await create(db,'support',{lastMessagePreview:'感谢解答'},{ownerId,state:'CLOSED',title})
  }
  await staff.getByRole('button',{name:'刷新',exact:true}).click()
  await rows.first().filter({hasText:'预约交付咨询'}).waitFor()
  assert.equal(await rows.count(),6)
  await filter('待人工').click()
  await rows.nth(1).waitFor({state:'detached'})
  await rows.first().click()
  await button('接管会话').click()
  await inbox.locator('textarea').fill('请确认预约地点。')
  await button('发送回复').click()
  await inbox.locator('.role-staff').filter({hasText:'请确认预约地点。'}).waitFor()
  assert.equal(await filter('人工中').getAttribute('aria-pressed'),'true')
  await button('返回列表').click()
  await filter('待人工').click()
  await inbox.getByText('暂无等待人工接待的会话').waitFor()
  assert.equal(await inbox.locator('.support-conversation,.el-pagination').count(),0)
  await button('查看全部会话').click()
  await rows.nth(5).waitFor()
  assert.match(await rows.first().innerText(),/请确认预约地点/)
  assert.match(await filter('人工中').innerText(),/1/)
  assert.match(await filter('已关闭').innerText(),/5/)
  await rows.first().click()
  await button('关闭会话').click()
  await staff.locator('.el-message-box').getByRole('button',{name:'关闭会话'}).click()
  await inbox.locator('.support-composer .el-tag').filter({hasText:'已关闭'}).waitFor()
  await filter('已关闭').filter({hasText:'6'}).waitFor()
  assert.equal(db.db.prepare("SELECT state FROM records WHERE id=?").get(waiting.id).state,'CLOSED')
  assert.equal(await inbox.locator('textarea').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS support inbox filtering, takeover, reply, close and counts')
 }finally{await staff.close()}
}
async function adminLists(){
 const errors=[],p=await open('community',true,errors)
 const main=p.locator('main.content')
 const visit=async key=>{
  await p.goto(origin+'/admin/#/'+key)
  await p.waitForLoadState('networkidle')
 }
 const button=name=>main.getByRole('button',{name,exact:true})
 try{
  await visit('community')
  await main.locator('.el-table').getByText('校园近况',{exact:true}).waitFor()
  await p.route('**/api/posts/'+post.id,route=>route.abort(),{times:1})
  await main.locator('.el-table').getByRole('button',{name:'查看详情'}).first().click()
  await p.getByRole('button',{name:'重新加载',exact:true}).click()
  await p.locator('.el-drawer').getByText('测试正文',{exact:true}).waitFor()
  await p.keyboard.press('Escape')
  await p.getByRole('dialog',{name:'动态内容与审核'}).waitFor({state:'hidden'})
  await main.locator('.community-toolbar button').filter({hasText:'待审核'}).click()
  await button('查看全部动态').click()
  await main.locator('.el-table').getByText('校园近况',{exact:true}).waitFor()
  await visit('trades')
  await main.locator('.el-table').getByText('¥12.00',{exact:true}).waitFor()
  const orders=main.getByRole('textbox',{name:'搜索全部记录'})
  await orders.fill('LOCAL-NO-MATCH')
  await orders.press('Enter')
  await main.getByText('没有符合筛选条件的记录').waitFor()
  await orders.fill('LOCAL-ORDER')
  await button('查询').click()
  await main.getByText('筛选结果 1 条').waitFor()
  const area=main.getByRole('navigation',{name:'订单与交付'})
  await area.getByRole('button',{name:'支付记录'}).click()
  await main.locator('.el-table').first().waitFor()
  await area.getByRole('button',{name:'交易订单'}).click()
  await main.getByText('筛选结果 1 条').waitFor()
  assert.equal(await orders.inputValue(),'LOCAL-ORDER')
  await main.locator('.el-table').getByRole('button',{name:'查看详情'}).first().click()
  const related=p.getByRole('navigation',{name:'关联记录'})
  await related.getByText('查物流').click()
  await p.locator('.el-drawer:visible').waitFor({state:'hidden'})
  await main.locator('.el-table').getByText('LOCAL-TRACK-001',{exact:true}).waitFor()
  assert.equal(await main.locator('input').evaluateAll(nodes=>nodes.filter(node=>node.value==='LOCAL-ORDER').length),1)
  await button('返回交易订单详情').click()
  await related.getByText('查退款').click()
  await p.locator('.el-drawer').waitFor({state:'hidden'})
  assert.ok(!p.url().includes('LOCAL-ORDER'))
  await button('返回交易订单详情').click()
  await related.getByText('买家信用').click()
  await p.locator('.el-drawer').waitFor({state:'hidden'})
  assert.equal(await p.locator('#credit-user').inputValue(),String(ownerId))
  await button('返回交易订单详情').click()
  await related.getByText('卖家信用').waitFor()
  await p.keyboard.press('Escape')
  await p.locator('.el-drawer').waitFor({state:'hidden'})
  assert.equal(await orders.inputValue(),'LOCAL-ORDER')
  await button('清除筛选').click()
  await main.getByText('共 1 条',{exact:true}).waitFor()
  await main.getByText('线下预约',{exact:true}).click()
  await main.locator('.el-table').getByText('LOCAL-MEET',{exact:true}).waitFor()
  await visit('credit')
  await button('按账号查找用户').waitFor()
  assert.equal(await main.locator('.el-table,.el-pagination').count(),0)
  await button('按账号查找用户').click()
  const search=main.getByRole('textbox',{name:'搜索用户账号'})
  await search.fill('missing-user')
  await search.press('Enter')
  await main.getByText('没有符合筛选条件的记录').waitFor()
  await button('清除筛选').click()
  await main.getByRole('row').filter({hasText:'reader'}).getByRole('button',{name:'信用流水'}).click()
  await p.waitForURL('**/#/credit?userId='+ownerId)
  await main.getByText('该用户暂无信用流水').waitFor()
  await button('按账号切换用户').click()
  await search.waitFor()
  await visit('categories')
  const keywords=main.getByRole('textbox',{name:'搜索记录'})
  await keywords.fill('不存在的分类')
  await keywords.press('Enter')
  await main.getByText('没有匹配的记录').waitFor()
  await button('清除筛选').click()
  await button('图书教材').click()
  await p.getByRole('dialog').waitFor()
  await p.keyboard.press('Escape')
  await p.getByRole('dialog').waitFor({state:'hidden'})
  await visit('promotions')
  await main.getByRole('button',{name:'校园动态',exact:true}).click()
  assert.equal(await p.locator('.visit-market').getAttribute('href'),'/#/pages/community/index')
  await main.getByRole('button',{name:'网站品牌',exact:true}).click()
  await main.locator('.brand-preview').waitFor()
  assert.equal(await p.locator('.visit-market').getAttribute('href'),'/#/pages/home/index')
  await visit('ai-configuration')
  await button('保存配置').waitFor()
  assert.doesNotMatch(await main.innerText(),/未通过/)
  for(let i=0;i<22;i++)await create(db,'tag',{name:'隔离标签'+i,enabled:true},{title:'隔离标签'+i,state:'ACTIVE'})
  await visit('tags')
  await main.locator('.el-pagination .btn-next').click()
  await main.locator('.el-table').getByText('隔离标签0',{exact:true}).waitFor()
  assert.ok(await p.evaluate(()=>window.scrollY<5),'翻页应回到列表顶部')
  const returnToTags=async()=>{
   await p.locator('#admin-navigation').getByText('数据概览',{exact:true}).click()
   await p.locator('.trend-metrics').waitFor()
   await p.getByRole('button',{name:'最近访问'}).click()
   await p.getByRole('navigation',{name:'最近访问的页面'}).getByRole('button',{name:/标签管理/}).click()
  }
  await returnToTags()
  await main.locator('.el-table').getByText('隔离标签0',{exact:true}).waitFor()
  const filter=main.getByRole('textbox',{name:'搜索记录'})
  await filter.fill('隔离标签20')
  await filter.press('Enter')
  await main.locator('.el-table').getByText('隔离标签20',{exact:true}).waitFor()
  await main.locator('.el-pagination').waitFor({state:'detached'})
  assert.deepEqual(errors,[])
  await returnToTags()
  await main.locator('.el-table').getByText('隔离标签20',{exact:true}).waitFor()
  assert.equal(await filter.inputValue(),'隔离标签20')
  assert.equal(await main.locator('.el-pagination').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS recent page, pagination, filters and re-fetch')
  console.log('PASS community filter, trade values, credit lookup, category detail, AI draft, paged tags')
 }finally{await p.close()}
}
async function adminResponse(){
 const errors=[],p=await open('tags',true,errors),reads=[]
 p.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/admin/'))reads.push(u.pathname+u.search)})
 try{
  await p.goto(origin+'/admin/#/tags',{waitUntil:'networkidle'})
  await p.locator('main .resource-toolbar').waitFor()
  assert.equal(reads.filter(path=>path.includes('/statistics/')).length,0,'子页面不预载概览')
  let release
  const delay=new Promise(resolve=>{release=resolve})
  await p.route('**/api/admin/tags*',async route=>{await delay;await route.fallback()},{times:1})
  const refresh=p.locator('.page-actions button').filter({hasText:'刷新'})
  const started=p.waitForRequest('**/api/admin/tags*')
  await refresh.click()
  try{
   await started
   assert.equal(await refresh.getAttribute('aria-busy'),'true')
  }finally{release()}
  await p.locator('.page-actions button[aria-busy="false"]').waitFor()
  const search=p.getByRole('searchbox',{name:'查找管理功能'})
  await p.keyboard.press('Control+k')
  await p.locator('.nav-search input:focus').waitFor()
  await search.fill('用户管理')
  await search.press('ArrowDown')
  assert.equal(await p.locator('#admin-navigation button:focus').innerText(),'用户管理')
  await search.fill('')
  await p.locator('#admin-navigation').getByText('数据概览',{exact:true}).click()
  await p.locator('.trend-metrics').waitFor()
  await p.waitForLoadState('networkidle')
  reads.length=0
  await p.getByRole('button',{name:'近7天',exact:true}).click()
  await p.waitForLoadState('networkidle')
  assert.deepEqual(reads,['/api/admin/statistics/trend?days=7'])
  await p.getByRole('button',{name:'查看注册用户'}).click()
  await p.locator('main .user-filters').waitFor()
  await p.waitForLoadState('networkidle')
  assert.deepEqual(errors,[])
  console.log('PASS admin deep link, trend-only reload and metric shortcut')
 }finally{await p.close()}
}
async function reservationWindowTest(){
 for(let i=0;i<40;i++){
  const item=await create(db,'goods',{price:12,images,categoryId:1},{ownerId:peerId,title:'预约读物'+i,state:'APPROVED'})
  await create(db,'meetup',{tradeNo:'LOCAL-LIST-'+i,appointmentTime:stamp,meetupLocation:'图书馆',actualAmount:12,events:[]},{ownerId,peerId,goodsId:item.id,title:item.title,state:'AWAITING_MEETUP'})
 }
 for(const [path,mobile] of [['reservations/index',false],['messages/index?section=reservations',true]]){
  const errors=[],p=await open(path,false,errors,mobile)
  try{
   await p.goto(origin+(mobile?'/mobile/':'/')+'#/pages/'+path,{waitUntil:'networkidle'})
   const cards=p.locator('.reservation-card'),more=p.locator('.reservation-more')
   await cards.first().waitFor()
   assert.equal(await cards.count(),16)
   for(const n of [32,41]){
    await more.scrollIntoViewIfNeeded()
    await cards.nth(n-1).waitFor({state:'attached'})
    assert.equal(await cards.count(),n)
   }
   assert.equal(await more.count(),0)
   assert.deepEqual(errors,[])
   console.log('PASS',path,'16 / 32 / 41')
  }finally{await p.close()}
 }
}
const failures=[]
try{
 console.log('routes',paths.length,tabs.length)
 const items=[...paths.map(p=>[p,false]),...paths.map(p=>[p,false,true]),...tabs.map(p=>[p,true])]
 await Promise.all(Array.from({length:3},async()=>{while(items.length)await check(...items.shift())}))
 assert.deepEqual(failures,[])
 console.log('PASS desktop',paths.length,'mobile',paths.length,'admin',tabs.length)
 await adminResponse()
 await adminLists()
 await aftercare()
 await supportInbox()
 await reservationWindowTest()
}finally{await browser.close();fixture.close()}
