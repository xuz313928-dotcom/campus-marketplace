<template>
  <view :class="['risk-advisory', compact && 'is-compact']">
    <button class="risk-entry" hover-class="entry-hover" role="button" tabindex="0" aria-haspopup="dialog" :aria-expanded="popupOpen" @click="openPopup" @keydown.enter.prevent="openPopup" @keydown.space.prevent="openPopup">
      <view class="risk-entry-icon"><uni-icons type="info" size="21" color="var(--brand-ink)" /></view>
      <view class="risk-entry-copy">
        <view class="risk-entry-title"><text>交易核验</text><text v-if="result" class="risk-entry-result">{{assessmentTitle(result)}}</text></view>
        
      </view>
      <uni-icons type="right" size="16" color="var(--brand-muted)" />
    </button>
    <AssistantEntry v-if="showAssistant" :goods-id="goodsId" compact class="risk-assistant-entry" @open="closePopup" />

    <uni-popup ref="riskPopup" type="bottom" :safe-area="false" :is-mask-click="true" background-color="transparent" @change="popupChanged">
      <view ref="riskSheet" class="risk-sheet" role="dialog" aria-modal="true" aria-label="交易前核验" tabindex="-1">
        <view class="sheet-grabber" />
        <view class="risk-sheet-heading">
          <view><text class="sheet-title">交易前核验</text></view>
          <button class="sheet-close" role="button" tabindex="0" aria-label="关闭交易核验" hover-class="entry-hover" @click="closePopup" @keydown.enter.prevent="closePopup" @keydown.space.prevent="closePopup"><uni-icons type="closeempty" size="22" color="var(--brand-ink)" /></button>
        </view>
        <scroll-view scroll-y class="risk-sheet-scroll" :show-scrollbar="false">
          <view class="risk-sheet-content">
            <view v-if="error" class="risk-error"><uni-icons type="info" size="17" color="var(--brand-accent-ink)" /><text>{{error}}</text></view>
            <view v-if="busy" class="risk-loading"><uni-icons type="loop" size="23" color="var(--brand-accent-ink)" /><text>正在核对交易记录…</text></view>
            <template v-if="result">
              <view class="risk-result-heading">
                <text class="result-label">本次核验</text>
                <StatusPill :text="assessmentTitle(result)" :tone="result.riskLevel==='HIGH'?'danger':result.assessmentStatus==='REVIEW_SIGNALS'?'warning':result.riskLevel==='LOW'?'success':'warning'" />
              </view>
              <view class="risk-reasons">
                <view v-for="hit in result.ruleHits" :key="hit.feature" class="risk-reason"><uni-icons type="info" size="17" color="var(--brand-accent-ink)" /><text>{{hit.reason}}</text></view>
                <text v-if="!result.ruleHits.length" class="risk-copy">{{result.assessmentSummary||'请核对商品实物、卖家身份和约定交付方式。'}}</text>
              </view>
              <view v-if="result.nextActions?.length" class="risk-reasons"><text v-for="action in result.nextActions" :key="action" class="risk-copy">{{action}}</text></view>
              <view v-if="result.linkRisk&&(result.linkRisk.checked||result.linkRisk.unsupported)" class="risk-reasons">
                <text class="risk-section-label">站外链接核验</text>
                <text v-if="result.linkRisk.flagged" class="risk-copy">商品包含需重点核对的站外链接，请留在站内沟通与付款。</text>
                <text v-else-if="result.linkRisk.checked" class="risk-copy">已检查 {{result.linkRisk.checked}} 个链接，未触发高置信度提示；打开前仍需核对来源。</text>
                <text v-for="link in result.linkRisk.links.filter(item=>item.flagged)" :key="link.host" class="risk-copy">{{link.host}}</text>
                <text v-if="result.linkRisk.unsupported" class="risk-copy">{{result.linkRisk.unsupported}} 个链接格式暂未覆盖，请自行核对来源。</text>
              </view>
              <view class="risk-evidence-overview">
                <view><text class="evidence-value">{{formatFeature('creditEvidence',result.features.creditEvidence)}}</text><text class="evidence-label">信用证据量</text></view>
                <view><text class="evidence-value">{{result.missingFeatures.length}}</text><text class="evidence-label">缺失数据项</text></view>
                <view><text class="evidence-value">{{result.support.historicalPriceSamples??'未返回'}}</text><text class="evidence-label">历史价格样本</text></view>
              </view>
              <view v-if="result.missingFeatures.length" class="risk-missing"><text class="risk-section-label">还需补充核对</text><text class="risk-copy">{{result.missingFeatures.map(featureName).join('、')}}。</text></view>
              <uni-collapse class="risk-details">
                <uni-collapse-item title="查看数据与计算依据" :show-animation="false">
                  <view class="risk-facts"><text class="risk-copy">核验不改变信用分，收货前请确认交付内容。</text>
                    <text class="risk-mode">{{result.mode==='RULE_ONLY'?'规则核验 · 样本不足时降级':result.mode==='VALIDATED_FUSION'?'规则 + 孤立森林':result.mode==='CONTROLLED_FUSION'?(result.servingScope==='SITE_WIDE'?'场景训练模型 · 辅助核验':'受控场景模型 · 测试账号'):result.mode}}</text>
                    <view v-for="(value,key) in result.features" :key="key" class="risk-fact"><text>{{featureName(key)}}</text><text>{{formatFeature(key,value)}}</text></view>
                    <text class="risk-copy">近30天创建 {{result.support.created30d}} 笔 / 取消 {{result.support.cancelled30d}} 笔；已结交易 {{result.support.closed30d}} 笔 / 责任违约 {{result.support.responsibleBreaches30d}} 笔。</text>
                    <text class="risk-copy">历史价格样本 {{result.support.historicalPriceSamples}} 笔；中位价 {{result.support.historicalMedianPrice==null?'样本不足':'¥'+Number(result.support.historicalMedianPrice).toFixed(2)}}。</text>
                    <view v-if="result.featureDeviations?.length" class="risk-deviations">
                      <text class="risk-section-label">与训练期记录的主要偏离</text>
                      <view v-for="item in result.featureDeviations" :key="item.feature" class="risk-copy">{{featureName(item.feature)}}：{{formatFeature(item.feature,item.value)}}（训练中位数 {{formatFeature(item.feature,item.trainingMedian)}}）</view>
                      <text class="risk-copy">{{result.deviationNote}}</text>
                    </view>
                    <text class="risk-copy">{{result.calibration}}</text>
                  </view>
                </uni-collapse-item>
              </uni-collapse>
            </template>
            <view v-else-if="!busy" class="risk-intro">
              <view class="intro-symbol"><uni-icons type="search" size="30" color="var(--brand-accent-ink)" /></view>
              <text class="intro-title">交易前看一眼</text>
              
              
            </view>
            
          </view>
        </scroll-view>
        <view class="risk-sheet-footer">
          <button class="risk-submit" role="button" :tabindex="busy?-1:0" :aria-disabled="busy" :disabled="busy" :loading="busy" hover-class="entry-hover" @click="check" @keydown.enter.prevent="check" @keydown.space.prevent="check">{{error?'重新核验':result?'更新核验结果':'开始核验'}}</button>
        </view>
      </view>
    </uni-popup>
  </view>
</template>

<script setup>
import { ref, watch, onBeforeUnmount, nextTick } from 'vue';
import { onHide } from '@dcloudio/uni-app';
import { auth, request, requireAuth } from '../lib/api';
import { pageAccount } from '../lib/page-session.mjs';
import StatusPill from './StatusPill.vue';
import AssistantEntry from './AssistantEntry.vue';

const props=defineProps({goodsId:{type:[String,Number],required:true},compact:{type:Boolean,default:false},showAssistant:{type:Boolean,default:true}});
const result=ref(null),error=ref(''),busy=ref(false),riskPopup=ref(null),popupOpen=ref(false),riskSheet=ref(null);
let sequence=0;
const featureNames={cancelRate30d:'近30天取消率',breachRate30d:'近30天责任违约率',counterpartyConcentration30d:'近30天对手集中度',orders24h:'近24小时下单数',priceDeviation:'同类同成色价格偏离',creditProbability:'信用概率',creditEvidence:'信用证据量'};
function assessmentTitle(value){if(value.linkRisk?.flagged)return '请核对站外链接';return ({REVIEW_SIGNALS:'发现需核对的信号',VERIFY_DETAILS:'请核对交易资料',NO_RULE_ALERT:'当前未触发风险规则'})[value.assessmentStatus]||(value.riskLevel==='INSUFFICIENT_DATA'?'请核对交易资料':levels[value.riskLevel]||value.riskLevel);}
const levels={HIGH:'需重点核验',MEDIUM:'建议补充核验',LOW:'当前信号较低',INSUFFICIENT_DATA:'数据不足，谨慎判断'};
function featureName(key){return featureNames[key]||key;}
function formatFeature(key,value){
  if(value==null||!Number.isFinite(Number(value)))return '缺失';
  return ['cancelRate30d','breachRate30d','counterpartyConcentration30d','priceDeviation','creditProbability'].includes(key)
    ?(Number(value)*100).toFixed(1)+'%':Number(value).toFixed(key==='orders24h'?0:2);
}
// #ifdef H5
let returnFocusTarget=null,focusEpoch=0;
const focusableSelector='button,[href],input,select,textarea,[tabindex],[contenteditable="true"]';
function sheetElement(){return riskSheet.value?.$el||riskSheet.value;}
function focusElement(element){
  if(element?.isConnected&&typeof element.focus==='function')element.focus({preventScroll:true});
}
function sheetControls(sheet){
  return Array.from(sheet.querySelectorAll(focusableSelector)).filter(element=>
    element.tabIndex>=0&&!element.hasAttribute('disabled')&&element.getAttribute('aria-disabled')!=='true'
    &&!element.closest('[inert]')&&element.getClientRects().length>0
    &&getComputedStyle(element).visibility!=='hidden');
}
function focusSheet(){
  const sheet=sheetElement();
  if(!sheet?.isConnected)return;
  focusElement(sheet.querySelector('.sheet-close')||sheetControls(sheet)[0]||sheet);
}
function trapFocus(event){
  if(event.key!=='Tab'||!popupOpen.value)return;
  const sheet=sheetElement();
  if(!sheet?.isConnected)return;
  const controls=sheetControls(sheet),index=controls.indexOf(document.activeElement);
  if(!controls.length){event.preventDefault();focusElement(sheet);return;}
  if(index<0||(event.shiftKey&&index===0)||(!event.shiftKey&&index===controls.length-1)){
    event.preventDefault();focusElement(event.shiftKey?controls[controls.length-1]:controls[0]);
  }
}
function keepFocusInside(event){
  const sheet=sheetElement();
  if(popupOpen.value&&sheet?.isConnected&&!sheet.contains(event.target))focusSheet();
}
function stopFocus(restore=true){
  focusEpoch++;
  document.removeEventListener('keydown',trapFocus,true);
  document.removeEventListener('focusin',keepFocusInside,true);
  const target=returnFocusTarget;returnFocusTarget=null;
  if(restore)focusElement(target);
}
async function startFocus(){
  stopFocus(false);
  returnFocusTarget=document.activeElement;
  const current=++focusEpoch;
  document.addEventListener('keydown',trapFocus,true);
  document.addEventListener('focusin',keepFocusInside,true);
  // uni-popup 先在 nextTick 挂载内容，再由子组件完成一次渲染。
  await nextTick();await nextTick();
  if(current===focusEpoch&&popupOpen.value)focusSheet();
}
// #endif
function stopPending(){sequence++;busy.value=false;}
function openPopup(){riskPopup.value?.open();}
function closePopup(restoreFocus=true){
  stopPending();popupOpen.value=false;
  // #ifdef H5
  stopFocus(restoreFocus!==false);
  // #endif
  riskPopup.value?.close();
}
function popupChanged(event){
  popupOpen.value=event.show;
  if(!event.show)stopPending();
  // #ifdef H5
  if(event.show)startFocus();else stopFocus();
  // #endif
}
watch(()=>[props.goodsId,pageAccount(auth)],()=>{
  closePopup();result.value=null;error.value='';
},{flush:'sync'});
onHide(()=>closePopup(false));
onBeforeUnmount(()=>{
  stopPending();popupOpen.value=false;
  // #ifdef H5
  stopFocus(false);
  // #endif
});
async function check(){
  if(busy.value||!requireAuth())return;
  const current=++sequence;busy.value=true;error.value='';result.value=null;
  try{
    const value=await request('/algorithms/risk/goods/'+encodeURIComponent(props.goodsId),'POST');
    if(current===sequence)result.value=value;
  }catch(e){if(current===sequence)error.value=e.message;}
  finally{if(current===sequence)busy.value=false;}
}
</script>

<style scoped>
.risk-advisory{margin:12px 0;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:14px}
.risk-advisory.is-compact{margin:0;border:0;border-radius:0}
.risk-advisory .risk-entry{display:flex;align-items:center;gap:11px;width:100%;min-height:70px;margin:0;padding:14px 16px;background:var(--brand-paper);border:0;border-radius:14px 14px 0 0;text-align:left;line-height:1.45}
.risk-advisory.is-compact .risk-entry{min-height:64px;padding:11px 0;border-radius:0}
.risk-entry::after,.sheet-close::after,.risk-submit::after{border:0}
.risk-entry-icon{width:34px;height:34px;display:flex;align-items:center;justify-content:center;flex-shrink:0;background:var(--brand-fill);border-radius:10px}
.risk-entry-copy{min-width:0;flex:1}
.risk-entry-title{display:flex;align-items:center;gap:7px;flex-wrap:wrap;color:var(--brand-ink);font-size:14px;font-weight:650}
.risk-entry-result{font-size:12px;font-weight:500;color:var(--brand-accent-ink);background:var(--brand-fill);padding:2px 5px;border-radius:4px}
.risk-entry-note{display:block;margin-top:3px;font-size:12px;font-weight:400;color:var(--brand-muted)}
.risk-advisory :deep(.assistant-entry){width:calc(100% - 32px);margin:0 16px;padding:11px 0;border:0;border-top:1px solid var(--brand-line);border-radius:0;background:var(--brand-paper)}
.risk-advisory.is-compact :deep(.assistant-entry){width:100%;margin:0}
.entry-hover{opacity:.72}
.risk-sheet{width:100%;max-width:600px;margin:0 auto;border-radius:22px 22px 0 0;background:var(--brand-paper);overflow:hidden;box-shadow:0 -12px 48px rgba(var(--brand-ink-rgb), 0.039)}
.sheet-grabber{width:32px;height:4px;margin:9px auto 4px;border-radius:6px;background:var(--brand-fill)}
.risk-sheet-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px 12px 20px}
.sheet-title{display:block;font-size:18px;line-height:1.5;font-weight:700;color:var(--brand-ink)}
.sheet-subtitle{display:block;margin-top:2px;font-size:12px;color:var(--brand-muted)}
.risk-sheet .sheet-close{width:44px;height:44px;min-height:44px;flex-shrink:0;display:flex;align-items:center;justify-content:center;padding:0;margin:0;border:0;border-radius:50%;background:var(--brand-canvas)}
.risk-sheet-scroll{height:calc(84vh - 152px);max-height:520px;min-height:100px}
.risk-sheet-content{padding:4px 20px 16px}
.risk-result-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 0}
.result-label{font-size:15px;font-weight:650;color:var(--brand-ink)}
.risk-reason{display:flex;align-items:flex-start;gap:8px;padding:10px 12px;margin-bottom:7px;border-radius:10px;background:var(--brand-canvas);color:var(--brand-accent-ink);font-size:13px;line-height:1.65}
.risk-reason text{min-width:0;flex:1;overflow-wrap:anywhere}
.risk-copy{display:block;margin-top:8px;font-size:12px;line-height:1.75;color:var(--brand-muted);overflow-wrap:anywhere}
.risk-evidence-overview{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:17px 0;padding:15px 6px;background:var(--brand-canvas);border-radius:12px}
.risk-evidence-overview>view{text-align:center;min-width:0}
.evidence-value{display:block;font-size:19px;font-weight:700;color:var(--brand-ink);line-height:1.5;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.evidence-label{display:block;font-size:12px;color:var(--brand-muted);margin-top:3px}
.risk-missing{padding:12px 14px;border:1px solid var(--brand-line);border-radius:10px;margin-bottom:16px}
.risk-section-label{display:block;font-size:13px;font-weight:600;color:var(--brand-ink)}
.risk-details{border:1px solid var(--brand-line);border-radius:12px;overflow:hidden}
.risk-details :deep(.uni-collapse-item__title-text){font-size:13px;font-weight:600;color:var(--brand-ink)}
.risk-facts{padding:0 13px 14px}
.risk-mode{display:block;padding:5px 0 10px;font-size:12px;color:var(--brand-muted)}
.risk-fact{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:7px 0;border-top:1px solid var(--brand-line);font-size:12px;color:var(--brand-muted);line-height:1.6}
.risk-fact>text:last-child{flex-shrink:0;color:var(--brand-ink);font-variant-numeric:tabular-nums}
.risk-deviations{margin-top:13px;padding-top:12px;border-top:1px solid var(--brand-line)}
.risk-error{display:flex;align-items:flex-start;gap:8px;margin:5px 0 12px;padding:12px;background:var(--brand-canvas);border-radius:10px;color:var(--brand-danger);font-size:13px;line-height:1.7;overflow-wrap:anywhere}
.risk-loading{display:flex;align-items:center;justify-content:center;gap:9px;padding:28px 10px;font-size:13px;color:var(--brand-accent-ink)}
.risk-intro{padding:18px 8px 22px;text-align:center}
.intro-symbol{display:flex;align-items:center;justify-content:center;width:58px;height:58px;margin:0 auto 16px;border-radius:20px;background:var(--brand-accent-soft);color:var(--brand-accent-ink)}
.intro-title{display:block;font-size:17px;font-weight:700;color:var(--brand-ink)}
.risk-sheet-footer{padding:12px 20px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--brand-line);background:var(--brand-paper)}
.risk-sheet .risk-submit{width:100%;min-height:46px;display:flex;align-items:center;justify-content:center;margin:0;padding:12px 16px;background:var(--brand-accent);color:var(--brand-paper);border:0;border-radius:23px;font-size:15px;font-weight:650;line-height:1.45}
@media(max-width:360px){.risk-sheet-heading{padding-left:16px}.risk-sheet-content{padding-left:16px;padding-right:16px}.risk-sheet-footer{padding-left:16px;padding-right:16px}.risk-entry-title{font-size:13px}.risk-entry-note{font-size:12px}.evidence-value{font-size:17px}}
</style>
