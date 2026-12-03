<template>
  <view class="page messages-page">
    <PageHeader v-if="webPortal" title="消息与预约" />
    <view class="hub-switch">
      <view class="hub-switch-tabs">
        <button role="button" tabindex="0" :class="['hub-switch-tab',activeSection==='messages'&&'is-selected']" :aria-pressed="activeSection==='messages'" aria-controls="message-conversations" @click="switchSection('messages')" @keydown.enter.space.prevent="switchSection('messages')">私信</button>
        <button role="button" tabindex="0" :class="['hub-switch-tab',activeSection==='reservations'&&'is-selected']" :aria-pressed="activeSection==='reservations'" aria-controls="message-reservations" @click="switchSection('reservations')" @keydown.enter.space.prevent="switchSection('reservations')">预约</button>
      </view>
      <view v-if="activeSection==='messages'&&(webPortal||auth.accessToken)" class="hub-actions">
        <button role="button" tabindex="0" class="hub-notice" aria-label="打开系统通知" @click="go('/pages/notifications/index')" @keydown.enter.prevent="go('/pages/notifications/index')"><uni-icons type="notification" :size="20" color="var(--brand-muted)"/><uni-badge v-if="notificationCount!==null&&notificationCount>0" class="hub-notice-badge" :text="String(notificationCount)" :max-num="99" size="small"/><text class="hub-notice-label">通知</text></button>
        <button role="button" tabindex="0" :class="['hub-icon',searchVisible&&'is-active']" :disabled="!auth.accessToken" :aria-expanded="!!searchVisible" aria-label="搜索会话" @click="toggleSearch" @keydown.enter.prevent="toggleSearch"><uni-icons type="search" :size="22" color="var(--brand-muted)"/></button>
        <button role="button" tabindex="0" class="hub-icon" :disabled="!auth.accessToken||loading" aria-label="刷新消息" @click="refresh" @keydown.enter.prevent="refresh"><uni-icons type="refreshempty" :size="21" color="var(--brand-muted)"/></button>
      </view>
    </view>
    <view v-if="!webPortal&&!auth.accessToken" class="hub-login">
      <view class="hub-login-icon" aria-hidden="true"><uni-icons :type="activeSection==='reservations'?'calendar':'chatbubble'" :size="29" color="var(--brand-accent-ink)"/></view>
      <text class="hub-login-title" role="heading" aria-level="2">{{activeSection==='reservations'?'登录后查看预约':'登录后查看私信'}}</text>
      <button class="hub-login-button" role="button" tabindex="0" @click="openLogin" @keydown.enter.space.prevent="openLogin">登录</button>
    </view>
    <template v-else-if="activeSection==='messages'">
    <view id="message-conversations" class="inbox-panel">
      <view class="inbox-toolbar">
        <view class="inbox-tabs">
          <button role="button" tabindex="0" :class="['inbox-tab', !unreadOnly && 'is-selected']" :aria-pressed="!unreadOnly" @click="unreadOnly=false" @keydown.enter.prevent="unreadOnly=false">全部</button>
          <button role="button" tabindex="0" :class="['inbox-tab', unreadOnly && 'is-selected']" :aria-pressed="unreadOnly" @click="unreadOnly=true" @keydown.enter.prevent="unreadOnly=true">未读</button>
        </view>

      </view>
      <template v-if="auth.accessToken">
        <view v-if="searchVisible" class="inbox-search"><uni-search-bar v-model="searchText" :focus="searchShown" placeholder="搜索已加载的联系人、消息" :radius="10" bg-color="var(--brand-paper)" text-color="var(--brand-ink)" cancel-button="always" cancel-text="取消" :maxlength="100" @cancel="closeSearch" /></view>

        <view v-if="navigationError" class="inline-error" role="alert">{{navigationError}}</view>
        <view v-if="syncError" class="inline-error" role="status">{{syncError}}</view>
        <view v-if="error" class="inbox-state"><StatePanel state="error" title="私信暂未同步" :description="error" action-text="重新加载" compact @action="refresh" /></view>
        <view v-else-if="loading" class="inbox-state"><StatePanel state="loading" title="正在同步私信" compact /></view>
        <view v-else-if="loaded && !items.length" class="inbox-empty">
          <view class="empty-symbol"><uni-icons type="chatbubble" :size="34" color="var(--brand-accent-ink)" /><view class="empty-dot" /></view>
          <text class="empty-title">暂无私信</text>
          
          <button role="button" tabindex="0" class="browse-button" @click="go('/pages/home/index')" @keydown.enter.prevent="go('/pages/home/index')">去逛集市<uni-icons type="right" :size="13" color="var(--brand-ink)" /></button>
        </view>
        <view v-else-if="loaded && !visibleItems.length" class="filtered-empty">
          <uni-icons :type="searchText.trim()?'search':'chatbubble'" :size="29" color="var(--brand-muted)" />
          <text>{{searchText.trim()?'没有找到匹配的会话':hasMore?'已加载的会话中暂无未读':'没有未读私信'}}</text>
          <button role="button" tabindex="0" class="clear-filter" @click="clearFilters" @keydown.enter.prevent="clearFilters">查看全部会话</button>
        </view>
        <view v-if="visibleItems.length" class="conversation-list">
          <button role="button" tabindex="0" v-for="entry in visibleItems" :key="entry.conversationId" v-scroll-reveal="{key:'conversation:'+entry.conversationId,replay:true,stagger:true}" :class="['conversation-row', unreadCount(entry.unreadCount)>0 && 'is-unread']" :disabled="navigating" @click="openConversation(entry)" @keydown.enter.prevent="openConversation(entry)">
            <view class="conversation-avatar-wrap"><view class="conversation-avatar">
              <image v-if="entry.otherAvatar && !failedAvatars[entry.conversationId]" :src="media(entry.otherAvatar)" mode="aspectFill" @error="failedAvatars[entry.conversationId]=true" />
              <text v-else>{{conversationName(entry).slice(0,1).toUpperCase()}}</text>
            </view><view v-if="unreadCount(entry.unreadCount)>0" class="conversation-badge"><uni-badge :text="String(unreadCount(entry.unreadCount))" :max-num="99" size="small"/></view></view>
            <view class="conversation-body">
              <view class="conversation-heading"><text class="conversation-name">{{conversationName(entry)}}</text><text v-if="messageTime(entry.lastMessageTime, displayNow)" class="conversation-time">{{messageTime(entry.lastMessageTime, displayNow)}}</text></view>
              <view class="conversation-bottom"><text class="conversation-preview">{{messagePreview(entry)}}</text></view>
            </view><view class="conversation-open" aria-hidden="true"><uni-icons type="right" :size="18" color="var(--brand-muted)"/></view>
          </button>
        </view>
        <view v-if="moreError" class="more-error" role="alert">{{moreError}}</view>
        <button role="button" tabindex="0" v-if="hasMore && !loading" class="load-more" :disabled="loadingMore" @click="loadMore" @keydown.enter.prevent="loadMore">{{loadingMore?'正在加载…':moreError?'重新加载更多':filterActive?'加载更多会话继续查找':'加载更多会话'}}<uni-icons v-if="!loadingMore" type="bottom" :size="12" color="var(--brand-muted)" /></button>

      </template>
      <view v-else class="inbox-state guest-state"><StatePanel title="登录后查看私信" icon="chatbubble" action-text="去登录" @action="go('/pages/auth/index')" /></view>
    </view>

    </template>
    <view v-else id="message-reservations" class="message-reservations">
      <ReservationInbox :active="active&&activeSection==='reservations'" compact />
    </view>
  </view>
</template>

<script setup>
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
import {rememberConversationEntry} from '../../lib/conversation-entry.mjs';
import PageHeader from '../../components/PageHeader.vue';
import {consumeTabContext} from '../../lib/tab-context.mjs';
import { syncDesktopFilters,listenDesktopTabOptions } from '../../lib/desktop-context.mjs';
import { ref, computed, watch } from 'vue';
import { onShow, onHide, onUnload, onLoad } from '@dcloudio/uni-app';
import { auth, request, go, media } from '../../lib/api';
import { pageAccount, createPageSession } from '../../lib/page-session.mjs';
import { usePagedList, pageInfo } from '../../lib/paged-list.mjs';
import { messageTime, messagePreview, unreadCount, positiveId, conversationName, matchesConversation } from '../../lib/message-inbox.mjs';
import StatePanel from '../../components/StatePanel.vue';
import ReservationInbox from '../../components/ReservationInbox.vue';

const active=ref(false), activeSection=ref('messages'), searchText=ref(''), unreadOnly=ref(false), failedAvatars=ref({}), displayNow=ref(new Date());
const navigating=ref(false), navigationError=ref(''),searchShown=ref(false);
const searchVisible=computed(()=>searchShown.value||!!searchText.value.trim());
const notificationCount=ref(null),notificationError=ref(''),noticeLoading=ref(false);
const noticeDescription=computed(()=>noticeLoading.value?'正在同步系统通知':notificationCount.value===null?'系统通知暂未同步，请重试':notificationCount.value>0?notificationCount.value+' 条系统通知待查看':'系统通知已读');
function closeSearch(){if(!active.value||activeSection.value!=='messages')return;searchShown.value=false;searchText.value='';uni.hideKeyboard?.();}
function toggleSearch(){if(!active.value||activeSection.value!=='messages'||!auth.accessToken)return;if(searchVisible.value)closeSearch();else searchShown.value=true;}
const session=createPageSession(()=>pageAccount(auth));
let syncVersion=0,syncTimer,stopDesktopOptions=()=>{},noticeVersion=0,initialSection='messages';
const syncing=ref(false),syncError=ref('');
const SYNC_INTERVAL_MS=8000;
const pager=usePagedList({
  account:()=>active.value?pageAccount(auth):'',
  path:page=>'/messages/conversations?size=30&page='+page,
  key:entry=>entry.conversationId,
  request:readConversationPage,
});
const {items,total,loading,loadingMore,error,moreError,hasMore,page}=pager;
const loaded=computed(()=>page.value>=0);
const visibleItems=computed(()=>items.value.filter(entry=>matchesConversation(entry,searchText.value,unreadOnly.value)));
const filterActive=computed(()=>!!searchText.value.trim()||unreadOnly.value);

async function readConversationPage(path){
  const result=await request(path);
  if(!result||!Array.isArray(result.content)||result.content.some(entry=>!entry||!positiveId(entry.conversationId)||!positiveId(entry.otherUserId)))throw new Error('会话数据未完整返回，请重试');
  return result;
}
function normalizeNotificationCount(raw){
  if(typeof raw!=='number'&&typeof raw!=='string')throw new Error('通知未读数量暂未同步');
  const text=String(raw).trim();
  if(!/^\d+$/.test(text))throw new Error('通知未读数量暂未同步');
  const value=Number(text);
  if(!Number.isSafeInteger(value)||value<0)throw new Error('通知未读数量暂未同步');
  return value;
}
async function loadNotificationCount(){
  if(!active.value||activeSection.value!=='messages'||!auth.accessToken){notificationCount.value=null;notificationError.value='';noticeLoading.value=false;return null;}
  if(noticeLoading.value)return notificationCount.value;
  const ticket=session.capture(),version=++noticeVersion;noticeLoading.value=true;notificationError.value='';
  try{
    const value=normalizeNotificationCount(await request('/notifications/unread-count'));
    if(session.isCurrent(ticket)&&version===noticeVersion)notificationCount.value=value;
    return value;
  }catch(error){
    if(session.isCurrent(ticket)&&version===noticeVersion){notificationCount.value=null;notificationError.value=error?.message||'通知未读数量暂未同步，请重试';}
    return null;
  }finally{if(session.isCurrent(ticket)&&version===noticeVersion)noticeLoading.value=false;}
}
function cancelSync(){syncVersion++;syncing.value=false;}
function stopSync(){clearInterval(syncTimer);syncTimer=undefined;cancelSync();}
function startSync(){
  stopSync();
  if(active.value&&activeSection.value==='messages'&&auth.accessToken)syncTimer=setInterval(syncInbox,SYNC_INTERVAL_MS);
}
// Only the latest 30 conversations are polled; loaded history remains available.
async function syncInbox(){
  if(!active.value||activeSection.value!=='messages'||!auth.accessToken||loading.value||loadingMore.value||syncing.value||navigating.value)return;
  if(!loaded.value){await refresh();return;}
  const ticket=session.capture(),version=++syncVersion;
  const current=()=>active.value&&activeSection.value==='messages'&&session.isCurrent(ticket)&&version===syncVersion;
  syncing.value=true;
  try{
    const [latest]=await Promise.allSettled([readConversationPage('/messages/conversations?size=30&page=0'),loadNotificationCount()]);
    if(!current())return;
    if(latest.status==='rejected')throw latest.reason;
    const result=latest.value,meta=pageInfo(result,0),ids=new Set(result.content.map(entry=>String(entry.conversationId)));
    const capacity=Math.max(30,(page.value+1)*30);
    items.value=[...result.content,...items.value.filter(entry=>!ids.has(String(entry.conversationId)))].slice(0,capacity);
    total.value=meta.total;
    if(result.totalElements!==undefined&&Number.isFinite(Number(result.totalElements)))hasMore.value=items.value.length<meta.total;
    else if(page.value===0)hasMore.value=meta.hasMore;
    displayNow.value=new Date();syncError.value='';
  }catch(e){if(current())syncError.value='私信暂未同步，稍后自动重试';}
  finally{if(current())syncing.value=false;}
}
function clearFilters(){searchText.value='';unreadOnly.value=false;}
async function refresh(){
  if(!active.value||activeSection.value!=='messages'||!auth.accessToken)return;
  if(loading.value)return;
  cancelSync();syncError.value='';displayNow.value=new Date();failedAvatars.value={};noticeVersion++;noticeLoading.value=false;
  const [chat]=await Promise.all([pager.reload(),loadNotificationCount()]);
  return chat;
}
function switchSection(section){
  if((section!=='messages'&&section!=='reservations')||section===activeSection.value)return;
  activeSection.value=section;searchShown.value=false;
  syncDesktopFilters('/pages/messages/index',{section:section==='reservations'?'reservations':null});
  uni.hideKeyboard?.();stopSync();pager.cancel();noticeVersion++;noticeLoading.value=false;
  if(active.value&&section==='messages'&&auth.accessToken){startSync();void refresh();}
}
function openLogin(){
  const destination='/pages/messages/index'+(activeSection.value==='reservations'?'?section=reservations':'');
  go('/pages/auth/index?redirect='+encodeURIComponent(destination));
}
function loadMore(){if(active.value&&activeSection.value==='messages'){cancelSync();return pager.more();}}
function navigate(url){
  if(!active.value||navigating.value)return;
  const ticket=session.capture();navigating.value=true;navigationError.value='';
  uni.navigateTo({url,
    fail:()=>{if(active.value&&session.isCurrent(ticket))navigationError.value='页面暂时未打开，请重试';},
    complete:()=>{if(active.value&&session.isCurrent(ticket))navigating.value=false;},
  });
}
function openService(path){
  if(!active.value||navigating.value)return;
  const value=String(path||'');
  const allowed=value==='/pages/orders/index'||value==='/pages/notifications/index'||value==='/pages/refunds/index'||value.startsWith('/pages/assistant/index?from=support');
  if(!allowed)return;
  if(!auth.accessToken){go('/pages/auth/index');return;}
  navigate(value);
}
function openConversation(entry){
  if(!active.value||activeSection.value!=='messages'||!auth.accessToken)return;
  const id=positiveId(entry?.conversationId),userId=positiveId(entry?.otherUserId);
  if(!id||!userId||userId===String(auth.user?.id)){navigationError.value='会话信息不完整，请刷新后重试';return;}
  const known=items.value.find(row=>String(row.conversationId)===id&&String(row.otherUserId)===userId);
  if(known)rememberConversationEntry(auth.accessToken,known);
  navigate('/pages/chat/index?conversationId='+id+'&userId='+userId+'&name='+encodeURIComponent(conversationName(entry)));
}
function stop(){
  active.value=false;searchShown.value=false;stopSync();pager.cancel();session.invalidate();noticeVersion++;noticeLoading.value=false;navigating.value=false;
}
watch(()=>pageAccount(auth),()=>{
  stopSync();syncError.value='';pager.cancel(true);session.invalidate();noticeVersion++;notificationCount.value=null;notificationError.value='';noticeLoading.value=false;navigationError.value='';navigating.value=false;
  failedAvatars.value={};searchShown.value=false;clearFilters();
  if(active.value&&activeSection.value==='messages'&&auth.accessToken){startSync();void refresh();}
},{flush:'sync'});
onLoad(options=>{initialSection=options?.section==='reservations'?'reservations':'messages';activeSection.value=initialSection;stopDesktopOptions=listenDesktopTabOptions('/pages/messages/index',options=>switchSection(options.section==='reservations'?'reservations':'messages'));});
onShow(()=>{
  const contextOptions=consumeTabContext('/pages/messages/index');
  const pages=typeof getCurrentPages==='function'?getCurrentPages():[];
  const pageOptions=pages.at(-1)?.options||{};
  if(contextOptions||webPortal){
    const options=contextOptions||pageOptions;
    activeSection.value=options?.section==='reservations'?'reservations':options?.section==='messages'?'messages':initialSection;
  }
  active.value=true;navigationError.value='';startSync();
  return refresh();
});
onHide(stop);
onUnload(()=>{stop();stopDesktopOptions();});
</script>

<style scoped>
.page.messages-page{width:100%;max-width:1180px;min-height:0;margin:0 auto;padding:32px 24px 48px;box-sizing:border-box;background:var(--brand-paper);color:var(--brand-ink)}
.messages-page :deep(.page-heading){display:flex;align-items:center;justify-content:space-between;margin:0 0 30px}.messages-page :deep(.page-heading-title){font-size:34px;font-weight:750;line-height:1.3;letter-spacing:-.035em}.messages-page .inbox-discover{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 0;background:transparent;font-size:16px;font-weight:550;white-space:nowrap}
:global(html:not(.campus-web) .page.messages-page){min-height:calc(100dvh - var(--window-top,44px) - var(--window-bottom,50px))}
.hub-switch{display:flex;align-items:center;justify-content:space-between;gap:20px;min-height:60px;margin:0;border-bottom:1px solid var(--brand-line);background:var(--brand-paper)}.hub-switch-tabs{display:flex;align-items:center;gap:30px}.messages-page .hub-switch-tab{position:relative;min-width:44px;min-height:60px;padding:16px 0;margin:0;border-radius:0;background:transparent;color:var(--brand-muted);font-size:18px;font-weight:550}.messages-page .hub-switch-tab.is-selected{color:var(--brand-accent-ink);font-weight:750}.messages-page .hub-switch-tab.is-selected:before{content:'';position:absolute;left:0;right:0;bottom:0;height:2px;background:var(--brand-accent)}.messages-page button::after{display:none}
.hub-actions{display:flex;align-items:center;gap:8px}.messages-page .hub-icon,.messages-page .hub-notice{position:relative;display:flex;align-items:center;justify-content:center;gap:7px;min-width:44px;min-height:44px;margin:0;padding:10px;background:transparent;border-radius:50%;font-size:15px;font-weight:550}.messages-page .hub-notice{border-radius:24px;padding:10px 14px}.hub-notice-badge{position:absolute;top:0;right:0}.messages-page .hub-icon.is-active{background:var(--brand-accent-soft)}
.inbox-panel{min-width:0;background:var(--brand-paper)}.inbox-toolbar{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:24px 0 16px}.inbox-tabs{display:flex;gap:8px}.messages-page .inbox-tab{display:flex;align-items:center;justify-content:center;min-height:44px;min-width:74px;padding:10px 20px;margin:0;border-radius:24px;background:transparent;color:var(--brand-muted);font-size:16px;font-weight:550}.messages-page .inbox-tab.is-selected{background:var(--brand-accent-soft);color:var(--brand-accent-ink);font-weight:700}
.inbox-search{padding:0 0 20px}.inbox-search :deep(.uni-searchbar){padding:0}.inbox-search :deep(.uni-searchbar__box){height:48px;border:1px solid var(--brand-line)}.inbox-search :deep(input),.inbox-search :deep(.uni-searchbar__text-placeholder),.inbox-search :deep(.uni-searchbar__cancel){font-size:16px}.messages-page .clear-filter{min-height:44px;padding:8px 0;background:transparent;color:var(--brand-accent-ink);font-size:15px;font-weight:550}
.conversation-list{padding:0;border-top:1px solid var(--brand-line)}.messages-page .conversation-row{display:flex;align-items:center;gap:20px;width:100%;min-width:0;min-height:104px;margin:0;padding:24px 16px;border-radius:0;border-bottom:1px solid var(--brand-line);background:var(--brand-paper);text-align:left;font-weight:400;line-height:1.5}.conversation-avatar-wrap{position:relative;flex:none;width:52px;height:52px}.conversation-avatar{display:flex;align-items:center;justify-content:center;width:100%;height:100%;overflow:hidden;border-radius:50%;background:var(--brand-accent-soft);color:var(--brand-accent-ink);font-size:24px;font-weight:700}.conversation-avatar image{width:100%;height:100%;display:block}.conversation-badge{position:absolute;top:-4px;right:-4px;z-index:1}.conversation-body{flex:1;min-width:0}.conversation-heading{display:flex;align-items:center;justify-content:space-between;gap:20px;min-width:0}.conversation-name{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:18px;font-weight:650;color:var(--brand-ink)}.conversation-time{flex:none;color:var(--brand-muted);font-size:13px;font-variant-numeric:tabular-nums}.conversation-bottom{display:flex;min-width:0;margin-top:8px}.conversation-preview{display:block;flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:16px;color:var(--brand-muted)}.conversation-open{display:flex;align-items:center;gap:12px;flex-shrink:0;margin-left:24px;color:var(--brand-accent-ink);font-size:16px;font-weight:600}.is-unread .conversation-preview{color:var(--brand-ink);font-weight:550}
.inbox-state{padding:24px 0}.inbox-state :deep(.state-panel){min-height:180px;margin:0;padding:24px 0;border:0;border-radius:0;background:transparent;box-shadow:none}.inline-error,.more-error{padding:14px 16px;margin:12px 0;background:var(--brand-accent-soft);color:var(--brand-danger);font-size:15px;line-height:1.7;overflow-wrap:anywhere}.inbox-empty{display:flex;flex-direction:column;align-items:flex-start;padding:36px 0 20px}.empty-symbol{margin-bottom:18px}.empty-title{font-size:28px;font-weight:700}.empty-description{font-size:16px;margin-top:12px;color:var(--brand-muted)}.empty-dot{display:none}.messages-page .browse-button{display:flex;align-items:center;justify-content:center;gap:10px;min-height:48px;margin-top:24px;padding:12px 24px;border-radius:24px;background:var(--brand-ink);color:var(--brand-paper);font-size:16px;font-weight:600}.filtered-empty{display:flex;flex-direction:column;align-items:flex-start;gap:14px;padding:30px 0 20px;font-size:20px;font-weight:600}.messages-page .load-more{display:flex;align-items:center;justify-content:center;gap:10px;min-height:48px;margin:20px auto 0;padding:12px 24px;border:1px solid var(--brand-line);border-radius:24px;background:var(--brand-paper);font-size:16px;font-weight:550}.messages-page button:focus-visible{outline:2px solid var(--brand-accent-ink);outline-offset:4px}
.message-reservations{padding-top:24px}
.messages-page :deep(.reservation-inbox){padding:0 0 24px;background:transparent}
.messages-page :deep(.reservation-mobile-tools){grid-template-columns:160px 160px 1fr;gap:12px;margin-bottom:24px}
.messages-page :deep(.reservation-mobile-refresh){justify-self:end;background:transparent}
.messages-page :deep(.status-select select),.messages-page :deep(.status-select-label){padding-left:14px;border:1px solid var(--brand-line);border-radius:8px;background:var(--brand-paper);font-size:15px}
.messages-page :deep(.reservation-list){gap:16px}
.messages-page :deep(.reservation-card){padding:20px;border:1px solid var(--brand-line);border-radius:12px;background:var(--brand-paper);box-shadow:none}
.messages-page :deep(.reservation-main){gap:16px}
.messages-page :deep(.reservation-thumb){width:76px;height:76px;flex-basis:76px;border-radius:6px}
.messages-page :deep(.reservation-goods-title){font-size:17px;line-height:1.45;font-weight:650}
.messages-page :deep(.reservation-meta){font-size:14px;margin-top:8px}
.messages-page :deep(.reservation-status){padding:3px 8px;background:var(--brand-canvas);border-radius:5px;font-size:13px}
.messages-page :deep(.reservation-footer){margin-top:16px;padding-top:16px}
.messages-page :deep(.reservation-action){min-height:44px;padding:9px 16px;border:1px solid var(--brand-line);border-radius:22px;font-size:14px}
.messages-page :deep(.reservation-action.secondary){background:var(--brand-paper);color:var(--brand-ink)}
.messages-page :deep(.reservation-action.primary){border-color:var(--brand-ink);background:var(--brand-ink)!important;color:var(--brand-paper)!important}
.messages-page :deep(.reservation-price text:last-child){font-size:19px}
@media(max-width:767px){.page.messages-page{padding:24px 20px calc(36px + env(safe-area-inset-bottom))}.messages-page :deep(.page-heading){margin-bottom:24px}.messages-page :deep(.page-heading-title){font-size:34px}.messages-page .inbox-discover{font-size:15px;gap:5px}.hub-switch{gap:12px;min-height:56px}.hub-switch-tabs{gap:24px}.messages-page .hub-switch-tab{font-size:18px;min-height:56px;padding:14px 0}.hub-actions{gap:0}.messages-page .hub-icon{padding:10px;width:44px}.messages-page .hub-notice{padding:10px;width:44px}.hub-notice>.hub-notice-label{display:none}.inbox-toolbar{padding-top:18px}.messages-page .conversation-row{min-height:96px;gap:14px;padding:20px 0}.conversation-avatar-wrap{width:50px;height:50px}.conversation-avatar{font-size:21px}.conversation-name{font-size:18px}.conversation-preview{font-size:15px}.conversation-heading{gap:10px}.conversation-time{font-size:12px}.conversation-open{margin-left:0;gap:0}.conversation-open>text{display:none}}
@media(max-width:359px){.page.messages-page{padding-left:16px;padding-right:16px}.messages-page :deep(.page-heading-title){font-size:30px}.inbox-discover{font-size:14px!important}.hub-switch-tabs{gap:18px}.messages-page .hub-switch-tab{font-size:19px}.conversation-avatar-wrap{width:46px;height:46px}.conversation-name{font-size:17px}}
@media(hover:hover){.messages-page .conversation-row:hover{background:var(--brand-canvas)}.messages-page .conversation-row:hover .conversation-name{color:var(--brand-accent-ink)}.messages-page .hub-icon:hover,.messages-page .hub-notice:hover{background:var(--brand-accent-soft)}.inbox-discover:hover,.clear-filter:hover{transform:scale(1.04)}}
@media(prefers-reduced-motion:reduce){.messages-page button{transition:none!important}.inbox-discover:hover,.clear-filter:hover{transform:none}}
@media(max-width:767px){.messages-page :deep(.page-heading-title){font-size:30px}.message-reservations{padding-top:18px}.messages-page :deep(.reservation-mobile-tools){grid-template-columns:repeat(2,minmax(0,1fr)) 44px;gap:8px;margin-bottom:18px}.messages-page :deep(.reservation-card){padding:16px}.messages-page :deep(.reservation-thumb){width:64px;height:64px;flex-basis:64px}.messages-page :deep(.reservation-main){gap:12px}.messages-page :deep(.reservation-goods-title){font-size:16px}.messages-page :deep(.reservation-meta){font-size:14px}.messages-page :deep(.reservation-action){padding:9px 12px}}
@media(max-width:359px){.messages-page :deep(.reservation-card){padding:12px}.messages-page :deep(.reservation-goods-title){font-size:15px}.messages-page :deep(.reservation-status){padding:2px 5px;font-size:12px}.messages-page :deep(.reservation-meta){font-size:13px}.messages-page :deep(.reservation-action){padding:9px 10px;font-size:13px}}
</style>
