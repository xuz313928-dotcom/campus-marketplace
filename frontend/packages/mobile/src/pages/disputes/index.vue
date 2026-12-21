<template><view class="page customer-page narrow help-cases-page"><PageHeader task="disputes" :title="selected?'纠纷详情':orderId&&!items.length&&!loading&&!error?'发起纠纷':'交易纠纷'"><template #actions><button class="text-button" :disabled="loading||busy||detailLoading" @click="load"><uni-icons type="refreshempty" size="17"/> 刷新</button></template></PageHeader><StatePanel v-if="error" state="error" title="纠纷记录加载失败" :description="error" action-text="重新加载" @action="load"/><view v-if="actionError" class="error">{{actionError}}</view>
<view v-if="orderId&&!selected&&!loading&&!detailLoading&&!error&&!items.length" class="card case-create">
  <view>
    <text class="label">问题类型</text>
    <StatusSelect label="问题类型" :options="types" :model-value="disputeType" :disabled="busy" @change="disputeType=$event"/>
  </view>
  <view><text class="label">问题经过</text><uni-easyinput primary-color="var(--brand-accent)" v-model="description" type="textarea" :disabled="busy||loading||detailLoading||!!error" :maxlength="1000" placeholder="说明经过和诉求，20–1000 字"/><text class="input-count">{{description.trim().length}} / 1000</text><button class="primary full mt" :disabled="busy||loading||detailLoading||!!error" @click="create">提交纠纷</button></view>
</view>
<template v-if="selected"><view class="case-spread">
<view class="card case-summary"><view class="row between"><StatusPill :text="labels[selected.status]||selected.status" :tone="statusTone(selected.status)"/><button class="text-button" :disabled="busy||loading||detailLoading||!!error" @click="backToList">返回列表</button></view><text class="case-title">{{caseTitle(selected)}}</text><text class="case-id">案件 {{selected.disputeCode}}</text><text class="caption">关联订单 {{selected.orderNo}}</text><view v-if="selected.arbitrationResult||selected.closeReason" class="case-result">{{arbitrationText}}</view><button v-if="['NEGOTIATING','SUBMITTED'].includes(selected.status)" class="secondary full mt" :disabled="busy||loading||detailLoading||!!error" @click="escalate">协商未果，申请平台仲裁</button></view>
<view class="case-main">
<view v-if="canReviewCase" class="case-tabs">
  <button :aria-pressed="!showAppeal" :class="{current:!showAppeal}" @click="showAppeal=false">案件详情</button>
  <button :aria-pressed="showAppeal" :class="{current:showAppeal}" @click="showAppeal=true">{{relatedAppeals.length?'申诉记录':'申请复核'}}</button>
</view>
<template v-if="!canReviewCase||!showAppeal">
 <view class="card case-facts">
  <template v-if="selected.arbitration?.reason||selected.decisionReason">
   <text class="subtitle section-title">处理意见</text>
   <view class="safe-text">{{selected.arbitration?.reason||selected.decisionReason}}</view>
  </template>
  <text class="subtitle section-title">问题经过</text>
  <view class="safe-text">{{selected.description}}</view>
 </view>
 <view class="card case-proof"><view class="row between"><text class="subtitle section-title"><uni-icons type="image" size="21"/>交易凭证</text><button v-if="!['COMPLETED','CLOSED'].includes(selected.status)" class="text-button" :disabled="busy||loading||detailLoading||!!error" @click="addEvidence"><uni-icons type="plusempty" size="16"/> 上传图片</button></view><text v-if="!selected.evidences?.length" class="case-id">暂无凭证</text><view v-for="entry in selected.evidences||[]" :key="entry.id" class="evidence-card"><ProtectedImage class="thumb" mode="aspectFit" :src="entry.fileUrl"/><view><StatusPill :text="validityLabels[entry.validity]||'待评估'" :tone="entry.validity==='VALID'?'success':entry.validity==='INVALID'?'danger':'neutral'"/><text class="muted"> {{entry.uploaderRole==='BUYER'?'买家':'卖家'}}提交</text></view><view class="muted gap">{{entry.validityReason||entry.description}}</view></view></view>
</template>
<view v-else class="card case-appeal"><text class="subtitle section-title"><uni-icons type="refreshempty" size="21"/>{{relatedAppeals.length?'复核进度':'申诉理由'}}</text><view v-if="relatedAppeals.length" class="appeal-record"><view v-for="entry in relatedAppeals" :key="entry.id"><text class="case-result">{{appealLabels[entry.status]||entry.status}}</text>
<view v-if="entry.reviewComment" class="safe-text">{{entry.reviewComment}}</view>
<text class="case-id">申诉理由</text><view class="safe-text">{{entry.reason}}</view></view></view><StatePanel v-if="appealsLoading" compact state="loading" title="正在核对申诉记录"/><StatePanel v-else-if="appealsError" compact state="error" title="申诉记录读取失败" :description="appealsError" action-text="重试" @action="appealList.reload"/><template v-else-if="!relatedAppeals.length&&!appealsHasMore"><uni-easyinput primary-color="var(--brand-accent)" v-model="appealReason" class="mt" type="textarea" :disabled="busy||loading||detailLoading||!!error" :maxlength="1000" placeholder="填写新的事实或证据，至少 10 字"/><text class="input-count">{{appealReason.trim().length}} / 1000</text><button class="primary full mt" :disabled="busy||loading||detailLoading||!!error" @click="appeal">提交申诉</button></template><ListPager v-if="!appealsLoading&&!appealsError&&(appeals.length||appealsHasMore||appealsMoreError)" :count="appeals.length" :total="appealsTotal" :has-more="appealsHasMore" :loading="appealsLoadingMore" :error="appealsMoreError" @more="appealList.more"/></view>
</view></view></template>
<template v-else><StatePanel v-if="loading||detailLoading" state="loading" :title="detailLoading?'正在加载案件详情':'正在查询纠纷记录'"/><StatePanel v-else-if="!orderId&&!items.length&&!error" state="empty" title="暂无纠纷记录" /><view v-for="entry in visibleItems" :key="entry.id" v-scroll-reveal="{key:'dispute:'+entry.id,replay:true,stagger:true}" class="card case-row" role="button" tabindex="0" @click="select(entry.id)" @keydown.enter.space.prevent="select(entry.id)"><view class="row between"><StatusPill :text="labels[entry.status]||entry.status" :tone="statusTone(entry.status)"/><text class="muted">{{tradeTime(entry.createdAt)}}</text></view><text class="subtitle mt">{{caseTitle(entry)}}</text><view class="muted mt case-preview">{{entry.descriptionSummary}}</view><view class="case-footer"><text class="caption">{{entry.disputeCode}} · 订单 {{entry.orderNo}}</text><view class="row"><text>查看进展</text></view></view></view><ListPager v-if="!loading&&!error&&items.length" :count="items.length" :total="total" :has-more="hasMore" :loading="loadingMore" :error="moreError" @more="cases.more"/></template></view></template>
<script setup>
import {tradeTime} from '../../lib/trade-time.mjs';
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import PageHeader from '../../components/PageHeader.vue';
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import { onLoad, onShow, onHide } from '@dcloudio/uni-app';
import StatePanel from '../../components/StatePanel.vue';
import StatusSelect from '../../components/StatusSelect.vue';
import StatusPill from '../../components/StatusPill.vue';
import ProtectedImage from '../../components/ProtectedImage.vue';
import ListPager from '../../components/ListPager.vue';
import { auth, request, requireAuth, uploadImages, query, time, notify } from '../../lib/api';
import { usePagedList } from '../../lib/paged-list.mjs';
import { createPageSession, pageAccount } from '../../lib/page-session.mjs';
const orderId=ref(''),routeCaseId=ref(''),selected=ref(null),description=ref(''),appealReason=ref('');
const busy=ref(false),detailLoading=ref(false),actionError=ref(''),routeError=ref('');
const types=[{label:'货不对板',value:'GOODS_MISMATCH'},{label:'质量问题',value:'QUALITY_ISSUE'},{label:'物流延误',value:'LOGISTICS_DELAY'},{label:'描述不实',value:'FALSE_ADVERTISING'},{label:'其他问题',value:'OTHER'}];
const labels={SUBMITTED:'已提交',NEGOTIATING:'协商中',PENDING_ARBITRATION:'待仲裁',ARBITRATING:'仲裁中',COMPLETED:'已裁决',CLOSED:'已关闭'};
const resultLabels={FULL_REFUND:'全额退款',PARTIAL_REFUND:'部分退款',REJECT:'驳回申请',NEED_MORE_EVIDENCE:'需要补充证据',BUYER_WIN:'支持买家诉求',SELLER_WIN:'支持卖家诉求',PARTIAL_BUYER:'部分支持买家诉求',MUTUAL_AGREEMENT:'双方协商一致'};
const validityLabels={VALID:'证据已采纳',INVALID:'证据未采纳',DOUBTFUL:'证据存疑'};
const appealLabels={PENDING:'待复核',PROCESSING:'复核中',REVIEWING:'复核中',CANCELLED:'已取消',EXPIRED:'已过期',APPROVED:'申诉通过',REJECTED:'申诉未通过'};
const canReviewCase=computed(()=>['COMPLETED','CLOSED'].includes(selected.value?.status));
const showAppeal=ref(false);
let listTop=0;
const disputeType=ref(types[0].value);
function caseTitle(entry){
  return types.find(t=>t.value===entry.disputeType)?.label || entry.title || '交易纠纷';
}
function revealCase(top){
  if(typeof window!=='undefined')window.scrollTo({top,behavior:'instant'});
}
const account=()=>pageAccount(auth),session=createPageSession(account);let active=true,selectionVersion=0,loadVersion=0;
function current(ticket){return active&&session.isCurrent(ticket);}
function validId(value){return typeof value==='number'?Number.isSafeInteger(value)&&value>0:typeof value==='string'&&/^[1-9]\d*$/.test(value);}
async function readPage(path){
  const value=await request(path);
  if(!value||!Array.isArray(value.content)||!Number.isSafeInteger(value.totalElements)||value.totalElements<value.content.length||!Number.isSafeInteger(value.size)||value.size<1||typeof value.last!=='boolean'||value.content.some(row=>!row||!validId(row.id)))throw Error('记录响应异常，请重试');
  if(path.startsWith('/disputes?')&&orderId.value&&value.content.some(row=>String(row.orderId)!==orderId.value))throw Error('订单纠纷记录不匹配，请刷新后重试');
  return value;
}
const cases=usePagedList({request:readPage,path:page=>'/disputes'+query({orderId:orderId.value,page,size:20}),account});
const {items,total,loading,error,hasMore,loadingMore,moreError}=cases;
const appealList=usePagedList({request:readPage,path:page=>'/appeals/my'+query({targetType:'DISPUTE_DECISION',targetId:selected.value?.id,page,size:20}),account});
const {items:appeals,loading:appealsLoading,error:appealsError,hasMore:appealsHasMore,loadingMore:appealsLoadingMore,moreError:appealsMoreError,total:appealsTotal}=appealList;
const relatedAppeals=computed(()=>appeals.value.filter(row=>row.targetType==='DISPUTE_DECISION'&&String(row.targetId)===String(selected.value?.id)));
const arbitrationText=computed(()=>{const row=selected.value;if(!row)return '';const result=resultLabels[row.arbitrationResult]||row.arbitrationResult||row.closeReason||'';if(row.appealStatus==='OVERTURNED'||row.penaltyOverturned===true)return '已撤销（原裁决：'+result+'）'+(['FULL_REFUND','PARTIAL_REFUND'].includes(row.arbitrationResult)&&row.arbitration?.executed?' · 原退款结果保留':'');return ['FULL_REFUND','PARTIAL_REFUND'].includes(row.arbitrationResult)?result+(row.arbitration?.executed?' · 退款已执行':' · 等待渠道执行'):result;});
const visibleItems=computed(()=>loading.value||detailLoading.value||error.value?[]:items.value);
function statusTone(status){return ['COMPLETED','CLOSED'].includes(status)?'success':['PENDING_ARBITRATION','ARBITRATING'].includes(status)?'warning':'info';}
function showActionError(message){actionError.value=message;notify(message);}
function reset(){showAppeal.value=false;listTop=0;session.invalidate();loadVersion++;selectionVersion++;cases.cancel(true);appealList.cancel(true);selected.value=null;description.value='';appealReason.value='';disputeType.value=types[0].value;busy.value=false;detailLoading.value=false;actionError.value='';}
watch(account,reset,{flush:'sync'});
async function load(){
  if(!active||busy.value)return false;
  if(!requireAuth()){reset();return false;}
  if(routeError.value){cases.cancel(true);error.value=routeError.value;return false;}
  const ticket=session.capture(),version=++loadVersion,selectedId=selected.value?.id||routeCaseId.value;
  selectionVersion++;selected.value=null;detailLoading.value=false;appealList.cancel(true);actionError.value='';
  const loaded=await cases.reload();
  if(!current(ticket)||version!==loadVersion)return false;
  if(loaded&&selectedId)return select(selectedId,true);
  return loaded;
}
async function select(id,refresh=false){
  if(!active||!validId(id)||busy.value&&!refresh||!requireAuth())return false;
  if(!refresh){showAppeal.value=false;listTop=typeof window==='undefined'?0:window.scrollY;}
  const ticket=session.capture(),version=++selectionVersion;selected.value=null;detailLoading.value=true;actionError.value='';appealReason.value='';appealList.cancel(true);
  try{
    const detail=await request('/disputes/'+encodeURIComponent(id));
    if(!current(ticket)||version!==selectionVersion)return false;
    if(!detail||String(detail.id)!==String(id)||!validId(detail.orderId)||typeof detail.status!=='string'||orderId.value&&String(detail.orderId)!==orderId.value)throw Error('案件详情不匹配，请重试');
    selected.value=detail;
    if(!refresh)revealCase(0);
    await appealList.reload();
    return current(ticket)&&version===selectionVersion;
  }catch(cause){if(current(ticket)&&version===selectionVersion){selected.value=null;showActionError(cause.message||'案件详情读取失败');}return false;}
  finally{if(current(ticket)&&version===selectionVersion)detailLoading.value=false;}
}
async function backToList(){
  if(busy.value)return;
  routeCaseId.value='';selectionVersion++;detailLoading.value=false;selected.value=null;
  showAppeal.value=false;appealList.cancel(true);actionError.value='';
  const ticket=session.capture();
  const loaded=await load();
  await nextTick();
  if(loaded&&current(ticket)&&!selected.value)revealCase(listTop);
  return loaded;
}
async function create(){
  if(!active||busy.value||loading.value||detailLoading.value||error.value||items.value.length||routeError.value||!validId(orderId.value)||!requireAuth())return;
  if(description.value.trim().length<20||description.value.trim().length>1000){showActionError('请填写 20–1000 字的问题说明');return;}
  if(!types.some(t=>t.value===disputeType.value)){showActionError('请选择问题类型');return;}
  const ticket=session.capture();busy.value=true;actionError.value='';
  try{
    const id=await request('/disputes','POST',{orderId:orderId.value,disputeType:disputeType.value,description:description.value.trim()});
    if(!current(ticket))return;
    if(!validId(id))throw Error('提交结果暂未确认，请刷新记录，避免重复提交');
    description.value='';await select(id,true);if(!current(ticket))return;
    await cases.reload();if(current(ticket))notify('纠纷已提交');
  }catch(cause){if(current(ticket))showActionError(cause.message||'提交失败，请核对案件记录');}
  finally{if(current(ticket))busy.value=false;}
}
async function addEvidence(){
  if(!active||busy.value||loading.value||detailLoading.value||!selected.value||['COMPLETED','CLOSED'].includes(selected.value.status)||!requireAuth())return;
  const ticket=session.capture(),disputeId=selected.value.id;let submitted=0;busy.value=true;actionError.value='';
  try{
    const files=await uploadImages('general',3,true);
    for(const file of files){if(!current(ticket))return;await request('/disputes/evidence','POST',{disputeId,evidenceType:'IMAGE',fileUrl:file.url,fileName:file.name,fileSize:file.size,description:'交易图片凭证'});submitted++;}
    if(!current(ticket))return;await select(disputeId,true);if(current(ticket)&&submitted)notify('已提交 '+submitted+' 张凭证');
  }catch(cause){if(current(ticket)&&!String(cause.errMsg||'').includes('cancel')){if(submitted)await select(disputeId,true);if(current(ticket))showActionError((submitted?'已有 '+submitted+' 张提交成功，其余未完成。':'')+(cause.message||'凭证提交失败，请重试'));}}
  finally{if(current(ticket))busy.value=false;}
}
async function escalate(){
  if(!active||busy.value||loading.value||detailLoading.value||!selected.value||!['NEGOTIATING','SUBMITTED'].includes(selected.value.status)||!requireAuth())return;
  const ticket=session.capture(),id=selected.value.id;busy.value=true;actionError.value='';
  try{await request('/disputes/'+id+'/escalate','POST');if(!current(ticket))return;await select(id,true);if(current(ticket))notify('已提交平台仲裁');}
  catch(cause){if(current(ticket))showActionError(cause.message||'申请失败，请重试');}finally{if(current(ticket))busy.value=false;}
}
async function appeal(){
  if(!active||busy.value||loading.value||detailLoading.value||!selected.value||!['COMPLETED','CLOSED'].includes(selected.value.status)||appealsLoading.value||appealsError.value||appealsHasMore.value||relatedAppeals.value.length||!requireAuth())return;
  if(appealReason.value.trim().length<10||appealReason.value.trim().length>1000){showActionError('请填写 10–1000 字的复核理由');return;}
  const ticket=session.capture(),id=selected.value.id;busy.value=true;actionError.value='';
  try{await request('/appeals','POST',{targetType:'DISPUTE_DECISION',targetId:id,appealType:'OTHER',reason:appealReason.value.trim()});if(!current(ticket))return;appealReason.value='';await appealList.reload();if(current(ticket))notify('申诉已提交');}
  catch(cause){if(current(ticket))showActionError(cause.message||'申诉未完成，请重试');}finally{if(current(ticket))busy.value=false;}
}
onLoad(options=>{orderId.value=options?.orderId==null?'':String(options.orderId);routeCaseId.value=options?.id==null?'':String(options.id);routeError.value=orderId.value&&!validId(orderId.value)||routeCaseId.value&&!validId(routeCaseId.value)?'案件链接有误，请从交易记录重新进入':'';});
onShow(()=>{active=true;return load();});
function leave(){active=false;reset();}
onHide(leave);onBeforeUnmount(leave);
</script>

<style scoped>
.dispute-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;font-size:19px;font-weight:700}.dispute-heading button{min-height:44px}.help-cases-page{padding-top:8px}

.section-title{display:flex;align-items:center;gap:8px}.input-count{display:block;text-align:right;color:var(--brand-muted);font-size:14px;margin-top:6px}.evidence-card{padding:16px;background:var(--brand-canvas);border-radius:8px;margin-top:12px}.evidence-card .thumb{width:108px;height:108px;margin-bottom:10px}.case-preview{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.case-footer{display:flex;justify-content:space-between;gap:10px;align-items:center;border-top:1px solid var(--brand-line);padding-top:12px;margin-top:14px;color:var(--brand-muted);font-size:14px}.case-footer .caption{word-break:break-all;margin:0}.case-footer .row{white-space:nowrap}.help-cases-page :deep(.uni-easyinput__content-textarea){background:transparent}.help-cases-page .card .row .muted{font-size:14px}
</style>
