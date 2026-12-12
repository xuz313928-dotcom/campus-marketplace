<template>
 <section v-if="rows.length" ref="root" class="campus-guide" aria-label="校园指南"
   :class="{'is-grid':grid,'is-idle':!running}">
  <header class="guide-head">
   <h2>Campus Guide</h2>
   <div role="group" aria-label="校园指南视图" v-if="motion" class="guide-modes">
    <button v-for="mode in modes" :key="mode.label" role="button" tabindex="0"
      :aria-pressed="grid===mode.grid" @click="list=mode.grid" @keydown.enter.space.prevent="list=mode.grid">
     <span aria-hidden="true" :class="{'grid-icon':mode.grid}"/>{{mode.label}}
    </button>
   </div>
  </header>
  <div class="guide-views" :style="{'--columns':rows[0].cards.length}" :key="grid?'list':'gallery'">
   <div v-for="(row,i) in rows" :key="i" class="guide-track"
     :style="{'--travel':(-100/row.copies)+'%',animationDuration:row.duration+'s'}">
    <div v-for="copy in (grid?1:row.copies)" :key="copy" class="guide-set" :aria-hidden="copy>1">
     <a v-for="card in row.cards" :key="card.path" class="guide-tile" :href="'#'+card.path"
       :tabindex="copy>1?-1:0" :aria-label="card.name" @click.prevent="open(card)">
      <img :src="card.image" alt="" loading="lazy" decoding="async" width="720" height="480" @error="fallback"/>
      <span class="guide-mark"><span lang="en">{{card.title}}</span>{{card.name}}</span>
     </a>
    </div>
   </div>
  </div>
 </section>
</template>

<script setup>
import {computed,ref,onMounted,onBeforeUnmount} from 'vue';
import {go} from '../lib/api';
import {galleryRows} from './business.mjs';
import {catalogPath} from './department.mjs';
import courtyard from './assets/campus-courtyard.webp';
import camera from './assets/campus-camera.webp';
import bicycle from './assets/campus-bicycle.webp';
import campus from './assets/campus-campaign.webp';
import style from './assets/editorial-style.webp';
import desk from '../../../../../cloudflare/content/photography/study-wide.webp';
import ride from '../../../../../cloudflare/content/photography/city-ride.webp';
import sound from '../../../../../cloudflare/content/photography/sound-detail.webp';
import friends from '../../../../../cloudflare/content/photography/conversation-wide.webp';

const props=defineProps({categories:Array,scenes:Array,art:Function,active:Boolean,target:Function});
const emit=defineEmits(['private']);
const modes=[{label:'画廊',grid:false},{label:'列表',grid:true}];
const root=ref(null),list=ref(false),motion=ref(true),visible=ref(false);
const grid=computed(()=>list.value||!motion.value);
function syncMotion(){motion.value=document.documentElement.dataset.photoMotion!=='off';}
const running=computed(()=>props.active&&visible.value&&!grid.value);
function category(pattern,title,image){
 const item=props.categories.find(c=>pattern.test(c.name));
 return item&&{name:item.name.split(' / ').at(-1),title,image,path:catalogPath(item)};
}
const rows=computed(()=>{
 const stories=props.scenes.find(s=>props.target(s)?.startsWith('/pages/community/'));
 return galleryRows([
  {name:'闲置集市',title:'Market',image:campus,path:catalogPath()},
  category(/骑行|单车/,'Ride',ride),
  {name:'消息与预约',title:'Meet',image:friends,path:'/pages/messages/index',private:true},
  category(/影音|音乐/,'Sound',sound),
  category(/服饰|衣物/,'Wardrobe',style),
  {name:'以图搜物',title:'Lens',image:camera,path:'/pages/search/image'},
  {name:'校园动态',title:'Stories',image:stories?props.art(stories):friends,path:'/pages/community/index'},
  category(/文具|办公/,'Study',desk),
  {name:'发布闲置',title:'Share',image:bicycle,path:'/pages/publish/index',private:true},
  {name:'个人中心',title:'My Space',image:courtyard,path:'/pages/mine/index',private:true}
 ].filter(Boolean));
});
function open(card){if(card.private)emit('private',card.path);else go(card.path);}
function fallback(event){if(event.target.getAttribute('src')!==courtyard)event.target.src=courtyard;}
let observer;
onMounted(()=>{
 syncMotion();
 window.addEventListener('campus-photo-motion',syncMotion);
 if(!window.IntersectionObserver){visible.value=true;return;}
 observer=new IntersectionObserver(([entry])=>{visible.value=entry.isIntersecting;});
 observer.observe(root.value);
});
onBeforeUnmount(()=>{
 observer?.disconnect();
 window.removeEventListener('campus-photo-motion',syncMotion);
});
</script>

<style scoped>
.campus-guide{
 --guide-gap:.34722vw;
 --guide-ease:cubic-bezier(.165,.84,.44,1);
 order:10;width:100%;min-width:0;overflow:clip;background:#fff;padding:3.25vw 0 var(--guide-gap);
}
.guide-head{width:93.75%;margin:0 auto 1.8vw;display:flex;align-items:end;justify-content:space-between}
.guide-head h2{margin:0;color:var(--brand-accent);font:400 4.167vw/1.1 Forum,serif;letter-spacing:-.035em}
.guide-modes{display:flex;gap:2.08vw}
.guide-modes button{
 padding:0;margin:0;display:flex;align-items:center;gap:.42vw;min-height:40px;border:0;
 color:var(--brand-ink);background:none;font:500 max(13px,.97vw)/1.4 var(--reference-body);
 cursor:pointer;transition:opacity .5s var(--guide-ease)
}
.guide-modes button::after{display:none}
.guide-modes [aria-pressed=true]{opacity:.52;cursor:default}
.guide-modes span{width:1.528vw;height:.556vw;background:linear-gradient(90deg,currentColor 45%,transparent 45% 55%,currentColor 55%)}
.guide-modes .grid-icon{mask:linear-gradient(#000 37.5%,transparent 37.5% 62.5%,#000 62.5%)}
.guide-views{display:grid;gap:var(--guide-gap);animation:guide-fade .8s cubic-bezier(.39,.575,.565,1)}
.guide-track{display:flex;width:max-content;animation:guide-slide linear infinite}
.guide-track:nth-child(2){animation-direction:reverse}
.guide-set{display:flex;gap:var(--guide-gap);padding-right:var(--guide-gap)}
.guide-tile{
 position:relative;display:grid;place-items:center;overflow:hidden;border-radius:2px;
 width:22.014vw;aspect-ratio:3/2;text-decoration:none;color:white;background:#353633;
}
.guide-tile img,.guide-tile::before{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.guide-tile::before{content:"";background:rgba(18,21,28,.36);z-index:1}
.guide-mark,.guide-tile img{transition:transform .7s var(--guide-ease)}
.guide-mark{
 position:relative;z-index:1;text-align:center;color:white;font-size:max(13px,.94vw);
 letter-spacing:.16em;line-height:1.5;text-shadow:0 1px 8px #0006;
}
.guide-mark span{display:block;font:400 3.1vw/1.24 Forum,serif;letter-spacing:-.03em}
.guide-tile:nth-child(even) .guide-mark span{font-style:italic}
.guide-tile:focus-visible{outline:3px solid var(--brand-accent);outline-offset:-3px}
.is-idle .guide-track{animation-play-state:paused}
@keyframes guide-slide{to{transform:translate3d(var(--travel),0,0)}}
@keyframes guide-fade{from{opacity:0}to{opacity:1}}
@media(hover:hover) and (pointer:fine){
 .guide-tile:hover img{transform:scale(1.1)}
 .guide-tile:hover .guide-mark{transform:scale(1.07)}
 .guide-modes button[aria-pressed=false]:hover{color:var(--brand-accent)}
}
/* Keep every keyboard target visible, without focusing the repeated tiles. */
.campus-guide:is(.is-grid,:has(.guide-tile:focus-visible)) .guide-views{
 width:93.75%;margin:auto;grid-template-columns:repeat(var(--columns),minmax(0,1fr));gap:1.25vw;padding-bottom:2vw
}
.campus-guide:is(.is-grid,:has(.guide-tile:focus-visible)) :is(.guide-track,.guide-set){display:contents;animation:none}
.campus-guide:is(.is-grid,:has(.guide-tile:focus-visible)) .guide-set[aria-hidden=true]{display:none}
.campus-guide:is(.is-grid,:has(.guide-tile:focus-visible)) .guide-tile{width:100%}
@media(prefers-reduced-motion:reduce){
 .guide-views{animation:none}
 .guide-tile img,.guide-mark{transition-duration:.35s}
}
@media(max-width:899px){.campus-guide{display:none}}
</style>
