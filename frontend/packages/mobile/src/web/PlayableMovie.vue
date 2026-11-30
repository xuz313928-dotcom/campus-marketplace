<template>
 <div :class="['movie-surface',compactSound&&'movie-compact',hidePauseControl&&status==='blocked'&&'movie-blocked',fit==='contain'&&'movie-fit-contain',controls&&'movie-has-controls',status==='playing'&&'is-ready',hasFrame&&'has-frame']" :data-playback-state="status" :aria-label="soundControl?'宣传视频':''" @click.stop="resumeAutoplay">
  <component :is="'video'" ref="element" class="movie-native" :src="src" :poster="poster" :muted="muted" :defaultMuted="muted" :autoplay="autoplay&&active&&motionEnabled" :loop="loop" playsinline webkit-playsinline :preload="reduced&&!autoplay?'none':'auto'" :controls="controls" disablepictureinpicture @click.stop @loadeddata="onLoadedData" @canplay="onCanPlay" @playing="playing" @timeupdate="timeUpdated" @pause="paused" @ended="ended" @error="failed" @waiting="onWaiting"/>
  <button v-if="!hidePauseControl&&compactSound&&(status==='blocked'||status==='error'||reduced&&!autoplay&&status==='poster')" class="movie-play-trigger" aria-label="播放宣传视频" role="button" tabindex="0" @click.stop="playFromPoster" @keydown.enter.space.prevent.stop="playFromPoster"><span aria-hidden="true"/></button>
  <button v-if="soundControl" class="movie-sound-toggle" :class="{'is-compact':compactSound}" type="button" role="button" tabindex="0" :aria-label="muted?'开启视频声音':'关闭视频声音'" :aria-pressed="!muted" @click.stop="toggleMute" @keydown.enter.prevent.stop="toggleMute" @keydown.space.prevent.stop="toggleMute"><span v-if="compactSound" class="movie-sound-glyph" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path v-if="muted" d="m16 9 5 6m0-6-5 6"/><template v-else><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></template></svg></span><template v-else>{{muted?'♫ 开启声音':'♫ 已开启'}}</template></button>
 </div>
</template>
<script setup>
import {ref,shallowRef,toRaw,watch,onMounted,onBeforeUnmount} from 'vue';
import {startupStateEvent} from './startup.mjs';
const props=defineProps({src:String,poster:String,fit:{type:String,default:'cover'},active:Boolean,reduced:Boolean,autoplay:{type:Boolean,default:false},controls:{type:Boolean,default:false},hidePauseControl:{type:Boolean,default:false},soundControl:{type:Boolean,default:false},compactSound:{type:Boolean,default:false},motionEnabled:{type:Boolean,default:true},loop:Boolean}),emit=defineEmits(['ended','playing','paused']);
const element=shallowRef(null),status=ref('poster'),muted=ref(true),hasFrame=ref(false);
 const startupPaused=ref(typeof document!=='undefined'&&document.documentElement.dataset.webStartup==='playing');
function startupChanged(event){startupPaused.value=!!event.detail?.active;if(startupPaused.value)pause();else if(props.active&&(!props.reduced||props.autoplay||manual))void start();}
 let alive=true,manual=false,wanted=false,starting=false,version=0,timer,resumeTimer;
// UniApp template refs point to its component, not directly to HTMLVideoElement.
function videoElement(){const raw=element.value?toRaw(element.value):null;const root=raw?.$el||raw;return typeof root?.play==='function'?root:root?.querySelector?.('video')||null;}
function stopTimer(){clearTimeout(timer);timer=null;}
 function stopResume(){clearTimeout(resumeTimer);resumeTimer=null;}
 function playing(){if(!wanted){videoElement()?.pause();return;}starting=false;stopTimer();stopResume();status.value='playing';emit('playing');}
function timeUpdated(){const video=videoElement();if(video?.currentTime>0&&video.videoWidth>0)hasFrame.value=true;if(wanted&&status.value!=='playing'&&video?.currentTime>0)playing();}
function failed(){stopTimer();wanted=false;version++;hasFrame.value=false;status.value='error';}
 function scheduleResume(){if(!alive||!wanted||!props.active||!props.motionEnabled)return;stopResume();resumeTimer=setTimeout(()=>{resumeTimer=null;if(alive&&wanted&&props.active&&props.motionEnabled)void start();},140);}
 function paused(){if(status.value!=='error'&&status.value!=='blocked'&&status.value!=='poster')status.value='paused';stopTimer();emit('paused');scheduleResume();}
function ended(){stopTimer();status.value='paused';wanted=false;emit('ended');}
 function mediaReady(){const video=videoElement();if(!wanted||!video)return;if(!video.paused){playing();return;}if(status.value==='poster'||status.value==='loading'||status.value==='paused')void start();}
 function onLoadedData(){mediaReady();}
 function onCanPlay(){mediaReady();}
function onWaiting(){if(wanted)status.value='loading';}
function onKeydown(event){if(event?.code!=='Space')return;event.preventDefault?.();if(status.value==='playing')pause();else void start(true);}
async function toggleMute(){const video=videoElement();const next=!(video?Boolean(video.muted):muted.value);muted.value=next;if(video){video.muted=next;video.defaultMuted=next;if(next)video.setAttribute?.('muted','');else video.removeAttribute?.('muted');if(!next&&video.paused){wanted=true;status.value='loading';try{await video.play();if(!video.paused)playing();}catch{muted.value=true;video.muted=true;video.defaultMuted=true;video.setAttribute?.('muted','');status.value='blocked';}}}}
 function retry(){stopResume();const video=videoElement();if(video?.load)video.load();status.value='poster';wanted=false;return start(true);}
function playFromPoster(){if(status.value==='error')return retry();return start(true);}
function resumeAutoplay(){if(props.hidePauseControl&&props.autoplay&&status.value==='blocked')void start(true);}
 function NativeVideo(){return {type:'video',props:{src:props.src,autoplay:Boolean(props.autoplay&&props.active&&props.motionEnabled),muted:muted.value,onPlaying:playing,onPause:paused,onKeydown}};}
async function start(explicit=false){
 if(!alive||!props.active||!props.motionEnabled||startupPaused.value)return;
 if(explicit)manual=true;if(props.reduced&&!props.autoplay&&!manual)return;
 // Keep the playback request until UniApp has mounted its native media element.
 wanted=true;if(!videoElement())return;
 if(!explicit&&starting)return;
 if(!explicit&&status.value==='playing'&&videoElement()&&!videoElement().paused)return;
 if(!explicit&&status.value==='loading'&&videoElement()&&!videoElement().paused)return;
 const attempt=++version;starting=true;wanted=true;status.value='loading';stopTimer();
 const initialVideo=videoElement();
 if(!initialVideo){wanted=false;status.value='error';return;}
  // Chromium/内嵌浏览器有时不会把模板中的 muted 属性同步到 DOM 属性。
  // 在发起 play() 前显式设置，确保静音自动播放满足浏览器策略。
  initialVideo.muted=Boolean(muted.value);
  initialVideo.defaultMuted=Boolean(muted.value);
  initialVideo.playsInline=true;
  initialVideo.autoplay=Boolean(props.autoplay&&props.active&&props.motionEnabled);
  if(muted.value)initialVideo.setAttribute?.('muted','');else initialVideo.removeAttribute?.('muted');
  initialVideo.setAttribute?.('playsinline','');
 timer=setTimeout(()=>{if(alive&&attempt===version&&status.value==='loading'){wanted=false;version++;videoElement()?.pause();status.value='blocked';}},12000);
 
  try{
   const playable=videoElement();
   if(!playable)return;
   await playable.play();
   // 某些内嵌浏览器不会派发 playing，而且 Promise 成功时 readyState/currentTime 仍可能是 0。
   // play() 已成功且原生 video 没有暂停，就应立即移除封面；否则封面会盖住正在播放的画面。
   if(alive&&attempt===version&&wanted&&!playable.paused)playing();
   }catch(error){if(!alive||attempt!==version)return;stopTimer();if(error?.name==='AbortError'){starting=false;status.value='paused';scheduleResume();return;}starting=false;wanted=false;status.value=error?.name==='NotAllowedError'?'blocked':'error';}
   finally{if(attempt===version)starting=false;}
}
 function pause(){version++;starting=false;wanted=false;stopTimer();stopResume();videoElement()?.pause();if(status.value!=='error')status.value='paused';}
watch(()=>[props.active,props.reduced,props.autoplay,props.motionEnabled],()=>{if(!props.active||!props.motionEnabled||props.reduced&&!props.autoplay&&!manual)pause();else void start();},{flush:'post'});
onMounted(()=>{if(typeof window!=='undefined')window.addEventListener(startupStateEvent,startupChanged);if(props.active&&(!props.reduced||props.autoplay)&&props.motionEnabled)void start();});
 onBeforeUnmount(()=>{if(typeof window!=='undefined')window.removeEventListener(startupStateEvent,startupChanged);alive=false;version++;starting=false;wanted=false;stopTimer();stopResume();videoElement()?.pause();});
</script>
<style scoped>
.movie-surface{position:absolute;inset:0;background:transparent;z-index:2;pointer-events:none;opacity:1}
/* Dynamic native video elements need a descendant selector through UniApp's scoped CSS. */
.movie-surface :deep(.movie-native){position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;opacity:0;pointer-events:none}
.movie-has-controls{pointer-events:auto}
.movie-surface.movie-blocked{pointer-events:auto}
.movie-has-controls :deep(.movie-native){pointer-events:auto}
.movie-fit-contain :deep(.movie-native){object-fit:contain}
.movie-surface.has-frame :deep(.movie-native){opacity:1}
.movie-sound-toggle{position:absolute;right:24px;bottom:24px;z-index:3;pointer-events:auto;min-height:38px;padding:0 15px;border:1px solid rgba(255, 255, 255, 0.6);border-radius:999px;background:rgba(var(--brand-ink-rgb), 0.722);color:var(--brand-paper);font-size:12px;line-height:38px;letter-spacing:.3px;backdrop-filter:blur(10px);cursor:pointer}.movie-sound-toggle:hover{background:rgba(var(--brand-ink-rgb), 0.91)}.movie-sound-toggle:focus-visible{outline:2px solid var(--brand-line);outline-offset:3px}
.movie-surface .movie-sound-toggle.is-compact{display:flex;align-items:center;justify-content:center;right:6px;bottom:6px;width:44px;height:44px;min-height:44px;padding:0;border:0;border-radius:50%;background:transparent;line-height:1;letter-spacing:0;backdrop-filter:none}
.movie-sound-glyph{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border:1px solid rgba(255,255,255,.5);border-radius:50%;background:rgba(24,24,24,.6)}
.movie-sound-glyph svg{display:block;width:16px;height:16px}
.movie-sound-toggle.is-compact:hover .movie-sound-glyph{background:rgba(24,24,24,.85)}
.movie-surface .movie-play-trigger{position:absolute;inset:50% auto auto 50%;transform:translate(-50%,-50%);display:grid;place-items:center;pointer-events:auto;width:44px;height:44px;margin:0;padding:0;border:1px solid rgba(255,255,255,.65);border-radius:50%;background:rgba(24,24,24,.74);color:#fff}
.movie-play-trigger span{width:0;height:0;border-top:7px solid transparent;border-bottom:7px solid transparent;border-left:11px solid currentColor;margin-left:3px}
</style>

