// Reference: user-supplied positive.co.jp mirror. Native-scroll framing; only editorial media moves.
export function sceneProgress(top,height,viewport){return Math.max(0,Math.min(1,(viewport-top)/(viewport+height)));}
export function installEditorialMotion(env=window){
 const doc=env.document,root=doc.documentElement,motion=env.matchMedia('(prefers-reduced-motion: reduce)');
 let frame=null,disposed=false;
 function render(){
  frame=null;if(disposed)return;
  root.dataset.webScrolled=env.scrollY>48?'true':'false';
  const hero=doc.querySelector('.editorial-hero-frame .dept-hero');
  if(hero){const rect=hero.getBoundingClientRect(),p=motion.matches?0:Math.max(0,Math.min(1,-rect.top/(rect.height||1)));hero.style.setProperty('--hero-inset',p*5+'%');}
  for(const scene of doc.querySelectorAll('.editorial-intro-image,.dept-feature-image')){
   const rect=scene.getBoundingClientRect();if(rect.bottom<0||rect.top>env.innerHeight)continue;
   scene.style.setProperty('--editorial-shift',(motion.matches?0:(sceneProgress(rect.top,rect.height,env.innerHeight)-.5)*60)+'px');
  }
 }
 function schedule(){if(!disposed&&frame===null)frame=env.requestAnimationFrame(render);}
 env.addEventListener('scroll',schedule,{passive:true});env.addEventListener('resize',schedule,{passive:true});
 env.addEventListener('hashchange',schedule);env.addEventListener('campus-web-context',schedule);motion.addEventListener('change',schedule);
 const observer=new env.MutationObserver(schedule);observer.observe(doc.getElementById('app'),{childList:true,subtree:true});
 schedule();
 return ()=>{disposed=true;if(frame!==null)env.cancelAnimationFrame(frame);observer.disconnect();for(const event of ['scroll','resize','hashchange','campus-web-context'])env.removeEventListener(event,schedule);motion.removeEventListener('change',schedule);delete root.dataset.webScrolled;};
}
