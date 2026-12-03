<template>
  <view class="page customer-page narrow updates-page">
    <PageHeader title="系统通知">
      <template #actions><button class="text-button" :disabled="loading||busy" @click="load(true)">刷新</button></template>
    </PageHeader>
    <StatePanel v-if="!auth.accessToken" title="登录后查看通知" action-text="去登录" @action="go('/pages/auth/index')" />
    <template v-else>
      <view class="notification-summary"><view class="summary-symbol"><uni-icons type="notification-filled" :size="23" color="var(--brand-accent-ink)" /></view><view class="grow"><text class="summary-title">{{unread===null?(countError?'未读数量暂未同步':'正在同步通知'):unread>0?unread+' 条未读通知':'暂时没有未读通知'}}</text></view><button class="read-all" :disabled="busy||loading||unread===0" :loading="busy" @click="markAll">全部已读</button></view>
      <view v-if="countError" class="notification-warning"><text>{{countError}}</text><button class="text-button" @click="loadCount">重试</button></view>
      <view class="notification-tabs"><uni-segmented-control :current="filterIndex" :values="['全部','未读','已读']" style-type="text" active-color="var(--brand-accent-ink)" @clickItem="changeFilter" /></view>
      <StatePanel v-if="error" state="error" title="通知加载失败" :description="error" action-text="重新加载" @action="load(true)" />
      <view v-if="actionError" class="notification-warning">{{actionError}}</view>
      <StatePanel v-if="loading&&!items.length" state="loading" title="正在同步通知" />
      <StatePanel v-else-if="!items.length&&!error" :title="filterIndex===1?'未读通知已看完':'这里还没有通知'"  />
      <view v-for="item in items" :key="item.id" :class="['notification-card',item.status==='UNREAD'&&'is-unread']">
        <button v-scroll-reveal="{key:'notification:'+item.id,replay:true,stagger:true}" class="notification-open" :disabled="busy" @click="open(item)"><view class="notification-meta"><view class="row"><view v-if="item.status==='UNREAD'" class="unread-dot" /><text>{{notificationCategory(item)}}</text></view><text>{{time(item.createdAt)}}</text></view><text class="notification-title">{{item.title}}</text><text v-if="selected?.id!==item.id" class="notification-preview">{{item.content}}</text><view class="notification-footer"><uni-icons :type="selected?.id===item.id?'up':'right'" :size="13" color="var(--brand-muted)" /></view></button>
        <view v-if="selected?.id===item.id" class="notification-content"><text class="safe-text">{{item.content}}</text><button v-if="notificationTarget(item)" class="secondary notification-link" :disabled="busy" @click="go(notificationTarget(item))">查看相关详情<uni-icons type="right" :size="13" color="var(--brand-muted)" /></button></view>
      </view>
      <view v-if="selected&&filterIndex===1&&selected.status==='READ'" class="notification-card"><view class="notification-content"><text class="notification-title">{{selected.title}}</text><text class="safe-text">{{selected.content}}</text><view class="notification-footer">已标记为已读，可在“全部”或“已读”中再次查看</view><button v-if="notificationTarget(selected)" class="secondary notification-link" @click="go(notificationTarget(selected))">查看相关详情</button></view></view>
      <button v-if="hasMore" class="secondary full" :loading="loading" :disabled="loading||busy" @click="load(false)">加载更多</button>
    </template>
  </view>
</template>
<script setup>
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import { ref, watch } from 'vue';
import { onShow, onHide } from '@dcloudio/uni-app';
import { auth, request, query, go, time, notify } from '../../lib/api';
import { createPageSession, pageAccount } from '../../lib/page-session.mjs';
import { notificationTarget, notificationCategory } from '../../lib/notifications.mjs';
import PageHeader from '../../components/PageHeader.vue';
import StatePanel from '../../components/StatePanel.vue';
const items=ref([]),unread=ref(null),filterIndex=ref(0),page=ref(0),hasMore=ref(false),selected=ref(null),loading=ref(false),busy=ref(false),error=ref(''),countError=ref(''),actionError=ref('');
const session=createPageSession(()=>pageAccount(auth));
let loadVersion=0,countVersion=0;
function reset(){
  session.invalidate();loadVersion++;countVersion++;items.value=[];unread.value=null;page.value=0;hasMore.value=false;selected.value=null;loading.value=false;busy.value=false;error.value='';countError.value='';actionError.value='';filterIndex.value=0;
}
watch(()=>pageAccount(auth),reset,{flush:'sync'});
async function loadCount(){
  if(!auth.accessToken)return;
  const ticket=session.capture(),version=++countVersion;countError.value='';
  try{const value=await request('/notifications/unread-count');if(session.isCurrent(ticket)&&version===countVersion)unread.value=Math.max(0,Number(value)||0);}
  catch(e){if(session.isCurrent(ticket)&&version===countVersion){unread.value=null;countError.value='未读数量暂未同步，请重试';}}
}
async function load(resetPage=true){
  if(!auth.accessToken||(!resetPage&&(loading.value||!hasMore.value)))return;
  const ticket=session.capture(),version=++loadVersion,next=resetPage?0:page.value+1;
  loading.value=true;error.value='';
  if(resetPage){items.value=[];page.value=0;hasMore.value=false;loadCount();}
  try{
    const result=await request('/notifications'+query({status:['','UNREAD','READ'][filterIndex.value],page:next,size:20}));
    if(!session.isCurrent(ticket)||version!==loadVersion)return;
    const combined=resetPage?result.content||[]:[...items.value,...(result.content||[])];
    items.value=[...new Map(combined.map(item=>[String(item.id),item])).values()];page.value=next;hasMore.value=result.last===false;
  }catch(e){if(session.isCurrent(ticket)&&version===loadVersion)error.value=e.message;}
  finally{if(session.isCurrent(ticket)&&version===loadVersion)loading.value=false;}
}
function changeFilter(event){
  if(busy.value||event.currentIndex===filterIndex.value)return;
  filterIndex.value=event.currentIndex;selected.value=null;actionError.value='';return load(true);
}
async function open(item){
  if(busy.value||!auth.accessToken)return;
  selected.value=selected.value?.id===item.id?null:item;
  if(item.status!=='UNREAD')return;
  const ticket=session.capture();busy.value=true;actionError.value='';
  try{
    await request('/notifications/mark-read','PUT',[item.id]);
    if(!session.isCurrent(ticket))return;
    item.status='READ';selected.value=item;
    if(filterIndex.value===1)await load(true);else await loadCount();
  }catch(e){if(session.isCurrent(ticket))actionError.value='已展开通知，但标记已读失败：'+e.message;}
  finally{if(session.isCurrent(ticket))busy.value=false;}
}
async function markAll(){
  if(busy.value||loading.value||unread.value===0||!auth.accessToken)return;
  const ticket=session.capture();busy.value=true;actionError.value='';
  try{
    await request('/notifications/mark-all-read','PUT');
    if(!session.isCurrent(ticket))return;
    selected.value=null;notify('已将当前通知全部标为已读');await load(true);
  }catch(e){if(session.isCurrent(ticket))actionError.value=e.message;}
  finally{if(session.isCurrent(ticket))busy.value=false;}
}
onShow(()=>load(true));
onHide(()=>{session.invalidate();loadVersion++;countVersion++;loading.value=false;busy.value=false;});
</script>
<style scoped>
.notification-summary{display:flex;align-items:center;gap:12px;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:8px;padding:17px 16px}.summary-symbol{display:flex;align-items:center;justify-content:center;flex-shrink:0;width:44px;height:44px;border-radius:8px;background:var(--brand-fill)}.summary-title{display:block;font-size:14px;font-weight:650;color:var(--brand-ink)}.summary-note{display:block;font-size:14px;color:var(--brand-muted);margin-top:5px}.read-all{padding:8px 0 8px 8px;min-height:36px;margin:0;font-size:14px;background:transparent;color:var(--brand-accent-ink);font-weight:500;flex-shrink:0}.notification-tabs{margin:17px 0}.notification-card{background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:8px;margin-bottom:12px;overflow:hidden}.notification-open{width:100%;background:transparent;text-align:left;padding:17px 18px;border-radius:0;font-weight:400}.notification-meta,.notification-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:14px;color:var(--brand-muted)}.notification-meta .row{gap:5px}.unread-dot{width:6px;height:6px;border-radius:50%;background:var(--brand-accent);color:var(--brand-paper)}.notification-title{display:block;font-size:14px;font-weight:600;line-height:1.6;color:var(--brand-ink);margin:11px 0 6px}.notification-preview{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;line-height:1.7;color:var(--brand-muted)}.notification-footer{margin-top:13px}.notification-content{padding:0 18px 18px;font-size:14px;line-height:1.85;color:var(--brand-muted)}.notification-content .safe-text{display:block;overflow-wrap:anywhere;white-space:pre-wrap}.notification-content>.notification-title{padding-top:16px}.notification-link{display:flex;align-items:center;justify-content:center;gap:5px;margin:16px 0 0;min-height:38px;font-size:14px;font-weight:500}.notification-warning{display:flex;align-items:center;justify-content:space-between;padding:10px 4px;font-size:14px;line-height:1.7;color:var(--brand-warning)}.notification-end{display:block;text-align:center;padding:18px;font-size:14px;color:var(--brand-muted)}.is-unread{border-color:var(--brand-line)}
@media(max-width:380px){.notification-summary{gap:8px;padding:14px 12px}.summary-symbol{width:36px;height:36px}.summary-title{font-size:14px}.summary-note{font-size:14px}.read-all{font-size:14px}}
</style>
