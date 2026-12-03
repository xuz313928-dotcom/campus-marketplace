<template>
 <section v-if="slides.length" v-scroll-reveal="{key:'home-showcase',replay:true}" class="showcase" aria-label="本期精选宣传轮播" aria-roledescription="轮播图" @pointerdown="focused=false" @focusin="focusIn" @focusout="focusOut" @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)">
  <header class="showcase-heading"><h2>本期精选</h2></header>
  <div ref="viewport" class="showcase-window">
   <article v-for="(slide,n) in slides" :key="slide.id" :class="['showcase-slide',n===index&&'is-current',slide.textTone==='DARK'&&'dark-copy']" :aria-hidden="n!==index" aria-roledescription="幻灯片" :aria-label="(n+1)+' / '+slides.length">
    <img v-lazy-source="n===index||n===(index+1)%slides.length?media(slide.desktopImageUrl||slide.imageUrl):null" :alt="slide.title" loading="lazy" decoding="async" @error="imageFailed"/>
    <div v-if="slide.textTone!=='NONE'" class="showcase-copy"><p v-if="slide.overline">{{slide.overline}}</p><h3>{{slide.title}}</h3><p v-if="slide.description" class="showcase-description">{{slide.description}}</p><span v-if="target(slide)" class="showcase-link">{{slide.buttonText||'探索更多'}} </span></div>
    <a v-if="target(slide)" class="showcase-target" :href="'#'+target(slide)" :tabindex="n===index?0:-1" :aria-label="slide.title" @click.prevent="$emit('open',slide)"/>
   </article>
   <template v-if="slides.length>1">
    <button class="showcase-arrow previous" role="button" tabindex="0" aria-label="上一张专题" @click="step(-1)" @keydown.enter.space.prevent="step(-1)" @pointerenter="hoverArrow($event,true)" @pointerleave="hoverArrow($event,false)"><ElIcon aria-hidden="true"><ArrowLeft/></ElIcon></button>
    <button class="showcase-arrow next" role="button" tabindex="0" aria-label="下一张专题" @click="step(1)" @keydown.enter.space.prevent="step(1)" @pointerenter="hoverArrow($event,true)" @pointerleave="hoverArrow($event,false)"><ElIcon aria-hidden="true"><ArrowRight/></ElIcon></button>
   </template>
  </div>
  <div v-if="slides.length>1" class="showcase-pagination" role="group" aria-label="精选轮播控制">
   <button v-for="(slide,n) in slides" :key="slide.id" role="button" tabindex="0" :aria-label="'切换至'+slide.title" :aria-pressed="n===index" :class="{selected:n===index}" @click="select(n)" @keydown.enter.space.prevent="select(n)"><span/></button>
   <button v-if="canAutoAdvance" class="showcase-playback" role="button" tabindex="0" :aria-label="paused?'继续精选轮播':'暂停精选轮播'" @click="togglePlayback" @keydown.enter.space.prevent="togglePlayback"><ElIcon aria-hidden="true"><VideoPlay v-if="paused"/><VideoPause v-else/></ElIcon></button>
  </div>
 </section>
</template>
<script setup>
import {vScrollReveal,vLazySource} from '../lib/scroll-effects.mjs';
import {computed,ref,watch,onMounted,onBeforeUnmount} from 'vue';
import {ElIcon} from 'element-plus';
import {ArrowLeft,ArrowRight,VideoPause,VideoPlay} from '@element-plus/icons-vue';
import {media} from '../lib/api';
import {campaignTarget} from '../lib/campaign.mjs';
import pages from '../pages.json';
const props=defineProps({slides:{type:Array,default:()=>[]},active:Boolean,fallback:String}),emit=defineEmits(['open']);
const viewport=ref(null),index=ref(0),arrowHovered=ref(false),focused=ref(false),paused=ref(false),hidden=ref(false),visible=ref(false);
const canAutoAdvance=computed(()=>props.slides.some(slide=>slide.motionEnabled!==false));
const slideInterval=3000;
let timer,observer;
const target=slide=>campaignTarget(slide.linkUrl,pages.pages);
function select(value){
 if(index.value===value)schedule();
 else index.value=value;
}
function step(delta){select((index.value+delta+props.slides.length)%props.slides.length);}
function togglePlayback(){paused.value=!paused.value;if(!paused.value)focused.value=false;}
function hoverArrow(event,hovered){if(event.pointerType!=='touch')arrowHovered.value=hovered;}
function focusIn(event){try{if(event.target.matches(':focus-visible'))focused.value=true;}catch{focused.value=false;}}
function focusOut(event){if(!event.currentTarget.contains(event.relatedTarget))focused.value=false;}
function imageFailed(event){const img=event.target;if(!props.fallback||img.dataset.fallback)return;img.dataset.fallback='1';img.src=props.fallback;}
function schedule(){
 clearTimeout(timer);
 if(props.active&&visible.value&&!hidden.value&&!arrowHovered.value&&!focused.value&&!paused.value&&props.slides.length>1&&props.slides[index.value]?.motionEnabled!==false){
  timer=setTimeout(()=>step(1),slideInterval);
 }
}
watch([index,arrowHovered,focused,paused,hidden,visible,()=>props.active,()=>props.slides.length,()=>props.slides[index.value]?.motionEnabled],schedule);
watch(()=>props.slides.map(x=>x.id).join(','),()=>{index.value=0;schedule();});
function observe(element){
 observer?.disconnect();
 visible.value=false;
 if(!element)return;
 observer=new IntersectionObserver(([entry])=>{visible.value=entry.intersectionRatio>=.2;},{threshold:.2});
 observer.observe(element);
}
watch(viewport,observe,{flush:'post'});
const visibilityChanged=()=>{hidden.value=document.hidden;};
onMounted(()=>{
 hidden.value=document.hidden;
 document.addEventListener('visibilitychange',visibilityChanged);
});
onBeforeUnmount(()=>{
 clearTimeout(timer);
 observer?.disconnect();
 document.removeEventListener('visibilitychange',visibilityChanged);
});
</script>
<style scoped>
.showcase{max-width:1360px;margin:0 auto;padding:48px 32px 0;box-sizing:content-box}.showcase-heading{display:flex;align-items:center;justify-content:space-between;margin:0 0 22px}.showcase-heading h2{font-size:26px;font-weight:550;letter-spacing:-.6px;margin:0}.showcase-window{position:relative;height:clamp(380px,34vw,490px);overflow:hidden;background:var(--brand-fill);isolation:isolate}.showcase-slide{position:absolute;inset:0;opacity:0;visibility:hidden;transition:opacity 260ms ease,visibility 260ms}.showcase-slide.is-current{opacity:1;visibility:visible;z-index:1}.showcase-slide>img{width:100%;height:100%;object-fit:cover;object-position:center;display:block}.showcase-copy{position:absolute;inset:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;padding:52px 68px;color:var(--brand-paper);background:linear-gradient(90deg,rgba(var(--brand-ink-rgb), 0.333),transparent 75%)}.showcase-copy>p:first-child{font-size:12px;letter-spacing:1.5px;margin:0 0 16px}.showcase-copy h3{max-width:640px;font-size:clamp(38px,4vw,64px);line-height:1.18;letter-spacing:-1.2px;font-weight:550;white-space:pre-line;margin:0}.showcase-copy .showcase-description{font-size:14px;line-height:1.8;margin:20px 0 0;max-width:400px}.showcase-link{display:inline-flex;border-bottom:0;padding-bottom:0;margin-top:26px;font-size:13px}.dark-copy .showcase-copy{color:var(--brand-ink);background:linear-gradient(90deg,rgba(255,255,255,.94),rgba(255,255,255,.65) 32%,transparent 70%)}.showcase-target{position:absolute;inset:0}.showcase-target:focus-visible{outline:3px solid var(--brand-accent);outline-offset:-4px}.showcase-pagination{display:flex;align-items:center;justify-content:center;gap:2px;padding-top:6px}.showcase-pagination button{display:grid;place-items:center;width:44px;min-height:44px;padding:0;margin:0;background:none;border:0;cursor:pointer}.showcase-pagination span{width:26px;height:3px;border-radius:4px;background:var(--brand-line);transition:background 150ms}.showcase-pagination .selected span{background:var(--brand-ink);color:var(--brand-paper)}.showcase button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}@media(min-width:1600px){.showcase{max-width:1440px}}@media(prefers-reduced-motion:reduce){.showcase-slide,.showcase-pagination span{transition:none}}

@media(hover:hover) and (pointer:fine){.showcase-window.near-left .previous,.showcase-window.near-right .next{opacity:1;pointer-events:auto;transform:translateY(-50%) scale(1)}}

.showcase-pagination button::after{border:0}.showcase-pagination .showcase-playback{color:var(--brand-muted);font-size:17px}.showcase-pagination .showcase-playback:hover{color:var(--brand-ink)}

.showcase-arrow{position:absolute;top:50%;transform:translateY(-50%);z-index:2;display:grid;place-items:center;width:44px;height:44px;min-height:44px;margin:0;padding:0;box-sizing:border-box;border:1px solid var(--brand-line);border-radius:50%;background:var(--brand-paper);color:var(--brand-ink);font-size:21px;line-height:1;cursor:pointer}
.showcase-arrow::after{border:0}
.showcase-arrow.previous{left:12px}
.showcase-arrow.next{right:12px}
.showcase-arrow .el-icon{width:1em;height:1em}
.showcase-slide:not(.is-current) .showcase-copy{visibility:hidden}
@media(max-width:767px){.showcase-arrow{top:14px;transform:none}}
@media(hover:hover) and (pointer:fine){
 .showcase-arrow{opacity:0;pointer-events:none;transition:opacity 150ms ease,color 150ms ease}
 .showcase-window:hover .showcase-arrow,.showcase-arrow:focus-visible{opacity:1;pointer-events:auto}
 .showcase-arrow:hover{color:var(--brand-accent-ink)}
}
@media(prefers-reduced-motion:reduce){.showcase-arrow{transition:none}}
</style>
