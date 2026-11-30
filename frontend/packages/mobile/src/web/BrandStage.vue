<template>
 <section v-if="campaign" :class="['brand-stage','brand-stage--'+variant,'tone-'+(campaign.textTone||'DARK').toLowerCase(),(effectiveReduced||!motionEnabled)&&'is-reduced',campaign.title?.length>26&&'has-long-title']" :aria-label="variant==='community'?'校园社区宣传':'校园集市品牌宣传'">
  <picture><source v-if="campaign.desktopImageUrl" media="(min-width:768px)" :srcset="media(campaign.desktopImageUrl)"/><img :class="['brand-stage-photo',artwork.endsWith('/site/assets/campus-campaign.png')&&'is-default-art']" :src="artwork" :alt="campaign.title" decoding="async" fetchpriority="high"/></picture>
  <video v-if="campaign.videoUrl&&motionEnabled&&!effectiveReduced&&!videoFailed" ref="videoElement" :id="'brand-video-'+campaign.id" :class="['brand-stage-video',videoReady&&'is-ready']" :src="media(campaign.videoUrl)" :poster="artwork" :autoplay="!paused" muted loop playsinline :controls="false" @canplay="videoReady=true" @playing="videoReady=true" @timeupdate="videoReady=true" @error="videoFailed=true"/>
  <div v-if="campaign.textTone!=='NONE'" class="brand-stage-copy">
   <h1>{{campaign.title}}</h1>
   <a v-if="target" :href="'#'+target" class="brand-stage-link" @click.prevent="go(target)">{{campaign.buttonText||'去看看'}}</a>
  </div>
  <a v-else-if="target" class="brand-stage-poster-link" :href="'#'+target" :aria-label="campaign.title+'，查看活动'" @click.prevent="go(target)"/>
  <button v-if="campaign.videoUrl&&motionEnabled&&!videoFailed" type="button" class="brand-stage-motion" :aria-label="paused||effectiveReduced?'播放宣传视频':'暂停宣传视频'" @click="toggleMotion">
   <ElIcon aria-hidden="true"><VideoPlay v-if="paused||effectiveReduced"/><VideoPause v-else/></ElIcon>
  </button>
 </section>
</template>
<script setup>
import 'element-plus/es/components/icon/style/css.mjs';
import {ref,computed,watch,onMounted,onBeforeUnmount} from 'vue';
import {ElIcon} from 'element-plus';
import {VideoPlay,VideoPause} from '@element-plus/icons-vue';
import {sitePresentation} from '../lib/site-presentation';
import {campaignsAt,campaignTarget} from '../lib/campaign.mjs';
import {media,go} from '../lib/api';
import pagesConfig from '../pages.json';
const props=defineProps({variant:{type:String,default:'auth'}});
const campaign=computed(()=>campaignsAt(sitePresentation.banners,props.variant.toUpperCase())[0]||null);
const artwork=computed(()=>media(campaign.value?.imageUrl||''));
const target=computed(()=>campaignTarget(campaign.value?.linkUrl,pagesConfig.pages));
const motionEnabled=computed(()=>campaign.value?.motionEnabled!==false);
const paused=ref(false),reduced=ref(false),motionOptIn=ref(false),videoFailed=ref(false),videoReady=ref(false),videoElement=ref(null);let motion;
const effectiveReduced=computed(()=>reduced.value&&!motionOptIn.value);
function toggleMotion(){if(!motionEnabled.value)return;if(effectiveReduced.value){motionOptIn.value=true;paused.value=false;}else paused.value=!paused.value;}
// The desktop shell is an independent Vue app; its UniApp video wrapper is outside the page video-context registry.
function nativeVideo(){const element=videoElement.value?.$el||videoElement.value;return typeof element?.play==='function'?element:element?.querySelector?.('video')||null;}
function syncVideo(){const element=nativeVideo();if(!element)return;if(paused.value||effectiveReduced.value||!motionEnabled.value)element.pause();else element.play()?.catch(error=>{if(error?.name!=='AbortError'&&nativeVideo()===element&&!paused.value)videoFailed.value=true;});}
watch([videoElement,paused,effectiveReduced,motionEnabled],syncVideo,{flush:'post'});
watch(()=>[campaign.value?.id,campaign.value?.imageUrl,campaign.value?.videoUrl].join('|'),()=>{videoFailed.value=false;videoReady.value=false;motionOptIn.value=false;paused.value=false;});
const changed=event=>{reduced.value=event.matches;};
onMounted(()=>{motion=window.matchMedia('(prefers-reduced-motion:reduce)');reduced.value=motion.matches;motion.addEventListener?.('change',changed);});
onBeforeUnmount(()=>{nativeVideo()?.pause();motion?.removeEventListener?.('change',changed);});
</script>
<style scoped>
.brand-stage{position:relative;isolation:isolate;overflow:hidden;background:var(--web-canvas);color:var(--web-ink);min-width:0}
.brand-stage-photo,.brand-stage-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:60% center;z-index:-2}
.brand-stage-video{z-index:-1;opacity:0;transition:opacity .2s ease}.brand-stage-video.is-ready{opacity:1}
.brand-stage-copy{position:relative;z-index:1;padding:48px 48px 0;max-width:100%;box-sizing:border-box;animation:brand-copy-in .6s ease-out both}
.brand-stage h1{margin:0;font-size:clamp(44px,4.2vw,64px);line-height:1.12;letter-spacing:-1.5px;font-weight:500;font-family:var(--web-font);white-space:pre-line;overflow-wrap:anywhere}
.brand-stage-motion{position:absolute;z-index:2;top:16px;right:16px;box-sizing:border-box;display:grid;place-items:center;width:44px;height:44px;margin:0;padding:0;border:1px solid rgb(255 255 255 / 60%);border-radius:50%;background:rgba(var(--brand-ink-rgb),.8);color:var(--brand-paper);cursor:pointer;font-size:20px;line-height:1}
.brand-stage .brand-stage-link{display:inline-flex;align-items:center;justify-content:center;min-height:44px;box-sizing:border-box;margin-top:24px;padding:10px 20px;border:1px solid currentColor;border-radius:999px;color:inherit;font-size:15px;line-height:1.4;text-decoration:none}.brand-stage-link:focus-visible{outline:2px solid currentColor;outline-offset:4px}.brand-stage-poster-link{position:absolute;inset:0}
.brand-stage-motion:focus-visible{outline:2px solid var(--brand-line);outline-offset:3px}.brand-stage.is-reduced .brand-stage-copy{animation:none}
.brand-stage--auth{height:100%;min-height:610px}.brand-stage--auth .brand-stage-photo{object-position:56% bottom}.brand-stage--auth .brand-stage-copy{padding-top:48px}
.brand-stage--messages{height:100%;min-height:540px}.brand-stage--messages .brand-stage-photo{object-position:center 15%}.brand-stage--messages .brand-stage-copy{position:absolute;left:0;right:0;bottom:0;padding:88px 40px 40px;color:#fff;background:linear-gradient(0deg,rgba(18,18,18,.82),rgba(18,18,18,.38) 65%,transparent)}.brand-stage--messages .brand-stage-copy h1{font-size:clamp(34px,3.5vw,50px)}.brand-stage--messages h1{font-size:clamp(42px,4.1vw,60px)}
.brand-stage--community{height:224px}.brand-stage--community .brand-stage-photo{object-position:center 30%}.brand-stage--community .brand-stage-copy{padding:24px 32px;width:60%;min-height:100%}.brand-stage--community h1{font-size:34px;margin:13px 0 9px;letter-spacing:-1px;white-space:normal}.brand-stage--community .brand-stage-link{margin-top:8px;font-size:12px}
.brand-stage.has-long-title h1{font-size:36px}.brand-stage--community.has-long-title h1{font-size:24px}
@keyframes brand-copy-in{from{opacity:0;transform:translateY(9px)}to{opacity:1;transform:none}}
@media(max-width:1199px){.brand-stage-copy{padding-left:32px;padding-right:24px}.brand-stage h1{letter-spacing:-1.5px}.brand-stage--community h1{font-size:29px}}
@media(prefers-reduced-motion:reduce){.brand-stage-copy{animation:none;transform:none}.brand-stage-video{transition:none}}
</style>
