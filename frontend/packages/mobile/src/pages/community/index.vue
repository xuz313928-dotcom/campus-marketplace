<template>
 <view class="page community-page">
  <PageHeader title="校园动态"/>
  <view class="community-cover-stage">
   <view class="community-hero" v-scroll-reveal="{key:'campus-life-hero',kind:'image',intro:true}">
    <image class="community-hero-image" :src="media(campusImage)" mode="aspectFill"/>
    <view class="community-hero-shade"/>
    <view class="community-hero-copy">

     <view class="community-hero-title" role="heading" aria-level="2"><text>校园生活，</text><text>不止一面。</text></view>

     <view class="community-hero-actions"><button class="community-button is-light" role="button" tabindex="0" @click="scrollFeed" @keydown.enter.space.prevent="scrollFeed">浏览动态</button></view>
    </view>

   </view>
  </view>
  <view id="community-feed" class="community-feed">
   <view class="community-feed-heading" :class="{'has-mobile-search':!webPortal&&mode==='all'}">
    <text v-if="webPortal" v-scroll-reveal="{key:'community-feed-title',replay:true}" role="heading" aria-level="2">校园动态</text>
    <button v-if="!webPortal&&mode==='all'&&!searchOpen" class="mobile-feed-search" role="button" aria-label="搜索校园动态" @click="toggleSearch">
     <uni-icons type="search" size="20" color="currentColor"/><text>搜索校园动态</text>
    </button>
    <view v-if="!webPortal&&mode==='all'&&searchOpen" class="forum-search">
     <uni-search-bar v-model="keyword" :focus="searchOpen" placeholder="搜索校园动态" :radius="8" bg-color="var(--brand-fill)" cancel-button="always" cancel-text="取消" @confirm="searchFeed" @cancel="closeSearch" @clear="searchFeed({value:''})"/>
    </view>
    <button v-if="!webPortal" class="community-quick-publish" role="button" aria-label="发布校园动态" @click="publish()">
     <uni-icons type="plusempty" size="22" color="currentColor"/>
    </button>
    <view class="community-navigation" role="navigation" aria-label="动态分类">
     <button v-for="tab in tabs" :key="tab.value" role="button" tabindex="0" :class="{'is-active':mode===tab.value}" :aria-pressed="mode===tab.value" @click="changeMode(tab.value)" @keydown.enter.prevent="changeMode(tab.value)">{{tab.label}}</button>
    </view>
    <button v-if="!webPortal&&canFilterMedia" class="mobile-feed-filter" role="button" :class="{'is-active':mediaFilter!=='all'}" :aria-label="'筛选动态，当前'+mediaFilters.find(item=>item.value===mediaFilter).label" @click="openMediaFilters">
     <uni-icons type="settings" size="19" color="currentColor"/>
     <text v-if="mediaFilter!=='all'">{{mediaFilters.find(item=>item.value===mediaFilter).label}}</text>
    </button>
   </view>
   <view v-if="webPortal" class="forum-toolbar"><view class="forum-media-filters" role="group" aria-label="动态类型"><button v-for="filter in mediaFilters" :key="filter.value" role="button" tabindex="0" :class="{'is-active':mediaFilter===filter.value}" :aria-pressed="mediaFilter===filter.value" @click="changeMedia(filter.value)" @keydown.enter.prevent="changeMedia(filter.value)">{{filter.label}}</button></view><view class="forum-tools"><button v-if="mode==='all'" role="button" tabindex="0" aria-label="搜索动态" :aria-expanded="searchOpen" @click="toggleSearch" @keydown.enter.prevent="toggleSearch"><uni-icons type="search" size="22" color="var(--brand-ink)"/></button><button role="button" tabindex="0" aria-label="刷新动态" :disabled="loading" @click="load(true)" @keydown.enter.prevent="load(true)"><uni-icons type="refreshempty" size="22" color="var(--brand-muted)"/></button><button class="forum-publish" role="button" tabindex="0" @click="publish()" @keydown.enter.prevent="publish()">发布动态</button></view></view>
   <view v-if="webPortal&&mode==='all'&&!searchOpen" class="community-topic-links" role="group" aria-label="校园话题"><button v-for="topic in topics" :key="topic" role="button" tabindex="0" :class="{'is-active':appliedKeyword===topic}" :aria-pressed="appliedKeyword===topic" @click="exploreTopic(topic)" @keydown.enter.prevent="exploreTopic(topic)"><text>#</text>{{topic}}</button></view>
    <view v-if="webPortal&&mode==='all'&&searchOpen" class="forum-search">
     <uni-search-bar v-model="keyword" :focus="searchOpen" placeholder="搜索校园动态" :radius="8" bg-color="var(--brand-fill)" cancel-button="always" cancel-text="取消" @confirm="searchFeed" @cancel="closeSearch" @clear="searchFeed({value:''})"/>
    </view>
   <view v-if="appliedKeyword" class="forum-search-summary"><text>“{{appliedKeyword}}” 的相关动态</text><button role="button" tabindex="0" @click="closeSearch" @keydown.enter.prevent="closeSearch">清除搜索</button></view>
   <StatePanel v-if="mode!=='all'&&!auth.accessToken" title="登录后查看你的动态" icon="person" action-text="去登录" @action="go('/pages/auth/index')"/>
   <StatePanel v-else-if="error" state="error" title="动态加载失败" :description="error" action-text="重新加载" @action="load(true)"/>
   <StatePanel v-else-if="loading&&!items.length" state="loading" title="正在发现校园动态"/>
   <view v-else-if="!filteredItems.length" class="forum-empty"><view><text class="forum-empty-title">{{mediaEmptyTitle}}</text></view><button v-if="hasMore" :disabled="loading" class="community-button is-dark" role="button" tabindex="0" @click="load(false)" @keydown.enter.prevent="load(false)">继续发现</button><button v-else-if="mode==='collected'||appliedKeyword" class="community-button is-dark" role="button" tabindex="0" @click="appliedKeyword?closeSearch():changeMode('all')" @keydown.enter.prevent="appliedKeyword?closeSearch():changeMode('all')">{{appliedKeyword?'清除搜索':'发现动态'}}</button><button v-else class="community-button is-dark" role="button" tabindex="0" @click="publish(mediaFilter==='video'?'video':'image')" @keydown.enter.prevent="publish(mediaFilter==='video'?'video':'image')">发布{{mediaFilter==='video'?'视频':'动态'}}</button></view>
   <view v-else-if="webPortal" class="community-post-grid"><CommunityPostCard :reveal-key="'community-post:'+post.id" v-for="post in filteredItems" :key="post.id" :post="post" :mine="mode==='mine'" @open="openPost"/></view>
   <view v-else class="mobile-post-stream">
    <view v-for="(column,index) in mobileColumns" :key="index" class="mobile-post-column">
     <CommunityPostCard v-for="post in column" :key="post.id" :post="post" :mine="mode==='mine'" mobile @open="openPost"/>
    </view>
   </view>
   <view v-if="filteredItems.length&&(hasMore||loading||loadMoreError)" class="forum-load-more"><text v-if="loadMoreError">{{loadMoreError}}</text><button role="button" tabindex="0" :disabled="loading" @click="load(false)" @keydown.enter.prevent="load(false)">{{loading?'加载中…':loadMoreError?'重新加载':'发现更多'}}</button></view>
  </view>
 </view>
</template>
<script setup>
import PageHeader from '../../components/PageHeader.vue';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import {sitePresentation,loadSitePresentation} from '../../lib/site-presentation';
import {campaignsAt} from '../../lib/campaign.mjs';
import campusArtwork from '../../web/assets/campus-campaign.webp';
import CommunityPostCard from '../../components/CommunityPostCard.vue';
import {consumeTabContext} from '../../lib/tab-context.mjs';
import {consumeCommunityMode,consumeCommunityUpdate} from '../../lib/community.mjs';
import { syncDesktopFilters,listenDesktopTabOptions } from '../../lib/desktop-context.mjs';
import { ref,computed,watch } from 'vue';
import { onLoad,onShow,onHide,onUnload,onReachBottom,onPullDownRefresh } from '@dcloudio/uni-app';
import { auth,request,query,go,media,requireAuth,notify,time } from '../../lib/api';
import StatePanel from '../../components/StatePanel.vue';

// Promotional composition follows the existing Depop-inspired public storefront.
const tabs=[{value:'all',label:'推荐',icon:'fire'},{value:'collected',label:'收藏',icon:'star'},{value:'mine',label:'我的',icon:'person'}];
const mode=ref('all'),keyword=ref(''),items=ref([]),loading=ref(false),error=ref(''),page=ref(0),hasMore=ref(false),searchOpen=ref(false),appliedKeyword=ref(''),loadMoreError=ref('');
let revision=0,active=false,appliedFeed=null,returningFromPost=false,stopDesktopOptions=()=>{};
const feedAccount=()=>JSON.stringify([auth.user?.id??'',auth.user?.campusId??'',!!auth.accessToken]);
function publish(type=''){ 
 if(!active||!requireAuth())return;
 go('/pages/community/publish'+(['image','video'].includes(type)?'?type='+type:''));
}
function openPost(post){if(!active)return;if(mode.value==='collected'&&post.status!=='APPROVED'&&String(post.authorId)!==String(auth.user?.id)){notify('这条动态暂不可用');return;}returningFromPost=true;go('/pages/community/detail?id='+post.id+(post.videoUrl?'&autoplay=1':''));}
function toggleSearch(){if(!active||mode.value!=='all')return;searchOpen.value=!searchOpen.value;}
function closeSearch(){if(!active||mode.value!=='all')return;searchOpen.value=false;keyword.value='';uni.hideKeyboard?.();return load(true);}
function changeMode(value){if(!active||!tabs.some(tab=>tab.value===value)||mode.value===value)return;mediaFilter.value='all';mode.value=value;syncDesktopFilters('/pages/community/index',{mine:value==='mine'?'1':null,collected:value==='collected'?'1':null});keyword.value='';appliedKeyword.value='';searchOpen.value=false;uni.hideKeyboard?.();return load(true);}
function searchFeed(event){if(!active||mode.value!=='all')return;if(typeof event?.value==='string')keyword.value=event.value;uni.hideKeyboard?.();return load(true);}
async function load(reset=true){
 if(!active||loading.value&&!reset||!reset&&(!appliedFeed||!hasMore.value))return;
 const snapshot=reset?{mode:mode.value,keyword:mode.value==='all'?keyword.value.trim():'',userId:auth.user?.id}:appliedFeed;
 const account=feedAccount(),version=++revision;
 const current=()=>active&&version===revision&&account===feedAccount();
 loading.value=true;error.value='';loadMoreError.value='';
 if(reset){returningFromPost=false;items.value=[];page.value=0;hasMore.value=false;appliedFeed=snapshot;appliedKeyword.value=snapshot.keyword;}
 if(snapshot.mode!=='all'&&!auth.accessToken){loading.value=false;return;}
 if(snapshot.mode==='mine'&&!snapshot.userId){error.value='账号信息暂不可用，请重新登录';loading.value=false;return;}
 const nextPage=page.value,path=snapshot.mode==='mine'?'/posts/user/'+encodeURIComponent(snapshot.userId):snapshot.mode==='collected'?'/posts/my-collects':'/posts';
 try{
  const result=await request(path+query({page:nextPage,size:20,...(snapshot.mode==='all'&&snapshot.keyword?{keyword:snapshot.keyword}:{})}));
  if(!current())return;
  if(!Array.isArray(result?.content))throw new Error('动态数据未完整返回');
  // A withdrawn collected post must not expose its former author's draft in the feed.
  const content=result.content.filter(post=>snapshot.mode!=='collected'||post.status==='APPROVED'||String(post.authorId)===String(snapshot.userId));
  const known=new Set(items.value.map(item=>String(item.id)));
  items.value=[...items.value,...content.filter(post=>{const key=String(post.id);if(known.has(key))return false;known.add(key);return true;})];
  page.value=nextPage+1;hasMore.value=result.last===false;
 }catch(e){if(current()){if(reset)error.value=e.message;else loadMoreError.value=e.message;}}finally{if(current())loading.value=false;}
}
watch(feedAccount,()=>{returningFromPost=false;revision++;appliedFeed=null;items.value=[];hasMore.value=false;loading.value=false;error.value='';loadMoreError.value='';page.value=0;},{flush:'sync'});
function leave(){active=false;revision++;loading.value=false;uni.stopPullDownRefresh?.();}
onLoad(options=>{if(options.mine==='1')mode.value='mine';else if(options.collected==='1')mode.value='collected';stopDesktopOptions=listenDesktopTabOptions('/pages/community/index',options=>{const next=options.mine==='1'?'mine':options.collected==='1'?'collected':'all';if(active)changeMode(next);else mode.value=next;});});
onShow(()=>{
 active=true;void loadSitePresentation();
 const options=consumeTabContext('/pages/community/index'),pending=consumeCommunityMode(),updated=consumeCommunityUpdate(auth.accessToken?auth.user?.id:'');
 const returning=returningFromPost;returningFromPost=false;
 if(options)mode.value=options.mine==='1'?'mine':options.collected==='1'?'collected':'all';else if(pending)mode.value=pending;
 if(returning&&!options&&!pending&&appliedFeed?.mode===mode.value&&page.value>0&&!error.value){
  if(updated){const remove=updated.deleted||mode.value==='collected'&&!updated.isCollected;items.value=remove?items.value.filter(post=>String(post.id)!==String(updated.id)):items.value.map(post=>String(post.id)===String(updated.id)?{...post,...updated}:post);}
  return;
 }
 return load(true);
});
onReachBottom(()=>{if(hasMore.value&&!loadMoreError.value)return load(false);});
onPullDownRefresh(async()=>{try{await load(true);}finally{uni.stopPullDownRefresh?.();}});
onHide(leave);onUnload(()=>{leave();stopDesktopOptions();});

const mediaFilter=ref('all');
const canFilterMedia=computed(()=>mode.value==='all'||!!auth.accessToken);
const mediaFilters=[{value:'all',label:'全部'},{value:'image',label:'图文'},{value:'video',label:'视频'},{value:'goods',label:'好物'}];
const topics=['校园日常','使用体验','闲置求购'];
const filteredItems=computed(()=>items.value.filter(post=>mediaFilter.value==='all'||mediaFilter.value==='video'&&!!post.videoUrl||mediaFilter.value==='image'&&!post.videoUrl||mediaFilter.value==='goods'&&!!post.goodsId));
const mobileColumns=computed(()=>{
 const columns=[[],[]];
 filteredItems.value.forEach((post,index)=>columns[index%2].push(post));
 return columns;
});
const mediaEmptyTitle=computed(()=>appliedKeyword.value?'没有找到相关动态':mode.value==='collected'?'收藏你喜欢的校园瞬间':mode.value==='mine'?'你的分享，从这里开始':mediaFilter.value==='video'?'还没有视频动态':mediaFilter.value==='goods'?'来聊聊你的校园好物':'分享你的第一条动态');
const campusImage=computed(()=>campaignsAt(sitePresentation.banners,'COMMUNITY')[0]?.imageUrl||campusArtwork);
function scrollFeed(){
 if(!active)return;
 // #ifdef H5
 if(typeof window!=='undefined'&&typeof document!=='undefined'){
  const target=document.getElementById('community-feed');
  if(target){const header=document.querySelector('.web-header');window.scrollTo({top:Math.max(0,window.scrollY+target.getBoundingClientRect().top-(header?.getBoundingClientRect().height||44)-16),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return;}
 }
 // #endif
 uni.pageScrollTo({selector:'#community-feed',duration:240});
}
function exploreTopic(topic){const result=browseTopic(topic);scrollFeed();return result;}
function openMediaFilters(){
 if(!active||!canFilterMedia.value)return;
 const version=revision;
 uni.hideKeyboard?.();
 uni.showActionSheet({
  title:'动态类型',
  itemList:mediaFilters.map(item=>(mediaFilter.value===item.value?'✓ ':'')+item.label),
  success:({tapIndex})=>{
   if(active&&version===revision)changeMedia(mediaFilters[tapIndex]?.value);
  }
 });
}
function changeMedia(value){if(!active||!mediaFilters.some(item=>item.value===value))return;mediaFilter.value=value;}
function browseTopic(topic){if(!active)return;if(mode.value!=='all'){mode.value='all';syncDesktopFilters('/pages/community/index',{mine:null,collected:null});}mediaFilter.value='all';searchOpen.value=true;return searchFeed({value:topic});}

</script>
<style scoped>
.community-page{width:100%;max-width:none;min-height:0;margin:0;padding:0;background:var(--brand-paper);color:var(--brand-ink)}.community-page button{cursor:pointer}.community-page button::after{display:none}.community-page button:focus-visible{outline:2px solid currentColor;outline-offset:5px}
.community-hero{position:relative;isolation:isolate;height:clamp(560px,47vw,720px);overflow:hidden;background:var(--brand-ink);color:var(--brand-paper)}.community-hero-image,.community-hero-shade{position:absolute;inset:0;width:100%;height:100%}.community-hero-image{z-index:-2}.community-hero-image :deep(img){object-position:center 63%!important}.community-hero-shade{z-index:-1;background:linear-gradient(90deg,rgba(0,0,0,.67),rgba(0,0,0,.2) 62%,rgba(0,0,0,.06))}.community-hero-copy{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;width:min(1320px,calc(100% - 96px));height:100%;margin:0 auto;padding:46px 0 64px;box-sizing:border-box}.community-hero-title{display:block;margin-top:24px;font-size:clamp(68px,6.7vw,104px);font-weight:800;line-height:1.12;letter-spacing:-.065em}.community-hero-title>text{display:block}.community-hero-actions{display:flex;flex-wrap:wrap;align-items:center;gap:14px;margin-top:32px}.community-page .community-button{display:flex;align-items:center;justify-content:center;min-height:50px;margin:0;padding:13px 27px;border:1px solid transparent;border-radius:999px;font-size:16px;font-weight:650;line-height:1.4;transition:transform .2s ease,background-color .2s ease;color:var(--brand-ink)}.community-page .is-light{background:var(--brand-paper);color:var(--brand-ink)}.community-page .is-outline{border-color:rgba(255,255,255,.7);background:transparent;color:var(--brand-paper)}.community-page .is-dark{background:var(--brand-ink);color:var(--brand-paper)}.community-topic-links{display:flex;flex-wrap:wrap;gap:14px 30px}.community-page .community-topic-links button{display:flex;align-items:center;gap:8px;min-height:44px;margin:0;padding:8px 0;background:transparent;color:var(--brand-ink);font-size:18px;font-weight:550;line-height:1.4;transition:transform .2s ease,color .2s ease}.community-topic-links button>text{color:var(--brand-accent-ink);font-weight:700}
.community-feed{width:min(1320px,calc(100% - 96px));margin:0 auto;padding:64px 0 72px;scroll-margin-top:calc(var(--web-header-height,44px) + 24px)}.community-feed-heading{display:flex;align-items:center;justify-content:space-between;gap:28px}.community-feed-heading>text{font-size:clamp(42px,4.4vw,64px);line-height:1.2;font-weight:850;letter-spacing:-.065em}.community-navigation{display:flex;flex-shrink:0;gap:4px;padding:4px;border-radius:999px;background:var(--brand-canvas)}.community-page .community-navigation button{min-height:44px;margin:0;padding:10px 22px;background:transparent;color:var(--brand-muted);border-radius:999px;font-size:17px;font-weight:550;line-height:1.4}.community-page .community-navigation .is-active{background:var(--brand-accent);color:var(--brand-paper);font-weight:700}
.forum-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:64px;margin:26px 0 34px;border-top:2px solid var(--brand-ink)}.forum-media-filters,.forum-tools{display:flex;align-items:center;gap:24px}.community-page .forum-media-filters button{min-height:48px;min-width:44px;margin:0;padding:12px 0;border-radius:0;background:transparent;color:var(--brand-muted);font-size:18px;font-weight:500;line-height:1.4}.community-page .forum-media-filters .is-active{color:var(--brand-accent-ink);font-weight:750}.forum-tools{gap:8px}.community-page .forum-tools button{display:flex;align-items:center;justify-content:center;min-height:44px;width:44px;margin:0;padding:0;background:transparent;border-radius:50%}
.forum-search{margin:0 0 28px}.forum-search :deep(input){font-size:16px}.forum-search-summary{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 24px;font-size:16px;color:var(--brand-muted)}.forum-search-summary>text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.community-page .forum-search-summary button{flex:none;min-height:44px;margin:0;padding:8px 0;background:transparent;color:var(--brand-accent-ink);font-size:16px}
.community-post-grid{display:grid;grid-template-columns:minmax(0,1.24fr) minmax(0,1fr);gap:52px 44px;align-items:start}.community-post-grid>.community-post-card{--post-tile-ratio:4/3}.community-post-grid>.community-post-card:nth-child(3n+2){--post-tile-ratio:1/1;margin-top:72px}.community-post-grid>.community-post-card:nth-child(3n){--post-tile-ratio:21/9;grid-column:1/-1}.community-post-grid>.community-post-card:only-child{--post-tile-ratio:16/9;grid-column:1/-1}
.forum-empty{display:flex;align-items:center;justify-content:space-between;gap:28px;min-height:150px;padding:20px 0;box-sizing:border-box}.forum-empty-title{display:block;font-size:28px;font-weight:650;line-height:1.45;letter-spacing:-.035em}.forum-empty>.community-button{flex:none}.community-page :deep(.state-panel){min-height:200px;margin:0;padding:24px 0;border:0;border-radius:0;background:transparent;box-shadow:none}.forum-load-more{padding:40px 0 0;text-align:center}.forum-load-more>text{display:block;margin-bottom:12px;color:var(--brand-danger);font-size:16px}.community-page .forum-load-more button{min-height:48px;margin:0 auto;padding:12px 26px;border:1px solid var(--brand-line);border-radius:999px;background:var(--brand-paper);font-size:16px;color:var(--brand-ink)}
@media(max-width:1023px){.community-hero-copy,.community-feed{width:calc(100% - 56px)}.community-hero{height:580px}.community-hero-title{font-size:74px}.community-topic-links{gap:28px}.community-feed{padding:48px 0 56px}.community-post-grid{gap:40px 28px}.community-post-grid>.community-post-card:nth-child(3n+2){margin-top:48px}.community-navigation button{padding:10px 16px}}
@media(max-width:767px){.community-hero{height:500px}.community-hero-copy,.community-feed{width:calc(100% - 40px)}.community-hero-copy{justify-content:flex-end;padding:48px 0 42px}.community-hero-image :deep(img){object-position:57% 57%!important}.community-hero-shade{background:linear-gradient(0deg,rgba(0,0,0,.78),rgba(0,0,0,.25) 70%,rgba(0,0,0,.06))}.community-hero-title{font-size:clamp(42px,10.8vw,70px);line-height:1.13;margin-top:16px}.community-hero-actions{gap:10px;margin-top:24px}.community-page .community-button{min-height:48px;padding:12px 20px;font-size:16px}.community-topic-links{width:100%;justify-content:space-between;gap:4px}.community-page .community-topic-links button{font-size:16px;gap:4px}.community-feed{padding:36px 0 44px}.community-feed-heading{display:block}.community-feed-heading>text{font-size:44px}.community-navigation{display:inline-flex;margin-top:20px}.community-page .community-navigation button{font-size:16px;padding:10px 24px}.forum-toolbar{margin:22px 0 24px;min-height:60px}.forum-media-filters{gap:12px}.community-page .forum-media-filters button{font-size:16px;min-width:44px}.forum-tools{gap:0}.community-page .forum-tools button{width:44px}.community-post-grid{grid-template-columns:1fr;gap:36px}.community-post-grid>.community-post-card,.community-post-grid>.community-post-card:nth-child(3n+2),.community-post-grid>.community-post-card:nth-child(3n),.community-post-grid>.community-post-card:only-child{--post-tile-ratio:4/3;margin-top:0;grid-column:auto}.community-post-grid>.community-post-card:nth-child(3n+2){--post-tile-ratio:1/1}.forum-empty{flex-direction:column;align-items:flex-start;gap:20px;padding:10px 0;min-height:0}.forum-empty-title{font-size:25px}.forum-search-summary{font-size:16px}}
@media(max-width:359px){.community-hero-copy,.community-feed{width:calc(100% - 32px)}.community-hero-title{font-size:40px}.community-page .community-button{padding:12px 16px}.forum-media-filters{gap:6px}.forum-tools button{min-width:36px;width:36px!important}.community-topic-links{flex-wrap:wrap;gap:0 16px}}
@media(hover:hover){.community-page .community-button:hover{transform:translateY(-2px)}.community-page .is-light:hover{background:var(--brand-accent-soft)}.community-page .is-outline:hover{background:rgba(255,255,255,.12)}.community-page .is-dark:hover{background:var(--brand-accent-ink)}.community-page .community-topic-links button:hover{color:var(--brand-accent-ink);transform:translateY(-2px)}.community-page .forum-media-filters button:hover{color:var(--brand-accent-ink)}.community-page .forum-tools button:hover{background:var(--brand-accent-soft)}}
@media(prefers-reduced-motion:reduce){.community-page button{transition:none!important}.community-page .community-button:hover,.community-page .community-topic-links button:hover{transform:none}}
.community-feed .forum-tools .forum-publish{width:auto;min-height:44px;padding:8px 14px;background:var(--brand-accent);color:var(--brand-paper);border-radius:999px;font-size:14px;white-space:nowrap}
.community-feed .community-topic-links{display:flex;justify-content:flex-start;flex-wrap:wrap;gap:4px 12px;margin:-10px 0 16px}
.community-feed .community-topic-links button{min-height:40px;padding:6px 4px;color:var(--brand-muted);font-size:14px}
.community-feed .community-topic-links button.is-active{color:var(--brand-accent-ink)}
@media(max-width:480px){.community-feed .forum-toolbar{flex-wrap:wrap;gap:6px}.community-feed .forum-tools{margin-left:auto}.community-feed .community-topic-links{margin:0 0 14px}}
</style>
