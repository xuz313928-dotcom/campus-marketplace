<template>
 <view v-if="slides.length" :class="['campaign-hero',slides[index]?.textTone==='NONE'&&'is-poster',paused&&'is-paused',slides[index]?.videoUrl&&'has-movie']" role="region" aria-label="首页宣传轮播" tabindex="0" @touchstart="touchStart" @touchend="touchEnd" @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @mousedown.capture="pointerInteraction" @keydown.capture="keyboardInteraction" @focusin="focusIn" @focusout="focusOut">
  <view v-for="(slide,n) in slides" :key="slide.id" :class="['campaign-slide',n===index&&'is-current','tone-'+(slide.textTone||'DARK').toLowerCase(),isBuiltInCampaign(slide)&&'is-editorial-campaign',slide.motionEnabled===false&&'is-static']" :aria-hidden="n!==index" @click="open(slide)">
   <image class="campaign-image" :class="slide.videoUrl&&'is-video-poster'" :src="media(slide.imageUrl)" :mode="slide.textTone==='NONE'&&narrow&&!slide.videoUrl?'aspectFit':'aspectFill'" @error="failed[slide.id]=true"/>
   <!-- #ifdef H5 -->
   <PlayableMovie v-if="slide.videoUrl&&slide.motionEnabled!==false&&n===index&&active&&!hidden" :src="mobileMovieSource(slide.videoUrl)" :poster="media(slide.imageUrl)" :active="active&&!hidden" :reduced="reduced" :controls="false" sound-control compact-sound autoplay hide-pause-control :loop="slides.length===1" @click.stop @ended="step(1)"/>
   <!-- #endif -->
   <!-- #ifndef H5 -->
   <video v-if="slide.videoUrl&&slide.motionEnabled!==false&&n===index&&active&&!reduced&&!hidden" :id="'campaign-video-'+slide.id" class="campaign-video" :src="media(slide.videoUrl)" :poster="media(slide.imageUrl)" :autoplay="!paused" muted loop :controls="false" :show-center-play-btn="false" :show-play-btn="false" :show-fullscreen-btn="false" :enable-progress-gesture="false" object-fit="cover" @click.stop @error="videoFailed[slide.id]=true" v-show="!videoFailed[slide.id]"/>
   <!-- #endif -->
   <view v-if="isBuiltInCampaign(slide)" class="campaign-editorial" aria-hidden="true"><image :class="['campaign-editorial-art',campaignArtwork(slide)==='/api/site/assets/campus-campaign.png'&&'is-default-art']" :src="media(campaignArtwork(slide))" mode="aspectFill" @error="failed[slide.id]=true"/><view class="campaign-editorial-content"><text class="campaign-editorial-kicker">{{slide.overline||sitePresentation.branding.siteName}}</text><text class="campaign-editorial-title">{{slide.title}}</text></view></view>
   <view v-if="failed[slide.id]" class="campaign-failed">{{slide.title}}</view>
   <view v-if="slide.textTone!=='NONE'" class="campaign-copy"><text v-if="slide.overline" class="campaign-overline">{{slide.overline}}</text><text class="campaign-title">{{slide.title}}</text></view>
   <button v-if="target(slide)&&!slide.videoUrl" class="campaign-poster-link" role="link" @keydown.enter.stop.prevent="open(slide)" @keydown.space.stop.prevent="open(slide)" :aria-label="slide.title+'，查看活动'" :tabindex="n===index?0:-1" @click.stop="open(slide)"/>
  </view>

  <view v-if="slides.length>1" class="campaign-indicators"><button v-for="(slide,n) in slides" :key="slide.id" :class="{active:n===index}" :aria-label="'查看第 '+(n+1)+' 张宣传'" :aria-pressed="n===index" @click="index=n"/></view>
 </view>
</template>
<script setup>
import {ref,computed,watch,onMounted,onBeforeUnmount,nextTick,getCurrentInstance} from 'vue';
import {media,go} from '../lib/api';
import {sitePresentation,loadSitePresentation} from '../lib/site-presentation';
import {campaignTarget,campaignIndex,isBuiltInCampaign,campaignsAt,campaignArtwork} from '../lib/campaign.mjs';
import pages from '../pages.json';
import {youtubeFilm} from '../lib/official-film.mjs';
// #ifdef H5
import PlayableMovie from '../web/PlayableMovie.vue';
import mobileOpening from '../assets/campaigns/campus-market-mobile.mp4?url';
// #endif
const props=defineProps({active:{type:Boolean,default:true}});
const videoOwner=getCurrentInstance()?.proxy;
// Mini-program and H5 hero use the directly playable MP4 fallback, not a foreign iframe URL.
const slides=computed(()=>campaignsAt(sitePresentation.banners,'HOME').filter(slide=>!youtubeFilm(slide.videoUrl))),index=ref(0),paused=ref(false),focused=ref(false),reduced=ref(false),hidden=ref(false),failed=ref({}),videoFailed=ref({});
const narrow=ref(true);
let timer=null,motion,viewport,touchX=null,pointerFocused=false;
const target=slide=>campaignTarget(slide?.linkUrl,pages.pages);
// #ifdef H5
function mobileMovieSource(url){
 return media(url).endsWith('/uploads/f8f9d9a2-b884-41ba-ad91-95f02be1b9d6.mp4')?mobileOpening:media(url);
}
// #endif
function open(slide){const path=target(slide);if(path==='/pages/home/index')uni.pageScrollTo({selector:'.market-feed',duration:reduced.value?0:300});else if(path)go(path);}
function step(direction){index.value=campaignIndex(index.value,slides.value.length,direction);}
// Pointer clicks can leave the carousel root focused. Only keyboard focus pauses rotation.
function pointerInteraction(){pointerFocused=true;focused.value=false;}
function keyboardInteraction(){pointerFocused=false;focused.value=true;}
function focusIn(event){let keyboardFocus=false;try{keyboardFocus=event.target?.matches?.(':focus-visible')===true;}catch{/* Older webviews may not support :focus-visible. */}focused.value=!pointerFocused&&keyboardFocus;}
function focusOut(event){if(!event.currentTarget?.contains?.(event.relatedTarget)){focused.value=false;pointerFocused=false;}}
function touchStart(event){pointerInteraction();touchX=event.touches?.[0]?.clientX??null;}
function touchEnd(event){const end=event.changedTouches?.[0]?.clientX;if(touchX!=null&&Number.isFinite(end)&&Math.abs(end-touchX)>40)step(end<touchX?1:-1);touchX=null;}
function schedule(){if(timer)clearInterval(timer);timer=null;if(props.active&&!paused.value&&!focused.value&&!hidden.value&&slides.value[index.value]?.motionEnabled!==false&&slides.value.length>1&&!slides.value[index.value]?.videoUrl)timer=setInterval(()=>step(1),5000);}
watch([()=>props.active,paused,focused,reduced,hidden,index,()=>slides.value[index.value]?.motionEnabled,()=>slides.value.length],schedule);
watch([paused,index,focused],async()=>{await nextTick();
 // #ifndef H5
 const slide=slides.value[index.value];if(props.active&&slide?.motionEnabled!==false&&!reduced.value&&!hidden.value&&slide?.videoUrl&&typeof uni.createVideoContext==='function'){const video=uni.createVideoContext('campaign-video-'+slide.id,videoOwner);if(paused.value||focused.value)video.pause();else video.play();}
 // #endif
});
watch(()=>props.active,value=>{if(value)void loadSitePresentation();else{focused.value=false;pointerFocused=false;}},{immediate:true});
watch(()=>slides.value.map(x=>x.id).join(','),()=>{index.value=0;failed.value={};videoFailed.value={};});
function viewportChanged(event){narrow.value=event.matches;}
function motionChanged(event){reduced.value=event.matches;}
function visibilityChanged(){hidden.value=document.hidden;}
onMounted(()=>{
 // #ifdef H5
 if(typeof window!=='undefined'){viewport=window.matchMedia('(max-width:1023px)');narrow.value=viewport.matches;viewport.addEventListener?.('change',viewportChanged);motion=window.matchMedia('(prefers-reduced-motion: reduce)');reduced.value=motion.matches;motion.addEventListener?.('change',motionChanged);hidden.value=document.hidden;document.addEventListener('visibilitychange',visibilityChanged);}
 // #endif
 schedule();
});
onBeforeUnmount(()=>{if(timer)clearInterval(timer);
 // #ifdef H5
 motion?.removeEventListener?.('change',motionChanged);viewport?.removeEventListener?.('change',viewportChanged);if(typeof document!=='undefined')document.removeEventListener('visibilitychange',visibilityChanged);
 // #endif
});
</script>
<style scoped>
.campaign-editorial{display:none}.campaign-slide.is-static .campaign-image,.campaign-slide .campaign-image.is-video-poster{animation:none!important}

.campaign-hero{height:195px;position:relative;overflow:hidden;background:var(--brand-ink);color:var(--brand-paper);margin:10px 12px 0;isolation:isolate;border-radius:5px}.campaign-hero.is-poster{height:clamp(115px,30vw,195px)}.campaign-slide{position:absolute;inset:0;opacity:0;pointer-events:none;transition:opacity .55s ease;overflow:hidden}.campaign-slide.is-current{opacity:1;pointer-events:auto}.campaign-image,.campaign-video{position:absolute;inset:0;width:100%;height:100%}.campaign-video{z-index:2}.campaign-slide.is-current .campaign-image{animation:campaign-reveal 6s ease-out both}.campaign-poster-link{position:absolute;inset:0;width:100%;height:100%;background:transparent;border:0;border-radius:0;margin:0;padding:0;z-index:1}.campaign-copy{pointer-events:none;position:absolute;inset:0 auto 0 0;width:68%;box-sizing:border-box;padding:24px;display:flex;flex-direction:column;justify-content:center;background:linear-gradient(90deg,rgba(var(--brand-ink-rgb), 0.659),transparent);z-index:3}.campaign-overline{font-size:10px;letter-spacing:2px}.campaign-title{font-size:25px;line-height:1.25;font-weight:750;margin:7px 0}.tone-light .campaign-copy{color:var(--brand-paper)}.tone-dark .campaign-copy{color:var(--brand-ink);background:linear-gradient(90deg,rgba(255, 255, 255, 0.91),transparent)}.campaign-poster-link:after{border:0}.campaign-poster-link:focus-visible{outline:2px solid var(--brand-accent);outline-offset:-4px}.campaign-indicators{position:absolute;left:24px;bottom:17px;display:flex;gap:5px;z-index:3}.campaign-indicators button{position:relative;width:24px;min-height:22px;height:22px;padding:0;margin:0;border:0;border-radius:0;background:transparent}.campaign-indicators button:before{content:'';position:absolute;left:3px;right:3px;top:10px;height:2px;background:rgba(255, 255, 255, 0.439)}.campaign-indicators button.active:before{background:var(--brand-paper)}.campaign-indicators button:after{border:0}.campaign-indicators button:focus-visible{outline:2px solid currentColor;outline-offset:2px}.campaign-hero.is-paused .campaign-image{animation-play-state:paused}.campaign-failed{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:var(--brand-ink);font-size:24px;color:var(--brand-paper)}.campaign-hero:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}
@keyframes campaign-reveal{from{transform:scale(1.035)}to{transform:scale(1)}}
@media(min-width:1024px){.campaign-hero.is-poster{height:300px}.campaign-hero{height:300px;width:100%;margin:0 0 22px;border-radius:3px;order:-2}.campaign-copy{padding:42px 52px;width:62%}.campaign-overline{font-size:13px;letter-spacing:3px}.campaign-title{font-size:46px;line-height:1.2;margin:13px 0 16px;letter-spacing:-1px}.campaign-indicators{left:52px;bottom:23px}}
@media(max-width:1023px){.campaign-indicators{left:16px;bottom:3px;gap:2px}}
@supports(aspect-ratio:10/3){@media(max-width:1023px){.campaign-hero.is-poster{height:auto;aspect-ratio:10/3}}}
@media(prefers-reduced-motion:reduce){.campaign-slide,.campaign-image,.campaign-indicators button{animation:none!important;transition:none!important;transform:none!important}}
@media(max-width:1023px){.campaign-hero.has-movie{height:clamp(180px,48vw,260px);aspect-ratio:auto}}
</style>


