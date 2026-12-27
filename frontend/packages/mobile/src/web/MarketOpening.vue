<template>
 <section class="market-opening" aria-label="校园集市">
  <div class="market-cover" :class="{'is-ready':ready}">
   <h1 aria-label="校园集市"><EditionTitle text="Campus Market"/></h1>
   <a href="#web-catalog" class="market-window" aria-label="逛逛今日集市" @click.prevent="emit('browse')">
    <img :src="ride" alt="学生骑着载有旧书的红色单车驶过校园拱廊" fetchpriority="high" width="1672" height="941" @load="ready=true" @error="fallback"/>
   </a>
   <button v-if="ready" class="opening-replay" type="button" tabindex="0" role="button"
    aria-label="播放有声开场" @click.stop="replay" @keydown.enter.space.prevent.stop="replay">
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
     <path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>
    </svg>播放有声开场
   </button>
  </div>
  <template v-if="marketing">
   <div class="market-impact">
    <nav class="impact-map" aria-label="集市快捷入口" v-scroll-reveal="{key:'market-impact',kind:'diagram',replay:true}">
     <a href="#web-catalog" @click.prevent="emit('browse')"><span class="diagram-label"><span>闲置<br/>集市</span></span></a>
     <a href="#/pages/publish/index" @click.prevent="emit('private','/pages/publish/index')"><span class="diagram-label"><span>发布<br/>闲置</span></span></a>
     <a href="#/pages/community/index" @click.prevent="go('/pages/community/index')"><span class="diagram-label"><span>校园<br/>动态</span></span></a>
     <a href="#/pages/messages/index" @click.prevent="emit('private','/pages/messages/index')"><span class="diagram-label"><span>消息<br/>预约</span></span></a>
    </nav>
    <div class="impact-copy">
     <h2><span>Pass It On</span> 让闲置继续发光</h2>
     <p>一本写满批注的课本，一辆陪你赶过早课的单车。把它们交给下一位同学，故事就在校园里接着往下写。</p>
     <a href="#web-catalog" @click.prevent="emit('browse')">逛逛今日集市</a>
    </div>
   </div>
   <slot/>
   <section v-if="categories.length" class="market-life" aria-label="分类探索">
    <div class="life-copy">
     <h2>Campus Life</h2><h3>校园日常</h3>
     <p>挑一本想读的书，给宿舍添一盏灯，或为周末的球赛找一副球拍。</p>
    </div>
    <nav class="life-wheel" aria-label="热门分类" v-scroll-reveal="{key:'life-wheel',kind:'diagram',replay:true}">
     <a href="#web-catalog" class="life-center" @click.prevent="emit('browse')"><span class="diagram-label"><img src="/static/branding/campus.svg" alt=""/></span><span class="diagram-label"><span>全部商品</span></span></a>
     <div class="life-orbit">
      <a v-for="(item,i) in categories.slice(0,6)" :key="item.id" href="#web-catalog" class="life-category"
      :style="{'--angle': i * 360 / Math.min(categories.length,6)+'deg'}"
      @click.prevent="emit('category',item.id)"><span class="diagram-label"><span>{{item.name.split(' / ').at(-1)}}</span></span></a>
     </div>
    </nav>
    <div v-for="(photo,i) in lifePhotos" :key="i" :class="['life-print','print-'+i]" aria-hidden="true">
     <div class="scroll-image-surface"><img :src="photo" loading="lazy" alt=""/></div>
    </div>
   </section>
   <nav v-if="scenes.length" class="market-panels" aria-label="探索专题" @pointerleave="leavePanels" @focusout="blurPanel" :style="{'--open-weight':Math.max(1,(scenes.length-1)*1.88)}" v-scroll-reveal="{key:'market-scenes'}">
    <a v-for="(scene,i) in scenes" :key="scene.id" :href="'#'+target(scene)" :class="{'is-open':i===activePanel}"
     :aria-label="scene.overline||scene.title" @pointerenter="hoverPanel(i,$event)" @focus="focusPanel(i,$event)"
     @click.prevent="choosePanel(i,scene)">
     <img :src="art(scene)" alt="" loading="lazy"/>
     <div class="panel-caption">
      <span>0{{i+1}}.</span>
      <h3>{{scene.overline||scene.title.split('，')[0]}}</h3>
      <div class="panel-more"><div><p v-if="scene.description">{{scene.description}}</p><span>{{scene.buttonText||'查看专题'}}</span></div></div>
     </div>
    </a>
   </nav>
  </template>
 </section>
</template>
<script setup>
import {ref,computed} from 'vue';
import EditionTitle from '../components/EditionTitle.vue';
import {vScrollReveal} from '../lib/scroll-effects.mjs';
import {go} from '../lib/api';
import {startupReplayEvent} from './startup.mjs';
import ride from './assets/edition-ride.webp';
import courtyard from './assets/campus-courtyard.webp';
import alternative from './assets/campus-campaign.webp';
import camera from './assets/campus-camera.webp';
const props=defineProps({categories:Array,scenes:Array,art:Function,target:Function,marketing:Boolean});
const emit=defineEmits(['browse','category','campaign','private']);
const lifePhotos=computed(()=>{
 const campus=props.scenes.find(scene=>props.target(scene)?.startsWith('/pages/community/'));
 return [campus?props.art(campus):alternative,camera,courtyard];
});
function replay(){window.dispatchEvent(new Event(startupReplayEvent));}
const ready=ref(false);
const chosen=ref(null);
const desktop=()=>window.matchMedia('(min-width:1024px) and (hover:hover)').matches;
function leavePanels(event){
 if(event.pointerType==='mouse'&&desktop()&&!event.currentTarget.querySelector(':focus-visible'))chosen.value=null;
}
function blurPanel(event){
 if(desktop()&&!event.currentTarget.contains(event.relatedTarget)&&!event.currentTarget.matches(':hover'))chosen.value=null;
}
const activePanel=computed(()=>chosen.value!=null&&chosen.value<props.scenes.length?chosen.value:desktop()?-1:0);
function hoverPanel(index,event){
 if(event.pointerType==='mouse'&&window.matchMedia('(min-width:900px)').matches)chosen.value=index;
}
function focusPanel(index,event){
 if(event.currentTarget.matches(':focus-visible'))chosen.value=index;
}
function choosePanel(index,scene){
 if(index!==activePanel.value&&!desktop()){chosen.value=index;return;}
 emit('campaign',scene);
}
function fallback(event){
 if(!ready.value)event.target.src=alternative;
 ready.value=true;
}
</script>
