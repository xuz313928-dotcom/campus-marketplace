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
  if(cue&&typeof Audio==='function'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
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
 const id=new URLSearchParams(query).get('id')
 const detail=route==='#/pages/goods/detail' && /^[1-9]\d{0,18}$/.test(id)
 const catalog=landing==='#/pages/search/index'
 if(!detail&&!catalog)return
 const cdn='https://cdn.dummyjson.com'
 const link=document.createElement('link')
 link.rel='preconnect'
 link.href=cdn
 document.head.append(link)
 try{if(localStorage.getItem('campus-mobile-auth'))return}catch{return}
 if(typeof fetch!=='function'||typeof AbortSignal==='undefined'||!AbortSignal.timeout)return
 const path=detail?'/goods/'+id:'/goods?status=APPROVED&size=20&page=0&sortBy=createdAt&sortDirection=DESC'
 const seen=new Set()
 function preloadImage(src){
  if(typeof src!=='string'||!src)return
  let url
  try{url=new URL(src.startsWith('/uploads/')?'/api'+src:src,location.origin)}
  catch{return}
  if(seen.has(url.href))return
  if((url.origin===cdn&&url.pathname.startsWith('/product-images/'))||
     (url.origin===location.origin&&/^\/(static|api\/uploads)\//.test(url.pathname))){
   const preload=document.createElement('link')
   preload.rel='preload'
   preload.as='image'
   preload.fetchPriority='high'
   preload.href=url.href
   document.head.append(preload)
   seen.add(url.href)
  }
 }
 const request=fetch('/api'+path,{signal:AbortSignal.timeout(8000)}).then(async response=>{
  const data=await response.json()
  const goods=data?.data
  if(response.status===200&&location.hash===landing){
   if(detail&&String(goods?.id)===id)preloadImage(goods.images?.[0]||goods.coverImage)
   if(catalog&&Array.isArray(goods?.content)){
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
