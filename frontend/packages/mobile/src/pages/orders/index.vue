<template>
  <view class="page order-journal-page">
    <view class="journal-header"><PageHeader title="我的订单"><template #actions><view class="journal-header-tools"><button role="button" tabindex="0" @click="go('/pages/refunds/index')" @keydown.enter.prevent="go('/pages/refunds/index')">退款售后</button><button role="button" tabindex="0" :disabled="loading" class="journal-refresh" aria-label="刷新订单" @click="load" @keydown.enter.prevent="load"><uni-icons type="refreshempty" :size="18" color="currentColor"/></button></view></template></PageHeader></view>
    <view class="journal-controls">
      <view class="journal-roles" aria-label="买卖角色"><button role="button" tabindex="0" :class="{selected:role==='buyer'}" :aria-pressed="role==='buyer'" @click="changeRole('buyer')" @keydown.enter.prevent="changeRole('buyer')">我买到的</button><button role="button" tabindex="0" :class="{selected:role==='seller'}" :aria-pressed="role==='seller'" @click="changeRole('seller')" @keydown.enter.prevent="changeRole('seller')">我卖出的</button></view>
      <button v-if="webPortal" role="button" tabindex="0" class="journal-filter-toggle" :aria-expanded="filtersOpen" aria-controls="journal-status-options" @click="filtersOpen=!filtersOpen" @keydown.enter.prevent="filtersOpen=!filtersOpen">{{status?selectedStatus:'全部状态'}}<uni-icons :type="filtersOpen?'top':'bottom'" :size="16" color="currentColor"/></button>
      <StatusSelect v-else :model-value="status" :options="filters" label="筛选订单状态" @change="changeStatus"/>
      <view v-if="webPortal&&filtersOpen" id="journal-status-options" class="journal-status-options" aria-label="订单状态筛选" @keydown.esc="filtersOpen=false"><button role="button" tabindex="0" v-for="tab in filters" :key="tab.value" :class="{selected:status===tab.value}" :aria-pressed="status===tab.value" @click="changeStatus(tab.value)" @keydown.enter.prevent="changeStatus(tab.value)">{{tab.label}}<uni-icons v-if="status===tab.value" type="checkmarkempty" :size="16" color="currentColor"/></button></view>
    </view>
    <view class="journal-content" @click="filtersOpen=false">
      <StatePanel v-if="loading" state="loading" title="正在加载订单"/>
      <StatePanel v-else-if="error" state="error" title="订单加载失败" :description="error" action-text="重新加载" @action="load"/>
      <view v-else-if="!items.length" class="journal-empty">
        <view class="journal-empty-icon" aria-hidden="true"><uni-icons type="list" :size="30" color="var(--brand-muted)"/></view>
        <h2>{{emptyTitle}}</h2>
        <button role="button" tabindex="0" class="journal-primary" @click="emptyAction" @keydown.enter.prevent="emptyAction">{{status?'查看全部订单':role==='seller'?'发布闲置':'去逛集市'}}</button>
      </view>
      <template v-else>
        <view class="journal-result-count">{{total}} 笔订单</view>
        <view class="journal-order" v-for="item in items" :key="item.orderNo" v-scroll-reveal="{key:'order:'+item.orderNo,replay:true,stagger:true}" role="link" tabindex="0" :aria-label="'订单 '+item.goodsTitle+'，'+orderActionLabel(item,role)" @click="go('/pages/orders/detail?orderNo='+item.orderNo)" @keydown.enter.prevent="go('/pages/orders/detail?orderNo='+item.orderNo)" @keydown.space.prevent="go('/pages/orders/detail?orderNo='+item.orderNo)">
          <view class="journal-order-heading"><text>{{role==='buyer'?(item.sellerUsername||'卖家'):(item.buyerUsername||'买家')}}</text><StatusPill :text="orderStatusLabel(item)||statusText(item.status)" :tone="statusTone(item.status)"/></view>
          <view class="journal-order-body"><image v-if="item.goodsImage" class="journal-order-image" :src="media(item.goodsImage)" :alt="item.goodsTitle" aria-hidden="true" mode="aspectFill"/><view v-else class="journal-order-image journal-no-photo"><uni-icons type="image" :size="30" color="var(--brand-muted)"/></view><view class="journal-order-copy"><text class="journal-order-title">{{item.goodsTitle}}</text><text class="journal-order-date">{{time(item.createdAt)}}</text><text class="journal-order-amount">¥{{money(item.actualAmount)}}</text></view></view>
          <view class="journal-order-footer" aria-hidden="true"><text :class="['journal-order-action',{'journal-pay':item.status==='PENDING_PAYMENT'&&role==='buyer'}]">{{orderActionLabel(item,role)}}<uni-icons type="right" :size="16" color="currentColor"/></text></view>
        </view>
        <ListPager v-if="hasMore||loadingMore||moreError" :count="items.length" :total="total" :has-more="hasMore" :loading="loadingMore" :error="moreError" @more="orders.more"/>
      </template>
    </view>
  </view>
</template>
<script setup>
import PageHeader from '../../components/PageHeader.vue';
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
import StatusSelect from '../../components/StatusSelect.vue';
import {orderActionLabel,orderStatusLabel} from '../../lib/transaction.mjs';
import { syncDesktopFilters } from '../../lib/desktop-context.mjs';
import { ref, computed, watch } from 'vue';
import { onShow, onHide, onLoad } from '@dcloudio/uni-app';

import StatePanel from '../../components/StatePanel.vue';
import StatusPill from '../../components/StatusPill.vue';
import { auth, request, requireAuth, query, go, money, media, time, statusText } from '../../lib/api';
import ListPager from '../../components/ListPager.vue';
import { usePagedList } from '../../lib/paged-list.mjs';
import { pageAccount } from '../../lib/page-session.mjs';
const role=ref('buyer'),status=ref(''),filtersOpen=ref(false);
const orders=usePagedList({request,path:page=>'/orders/'+role.value+query({status:status.value,page,size:20}),account:()=>pageAccount(auth),key:row=>row.orderNo});
const {items,loading,error,total,hasMore,loadingMore,moreError}=orders;
const filters=[{label:'全部',value:''},{label:'待付款',value:'PENDING_PAYMENT'},{label:'待发货/交付',value:'PAID'},{label:'待收货/确认',value:'SHIPPED'},{label:'待确认收货',value:'DELIVERED'},{label:'已完成',value:'COMPLETED'},{label:'已评价',value:'REVIEWED'},{label:'退款中',value:'REFUNDING'},{label:'已退款',value:'REFUNDED'},{label:'已取消',value:'CANCELLED'}];
const selectedStatus=computed(()=>filters.find(tab=>tab.value===status.value)?.label||'全部');
const emptyTitle=computed(()=>status.value?'暂无'+selectedStatus.value+'订单':role.value==='seller'?'还没有卖出的订单':'还没有买到的订单');
function load(){if(!requireAuth()){orders.cancel(true);return;}return orders.reload();}
function emptyAction(){if(status.value){status.value='';syncDesktopFilters('/pages/orders/index',{role:role.value,status:null});return load();}go(role.value==='seller'?'/pages/publish/index':'/pages/search/index');}
function changeRole(value){filtersOpen.value=false;if(role.value===value)return;role.value=value;syncDesktopFilters('/pages/orders/index',{role:value,status:status.value});load();}
function changeStatus(value){filtersOpen.value=false;if(status.value===value)return;status.value=value;syncDesktopFilters('/pages/orders/index',{role:role.value,status:value});load();}
function statusTone(value){return ['COMPLETED','REVIEWED','REFUNDED'].includes(value)?'success':value==='CANCELLED'?'neutral':['REFUNDING','PENDING_PAYMENT'].includes(value)?'warning':'info';}
watch(()=>pageAccount(auth),()=>{orders.cancel(true);role.value='buyer';status.value='';},{flush:'sync'});
onShow(()=>{syncDesktopFilters('/pages/orders/index',{role:role.value,status:status.value||null});return load();});
onHide(()=>{filtersOpen.value=false;orders.cancel();});

onLoad(options=>{
  if(['buyer','seller'].includes(options?.role))role.value=options.role;
  if(filters.some(tab=>tab.value===options?.status))status.value=options.status;
});
</script>
<style scoped>
.order-journal-page{box-sizing:border-box;max-width:1180px;margin:0 auto;padding:24px 16px 36px;background:var(--brand-paper);color:var(--brand-ink)}
.order-journal-page button{box-sizing:border-box;margin:0;min-height:44px;padding:8px 0;background:transparent;border:0;border-radius:0;color:var(--brand-ink);font-size:15px;line-height:1.5;font-weight:500;cursor:pointer}
.order-journal-page button::after{border:0}.order-journal-page button:focus-visible,.journal-order:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}.order-journal-page button:disabled{opacity:.5;cursor:default}
.journal-header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px 24px;margin-bottom:12px}.journal-header h1{margin:0;font-size:30px;font-weight:750;line-height:1.4;letter-spacing:-.035em}.journal-header-tools{display:flex;align-items:center;gap:24px;margin-left:auto}.journal-refresh{display:flex;align-items:center;gap:6px}
.journal-controls{position:relative;display:flex;align-items:center;justify-content:space-between;gap:20px;min-height:60px;border-bottom:1px solid var(--brand-line);z-index:4}.journal-roles{display:flex;align-items:stretch;align-self:stretch;gap:28px}.order-journal-page .journal-roles button{position:relative;min-height:60px;font-size:17px;color:var(--brand-muted)}.order-journal-page .journal-roles button.selected{color:var(--brand-accent-ink);font-weight:650}.journal-roles .selected::before{content:'';position:absolute;left:0;right:0;bottom:-1px;height:2px;background:var(--brand-accent)}.journal-filter-toggle{display:flex;align-items:center;justify-content:flex-end;gap:10px;max-width:46%;text-align:right}
.journal-status-options{position:absolute;right:0;top:calc(100% + 8px);z-index:8;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;width:500px;max-width:100%;max-height:55vh;overflow-y:auto;padding:8px;box-sizing:border-box;border:1px solid var(--brand-line);border-radius:12px;background:var(--brand-paper);box-shadow:0 12px 30px rgba(var(--brand-ink-rgb),.1)}.order-journal-page .journal-status-options button{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;padding:11px 12px;font-size:14px;text-align:left;border-radius:6px}.order-journal-page .journal-status-options button.selected{background:var(--brand-accent-soft);color:var(--brand-accent-ink);font-weight:650}
.journal-content{margin-top:20px}.journal-content :deep(.state-panel){border:0;border-radius:0;background:transparent;box-shadow:none;min-height:270px;justify-content:center}
.journal-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:300px;padding:24px 12px;box-sizing:border-box;text-align:center}.journal-empty-icon{display:flex;align-items:center;justify-content:center;width:60px;height:60px;border-radius:50%;background:var(--brand-canvas)}.journal-empty h2{margin:18px 0 22px;font-size:20px;font-weight:650;line-height:1.5;overflow-wrap:anywhere}.order-journal-page .journal-primary{min-height:44px;padding:10px 24px;border-radius:999px;background:var(--brand-accent);color:var(--brand-paper);font-size:15px;font-weight:600}
.journal-result-count{padding-bottom:16px;font-size:14px;color:var(--brand-muted)}.journal-order{padding:22px 0;border-top:1px solid var(--brand-line);cursor:pointer;outline:none}.journal-order-heading{display:flex;align-items:center;justify-content:space-between;gap:18px;margin-bottom:18px;font-size:16px;font-weight:600}.journal-order-body{display:flex;gap:20px;align-items:flex-start}.journal-order-image{width:112px;height:112px;flex:none;background:var(--brand-fill);border-radius:8px;overflow:hidden}.journal-no-photo{display:flex;align-items:center;justify-content:center}.journal-order-copy{flex:1;min-width:0}.journal-order-title{display:block;font-size:18px;font-weight:600;line-height:1.5;overflow-wrap:anywhere}.journal-order-date{display:block;margin-top:6px;font-size:14px;color:var(--brand-muted);line-height:1.5}.journal-order-amount{display:block;margin-top:12px;font-size:22px;color:var(--brand-ink);font-weight:700;font-variant-numeric:tabular-nums}.journal-order-footer{display:flex;justify-content:flex-end;margin-top:16px}.journal-order-action{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:600;color:var(--brand-muted)}.journal-order-action.journal-pay{padding:9px 20px;border-radius:999px}.order-journal-page .journal-order-footer .journal-pay{background:var(--brand-accent);border-color:var(--brand-accent);color:var(--brand-paper)}
@media(hover:hover){.order-journal-page button:hover{color:var(--brand-accent-ink)}.order-journal-page .journal-primary:hover,.order-journal-page .journal-pay:hover{color:var(--brand-paper);filter:brightness(.95)}.journal-order:hover .journal-order-title{text-decoration:underline;text-underline-offset:4px}}
@media(max-width:767px){.order-journal-page{padding:16px 12px 24px}.journal-header{margin-bottom:6px}.journal-header h1{font-size:26px}.journal-header-tools{gap:18px}.journal-controls{gap:12px;min-height:56px}.journal-roles{gap:20px}.order-journal-page .journal-roles button{font-size:16px;min-height:56px}.order-journal-page .journal-filter-toggle{font-size:14px;gap:6px}.journal-status-options{grid-template-columns:repeat(2,minmax(0,1fr))}.order-journal-page .journal-status-options button{padding:10px 8px}.journal-content{margin-top:16px}.journal-empty{min-height:260px}.journal-empty h2{font-size:18px}.journal-order-image{width:88px;height:96px}.journal-order-body{gap:14px}.journal-order-title{font-size:16px}.journal-order-amount{font-size:20px}.journal-order-heading{font-size:15px;margin-bottom:14px}}
@media(max-width:359px){.journal-header-tools{gap:16px}.journal-roles{gap:16px}.journal-filter-toggle{max-width:44%}}
</style>
