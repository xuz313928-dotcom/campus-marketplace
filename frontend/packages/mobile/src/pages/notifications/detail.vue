<template>
  <view class="page notification-detail-page">
    <view class="notification-navigation"><button class="notification-back" @click="back" aria-label="返回系统通知"><uni-icons type="left" :size="17" color="currentColor"/><text>系统通知</text></button></view>
    <StatePanel v-if="!auth.accessToken" title="登录后查看通知" action-text="去登录" @action="login"/>
    <StatePanel v-else-if="loading" state="loading" :title="goodsTarget?'正在打开商品':'正在读取通知'"/>
    <StatePanel v-else-if="error" state="error" title="这条通知暂时无法查看" :description="error" action-text="重新读取" @action="load"/>
    <article v-else-if="notice" class="notification-article">
      <view class="notification-article-meta"><text class="notification-category">{{notificationCategory(notice)}}</text><text>{{time(notice.createdAt)}}</text></view>
      <text class="notification-article-title" role="heading" aria-level="1">{{notice.title}}</text>
      <text class="notification-article-body" selectable>{{notice.content}}</text>
      <view v-if="readError" class="notification-read-error" role="alert"><text>{{readError}}</text><button :disabled="marking" :loading="marking" @click="markRead">重试标记已读</button></view>
      <view v-if="target" class="notification-article-footer"><text v-if="redirectError" class="notification-read-error" role="alert">{{redirectError}}</text><button class="notification-related" :disabled="redirecting||marking" @click="openTarget"><text>{{redirectError&&goodsTarget?'重试打开商品':notificationActionLabel(notice)}}</text><uni-icons type="right" :size="17" color="currentColor"/></button></view>
    </article>
  </view>
</template>
<script setup>
import {ref,computed,watch,onBeforeUnmount} from 'vue';
import {onLoad,onShow,onHide} from '@dcloudio/uni-app';
import {auth,request,go,time,notify} from '../../lib/api';
import {createPageSession,pageAccount} from '../../lib/page-session.mjs';
import {notificationId,notificationTarget,notificationCategory,notificationActionLabel} from '../../lib/notifications.mjs';
import StatePanel from '../../components/StatePanel.vue';
const noticeId=ref(''),notice=ref(null),loading=ref(false),error=ref(''),readError=ref(''),marking=ref(false),redirecting=ref(false),redirectError=ref('');
const target=computed(()=>notice.value?notificationTarget(notice.value):'');
const goodsTarget=computed(()=>/^\/pages\/goods\/detail\?id=[1-9]\d{0,18}$/.test(target.value)?target.value:'');
const session=createPageSession(()=>pageAccount(auth));let visible=false,version=0;
function reset(){session.invalidate();version++;notice.value=null;loading.value=false;error.value='';readError.value='';marking.value=false;redirecting.value=false;redirectError.value='';}
watch(()=>pageAccount(auth),()=>{reset();if(visible&&auth.accessToken)void load();},{flush:'sync'});
function back(){
 const pages=typeof getCurrentPages==='function'?getCurrentPages():[],previous=pages[pages.length-2];
 if(previous?.route==='pages/notifications/index')uni.navigateBack({delta:1,fail:()=>go('/pages/notifications/index')});
 else go('/pages/notifications/index');
}
function login(){go('/pages/auth/index?redirect='+encodeURIComponent('/pages/notifications/detail?id='+noticeId.value));}
async function load(){
 if(!visible||!auth.accessToken)return;
 const current=++version,ticket=session.capture();notice.value=null;readError.value='';error.value='';redirectError.value='';redirecting.value=false;
 if(!notificationId(noticeId.value)){error.value='通知链接不完整，请返回系统通知重新打开。';loading.value=false;return;}
 loading.value=true;
 try{
  const value=await request('/notifications/'+encodeURIComponent(noticeId.value));
  if(!visible||current!==version||!session.isCurrent(ticket))return;
  if(notificationId(value?.id)!==noticeId.value||typeof value.title!=='string'||typeof value.content!=='string'||!['UNREAD','READ'].includes(value.status))throw new Error('通知内容未完整返回，请重试');
  notice.value=value;if(goodsTarget.value)await openTarget();else void markRead();
 }catch(e){if(visible&&current===version&&session.isCurrent(ticket))error.value=e.message||'通知不存在或已删除，请返回通知列表。';}
 finally{if(current===version&&session.isCurrent(ticket))loading.value=false;}
}
async function openTarget(){
 if(!visible||!auth.accessToken||!target.value||redirecting.value)return;
 if(!goodsTarget.value){go(target.value);return;}
 const path=goodsTarget.value,current=version,ticket=session.capture();
 await markRead();
 if(!visible||current!==version||!session.isCurrent(ticket)||goodsTarget.value!==path)return;
 if(readError.value)notify('已读状态暂未同步');
 redirecting.value=true;redirectError.value='';
 const failed=()=>{if(visible&&current===version&&session.isCurrent(ticket)){redirecting.value=false;redirectError.value='商品页面暂未打开，请重试';}};
 // 替换中转页：从通知列表进入商品后，返回时直接回列表。
 try{uni.redirectTo({url:path,fail:failed});}catch(e){failed();}
}
async function markRead(){
 if(!visible||!auth.accessToken||marking.value||notice.value?.status!=='UNREAD')return;
 const current=version,ticket=session.capture(),item=notice.value;marking.value=true;readError.value='';
 try{
  await request('/notifications/mark-read','PUT',[noticeId.value]);
  if(visible&&current===version&&session.isCurrent(ticket)&&notice.value===item)item.status='READ';
 }catch(e){if(visible&&current===version&&session.isCurrent(ticket))readError.value='通知已打开，已读状态暂未同步。';}
 finally{if(current===version&&session.isCurrent(ticket))marking.value=false;}
}
onLoad(options=>{reset();noticeId.value=notificationId(String(options.id||''));});
onShow(()=>{visible=true;void load();});
onHide(()=>{visible=false;session.invalidate();version++;loading.value=false;marking.value=false;redirecting.value=false;});
onBeforeUnmount(()=>{visible=false;reset();});
</script>
<style scoped>
.page.notification-detail-page{box-sizing:border-box;width:100%;max-width:900px;min-height:calc(100dvh - var(--web-header-height,var(--window-top,44px)));margin:0 auto;padding:24px 28px 72px;background:var(--brand-paper);color:var(--brand-ink)}
.notification-navigation{margin:0 0 30px}.notification-detail-page .notification-back{display:inline-flex;align-items:center;gap:7px;min-height:44px;margin:0;padding:0 8px 0 0;border:0;border-radius:0;background:transparent;color:var(--brand-muted);font-size:15px;line-height:1.5}.notification-back::after,.notification-related::after{border:0}.notification-detail-page button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}
.notification-article{display:block;max-width:720px;margin:0 auto}.notification-article-meta{display:flex;align-items:center;flex-wrap:wrap;gap:10px 18px;color:var(--brand-muted);font-size:14px;line-height:1.6}.notification-category{color:var(--brand-accent-ink);font-weight:550}.notification-article-title{display:block;margin:18px 0 28px;font-size:30px;font-weight:700;letter-spacing:-.02em;line-height:1.45;overflow-wrap:anywhere}.notification-article-body{display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-size:17px;line-height:1.95;color:var(--brand-ink)}
.notification-article-footer{margin-top:44px;padding-top:24px;border-top:1px solid var(--brand-line)}.notification-detail-page .notification-related{display:inline-flex;align-items:center;justify-content:center;gap:24px;min-height:48px;margin:0;padding:10px 20px;border:1px solid var(--brand-line);border-radius:999px;background:var(--brand-paper);color:var(--brand-ink);font-size:16px;font-weight:550;line-height:1.5}
.notification-read-error{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;margin-top:28px;padding:14px 16px;background:var(--brand-canvas);border-radius:8px;color:var(--brand-muted);font-size:14px;line-height:1.65}.notification-detail-page .notification-read-error button{min-height:44px;margin:0;padding:8px 0;background:transparent;color:var(--brand-accent-ink);font-size:14px}
@media(max-width:600px){.page.notification-detail-page{padding:16px 20px 48px}.notification-navigation{margin-bottom:20px}.notification-article-title{font-size:25px;margin-top:16px;margin-bottom:24px}.notification-article-body{font-size:16px;line-height:1.95}.notification-article-footer{margin-top:32px}.notification-article-meta{gap:8px 14px}}
</style>
