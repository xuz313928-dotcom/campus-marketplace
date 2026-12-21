<template>
  <view class="page customer-page narrow aftercare-page">
    <PageHeader task="refunds" title="退款与售后"><template #actions><button class="refresh-button" :disabled="loading" @click="load"><uni-icons type="refreshempty" size="17"/><text>刷新</text></button></template></PageHeader>
    <view class="refund-spread">
    <view class="refund-controls">

      <view class="refund-search"><uni-search-bar v-model="keyword" placeholder="输入单号" aria-label="搜索订单号或退款单号" :maxlength="50" cancel-button="none" bg-color="var(--brand-paper)" :radius="6" @confirm="search" @clear="clearSearch"/><button class="search-button" @click="search">搜索</button></view>
      <StatusSelect :model-value="status" :options="filters" label="筛选售后状态" @change="changeStatus"/>
      <button v-if="items.length&&(status||appliedKeyword)" class="clear-refunds" @click="resetFilters">清除筛选</button>
    </view>
    <view class="refund-results">
    <StatePanel v-if="loading" state="loading" title="正在查询售后进度"/>
    <StatePanel v-else-if="error" state="error" title="退款记录加载失败" :description="error" action-text="重新加载" @action="load"/>
    <StatePanel v-else-if="!items.length" state="empty" :title="status||appliedKeyword?'没有符合条件的退款记录':'暂无退款申请'"  :action-text="status||appliedKeyword?'查看全部':'查看订单'" @action="status||appliedKeyword?resetFilters():go('/pages/orders/index')"/>
    <template v-else>
      <view v-for="entry in items" :key="entry.refundNo" v-scroll-reveal="{key:'refund:'+entry.refundNo,replay:true,stagger:true}" class="refund-card">
        <view class="refund-card-top"><text class="refund-number">退款单 {{entry.refundNo}}</text><StatusPill :text="labels[entry.status]||entry.status" :tone="statusTone(entry.status)"/></view>
        <view class="amount-due"><text>{{['REFUNDED','SUCCESS'].includes(entry.status)?'已退款金额':'申请金额'}}</text><text>¥{{money(entry.amount)}}</text></view>
        <text class="refund-reason" :class="{'is-expanded':expandedReasons.includes(entry.refundNo)}">{{expandedReasons.includes(entry.refundNo)?entry.reason:reasonPreview(entry.reason)}}</text><button v-if="entry.reason&&(Array.from(entry.reason).length>60||entry.reason.includes('\n'))" class="reason-toggle" :aria-expanded="expandedReasons.includes(entry.refundNo)" @click="toggleReason(entry.refundNo)">{{expandedReasons.includes(entry.refundNo)?'收起原因':'展开原因'}}</button>

        
        <text class="linked-order">订单 {{entry.orderNo}}</text>
        <view v-if="entry.status==='REJECTED'&&(entry.rejectReason||entry.lastError)" class="refund-error" role="status">未通过原因：{{entry.rejectReason||entry.lastError}}</view>
        <view v-else-if="entry.lastError" class="refund-error" role="status">{{entry.lastError}}</view>
        <view class="refund-footer"><text>{{tradeTime(entry.createdAt)}}</text><button v-if="entry.disputeId" @click="go('/pages/disputes/index?id='+encodeURIComponent(entry.disputeId))">查看纠纷</button><button @click="openOrder(entry)">查看订单</button></view>
      </view>
      <ListPager :count="items.length" :total="total" :has-more="hasMore" :loading="loadingMore" :error="moreError" @more="refunds.more"/>
    </template>
    </view></view>
  </view>
</template>
<script setup>
import {tradeTime} from '../../lib/trade-time.mjs';
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import PageHeader from '../../components/PageHeader.vue';
import StatusSelect from '../../components/StatusSelect.vue';
import { ref, watch, onBeforeUnmount } from 'vue';
import { onLoad, onShow, onHide } from '@dcloudio/uni-app';
import StatePanel from '../../components/StatePanel.vue';
import StatusPill from '../../components/StatusPill.vue';
import ListPager from '../../components/ListPager.vue';
import { auth, request, requireAuth, query, go, money, time } from '../../lib/api';
import { usePagedList } from '../../lib/paged-list.mjs';
import { pageAccount } from '../../lib/page-session.mjs';
const keyword=ref(''),appliedKeyword=ref(''),status=ref(''),expandedReasons=ref([]);
function reasonPreview(reason){
  const chars=Array.from(reason||'退款申请');
  return chars.slice(0,60).join('').replace(/\s+/g,' ')+(chars.length>60?'…':'');
}
function toggleReason(number){if(!auth.accessToken||!items.value.some(row=>row.refundNo===number))return;expandedReasons.value=expandedReasons.value.includes(number)?expandedReasons.value.filter(value=>value!==number):[...expandedReasons.value,number];}
const filters=[{label:'全部',value:''},{label:'审核中',value:'APPLIED'},{label:'已同意',value:'APPROVED'},{label:'退款处理中',value:'PROCESSING'},{label:'退款失败',value:'FAILED'},{label:'未通过',value:'REJECTED'},{label:'已退款',value:'REFUNDED'}];
async function readRefunds(path){
  const result=await request(path);
  if(!result||!Array.isArray(result.content)||!Number.isSafeInteger(result.totalElements)||result.totalElements<result.content.length||!Number.isSafeInteger(result.size)||result.size<1||typeof result.last!=='boolean'||result.content.some(row=>!row||typeof row.refundNo!=='string'||!row.refundNo.trim()||typeof row.orderNo!=='string'||!row.orderNo.trim()||typeof row.status!=='string'||!['number','string'].includes(typeof row.amount)||row.amount==null||String(row.amount).trim()===''||!Number.isFinite(Number(row.amount))||Number(row.amount)<0))throw Error('退款记录响应异常，请重试');
  return result;
}
const refunds=usePagedList({request:readRefunds,path:page=>'/refunds'+query({page,size:20,status:status.value,keyword:appliedKeyword.value}),account:()=>pageAccount(auth),key:row=>row.refundNo});
const {items,error,loading,total,hasMore,loadingMore,moreError}=refunds;
const labels={APPLIED:'审核中',PENDING:'审核中',APPROVED:'已同意退款',PROCESSING:'退款处理中',SUCCESS:'退款成功',REFUNDED:'已退款',REJECTED:'未通过',FAILED:'退款失败'};
const guidance={APPLIED:'等待平台核对申请与凭证',PENDING:'等待平台核对申请与凭证',APPROVED:'已同意申请，等待支付渠道处理',PROCESSING:'渠道处理中，请勿重复提交',SUCCESS:'退款成功，可核对原付款账户',REFUNDED:'退款完成，可核对原付款账户',REJECTED:'申请未通过，请查看处理说明',FAILED:'平台可使用原退款单重试，无需重复申请'};
function statusTone(value){return ['SUCCESS','REFUNDED'].includes(value)?'success':['FAILED','REJECTED'].includes(value)?'danger':'warning';}
function load(){expandedReasons.value=[];if(!requireAuth()){clearAccount();return;}return refunds.reload();}
function search(){appliedKeyword.value=keyword.value.trim();return load();}
function clearSearch(){keyword.value='';return search();}
function resetFilters(){keyword.value='';status.value='';return search();}
function changeStatus(value){if(status.value===value||!filters.some(tab=>tab.value===value))return;status.value=value;return search();}
function openOrder(entry){if(requireAuth()&&typeof entry?.orderNo==='string'&&entry.orderNo.trim())go('/pages/orders/detail?orderNo='+encodeURIComponent(entry.orderNo));}
function clearAccount(){expandedReasons.value=[];refunds.cancel(true);keyword.value='';appliedKeyword.value='';status.value='';}
watch(()=>pageAccount(auth),clearAccount,{flush:'sync'});
onLoad(options=>{
 const number=String(options?.orderNo||'').trim();
 if(number&&number.length<=50)keyword.value=appliedKeyword.value=number;
});
onShow(load);onHide(()=>{expandedReasons.value=[];refunds.cancel(true);});onBeforeUnmount(()=>refunds.cancel(true));
</script>
<style scoped>
.aftercare-page{max-width:760px;padding:0 12px 28px;background:var(--brand-canvas);color:var(--brand-ink)}.refund-controls{position:sticky;top:var(--window-top,0px);z-index:5;margin:0 -12px 12px;background:var(--brand-paper);border-bottom:1px solid var(--brand-line)}.refund-heading{display:flex;align-items:center;justify-content:space-between;padding:3px 14px 0;font-size:17px;font-weight:700}.aftercare-page .refresh-button{display:flex;align-items:center;gap:4px;min-height:44px;padding:8px 0 8px 12px;background:transparent;color:var(--brand-muted);font-size:14px;font-weight:400}.refund-search{display:flex;align-items:center;padding:0 10px 3px}.refund-search :deep(.uni-searchbar){flex:1;min-width:0;padding:0}.aftercare-page .search-button{flex-shrink:0;min-height:44px;padding:8px 10px;background:transparent;color:var(--brand-ink);font-size:14px}.filter-scroll{width:100%;white-space:nowrap}.status-filters{display:flex;gap:7px;padding:7px 12px 10px}.aftercare-page .filter-option{flex-shrink:0;min-height:35px;margin:0;padding:7px 11px;border-radius:4px;background:var(--brand-canvas);color:var(--brand-muted);font-size:14px;font-weight:400;line-height:20px}.aftercare-page .filter-option.is-selected{background:var(--brand-fill);color:var(--brand-accent-ink);font-weight:600}.refund-card{margin-bottom:10px;padding:14px;background:var(--brand-paper);border-radius:6px}.refund-card-top{display:flex;align-items:center;justify-content:space-between;gap:10px}.refund-number{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--brand-muted);font-size:14px}.refund-reason{display:block;margin-top:14px;font-size:15px;line-height:23px;font-weight:600;word-break:break-word}.refund-reason.is-expanded{display:block;white-space:pre-wrap}.aftercare-page .reason-toggle{display:block;min-height:44px;margin:0;padding:8px 0;background:transparent;color:var(--brand-accent-ink);font-size:14px;text-align:left}.refund-amount{display:flex;justify-content:flex-end;align-items:baseline;gap:7px;margin-top:12px;font-size:14px;color:var(--brand-muted)}.refund-amount>view{font-size:21px;font-weight:750;color:var(--brand-ink);font-variant-numeric:tabular-nums}.refund-amount>view>text{font-size:14px;margin-right:2px}.refund-error{margin-top:9px;font-size:14px;line-height:1.6;color:var(--brand-danger);word-break:break-word}.refund-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;padding-top:8px;border-top:1px solid var(--brand-line);font-size:14px;color:var(--brand-muted)}.aftercare-page .refund-footer button{display:flex;align-items:center;justify-content:center;gap:4px;min-height:36px;padding:6px 11px;border:1px solid var(--brand-line);border-radius:4px;background:var(--brand-paper);color:var(--brand-muted);font-size:14px;font-weight:500}@media(min-width:768px){.aftercare-page{padding:16px 22px 30px}.refund-controls{margin:0 0 13px;border-radius:7px}}@media(max-width:360px){.aftercare-page{padding-left:10px;padding-right:10px}.refund-controls{margin-left:-10px;margin-right:-10px}.refund-card{padding:12px}}
</style>
