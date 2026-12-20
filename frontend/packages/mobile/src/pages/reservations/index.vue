<template>
  <view class="page customer-page meetups-page">
    <PageHeader title="线下预约"><template #actions><button class="online-link" @click="go(auth.accessToken?'/pages/orders/index':'/pages/auth/index')">线上订单</button><button class="refresh-button" :disabled="loading||!auth.accessToken" :aria-label="loading?'正在刷新预约':'刷新预约'" @click="load"><uni-icons type="refreshempty" size="20" color="var(--brand-ink)"/></button></template></PageHeader>
    <view class="reservation-controls">
      <view v-if="auth.accessToken" class="role-tabs" aria-label="交易身份"><button v-for="(label,index) in roleLabels" :key="label" :class="['role-tab',roleIndex===index&&'is-selected']" :aria-pressed="roleIndex===index" @click="changeRole({currentIndex:index})">{{label}}</button></view>
      <StatusSelect v-if="auth.accessToken" :model-value="activeFilter" :options="filters" label="筛选预约状态" @change="changeFilter"/>
    </view>
    <StatePanel v-if="!auth.accessToken" title="登录后查看预约"  action-text="去登录" @action="go('/pages/auth/index')"/>
    <template v-else>
      <view v-if="error&&items.length" class="sync-error"><text>刷新失败，以下为上次加载的记录。</text><button :disabled="loading" @click="load">重试</button></view>
      <StatePanel v-if="loading&&!items.length" state="loading" title="正在读取预约"/>
      <StatePanel v-else-if="error&&!items.length" state="error" title="预约暂时加载失败" :description="error" action-text="重新加载" @action="load"/>
      <StatePanel v-else-if="!visibleItems.length&&loaded" :title="activeFilter==='all'?'还没有预约记录':'暂时没有'+currentFilterLabel+'的预约'"  :action-text="activeFilter!=='all'?'查看全部预约':roleIndex===2?'发布闲置':'去集市看看'" @action="emptyAction"/>
      <view v-if="navigationError" class="navigation-error" role="alert">{{navigationError}}</view>
      <view class="reservation-list">
        <view v-for="item in renderedItems" :key="item.id" class="reservation-card" :class="{'is-closed':isClosed(item)}">
          <view class="reservation-header">
            <view class="counterparty"><image v-if="item.counterpartyAvatar&&!failedAvatars[item.id]" class="party-avatar" :src="media(item.counterpartyAvatar)" mode="aspectFill" @error="failedAvatars[item.id]=true"/><view v-else class="party-avatar avatar-placeholder"><uni-icons type="person-filled" size="14" color="var(--brand-muted)"/></view><text class="party-name">{{item.counterpartyName||reservationPartyLabel(item)}}</text><text v-if="item.counterpartyName" class="party-role">{{reservationPartyLabel(item)}}</text></view>
            <text :class="['reservation-status','tone-'+reservationTone(item)]">{{item.statusLabel||statusText(item.status)}}</text>
          </view>
          <button class="product-main" :disabled="navigating" :aria-label="(item.title||'预约商品')+'，查看预约详情'" @click="openReservation(item)">
            <view class="product-photo"><image v-if="item.goodsCoverImage&&!failedImages[item.id]" :src="media(item.goodsCoverImage)" mode="aspectFit" lazy-load @error="failedImages[item.id]=true"/><view v-else class="photo-placeholder"><uni-icons type="image" size="27" color="var(--brand-muted)"/><text>{{failedImages[item.id]?'图片暂不可用':'暂无商品图片'}}</text></view></view>
            <view class="product-copy"><text class="goods-title">{{item.title||'预约商品'}}</text><view class="amount-line"><text class="amount-label">约定金额</text><view v-if="reservationPrice(item)!==null" class="amount"><text class="currency">¥</text><text>{{reservationPrice(item)}}</text></view><text v-else class="price-missing">暂未提供</text></view></view>
          </button>
          <view class="meeting-details">
            <view class="meeting-row"><uni-icons type="calendar" size="14" color="var(--brand-muted)"/><text class="meeting-label">{{isClosed(item)?'原定时间':'见面时间'}}</text><text class="meeting-value meeting-time">{{time(item.meetupTime)}}</text></view>
            <view class="meeting-row place-row"><uni-icons type="location" size="14" color="var(--brand-muted)"/><text class="meeting-label">见面地点</text><text :class="['meeting-value',!expandedPlaces[item.id]&&'place-collapsed']">{{item.meetupPlace||'见面地点待确认'}}</text><button v-if="String(item.meetupPlace||'').length>22" class="expand-place" :aria-expanded="!!expandedPlaces[item.id]" @click="togglePlace(item)">{{expandedPlaces[item.id]?'收起':'展开'}}</button></view>
          </view>
          <view class="reservation-footer"><view v-if="reservationNeedsAction(item)" :class="['next-step','next-step-active']"><view class="step-dot"/><text>{{reservationListNextStep(item)}}</text></view><view class="card-actions"><button v-if="canContact(item)" class="contact-button" :disabled="navigating" @click="contact(item)"><uni-icons type="chatbubble" size="14" color="var(--brand-muted)"/><text>联系对方</text></button><button :class="['detail-button',reservationNeedsAction(item)&&'action-needed']" :disabled="navigating" @click="openReservation(item)">{{reservationActionLabel(item)}}</button></view></view>
        </view>
      </view>
      <button v-if="renderedItems.length<visibleItems.length" :key="renderedItems.length" ref="moreButton" class="reservation-more" @click="more">查看更多预约</button>
    </template>
  </view>
</template>
<script setup>
import PageHeader from '../../components/PageHeader.vue';
import StatusSelect from '../../components/StatusSelect.vue';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { onShow, onHide } from '@dcloudio/uni-app';
import StatePanel from '../../components/StatePanel.vue';
import { auth, request, query, go, media, time, statusText } from '../../lib/api';
import { reservationTone } from '../../lib/reservation-ui.mjs';
import { useReservationWindow, filters, reservationListNextStep, matchesReservationFilter, reservationActionLabel, reservationNeedsAction, reservationPartyLabel, reservationPrice } from '../../lib/reservation-list.mjs';
import { pageAccount, createPageSession } from '../../lib/page-session.mjs';

const roles=['','buyer','seller'],roleLabels=['全部预约','我买入的','我卖出的'];
const roleIndex=ref(0),activeFilter=ref('all'),items=ref([]),loading=ref(false),loaded=ref(false),error=ref('');
const expandedPlaces=ref({}),failedImages=ref({}),failedAvatars=ref({}),navigating=ref(false),navigationError=ref('');
const visibleItems=computed(()=>items.value.filter(item=>matchesReservationFilter(item,activeFilter.value)));
const {renderedItems,more,moreButton}=useReservationWindow(visibleItems,activeFilter,roleIndex);
const filterCounts=computed(()=>Object.fromEntries(filters.map(filter=>[filter.value,items.value.filter(item=>matchesReservationFilter(item,filter.value)).length])));
const currentFilterLabel=computed(()=>activeFilter.value==='all'?'预约':filters.find(filter=>filter.value===activeFilter.value)?.label||'预约');
let loadVersion=0,visible=false;
const account=()=>pageAccount(auth)?JSON.stringify([pageAccount(auth),auth.user?.campusId??'']):'';
const session=createPageSession(account);
async function load(){
  const version=++loadVersion,ticket=session.capture();error.value='';
  if(!auth.accessToken){items.value=[];loaded.value=false;loading.value=false;return;}
  loading.value=true;
  const current=()=>version===loadVersion&&session.isCurrent(ticket);
  try{
    const result=await request('/meetups'+query({role:roles[roleIndex.value]}));
    if(!current())return;
    if(!Array.isArray(result)||result.some(item=>!item||typeof item!=='object'||!validId(item.id)))throw new Error('预约数据未完整返回，请重新加载');
    items.value=result;loaded.value=true;failedImages.value={};failedAvatars.value={};
  }catch(e){if(current())error.value=e.message||'暂时无法读取预约，请稍后重试';}
  finally{if(current())loading.value=false;}
}
function changeRole(event){
  const index=event?.currentIndex;if(!Number.isInteger(index)||index<0||index>=roles.length||index===roleIndex.value)return;
  roleIndex.value=index;activeFilter.value='all';items.value=[];loaded.value=false;expandedPlaces.value={};return load();
}
function changeFilter(value){if(filters.some(filter=>filter.value===value)){activeFilter.value=value;expandedPlaces.value={};}}
function emptyAction(){if(activeFilter.value!=='all')changeFilter('all');else go(roleIndex.value===2?'/pages/publish/index':'/pages/home/index');}
function isClosed(item){return ['CANCELLED','REJECTED','EXPIRED'].includes(item.status);}
function validId(value){return (typeof value==='string'&&/^[1-9]\d*$/.test(value))||(typeof value==='number'&&Number.isSafeInteger(value)&&value>0);}
function currentItem(item){return visible&&!!auth.accessToken&&validId(item?.id)&&items.value.some(row=>String(row.id)===String(item.id));}
function canContact(item){return ['BUYER','SELLER'].includes(item.viewerRole)&&validId(item.counterpartyId)&&String(item.counterpartyId)!==String(auth.user?.id);}
function navigate(url){
  if(navigating.value)return;const ticket=session.capture();navigating.value=true;navigationError.value='';
  uni.navigateTo({url,fail:()=>{if(visible&&session.isCurrent(ticket))navigationError.value='页面暂时无法打开，请重试';},complete:()=>{if(session.isCurrent(ticket))navigating.value=false;}});
}
function openReservation(item){if(currentItem(item))navigate('/pages/reservations/detail?id='+encodeURIComponent(item.id));}
function contact(item){if(!currentItem(item)||!canContact(item))return;const name=item.counterpartyName||(item.viewerRole==='BUYER'?'卖家':'买家');navigate('/pages/chat/index?userId='+encodeURIComponent(item.counterpartyId)+'&name='+encodeURIComponent(name)+(validId(item.goodsId)?'&goodsId='+encodeURIComponent(item.goodsId):''));}
function togglePlace(item){if(currentItem(item))expandedPlaces.value={...expandedPlaces.value,[item.id]:!expandedPlaces.value[item.id]};}
function reset(){session.invalidate();loadVersion++;items.value=[];error.value='';loading.value=false;loaded.value=false;roleIndex.value=0;activeFilter.value='all';expandedPlaces.value={};failedImages.value={};failedAvatars.value={};navigating.value=false;navigationError.value='';}
watch(account,()=>{reset();const version=loadVersion;Promise.resolve().then(()=>{if(visible&&auth.accessToken&&version===loadVersion)load();});},{flush:'sync'});
onShow(()=>{visible=true;navigating.value=false;return load();});
onHide(()=>{visible=false;session.invalidate();loadVersion++;loading.value=false;navigating.value=false;});
onBeforeUnmount(()=>{visible=false;reset();});
</script>
<style scoped>
.meetups-page{max-width:860px;padding:0 12px calc(28px + env(safe-area-inset-bottom));background:var(--brand-canvas);color:var(--brand-ink);min-height:100%;box-sizing:border-box}
.reservation-controls{position:sticky;top:var(--window-top,0px);z-index:5;margin:0 -12px;background:var(--brand-paper);border-bottom:1px solid var(--brand-line);border-radius:0;}
.reservation-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 18px 14px}
.channel-copy{display:flex;flex-direction:column;gap:3px}.channel-title{font-size:16px;line-height:1.3;font-weight:600;letter-spacing:-.5px;}.channel-note{font-size:14px;color:var(--brand-muted);}
.toolbar-actions{display:flex;align-items:center;gap:10px}.meetups-page .online-link,.meetups-page .refresh-button{display:flex;align-items:center;justify-content:center;min-height:36px;margin:0;padding:7px 10px;background:var(--brand-canvas);font-size:14px;color:var(--brand-muted);border-radius:8px;line-height:1.5;font-weight:400;gap:3px}.meetups-page .refresh-button{width:36px;padding:0}
.role-tabs{display:flex;gap:4px;max-width:420px;margin:0 16px 4px;padding:4px;background:var(--brand-canvas);border-radius:8px}.meetups-page .role-tab{flex:1;min-height:34px;padding:7px 6px;margin:0;border-radius:7px;background:transparent;color:var(--brand-muted);font-size:14px;font-weight:500;white-space:nowrap}.meetups-page .role-tab.is-selected{color:var(--brand-ink);background:var(--brand-paper);font-weight:700;box-shadow:none}
.status-scroll{white-space:nowrap;width:100%}.status-tabs{display:flex;justify-content:space-between;min-width:330px;padding:0 12px}.meetups-page .status-tab{position:relative;display:flex;align-items:center;justify-content:center;gap:4px;flex:1;min-height:51px;margin:0;padding:10px 5px 13px;border-radius:0;background:transparent;color:var(--brand-muted);font-size:14px;font-weight:400;white-space:nowrap}.meetups-page .status-tab.is-selected{color:var(--brand-ink);font-weight:700}.filter-count{font-size:14px;line-height:14px;min-width:14px;padding:0 2px;color:var(--brand-muted);background:var(--brand-fill);border-radius:4px;font-variant-numeric:tabular-nums}.tab-indicator{position:absolute;bottom:4px;left:50%;width:20px;height:4px;transform:translateX(-50%);border-radius:3px;background:var(--brand-accent);color:var(--brand-paper)}
.list-summary{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:42px;padding:6px 2px;font-size:14px;color:var(--brand-muted)}.list-summary>view{display:flex;align-items:center;gap:4px}.reservation-list{display:flex;flex-direction:column;gap:12px}.reservation-card{padding:13px;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:6px;overflow:hidden;margin-bottom:9px;}
.reservation-header{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;min-height:24px}.counterparty{display:flex;align-items:center;gap:6px;min-width:0;flex:1}.party-avatar{flex-shrink:0;width:23px;height:23px;border-radius:50%;background:var(--brand-fill)}.avatar-placeholder{display:flex;align-items:center;justify-content:center}.party-name{font-size:14px;font-weight:600;color:var(--brand-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.party-role{flex-shrink:0;font-size:14px;color:var(--brand-muted);border-left:1px solid var(--brand-line);padding-left:6px}.reservation-status{font-size:14px;font-weight:600;color:var(--brand-accent-ink);line-height:1.5;text-align:right;max-width:45%;flex-shrink:0}.tone-neutral{color:var(--brand-muted);font-weight:400}.tone-success{color:var(--brand-success)}.tone-danger{color:var(--brand-danger)}.tone-warning{color:var(--brand-warning)}
.meetups-page .product-main{display:flex;align-items:stretch;gap:13px;width:100%;margin:0;padding:0;border:0;border-radius:0;min-height:84px;background:transparent;text-align:left;font-weight:400;line-height:1.5}.product-photo{flex:0 0 84px;width:78px;height:78px;overflow:hidden;border-radius:4px;background:var(--brand-canvas);flex-basis:78px;}.product-photo image{display:block;width:100%;height:100%}.photo-placeholder{display:flex;flex-direction:column;gap:4px;align-items:center;justify-content:center;width:100%;height:100%;font-size:14px;color:var(--brand-muted)}.product-copy{display:flex;flex-direction:column;align-items:flex-start;min-width:0;flex:1;padding:1px 0}.goods-title{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:var(--brand-ink);font-size:15px;font-weight:600;line-height:21px;word-break:break-word}.product-tags{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:6px;font-size:14px;line-height:16px;color:var(--brand-muted)}.product-tags>text:first-child{border:1px solid var(--brand-line);border-radius:3px;padding:0 4px;color:var(--brand-muted)}.amount-line{display:flex;align-items:baseline;justify-content:flex-end;gap:6px;flex-wrap:wrap;width:100%;margin-top:auto;padding-top:8px}.amount-label{font-size:14px;color:var(--brand-muted)}.amount{display:flex;align-items:baseline;color:var(--brand-ink);font-size:22px;font-weight:750;line-height:1.15;font-variant-numeric:tabular-nums;letter-spacing:-.4px}.currency{font-size:14px;font-weight:600;margin-right:2px}.price-missing{font-size:14px;color:var(--brand-muted)}
.meeting-details{display:flex;flex-direction:column;gap:4px;margin-top:10px;padding:9px 10px;border:0;border-radius:4px;background:var(--brand-canvas);}.meeting-row{display:flex;align-items:flex-start;gap:6px;min-width:0;font-size:14px;line-height:18px}.meeting-row>:first-child{flex-shrink:0;margin-top:1px}.meeting-label{flex-shrink:0;color:var(--brand-muted);width:49px}.meeting-value{min-width:0;flex:1;color:var(--brand-muted);overflow-wrap:anywhere}.meeting-time{font-variant-numeric:tabular-nums}.place-collapsed{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.meetups-page .expand-place{display:flex;align-items:center;gap:2px;flex-shrink:0;min-height:24px;margin:-3px -3px -3px 0;padding:3px 3px 3px 6px;border-radius:0;background:transparent;color:var(--brand-muted);font-size:14px;line-height:18px;font-weight:400}
.reservation-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:0;margin-top:12px;border:0}.next-step{display:flex;align-items:baseline;gap:5px;flex:1;min-width:0;font-size:14px;color:var(--brand-muted);line-height:1.65}.step-dot{flex-shrink:0;width:4px;height:4px;border-radius:50%;background:var(--brand-fill);transform:translateY(-1px)}.next-step-active{color:var(--brand-accent-ink)}.next-step-active .step-dot{background:var(--brand-accent-soft);color:var(--brand-accent-ink)}.card-actions{display:flex;align-items:center;justify-content:flex-end;flex-shrink:0;gap:7px}.meetups-page .detail-button,.meetups-page .contact-button{display:flex;align-items:center;justify-content:center;gap:4px;min-height:34px;min-width:78px;margin:0;padding:7px 12px;border:1px solid var(--brand-line);border-radius:8px;background:var(--brand-paper);font-size:14px;color:var(--brand-muted);line-height:18px;font-weight:500}.meetups-page .detail-button{border-color:var(--brand-line);color:var(--brand-ink);font-weight:600}.meetups-page .detail-button.action-needed{background:var(--brand-accent);border-color:var(--brand-accent-line);color:var(--brand-paper)}.meetups-page .contact-button{font-weight:400}.is-closed .detail-button{border-color:var(--brand-line);color:var(--brand-muted)}.is-closed .next-step{color:var(--brand-muted)}
.sync-error{display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--brand-fill);border-radius:8px;margin-bottom:12px;font-size:14px;color:var(--brand-danger)}.sync-error text{flex:1}.meetups-page .sync-error button{min-height:30px;margin:0;padding:3px 8px;background:transparent;font-size:14px;color:var(--brand-danger)}.navigation-error{padding:9px 12px;margin-bottom:10px;background:var(--brand-fill);border-radius:8px;font-size:14px;color:var(--brand-danger)}.list-end{display:flex;align-items:center;justify-content:center;gap:10px;margin:27px 0 8px;font-size:14px;color:var(--brand-muted)}.list-end view{width:22px;height:1px;background:var(--brand-fill)}
@media(min-width:768px){.meetups-page{padding:0 24px 34px}.reservation-controls{margin:0 -24px;border-radius:0;}.reservation-toolbar{padding:22px 26px 15px}.channel-title{font-size:16px;font-weight:600;}.role-tabs{margin-left:24px;max-width:360px}.status-tabs{max-width:560px;padding-left:19px;justify-content:flex-start}.meetups-page .status-tab{flex:0 0 98px;font-size:14px}.list-summary{min-height:48px}.reservation-card{padding:13px;border-radius:6px;margin-bottom:9px;}.product-photo{width:78px;height:78px;flex-basis:78px;border-radius:4px;}.goods-title{font-size:16px;line-height:23px}.meetups-page .product-main{gap:16px}.product-copy{position:relative;padding-right:165px}.amount-line{position:absolute;right:0;top:0;width:155px;display:flex;flex-direction:column;align-items:flex-end;gap:5px;padding:0;margin:0}.amount{font-size:25px}.amount-label{font-size:14px}.meeting-details{margin-left:104px;margin-top:6px;padding-top:0;border-radius:4px;padding:9px 10px;background:var(--brand-canvas);}.meeting-row{font-size:14px}.meeting-label{width:58px}.reservation-footer{padding-top:0;margin-top:12px}.next-step{font-size:14px}.meetups-page .detail-button,.meetups-page .contact-button{min-height:36px;min-width:92px;font-size:14px}}
@media(max-width:420px){.reservation-footer{align-items:flex-start;flex-direction:column;gap:7px}.card-actions{align-self:flex-end}.next-step{font-size:14px}.reservation-header{gap:7px}.party-role{display:none}}
@media(max-width:360px){.meetups-page{padding-left:9px;padding-right:9px}.reservation-controls{margin:0 -9px;border-radius:0;}.reservation-toolbar{padding-left:14px;padding-right:14px}.channel-title{font-size:16px;font-weight:600;}.role-tabs{margin-left:12px;margin-right:12px}.reservation-card{padding:13px;border-radius:6px;margin-bottom:9px;}.product-photo{width:78px;height:78px;flex-basis:78px;border-radius:4px;}.goods-title{font-size:14px;line-height:20px}.product-tags{font-size:14px}.amount{font-size:21px}.meetups-page .product-main{min-height:80px;gap:10px}.list-summary{font-size:14px}.status-tabs{padding-left:7px;padding-right:7px}}

.reservation-more{margin:16px auto;padding:0 20px;min-height:42px;font-size:14px;background:var(--brand-paper);color:var(--brand-ink)}
</style>
