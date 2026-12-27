<template>
 <section class="department-home">
  <nav v-if="!webPortal" class="mobile-editorial-tools" aria-label="集市工具"><button type="button" role="button" aria-label="打开商品搜索" :disabled="navigationBusy" @click="emit('search')"><ElIcon><Search/></ElIcon></button><button type="button" role="button" aria-label="发布闲置" :disabled="navigationBusy" @click="emit('publish')"><ElIcon><Plus/></ElIcon></button></nav>
  <MarketOpening v-if="webPortal" :scenes="scenes" :target="target" :art="art" :categories="categories" :marketing="showMarketing"
   @browse="scrollCatalog" @category="chooseCategory" @campaign="openCampaign" @private="privateGo">
   <ShowcaseCarousel impact v-if="showMarketing" :slides="showcases" :active="active" :fallback="campusArtwork" @open="openCampaign"/>
  </MarketOpening>
  <div ref="filmFrame" v-if="slides.length" class="editorial-hero-frame">
  <section v-if="slides.length" class="dept-hero" :class="{'has-movie':!!slides[index]?.videoUrl}" aria-label="校园集市宣传" @focusin="pauseForKeyboard" @focusout="leaveHero" @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
   <article v-for="(slide,n) in slides" :key="slide.id" :class="['dept-hero-slide',n===index&&'is-current',slide.bookFilm&&'campus-book-film',slide.textTone==='DARK'&&'dark-copy',slide.textTone==='NONE'&&'no-copy']" :aria-hidden="n!==index">
    <img class="dept-hero-image" :src="art(slide)" :alt="slide.title" :loading="n===0?'eager':'lazy'" @error="fallbackImage"/>
    <PlayableMovie v-if="slide.videoUrl&&n===index&&active&&filmMounted" :key="slide.videoUrl" :src="media(slide.videoUrl)" :poster="art(slide)" fit="cover" :active="active&&!hidden&&filmVisible" :reduced="reduced" sound-control autoplay hide-pause-control :motion-enabled="slide.motionEnabled!==false" :loop="slides.length===1" @ended="move(1)"/>
    <div v-if="!slide.videoUrl" class="dept-hero-shade"/>
    <div v-if="slide.textTone==='NONE'" class="dept-hero-promo-copy">
     
     <h1><template v-if="heroTitle(slide)==='好物，在校园相遇。'"><span class="hero-title-line">好物，</span><span class="hero-title-line">在校园相遇。</span></template><template v-else>{{heroTitle(slide)}}</template></h1>
     
     <a href="#web-catalog" @click.prevent="scrollCatalog">探索今日好物</a>
     
    </div>
    <div v-if="slide.textTone!=='NONE'" class="dept-hero-copy"><p v-if="slide.overline">{{slide.overline}}</p><h1>{{slide.title}}</h1><a v-if="target(slide)" :href="'#'+target(slide)" :tabindex="n===index?0:-1" @click.prevent="openCampaign(slide)">{{slide.buttonText||'去逛逛'}} </a></div>
    <a v-else-if="target(slide)&&!slide.videoUrl" class="dept-poster-target" :href="'#'+target(slide)" :aria-label="slide.title" :tabindex="n===index?0:-1" @click.prevent="openCampaign(slide)"/>
   </article>
   <div v-if="slides.length>1" class="dept-hero-controls" @keydown.stop><div class="dept-dots"><button v-for="(slide,n) in slides" :key="slide.id" :class="{selected:n===index}" :aria-label="'查看宣传 '+(n+1)" :aria-pressed="n===index" @click="index=n"><span/></button></div><div class="dept-hero-arrows"><button v-if="slides.length>1" aria-label="上一张宣传" @click="move(-1)">上张</button><span>{{String(index+1).padStart(2,'0')}} / {{String(slides.length).padStart(2,'0')}}</span><button v-if="slides.length>1" aria-label="下一张宣传" @click="move(1)">下张</button><button v-if="!slides[index]?.videoUrl" :aria-label="paused?'继续播放宣传':'暂停宣传播放'" :aria-pressed="paused" @click="paused=!paused">{{paused?'▷':'Ⅱ'}}</button></div></div>
  </section>
  </div>
  <section v-if="!webPortal&&showMarketing" class="editorial-intro" aria-label="让闲置继续发光">
   <header v-scroll-reveal="{key:'campus-intro-title',replay:true}"><span class="editorial-index" aria-hidden="true">01 / 校园好物</span><h2 aria-label="让闲置，继续发光。"><span>Campus</span><span>Market</span></h2></header>
   <div class="editorial-intro-story" v-scroll-reveal="{key:'campus-intro-story',replay:true}"><p>书桌上的陪伴，衣橱里的心动。<br/>在这里，遇见它的下一位主人。</p><a href="#web-catalog" class="editorial-link" @click.prevent="scrollCatalog">逛逛今日集市</a></div>
   <div v-if="features.length" class="editorial-intro-pair"><a v-if="features[1]" class="editorial-intro-detail" :href="target(features[1])?'#'+target(features[1]):'#web-catalog'" @click.prevent="target(features[1])?openCampaign(features[1]):scrollCatalog()"><div class="editorial-intro-detail-frame" v-scroll-reveal="{key:'intro-detail',kind:'wipe'}"><div class="scroll-image-surface"><img :src="art(features[1])" :alt="features[1].title" loading="lazy" decoding="async" @error="fallbackImage"/></div></div><span class="editorial-intro-caption" aria-hidden="true"><span>(Campus life)</span><span>01</span></span></a>
   <a v-if="features[0]" v-scroll-reveal="{key:'intro-photograph',kind:'wipe'}" class="editorial-intro-image" :href="target(features[0])?'#'+target(features[0]):'#web-catalog'" @click.prevent="target(features[0])?openCampaign(features[0]):scrollCatalog()"><div class="scroll-image-surface"><img :src="art(features[0])" :alt="features[0].title" loading="lazy" decoding="async" @error="fallbackImage"/></div></a>
   </div>
  </section>
  <div v-if="categories.length" class="catalog-rail">
   <nav v-scroll-reveal="{key:'home-categories',replay:true}" class="dept-category-shortcuts" aria-label="按分类购物"><button :class="{selected:!categoryId}" @click="allCategories"><ElIcon class="dept-all-symbol" aria-hidden="true"><Shop/></ElIcon><span>全部商品</span></button><button v-for="category in categories" :key="category.id" :class="{selected:String(category.id)===String(categoryId)}" :aria-pressed="String(category.id)===String(categoryId)" @click="chooseCategory(category.id)"><CategoryThumbnail :category="category"/><span>{{category.name.split(' / ').at(-1)}}</span></button></nav>
  </div>
  <section id="web-catalog" class="dept-catalog" :class="{'list-view':listView}" aria-label="在售商品">
   <div v-scroll-reveal="sitePresentation.loaded&&{key:'home-catalog-heading',replay:true}" class="dept-section-heading">
    <div class="dept-catalog-title"><h2><span class="editorial-section-label">Campus Market</span>{{categoryName||'逛逛集市'}}</h2><span v-if="total>0" class="dept-item-count">{{total}} 件商品</span></div>
    <div class="dept-catalog-tools">
     <button v-if="webPortal" class="market-view" role="button" tabindex="0" @keydown.enter.space.prevent="listView=!listView" aria-label="列表视图" :aria-pressed="listView" @click="listView=!listView">{{listView?'切换图集':'切换列表'}}</button>
     <div class="dept-sort" role="group" aria-label="商品排序">
      <button role="button" tabindex="0" :class="{'is-selected':sort===0}" :aria-pressed="sort===0" @click="emit('sort',0)" @keydown.enter.space.prevent="emit('sort',0)">最新</button>
      <button role="button" tabindex="0" :class="{'is-selected':sort!==0}" :aria-pressed="sort!==0" :aria-label="priceSortLabel" @click="sortPrice" @keydown.enter.space.prevent="sortPrice">
       {{sort===1?'价格：低到高':sort===2?'价格：高到低':'价格'}}
      </button>
     </div>
     <button role="button" tabindex="0" class="dept-filter" :class="{'is-filtered':hasFilters}" :aria-label="hasFilters?'筛选商品，已应用筛选':'筛选商品'" aria-haspopup="dialog" @click="emit('filters')" @keydown.enter.space.prevent="emit('filters')"><ElIcon aria-hidden="true"><Operation/></ElIcon>筛选</button>
    </div>
   </div>
   <div v-if="error" class="dept-empty" role="alert"><h3>商品暂时未能加载</h3><p>{{error}}</p><ElButton @click="$emit('refresh')">重新加载</ElButton></div>
   <div v-else-if="loading&&!goods.length" class="dept-catalog-grid" aria-label="正在加载商品"><div v-for="i in 6" :key="i" class="dept-skeleton"><ElSkeleton animated><template #template><ElSkeletonItem variant="image" style="width:100%;height:auto;aspect-ratio:1"/><ElSkeletonItem style="width:78%;margin-top:16px"/><ElSkeletonItem style="width:35%;margin-top:10px"/></template></ElSkeleton></div></div>
   <div v-else-if="!goods.length" class="dept-empty"><h3>{{categoryId||hasFilters?'暂时没有符合条件的商品':'还没有在售商品'}}</h3><ElButton v-if="categoryId||hasFilters" @click="allCategories">查看全部商品</ElButton><ElButton v-else type="primary" @click="privateGo('/pages/publish/index')">发布第一件闲置 </ElButton></div>
    <div v-else class="dept-catalog-grid"><GoodsCard :data-market-item="item.id" replay-reveal :reveal-key="sitePresentation.loaded?'home-goods:'+item.id:''" v-for="item in goods" :key="item.id" :goods="item" :viewer-id="auth.user?.id" compact @select="openGoods"/></div>
   <div v-if="hasMore&&goods.length" class="dept-more"><ElButton :loading="loading" @click="$emit('load-more')">继续浏览</ElButton></div>
  </section>

  <ShowcaseCarousel v-if="!webPortal&&showMarketing" :slides="showcases" :active="active" :fallback="campusArtwork" @open="openCampaign"/>
  <section v-if="!webPortal&&features.length&&showMarketing" class="dept-editorials" aria-label="学习与生活专题">
   <header v-scroll-reveal="{key:'home-editorial-heading',replay:true}" class="dept-editorial-heading"><span class="editorial-section-label">Everyday Stories</span><h2>发现你的日常好物</h2></header>
   <div class="editorial-stories" :style="{'--story-count':features.length}"><div class="editorial-story-stage">
    <a v-for="(feature,n) in features" :key="feature.id" class="dept-feature" :style="{'--story-order':n}" :href="target(feature)?'#'+target(feature):undefined" @click.prevent="openCampaign(feature)"><div class="dept-feature-copy"><span class="editorial-story-number">{{String(n+1).padStart(2,'0')}} / {{String(features.length).padStart(2,'0')}}</span><div><p v-if="feature.overline">{{feature.overline}}</p><h2>{{feature.title}}</h2><p v-if="feature.description">{{feature.description}}</p></div><span class="editorial-link">{{feature.buttonText||'发现更多'}}</span></div><div class="dept-feature-image"><img :src="art(feature)" decoding="async" :alt="feature.title" loading="lazy" @error="fallbackImage"/></div></a>
   </div></div>
  </section>
  <section v-if="videos.length" v-scroll-reveal="{key:'home-community',replay:true}"
    :class="[webPortal?'campus-films':'dept-community',{'solo-film':webPortal&&videos.length===1}]" aria-label="校园视频">
   <div :class="webPortal?'films-heading':'dept-section-heading'">
    <h2 v-if="webPortal"><span lang="en">Campus Films</span>校园视频</h2>
    <h2 v-else>校园视频</h2>
    <a class="dept-community-link" href="#/pages/community/index" @click.prevent="go('/pages/community/index')">更多动态</a>
   </div>
   <div class="dept-community-grid" :class="{'is-single':videos.length===1}" :style="{'--community-columns':Math.min(videos.length,3)}">
    <a v-for="post in videos.slice(0,3)" :key="post.id" class="dept-community-card"
      :aria-label="webPortal?'播放'+cleanTitle(post.title):undefined" :href="'#'+videoPath(post)" @click.prevent="go(videoPath(post))">
     <div class="dept-community-photo">
      <img v-if="post.images?.[0]&&!failedCovers.has(post.images[0])" v-lazy-source="media(post.images[0])"
        alt="" loading="lazy" decoding="async" @error="webPortal&&failedCovers.add(post.images[0])"/>
      <video v-else :src="media(post.videoUrl)" aria-hidden="true" playsinline muted preload="metadata"/>
      <span v-if="webPortal" aria-hidden="true" class="film-play"/>
     </div>
     <div class="dept-community-copy">
      <h3 v-if="webPortal&&videos.length===1"><span v-for="(line,i) in filmLines(post.title)" :key="i">{{line}}</span></h3>
      <h3 v-else>{{cleanTitle(post.title)}}</h3>
     </div>
    </a>
   </div>
  </section>
  <CampusGallery v-if="webPortal&&showMarketing" :categories="categories" :scenes="scenes" :art="art"
   :active="active" :target="target" @private="privateGo"/>
 </section>
</template>
<script setup>
import {vScrollReveal,vLazySource} from '../lib/scroll-effects.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/icon/style/css.mjs';
import 'element-plus/es/components/skeleton/style/css.mjs';
import {ref,computed,watch,onMounted,onBeforeUnmount,nextTick} from 'vue';
import {ElButton,ElIcon,ElSkeleton,ElSkeletonItem} from 'element-plus';
import {Operation,Shop,Search,Plus} from '@element-plus/icons-vue';
import {auth,media,go} from '../lib/api';
import {sitePresentation,loadSitePresentation} from '../lib/site-presentation';
import {campaignTarget} from '../lib/campaign.mjs';
import {cleanTitle,filmLines,activeCampaigns} from './department.mjs';
import pages from '../pages.json';
import GoodsCard from '../components/GoodsCard.vue';
import CategoryThumbnail from '../components/CategoryThumbnail.vue';
import defaultArtwork from './assets/editorial-style.webp';
import marketArtwork from './assets/campus-campaign.webp';
import PlayableMovie from './PlayableMovie.vue';
import {defineAsyncComponent} from 'vue';
import MarketOpening from './MarketOpening.vue';
import {marketScenes} from './business.mjs';
import ShowcaseCarousel from './ShowcaseCarousel.vue';
import {youtubeFilm} from '../lib/official-film.mjs';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
const campusArtwork=webPortal?marketArtwork:defaultArtwork;
const CampusGallery=webPortal?defineAsyncComponent(()=>import('./CampusGallery.vue')):null;
const props=defineProps({active:Boolean,navigationBusy:Boolean,goods:{type:Array,default:()=>[]},categories:{type:Array,default:()=>[]},loading:Boolean,error:String,total:Number,hasMore:Boolean,categoryId:[String,Number],sort:Number,hasFilters:Boolean,videos:{type:Array,default:()=>[]}});
const emit=defineEmits(['category','sort','filters','refresh','load-more','all','search','publish']);
const priceSortLabel=computed(()=>props.sort===2?'价格从高到低，切换为从低到高':props.sort===1?'价格从低到高，切换为从高到低':'按价格从低到高排序');
function sortPrice(){emit('sort',props.sort===1?2:1);}
const slides=computed(()=>activeCampaigns(sitePresentation.banners,'HOME').filter(x=>!youtubeFilm(x.videoUrl))),features=computed(()=>activeCampaigns(sitePresentation.banners,'FEATURE').slice(0,2));
const showcases=computed(()=>activeCampaigns(sitePresentation.banners,'SHOWCASE')),communityCampaign=computed(()=>activeCampaigns(sitePresentation.banners,'COMMUNITY')[0]),serviceCampaign=computed(()=>activeCampaigns(sitePresentation.banners,'MESSAGES')[0]),showMarketing=computed(()=>!props.categoryId&&!props.hasFilters);
const categoryName=computed(()=>props.categories.find(x=>String(x.id)===String(props.categoryId))?.name?.split(' / ').at(-1)||'');
const failedCovers=ref(new Set());
const keyboardFocused=ref(false);
const index=ref(0),paused=ref(false),reduced=ref(false),wide=ref(false),hidden=ref(false),videoError=ref(false);
let timer,motion,viewport;
const target=slide=>campaignTarget(slide?.linkUrl,pages.pages);
const scenes=computed(()=>{
 // Preserve the feature order but prefer the showcase artwork for shared destinations.
 const ordered=features.value.map(feature=>showcases.value.find(slide=>target(slide)===target(feature)&&(slide.desktopImageUrl||slide.imageUrl))||feature);
 return marketScenes([...ordered,...showcases.value,communityCampaign.value,serviceCampaign.value].filter(Boolean),target);
});
const listView=ref(false),filmFrame=ref(null),filmMounted=ref(!webPortal),filmVisible=ref(!webPortal);
let filmObserver,preloadObserver,lastProduct=null;
function disconnectFilm(){
 filmObserver?.disconnect();
 preloadObserver?.disconnect();
}
watch(filmFrame,frame=>{
 disconnectFilm();
 if(!webPortal)return;
 filmVisible.value=false;
 if(!frame){filmMounted.value=false;return;}
 if(!window.IntersectionObserver){filmMounted.value=filmVisible.value=true;return;}
 // A cold fetch of the short local film can take several seconds. Start while browsing
 // the preceding catalog, keeping the shorter preload distance for uploads and Data Saver.
 const early=slides.value[index.value]?.bookFilm&&!navigator.connection?.saveData;
 const lead=early?4400:800;
 preloadObserver=new IntersectionObserver(entries=>{
  if(filmFrame.value!==frame||!entries[entries.length-1].isIntersecting)return;
  filmMounted.value=true;
  preloadObserver.disconnect();
 },{rootMargin:'0px 0px '+lead+'px 0px'});
 filmObserver=new IntersectionObserver(entries=>{
  if(filmFrame.value!==frame)return;
  filmVisible.value=entries[entries.length-1].isIntersecting;
  if(filmVisible.value)filmMounted.value=true;
 });
 preloadObserver.observe(frame);
 filmObserver.observe(frame);
},{flush:'post'});
function heroTitle(slide){return slide?.title==='校园风格影像'?'好物，在校园相遇。':slide?.title||'把闲置，交给校园。';}
function art(slide){const raw=slide.desktopImageUrl||slide.imageUrl||'';if(!raw)return campusArtwork;return /\/(?:site\/assets|static\/campaigns)\/(?:market-launch|campus-stories)\.svg/.test(raw)?campusArtwork:media(raw);}
function fallbackImage(event){const image=event.target;if(image.dataset.fallback)return;image.dataset.fallback='1';image.src=campusArtwork;}
function scrollCatalog(){const catalog=document.getElementById('web-catalog');(webPortal&&window.innerWidth<1100?document.querySelector('.dept-category-shortcuts')||catalog:catalog)?.scrollIntoView({behavior:reduced.value?'instant':'smooth',block:'start'});}
function allCategories(){emit('all');nextTick(scrollCatalog);}
function pauseForKeyboard(event){try{keyboardFocused.value=event.target.matches(':focus-visible');}catch{keyboardFocused.value=false;}}
function leaveHero(event){if(!event.currentTarget.contains(event.relatedTarget))keyboardFocused.value=false;}
function chooseCategory(id){emit('category',id);nextTick(scrollCatalog);}
function openCampaign(slide){const path=target(slide);if(path==='/pages/home/index'){emit('all');nextTick(scrollCatalog);}else if(path)go(path);}
function move(delta){index.value=slides.value.length?(index.value+delta+slides.value.length)%slides.value.length:0;}
function schedule(){clearInterval(timer);timer=null;if(props.active&&wide.value&&!hidden.value&&!paused.value&&!keyboardFocused.value&&!reduced.value&&slides.value.length>1&&slides.value[index.value]?.motionEnabled!==false&&!slides.value[index.value]?.videoUrl)timer=setInterval(()=>move(1),6500);}
watch([index,paused,keyboardFocused,reduced,hidden,wide,()=>props.active,()=>slides.value.length,()=>slides.value[index.value]?.motionEnabled],schedule);
watch(index,()=>{videoError.value=false;});watch(()=>slides.value.map(x=>x.id).join(','),()=>{index.value=0;});
const motionChanged=e=>{reduced.value=e.matches;},viewportChanged=e=>{wide.value=e.matches;},visibilityChanged=()=>{hidden.value=document.hidden;};
function videoPath(post){return '/pages/community/detail?id='+encodeURIComponent(post.id)+'&autoplay=1';}
function openGoods(item){
 if(webPortal)lastProduct=item.id;
 go('/pages/goods/detail?id='+encodeURIComponent(item.id));}
function privateGo(path){go(auth.accessToken?path:'/pages/auth/index?redirect='+encodeURIComponent(path));}
watch(()=>props.active,async value=>{
 if(!value)return;
 void loadSitePresentation(true);
 if(lastProduct==null)return;
 const id=lastProduct;
 lastProduct=null;
 await nextTick();
 // Wait for the route shell to reset the outgoing document before restoring the card.
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  if(!props.active)return;
  const item=document.querySelector('[data-market-item="'+CSS.escape(String(id))+'"]');
  (item||document.getElementById('web-catalog'))?.scrollIntoView({block:item?'center':'start',behavior:'instant'});
  item?.focus({preventScroll:true});
 }));
});
onMounted(()=>{motion=window.matchMedia('(prefers-reduced-motion: reduce)');viewport=window.matchMedia('(min-width:1024px)');reduced.value=motion.matches;wide.value=viewport.matches;hidden.value=document.hidden;motion.addEventListener('change',motionChanged);viewport.addEventListener('change',viewportChanged);document.addEventListener('visibilitychange',visibilityChanged);void loadSitePresentation();schedule();});
onBeforeUnmount(()=>{disconnectFilm();clearInterval(timer);motion?.removeEventListener('change',motionChanged);viewport?.removeEventListener('change',viewportChanged);document.removeEventListener('visibilitychange',visibilityChanged);});
</script>
<style scoped>
.department-home{--home-content-tint:#fff7f8;width:100%;color:var(--brand-ink);background:var(--brand-paper)}.dept-hero{position:relative;width:100%;height:clamp(340px,32vw,500px);overflow:hidden;background:var(--brand-ink);color:var(--brand-paper);isolation:isolate}.dept-hero-slide{position:absolute;inset:0;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .65s ease,visibility .65s}.dept-hero-slide.is-current{opacity:1;visibility:visible;pointer-events:auto}.dept-hero-image,.dept-hero-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center}.dept-hero-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(var(--brand-ink-rgb), 0.4) 0%,rgba(var(--brand-ink-rgb), 0) 75%),linear-gradient(0deg,rgba(var(--brand-ink-rgb), 0.333),transparent 40%)}.dept-hero-copy{position:absolute;left:max(40px,calc((100vw - 1360px)/2));bottom:110px;max-width:min(640px,58%);color:var(--brand-paper)}.dept-hero-copy>p:first-child{font-size:13px;letter-spacing:1.8px;margin:0 0 20px}.dept-hero-copy h1{font-size:clamp(42px,4.3vw,74px);font-weight:650;letter-spacing:-1.8px;line-height:1.16;margin:0;white-space:pre-line}.dept-hero-copy a{display:inline-flex;align-items:center;gap:35px;color:inherit;text-decoration:none;font-size:14px;border-bottom:0;padding:0 0 7px;margin-top:28px}.dark-copy .dept-hero-copy{color:var(--brand-ink)}.dark-copy .dept-hero-shade{background:linear-gradient(90deg,rgba(255, 255, 255, 0.631),transparent 70%)}.dept-film-credit{position:absolute;left:28px;bottom:18px;color:var(--brand-paper);background:rgba(var(--brand-ink-rgb), 0.667);text-decoration:none;font-size:11px;padding:8px 12px;z-index:4}.dept-hero:has(.movie-surface) .dept-hero-controls{right:auto;bottom:20px}.dept-hero:has(.movie-surface) .dept-dots{display:none}.dept-hero-controls{position:absolute;left:max(40px,calc((100vw - 1360px)/2));right:max(40px,calc((100vw - 1360px)/2));bottom:22px;display:flex;align-items:center;justify-content:space-between;z-index:3}.dept-dots{display:flex;gap:3px}.dept-dots button{width:34px;height:32px;display:grid;place-items:center;border:0;background:transparent;color:white;padding:0;cursor:pointer}.dept-dots span{display:block;width:26px;height:2px;background:rgba(255, 255, 255, 0.376);transition:background .2s}.dept-dots .selected span{background:var(--brand-paper)}.dept-hero-arrows{display:flex;align-items:center;gap:12px;font-size:11px;font-variant-numeric:tabular-nums}.dept-hero-arrows button{border:0;background:transparent;color:var(--brand-paper);min-width:32px;min-height:36px;font-size:19px;cursor:pointer}.dept-poster-target{position:absolute;inset:0}.dept-category-shortcuts{max-width:none;margin:0;display:flex;gap:10px;padding:12px 24px 10px;justify-content:space-between;overflow:auto;border-bottom:1px solid var(--brand-line)}.dept-category-shortcuts>button{flex:1;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;min-width:78px;border:0;background:transparent;color:var(--brand-ink);font-size:12px;padding:8px 0 12px;cursor:pointer;position:relative}.dept-category-shortcuts>button.selected{color:var(--brand-accent-ink)}.dept-category-shortcuts>button.selected:after{position:absolute;content:'';bottom:0;left:36%;right:36%;height:2px;background:var(--brand-accent);color:var(--brand-paper)}.dept-category-shortcuts :deep(.category-thumbnail){width:64px;height:58px;transition:transform .25s}.dept-all-symbol{height:58px;display:grid;place-items:center;font-size:32px;font-weight:300}.dept-category-shortcuts>button:hover :deep(.category-thumbnail){transform:translateY(-3px)}.dept-editorials,.dept-picks,.dept-catalog,.dept-community{max-width:1360px;margin:0 auto;padding-left:32px;padding-right:32px;box-sizing:content-box}.dept-editorials{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px;padding-top:42px;padding-bottom:40px}.dept-feature{display:block;min-width:0;color:inherit;text-decoration:none}.dept-feature-image{height:clamp(210px,21vw,300px);overflow:hidden;background:var(--brand-fill)}.dept-feature-image img{width:100%;height:100%;object-fit:cover;transition:transform .65s cubic-bezier(.2,.6,.2,1)}.dept-feature-copy{display:flex;align-items:center;justify-content:space-between;gap:25px;padding:20px 0}.dept-feature-copy p{font-size:12px;color:var(--brand-muted);margin:0 0 8px}.dept-feature-copy h2{font-size:22px;font-weight:550;letter-spacing:-.6px;margin:0 0 6px}.dept-feature-copy h2+p{line-height:1.7;max-width:440px;margin:10px 0 0}.dept-section-heading{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:0 0 24px}.dept-section-heading>div:first-child{display:flex;align-items:baseline;gap:16px}.dept-section-heading h2{font-size:25px;font-weight:550;letter-spacing:-.4px;margin:0}.dept-section-heading a{font-size:12px;color:var(--brand-ink);text-decoration:none;border-bottom:0;padding-bottom:5px}.dept-item-count{font-size:12px;color:var(--brand-muted)}.dept-picks{padding-top:30px;padding-bottom:38px}.dept-picks-rail{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:20px}.dept-catalog{padding-top:28px;padding-bottom:40px;scroll-margin-top:calc(var(--web-header-height,132px) + 12px)}.dept-catalog-grid{display:grid;grid-template-columns:repeat(var(--catalog-columns,6),minmax(0,1fr));gap:var(--catalog-row-gap,22px) var(--catalog-column-gap,16px);align-items:start}.dept-empty{min-height:150px;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:20px;padding:28px;background:var(--brand-canvas)}.dept-empty h3{font-size:18px;font-weight:450;margin:0}.dept-empty p{font-size:13px;line-height:1.7;color:var(--brand-muted)}.dept-empty .el-button{min-height:42px;padding:0 22px;border-radius:0;border:1px solid var(--brand-line) !important}.dept-more{display:flex;justify-content:center;margin-top:38px}.dept-more .el-button{width:180px;height:42px;border-radius:0}.dept-community{padding-top:20px;padding-bottom:70px}
@media(min-width:1600px){.dept-editorials,.dept-picks,.dept-catalog,.dept-community{max-width:1440px}.dept-category-shortcuts{max-width:none}}
@media(max-width:1200px){.dept-catalog-grid{grid-template-columns:repeat(var(--catalog-columns,6),minmax(0,1fr))}.dept-picks-rail{grid-template-columns:repeat(4,minmax(0,1fr))}.dept-picks-rail>:nth-child(n+5){display:none}.dept-category-shortcuts{gap:0}.dept-category-shortcuts>button{min-width:80px}.dept-hero-copy{bottom:100px}.dept-hero-copy h1{font-size:44px}.dept-category-shortcuts :deep(.category-thumbnail){width:54px}}
@media(prefers-reduced-motion:reduce){.department-home>:not(.market-opening,.campus-guide),.department-home>:not(.market-opening,.campus-guide) :deep(*){transition:none!important;animation:none!important;scroll-behavior:auto!important}}

.dept-editorials{grid-template-columns:1.12fr .88fr;gap:0 48px;padding-top:50px;padding-bottom:44px}.dept-editorial-heading{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;margin-bottom:30px}.dept-editorial-heading h2{font-size:27px;font-weight:550;letter-spacing:-.5px;margin:0}.dept-editorial-heading>a{font-size:12px;color:inherit;text-decoration:none;border-bottom:0;padding-bottom:5px}.dept-feature:nth-of-type(2){padding-top:64px}.dept-feature-image{height:420px}.dept-feature:nth-of-type(2) .dept-feature-image{height:490px}.dept-feature-copy{padding:24px 0 0}.dept-feature-copy h2{font-size:28px;font-weight:500}.dept-feature-copy p{font-size:13px;color:var(--brand-muted)}.dept-stories{margin:30px 0 56px;display:grid;grid-template-columns:1.05fr .95fr;background:var(--brand-fill);min-height:560px}.dept-story-image{position:relative;min-height:560px;overflow:hidden}.dept-story-image img{position:absolute;width:100%;height:100%;object-fit:cover;object-position:50% 55%}.dept-story-copy{padding:70px clamp(42px,6vw,110px);display:flex;flex-direction:column;align-items:flex-start;justify-content:center}.dept-story-copy>p:first-child{font-size:12px;letter-spacing:1px;color:var(--brand-muted);margin:0 0 25px}.dept-story-copy h2{font-size:clamp(36px,3.8vw,58px);font-weight:500;line-height:1.22;white-space:pre-line;letter-spacing:-1px;margin:0;color:var(--brand-ink) !important}.dept-story-copy .dept-story-description{font-size:15px;line-height:1.9;color:var(--brand-muted);max-width:360px;margin:24px 0 0}.dept-story-copy>a{display:flex;gap:46px;align-items:center;background:var(--brand-paper);color:var(--brand-ink);text-decoration:none;font-size:13px;padding:18px 22px;margin-top:32px;border:1px solid var(--brand-line) !important}.dept-service{max-width:1360px;margin:0 auto 70px;display:grid;grid-template-columns:.7fr 1.3fr;min-height:380px;background:var(--home-content-tint)}.dept-service-art{overflow:hidden;position:relative;min-height:380px}.dept-service-art img{position:absolute;width:100%;height:100%;object-fit:cover}.dept-service-copy{padding:44px clamp(38px,5vw,80px);display:flex;flex-direction:column;justify-content:center}.dept-service-copy>p:first-child{font-size:11px;letter-spacing:1px;color:var(--brand-muted);margin:0 0 16px}.dept-service h2{font-size:32px;font-weight:500;letter-spacing:-.5px;white-space:pre-line;margin:0 0 16px}.dept-service-copy>p{font-size:14px;color:var(--brand-muted);line-height:1.8;margin:0}.dept-service nav{margin-top:26px;display:flex;flex-direction:column}.dept-service nav>a{display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--brand-line);padding:16px 0;font-size:13px;color:var(--brand-ink);text-decoration:none}.department-home a:focus-visible,.department-home button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}@media(min-width:1600px){.dept-service{max-width:1440px}}@media(max-width:1200px){.dept-editorials{gap:0 30px}.dept-feature-image{height:340px}.dept-feature:nth-of-type(2) .dept-feature-image{height:410px}.dept-stories,.dept-story-image{min-height:500px}.dept-story-copy{padding:48px 38px}.dept-service{margin-left:32px;margin-right:32px}}

/* Keep the entire movie frame inside the first viewport rather than cropping it into a banner. */
.dept-hero.has-movie{height:clamp(380px,36vw,520px);min-height:380px;background:var(--brand-ink);color:var(--brand-paper)}.dept-hero.has-movie .dept-hero-image{object-fit:cover;background:var(--brand-ink);color:var(--brand-paper)}
/* Promotional images use the same visible hover interaction as the editorial cards:
   the frame grows slightly and the image itself zooms inside it. Keep this rule
   independent of the browser's hover media query so embedded desktop browsers
   trigger it consistently. */
.dept-feature-image,.dept-story-image,.dept-service-art{position:relative;z-index:0;transform-origin:center;transition:transform .45s cubic-bezier(.2,.65,.2,1);will-change:transform}
.dept-feature-image img,.dept-story-image img,.dept-service-art img{transform:scale(1);transition:transform .55s cubic-bezier(.2,.6,.2,1);will-change:transform}
.dept-feature-image:hover,.dept-feature-image:focus-within,.dept-story-image:hover,.dept-story-image:focus-within,.dept-service-art:hover,.dept-service-art:focus-within{z-index:2;transform:scale(1.025)}
.dept-feature-image:hover img,.dept-feature-image:focus-within img,.dept-story-image:hover img,.dept-story-image:focus-within img,.dept-service-art:hover img,.dept-service-art:focus-within img{transform:scale(1.07)}
@media(prefers-reduced-motion:reduce){.dept-feature-image,.dept-feature-image img,.dept-story-image,.dept-story-image img,.dept-service-art,.dept-service-art img{transition:none!important}}
.dept-all-symbol{color:currentColor;line-height:1}

/* Compact product tiles: one density and interaction treatment across breakpoints. */
.department-home{--catalog-columns:6;--catalog-row-gap:22px;--catalog-column-gap:16px;--catalog-padding:24px 28px 28px}
html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact){height:auto!important;min-height:0!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;transform:none!important;transition:none!important;overflow:visible}
html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact .goods-photo-wrap){height:0!important;padding-bottom:100%!important;border:0!important;border-radius:4px!important;overflow:hidden}
html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact .goods-photo){border-radius:0!important}
html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact .goods-copy){display:flex!important;flex-direction:column;gap:0!important;height:auto!important;min-height:0!important;padding:8px 0 0!important}
html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact .goods-name){height:auto!important;min-height:24px!important;max-height:48px!important;margin:0!important;color:var(--brand-ink)!important;font-size:16px!important;font-weight:550!important;line-height:24px!important;letter-spacing:0!important;-webkit-line-clamp:2}
html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact .goods-price-row){min-height:30px!important;height:auto!important;margin:6px 0 0!important;gap:4px}
html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact .goods-price){color:var(--brand-ink)!important;font-size:23px!important;font-weight:650!important;line-height:30px!important;letter-spacing:0!important}
html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact .price-symbol){font-size:14px!important;font-weight:500!important}
html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact .goods-seller),html.campus-web .department-home>.dept-catalog :deep(.goods-card.is-compact .goods-tags){display:none!important}
@media(min-width:1600px){.department-home{--catalog-columns:7}}
@media(max-width:1199px){.department-home{--catalog-columns:5}}
@media(max-width:1023px){.department-home{--catalog-columns:4}}
@media(max-width:767px){
 .department-home{--catalog-columns:2;--catalog-row-gap:20px;--catalog-column-gap:12px;--catalog-padding:20px 14px 22px}
}
.dept-catalog .dept-section-heading{gap:12px 18px}
.dept-catalog-title{min-width:0;flex-wrap:wrap;gap:4px 12px!important}
.dept-catalog-tools{display:flex;align-items:center;flex:0 0 auto;gap:8px}
.dept-sort{display:flex;align-items:center;gap:2px;padding:3px;border:1px solid var(--brand-line);border-radius:12px;background:var(--brand-canvas)}
.dept-catalog-tools button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:38px;margin:0;padding:0 12px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--brand-ink);font-size:14px;font-weight:600;line-height:1.3;white-space:nowrap;cursor:pointer}
.dept-catalog-tools button::after{border:0}
.dept-catalog-tools .is-selected{background:var(--brand-paper);border-color:var(--brand-line);color:var(--brand-accent-ink)}
.dept-catalog-tools .dept-filter{min-height:46px;border-color:var(--brand-line);border-radius:12px;background:var(--brand-paper)}
.dept-catalog-tools .is-filtered{border-color:var(--brand-accent-line);background:var(--brand-accent-soft);color:var(--brand-accent-ink)}
.dept-catalog-tools .el-icon{font-size:14px}
@media(hover:hover){.dept-catalog-tools button:hover{color:var(--brand-accent-ink)}}
@media(max-width:767px){.dept-catalog-tools button{min-height:44px;padding-inline:10px}.dept-catalog-tools .dept-filter{min-height:46px}}

.dept-community .dept-section-heading{gap:12px 18px}
.dept-community .dept-community-link{display:inline-flex;align-items:center;justify-content:center;gap:8px;flex:none;min-height:44px;padding:0 14px;box-sizing:border-box;border:1px solid var(--brand-line);border-radius:999px;background:var(--brand-paper);color:var(--brand-ink);font-size:14px;font-weight:650;text-decoration:none;white-space:nowrap}
.dept-community-link .el-icon{font-size:15px}
.dept-community-grid{display:grid;grid-template-columns:repeat(var(--community-columns),minmax(0,1fr));gap:16px}
.dept-community-card{display:flex;flex-direction:column;min-width:0;overflow:hidden;border:1px solid var(--brand-line);border-radius:16px;background:var(--brand-paper);color:var(--brand-ink);text-decoration:none}
.dept-community-photo{position:relative;aspect-ratio:16/10;overflow:hidden;background:var(--brand-fill)}
.dept-community-photo :is(img,video){display:block;width:100%;height:100%;object-fit:cover}
.dept-community-copy{display:flex;align-items:center;padding:18px}
.dept-community-copy h3{margin:0;font-size:17px;font-weight:650;line-height:1.5;overflow-wrap:anywhere}
@media(min-width:768px){
 .dept-community-grid.is-single .dept-community-card{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
 .dept-community-grid.is-single .dept-community-photo{aspect-ratio:16/9;max-height:300px}
 .dept-community-grid.is-single .dept-community-copy{padding:24px clamp(24px,4vw,54px)}
 .dept-community-grid.is-single h3{font-size:clamp(20px,2.4vw,30px)}
}
@media(hover:hover){.dept-community .dept-community-link:hover,.dept-community-card:hover .dept-community-copy{color:var(--brand-accent-ink)}}

/* Match the adjacent Campus Guide masthead. The poster keeps its own scroll crop. */
.campus-films{
 order:6;position:relative;width:93.75%;margin:0 auto 4.6vw;box-sizing:border-box;
 color:var(--brand-ink);font-family:var(--reference-body);
}
.films-heading{display:flex;justify-content:space-between;align-items:end;margin:0 0 1.8vw}
.films-heading h2{margin:0;color:var(--brand-accent);font:500 clamp(14px,1vw,18px)/1.5 var(--reference-body)}
.films-heading h2 span{
 display:block;margin-bottom:.38em;font:400 clamp(36px,4.167vw,90px)/1 Forum,serif;letter-spacing:-.035em;
}
.campus-films .dept-community-link{
 display:inline-flex;align-items:center;min-height:42px;color:inherit;text-decoration:none;
 font:500 clamp(14px,1vw,18px)/1.5 var(--reference-body);
}
.campus-films .dept-community-grid{gap:2vw}
.campus-films .dept-community-card{border:0;border-radius:0;background:transparent}
.campus-films .dept-community-photo{width:100%;aspect-ratio:16/9;isolation:isolate}
.campus-films .dept-community-photo :is(img,video){pointer-events:none}
.campus-films .dept-community-copy{padding:1.1em 0 0}
.campus-films h3{font:500 clamp(18px,1.5vw,32px)/1.5 var(--reference-body)}
.film-play{
 position:absolute;inset:0;margin:auto;display:grid;place-items:center;
 width:clamp(54px,4.6vw,88px);height:clamp(54px,4.6vw,88px);
 border:1px solid #fffc;border-radius:50%;background:#21191445;backdrop-filter:blur(8px);color:white;
}
.film-play::before{content:"";width:24%;height:29%;margin-left:6%;background:currentColor;clip-path:polygon(0 0,100% 50%,0 100%)}
.campus-films :is(a:hover,a:focus-visible){color:var(--brand-accent)}
.campus-films a:is(:hover,:focus-visible) .film-play{color:var(--brand-accent);background:white}
html[data-photo-motion="on"] .campus-films .film-play{transition:background .3s,color .3s,transform .45s cubic-bezier(.165,.84,.44,1)}
html[data-photo-motion="on"] .campus-films a:is(:hover,:focus-visible) .film-play{transform:scale(1.1)}
@media(min-width:900px){
 .solo-film{
  display:flex;flex-direction:column;align-items:flex-start;justify-content:center;
  min-height:31.5vw;padding:2vw 63% 2vw 0;gap:clamp(24px,3vw,68px);
 }
 .solo-film .films-heading{display:contents}
 .solo-film .dept-community-link{order:1}
 .solo-film .dept-community-grid.is-single{display:block;width:100%}
 .solo-film .dept-community-grid.is-single .dept-community-card{display:block;overflow:visible}
 .solo-film .dept-community-grid.is-single .dept-community-photo{
  position:absolute;right:0;top:0;width:60%;height:100%;max-height:none;
 }
 .solo-film .dept-community-grid.is-single .dept-community-copy{padding:0}
 .solo-film .dept-community-grid.is-single h3{
  font:500 clamp(24px,2.35vw,56px)/1.5 var(--reference-body);letter-spacing:.025em;text-wrap:balance;
 }
 .solo-film h3 span{display:block}
 .solo-film a:focus-visible .dept-community-photo{outline:2px solid var(--brand-accent);outline-offset:4px}
}
@media(max-width:899px){
 .campus-films{margin-bottom:48px}
 .campus-films .films-heading{margin-bottom:20px}
 .campus-films .dept-community-grid{grid-template-columns:1fr;gap:28px}
 .campus-films .dept-community-grid .dept-community-card{display:flex}
 .campus-films .dept-community-grid .dept-community-photo{max-height:none}
 .campus-films .dept-community-grid .dept-community-copy{padding:14px 0 0}
 .solo-film h3 span+span::before{content:"｜"}
}
</style>


