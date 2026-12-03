<template>
 <section v-if="slides.length" v-scroll-reveal="{key:'home-showcase',replay:true}" class="showcase" aria-label="本期精选">
  <header class="showcase-heading"><h2>本期精选</h2></header>
  <div ref="viewport" class="showcase-rail" :class="{'is-dragging':dragging,'is-single':slides.length===1}" role="group" tabindex="0" aria-label="精选专题，可左右滚动浏览" @pointerdown="startGesture" @pointermove="trackGesture" @pointerup="endGesture" @pointercancel="endGesture" @lostpointercapture="endGesture" @pointerleave="leaveGesture" @click.capture="guardClick" @dragstart.prevent @wheel="scrollWithWheel" @keydown="scrollWithKeys">
   <article v-for="slide in slides" :key="slide.id" :class="['showcase-card',slide.textTone==='DARK'&&'dark-copy']">
    <img :key="slide.desktopImageUrl||slide.imageUrl" class="showcase-card-image" draggable="false" v-lazy-source="media(slide.desktopImageUrl||slide.imageUrl)" :alt="slide.title" loading="lazy" decoding="async" @error="imageFailed"/>
    <div v-if="slide.textTone!=='NONE'" class="showcase-card-copy"><p v-if="slide.overline" class="showcase-card-kicker">{{slide.overline}}</p><h3>{{slide.title}}</h3><p v-if="slide.description" class="showcase-card-description">{{slide.description}}</p><span v-if="target(slide)" class="showcase-card-cta">{{slide.buttonText||'探索更多'}}</span></div>
    <a v-if="target(slide)" class="showcase-card-link" draggable="false" :href="'#'+target(slide)" :aria-label="slide.title" @click.prevent="openSlide(slide,$event)"/>
   </article>
  </div>
 </section>
</template>
<script setup>
import {vScrollReveal,vLazySource} from '../lib/scroll-effects.mjs';
import {ref,watch,onBeforeUnmount} from 'vue';
import {media} from '../lib/api';
import {campaignTarget} from '../lib/campaign.mjs';
import pages from '../pages.json';
const props=defineProps({slides:{type:Array,default:()=>[]},active:Boolean,fallback:String}),emit=defineEmits(['open']);
const viewport=ref(null),dragging=ref(false);
let gesture=null,swiped=false;
const target=slide=>campaignTarget(slide.linkUrl,pages.pages);
function startGesture(event){
 if(gesture)return;
 swiped=false;
 if(event.pointerType!=='mouse'||event.button!==0||event.isPrimary===false)return;
 const rail=viewport.value;if(event.clientY>=rail.getBoundingClientRect().top+rail.clientHeight)return;
 gesture={id:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.value.scrollLeft};
}
function trackGesture(event){
 if(!gesture||event.pointerId!==gesture.id)return;
 if(event.buttons!==undefined&&(event.buttons&1)===0){endGesture(event);return;}
 const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
 if(!dragging.value){
  if(Math.max(Math.abs(dx),Math.abs(dy))<10)return;
  if(Math.abs(dy)>Math.abs(dx)){swiped=true;gesture=null;return;}
  dragging.value=true;swiped=true;
  viewport.value.setPointerCapture?.(event.pointerId);
  viewport.value.focus?.({preventScroll:true});
 }
 event.preventDefault();viewport.value.scrollLeft=gesture.left-dx;
}
function endGesture(event){
 if(!gesture||event&&event.pointerId!==gesture.id)return;
 const id=gesture.id;gesture=null;dragging.value=false;
 if(viewport.value?.hasPointerCapture?.(id))viewport.value.releasePointerCapture(id);
}
function leaveGesture(){if(!dragging.value)gesture=null;}
function guardClick(event){
 if(swiped&&event.detail!==0){swiped=false;event.preventDefault();event.stopPropagation();}
}
function openSlide(slide,event){
 if(swiped&&event.detail!==0){swiped=false;return;}
 swiped=false;if(target(slide))emit('open',slide);
}
function scrollWithWheel(event){
 const rail=viewport.value;if(!rail||!event.shiftKey||Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;
 const unit=event.deltaMode===1?16:event.deltaMode===2?rail.clientWidth:1;
 const next=Math.max(0,Math.min(rail.scrollWidth-rail.clientWidth,rail.scrollLeft+event.deltaY*unit));
 if(next===rail.scrollLeft)return;event.preventDefault();rail.scrollLeft=next;
}
function scrollWithKeys(event){
 if(event.altKey||event.ctrlKey||event.metaKey)return;
 const rail=viewport.value;if(!rail)return;
 const next=event.key==='ArrowLeft'?rail.scrollLeft-120:event.key==='ArrowRight'?rail.scrollLeft+120:event.key==='Home'?0:event.key==='End'?rail.scrollWidth-rail.clientWidth:null;
 if(next===null)return;event.preventDefault();rail.scrollLeft=Math.max(0,Math.min(rail.scrollWidth-rail.clientWidth,next));
}
function imageFailed(event){const img=event.target;if(!props.fallback||img.dataset.fallback)return;img.dataset.fallback='1';img.src=props.fallback;}
watch(()=>props.slides.map(slide=>slide.id).join(','),()=>{endGesture();swiped=false;if(viewport.value)viewport.value.scrollLeft=0;},{flush:'post'});
watch(()=>props.active,value=>{if(!value){endGesture();swiped=false;}});
onBeforeUnmount(()=>endGesture());
</script>
<style scoped>
.showcase{max-width:1360px;margin:0 auto;padding:48px 32px 0;box-sizing:border-box}.showcase-heading{margin:0 0 22px}.showcase-heading h2{font-size:26px;font-weight:550;letter-spacing:-.6px;margin:0}
.showcase-rail{display:flex;gap:20px;min-width:0;overflow-x:auto;overflow-y:hidden;padding-bottom:14px;overscroll-behavior-x:contain;scroll-behavior:auto;scrollbar-width:thin;scrollbar-color:var(--brand-muted) transparent;cursor:grab;user-select:none}.showcase-rail.is-dragging{cursor:grabbing}.showcase-rail:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}.showcase-rail::-webkit-scrollbar{height:5px}.showcase-rail::-webkit-scrollbar-thumb{background:var(--brand-muted);border-radius:999px}.showcase-rail::-webkit-scrollbar-track{background:transparent}
.showcase-card{position:relative;flex:0 0 58%;min-width:0;height:380px;overflow:hidden;border-radius:16px;background:var(--brand-fill)}.showcase-rail.is-single .showcase-card{flex-basis:100%}.showcase-card-image{display:block;width:100%;height:100%;object-fit:cover;object-position:center;pointer-events:none}.showcase-card-copy{position:absolute;inset:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;padding:32px;color:var(--brand-paper);background:linear-gradient(0deg,rgba(var(--brand-ink-rgb),.72),rgba(var(--brand-ink-rgb),.06) 85%)}.showcase-card-kicker{font-size:14px;line-height:1.5;margin:0 0 12px}.showcase-card-copy h3{max-width:14ch;font-size:clamp(28px,3vw,40px);line-height:1.25;letter-spacing:-.6px;font-weight:650;white-space:pre-line;margin:0}.showcase-card-description{font-size:15px;line-height:1.65;margin:16px 0 0;max-width:28ch}.showcase-card-cta{display:inline-flex;margin-top:24px;font-size:15px;font-weight:550;line-height:1.5}.dark-copy .showcase-card-copy{color:var(--brand-ink);background:linear-gradient(0deg,rgba(255,255,255,.96),rgba(255,255,255,.08) 95%)}.showcase-card-link{position:absolute;inset:0;cursor:inherit}.showcase-card-link:focus-visible{outline:3px solid var(--brand-accent);outline-offset:-5px;border-radius:inherit}
@media(min-width:1600px){.showcase{max-width:1440px}.showcase-card{flex-basis:54%;height:420px}}
@media(max-width:1023px){.showcase-card{flex-basis:86%;height:360px}.showcase-card-copy h3{font-size:34px}}
@media(max-width:600px){.showcase{padding:32px 16px 0}.showcase-rail{gap:14px}.showcase-card{flex-basis:88%;height:330px;border-radius:12px}.showcase-card-copy{padding:24px}.showcase-card-copy h3{font-size:29px}.showcase-card-kicker{font-size:14px}.showcase-card-description{font-size:14px}}
</style>
