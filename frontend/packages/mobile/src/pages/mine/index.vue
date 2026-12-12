<template>
  <view aria-label="个人中心" class="page personal-page account-studio account-sheet" :class="{'is-guest':!auth.accessToken}">
    <view v-if="webPortal" class="space-cover">
      <view class="space-photo" aria-hidden="true"/>
      <view class="space-intro">
        <text class="space-title" lang="en">My Space</text>
        <text class="space-tagline">让闲置好物，在校园里继续旅行。</text>
      </view>
    </view>
    <view class="personal-profile" @keydown.esc="drawer=''">
      <view class="personal-hero">
        <view v-if="!webPortal" class="personal-landscape" aria-hidden="true"><image src="../../web/assets/campus-courtyard.webp" mode="aspectFill"/></view>
        <view class="personal-hero-copy">
          <button role="button" tabindex="0" class="personal-identity" :aria-label="auth.accessToken?'资料与设置':'登录 / 注册'" @click="openPage(auth.accessToken?'/pages/mine/settings':'/pages/auth/index')" @keydown.enter.space.prevent="openPage(auth.accessToken?'/pages/mine/settings':'/pages/auth/index')">
            <view class="personal-avatar"><image v-if="auth.accessToken&&avatarSource&&!avatarFailed" :src="avatarSource" mode="aspectFill" @error="avatarFailed=true"/><text v-else>{{auth.accessToken?displayName.slice(0,1).toUpperCase():'你'}}</text></view>
            <text class="personal-eyebrow"><uni-icons v-if="auth.accessToken" type="gear" size="17" color="currentColor"/>{{auth.accessToken?'资料与设置':'欢迎来到校园集市'}}</text>
            <text class="personal-name" role="heading" aria-level="1">{{displayName}}</text>
          </button>
          <text v-if="auth.accessToken&&profile.bio" class="personal-bio">{{profile.bio}}</text>
          <button v-if="auth.accessToken" role="button" tabindex="0" class="personal-credit" @click="openPage('/pages/credit/index')" @keydown.enter.space.prevent="openPage('/pages/credit/index')"><uni-icons type="medal" size="18" color="currentColor"/><text>履约信用{{creditScoreText?' '+creditScoreText+' 分':''}}</text></button>
        </view>
      </view>
      <view v-if="webPortal" class="space-actions">
        <button v-for="entry in spaceActions" :key="entry.id" role="button" tabindex="0"
          :aria-controls="'space-'+entry.id" :aria-expanded="drawer===entry.id"
          @click="toggleDrawer(entry.id)" @keydown.enter.space.prevent="toggleDrawer(entry.id)">
          {{entry.label}}<span aria-hidden="true" class="space-toggle"/>
        </button>
      </view>
      <view v-if="profileError||creditError" class="personal-sync" role="status"><text>{{profileError||creditError}}</text><button role="button" tabindex="0" :disabled="loading" @click="load" @keydown.enter.space.prevent="load">重新加载</button></view>
      <view v-if="auth.accessToken" v-show="!webPortal||drawer==='services'" id="space-services" class="personal-services">
        <h2>常用服务</h2>
        <view class="personal-service-links">
          <button role="button" tabindex="0" @click="openPage('/pages/mine/favorites')" @keydown.enter.space.prevent="openPage('/pages/mine/favorites')"><uni-icons type="star" size="20" color="currentColor"/>我的收藏</button>
          <button role="button" tabindex="0" v-for="entry in serviceLinks" :key="entry.path" @click="openPage(entry.path)" @keydown.enter.space.prevent="openPage(entry.path)"><uni-icons :type="entry.icon" size="20" color="currentColor"/>{{entry.label}}</button>
        </view>
        <button v-if="!webPortal" role="button" tabindex="0" class="mobile-account-logout" :disabled="logoutBusy" @click="logout" @keydown.enter.space.prevent="logout">退出登录</button>
      </view>
    </view>
    <view class="personal-workspace" @keydown.esc="drawer=''">
      <view v-show="!webPortal||drawer==='trade'" id="space-trade" class="personal-trade-overview">
        <view class="personal-section-heading"><h2>我的交易</h2><button role="button" tabindex="0" @click="openPage('/pages/orders/index')" @keydown.enter.space.prevent="openPage('/pages/orders/index')">全部订单</button></view>
        <view class="personal-order-shortcuts"><button role="button" tabindex="0" v-for="entry in orderShortcuts" :key="entry.status" @click="openPage('/pages/orders/index?role=buyer&status='+entry.status)" @keydown.enter.space.prevent="openPage('/pages/orders/index?role=buyer&status='+entry.status)"><uni-icons :type="entry.icon" size="25" color="currentColor"/><text>{{entry.label}}</text></button></view>
        <view class="personal-trade-links"><button role="button" tabindex="0" v-for="entry in tradeLinks" :key="entry.path" @click="openPage(entry.path)" @keydown.enter.space.prevent="openPage(entry.path)">{{entry.label}}</button></view>
      </view>
      <view v-if="auth.accessToken" class="personal-collection">
        <view class="personal-collection-heading">
          <view class="personal-collection-nav" role="tablist" aria-label="我的发布内容">
            <button id="personal-goods-tab" class="personal-content-tab" role="tab" tabindex="0" :aria-selected="collectionTab==='goods'" aria-controls="personal-content" :class="{'is-active':collectionTab==='goods'}" @click="showCollection('goods')" @keydown.enter.space.prevent="showCollection('goods')">我的闲置</button>
            <button id="personal-works-tab" class="personal-content-tab" role="tab" tabindex="0" :aria-selected="collectionTab==='works'" aria-controls="personal-content" :class="{'is-active':collectionTab==='works'}" @click="showCollection('works')" @keydown.enter.space.prevent="showCollection('works')">我的动态</button>
          </view>
          <button role="button" tabindex="0" class="personal-manage" @click="collectionTab==='goods'?openPublications():openPage('/pages/community/publish')" @keydown.enter.space.prevent="collectionTab==='goods'?openPublications():openPage('/pages/community/publish')">{{collectionTab==='goods'?'管理发布':'发布动态'}}<uni-icons v-if="collectionTab!=='goods'" type="plusempty" size="16" color="currentColor"/></button>
        </view>
        <view id="personal-content" role="tabpanel" :aria-labelledby="collectionTab==='goods'?'personal-goods-tab':'personal-works-tab'">
          <MyPublicationsPanel v-if="collectionTab==='goods'" :active="pageVisible" showcase>
            <template v-if="webPortal" #empty>
              <view class="space-invite">
                <view class="space-still" aria-hidden="true"/>
                <view class="space-invite-copy">
                  <h2>给旧物找个新主人</h2>
                  <button role="button" tabindex="0" @click="openPage('/pages/publish/index')" @keydown.enter.space.prevent="openPage('/pages/publish/index')">发布第一件闲置</button>
                </view>
              </view>
            </template>
          </MyPublicationsPanel>
          <MyWorksPanel v-else :active="pageVisible" @open="openWork" @publish="openPage('/pages/community/publish')">
            <template v-if="webPortal" #empty>
              <view class="space-invite">
                <view class="space-still" aria-hidden="true"/>
                <view class="space-invite-copy">
                  <h2>把校园里的这一刻留下来</h2>
                  <button role="button" tabindex="0" @click="openPage('/pages/community/publish')" @keydown.enter.space.prevent="openPage('/pages/community/publish')">发布第一条动态</button>
                </view>
              </view>
            </template>
          </MyWorksPanel>
        </view>
      </view>
    </view>
  </view>
</template>
<script setup>
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
import {preparePage} from '../../lib/page-intent.js';
import MyPublicationsPanel from '../../components/MyPublicationsPanel.vue';
import MyWorksPanel from '../../components/MyWorksPanel.vue';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { onShow, onHide, onPullDownRefresh } from '@dcloudio/uni-app';
import { auth, clearAuth, request, media, confirm, notify } from '../../lib/api';
import { createPageSession, pageAccount } from '../../lib/page-session.mjs';
import { creditNumber } from '../../lib/credit.mjs';
import {openDesktopPage} from '../../lib/desktop-context.mjs';
const drawer=ref('');
const spaceActions=computed(()=>auth.accessToken
  ? [{id:'trade',label:'我的交易'},{id:'services',label:'常用服务'}]
  : [{id:'trade',label:'我的交易'}]);
function toggleDrawer(id){drawer.value=drawer.value===id?'':id;}
const orderShortcuts=[
  {label:'待付款',status:'PENDING_PAYMENT',icon:'wallet'},
  {label:'待发货',status:'PAID',icon:'gift'},
  {label:'待收货',status:'SHIPPED',icon:'paperplane'},
  {label:'已完成',status:'COMPLETED',icon:'checkbox'},
];
const profile=ref({}),credit=ref(null),loading=ref(false),profileError=ref(''),creditError=ref('');
const avatarFailed=ref(false),logoutBusy=ref(false);
const openingPage=ref(false),pageVisible=ref(false),collectionTab=ref('goods');
function showCollection(value){if(['goods','works'].includes(value))collectionTab.value=value;}
function openWork(post){openPage('/pages/community/detail?id='+encodeURIComponent(post.id)+'&from=mine'+(post.videoUrl?'&autoplay=1':''));}
const tradeLinks=[{label:'我卖出的',path:'/pages/orders/index?role=seller'},{label:'线下预约',path:'/pages/messages/index?section=reservations'},{label:'退款售后',path:'/pages/refunds/index'}];
const serviceLinks=[{label:'浏览足迹',icon:'eye',path:'/pages/mine/history'},{label:'系统通知',icon:'notification',path:'/pages/notifications/index'},{label:'助手与客服',icon:'headphones',path:'/pages/assistant/index'},{label:'纠纷与申诉',icon:'info',path:'/pages/disputes/index'}];
let visible=false,navigationVersion=0,pullVersion=0,pulling=false;
const session=createPageSession(()=>pageAccount(auth));
const accountActions=createPageSession(()=>pageAccount(auth));
const displayName=computed(()=>auth.accessToken?(profile.value.nickname||profile.value.username||auth.user?.nickname||auth.user?.username||'校园用户'):'登录 / 注册');
const avatarSource=computed(()=>{const value=profile.value.avatar||auth.user?.avatar;return typeof value==='string'&&value.trim()?media(value):'';});
watch(avatarSource,()=>{avatarFailed.value=false;},{flush:'sync'});
const creditScoreText=computed(()=>{
  if(loading.value||creditError.value)return '';
  const number=creditNumber(credit.value?.bayesianScore??credit.value?.creditScore);
  return number!==null&&number>=0&&number<=100?number.toFixed(2):'';
});

function openPage(path){
  if(!visible||openingPage.value)return;
  const version=++navigationVersion;openingPage.value=true;
  const fail=()=>{if(visible&&version===navigationVersion){openingPage.value=false;notify('页面暂未打开，请重试');}};
  try{
    const target=auth.accessToken||path.startsWith('/pages/auth/index')||path.startsWith('/pages/search/')||path==='/pages/home/index'?path:'/pages/auth/index?redirect='+encodeURIComponent(path);
    preparePage(target);
    openDesktopPage(target,{navigateTo:options=>uni.navigateTo(options),redirectTo:options=>uni.redirectTo(options),switchTab:options=>uni.switchTab(options)},{onFail:fail});
  }catch{fail();}
}
function openPublications(){openPage('/pages/mine/publications');}
function resetAccount(){
  drawer.value='';
  collectionTab.value='goods';session.invalidate();accountActions.invalidate();navigationVersion++;openingPage.value=false;profile.value={};credit.value=null;avatarFailed.value=false;
  loading.value=false;profileError.value='';creditError.value='';logoutBusy.value=false;
}
watch(()=>pageAccount(auth),resetAccount,{flush:'sync'});
async function load(){
  session.invalidate();
  if(!auth.accessToken){resetAccount();return;}
  const ticket=session.capture(),current=()=>session.isCurrent(ticket);
  loading.value=true;profileError.value='';creditError.value='';
  try{
    // 两个独立数据源各自同步，信用服务较慢时不拖住最新个人资料。
    await Promise.all([
      (async()=>{
        try{
          const value=await request('/users/profile');if(!current())return;
          if(!value||typeof value!=='object'||Array.isArray(value))throw Error('个人资料暂不可用，请重试');
          profile.value=value;
        }catch(error){if(current()){profile.value={};profileError.value=error?.message||'个人资料加载失败';}}
      })(),
      (async()=>{
        try{
          const value=await request('/credit/my');if(!current())return;
          const number=creditNumber(value?.bayesianScore??value?.creditScore);
          if(!value||typeof value!=='object'||Array.isArray(value)||number===null||number<0||number>100)throw Error('信用信息暂不可用，请重试');
          credit.value=value;
        }catch(error){if(current()){credit.value=null;creditError.value=error?.message||'信用信息加载失败';}}
      })(),
    ]);
  }finally{if(current())loading.value=false;}
}
async function logout(){
  if(logoutBusy.value||!auth.accessToken)return;
  const ticket=accountActions.capture();logoutBusy.value=true;
  try{if(await confirm('退出登录','要退出当前账号吗？',{confirmText:'退出登录'})&&accountActions.isCurrent(ticket)){clearAuth();resetAccount();}}
  catch{if(accountActions.isCurrent(ticket))notify('操作暂未完成，请重试');}
  finally{if(accountActions.isCurrent(ticket))logoutBusy.value=false;}
}
async function pullRefresh(){
  if(!visible||loading.value){uni.stopPullDownRefresh();return;}
  const version=++pullVersion;pulling=true;
  try{await load();}finally{if(version===pullVersion){pulling=false;uni.stopPullDownRefresh();}}
}
function leave(){
  visible=false;pageVisible.value=false;navigationVersion++;openingPage.value=false;
  if(pulling){pulling=false;pullVersion++;uni.stopPullDownRefresh();}
  session.invalidate();accountActions.invalidate();loading.value=false;logoutBusy.value=false;
}
onShow(()=>{visible=true;pageVisible.value=true;navigationVersion++;openingPage.value=false;return load();});
onPullDownRefresh(pullRefresh);onHide(leave);onBeforeUnmount(leave);
</script>
<style scoped>
.personal-page.account-studio {box-sizing:border-box;color:var(--brand-ink);background:white}
html.campus-mobile body #app .page.personal-page.account-sheet {
  width:100%!important;max-width:1340px!important;margin:0 auto!important;
  padding:clamp(32px,4vw,68px) 40px 64px!important;min-height:0!important;
  display:grid!important;grid-template-columns:minmax(250px,26%) minmax(0,1fr)!important;
  gap:clamp(40px,6.4vw,100px);align-items:start
}
.personal-profile,.personal-workspace {min-width:0}
.account-studio button {
  display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;
  min-height:44px;padding:0;margin:0;border:0;border-radius:0;background:none;
  color:inherit;font-size:15px;line-height:1.5;cursor:pointer;transition:color .2s ease
}
.account-studio button::after {border:0}
.account-studio button:focus-visible {outline:2px solid var(--brand-accent);outline-offset:2px}
.account-studio button:disabled {opacity:.55;cursor:default}
.personal-landscape {height:clamp(114px,9vw,150px);overflow:hidden;background:var(--brand-canvas)}
.personal-landscape image {width:100%;height:100%;scale:var(--photo-zoom,1)}
.personal-page .personal-identity {
  width:100%;display:grid;grid-template-columns:1fr auto;align-items:end;gap:10px;
  margin-top:-34px;overflow:visible;text-align:left;position:relative
}
.personal-avatar {
  box-sizing:border-box;display:grid;place-items:center;width:78px;height:78px;margin-left:12px;
  border:4px solid white;border-radius:50%;overflow:hidden;color:var(--brand-accent);
  background:var(--brand-accent-soft);font-size:28px;font-weight:650
}
.personal-avatar image {width:100%;height:100%}
.personal-page .personal-eyebrow {display:flex!important;gap:6px;align-items:center;min-height:42px;font-size:14px;color:var(--brand-muted)}
.personal-name {grid-column:1/-1;font-size:24px;font-weight:600;line-height:1.4;white-space:normal;overflow-wrap:anywhere;min-width:0}
.personal-bio {display:block;color:var(--brand-muted);font-size:14px;line-height:1.7;margin-top:8px;overflow-wrap:anywhere;white-space:pre-wrap}
.personal-page .personal-credit {justify-content:flex-start;color:var(--brand-accent-ink);margin-top:4px;font-weight:500}
.personal-sync {display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--brand-danger);font-size:15px}
.personal-sync button {flex:none}
.personal-services {border-top:1px solid var(--brand-line);margin-top:20px;padding-top:24px}
.personal-service-links {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 10px;margin-top:12px}
.personal-service-links button {justify-content:flex-start;gap:10px;min-height:48px}
.personal-section-heading,.personal-collection-heading,.personal-collection-nav {display:flex;align-items:center;gap:24px}
.personal-section-heading,.personal-collection-heading {justify-content:space-between;margin:0 0 14px;gap:8px}
.personal-page h2,.personal-page .personal-content-tab {margin:0;font-size:21px;line-height:1.45;font-weight:600}
.personal-page .personal-content-tab:not(.is-active) {font-weight:400;color:var(--brand-muted)}
.personal-page .personal-content-tab.is-active {color:var(--brand-accent)}
.personal-section-heading button,.personal-page .personal-manage {color:var(--brand-muted);font-size:14px}
.personal-order-shortcuts,.personal-trade-links {display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
.personal-order-shortcuts {padding:12px 0;background:var(--brand-canvas)}
.personal-order-shortcuts button {flex-direction:column;gap:10px;min-height:86px}
.personal-trade-links {grid-template-columns:repeat(3,minmax(0,1fr));padding:10px 0}
.personal-collection {border-top:1px solid var(--brand-line);margin-top:14px;padding-top:26px}
.account-studio .mobile-account-logout {margin:16px auto 0;color:var(--brand-muted)}
@media(hover:hover) {
  .personal-page button:hover,.personal-page .personal-identity:hover .personal-eyebrow {color:var(--brand-accent)}
}
@media(max-width:899px) {
  html.campus-mobile body #app .page.personal-page.account-sheet {
    display:flex!important;flex-direction:column;gap:clamp(12px,2vh,22px);align-items:stretch;
    padding:18px clamp(16px,5vw,36px) max(40px,env(safe-area-inset-bottom))!important
  }
  .personal-profile,.personal-workspace {display:contents}
  .personal-services {order:1;margin-top:0;padding-top:20px}
  .personal-landscape {height:clamp(68px,min(24vw,11vh),144px)}
  .personal-avatar {width:68px;height:68px}
  .personal-name {font-size:21px}
  .personal-page .personal-identity {gap:4px;margin-top:-28px}
  .personal-page .personal-credit {margin:0}
  .personal-page h2,.personal-page .personal-content-tab {font-size:18px}
  .personal-order-shortcuts {padding:6px 0}
  .personal-order-shortcuts button,.personal-trade-links button {font-size:14px}
  .personal-section-heading,.personal-collection-heading {margin-bottom:8px}
  .personal-trade-links {padding:6px 0 0}
  .personal-collection {padding-top:15px;margin:0}
  .personal-collection :deep(.state-panel-empty) {
    flex-direction:row;justify-content:space-between;text-align:left;gap:12px
  }
  .personal-collection :deep(.state-panel-empty .state-symbol) {display:none}
  .personal-collection :deep(.state-panel-empty .state-action) {flex:none;margin:0}
  .personal-collection :deep(.state-panel-empty .state-title) {font-size:16px!important;color:var(--brand-muted)}
  .personal-collection-nav {gap:16px}
}
@media(max-width:899px) and (max-height:780px) {
  .personal-order-shortcuts button {min-height:74px;gap:6px}
  .personal-collection {padding-top:8px}
}
</style>
