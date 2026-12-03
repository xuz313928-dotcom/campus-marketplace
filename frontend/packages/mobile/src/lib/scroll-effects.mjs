// One shared observer per effect; content stays visible until enhancement is available.
export function createScrollEffects(env=globalThis){
 const reveals=new WeakMap(),mediaItems=new WeakMap(),pendingReveals=new Set(),pendingMedia=new Set(),seen=new Set();
 let revealObserver,mediaObserver;
 const viewport=()=>env.innerHeight||env.document?.documentElement?.clientHeight||0;
 const keyOf=value=>typeof value==='string'?value:value?.key;
 function stopReveal(el){pendingReveals.delete(el);revealObserver?.unobserve(el);if(!pendingReveals.size){revealObserver?.disconnect();revealObserver=undefined;}}
 function finish(el){const state=reveals.get(el);if(!state)return;el.setAttribute('data-scroll-state','shown');el.style.removeProperty('--scroll-reveal-delay');el.removeEventListener('focusin',state.focus);el.removeEventListener('pointerdown',state.focus);el.removeEventListener('transitionend',state.end);}
 function present(el,instant=false,delay=0){const state=reveals.get(el);if(!state)return;stopReveal(el);if(state.key)seen.add(state.key);if(instant){finish(el);return;}el.style.setProperty('--scroll-reveal-delay',delay+'ms');el.setAttribute('data-scroll-state','entering');el.addEventListener('transitionend',state.end);}
 function reveal(el,value){
  if(!value||!el?.getBoundingClientRect||reveals.has(el))return;
  const state={key:keyOf(value),stagger:!!value.stagger};
  state.focus=()=>present(el,true);
  state.end=event=>{if(event.target===el&&event.propertyName==='opacity')finish(el);};
  reveals.set(el,state);el.setAttribute('data-scroll-reveal',state.stagger?'card':'section');
  const bounds=el.getBoundingClientRect();
  if(!env.IntersectionObserver||env.matchMedia?.('(prefers-reduced-motion: reduce)').matches||seen.has(state.key)||bounds.bottom>bounds.top&&bounds.top<viewport()){present(el,true);return;}
  el.setAttribute('data-scroll-state','pending');el.addEventListener('focusin',state.focus);el.addEventListener('pointerdown',state.focus);
  // Enter after a visible portion clears the viewport edge (MDN IntersectionObserver).
  if(!revealObserver)revealObserver=new env.IntersectionObserver(entries=>{
   let rowTop=-Infinity,column=0;
   const entered=entries.filter(entry=>entry.isIntersecting&&entry.intersectionRatio>=0.08).sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top||a.boundingClientRect.left-b.boundingClientRect.left);
   for(const entry of entered){const state=reveals.get(entry.target);if(!state||!pendingReveals.has(entry.target))continue;if(Math.abs(entry.boundingClientRect.top-rowTop)>32){rowTop=entry.boundingClientRect.top;column=0;}present(entry.target,seen.has(state.key)||entry.boundingClientRect.bottom<=entry.boundingClientRect.top,state.stagger?Math.min(column++,3)*60:0);}
  },{rootMargin:'0px 0px -64px 0px',threshold:0.08});
  pendingReveals.add(el);revealObserver.observe(el);
 }
 function removeReveal(el){const state=reveals.get(el);if(!state)return;stopReveal(el);finish(el);reveals.delete(el);el.removeAttribute('data-scroll-reveal');el.removeAttribute('data-scroll-state');}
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
export const vScrollReveal={mounted:(el,binding)=>sharedEffects.reveal(el,binding.value),updated(el,binding){if(revealKey(binding.value)!==revealKey(binding.oldValue)){sharedEffects.removeReveal(el);sharedEffects.reveal(el,binding.value);}},beforeUnmount:el=>sharedEffects.removeReveal(el)};
export const vLazySource={mounted:(el,binding)=>sharedEffects.media(el,binding.value),updated:(el,binding)=>sharedEffects.media(el,binding.value),beforeUnmount:el=>sharedEffects.removeMedia(el)};
