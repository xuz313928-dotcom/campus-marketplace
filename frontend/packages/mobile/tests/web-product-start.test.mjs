import {test} from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
const script=readFileSync(new URL('../src/web/early-product.js',import.meta.url),'utf8')
const photo='https://cdn.dummyjson.com/product-images/example/1.webp'
function open({hash='#/pages/goods/detail?id=451',auth=null,image=photo,failed=false,content=[],catalog=null,saveData=false,silent=false,reduced=false}={}){
 const calls=[],links=[],events={}
 const context={navigator:{connection:{saveData}},URL,URLSearchParams,AbortSignal,location:{hash,origin:'https://campus.test'},
  document:{documentElement:{dataset:{}},createElement:()=>({}),head:{append:e=>links.push(e)}},
  Audio:class{constructor(src){this.src=src}},matchMedia:()=>({matches:reduced}),
  localStorage:{getItem:key=>key==='campus-opening-muted'?(silent?'1':null):auth},addEventListener:(name,fn)=>events[name]=fn,
  fetch:async path=>{
   calls.push(path)
   if(failed)throw Error('offline')
   return {status:200,json:async()=>({code:200,data:{id:451,images:[image],content}})}
  }}
 context.window=context
 vm.runInNewContext(script.replace("/* catalog images */null",JSON.stringify(catalog)).replace("/* home image */''","'/assets/edition-ride-test.webp'").replace("/* opening sound */''","'/assets/cue.mp3'"),context)
 return {context,calls,links,events}
}
test('直接访问公开商品先取详情再预载主图，详情响应只交付一次',async()=>{
 const {context,calls,links}=open()
 assert.deepEqual(calls,['/api/goods/451'])
 assert.equal(context.takeProductRequest('/goods/44'),undefined)
 const result=await context.takeProductRequest('/goods/451')
 assert.equal(result.data.data.id,451)
 assert.equal(result.statusCode,200)
 assert.equal(context.takeProductRequest,undefined)
 assert.equal(links.find(e=>e.rel==='preload')?.href,photo)
})
test('账号、无效路由及其他页面不发匿名请求，离开后不复用',()=>{
 for(const opts of [{auth:'saved'},{hash:'#/pages/search/index?keyword=a'},{hash:'#/pages/goods/detail?id=2x'}])assert.equal(open(opts).calls.length,0)
 const {context,events}=open()
 events.hashchange()
 assert.equal(context.takeProductRequest,undefined)
})
test('预取失败交回正常请求，禁止为不明地址发起预载',async()=>{
 const {context}=open({failed:true})
 assert.equal(await context.takeProductRequest('/goods/451'),null)
 for(const image of ['https://invalid.example/test','/api/private/file','//cdn.example/bad']){
  const s=open({image})
  await s.context.takeProductRequest('/goods/451')
  assert.ok(!s.links.some(l=>l.rel==='preload'))
 }
})

test('从列表带入的展示内容仅供当前商品使用一次，过期或错号即丢弃',async()=>{
 const {rememberProduct,takeProduct}=await import('../src/lib/product-continuity.mjs')
 rememberProduct(451,'标题',photo,10)
 assert.equal(takeProduct(452,20),null)
 assert.equal(takeProduct(451,30),null)
 rememberProduct(451,'标题',photo,50)
 assert.deepEqual(takeProduct('451',70),{title:'标题',cover:photo})
 assert.equal(takeProduct(451,100),null)
 rememberProduct(451,'标题',photo,110)
 assert.equal(takeProduct(451,6000),null)
})

test('只提前读取默认集市的首屏，上传封面优先，不重复加载相同图片',async()=>{
 const hash='#/pages/search/index'
 const content=[{coverImage:'/api/uploads/cover.png'},{images:[photo]},{images:[photo]},{images:['/uploads/later.png']}]
 const {context,calls,links}=open({hash,content})
 const path='/goods?status=APPROVED&size=20&page=0&sortBy=createdAt&sortDirection=DESC'
 assert.deepEqual(calls,['/api'+path])
 await context.takeProductRequest(path)
 assert.deepEqual(links.filter(x=>x.rel==='preload').map(x=>x.href),['https://campus.test/api/uploads/cover.png',photo])
 assert.equal(open({hash,auth:'account'}).calls.length,0)
})
test('分类首屏与应用并发启动，预载精确命中的同站商品图，重复路由不重复预载',async()=>{
 const local='/assets/catalog-'+'a'.repeat(32)+'.webp'
 const catalog={files:{[photo]:local},shelves:{4:[local]},details:{451:local}}
 const hash='#/pages/search/index?categoryId=4&categoryName=Book'
 const {context,links,calls}=open({catalog,hash,content:[{images:[photo]}]})
 const path='/goods?status=APPROVED&categoryId=4&size=20&page=0&sortBy=createdAt&sortDirection=DESC'
 assert.deepEqual(calls,['/api'+path])
 assert.equal(links.find(x=>x.as==='image').href,'https://campus.test'+local)
 await context.takeProductRequest(path)
 context.warmProductImages('/pages/goods/detail?id=451')
 assert.equal(links.filter(x=>x.as==='image').length,1)
 assert.equal(context.catalogImage(photo),local)
 assert.equal(context.catalogImage(photo+'?changed'),undefined)
 assert.equal(context.catalogImage('/api/uploads/secret.jpg'),undefined)
 assert.equal(open({auth:'saved',catalog,hash}).calls.length,0)
 assert.equal(open({saveData:true,auth:'saved',catalog,hash}).links.some(x=>x.as==='image'),false)
 for(const suffix of ['&keyword=a','&categoryId=5','x','&sort=price']){
  assert.equal(open({hash:'#/pages/search/index?categoryId=4'+suffix,catalog}).calls.length,0)
 }
})

test('公开上传图片只提前下载商品预览，放大查看仍保留原地址',async()=>{
 const src='/api/uploads/420a88db-10de-4a7c-97ca-b4b7685361ea.png'
 const preview='/catalog-preview/catalog-'+'b'.repeat(32)+'.webp'
 const catalog={files:{},shelves:{all:[preview]},details:{451:preview},previews:{[src]:preview}}
 const {context,links}=open({catalog,image:src})
 await context.takeProductRequest('/goods/451')
 assert.deepEqual(links.filter(x=>x.as==='image').map(x=>x.href),['https://campus.test'+preview])
 assert.equal(context.productPreview(src),preview)
 assert.equal(context.productPreview('/api/uploads/other.png'),undefined)
 assert.equal(context.catalogImage(src),undefined)
})

test('网页首屏主样式加载失败时只原位重试一次，其他资源不受影响',()=>{
 const {events}=open({hash:'#/pages/messages/index'})
 let count=0
 function sheet(href){return {tagName:'LINK',rel:'stylesheet',href,dataset:{},cloneNode(){return sheet(this.href)},replaceWith(el){count++;events.error({target:el})}}}
 for(const href of ['https://other.test/assets/index-A.css','https://campus.test/assets/other.css'])events.error({target:sheet(href)})
 assert.equal(count,0)
 events.error({target:sheet('https://campus.test/assets/index-Ab_7.css')})
 assert.equal(count,1)
})

test('仅首页预载斜切主图，首帧不等待页面包',()=>{
 for(const hash of ['','#/','#/pages/home/index?from=site']){
  const {links,calls,context}=open({hash})
  assert.equal(context.document.documentElement.dataset.homeEntry,'')
  assert.ok(links.some(link=>link.rel==='preload'&&link.as==='image'&&link.href==='/assets/edition-ride-test.webp'))
  assert.equal(calls.length,0)
 }
 const deep=open({hash:'#/pages/mine/index'})
 assert.equal(deep.context.document.documentElement.dataset.homeEntry,undefined)
 assert.equal(deep.links.length,0)
 assert.equal(deep.context.campusOpeningAudio,undefined)
 assert.equal(open({hash:''}).context.campusOpeningAudio.src,'/assets/cue.mp3')
 assert.equal(open({hash:'',silent:true}).context.campusOpeningAudio,undefined)
 // Reduced motion still offers manual playback, without playing anything on load.
 assert.equal(open({hash:'',reduced:true}).context.campusOpeningAudio.src,'/assets/cue.mp3')
})
