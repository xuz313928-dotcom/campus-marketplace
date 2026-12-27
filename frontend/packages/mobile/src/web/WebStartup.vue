<template>
 <Teleport to="body">
  <section ref="surface" class="web-startup" :class="{'is-playing':playing,'is-gentle':mode==='gentle','has-photo':ready}"
   role="dialog" aria-modal="true" :aria-label="siteName+'开场'" tabindex="-1"
   @click.stop="skip" @keydown.esc.prevent.stop="skip" @keydown.tab.prevent="focusSkip"
   @wheel.passive="leaveOnScroll" @touchmove.passive="skip">
   <div ref="frame" class="startup-frame" :style="shot" aria-hidden="true" @animationend.self="finish()">
    <img class="startup-photo" :src="ride" alt="" fetchpriority="high" @load="ready=true"/>
    <img class="startup-lens" :src="ride" alt=""/>
   </div>
   <div class="startup-matte" aria-hidden="true" @animationend.self="reveal">
    <i v-for="side in ['top','right','bottom','left']" :key="side" :class="'blade-'+side"/>
   </div>
   <button ref="button" class="startup-enter" type="button" role="button" tabindex="0" :aria-label="'进入'+siteName"
    @keydown.enter.space.prevent.stop="skip"><img :src="logo" alt=""/></button>
   <button v-if="audible" ref="muteButton" class="startup-mute" type="button" role="button" tabindex="0"
    aria-label="关闭开场音效" @click.stop="mute" @keydown.enter.space.prevent.stop="mute" title="静音">
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
     <path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>
    </svg>
   </button>
  </section>
 </Teleport>
</template>

<script setup>
import {ref,shallowRef,onMounted,onBeforeUnmount} from 'vue';
import {openingFrame} from './startup.mjs';

import ride from './assets/edition-ride.webp';
import cueUrl from './assets/startup-cue.mp3';
import {openingSound} from './startup-sound.mjs';

const props=defineProps({mode:String,logo:{type:String,default:'/static/branding/campus.svg'},siteName:{type:String,default:'校园集市'}});
const emit=defineEmits(['reveal','complete']);
const surface=ref(null),button=ref(null),shot=shallowRef(null),playing=ref(false);
const frame=ref(null),audible=ref(false),muteButton=ref(null);
const muteKey='campus-opening-muted';
const ready=ref(false),buffering=ref(false);
let cue,startedAt;
const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
let deadline,paint,previousFocus,background=[],closed=false,revealed=false;

function focusSkip(){
 const alternate=muteButton.value?.$el||muteButton.value;
 const target=alternate&&document.activeElement!==alternate?alternate:button.value?.$el||button.value;
 target?.focus?.({preventScroll:true});
}
function mute(){
 cue?.stop();
 audible.value=false;
 try{localStorage.setItem(muteKey,'1');}catch{}
 surface.value?.focus({preventScroll:true});
}
// Read layout offsets, not a rectangle that already includes the running zoom.
function fitCover(){
 const el=frame.value;
 if(!el)return false;
 const fit=openingFrame({left:el.offsetLeft,top:el.offsetTop,width:el.offsetWidth,height:el.offsetHeight},
  window.innerWidth,window.innerHeight);
 if(!fit)return false;
 shot.value={'--travel-x':fit.x+'px','--travel-y':fit.y+'px','--fill':fit.scale};
 return true;
}
function onResize(){
 if(playing.value||buffering.value)fitCover();
 else onVisibility();
}
function onVisibility(){
 cancelAnimationFrame(paint);
 if(closed)return;
 if(document.hidden){
  if(playing.value||buffering.value){
   if(props.mode==='replay'||revealed)return skip();
   cue?.stop();
   cue=null;
   clearTimeout(deadline);
   playing.value=buffering.value=audible.value=false;
   startedAt=undefined;
  }
  return;
 }
 if(playing.value||buffering.value)return;
 if(props.mode==='replay')return play();
 // Wait for the browser to actually paint before starting the clock.
 paint=requestAnimationFrame(()=>{paint=requestAnimationFrame(play);});
}
function leaveOnMove(){if(window.scrollY>0)skip();}
function leaveOnScroll(event){
 if(event.deltaY&&!event.ctrlKey&&!event.metaKey)skip();
}
function reveal(){
 if(!closed){revealed=true;emit('reveal');}
}
function finish(reason='ended'){
 if(closed)return;
 closed=true;
 cue?.stop();
 clearTimeout(deadline);
 emit('complete',reason);
}
function skip(){finish('skip');}
defineExpose({finish});

// The embedded cover is available even if the full photo is still downloading.
function play(){
 if(closed||playing.value||buffering.value||document.hidden)return;
 if(window.scrollY>0)return skip();
 if(!fitCover()){
  clearTimeout(deadline);
  deadline=setTimeout(skip,2500);
  return;
 }
 clearTimeout(deadline);
 function animate(){
  if(closed||playing.value)return;
  clearTimeout(deadline);
  startedAt=performance.now();
  buffering.value=false;
  playing.value=true;
  // Release even if CSS animations are disabled or interrupted.
  deadline=setTimeout(skip,2450);
 }
 let silent=false;
 try{
  if(props.mode==='replay')localStorage.removeItem(muteKey);
  else silent=localStorage.getItem(muteKey)==='1';
 }catch{}
 if(props.mode!=='gentle'&&!silent&&typeof Audio==='function'){
  const track=window.campusOpeningAudio||new Audio(cueUrl);
  window.campusOpeningAudio=track;
  if(track.currentTime)track.currentTime=0;
  cue=openingSound(track,()=>startedAt==null?0:performance.now()-startedAt);
  // Only an explicit play request can wait for the first audio frame.
  // Keep the normal homepage independent of the audio network request.
  if(props.mode==='replay'&&track.readyState<3){
   buffering.value=true;
   deadline=setTimeout(animate,2200);
  }
  const current=cue;
  current.start().then(active=>{
   if(closed||current!==cue)return;
   audible.value=active;
   animate();
  });
 }
 if(!buffering.value)animate();
}
onMounted(()=>{
 previousFocus=document.activeElement;
 background=['app','campus-desktop-shell'].map(id=>document.getElementById(id)).filter(Boolean)
  .map(element=>({element,inert:element.inert}));
 background.forEach(({element})=>{element.inert=true;});
 surface.value?.focus({preventScroll:true});
 window.addEventListener('resize',onResize);
 window.addEventListener('scroll',leaveOnMove,{passive:true});
 motion.addEventListener('change',skip);
 document.addEventListener('visibilitychange',onVisibility);
 ready.value=!!frame.value.querySelector('.startup-photo')?.naturalWidth;
 onVisibility();
});
onBeforeUnmount(()=>{
 closed=true;
 cancelAnimationFrame(paint);
 clearTimeout(deadline);
 cue?.stop();
 document.removeEventListener('visibilitychange',onVisibility);
 window.removeEventListener('resize',onResize);
 window.removeEventListener('scroll',leaveOnMove);
 motion.removeEventListener('change',skip);
 background.forEach(({element,inert})=>{element.inert=inert;});
 if(previousFocus?.isConnected)previousFocus.focus?.({preventScroll:true});
});
</script>

<style scoped>
.web-startup{position:fixed;inset:0;z-index:6000;isolation:isolate;overflow:hidden;outline:0;cursor:pointer;background:#050506}
.web-startup.is-playing{background:transparent}
.startup-frame{overflow:hidden;transform-origin:center}
.startup-mute{position:absolute;top:18px;right:18px;display:grid;place-items:center;margin:0;padding:0;width:44px;height:44px;background:none;border:0;color:white;cursor:pointer;filter:drop-shadow(0 1px 4px #000)}
.startup-mute::after{display:none}
.startup-mute:focus-visible{outline:2px solid white;outline-offset:3px}
.startup-frame img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover;object-position:56% 52%}
.web-startup:not(.has-photo) .startup-frame img{visibility:hidden}
.startup-lens{opacity:0;filter:brightness(1.14) saturate(1.08)}
.startup-frame::after{content:'';position:absolute;inset:0;opacity:0;background:radial-gradient(circle farthest-side at center,transparent 34%,#ffda9b22 42%,#fff0ce52 45%,#ffe1b421 46%,transparent 54%);mix-blend-mode:screen}
.startup-matte,.startup-matte i{position:absolute;inset:0;pointer-events:none}
.startup-matte i{background:#050506}
.blade-top{clip-path:polygon(0 0,100% 0,50% 50%);--dy:-51%}
.blade-bottom{clip-path:polygon(0 100%,100% 100%,50% 50%);--dy:51%}
.blade-left{clip-path:polygon(0 0,0 100%,50% 50%);--dx:-51%}
.blade-right{clip-path:polygon(100% 0,100% 100%,50% 50%);--dx:51%}
.startup-enter{position:absolute;inset:0;width:64px;height:64px;margin:auto;padding:0;background:transparent;border:0;cursor:pointer;opacity:1}
.startup-enter img{display:block;width:100%;height:100%;object-fit:contain}
.is-playing .startup-enter{animation:startup-enter-out .14s ease-out both}
.startup-enter:focus-visible{opacity:1;animation:none!important;outline:2px solid white;outline-offset:6px}
/* Expose the title as the photograph settles. The blades finish first. */
.is-playing .startup-matte{animation:startup-open 1.55s linear both}
.is-playing .startup-matte i{animation:startup-slice 1s cubic-bezier(.52,.05,.24,1) both}
.is-playing .startup-frame{animation:startup-land 2.2s both}
.is-playing .startup-lens{animation:startup-focus 1.95s .25s both}
.is-playing .startup-frame::after{animation:startup-light 1.95s .25s both}
/* A stationary X dissolves into the actual page without camera travel. */
.is-gentle.is-playing .startup-frame{animation:startup-still 1.6s both}
.is-gentle.is-playing .startup-frame::after,.is-gentle.is-playing .startup-lens{display:none;animation:none}
.is-gentle.is-playing .startup-matte i{animation:startup-dissolve 1.4s ease-out both}
.is-gentle .startup-matte .blade-top{transform:translateY(-10%)}
.is-gentle .startup-matte .blade-bottom{transform:translateY(10%)}
.is-gentle .startup-matte .blade-left{transform:translateX(-10%)}
.is-gentle .startup-matte .blade-right{transform:translateX(10%)}
.is-gentle.is-playing .startup-matte{animation:startup-dissolve 1.25s .25s ease-in both}
.is-gentle.is-playing .startup-enter{animation-duration:.65s}
@keyframes startup-dissolve{from{opacity:1}to{opacity:0}}
@keyframes startup-still{0%,70%{opacity:1}100%{opacity:0}}
@keyframes startup-enter-out{from{opacity:1}to{opacity:0}}
@keyframes startup-open{0%{background:#050506}4%,100%{background:transparent}}
@keyframes startup-slice{from{transform:translate(0,0)}to{transform:translate(var(--dx,0%),var(--dy,0%))}}
@keyframes startup-land{
 0%{transform:translate(var(--travel-x),var(--travel-y)) scale(calc(var(--fill)*1.16));animation-timing-function:cubic-bezier(.22,.6,.28,1)}
 51%{transform:translate(var(--travel-x),var(--travel-y)) scale(var(--fill));animation-timing-function:cubic-bezier(.65,0,.14,1)}
 94%{transform:translate(0,0) scale(1);opacity:1}
 100%{transform:translate(0,0) scale(1);opacity:0}
}
@keyframes startup-focus{
 0%{clip-path:circle(0%);transform:scale(1.08);opacity:1}
 35%{clip-path:circle(32%);transform:scale(1);opacity:1}
 65%,100%{clip-path:circle(68%);transform:scale(1);opacity:0}
}
@keyframes startup-light{
 0%{transform:scale(.04);opacity:0}
 17%{opacity:.88}
 56%{opacity:.24}
 100%{transform:scale(1.95);opacity:0}
}
@media(max-width:899px){.startup-frame img{object-position:66% 50%}}
</style>
