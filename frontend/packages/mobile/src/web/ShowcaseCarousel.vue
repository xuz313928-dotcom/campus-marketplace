<template>
 <section v-if="slides.length" v-scroll-reveal="{key:'home-showcase',replay:true}" class="showcase" aria-label="本期精选宣传轮播" aria-roledescription="轮播图" @pointerdown="focused=false" @focusin="focusIn" @focusout="focusOut" @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)">
  <header class="showcase-heading"><h2>本期精选</h2></header>
  <div ref="viewport" class="showcase-window" @pointerdown="startGesture" @pointermove="trackGesture" @pointerup="endGesture" @pointercancel="endGesture" @dragstart.prevent>
   <swiper class="showcase-slider" :current="index" :autoplay="autoplay" :interval="3000" :duration="reduced?0:420" :circular="slides.length>1" :vertical="false" :disable-touch="slides.length<2" @change="changed">
   <swiper-item v-for="(slide,n) in slides" :key="slide.id">
   <article :class="['showcase-slide',n===index&&'is-current',slide.textTone==='DARK'&&'dark-copy']" :aria-hidden="n!==index" aria-roledescription="幻灯片" :aria-label="(n+1)+' / '+slides.length">
    <img draggable="false" v-lazy-source="n===index||n===(index+1)%slides.length||n===(index+slides.length-1)%slides.length?media(slide.desktopImageUrl||slide.imageUrl):null" :alt="slide.title" loading="lazy" decoding="async" @error="imageFailed"/>
    <div v-if="slide.textTone!=='NONE'" class="showcase-copy"><p v-if="slide.overline">{{slide.overline}}</p><h3>{{slide.title}}</h3><p v-if="slide.description" class="showcase-description">{{slide.description}}</p><span v-if="target(slide)" class="showcase-link">{{slide.buttonText||'探索更多'}} </span></div>
    <a v-if="target(slide)" class="showcase-target" draggable="false" :href="'#'+target(slide)" :tabindex="n===index?0:-1" :aria-label="slide.title" @click.prevent="openSlide(slide,$event)"/>
   </article>
   </swiper-item>
   </swiper>
   <template v-if="slides.length>1">
    <button class="showcase-arrow previous" role="button" tabindex="0" aria-label="上一张专题" @click="step(-1)" @keydown.enter.space.prevent="step(-1)" @pointerenter="hoverArrow($event,true)" @pointerleave="hoverArrow($event,false)"><ElIcon aria-hidden="true"><ArrowLeft/></ElIcon></button>
    <button class="showcase-arrow next" role="button" tabindex="0" aria-label="下一张专题" @click="step(1)" @keydown.enter.space.prevent="step(1)" @pointerenter="hoverArrow($event,true)" @pointerleave="hoverArrow($event,false)"><ElIcon aria-hidden="true"><ArrowRight/></ElIcon></button>
   </template>
  </div>
  <div v-if="slides.length>1" class="showcase-pagination" role="group" aria-label="精选轮播控制">
   <button v-for="(slide,n) in slides" :key="slide.id" role="button" tabindex="0" :aria-label="'切换至'+slide.title" :aria-pressed="n===index" :class="{selected:n===index}" @click="select(n)" @keydown.enter.space.prevent="select(n)"><span/></button>
  </div>
 </section>
</template>
<script setup>
import {vScrollReveal,vLazySource} from '../lib/scroll-effects.mjs';
import {computed,ref,watch,onMounted,onBeforeUnmount} from 'vue';
import {ElIcon} from 'element-plus';
import {ArrowLeft,ArrowRight} from '@element-plus/icons-vue';
import {media} from '../lib/api';
import {campaignTarget} from '../lib/campaign.mjs';
import pages from '../pages.json';
const props=defineProps({slides:{type:Array,default:()=>[]},active:Boolean,fallback:String}),emit=defineEmits(['open']);
const viewport=ref(null),index=ref(0),arrowHovered=ref(false),focused=ref(false),hidden=ref(false),visible=ref(false),reduced=ref(false);
const autoplay=computed(()=>props.active&&visible.value&&!hidden.value&&!arrowHovered.value&&!focused.value&&props.slides.length>1&&props.slides[index.value]?.motionEnabled!==false);
let observer,motion,gestureStart,swiped=false;
const target=slide=>campaignTarget(slide.linkUrl,pages.pages);
function select(value){index.value=value;}
function step(delta){select((index.value+delta+props.slides.length)%props.slides.length);}
function changed(event){
 const next=event.detail.current;
 if(next>=0&&next<props.slides.length)index.value=next;
 if(event.detail.source==='touch')swiped=true;
}
function startGesture(event){swiped=false;gestureStart={x:event.clientX,y:event.clientY};}
function trackGesture(event){
 if(!gestureStart)return;
 const dx=Math.abs(event.clientX-gestureStart.x),dy=Math.abs(event.clientY-gestureStart.y);
 if(dx>10&&dx>dy)swiped=true;
}
function endGesture(){gestureStart=null;}
function openSlide(slide,event){
 if(swiped&&event.detail!==0){swiped=false;return;}
 swiped=false;emit('open',slide);
}
function hoverArrow(event,hovered){if(event.pointerType!=='touch')arrowHovered.value=hovered;}
function focusIn(event){try{if(event.target.matches(':focus-visible'))focused.value=true;}catch{focused.value=false;}}
function focusOut(event){if(!event.currentTarget.contains(event.relatedTarget))focused.value=false;}
function imageFailed(event){const img=event.target;if(!props.fallback||img.dataset.fallback)return;img.dataset.fallback='1';img.src=props.fallback;}
watch(()=>props.slides.map(x=>x.id).join(','),()=>{index.value=0;});
function observe(element){
 observer?.disconnect();
 visible.value=false;
 if(!element)return;
 if(typeof IntersectionObserver==='undefined'){visible.value=true;return;}
 observer=new IntersectionObserver(([entry])=>{visible.value=entry.intersectionRatio>=.2;},{threshold:.2});
 observer.observe(element);
}
watch(viewport,observe,{flush:'post'});
const visibilityChanged=()=>{hidden.value=document.hidden;};
const motionChanged=()=>{reduced.value=motion.matches;};
onMounted(()=>{
 hidden.value=document.hidden;
 motion=window.matchMedia('(prefers-reduced-motion: reduce)');motionChanged();motion.addEventListener('change',motionChanged);
 document.addEventListener('visibilitychange',visibilityChanged);
});
onBeforeUnmount(()=>{
 observer?.disconnect();
 motion?.removeEventListener('change',motionChanged);
 document.removeEventListener('visibilitychange',visibilityChanged);
});
</script>
<style scoped>
.showcase{max-width:1360px;margin:0 auto;padding:48px 32px 0;box-sizing:content-box}.showcase-heading{display:flex;align-items:center;justify-content:space-between;margin:0 0 22px}.showcase-heading h2{font-size:26px;font-weight:550;letter-spacing:-.6px;margin:0}.showcase-window{position:relative;height:clamp(380px,34vw,490px);overflow:hidden;background:var(--brand-fill);isolation:isolate}.showcase-slider{display:block;width:100%;height:100%}.showcase-slide{position:relative;width:100%;height:100%;overflow:hidden}.showcase-slide>img{width:100%;height:100%;object-fit:cover;object-position:center;display:block}.showcase-copy{position:absolute;inset:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;padding:52px 68px;color:var(--brand-paper);background:linear-gradient(90deg,rgba(var(--brand-ink-rgb), 0.333),transparent 75%)}.showcase-copy>p:first-child{font-size:12px;letter-spacing:1.5px;margin:0 0 16px}.showcase-copy h3{max-width:640px;font-size:clamp(38px,4vw,64px);line-height:1.18;letter-spacing:-1.2px;font-weight:550;white-space:pre-line;margin:0}.showcase-copy .showcase-description{font-size:14px;line-height:1.8;margin:20px 0 0;max-width:400px}.showcase-link{display:inline-flex;border-bottom:0;padding-bottom:0;margin-top:26px;font-size:13px}.dark-copy .showcase-copy{color:var(--brand-ink);background:linear-gradient(90deg,rgba(255,255,255,.94),rgba(255,255,255,.65) 32%,transparent 70%)}.showcase-target{position:absolute;inset:0}.showcase-target:focus-visible{outline:3px solid var(--brand-accent);outline-offset:-4px}.showcase-pagination{display:flex;align-items:center;justify-content:center;gap:2px;padding-top:6px}.showcase-pagination button{display:grid;place-items:center;width:44px;min-height:44px;padding:0;margin:0;background:none;border:0;cursor:pointer}.showcase-pagination span{width:26px;height:3px;border-radius:4px;background:var(--brand-line);transition:background 150ms}.showcase-pagination .selected span{background:var(--brand-ink);color:var(--brand-paper)}.showcase button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}@media(min-width:1600px){.showcase{max-width:1440px}}@media(prefers-reduced-motion:reduce){.showcase-pagination span{transition:none}}

@media(hover:hover) and (pointer:fine){.showcase-window.near-left .previous,.showcase-window.near-right .next{opacity:1;pointer-events:auto;transform:translateY(-50%) scale(1)}}

.showcase-pagination button::after{border:0}

.showcase-arrow{position:absolute;top:50%;transform:translateY(-50%);z-index:2;display:grid;place-items:center;width:44px;height:44px;min-height:44px;margin:0;padding:0;box-sizing:border-box;border:1px solid var(--brand-line);border-radius:50%;background:var(--brand-paper);color:var(--brand-ink);font-size:21px;line-height:1;cursor:pointer}
.showcase-arrow::after{border:0}
.showcase-arrow.previous{left:12px}
.showcase-arrow.next{right:12px}
.showcase-arrow .el-icon{width:1em;height:1em}
@media(max-width:767px){.showcase-arrow{top:14px;transform:none}}
@media(hover:hover) and (pointer:fine){
 .showcase-arrow{opacity:0;pointer-events:none;transition:opacity 150ms ease,color 150ms ease}
 .showcase-window:hover .showcase-arrow,.showcase-arrow:focus-visible{opacity:1;pointer-events:auto}
 .showcase-arrow:hover{color:var(--brand-accent-ink)}
}
@media(prefers-reduced-motion:reduce){.showcase-arrow{transition:none}}
</style>
