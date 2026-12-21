<template>
  <view :class="['reservation-inbox',compact&&'reservation-inbox-mobile']">
    <view v-if="compact" class="reservation-mobile-tools">
      <StatusSelect :model-value="role" :options="mobileRoles" label="预约身份" @change="changeRole" />
      <StatusSelect :model-value="activeFilter" :options="mobileFilters" label="预约状态" @change="activeFilter=$event" />
      <button role="button" tabindex="0" class="reservation-mobile-refresh" aria-label="刷新预约" :disabled="loading" @click="load" @keydown.enter.space.prevent="!loading&&load()">
        <uni-icons type="refreshempty" :size="19" color="currentColor" />
      </button>
    </view>
    <view v-else class="reservation-heading">
      <view>
        
        <text class="reservation-title">预约与交付</text>

      </view>
      <button role="button" tabindex="0" class="reservation-refresh" :disabled="loading" @click="load" @keydown.enter.prevent="load">
        <uni-icons type="refreshempty" :size="16" color="var(--brand-muted)" />
        <text>{{loading?'同步中':'刷新'}}</text>
      </button>
    </view>
    <view v-if="!compact" class="reservation-role-tabs" aria-label="预约角色筛选">
      <button role="button" tabindex="0" v-for="item in roles" :key="item.value" :class="['reservation-role-tab',role===item.value&&'is-selected']" :aria-pressed="role===item.value" @click="changeRole(item.value)" @keydown.enter.prevent="changeRole(item.value)">{{item.label}}</button>
    </view>
    <view v-if="!compact&&auth.accessToken" class="reservation-status-scroll"><view class="reservation-status-tabs" aria-label="预约状态筛选"><button role="button" tabindex="0" v-for="filter in filters" :key="filter.value" :class="['reservation-status-tab',activeFilter===filter.value&&'is-selected']" :aria-pressed="activeFilter===filter.value" @click="activeFilter=filter.value" @keydown.enter.prevent="activeFilter=filter.value">{{filter.label}}<text v-if="!loading&&!error&&filterCounts[filter.value]">{{filterCounts[filter.value]}}</text></button></view></view>
    <view v-if="error&&items.length" class="reservation-sync-error" role="alert"><text>刷新失败，以下为上次加载的记录</text><button role="button" tabindex="0" :disabled="loading" @click="load" @keydown.enter.prevent="load">重试</button></view>
    <view v-if="!compact&&auth.accessToken&&items.length" class="reservation-summary">
      <text>{{loading?'正在同步预约':error?'预约尚未同步':'共 '+visibleItems.length+' 笔预约'}}</text>
      <text v-if="!loading&&!error&&actionCount">{{actionCount}} 笔待处理</text>

    </view>
    <StatePanel v-if="!auth.accessToken" title="登录后查看预约" action-text="去登录" @action="go('/pages/auth/index')" />
    <StatePanel v-else-if="loading&&!items.length" state="loading" title="正在读取预约" compact />
    <StatePanel v-else-if="error&&!items.length" state="error" title="预约暂时加载失败" :description="error" action-text="重新加载" compact @action="load" />
    <StatePanel v-else-if="!items.length" title="还没有预约记录" action-text="去集市看看" compact @action="go(webPortal?'/pages/search/index':'/pages/home/index')" />
    <StatePanel v-else-if="!visibleItems.length" title="当前筛选下暂无预约" action-text="查看全部预约" compact @action="activeFilter='all'"/>
    <view v-else class="reservation-list">
      <view v-for="item in renderedItems" :key="item.id" v-scroll-reveal="{key:'reservation:'+item.id,replay:true,stagger:true}" class="reservation-card">
        <button role="button" tabindex="0" class="reservation-main" :disabled="busyId===String(item.id)" @click="openDetail(item)" @keydown.enter.prevent="openDetail(item)">
          <view class="reservation-thumb"><image v-if="item.goodsCoverImage&&!failedImages[item.id]" :src="media(item.goodsCoverImage)" mode="aspectFill" lazy-load @error="failedImages[item.id]=true" /><view v-else><uni-icons type="shop" :size="22" color="var(--brand-muted)" /></view></view>
          <view class="reservation-copy">
            <view class="reservation-title-row"><text class="reservation-goods-title">{{item.title||'预约商品'}}</text><text :class="['reservation-status','status-'+tone(item)]">{{item.statusLabel||statusText(item.status)}}</text></view>
            <text v-if="compact" class="reservation-meta">{{[item.meetupTime&&time(item.meetupTime),item.meetupPlace].filter(Boolean).join(' · ')||partyLabel(item)}}</text>
            <template v-else>
              <text class="reservation-meta">{{partyLabel(item)}} · {{time(item.meetupTime)}}</text>
              <text class="reservation-next">{{reservationListNextStep(item)}}</text>
            </template>
          </view>

        </button>
        <view class="reservation-footer">
          <view class="reservation-price"><text v-if="!compact">约定金额</text><text v-if="price(item)!==null">¥{{price(item)}}</text><text v-else>待确认</text></view>
          <view class="reservation-actions">
            <button role="button" tabindex="0" v-if="canContact(item)" class="reservation-action secondary" @click.stop="contact(item)" @keydown.enter.prevent="contact(item)"><uni-icons type="chatbubble" :size="13" color="var(--brand-muted)" /><text>联系对方</text></button>
            <button v-if="!['查看详情','查看记录'].includes(reservationActionLabel(item))" role="button" tabindex="0" class="reservation-action primary" @click.stop="openDetail(item)" @keydown.enter.prevent="openDetail(item)">{{reservationActionLabel(item)}}</button>
          </view>
        </view>
      </view>
    </view>
    
    <button v-if="renderedItems.length<visibleItems.length" :key="renderedItems.length" ref="moreButton" class="reservation-more" @click="more">查看更多预约</button>
  </view>
</template>

<script setup>
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
import {vScrollReveal} from '../lib/scroll-effects.mjs';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import StatePanel from './StatePanel.vue';
import StatusSelect from './StatusSelect.vue';
import { auth, go, media, notify, query, request, statusText, time } from '../lib/api.js';
import { reservationTone } from '../lib/reservation-ui.mjs';
import { useReservationWindow, reservationActionLabel, reservationListNextStep, reservationNeedsAction, reservationPartyLabel, reservationPrice, filters, matchesReservationFilter } from '../lib/reservation-list.mjs';

const props = defineProps({ active: Boolean, compact: Boolean });
const roles = [{ value: '', label: '全部预约' }, { value: 'buyer', label: '我买入的' }, { value: 'seller', label: '我卖出的' }];
const mobileRoles = [{value:'',label:'全部身份'},...roles.slice(1)];
const mobileFilters = [{value:'all',label:'全部状态'},...filters.slice(1)];
const activeFilter=ref('all');
const role = ref(''), items = ref([]), loading = ref(false), loaded = ref(false), error = ref('');
const failedImages = ref({}), busyId = ref('');
let revision = 0;
const visibleItems=computed(()=>items.value.filter(item=>matchesReservationFilter(item,activeFilter.value)));
const {renderedItems,more,moreButton}=useReservationWindow(visibleItems,activeFilter,role);
const filterCounts=computed(()=>Object.fromEntries(filters.map(filter=>[filter.value,items.value.filter(item=>matchesReservationFilter(item,filter.value)).length])));
const actionCount = computed(() => items.value.filter(item => reservationNeedsAction(item)).length);
const currentAccount = () => `${auth.user?.id || ''}:${auth.user?.campusId || ''}`;
function validId(value) { return (typeof value === 'string' && /^[1-9]\d*$/.test(value)) || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0); }
function partyLabel(item) { return reservationPartyLabel(item); }
function price(item) { return reservationPrice(item); }
function tone(item) { return reservationTone(item); }
function canContact(item) { return ['BUYER', 'SELLER'].includes(item?.viewerRole) && validId(item?.counterpartyId) && String(item.counterpartyId) !== String(auth.user?.id); }
async function load() {
  if (!props.active || !auth.accessToken) { items.value = []; loaded.value = false; return; }
  const requestedRole=role.value;
  const current = ++revision; loading.value = true; error.value = '';
  try {
    const result = await request('/meetups' + query({ role: requestedRole }));
    if (current !== revision) return;
    if (!Array.isArray(result) || result.some(item => !item || typeof item !== 'object' || !validId(item.id))) throw new Error('预约数据未完整返回，请重新加载');
    items.value = requestedRole ? result.filter(item=>item.viewerRole===requestedRole.toUpperCase()) : result;
    loaded.value = true; failedImages.value = {};
  } catch (e) { if (current === revision) error.value = e.message || '预约暂时无法同步'; }
  finally { if (current === revision) loading.value = false; }
}
function changeRole(value) { if (roles.some(item => item.value === value) && value !== role.value) { role.value = value; items.value=[]; activeFilter.value='all'; void load(); } }
function openDetail(item) { if (!validId(item?.id) || busyId.value) return; go('/pages/reservations/detail?id=' + encodeURIComponent(item.id)); }
function contact(item) {
  if (!canContact(item) || busyId.value) return;
  const name = item.counterpartyName || (item.viewerRole === 'BUYER' ? '卖家' : '买家');
  go('/pages/chat/index?userId=' + encodeURIComponent(item.counterpartyId) + '&name=' + encodeURIComponent(name) + (validId(item.goodsId) ? '&goodsId=' + encodeURIComponent(item.goodsId) : ''));
}
watch(() => props.active, value => { if (value) void load(); else { revision++; loading.value = false; } });
watch(currentAccount, () => { revision++; items.value = []; loaded.value = false; activeFilter.value='all'; error.value = ''; if (props.active) void load(); }, { flush: 'sync' });
onMounted(() => { if (props.active) void load(); });
onBeforeUnmount(() => { revision++; });
</script>

<style scoped>
.reservation-inbox{padding:12px 12px 22px;background:var(--brand-canvas);color:var(--brand-ink);}.reservation-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:9px;}.reservation-kicker{display:block;font-size:9px;letter-spacing:1.6px;color:var(--brand-muted)}.reservation-title{display:block;margin-top:0;font-size:16px;line-height:1.3;font-weight:600;color:var(--brand-ink);}.reservation-subtitle{display:block;margin-top:3px;font-size:14px;color:var(--brand-muted);}.reservation-refresh{display:flex;align-items:center;gap:4px;margin:2px 0 0;padding:7px 9px;border-radius:8px;background:var(--brand-paper);color:var(--brand-muted);font-size:14px}.reservation-role-tabs{display:flex;gap:0;padding:0;margin-bottom:9px;border-radius:4px;background:var(--brand-paper);}.reservation-role-tab{flex:1;min-height:40px;margin:0;padding:6px 4px;border-radius:0;background:transparent;color:var(--brand-muted);font-size:14px;font-weight:500;}.reservation-role-tab.is-selected{background:transparent;color:var(--brand-ink);font-weight:700;box-shadow:inset 0 -2px var(--brand-ink);}.reservation-summary{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 2px 10px;color:var(--brand-muted);font-size:14px}.reservation-list{display:flex;flex-direction:column;gap:9px}.reservation-card{padding:12px;border-radius:6px;background:var(--brand-paper);box-shadow:none;}.reservation-main{display:flex;align-items:center;gap:10px;width:100%;min-width:0;margin:0;padding:0;background:transparent;text-align:left}.reservation-thumb{display:flex;align-items:center;justify-content:center;width:63px;height:63px;flex:0 0 66px;overflow:hidden;border-radius:4px;background:var(--brand-fill);flex-basis:63px;}.reservation-thumb image{display:block;width:100%;height:100%}.reservation-copy{flex:1;min-width:0}.reservation-title-row{display:flex;align-items:flex-start;justify-content:space-between;gap:7px}.reservation-goods-title{display:-webkit-box;flex:1;min-width:0;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:var(--brand-ink);font-size:14px;font-weight:650;line-height:20px}.reservation-status{flex-shrink:0;font-size:14px;line-height:18px;}.status-success{color:var(--brand-success)}.status-warning{color:var(--brand-warning)}.status-info{color:var(--brand-accent-ink)}.status-danger{color:var(--brand-danger)}.status-neutral{color:var(--brand-muted)}.reservation-meta{display:block;margin-top:5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--brand-muted);font-size:14px;}.reservation-next{display:block;margin-top:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--brand-muted);font-size:14px;}.reservation-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;padding-top:9px;border-top:1px solid var(--brand-line)}.reservation-price{display:flex;align-items:baseline;gap:5px;color:var(--brand-muted);font-size:14px}.reservation-price text:last-child{color:var(--brand-ink);font-size:15px;font-weight:700}.reservation-actions{display:flex;align-items:center;gap:6px}.reservation-action{display:flex;align-items:center;justify-content:center;gap:3px;min-height:34px;margin:0;padding:6px 10px;border-radius:4px;font-size:14px;}.reservation-action.secondary{background:var(--brand-fill);color:var(--brand-muted)}.reservation-action.primary{background:var(--brand-ink);color:var(--brand-paper);font-weight:650}.reservation-end{display:block;padding:19px 0 4px;text-align:center;color:var(--brand-muted);font-size:14px}@media(min-width:700px){.reservation-inbox{padding:12px 12px 22px;background:var(--brand-canvas);}.reservation-heading{margin-bottom:9px;align-items:center;}.reservation-card{padding:12px;border-radius:6px;box-shadow:none;}.reservation-thumb{width:63px;height:63px;flex-basis:63px;border-radius:4px;}.reservation-goods-title{font-size:15px}.reservation-subtitle{font-size:14px;margin-top:3px;}}@media(max-width:380px){.reservation-inbox{padding:12px 12px 22px;background:var(--brand-canvas);}.reservation-title{font-size:16px;margin-top:0;font-weight:600;}.reservation-card{padding:12px;border-radius:6px;box-shadow:none;}.reservation-thumb{width:63px;height:63px;flex-basis:63px;border-radius:4px;}.reservation-action{padding-left:7px;padding-right:7px;min-height:34px;padding:6px 10px;border-radius:4px;font-size:14px;}}

.reservation-status-scroll{width:100%;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none;white-space:nowrap;margin-bottom:4px}
.reservation-status-scroll::-webkit-scrollbar{display:none}
.reservation-status-tabs{display:flex;gap:4px;align-items:center}
.reservation-inbox .reservation-status-tab{display:flex;align-items:center;justify-content:center;gap:5px;flex-shrink:0;min-height:44px;padding:10px 12px;background:transparent;border-radius:4px;font-size:14px;font-weight:400;color:var(--brand-muted)}
.reservation-inbox .reservation-status-tab.is-selected{background:var(--brand-fill);color:var(--brand-ink);font-weight:600}
.reservation-status-tab>text{font-size:14px;font-variant-numeric:tabular-nums}
.reservation-sync-error{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;background:var(--brand-canvas);color:var(--brand-danger);font-size:14px}
.reservation-inbox .reservation-sync-error button{min-height:44px;padding:8px;background:transparent;color:inherit;font-size:14px}
.reservation-inbox .reservation-role-tab,.reservation-inbox .reservation-refresh{min-height:44px}
.reservation-inbox.reservation-inbox-mobile{padding:12px 0 0}
.reservation-mobile-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr)) 44px;gap:8px;margin:0 0 12px}
.reservation-mobile-tools :deep(.status-select){min-width:0}
.reservation-mobile-tools :deep(select),.reservation-mobile-tools :deep(.status-select-label){min-height:44px;padding:8px;border-radius:8px;background:var(--brand-fill);border-color:transparent;font-size:14px}
.reservation-inbox .reservation-mobile-refresh{display:grid;place-items:center;min-height:44px;min-width:44px;margin:0;padding:0;border-radius:8px;background:var(--brand-fill);color:var(--brand-muted)}
.reservation-inbox-mobile .reservation-goods-title{font-size:15px;line-height:1.35}
.reservation-inbox-mobile .reservation-status{max-width:42%;white-space:normal;text-align:right;font-size:14px;line-height:1.4}
.reservation-inbox-mobile .reservation-meta{margin-top:6px;font-size:14px}
.reservation-inbox-mobile .reservation-footer{padding-top:8px}
.reservation-inbox-mobile .reservation-action{min-height:44px;padding:6px 9px;border-radius:8px;font-size:14px}
.reservation-inbox-mobile .reservation-price text:last-child{font-size:16px}

.reservation-more{margin:16px auto;padding:0 20px;min-height:42px;font-size:14px;background:var(--brand-paper);color:var(--brand-ink)}
</style>
