<template>
 <Teleport to="body">
  <section ref="surface" class="web-startup has-started" :class="{'is-opening':opening,'is-dismissed':dismissed,'is-reduced':reduced}" :style="{'--startup-door-duration':revealMs+'ms'}" role="dialog" aria-modal="true" :aria-label="siteName+'开场'" tabindex="-1" @wheel="leaveOnScroll" @keydown.esc.prevent.stop="finish('skip')" @keydown.tab.prevent="focusSkip">
   <component v-if="!reduced&&!filmFailed" :is="'video'" ref="film" class="web-startup-film" :src="startupFilm" autoplay muted :controls="false" playsinline webkit-playsinline preload="auto" disablepictureinpicture aria-hidden="true" @error="filmFailed=true"/>
   <div v-for="side in ['top','bottom']" :key="side" class="web-startup-panel" :class="'web-startup-panel--'+side" aria-hidden="true" @animationend.self="side==='bottom'&&completeOpening()">
    <div class="web-startup-panel-scene"><img class="web-startup-split-logo" :src="logoFailed?'/static/branding/campus.svg':logo" alt="" @error="logoFailed=true"/></div>
   </div>
   <div class="web-startup-seam" aria-hidden="true"/>
   <button ref="skip" class="web-startup-emblem" type="button" role="button" tabindex="0" aria-label="进入校园集市" @click.stop="finish('ready')" @keydown.enter.space.prevent.stop="finish('ready')"><img :src="logoFailed?'/static/branding/campus.svg':logo" alt="" @error="logoFailed=true"/></button>
  </section>
 </Teleport>
</template>
<script setup>
import {ref,shallowRef,toRaw,onMounted,onBeforeUnmount} from 'vue';
import startupFilm from './assets/campus-startup.mp4';
defineProps({logo:{type:String,default:'/static/branding/campus.svg'},siteName:{type:String,default:'校园集市'}});
const emit=defineEmits(['reveal','complete']);
const film=shallowRef(null),surface=shallowRef(null),skip=shallowRef(null);
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const startupMs=window.innerWidth>=1024?2100:3000;
const revealMs=window.innerWidth>=1024?1000:1300;
const logoHoldMs=startupMs-revealMs;
const opening=ref(false),dismissed=ref(false),logoFailed=ref(false),filmFailed=ref(false);
let alive=true,leaving=false,deadline,exitTimer,previousOverflow='',previousFocus,background=[];
function videoElement(){const raw=film.value?toRaw(film.value):null;const root=raw?.$el||raw;return typeof root?.play==='function'?root:root?.querySelector?.('video');}
function focusSkip(){if(opening.value){surface.value?.focus({preventScroll:true});return;}const raw=skip.value?toRaw(skip.value):null;(raw?.$el||raw)?.focus?.();}
function finish(reason='skip'){
 if(!alive)return;
 if(leaving){if(reason==='skip'||reason==='navigation'){clearTimeout(exitTimer);emit('complete',reason);}return;}
 leaving=true;clearTimeout(deadline);videoElement()?.pause();
 opening.value=reason==='ended'||reason==='ready';dismissed.value=!opening.value;surface.value?.focus({preventScroll:true});
 emit('reveal');
 if(!opening.value)exitTimer=setTimeout(()=>{if(alive)emit('complete',reason);},160);
}

function leaveOnScroll(event){
 if(window.innerWidth<1024||event.ctrlKey||event.metaKey||event.shiftKey||event.deltaY<=0)return;
 // Release the scroll lock before the first wheel event's native action.
 document.body.style.overflow=previousOverflow;
 emit('complete','skip');
}
function completeOpening(){if(alive&&opening.value)emit('complete','ended');}

defineExpose({finish});
onMounted(()=>{
 previousFocus=document.activeElement;previousOverflow=document.body.style.overflow;
 document.body.style.overflow='hidden';
 background=['app','campus-desktop-shell'].map(id=>document.getElementById(id)).filter(Boolean).map(element=>({element,inert:element.inert}));
 background.forEach(({element})=>{element.inert=true;});
 surface.value?.focus({preventScroll:true});
 deadline=setTimeout(()=>finish('ready'),logoHoldMs);
 if(reduced)return;
 const video=videoElement();
 if(video){video.muted=true;video.defaultMuted=true;video.playsInline=true;video.setAttribute('muted','');video.play().catch(()=>{filmFailed.value=true;});}
});
onBeforeUnmount(()=>{
 alive=false;clearTimeout(deadline);clearTimeout(exitTimer);videoElement()?.pause();
 document.body.style.overflow=previousOverflow;
 background.forEach(({element,inert})=>{element.inert=inert;});
 if(previousFocus?.isConnected)previousFocus.focus?.({preventScroll:true});
});
</script>
<style scoped>
.web-startup{--startup-ease:cubic-bezier(.23,1,.32,1);--startup-door-ease:cubic-bezier(.65,0,.35,1);--startup-logo-size:clamp(112px,11vw,164px);position:fixed;inset:0;z-index:6000;overflow:hidden;isolation:isolate;background:#fff;color:#202124;opacity:1;outline:0}
.web-startup.is-dismissed{opacity:0;pointer-events:none;transition:opacity 160ms ease-out}
.web-startup-film{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}
.web-startup-emblem,.web-startup-split-logo{position:absolute;left:50%;top:50%;width:var(--startup-logo-size);aspect-ratio:1;transform:translate(-50%,-50%)}
.web-startup-emblem{transform:translate(-50%,-50%) scale(.94);opacity:0;margin:0;padding:0;border:0;background:transparent;cursor:pointer}
.web-startup-emblem:focus-visible{outline:2px solid #df0030;outline-offset:8px;border-radius:24px}
.web-startup-emblem img{display:block;width:100%;height:100%;object-fit:contain}
.web-startup-split-logo{display:block;object-fit:contain}
.web-startup-panel{position:absolute;left:0;right:0;height:50%;overflow:hidden;background:#fff;opacity:0;pointer-events:none}
.web-startup-panel--top{top:0}
.web-startup-panel--bottom{bottom:0}
.web-startup-panel-scene{position:absolute;left:0;right:0;height:100vh;height:100dvh;background:radial-gradient(ellipse 390px 245px at center,rgba(238,0,46,.025),#fff 85%)}
.web-startup-panel--top .web-startup-panel-scene{top:0}
.web-startup-panel--bottom .web-startup-panel-scene{bottom:0}
.web-startup-seam{position:absolute;top:50%;left:0;right:0;height:1px;background:rgba(222,0,42,.17);opacity:0;transform:scaleX(.025);pointer-events:none}
.has-started .web-startup-emblem{animation:startup-emblem-in 300ms var(--startup-ease) 80ms both}
.is-opening{background:transparent}
.is-opening .web-startup-film,.is-opening .web-startup-emblem{visibility:hidden}
.is-opening .web-startup-panel{opacity:1;will-change:transform}
.is-opening .web-startup-panel--top{animation:startup-door-top var(--startup-door-duration) var(--startup-door-ease) both}
.is-opening .web-startup-panel--bottom{animation:startup-door-bottom var(--startup-door-duration) var(--startup-door-ease) both}
.is-opening .web-startup-seam{animation:startup-center-seam var(--startup-door-duration) var(--startup-ease) both}
@keyframes startup-emblem-in{from{opacity:0;transform:translate(-50%,-50%) scale(.94)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@keyframes startup-door-top{0%,8%{transform:translateY(0)}22%{transform:translateY(-12px)}100%{transform:translateY(-100%)}}
@keyframes startup-door-bottom{0%,8%{transform:translateY(0)}22%{transform:translateY(12px)}100%{transform:translateY(100%)}}
@keyframes startup-center-seam{0%{opacity:0;transform:scaleX(.025)}12%,18%{opacity:1;transform:scaleX(1)}28%,100%{opacity:0;transform:scaleX(1)}}
@keyframes startup-gentle-top{from{transform:translateY(0)}to{transform:translateY(-100%)}}
@keyframes startup-gentle-bottom{from{transform:translateY(0)}to{transform:translateY(100%)}}
@media(max-width:680px){.web-startup{--startup-logo-size:116px}}
.web-startup.is-reduced{--startup-door-ease:cubic-bezier(.4,0,.6,1)}
.is-reduced .web-startup-emblem{animation:none;opacity:1;transform:translate(-50%,-50%)}
.is-reduced.is-opening .web-startup-panel--top{animation-name:startup-gentle-top}
.is-reduced.is-opening .web-startup-panel--bottom{animation-name:startup-gentle-bottom}
.is-reduced .web-startup-seam{display:none}
.web-startup.is-reduced.is-dismissed{transition-duration:150ms}
</style>
