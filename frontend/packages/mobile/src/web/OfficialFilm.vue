<template>
 <div class="official-film">
  <iframe ref="frame" :src="source" :title="title" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen/>
  <div v-if="blocked" class="official-film-blocked"><button @click="play">播放官方影片</button></div>
 </div>
</template>
<script setup>
import {ref,computed,watch,onMounted,onBeforeUnmount} from 'vue';
import {youtubeEmbed,youtubeApi} from '../lib/official-film.mjs';
const props=defineProps({url:String,title:String,playing:Boolean}),emit=defineEmits(['failed','ended','ready']);
const initialPlaying=props.playing;
const frame=ref(null),blocked=ref(false),source=computed(()=>youtubeEmbed(props.url,{autoplay:initialPlaying,origin:window.location.origin}));
let alive=true,player,ready=false,readyTimer;
function failed(){clearTimeout(readyTimer);if(alive)emit('failed');}
function sync(){if(!ready||!player)return;try{player.mute();props.playing?player.playVideo():player.pauseVideo();}catch{}}
function play(){blocked.value=false;try{player?.playVideo();}catch{}}
watch(()=>props.playing,sync);
onMounted(async()=>{try{const api=await youtubeApi();if(!alive)return;readyTimer=setTimeout(failed,8000);player=new api.Player(frame.value,{events:{onReady:()=>{if(!alive)return;clearTimeout(readyTimer);ready=true;emit('ready');sync();},onStateChange:event=>{if(alive&&event.data===0)emit('ended');if(alive&&event.data===1)blocked.value=false;},onError:failed,onAutoplayBlocked:()=>{if(alive)blocked.value=true;}}});}catch{failed();}});
onBeforeUnmount(()=>{alive=false;ready=false;clearTimeout(readyTimer);try{player?.destroy();}catch{}});
</script>
<style scoped>
.official-film{position:absolute;inset:0;background:var(--brand-ink);z-index:1;color:var(--brand-paper)}.official-film :deep(iframe){position:absolute;inset:0;border:0;width:100%;height:100%}.official-film-blocked{position:absolute;left:28px;bottom:70px;z-index:2}.official-film-blocked button{border:1px solid rgba(255, 255, 255, 0.533);background:rgba(var(--brand-ink-rgb), 0.733);color:var(--brand-paper);padding:12px 20px;cursor:pointer}
</style>
