<template>
 <section v-if="slides.length" v-scroll-reveal="{key:'home-showcase',replay:true}" class="showcase" aria-label="本期精选">
  <div v-if="impact && slides.length>1" class="impact-toolbar">
   <span class="impact-index">{{current+1}}</span><span class="impact-timer" aria-hidden="true"><span ref="progress"/></span><span>{{slides.length}}</span>
   <button type="button" class="impact-prev" aria-label="上一张精选" role="button" tabindex="0" @keydown.enter.space.prevent="turn(-1)" @click="turn(-1)">上一张</button>
   <button type="button" class="impact-next" aria-label="下一张精选" role="button" tabindex="0" @keydown.enter.space.prevent="turn(1)" @click="turn(1)">下一张</button>
  </div>
  <header v-else-if="!impact" class="showcase-heading"><h2>本期精选</h2></header>
  <div ref="viewport" class="showcase-rail" :class="{'is-dragging':dragging,'is-single':slides.length===1}" role="group" tabindex="0" aria-label="精选专题，可左右滚动浏览" @touchstart.passive="touchChanged" @touchend.passive="touchChanged" @touchcancel.passive="touchChanged" @pointerenter="enterRail" @pointerdown="startGesture" @pointermove="trackGesture" @pointerup="endGesture" @pointercancel="endGesture" @lostpointercapture="endGesture" @pointerleave="leaveGesture" @focusin="refreshFocus" @focusout="focusLeft" @scroll="scrolled" @click.capture="guardClick" @dragstart.prevent @wheel="scrollWithWheel" @keydown="scrollWithKeys">
   <article v-for="(entry,i) in entries" :key="(entry.clone?'clone:':'original:')+entry.slide.id" :data-showcase-copy="entry.clone?'clone':'original'" :aria-hidden="entry.clone?'true':undefined" :class="['showcase-card',entry.clone&&'showcase-card-clone',entry.slide.textTone==='DARK'&&'dark-copy']">
    <img :key="entry.slide.desktopImageUrl||entry.slide.imageUrl" class="showcase-card-image" draggable="false" v-lazy-source="media(entry.slide.desktopImageUrl||entry.slide.imageUrl)" :alt="entry.clone?'':entry.slide.title" loading="lazy" decoding="async" @error="imageFailed"/>
    <div v-if="impact && entry.slide.textTone!=='NONE'" class="impact-folio" aria-hidden="true">（本期精选）<span>{{String(i%slides.length+1).padStart(2,'0')}}</span></div>
    <div v-if="entry.slide.textTone!=='NONE'" class="showcase-card-copy"><p v-if="entry.slide.overline" class="showcase-card-kicker">{{entry.slide.overline}}</p><h3>{{entry.slide.title}}</h3><p v-if="entry.slide.description" class="showcase-card-description">{{entry.slide.description}}</p><span v-if="target(entry.slide)" class="showcase-card-cta">{{entry.slide.buttonText||'探索更多'}}</span></div>
    <a v-if="!entry.clone&&target(entry.slide)" class="showcase-card-link" draggable="false" :href="'#'+target(entry.slide)" :aria-label="entry.slide.title" @click.prevent="openSlide(entry.slide,$event)"/>
    <div v-else-if="entry.clone&&target(entry.slide)" class="showcase-card-link showcase-clone-link" @click="openSlide(entry.slide,$event)"/>
   </article>
  </div>
 </section>
</template>
<script setup>
import {vScrollReveal,vLazySource} from '../lib/scroll-effects.mjs';
import {ref,computed,watch,nextTick,onMounted,onBeforeUnmount} from 'vue';
import {media} from '../lib/api';
import {campaignTarget} from '../lib/campaign.mjs';
import {advanceShowcase} from '../lib/showcase-motion.mjs';
import pages from '../pages.json';
const props=defineProps({slides:{type:Array,default:()=>[]},active:Boolean,impact:Boolean,fallback:String}),emit=defineEmits(['open']);
const viewport=ref(null),dragging=ref(false);
const entries=computed(()=>{const originals=props.slides.map(slide=>({slide,clone:false}));return props.slides.length>1?[...originals,...props.slides.map(slide=>({slide,clone:true}))]:originals;});
const target=slide=>campaignTarget(slide.linkUrl,pages.pages);
let gesture=null,swiped=false,mounted=false,disposed=false,frameId=null,fallbackTimer=null,frameToken=0,lastFrame=null,position=0,lastWritten=null,cycle=0,originalEnd=0,syncPosition=true,touches=0;
let intersection=null,resize=null,motion=null,inView=false,reduced=false,hovered=false,keyboardFocus=false,pointerFocus=false,quietUntil=0,resumeTimer=null;
const pointers=new Set(),now=()=>window.performance.now();
// Keep the leading and trailing cards visible as the two copies exchange places.
const current=ref(0),progress=ref(null);
let step=0,elapsed=0,start=0,cards=[];
function paintImpact(left){
 if(!step)return;
 const index=left/step;
 current.value=Math.round(index)%props.slides.length;
 for(let i=0;i<cards.length;i++){
  const offset=Math.max(-1,Math.min(1,index-i));
  cards[i].style?.setProperty('--pan',offset*10+'%');
 }
}
function resetImpact(){
 elapsed=0;
 start=viewport.value?.scrollLeft||0;
 progress.value?.style?.setProperty('--elapsed','0');
 paintImpact(start);
}
function wrapImpact(left){
 if(left<step*.5)return left+cycle;
 if(left>cycle+step*.5)return left-cycle;
 return left;
}
function advanceImpact(ms){
 elapsed+=Math.min(ms,80);
 const wait=3500,move=1200;
 const p=Math.min(1,elapsed/wait);
 const t=Math.max(0,Math.min(1,(elapsed-wait)/move));
 const ease=t<.5?16*t**5:1-(-2*t+2)**5/2;
 const drift=Math.min(reduced?48:96,step*.16);
 const destination=(Math.round(start/step)+1)*step;
 const from=start+drift*p;
 position=wrapImpact(from+(destination-from)*ease);
 progress.value?.style?.setProperty('--elapsed',String(p));
 paintImpact(position);
 if(t===1){start=position;elapsed=0;}
}
function turn(direction){
 const rail=viewport.value;
 if(!step||!rail)return;
 pauseForInput();
 const from=Math.round(rail.scrollLeft/step);
 const to=(from+direction+props.slides.length)%props.slides.length;
 const target=(to===0&&direction>0?props.slides.length:to)*step;
 const origin=target-direction*step;
 if(Math.abs(origin-rail.scrollLeft)>step)rail.scrollLeft=origin;
 if(rail.scrollTo)rail.scrollTo({left:target,behavior:reduced?'instant':'smooth'});
 else rail.scrollLeft=target;
 resetImpact();
}
function cancelFrameWork(){
 frameToken++;
 if(frameId!==null)window.cancelAnimationFrame(frameId);
 if(fallbackTimer!==null)window.clearTimeout(fallbackTimer);
 frameId=null;fallbackTimer=null;
}
function stopFrames(){cancelFrameWork();lastFrame=null;}
function queueFrame(){
 const token=++frameToken;
 const run=timestamp=>{if(token!==frameToken)return;cancelFrameWork();advance(timestamp);};
 frameId=window.requestAnimationFrame(run);
 fallbackTimer=window.setTimeout(()=>run(now()),32);
}
function baseReady(){return mounted&&!disposed&&props.active&&inView&&!document.hidden&&cycle>0&&!!viewport.value;}
function canMove(){return baseReady()&&!hovered&&!keyboardFocus&&!pointers.size&&!touches&&now()>=quietUntil;}
function updateAuto(){
 if(resumeTimer!==null)window.clearTimeout(resumeTimer);resumeTimer=null;
 if(!baseReady()||hovered||keyboardFocus||pointers.size||touches){stopFrames();return;}
 if(now()<quietUntil){stopFrames();resumeTimer=window.setTimeout(updateAuto,quietUntil-now());return;}
 if(frameId===null){if(syncPosition){position=viewport.value.scrollLeft;syncPosition=false;}lastFrame=null;queueFrame();}
}
function advance(timestamp){
 if(!canMove()){updateAuto();return;}
 timestamp=lastFrame===null?timestamp:Math.max(lastFrame,timestamp);
 if(lastFrame!==null){
  if(props.impact)advanceImpact(timestamp-lastFrame);
  else position=advanceShowcase(position,timestamp-lastFrame,cycle,reduced?48:64);
  viewport.value.scrollLeft=position;
  lastWritten=viewport.value.scrollLeft;
 }
 lastFrame=timestamp;queueFrame();
}
function pauseForInput(){if(props.impact)resetImpact();quietUntil=now()+1200;syncPosition=true;lastWritten=null;updateAuto();}
function measure(){
 const rail=viewport.value,first=rail?.querySelector('[data-showcase-copy="original"]'),copy=rail?.querySelector('[data-showcase-copy="clone"]');
 const last=rail?[...rail.querySelectorAll('[data-showcase-copy="original"]')].at(-1):null;
 originalEnd=first&&last?Math.max(0,last.getBoundingClientRect().right-first.getBoundingClientRect().left-rail.clientWidth):0;
 const distance=first&&copy?copy.getBoundingClientRect().left-first.getBoundingClientRect().left:0;
 cycle=props.slides.length>1&&distance>0&&rail.scrollWidth-rail.clientWidth>=distance-.5?distance:0;
 if(props.impact&&rail){
  cards=[...rail.querySelectorAll('.showcase-card')];
  step=cycle/props.slides.length;
  if(step){
   rail.scrollLeft=(current.value%props.slides.length)*step||cycle;
   lastWritten=rail.scrollLeft;
  }
  resetImpact();
 }
 syncPosition=true;stopFrames();updateAuto();
}
function bindRail(rail){
 intersection?.disconnect();resize?.disconnect();intersection=null;resize=null;stopFrames();cycle=0;inView=false;
 if(!mounted||!rail){updateAuto();return;}
 if(window.IntersectionObserver){intersection=new window.IntersectionObserver(records=>{inView=records.some(item=>item.isIntersecting&&item.intersectionRatio>0);updateAuto();},{threshold:[0,.01]});intersection.observe(rail);}
 else{const bounds=rail.getBoundingClientRect();inView=bounds.bottom>0&&bounds.top<window.innerHeight;}
 if(window.ResizeObserver){resize=new window.ResizeObserver(measure);resize.observe(rail);}
 measure();
}
function touchChanged(event){touches=event.touches.length;pauseForInput();}
function enterRail(event){if(event.pointerType==='mouse'){hovered=true;updateAuto();}}
function leaveGesture(){hovered=false;if(!dragging.value)gesture=null;updateAuto();}
function refreshFocus(){
 const element=document.activeElement,rail=viewport.value;
 keyboardFocus=!!rail?.contains(element)&&!!element?.matches?.(':focus-visible')&&!(element===rail&&pointerFocus);
 updateAuto();
}
function focusLeft(){void nextTick(()=>{if(disposed)return;if(!viewport.value?.contains(document.activeElement))pointerFocus=false;refreshFocus();});}
function scrolled(){
 const rail=viewport.value;if(!rail||lastWritten!==null&&Math.abs(rail.scrollLeft-lastWritten)<.5)return;
 pauseForInput();
}
function startGesture(event){
 pointers.add(event.pointerId);pointerFocus=true;keyboardFocus=false;pauseForInput();
 if(gesture)return;
 swiped=false;
 if(event.pointerType!=='mouse'||event.button!==0||event.isPrimary===false)return;
 const rail=viewport.value;if(event.clientY>=rail.getBoundingClientRect().top+rail.clientHeight)return;
 gesture={id:event.pointerId,x:event.clientX,y:event.clientY,left:rail.scrollLeft};
}
function trackGesture(event){
 if(releaseIdleMouse(event))return;
 if(!gesture||event.pointerId!==gesture.id)return;
 if(event.buttons!==undefined&&(event.buttons&1)===0){endGesture(event);return;}
 const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
 if(!dragging.value){
  if(Math.max(Math.abs(dx),Math.abs(dy))<10)return;
  if(Math.abs(dy)>Math.abs(dx)){swiped=true;gesture=null;return;}
  dragging.value=true;swiped=true;
  viewport.value.setPointerCapture?.(event.pointerId);viewport.value.focus?.({preventScroll:true});
 }
 event.preventDefault();viewport.value.scrollLeft=gesture.left-dx;
}
function endGesture(event){
 const held=event?pointers.delete(event.pointerId):pointers.size>0;
 if(!event){pointers.clear();touches=0;}
 if(gesture&&(!event||event.pointerId===gesture.id)){const id=gesture.id;gesture=null;dragging.value=false;if(viewport.value?.hasPointerCapture?.(id))viewport.value.releasePointerCapture(id);}
 else if(event&&!held)return;
 if(event)pauseForInput();else updateAuto();
}
function releaseIdleMouse(event){
 if(event.pointerType!=='mouse'||event.buttons!==0||!pointers.has(event.pointerId))return false;
 endGesture(event);return true;
}
function pointerMoved(event){
 if(event.pointerType!=='mouse')return;
 const bounds=viewport.value?.getBoundingClientRect();
 const inside=!!bounds&&event.clientX>=bounds.left&&event.clientX<bounds.right&&event.clientY>=bounds.top&&event.clientY<bounds.bottom;
 const changed=hovered!==inside;hovered=inside;
 if(!releaseIdleMouse(event)&&changed)updateAuto();
}
function blurWindow(){hovered=false;swiped=false;endGesture();refreshFocus();}
function restoreInteraction(){hovered=!!viewport.value?.matches(':hover');refreshFocus();}
function guardClick(event){if(swiped&&event.detail!==0){swiped=false;event.preventDefault();event.stopPropagation();}}
function openSlide(slide,event){if(swiped&&event.detail!==0){swiped=false;return;}swiped=false;if(target(slide))emit('open',slide);}
function scrollWithWheel(event){
 pauseForInput();const rail=viewport.value;if(!rail||!event.shiftKey||Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;
 const unit=event.deltaMode===1?16:event.deltaMode===2?rail.clientWidth:1;
 const next=Math.max(0,Math.min(rail.scrollWidth-rail.clientWidth,rail.scrollLeft+event.deltaY*unit));
 if(next===rail.scrollLeft)return;event.preventDefault();rail.scrollLeft=next;
}
function scrollWithKeys(event){
 if(event.altKey||event.ctrlKey||event.metaKey)return;
 const rail=viewport.value;if(!rail)return;
 if(props.impact&&step&&['ArrowLeft','ArrowRight'].includes(event.key)){
  event.preventDefault();turn(event.key==='ArrowLeft'?-1:1);return;
 }
 const next=event.key==='ArrowLeft'?rail.scrollLeft-120:event.key==='ArrowRight'?rail.scrollLeft+120:event.key==='Home'?0:event.key==='End'?originalEnd:null;
 if(next===null)return;pointerFocus=false;pauseForInput();refreshFocus();event.preventDefault();rail.scrollLeft=Math.max(0,Math.min(originalEnd,next));
}
function imageFailed(event){const img=event.target;if(!props.fallback||img.dataset.fallback)return;img.dataset.fallback='1';img.src=props.fallback;}
function visibilityChanged(){if(document.hidden)blurWindow();else restoreInteraction();}
function motionChanged(event){reduced=event.matches;stopFrames();updateAuto();}
watch(viewport,rail=>bindRail(rail),{flush:'post'});
watch(()=>props.slides.map(slide=>slide.id).join(','),()=>{endGesture();swiped=false;if(viewport.value)viewport.value.scrollLeft=0;void nextTick(measure);},{flush:'post'});
watch(()=>props.active,value=>{if(!value){endGesture();swiped=false;hovered=false;keyboardFocus=false;}else refreshFocus();updateAuto();});
onMounted(()=>{
 mounted=true;motion=window.matchMedia('(prefers-reduced-motion: reduce)');reduced=motion.matches;motion.addEventListener?.('change',motionChanged);
 document.addEventListener('visibilitychange',visibilityChanged);document.addEventListener('pointerup',endGesture);document.addEventListener('pointercancel',endGesture);document.addEventListener('pointermove',pointerMoved);window.addEventListener('blur',blurWindow);window.addEventListener('focus',restoreInteraction);bindRail(viewport.value);
});
onBeforeUnmount(()=>{
 disposed=true;endGesture();stopFrames();if(resumeTimer!==null)window.clearTimeout(resumeTimer);intersection?.disconnect();resize?.disconnect();motion?.removeEventListener?.('change',motionChanged);
 document.removeEventListener('visibilitychange',visibilityChanged);document.removeEventListener('pointerup',endGesture);document.removeEventListener('pointercancel',endGesture);document.removeEventListener('pointermove',pointerMoved);window.removeEventListener('blur',blurWindow);window.removeEventListener('focus',restoreInteraction);
});
</script>
<style scoped>
.showcase{max-width:1360px;margin:0 auto;padding:48px 32px 0;box-sizing:border-box}.showcase-heading{margin:0 0 22px}.showcase-heading h2{font-size:26px;font-weight:550;letter-spacing:-.6px;margin:0}
.showcase-rail{display:flex;gap:20px;min-width:0;overflow-x:auto;overflow-y:hidden;padding-bottom:14px;overscroll-behavior-x:contain;scroll-behavior:auto;scrollbar-width:none;-ms-overflow-style:none;cursor:grab;user-select:none}.showcase-rail.is-dragging{cursor:grabbing}.showcase-rail:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}.showcase-rail::-webkit-scrollbar{display:none;width:0;height:0}
.showcase-card{position:relative;flex:0 0 58%;min-width:0;height:380px;overflow:hidden;border-radius:16px;background:var(--brand-fill)}.showcase-rail.is-single .showcase-card{flex-basis:100%}.showcase-card-image{display:block;width:100%;height:100%;object-fit:cover;object-position:center;pointer-events:none}.showcase-card-copy{position:absolute;inset:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;padding:32px;color:var(--brand-paper);background:linear-gradient(0deg,rgba(var(--brand-ink-rgb),.72),rgba(var(--brand-ink-rgb),.06) 85%)}.showcase-card-kicker{font-size:14px;line-height:1.5;margin:0 0 12px}.showcase-card-copy h3{max-width:14ch;font-size:clamp(28px,3vw,40px);line-height:1.25;letter-spacing:-.6px;font-weight:650;white-space:pre-line;margin:0}.showcase-card-description{font-size:15px;line-height:1.65;margin:16px 0 0;max-width:28ch}.showcase-card-cta{display:inline-flex;margin-top:24px;font-size:15px;font-weight:550;line-height:1.5}.dark-copy .showcase-card-copy{color:var(--brand-ink);background:linear-gradient(0deg,rgba(255,255,255,.96),rgba(255,255,255,.08) 95%)}.showcase-card-link{position:absolute;inset:0;cursor:inherit}.showcase-card-link:focus-visible{outline:3px solid var(--brand-accent);outline-offset:-5px;border-radius:inherit}
@media(min-width:1600px){.showcase{max-width:1440px}.showcase-card{flex-basis:54%;height:420px}}
@media(max-width:1023px){.showcase-card{flex-basis:86%;height:360px}.showcase-card-copy h3{font-size:34px}}
@media(max-width:600px){.showcase{padding:32px 16px 0}.showcase-rail{gap:14px}.showcase-card{flex-basis:88%;height:330px;border-radius:12px}.showcase-card-copy{padding:24px}.showcase-card-copy h3{font-size:29px}.showcase-card-kicker{font-size:14px}.showcase-card-description{font-size:14px}}
</style>
