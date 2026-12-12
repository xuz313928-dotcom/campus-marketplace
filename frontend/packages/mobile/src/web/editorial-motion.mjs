import {createPhotoMotion,readPhotoSetting} from './photo-motion.mjs';
import {headerPosition} from './business.mjs';
// Native-scroll choreography measured from the user's positive.co.jp mirror.
const clamp=value=>Math.max(0,Math.min(1,value));
export function sceneProgress(top,height,viewport){return clamp((viewport-top)/(viewport+height));}
export function heroFrameProgress(top,height){return clamp((-top/height-.1)/.9);}
export function footerFrame(top,height,viewport){const progress=clamp((viewport-top)/Math.max(1,height));return -40+41*progress;}
export function storyFrame(index,progress,count){const step=clamp(progress)*Math.max(0,count-1);return {y:index<step?Math.max(-25,(index-step)*25):Math.min(100,(index-step)*100),scale:1+Math.max(0,Math.min(1,index-step))*.8};}
export function installEditorialMotion(env=window){
 const doc=env.document,root=doc.documentElement,motion=env.matchMedia('(prefers-reduced-motion: reduce)');
 let previous=0,frame=null,disposed=false;const enhanced=new Set();
 const mobile=root.classList?.contains('campus-mobile');
 const mobilePhotos=mobile && readPhotoSetting(env);
 const photos=mobile||root.classList?.contains('campus-web') ? createPhotoMotion(env,schedule,mobile) : null;
 function render(){
  frame=null;if(disposed)return;
  root.dataset.webScrolled=env.scrollY>48?'true':'false';
  if(root.classList?.contains('campus-web')){
   root.dataset.marketHeader=headerPosition(previous,env.scrollY,root.dataset.marketHeader||'full');
   if(Math.abs(previous-env.scrollY)>4)previous=env.scrollY;
   const cover=doc.querySelector('.market-cover');
   if(cover)root.dataset.coverPassed=cover.getBoundingClientRect().bottom<env.innerHeight*.82?'true':'false';
   else delete root.dataset.coverPassed;
  }
  const still = photos && !mobile ? root.dataset.photoMotion === 'off' : motion.matches;
  photos?.render(mobile ? !mobilePhotos : still);
  const chrome=Number.parseFloat(env.getComputedStyle?.(root).getPropertyValue('--reference-chrome'))||0;
  const footer=doc.querySelector('.web-footer[data-photo-footer]');
  if(footer){const rect=footer.getBoundingClientRect();root.dataset.webFooter=rect.top<=chrome||rect.bottom<=env.innerHeight+88&&rect.top<env.innerHeight?'true':'false';footer.style.setProperty('--footer-shift',(still?1:footerFrame(rect.top,rect.height,env.innerHeight))+'%');}else delete root.dataset.webFooter;
  const hero=doc.querySelector('.editorial-hero-frame .dept-hero');
  if(hero){const rect=hero.getBoundingClientRect(),p=still?0:heroFrameProgress(rect.top,rect.height||1);hero.style.setProperty('--hero-inset',p*10+'%');hero.style.setProperty('--hero-bottom-inset',p*13+'%');}
  for(const scene of doc.querySelectorAll('.editorial-intro-image,.dept-feature-image,.reference-parallax')){
   const rect=scene.getBoundingClientRect();if(rect.bottom<0||rect.top>env.innerHeight)continue;
   scene.style.setProperty('--editorial-shift',(motion.matches?0:(sceneProgress(rect.top,rect.height,env.innerHeight)-.5)*60)+'px');
  }
  for(const scene of doc.querySelectorAll('.editorial-stories')){
   const panels=[...scene.querySelectorAll('.dept-feature')],stage=scene.querySelector('.editorial-story-stage');if(panels.length<2||!stage)continue;enhanced.add(scene);
   if(motion.matches){delete scene.dataset.scene;for(const panel of panels){panel.inert=false;panel.style.removeProperty('--story-y');panel.style.removeProperty('--story-scale');}continue;}
   scene.dataset.scene='stack';const rect=scene.getBoundingClientRect(),range=Math.max(1,rect.height-stage.getBoundingClientRect().height),p=clamp((chrome+20-rect.top)/range),active=Math.round(p*(panels.length-1));
   panels.forEach((panel,index)=>{const value=storyFrame(index,p,panels.length);panel.style.setProperty('--story-y',value.y+'%');panel.style.setProperty('--story-scale',String(value.scale));panel.inert=index!==active;});
  }
 }
 function schedule(){if(!disposed&&frame===null)frame=env.requestAnimationFrame(render);}
 env.addEventListener('scroll',schedule,{passive:true});env.addEventListener('resize',schedule,{passive:true});
 // A reveal can finish moving a card after the last scroll frame.
 function settled(event){if(event.propertyName==='translate'||event.propertyName==='opacity')schedule();}
 env.addEventListener('transitionend',settled);
 env.addEventListener('campus-photo-motion',schedule);
 env.addEventListener('hashchange',schedule);env.addEventListener('campus-web-context',schedule);motion.addEventListener('change',schedule);
 const observer=new env.MutationObserver(()=>{photos?.refresh();schedule();});observer.observe(doc.getElementById('app'),{childList:true,subtree:true});
 schedule();
 return ()=>{disposed=true;if(frame!==null)env.cancelAnimationFrame(frame);observer.disconnect();photos?.dispose();env.removeEventListener("transitionend",settled);for(const event of ['scroll','resize','hashchange','campus-web-context','campus-photo-motion'])env.removeEventListener(event,schedule);motion.removeEventListener('change',schedule);for(const scene of enhanced){delete scene.dataset.scene;for(const panel of scene.querySelectorAll('.dept-feature')){panel.inert=false;panel.style.removeProperty('--story-y');panel.style.removeProperty('--story-scale');}}doc.querySelector('.web-footer[data-photo-footer]')?.style.removeProperty('--footer-shift');delete root.dataset.webFooter;delete root.dataset.coverPassed;delete root.dataset.marketHeader;delete root.dataset.webScrolled;};
}
