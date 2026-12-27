// Inlined in the desktop entry before the application bundle. Never start a
// business request on hover: opening a detail page records a product view.
;(()=>{
 // The main stylesheet loads before the Vue shell. Recover a lost transfer
 // in place, retaining crossorigin, integrity and the original cascade order.
 addEventListener('error',event=>{
  const link=event.target
  if(link?.tagName!=='LINK'||link.rel!=='stylesheet'||link.dataset.retried)return
  const url=new URL(link.href)
  if(url.origin!==location.origin||!/^\/assets\/index-[\w-]+\.css$/.test(url.pathname))return
  const retry=link.cloneNode(false)
  retry.dataset.retried='1'
  link.replaceWith(retry)
 },true)
 const landing=location.hash
 const [route,query]=landing.split('?')
 const entries=/* page entries */{}
 const home=!route||route==='#/'||route==='#/pages/home/index'
 if(home){
  document.documentElement.dataset.homeEntry=''
  const image=/* home image */''
  if(image){
   const preload=document.createElement('link')
   preload.rel='preload'
   preload.as='image'
   preload.fetchPriority='high'
   preload.href=image
   document.head.append(preload)
  }
  const cue=/* opening sound */''
  if(cue&&typeof Audio==='function'){
   try{
    if(localStorage.getItem('campus-opening-muted')!=='1')window.campusOpeningAudio=new Audio(cue)
   }catch{}
  }
 }
 const entry=entries[home?'pages-home-index':route.slice(2).replaceAll('/','-')]
 if(typeof entry==='string'){
  const page=document.createElement('link')
  page.rel='modulepreload'
  page.href=entry
  document.head.append(page)
 }
 // The public artwork index is generated during deployment. It is used
 // for transport only. Always let the live API decide what is on sale.
 const index=/* catalog images */null
 const cdn='https://cdn.dummyjson.com'
 const seen=new Set()
 const resolve=src=>index&&Object.hasOwn(index.files,src)?index.files[src]:undefined
 if(index)window.catalogImage=resolve
 const preview=src=>index?.previews?.[src]
 if(index?.previews)window.productPreview=preview
 function preloadImage(src){
  if(typeof src!=='string'||!src)return
  const local=preview(src)||resolve(src)||src
  let url
  try{url=new URL(local.startsWith('/uploads/')?'/api'+local:local,location.origin)}
  catch{return}
  if(seen.has(url.href))return
  if((url.origin===cdn&&url.pathname.startsWith('/product-images/'))||
     (url.origin===location.origin&&/^\/(static\/|api\/uploads\/|(?:assets|catalog-preview)\/catalog-[a-f0-9]{32}\.(webp|png|jpg)$)/.test(url.pathname))){
   const preload=document.createElement('link')
   preload.rel='preload'
   preload.as='image'
   preload.fetchPriority='high'
   preload.href=url.href
   preload.onerror=()=>{seen.delete(url.href);preload.remove()}
   document.head.append(preload)
   seen.add(url.href)
  }
 }
 function target(path){
  const [name,args]=path.replace(/^#/,'').split('?')
  const params=new URLSearchParams(args)
  if(name==='/pages/goods/detail'){
   const id=params.get('id')
   if(/^[1-9]\d{0,18}$/.test(id))return {id}
  }
  if(name==='/pages/search/index'){
   if(!args)return {category:'all'}
   const category=params.get('categoryId')
   if(params.getAll('categoryId').length===1&&/^[1-9]\d{0,18}$/.test(category)&&
      [...params.keys()].every(key=>key==='categoryId'||key==='categoryName'))return {category}
  }
  return {}
 }
 function warm(path){
  if(!index||window.navigator?.connection?.saveData)return
  const {id,category}=target(path)
  if(id)preloadImage(index.details[id])
  if(category)for(const cover of index.shelves[category]||[])preloadImage(cover)
 }
 if(index){
  window.warmProductImages=warm
  // Delay hover intent so moving across the menu does not fetch every shelf.
  let timer
  const hint=event=>{
   const key=event.target.closest?.('[data-product-shelf]')?.dataset.productShelf
   clearTimeout(timer)
   if(key==='all'||/^[1-9]\d{0,18}$/.test(key)){
    timer=setTimeout(()=>warm('/pages/search/index'+(key==='all'?'':'?categoryId='+key)),120)
   }
  }
  addEventListener('pointerover',hint)
  addEventListener('focusin',hint)
  warm(landing)
  addEventListener('hashchange',()=>warm(location.hash))
 }
 const {id,category}=target(landing)
 if(!id&&!category)return
 if(!index){
  const link=document.createElement('link')
  link.rel='preconnect'
  link.href=cdn
  document.head.append(link)
 }
 try{if(localStorage.getItem('campus-mobile-auth'))return}catch{return}
 if(typeof fetch!=='function'||typeof AbortSignal==='undefined'||!AbortSignal.timeout)return
 const filter=category&&category!=='all'?'&categoryId='+category:''
 const path=id?'/goods/'+id:'/goods?status=APPROVED'+filter+'&size=20&page=0&sortBy=createdAt&sortDirection=DESC'
 const request=fetch('/api'+path,{signal:AbortSignal.timeout(8000)}).then(async response=>{
  const data=await response.json()
  const goods=data?.data
  if(response.status===200&&location.hash===landing){
   if(id&&String(goods?.id)===id)preloadImage(goods.images?.[0]||goods.coverImage)
   if(category&&Array.isArray(goods?.content)){
    for(const row of goods.content.slice(0,3))preloadImage(row?.coverImage||row?.images?.[0])
   }
  }
  return {statusCode:response.status,data}
 }).catch(()=>null)
 const clear=()=>{delete window.takeProductRequest}
 window.takeProductRequest=key=>{
  if(key!==path)return
  clear()
  return request
 }
 addEventListener('hashchange',clear,{once:true})
 addEventListener('pagehide',clear,{once:true})
})()
