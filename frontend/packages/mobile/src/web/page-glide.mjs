// Desktop editorial routes only. Keep touch, precision scrolling, forms and
// independently scrolling panes under the browser's own control.
const pages=new Set([
 'home-index','home-categories','search-index','search-image','goods-detail','goods-reviews',
 'community-index','community-detail','community-publish','publish-index','knowledge-detail',
 'mine-index','mine-settings','mine-publications','mine-history','mine-favorites',
 'orders-index','orders-detail','messages-index','reservations-index','reservations-detail',
 'notifications-index','notifications-detail','credit-index','refunds-index','disputes-index'
])
export const editorialRoute=page=>pages.has(page)
export function installPageGlide(env){
 const {document:doc}=env,root=doc.documentElement
 const desktop=env.matchMedia('(min-width: 1024px) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
 const enabled=()=>desktop.matches&&editorialRoute(root.dataset.webPage)&&root.dataset.photoMotion!=='off'
 let frame=null,from,to,start,last,previousTime
 function cancel(){
  if(frame!==null)env.cancelAnimationFrame(frame)
  frame=null
 }
 function tick(time){
  previousTime=time
  frame=null
  // A browser find, focus change or scrollbar drag always takes precedence.
  if(!enabled()||Math.abs(env.scrollY-last)>1)return

  const progress=Math.max(0,Math.min(1,(time-start)/1000))
  const y=progress===1?to:from+(to-from)*(1-Math.pow(2,-10*progress))
  last=Math.abs(to-y)<.5?to:y
  env.scrollTo({top:last,behavior:'instant'})
  if(last!==to)frame=env.requestAnimationFrame(tick)
 }
 function wheel(event){
  const {target,deltaY,deltaX,deltaMode}=event
  if(!enabled()||event.defaultPrevented||!event.cancelable||event.ctrlKey||event.metaKey||event.shiftKey||
   Math.abs(deltaY)<=Math.abs(deltaX)||(!deltaMode&&(!Number.isInteger(deltaY)||Math.abs(deltaY)<40))||
   target.closest?.('input,textarea,select,[contenteditable],[role="dialog"],.el-overlay,.el-popper,#web-category-menu')){
   cancel();return
  }
  for(let el=target;el&&el!==root&&el!==doc.body;el=el.parentElement){
   if(el.scrollHeight>el.clientHeight&&/auto|scroll/.test(env.getComputedStyle(el).overflowY)){
    cancel();return
   }
  }
  if([root,doc.body].some(el=>/hidden|clip/.test(env.getComputedStyle(el).overflowY))){cancel();return}
  const dy=deltaY*(deltaMode===1?16:deltaMode===2?env.innerHeight:1)*.7
  const continuing=frame!==null&&Math.abs(last-env.scrollY)<=1&&(to-env.scrollY)*dy>0
  from=last=env.scrollY
  to=Math.max(0,Math.min(root.scrollHeight-env.innerHeight,(continuing?to:from)+dy))
  if(to===from){cancel();return}
  event.preventDefault()
  // Dense wheel streams can arrive just before every paint. Count the whole frame.
  if(!continuing)previousTime=env.performance.now()
  start=previousTime
  if(frame===null)frame=env.requestAnimationFrame(tick)
 }
 const stops=['keydown','pointerdown','touchstart','hashchange','campus-web-context','campus-photo-motion','pagehide']
 env.addEventListener('wheel',wheel,{passive:false})
 for(const name of stops)env.addEventListener(name,cancel,{capture:true,passive:true})
 return ()=>{
  cancel()
  env.removeEventListener('wheel',wheel)
  for(const name of stops)env.removeEventListener(name,cancel,true)
 }
}
