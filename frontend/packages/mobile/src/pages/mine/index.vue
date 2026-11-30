<template>
  <view class="page personal-page account-studio" :class="{'is-guest':!auth.accessToken}">
    <view class="personal-hero">
      <view class="personal-hero-copy">
        <button role="button" tabindex="0" class="personal-identity" :aria-label="auth.accessToken?'编辑个人资料':'登录 / 注册'" @click="openPage(auth.accessToken?'/pages/mine/settings':'/pages/auth/index')" @keydown.enter.space.prevent="openPage(auth.accessToken?'/pages/mine/settings':'/pages/auth/index')">
          <view class="personal-avatar"><image v-if="auth.accessToken&&avatarSource&&!avatarFailed" :src="avatarSource" mode="aspectFill" @error="avatarFailed=true"/><text v-else>{{auth.accessToken?displayName.slice(0,1).toUpperCase():'你'}}</text></view>
          <view class="personal-identity-copy"><text class="personal-eyebrow">{{auth.accessToken?'我的校园空间':'欢迎来到校园集市'}}</text><text class="personal-name" role="heading" aria-level="1">{{displayName}}</text></view>
        </button>
        <text v-if="auth.accessToken&&profile.bio" class="personal-bio">{{profile.bio}}</text>
        <button v-if="auth.accessToken" role="button" tabindex="0" class="personal-credit" @click="openPage('/pages/credit/index')" @keydown.enter.space.prevent="openPage('/pages/credit/index')"><uni-icons type="medal" size="18" color="currentColor"/><text>履约信用{{creditScoreText?' '+creditScoreText+' 分':''}}</text><uni-icons type="right" size="12" color="currentColor"/></button>
      </view>
      <button v-if="auth.accessToken" role="button" tabindex="0" class="personal-edit" @click="openPage('/pages/mine/settings')" @keydown.enter.space.prevent="openPage('/pages/mine/settings')"><uni-icons type="compose" size="18" color="currentColor"/><text>编辑资料</text></button>
    </view>
    <view v-if="profileError||creditError" class="personal-sync" role="status"><text>{{profileError||creditError}}</text><button role="button" tabindex="0" :disabled="loading" @click="load" @keydown.enter.space.prevent="load">重新加载</button></view>
    <view v-if="auth.accessToken" class="personal-collection">
      <view class="personal-collection-heading">
        <view class="personal-collection-nav" role="tablist" aria-label="我的发布内容">
          <button id="personal-goods-tab" class="personal-content-tab" role="tab" tabindex="0" :aria-selected="collectionTab==='goods'" aria-controls="personal-content" :class="{'is-active':collectionTab==='goods'}" @click="showCollection('goods')" @keydown.enter.space.prevent="showCollection('goods')">我的闲置</button>
          <button id="personal-works-tab" class="personal-content-tab" role="tab" tabindex="0" :aria-selected="collectionTab==='works'" aria-controls="personal-content" :class="{'is-active':collectionTab==='works'}" @click="showCollection('works')" @keydown.enter.space.prevent="showCollection('works')">我的动态</button>
        </view>
        <button role="button" tabindex="0" class="personal-manage" @click="collectionTab==='goods'?openPublications():openPage('/pages/community/publish')" @keydown.enter.space.prevent="collectionTab==='goods'?openPublications():openPage('/pages/community/publish')">{{collectionTab==='goods'?'管理发布':'发布动态'}}<uni-icons :type="collectionTab==='goods'?'right':'plusempty'" size="16" color="currentColor"/></button>
      </view>
      <view id="personal-content" role="tabpanel" :aria-labelledby="collectionTab==='goods'?'personal-goods-tab':'personal-works-tab'">
        <MyPublicationsPanel v-if="collectionTab==='goods'" :active="pageVisible" showcase/>
        <MyWorksPanel v-else :active="pageVisible" @open="openWork" @publish="openPage('/pages/community/publish')"/>
      </view>
    </view>
    <view class="personal-trade-overview">
      <view class="personal-section-heading"><h2>我的交易</h2><button role="button" tabindex="0" @click="openPage('/pages/orders/index')" @keydown.enter.space.prevent="openPage('/pages/orders/index')">全部订单<uni-icons type="right" size="15" color="currentColor"/></button></view>
      <view class="personal-order-shortcuts"><button role="button" tabindex="0" v-for="entry in orderShortcuts" :key="entry.status" @click="openPage('/pages/orders/index?role=buyer&status='+entry.status)" @keydown.enter.space.prevent="openPage('/pages/orders/index?role=buyer&status='+entry.status)"><uni-icons :type="entry.icon" size="25" color="currentColor"/><text>{{entry.label}}</text></button></view>
      <view class="personal-trade-links"><button role="button" tabindex="0" v-for="entry in tradeLinks" :key="entry.path" @click="openPage(entry.path)" @keydown.enter.space.prevent="openPage(entry.path)">{{entry.label}}<uni-icons type="right" size="15" color="currentColor"/></button></view>
    </view>
    <view v-if="auth.accessToken" class="personal-services"><h2>常用服务</h2><view class="personal-service-links"><button role="button" tabindex="0" @click="openPage('/pages/mine/favorites')" @keydown.enter.space.prevent="openPage('/pages/mine/favorites')">我的收藏<uni-icons type="right" size="15" color="currentColor"/></button><button role="button" tabindex="0" v-for="entry in serviceLinks" :key="entry.path" @click="openPage(entry.path)" @keydown.enter.space.prevent="openPage(entry.path)">{{entry.label}}<uni-icons type="right" size="15" color="currentColor"/></button></view><button v-if="!webPortal" role="button" tabindex="0" class="mobile-account-logout" :disabled="logoutBusy" @click="logout" @keydown.enter.space.prevent="logout">退出登录</button></view>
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
const serviceLinks=[{label:'浏览足迹',path:'/pages/mine/history'},{label:'系统通知',path:'/pages/notifications/index'},{label:'助手与客服',path:'/pages/assistant/index'},{label:'纠纷与申诉',path:'/pages/disputes/index'},{label:'资料与设置',path:'/pages/mine/settings'}];
let visible=false,navigationVersion=0,pullVersion=0,pulling=false;
const session=createPageSession(()=>pageAccount(auth));
const accountActions=createPageSession(()=>pageAccount(auth));
const displayName=computed(()=>auth.accessToken?(profile.value.nickname||profile.value.username||auth.user?.nickname||auth.user?.username||'校园用户'):'登录 / 注册');
const avatarSource=computed(()=>{const value=profile.value.avatar||auth.user?.avatar;return typeof value==='string'&&value.trim()?media(value):'';});
watch(avatarSource,()=>{avatarFailed.value=false;},{flush:'sync'});
const creditScoreText=computed(()=>{
  if(loading.value||creditError.value)return '';
  const number=creditNumber(credit.value?.bayesianScore??credit.value?.creditScore);
  return number!==null&&number>=0&&number<=100?number.toFixed(1):'';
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
.personal-page.account-studio{width:100%;max-width:1180px;box-sizing:border-box;margin:0 auto;padding:24px 18px 40px;background:var(--brand-paper);color:var(--brand-ink)}
.account-studio button{box-sizing:border-box;margin:0;line-height:1.5;border:0;border-radius:0;background:transparent;color:inherit;cursor:pointer}.account-studio button::after{border:0}.account-studio button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}.account-studio button:disabled{opacity:.55;cursor:default}
.personal-page.account-studio .personal-hero{display:flex;align-items:center;justify-content:space-between;gap:24px;min-height:0;padding:24px 0 32px;background:transparent;border-bottom:1px solid var(--brand-line);border-radius:0;color:var(--brand-ink)}
.personal-page.account-studio .personal-hero-copy{display:block;min-width:0;padding:0}.personal-page.account-studio .personal-identity{display:flex;align-items:center;gap:20px;max-width:100%;min-height:76px;padding:0;margin:0!important;color:var(--brand-ink);text-align:left}.personal-page.account-studio .personal-avatar{display:flex;align-items:center;justify-content:center;flex:none;width:88px;height:88px;border:0;border-radius:50%;overflow:hidden;background:var(--brand-accent);color:white;font-size:34px;font-weight:700}.personal-avatar image{width:100%;height:100%}.personal-identity-copy{display:flex;flex-direction:column;gap:4px;min-width:0}.personal-eyebrow{font-size:15px;color:var(--brand-muted)}.personal-page.account-studio .personal-name{display:block;font-size:36px;font-weight:750;line-height:1.2;overflow-wrap:anywhere;color:var(--brand-ink)}
.personal-page.account-studio .personal-bio{display:block;max-width:60ch;margin:18px 0 0;font-size:16px;line-height:1.7;overflow-wrap:anywhere;white-space:pre-wrap;color:var(--brand-muted)}.personal-page.account-studio .personal-credit{display:flex;align-items:center;gap:8px;min-height:44px;margin:10px 0 0;padding:0;background:transparent;border:0;border-radius:0;color:var(--brand-muted);font-size:15px}.personal-page.account-studio .personal-edit{display:flex;align-items:center;justify-content:center;flex:none;gap:8px;min-height:46px;padding:10px 20px;border:1px solid var(--brand-line);border-radius:999px;font-size:15px}
.account-studio .personal-collection{margin-top:32px}.personal-collection-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:24px;border-bottom:1px solid var(--brand-line)}.account-studio .personal-collection-nav{display:flex;gap:28px;min-width:0;min-height:62px;margin:0;border:0}.account-studio .personal-content-tab{position:relative;min-height:62px;padding:12px 0;font-size:23px;font-weight:600;color:var(--brand-muted);white-space:nowrap}.personal-content-tab.is-active{color:var(--brand-ink)}.personal-content-tab.is-active::before{position:absolute;content:'';height:3px;bottom:-1px;left:0;right:0;background:var(--brand-accent)}.account-studio .personal-manage{display:flex;align-items:center;gap:6px;min-height:44px;padding:8px 0;font-size:15px;white-space:nowrap}
.account-studio .personal-trade-overview,.account-studio .personal-services{margin-top:56px;padding-top:32px;border-top:1px solid var(--brand-line)}.personal-section-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:20px}.personal-section-heading h2,.personal-services h2{margin:0;font-size:24px;font-weight:650;line-height:1.5}.personal-section-heading>button{display:flex;align-items:center;gap:6px;min-height:44px;font-size:15px}.personal-order-shortcuts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;padding:16px 0;background:var(--brand-canvas)}.personal-order-shortcuts button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:84px;padding:10px 0;font-size:16px}.personal-trade-links,.personal-service-links{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 32px}.personal-trade-links button,.personal-service-links button{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:62px;padding:14px 0;border-bottom:1px solid var(--brand-line);font-size:16px;text-align:left}.personal-services h2{margin-bottom:16px}.account-studio .mobile-account-logout{min-height:44px;margin-top:24px;padding:8px 0;color:var(--brand-muted);font-size:15px}.personal-sync{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;color:var(--brand-danger);font-size:15px}.personal-sync button{min-height:44px;flex:none}
@media(hover:hover){.account-studio button:hover{color:var(--brand-accent-ink)}.account-studio .personal-edit:hover{border-color:var(--brand-ink)}}
@media(max-width:767px){.personal-page.account-studio .personal-hero{align-items:flex-start;padding:8px 0 24px;gap:12px}.personal-page.account-studio .personal-identity{gap:14px;min-height:64px}.personal-page.account-studio .personal-avatar{width:64px;height:64px;font-size:26px}.personal-page.account-studio .personal-name{font-size:28px}.personal-eyebrow{font-size:14px}.personal-page.account-studio .personal-edit{padding:8px 12px;min-height:44px;font-size:14px}.personal-edit :deep(.uni-icons){display:none}.personal-page.account-studio .personal-bio{font-size:15px;margin-top:16px}.personal-page.account-studio .personal-credit{font-size:14px;margin-top:6px}.account-studio .personal-collection{margin-top:20px}.account-studio .personal-collection-nav{gap:22px}.account-studio .personal-content-tab{font-size:20px;min-height:58px}.account-studio .personal-manage{font-size:14px;gap:3px}.personal-collection-heading{gap:10px;margin-bottom:20px}.account-studio .personal-trade-overview,.account-studio .personal-services{margin-top:36px;padding-top:24px}.personal-section-heading h2,.personal-services h2{font-size:22px}.personal-order-shortcuts{gap:0;padding:12px 0}.personal-order-shortcuts button{font-size:14px;min-height:76px}.personal-trade-links,.personal-service-links{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 24px}.personal-trade-links button,.personal-service-links button{font-size:15px;min-height:58px}.personal-page.account-studio .mobile-account-logout{width:auto;background:transparent;border-radius:0;padding:8px 0}.personal-sync{flex-wrap:wrap}}
@media(max-width:359px){.personal-page.account-studio{padding-left:16px;padding-right:16px}.personal-page.account-studio .personal-avatar{width:52px;height:52px}.personal-page.account-studio .personal-identity{gap:10px}.personal-page.account-studio .personal-name{font-size:24px}.personal-page.account-studio .personal-edit{padding:8px 10px}.account-studio .personal-content-tab{font-size:18px}.account-studio .personal-collection-nav{gap:18px}}
</style>
