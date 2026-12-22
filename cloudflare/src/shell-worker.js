// The cloud build supplies CACHE and ENTRIES. Never cache user data or API traffic.
const bundle=/^\/(?:admin\/|mobile\/)?assets\/[\w.-]+[.-][\w-]{6,}\.(?:js|css|woff2?)$/
const isEntry=path=>Object.hasOwn(ENTRIES,path)
const transient=status=>[502,503,504,520,522,523,524].includes(status)

self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys()
  await Promise.all(keys.filter(k=>k.startsWith('campus-shell-')&&k!==CACHE).map(k=>caches.delete(k)))
  await self.clients.claim()
})()))

async function remember(cache,path,response){
  if(!cache||response.status!==200||response.redirected||/private|no-store/i.test(response.headers.get('Cache-Control')||''))return
  const mime=response.headers.get('Content-Type')||''
  if(isEntry(path)?!/^text\/html/i.test(mime):!/(javascript|text\/css|font\/woff)/i.test(mime))return
  try{await cache.put(path,response.clone())}catch{/* Cache quota must not prevent online use. */}
}

// On first visit the page and bootstrap files arrived before the worker was active.
self.addEventListener('message',event=>{
  if(event.data!=='warm'||!event.source?.url)return
  const url=new URL(event.source.url)
  if(url.origin!==location.origin||!isEntry(url.pathname))return
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE)
    for(const path of [url.pathname,...ENTRIES[url.pathname]]){
      if(!await cache.match(path)){
        try{await remember(cache,path,await fetch(path,{cache:'force-cache',credentials:'omit'}))}catch{/* Offline. */}
      }
    }
  })().catch(()=>{}))
})

self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET'||request.headers.has('Range')||request.headers.has('Authorization'))return
  const url=new URL(request.url),path=url.pathname
  if(url.origin!==location.origin)return
  const navigation=request.mode==='navigate'&&isEntry(path)
  if(!navigation&&(!bundle.test(path)||url.search))return

  const cache=caches.open(CACHE).catch(()=>null)
  const cached=cache.then(c=>c?.match(path)).catch(()=>null)
  const network=(async()=>{
    if(!navigation&&await cached)return
    const response=await fetch(request)
    return {response,save:cache.then(c=>remember(c,path,response))}
  })()
  event.waitUntil(network.then(r=>r?.save).catch(()=>{}))
  event.respondWith((async()=>{
    const old=await cached
    if(old&&!navigation)return old
    if(!old)return (await network).response
    // A fresh entry wins. On a stalled connection start the last working UI,
    // while the online copy can still update for the next visit.
    let timer
    try{
      const result=await Promise.race([network,new Promise(resolve=>{timer=setTimeout(resolve,2500)})])
      return !result||transient(result.response.status)?old:result.response
    }catch{return old}finally{clearTimeout(timer)}
  })())
})
