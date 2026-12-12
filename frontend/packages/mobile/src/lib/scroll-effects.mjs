// One shared observer per effect; content stays visible until enhancement is available.
export function createScrollEffects(env=globalThis){
 const reveals=new WeakMap(),mediaItems=new WeakMap(),observedReveals=new Set(),pendingMedia=new Set(),seen=new Set();
 let revealObserver,mediaObserver;
 const viewport=()=>env.innerHeight||env.document?.documentElement?.clientHeight||0;
 const keyOf=value=>typeof value==='string'?value:value?.key;
 function stopReveal(el){
  observedReveals.delete(el);revealObserver?.unobserve(el);
  if(!observedReveals.size){revealObserver?.disconnect();revealObserver=undefined;}
 }
 function finish(el){
  const state=reveals.get(el);if(!state)return;
  if(state.frame!=null){env.cancelAnimationFrame?.(state.frame);state.frame=null;}
  el.setAttribute('data-scroll-state','shown');el.style.removeProperty('--scroll-reveal-delay');
  if(!state.replay){el.removeEventListener('focusin',state.focus);el.removeEventListener('pointerdown',state.focus);}
  el.removeEventListener('transitionend',state.end);
 }
 function present(el,instant=false,delay=0){
  const state=reveals.get(el);if(!state)return;
  if(!state.replay)stopReveal(el);
  if(state.key&&!state.replay)seen.add(state.key);
  if(instant){finish(el);return;}
  el.style.setProperty('--scroll-reveal-delay',delay+'ms');el.setAttribute('data-scroll-state','entering');
  el.addEventListener('transitionend',state.end);
 }
 function observeReveal(el){
  if(!revealObserver)revealObserver=new env.IntersectionObserver(entries=>{
   for(const entry of entries){
    const state=reveals.get(entry.target);
    if(!state?.replay||entry.isIntersecting||!observedReveals.has(entry.target)||entry.target.contains?.(env.document?.activeElement))continue;
    // Reset only outside the real viewport; partial intersections remain readable.
    entry.target.removeEventListener('transitionend',state.end);
    entry.target.style.removeProperty('--scroll-reveal-delay');entry.target.setAttribute('data-scroll-state','pending');
   }
   let rowTop=-Infinity,column=0;
   const entered=entries.filter(entry=>{
    // Very short landscape windows can never fit half a large diagram.
    const diagram=reveals.get(entry.target)?.kind==='diagram';
    const height=entry.boundingClientRect.bottom-entry.boundingClientRect.top;
    const threshold=diagram && height * .45 <= viewport() ? .45 : .16;
    return entry.isIntersecting&&entry.intersectionRatio>=threshold;
   })
    .sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top||a.boundingClientRect.left-b.boundingClientRect.left);
   for(const entry of entered){
    const state=reveals.get(entry.target);
    if(!state||!observedReveals.has(entry.target)||entry.target.getAttribute('data-scroll-state')!=='pending')continue;
    if(Math.abs(entry.boundingClientRect.top-rowTop)>32){rowTop=entry.boundingClientRect.top;column=0;}
    present(entry.target,(!state.replay&&seen.has(state.key))||entry.boundingClientRect.bottom<=entry.boundingClientRect.top,state.stagger?Math.min(column++,3)*60:0);
   }
  },{rootMargin:'0px',threshold:[0,0.16,0.45]});
  observedReveals.add(el);revealObserver.observe(el);
 }
 function reveal(el,value){
  if(!value||!el?.getBoundingClientRect||reveals.has(el))return;
  const state={key:keyOf(value),stagger:!!value.stagger,replay:!!value.replay,kind:value.kind||'',intro:!!value.intro,frame:null};
  state.surface=['image','wipe'].includes(state.kind)?el.querySelector?.(':scope > .scroll-image-surface')||el:el;
  state.focus=()=>present(el,true);
  state.end=event=>{if(event.target===state.surface&&event.propertyName===(['image','wipe'].includes(state.kind)?'clip-path':'opacity')&&event.elapsedTime!==0&&el.getAttribute('data-scroll-state')==='entering')finish(el);};
  reveals.set(el,state);el.setAttribute('data-scroll-reveal',['image','wipe'].includes(state.kind)?state.kind:state.stagger?'card':'section');
  if(state.intro)el.setAttribute('data-scroll-intro','true');
  const bounds=el.getBoundingClientRect();
  if(!env.IntersectionObserver||!state.replay&&seen.has(state.key)){present(el,true);return;}
  el.addEventListener('focusin',state.focus);el.addEventListener('pointerdown',state.focus);
  el.setAttribute('data-scroll-state','pending');
  if(state.replay)observeReveal(el);
  if(state.kind!=='diagram'&&bounds.bottom>bounds.top&&bounds.top<viewport()&&bounds.bottom>0){
   if(state.intro&&env.requestAnimationFrame){state.frame=env.requestAnimationFrame(()=>{state.frame=env.requestAnimationFrame(()=>{state.frame=null;present(el,false);});});}
   else present(el,true);return;
  }
  if(!state.replay)observeReveal(el);
 }
 function removeReveal(el){
  const state=reveals.get(el);if(!state)return;
  stopReveal(el);finish(el);el.removeEventListener('focusin',state.focus);el.removeEventListener('pointerdown',state.focus);
  reveals.delete(el);el.removeAttribute('data-scroll-reveal');el.removeAttribute('data-scroll-state');el.removeAttribute('data-scroll-intro');
 }
 function stopMedia(el){pendingMedia.delete(el);mediaObserver?.unobserve(el);if(!pendingMedia.size){mediaObserver?.disconnect();mediaObserver=undefined;}}
 function requestMedia(el){const state=mediaItems.get(el);if(!state)return;el.setAttribute('src',state.source);el.setAttribute('data-scroll-media','requested');stopMedia(el);}
 function media(el,source){
  if(!source||!el?.getBoundingClientRect||mediaItems.get(el)?.source===source)return;
  mediaItems.set(el,{source});const bounds=el.getBoundingClientRect();
  if(!env.IntersectionObserver||bounds.bottom>bounds.top&&bounds.top<viewport()+360&&bounds.bottom>-360){requestMedia(el);return;}
  el.setAttribute('data-scroll-media','pending');
  if(!mediaObserver)mediaObserver=new env.IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting&&entry.boundingClientRect.bottom>entry.boundingClientRect.top&&pendingMedia.has(entry.target))requestMedia(entry.target);},{rootMargin:'360px 0px',threshold:0});
  pendingMedia.add(el);mediaObserver.observe(el);
 }
 function removeMedia(el){stopMedia(el);mediaItems.delete(el);}
 return {reveal,removeReveal,media,removeMedia};
}
const sharedEffects=createScrollEffects();
const revealKey=value=>typeof value==='string'?value:value?.key;
export const vScrollReveal={mounted:(el,binding)=>sharedEffects.reveal(el,binding.value),updated(el,binding){if(revealKey(binding.value)!==revealKey(binding.oldValue)||binding.value?.replay!==binding.oldValue?.replay||binding.value?.kind!==binding.oldValue?.kind){sharedEffects.removeReveal(el);sharedEffects.reveal(el,binding.value);}},beforeUnmount:el=>sharedEffects.removeReveal(el)};
export const vLazySource={mounted:(el,binding)=>sharedEffects.media(el,binding.value),updated:(el,binding)=>sharedEffects.media(el,binding.value),beforeUnmount:el=>sharedEffects.removeMedia(el)};
