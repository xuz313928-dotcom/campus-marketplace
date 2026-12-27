<template>
  <WebStartup v-if="startupOpen" ref="startup" :mode="startupOpen" :logo="media(sitePresentation.branding.logoUrl)" :site-name="sitePresentation.branding.siteName" @reveal="releaseStartup" @complete="completeStartup"/>
  <div v-if="routePending" class="web-route-pending" role="status"><span class="web-sr-only">正在打开页面</span></div>
  <a class="web-skip-link" href="#app" @click.prevent="focusContent">跳到主要内容</a>
  <header @keydown.esc="searchOpen=false" class="web-header" :class="{'web-header--brand':experience==='auth'}">
    <div class="web-utility"><div><span>同学之间的闲置集市</span><nav aria-label="网站服务"><a href="#/pages/community/index" @click.prevent="navigate('/pages/community/index')">校园动态</a><a href="#/pages/credit/index" @click.prevent="navigate('/pages/credit/index',true)">我的信用</a><a href="#/pages/assistant/index" @click.prevent="navigate('/pages/assistant/index')">帮助与客服</a></nav></div></div>
    <div class="web-header-main">
      <a class="web-brand" href="#/" @click.prevent="navigate('/pages/home/index')" aria-label="校园集市首页">
        <img class="web-brand-logo" :src="media(sitePresentation.branding.logoUrl)" :alt="sitePresentation.branding.siteName" @error="$event.target.src='/static/branding/campus.svg'"/>
        <span class="web-brand-copy"><span class="web-brand-en" aria-hidden="true">Campus Market</span><span class="web-brand-cn">{{sitePresentation.branding.siteName}}</span></span>
      </a>
      <component :is="'form'" id="campus-search-form" class="web-search" :class="{'is-open':searchOpen}" role="search" autocomplete="off" @submit.prevent="search">
        <ElInput id="campus-product-search" v-model="keyword" name="q" type="search" autocomplete="off" maxlength="100" clearable placeholder="搜索商品、品牌、型号" aria-label="搜索校园闲置" :prefix-icon="Search"/>
        <ElButton class="web-search-submit" native-type="submit">搜索</ElButton>
        <ElButton text class="web-image-search" :icon="Camera" aria-label="以图搜商品" @click="navigate('/pages/search/image')"/>
      </component>
      <ElButton text class="web-search-toggle" :icon="Search" :aria-label="searchOpen?'关闭商品搜索':'打开商品搜索'" aria-controls="campus-search-form" :aria-expanded="searchOpen" @click="searchOpen=!searchOpen"/>
      <ElButton class="web-publish" :icon="Plus" @click="navigate('/pages/publish/index',true)">发布</ElButton>
      <ElButton class="web-mobile-menu-toggle" text aria-label="打开网站导航" :aria-expanded="mobileMenuOpen" @click="mobileMenuOpen=true"><span class="menu-word">Menu</span><span class="menu-dots" aria-hidden="true"><i/><i/><i/></span></ElButton>
      <ElDropdown v-if="auth.accessToken" trigger="click" @command="accountCommand">
        <ElButton text class="web-account"><ElAvatar :size="32" :src="avatar">{{name.slice(0,1)}}</ElAvatar><span>{{name}}</span></ElButton>
        <template #dropdown><ElDropdownMenu><ElDropdownItem command="/pages/mine/index">个人中心</ElDropdownItem><ElDropdownItem command="logout" divided>退出登录</ElDropdownItem></ElDropdownMenu></template>
      </ElDropdown>
      <a v-if="experience==='auth'" class="web-auth-home" href="#/" @click.prevent="navigate('/pages/home/index')">返回集市 </a>
      <ElButton v-else-if="!auth.accessToken" text class="web-login" @click="navigate('/pages/auth/index')">登录 / 注册</ElButton>
    </div>
    <div class="web-nav-wrap" @focusout="menuFocusOut"><nav class="web-nav" aria-label="网站主导航">
      <a v-for="link in webLinks" :key="link.path" :href="'#'+link.path" :class="['web-nav-link',section===link.section&&'is-current']" :aria-current="section===link.section?'page':undefined" @click.prevent="navigate(link.path,link.private)"><span class="web-link-label"><span>{{link.label}}</span><span aria-hidden="true">{{link.label}}</span></span></a>
      <span class="web-nav-divider" aria-hidden="true"/>
      <button class="web-categories-trigger" :aria-expanded="menuOpen" aria-controls="web-category-menu" role="button" tabindex="0"
        @pointerenter="categories.enter($event.pointerType)" @pointerleave="categories.leave($event.pointerType)"
        @keydown.enter.space.prevent="categories.activate()" @keydown.down.prevent="focusCategories" @click="categories.activate()">
        <span class="web-link-label">全部分类</span>
      </button>
      <a class="web-nav-support" href="#/pages/assistant/index" :aria-current="section==='help'?'page':undefined" @click.prevent="navigate('/pages/assistant/index')"><span class="web-link-label">助手与客服</span></a>
    </nav>
    <div v-show="menuOpen" id="web-category-menu" class="web-category-menu"
      @pointerenter="categories.enter($event.pointerType)" @pointerleave="categories.leave($event.pointerType)">
      <div class="web-category-menu-inner">
        <div class="category-directory-intro">
          <h2 id="category-directory-title" aria-label="全部分类">Categories</h2>
          <a href="#/pages/search/index" @click.prevent="navigate(catalogPath())">浏览全部商品</a>
        </div>
        <nav v-if="navigationCategories.length" class="web-category-menu-grid" aria-labelledby="category-directory-title">
          <a v-for="category in navigationCategories" :key="category.id" :href="'#'+catalogPath(category)" @click.prevent="navigate(catalogPath(category))">
            {{category.name}}
          </a>
        </nav>
        <a v-else href="#/pages/home/categories" @click.prevent="navigate('/pages/home/categories')">查看分类目录</a>
      </div>
    </div>
    </div>
  </header>
  <ElDrawer v-model="mobileMenuOpen" direction="ttb" size="100%" class="web-mobile-menu campus-directory"
    modal-class="directory-mask" :show-close="false" destroy-on-close>
    <template #header="{close,titleId}">
      <ElButton text class="directory-close" aria-label="关闭网站导航" @click="close">Close<span aria-hidden="true">×</span></ElButton>
      <span :id="titleId" class="web-sr-only">网站导航</span>
      <a class="directory-logo" href="#/" @click.prevent="navigate('/pages/home/index')">
        <img :src="media(sitePresentation.branding.logoUrl)" alt="" @error="$event.target.src='/static/branding/campus.svg'"/>
        {{sitePresentation.branding.siteName}}
      </a>
    </template>
    <nav class="directory-grid" aria-label="全部网站页面">
      <section>
        <h2>逛集市</h2>
        <a v-for="link in webLinks.slice(0,3)" :key="link.path" :href="'#'+link.path" :aria-current="section===link.section?'page':undefined" @click.prevent="navigate(link.path,link.private)">{{link.label}}</a>
        <a class="directory-action" href="#/pages/publish/index" @click.prevent="navigate('/pages/publish/index',true)"><ElIcon><Plus/></ElIcon>发布闲置</a>
        <a class="directory-action" href="#/pages/assistant/index" @click.prevent="navigate('/pages/assistant/index')"><ElIcon><Service/></ElIcon>助手与客服</a>
      </section>
      <section v-if="navigationCategories.length" class="directory-categories">
        <h2>商品分类</h2>
        <div><a v-for="category in navigationCategories" :key="category.id" :href="'#'+catalogPath(category)" @click.prevent="navigate(catalogPath(category))">{{category.name}}</a></div>
      </section>
      <section>
        <h2>我的校园</h2>
        <a v-if="!auth.accessToken" href="#/pages/auth/index" @click.prevent="navigate('/pages/auth/index')">登录 / 注册</a>
        <a v-for="link in webLinks.slice(3)" :key="link.path" :href="'#'+link.path" :aria-current="section===link.section?'page':undefined" @click.prevent="navigate(link.path,link.private)">{{link.label}}</a>
        <a v-for="link in [tasks.refunds,tasks.disputes,tasks.notices]" :key="link.path" :href="'#'+link.path" @click.prevent="navigate(link.path,true)">{{link.label}}</a>
        <button v-if="claimWebStartup(route.path)" class="opening-replay" type="button" role="button" tabindex="0"
          @click="replayStartup" @keydown.enter.space.prevent="replayStartup">有声重播开场
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>
          </svg>
        </button>
        <button class="photo-motion-toggle" role="switch" tabindex="0" :aria-checked="photoMotion" @click="togglePhotos" @keydown.enter.space.prevent="togglePhotos">图片滚动动效<span class="switch-track" aria-hidden="true"></span></button>
      </section>
    </nav>
  </ElDrawer>
  <nav v-if="mobileDockVisible" class="web-mobile-dock" aria-label="手机主导航"><a v-for="link in mobileLinks" :key="link.path" :href="'#'+link.path" :aria-current="section===link.section?'page':undefined" @click.prevent="navigate(link.path,link.private)"><ElIcon><component :is="link.icon"/></ElIcon><span>{{link.label}}</span></a></nav>
  <div id="campus-shell-tools">
    <h1 id="campus-page-heading" class="web-sr-only">{{route.title}}</h1>
    <div v-if="route.known&&webHasPageHeading(route.path)" class="web-breadcrumb"><ElButton text @click="back">返回</ElButton><span class="web-breadcrumb-separator">/</span><h2 class="web-route-title">{{route.title}}</h2></div>
    <MessageWelcome v-if="experience==='message-welcome'" :current="currentTarget" @navigate="navigate"/>
  </div>
  <footer v-if="experience!=='auth'&&layout!=='editor'&&!['/pages/chat/index','/pages/assistant/index','/pages/support/index'].includes(route.path)" class="web-footer" data-photo-footer>
    <div class="web-footer-content">
      <div class="footer-campus" aria-hidden="true"></div>
      <a class="web-footer-wordmark" href="#/" aria-label="校园集市首页" @click.prevent="navigate('/pages/home/index')"><img :src="media(sitePresentation.branding.logoUrl)" alt="" @error="$event.target.src='/static/branding/campus.svg'"/><span class="web-footer-brand-copy"><strong>{{sitePresentation.branding.siteName}}</strong><small>Campus Market</small></span></a>
      <nav class="web-footer-links" aria-label="页脚导航"><a href="#/pages/search/index" @click.prevent="navigate('/pages/search/index')">逛逛集市</a><a href="#/pages/community/index" @click.prevent="navigate('/pages/community/index')">校园动态</a><a href="#/pages/assistant/index" @click.prevent="navigate('/pages/assistant/index')">帮助与客服</a></nav>
      <div class="web-footer-meta"><span class="web-footer-copyright">© {{new Date().getFullYear()}} {{sitePresentation.branding.siteName}}</span><button type="button" role="button" tabindex="0" @keydown.enter.prevent="top" @keydown.space.prevent="top" @click="top">回到顶部</button></div>

    </div>
  </footer>
  <aside v-if="showBackTop&&experience!=='auth'&&!['/pages/assistant/index','/pages/chat/index','/pages/support/index'].includes(route.path)" class="web-backtop"><button aria-label="回到顶部" @click="top"><span class="backtop-label">顶部</span></button></aside>
  <LoginPrompt v-if="loginOpen" :redirect="loginTarget" :logo="media(sitePresentation.branding.logoUrl)" @close="loginOpen=false" @authenticated="onAuthenticated"/>
</template>
<script setup>
import {editorialRoute} from './page-glide.mjs';
import {motionKey,readPhotoSetting} from './photo-motion.mjs';
import WebStartup from './WebStartup.vue';
import {claimWebStartup,initialStartup,startupStateEvent} from './startup.mjs';
import {preparePage,preparePageIntent} from '../lib/page-intent.js';
import {loadCategoryTree} from '../lib/category-data.mjs';
import { ref,nextTick,computed,onMounted,onBeforeUnmount,watch,defineAsyncComponent } from 'vue';
import { ElInput,ElButton,ElAvatar,ElDropdown,ElDropdownMenu,ElDropdownItem,ElIcon,ElDrawer } from 'element-plus';
import {Search,Camera,Plus,ChatDotRound,Star,Service,Menu,House,Shop,User} from '@element-plus/icons-vue';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/avatar/style/css.mjs';
import 'element-plus/es/components/dropdown/style/css.mjs';
import 'element-plus/es/components/icon/style/css.mjs';
import 'element-plus/es/components/drawer/style/css.mjs';
import {campaignsAt} from '../lib/campaign.mjs';
import {openDesktopPage} from '../lib/desktop-context.mjs';
import { auth,go,clearAuth,media,confirm,notify } from '../lib/api';
import {sitePresentation,loadSitePresentation,applySiteHead} from '../lib/site-presentation';
import pagesConfig from '../pages.json';
import {webPageLayout,webMobileDockVisible} from './page-layout.mjs';
import {installNavigationRecovery} from './navigation-runtime.mjs';
import {markMarketEntry} from '../lib/home-navigation.mjs';
const MessageWelcome=defineAsyncComponent(()=>import('./MessageWelcome.vue'));
const LoginPrompt=defineAsyncComponent(()=>import('./LoginPrompt.vue'));
import {loginPromptEvent,loginPromptTarget} from '../lib/login-prompt.mjs';
import {createCategoryMenu} from './category-menu.mjs';
import {catalogPath,leafCategories} from './department.mjs';
import { restoreList } from './list-return.mjs';
import { tasks } from './task-links.mjs';
import { webLinks,webRoute,webSearchPath,webSearchKeyword,webSection,webTarget,webWorkspace,webExperience,webHasPageHeading } from './navigation.mjs';
const searchOpen=ref(false);
watch(searchOpen,async value=>{if(value){await nextTick();document.getElementById('campus-product-search')?.focus();}});

const photoMotion=ref(true);
function applyPhotos(enabled){
  photoMotion.value=enabled;
  document.documentElement.dataset.photoMotion=enabled?'on':'off';
  window.dispatchEvent(new Event('campus-photo-motion'));
}
function readPhotoPreference(){
  applyPhotos(readPhotoSetting(window));
}
function togglePhotos(){
  applyPhotos(!photoMotion.value);
  try{localStorage.setItem(motionKey,document.documentElement.dataset.photoMotion);}catch{ /* Current page only. */ }
}
onMounted(readPhotoPreference);
onBeforeUnmount(()=>{delete document.documentElement.dataset.photoMotion;});
const menuOpen=ref(false),mobileMenuOpen=ref(false),navigationCategories=ref([]),showBackTop=ref(false);
function updateBackTop(){showBackTop.value=window.scrollY>window.innerHeight*.65;}
const mobileLinks=webLinks.filter(link=>['home','catalog','messages','account'].includes(link.section)).map(link=>({...link,label:({home:'首页',catalog:'集市',messages:'消息',account:'我的'})[link.section],icon:({home:House,catalog:Shop,messages:ChatDotRound,account:User})[link.section]}));
async function loadNavigation(){try{navigationCategories.value=leafCategories(await loadCategoryTree());}catch{navigationCategories.value=[];}}
const categories=createCategoryMenu(menuOpen);
const categorySelector='.web-categories-trigger, #web-category-menu';
function focusCategories(){
 if(!menuOpen.value)categories.activate();
 nextTick(()=>document.querySelector('#web-category-menu a')?.focus());
}
function closeCategories(event){
 if(event.key!=='Escape')return;
 if(event.target.closest('#web-category-menu'))document.querySelector('.web-categories-trigger')?.focus();
 categories.close();
}
function dismissCategories(event){
 if(!event.target.closest(categorySelector))categories.close();
}
watch(menuOpen,(open,_,onCleanup)=>{
 if(!open)return;
 document.addEventListener('pointerdown',dismissCategories);
 document.addEventListener('keydown',closeCategories);
 onCleanup(()=>{
  document.removeEventListener('pointerdown',dismissCategories);
  document.removeEventListener('keydown',closeCategories);
 });
});
onBeforeUnmount(categories.close);
function menuFocusOut(event){
 if(!event.relatedTarget?.closest(categorySelector))categories.close();
}
const keyword=ref(''),route=ref(webRoute(window.location.hash,pagesConfig.pages));
const currentTarget=ref(webTarget(window.location.hash));
const section=computed(()=>webSection(route.value.path));
const layout=computed(()=>webWorkspace(route.value.path));
const experience=computed(()=>webExperience(route.value.path,!!auth.accessToken));
const mobileDockVisible=computed(()=>webMobileDockVisible(route.value.path));
const hasCampaign=placement=>campaignsAt(sitePresentation.banners,placement).length>0;
watch([experience,()=>sitePresentation.banners],()=>{document.documentElement.dataset.webExperience=experience.value;document.documentElement.dataset.webPromo=hasCampaign(experience.value==='auth'?'AUTH':'COMMUNITY')?'visible':'hidden';},{immediate:true,deep:true});
const name=computed(()=>auth.user?.nickname||auth.user?.username||'同学');
const avatar=computed(()=>media(auth.user?.avatar));
const navigationRecovery=installNavigationRecovery();
const loginOpen=ref(false),loginTarget=ref('/pages/home/index');
const startup=ref(null);
const openingMode=()=>initialStartup(route.value.path,window.matchMedia('(prefers-reduced-motion: reduce)').matches,location.search);
const startupOpen=ref(openingMode());
function beginStartup(){
 document.documentElement.dataset.webStartup='playing';
 window.dispatchEvent(new CustomEvent(startupStateEvent,{detail:{active:true}}));
}
if(startupOpen.value)beginStartup();
function replayStartup(){
 if(startupOpen.value||!claimWebStartup(route.value.path))return;
 mobileMenuOpen.value=false;
 window.scrollTo({top:0,behavior:'instant'});
 startupOpen.value='replay';
 beginStartup();
}
function releaseStartup(){if(document.documentElement.dataset.webStartup==='playing'){delete document.documentElement.dataset.webStartup;window.dispatchEvent(new CustomEvent(startupStateEvent,{detail:{active:false}}));}}
function completeStartup(){startupOpen.value=null;releaseStartup();}
watch(()=>route.value.path,path=>{categories.close();if(startupOpen.value&&path!=='/pages/home/index')startup.value?.finish('navigation');});
function openLogin(target=currentTarget.value){
 categories.close();mobileMenuOpen.value=false;
 loginTarget.value=target;if(startupOpen.value)return;loginOpen.value=true;
}
function handleLoginRequest(event){
 const target=loginPromptTarget(event.detail?.path,currentTarget.value);
 if(target===null)return;
 event.preventDefault();
 if(auth.accessToken){navigate(target);return;}
 openLogin(target);
}
function onAuthenticated(path){loginOpen.value=false;if(webTarget(path)!==currentTarget.value)navigate(path);}
watch(()=>auth.accessToken,token=>{if(token)loginOpen.value=false;});
// H5 按成员调用编译 API；不要把空的 window.uni 对象传给工具函数。
const navigationApi={
 navigateTo:options=>uni.navigateTo(options),
 redirectTo:options=>uni.redirectTo(options),
 switchTab:options=>uni.switchTab(options),
};
const routePending=ref(false);
let navigationBusy=false,navigationTimer,navigationVersion=0;
function focusContent(){document.getElementById('app')?.focus({preventScroll:true});}
function unlock(){routePending.value=false;navigationBusy=false;clearTimeout(navigationTimer);navigationRecovery.finish();}
let cancelReturn;
onBeforeUnmount(()=>cancelReturn?.());
function syncRoute(event){
  const previousTarget=currentTarget.value;
  const changed=previousTarget!==webTarget(window.location.hash);
  // In-page filters update the URL without navigating away from the current content.
  const pageNavigation=changed&&event?.type!=='campus-web-context';
  route.value=webRoute(window.location.hash,pagesConfig.pages);currentTarget.value=webTarget(window.location.hash);
  if(route.value.path==='/pages/search/index'){const value=webSearchKeyword(getCurrentPages().at(-1));if(value!==null)keyword.value=value;}
  else if(route.value.path==='/pages/home/index')keyword.value='';
  const root=document.documentElement;
  root.dataset.webView=webPageLayout(route.value.path).kind;
  root.dataset.webSection=section.value;
  root.dataset.webLayout=layout.value;
  root.dataset.webPage=route.value.path.split('/').slice(-2).join('-');
  root.toggleAttribute('data-editorial-page',editorialRoute(root.dataset.webPage));
  applySiteHead(route.value.path==='/pages/home/index'?'':route.value.title);unlock();
  document.documentElement.dataset.webMobileDock=mobileDockVisible.value?'visible':'hidden';
  if(pageNavigation||event?.type==='campus-web-context')cancelReturn?.();
  if(pageNavigation){
   searchOpen.value=false;mobileMenuOpen.value=false;
   const top=event?.type==='popstate'&&event.state?.scroll?.top;
   const list=['catalogue','community','inbox','trade-list','collection','notifications','service-list','account','storefront'].includes(root.dataset.webView);
   if(list&&Number.isFinite(top)&&top>0&&window.matchMedia('(min-width:1024px)').matches){
    cancelReturn=restoreList(window,top);
   }else window.scrollTo({left:0,top:0,behavior:'auto'});
   requestAnimationFrame(()=>focusContent());
  }
  if(pageNavigation)void loadSitePresentation().then(()=>applySiteHead(route.value.path==='/pages/home/index'?'':route.value.title));
  if(route.value.path==='/pages/auth/index'){
   const destination=loginPromptTarget(currentTarget.value);
   if(!auth.accessToken)openLogin(destination);
   navigate(auth.accessToken?destination:'/pages/home/index',false,true);
  }
}
function navigate(path,privatePage=false,replace=false){
  const loginPath=privatePage&&!auth.accessToken?'/pages/auth/index?redirect='+encodeURIComponent(path):path;
  const loginDestination=loginPromptTarget(loginPath,currentTarget.value);
  if(loginDestination!==null){if(auth.accessToken)navigate(loginDestination,false,replace);else openLogin(loginDestination);return;}
  if(navigationBusy)return;
  categories.close();
  mobileMenuOpen.value=false;
  const target=webRoute('#'+path,pagesConfig.pages);
  if(!target.known)return;
  if(!replace&&webTarget(path)===currentTarget.value&&target.path!=='/pages/home/index')return;
  preparePage(path);
  routePending.value=true;navigationBusy=true;const version=++navigationVersion;navigationRecovery.start(path);
  const fail=error=>{if(version!==navigationVersion)return;const recovered=navigationRecovery.recover(error,path);unlock();if(!recovered)notify('页面暂未打开，请重试');};
  const complete=()=>{
    if(version!==navigationVersion)return;
    requestAnimationFrame(()=>{
      syncRoute();
      // Re-enter from the home link or wordmark, never on Back or filter updates.
      if(version===navigationVersion&&!replace&&claimWebStartup(target.path)&&!startupOpen.value&&claimWebStartup(route.value.path)){
        window.scrollTo({top:0,behavior:'instant'});
        startupOpen.value=openingMode();
        beginStartup();
      }
    });
  };
  try{openDesktopPage(path,navigationApi,{currentPath:route.value.path,replace,onFail:fail,onComplete:complete,onMarketEntry:markMarketEntry});}catch(error){fail(error);}
  navigationTimer=setTimeout(()=>{if(version===navigationVersion)unlock();},1000);
}
function search(){searchOpen.value=false;navigate(webSearchPath(keyword.value),false,true);}

async function accountCommand(command){
  if(command!=='logout'){navigate(command,true);return;}
  if(await confirm('退出登录','要退出当前账号吗？',{confirmText:'退出登录'})){clearAuth();navigate('/pages/home/index');}
}
function back(){uni.navigateBack({delta:1,fail:()=>go('/pages/home/index')});}
function top(){uni.pageScrollTo({scrollTop:0,duration:240});}
const navigationMethods=['navigateTo','redirectTo','switchTab','navigateBack','reLaunch'];
const routeInterceptor={invoke:()=>{routePending.value=true;},complete:()=>requestAnimationFrame(syncRoute)};
const refreshBrand=()=>loadSitePresentation().then(()=>applySiteHead(route.value.path==='/pages/home/index'?'':route.value.title));
const refreshShell=()=>{void refreshBrand();void loadNavigation();};
watch(()=>sitePresentation.branding,()=>applySiteHead(route.value.path==='/pages/home/index'?'':route.value.title));
  onMounted(()=>{['pointerover','focusin','touchstart'].forEach(name=>document.addEventListener(name,preparePageIntent,{passive:true}));window.addEventListener(loginPromptEvent,handleLoginRequest);syncRoute();void refreshBrand();void loadNavigation();window.addEventListener('scroll',updateBackTop,{passive:true});window.addEventListener('focus',refreshShell);window.addEventListener('campus-web-context',syncRoute);window.addEventListener('hashchange',syncRoute);window.addEventListener('popstate',syncRoute);navigationMethods.forEach(method=>uni.addInterceptor(method,routeInterceptor));});
onBeforeUnmount(()=>{releaseStartup();['pointerover','focusin','touchstart'].forEach(name=>document.removeEventListener(name,preparePageIntent));window.removeEventListener(loginPromptEvent,handleLoginRequest);window.removeEventListener('scroll',updateBackTop);window.removeEventListener('focus',refreshShell);window.removeEventListener('campus-web-context',syncRoute);window.removeEventListener('hashchange',syncRoute);window.removeEventListener('popstate',syncRoute);navigationMethods.forEach(method=>uni.removeInterceptor(method,routeInterceptor));clearTimeout(navigationTimer);});
</script>
