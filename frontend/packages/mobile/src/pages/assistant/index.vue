<template>
  <view class="page assistant-page" :class="{'is-general-start':!turns.length&&!supportActive&&!goodsId&&!orderNo&&!reservationId}">
    <view class="assistant-topbar">
      <view class="assistant-identity"><view class="assistant-logo"><uni-icons type="chatbubble-filled" :size="22" color="var(--brand-accent)"/></view><text class="identity-name">集市助手</text></view>
      <view class="topbar-actions"><button class="assistant-header-action" aria-label="对话记录" :disabled="interfaceBusy" @click="openHistory"><uni-icons type="clock" :size="18" color="currentColor"/><text>对话记录</text></button><button class="assistant-header-action is-primary" aria-label="新对话" :disabled="interfaceBusy||(!turns.length&&!supportActive)" @click="newConversation"><uni-icons type="plusempty" :size="18" color="currentColor"/><text>新对话</text></button></view>
    </view>

    <scroll-view class="assistant-scroll" scroll-y :scroll-into-view="scrollTarget" scroll-with-animation>
      <view class="dialogue-body">
        <view v-if="!turns.length&&!supportActive" id="conversation-start" class="greeting-turn">
          <view class="greeting-avatar"><uni-icons type="chatbubble-filled" :size="18" color="var(--brand-ink)"/></view>
          <view class="greeting-content">
            
            <view class="greeting-bubble"><text class="greeting-text" selectable>{{greetingText}}</text></view>
            <view v-if="!turns.length&&!supportActive&&!contextLoading&&!contextError" class="starter-replies"><button v-for="item in starterPrompts" :key="item.title" :disabled="interfaceBusy" @click="choosePrompt(item)">{{item.title}}</button></view>
          </view>
        </view>
        
        <view v-if="contextLoading" class="context-loading"><uni-load-more status="loading" :show-text="false" icon-type="circle"/><text>正在读取关联信息</text></view>
        <view v-else-if="contextError" class="context-failed"><text>{{contextError}}</text><button @click="loadContext">重新读取</button></view>
        <view v-else-if="context&&(goodsId||orderNo||reservationId)" class="context-panel">
          <view class="context-heading"><text>{{contextLabel}}</text><button v-if="!supportActive&&!orderNo&&!reservationId" class="change-product" :disabled="interfaceBusy" @click="openPicker">{{goodsId?'换一件':'关联商品'}}<uni-icons type="right" :size="12" color="var(--brand-muted)"/></button><button v-else class="change-product" @click="openContext">查看详情<uni-icons type="right" :size="12" color="var(--brand-muted)"/></button></view>
          <button v-if="context.product" class="context-product" @click="openContext">
            <image v-if="context.product.image&&!contextImageFailed" class="context-photo" :src="media(context.product.image)" mode="aspectFill" @error="contextImageFailed=true"/>
            <view v-else class="context-photo photo-empty"><uni-icons type="image" :size="24" color="var(--brand-muted)"/></view>
            <view class="context-product-copy"><text class="context-product-title">{{context.product.title}}</text><text class="context-product-sub">{{[goodsConditionText(context.product.condition),goodsDeliveryText(context.product.deliveryMethod)].filter(Boolean).join(' · ')}}</text><view class="context-price-line"><text class="context-price">{{assistantPrice(context.product.price)?'¥'+assistantPrice(context.product.price):'价格未提供'}}</text><text v-if="context.seller" class="context-seller">{{context.seller.displayName}}</text></view></view>
          </button>
          <text v-else class="unlinked-note">{{context.kind==='ONLINE'?'已关联你的线上订单':'已关联你的线下预约'}} · {{statusText(context.facts?.trade?.status)}}</text>
          <view v-if="context.kind==='GOODS'&&creditScore" class="context-credit"><uni-icons type="medal" :size="14" color="var(--brand-accent-ink)"/><text>卖家履约信用 {{creditScore}}</text></view>
        </view>

        <view v-for="turn in turns" :id="'turn-'+turn.id" :key="turn.id" class="conversation-turn">
          <view class="user-message"><text selectable>{{turn.question}}</text></view>
          <view class="reply-identity"><view class="reply-avatar"><uni-icons type="chatbubble-filled" :size="14" color="var(--brand-ink)"/></view><text>集市小助手</text></view>
          <view v-if="turn.status==='pending'" class="reply-loading"><uni-load-more status="loading" :show-text="false" icon-type="circle"/><view><text>正在查找…</text></view></view>
          <view v-else-if="turn.status==='failed'||turn.status==='interrupted'" class="reply-error"><text>{{turn.error||'查询已暂停，可重试。'}}</text><button :disabled="interfaceBusy||supportActive" @click="retryTurn(turn)"><uni-icons type="refreshempty" :size="14" color="var(--brand-accent-ink)"/>重新查询</button></view>
          <view v-else-if="turn.reply" class="assistant-message">
            <text class="reply-answer" selectable>{{readableReply(turn.reply.answer)}}</text>
            <button v-if="turn.reply.insights?.length||turn.reply.advice?.length" class="insights-toggle" @click="turn.insightsOpen=!turn.insightsOpen"><uni-icons type="auth" :size="15" color="var(--brand-accent-ink)"/><text>{{turn.insightsOpen?'收起信息':'更多信息'}}</text><uni-icons :type="turn.insightsOpen?'top':'bottom'" :size="12" color="var(--brand-accent-ink)"/></button>
            <view v-if="turn.insightsOpen&&turn.reply.insights?.length" class="insight-list"><view v-for="insight in turn.reply.insights" :key="insight.id" :class="['insight-item',insight.tone==='warning'&&'insight-warning']"><text class="insight-title">{{insight.title}}</text><text class="insight-text" selectable>{{readableReply(insight.text)}}</text></view></view>
            <view v-if="turn.insightsOpen&&turn.reply.advice?.length" class="advice-list"><text class="advice-label">你可以这样做</text><view v-for="(item,index) in turn.reply.advice" :key="index" class="advice-item"><text class="advice-index">{{index+1}}</text><text selectable>{{item}}</text></view></view>
            
            <view v-if="turn.reply.actions?.length" class="reply-actions"><template v-for="action in turn.reply.actions" :key="action.path"><button v-if="assistantActionPath(action.path)" @click="openAction(action.path)">{{action.label||action.title}}<uni-icons type="right" :size="12" color="var(--brand-accent-ink)"/></button></template></view>

          </view>
        </view>
        <view v-if="supportSelectedId" class="support-thread">
          <view class="support-divider"><view/><text>客服会话</text><view/></view>
          <StatePanel v-if="supportDetailError" compact state="error" title="客服记录暂未同步" :description="supportDetailError" action-text="重新读取" @action="retrySupportDetail"/>
          <StatePanel v-else-if="supportDetailLoading&&!supportConversation" compact state="loading" title="正在读取客服记录"/>
          <view v-if="supportConversation" class="support-thread-heading"><view><text class="support-subject">{{supportConversation.subject}}</text></view><button class="support-status" @click="scrollSupportLatest()">{{supportStatusText(supportConversation.status)}}<uni-icons type="bottom" :size="12" color="var(--brand-accent-ink)"/></button></view>
          <template v-if="supportConversation"><view v-for="message in supportConversation.messages" :key="message.id" :class="['support-message',message.role==='SYSTEM'&&'support-message-system']">
            <text v-if="message.role==='SYSTEM'" class="support-system-copy">{{message.content}}</text>
            <template v-else><view v-if="message.role!=='USER'" class="reply-identity"><view class="reply-avatar"><uni-icons :type="message.role==='STAFF'?'headphones':'chatbubble-filled'" :size="15" color="var(--brand-ink)"/></view><text>{{supportRole(message)}}</text><text class="support-message-time">{{time(message.createdAt)}}</text></view><view :class="message.role==='USER'?'user-message':'assistant-message'"><text :class="message.role==='USER'?'':'reply-answer'" selectable>{{message.role==='AI'?readableReply(message.content):message.content}}</text></view></template>
          </view></template>
          <view id="support-latest" class="dialogue-end"/>
        </view>
        <view v-if="supportActionError&&!handoffFeedback" class="support-action-error" role="alert">{{supportActionError}}<text v-if="question.trim()">输入内容已保留，可再次发送重试。</text></view>
        <view id="dialogue-end" class="dialogue-end"/>
      </view>
    </scroll-view>

    <view class="composer-wrap">
      <view v-if="handoffBanner" :class="['handoff-banner','handoff-'+handoffBanner.tone]" role="status" aria-live="polite"><uni-icons :type="handoffBanner.tone==='human'?'headphones':'info'" :size="19" :color="handoffBanner.tone==='human'?'var(--brand-accent-ink)':'var(--brand-accent-ink)'"/><view><text class="handoff-banner-title">{{handoffBanner.title}}</text><text v-if="handoffBanner.tone==='error'" class="handoff-banner-detail">{{handoffBanner.detail}}</text></view></view>

      <view v-if="supportConversation?.status==='CLOSED'" class="closed-composer"><text>本次咨询已结束，记录仍然保留</text><button @click="newConversation">开启新对话</button></view>
      <template v-else><view class="composer"><textarea v-model="question" class="question-input" :maxlength="600" auto-height :disabled="interfaceBusy" :adjust-position="true" :cursor-spacing="20" confirm-type="send" :show-confirm-bar="false" :placeholder="supportConversation?.status==='HUMAN'?'输入消息，发送给人工客服…':'说说你想了解什么…'" @confirm="sendMessage"/><view class="composer-bottom"><view class="composer-tools"><button v-if="!supportActive" class="composer-link" :disabled="interfaceBusy" @click="openPicker"><uni-icons type="shop" :size="15" color="var(--brand-muted)"/><text>{{goodsId?'换件商品聊':'选商品聊聊'}}</text></button><button v-if="!supportActive||supportConversation?.status==='AI'" class="composer-link" :disabled="interfaceBusy" @click="openSupport"><uni-icons type="headphones" :size="15" color="var(--brand-muted)"/><text>{{handoffFeedback?'重试转人工':'转人工'}}</text></button><button v-else-if="supportConversation?.status!=='CLOSED'" class="composer-link" :disabled="interfaceBusy||supportDetailLoading||!!supportDetailError" @click="closeSupport">结束咨询</button></view><button class="send-button" :disabled="!canSend" :loading="interfaceBusy" aria-label="发送问题" @click="sendMessage"><uni-icons v-if="!interfaceBusy" type="arrow-up" :size="22" :color="canSend?'var(--brand-paper)':'var(--brand-muted)'"/></button></view></view><view v-if="question.length>=500" class="composer-caption"><text>{{question.length}}/600</text></view></template>
    </view>

    <uni-popup :key="historyPopupVersion" ref="historyPopup" :type="webPortal?'center':'bottom'" background-color="var(--brand-paper)" :border-radius="webPortal?'20px':'22px 22px 0 0'" :safe-area="false" @change="historyChanged">
      <view class="support-history-panel" :class="{'is-desktop':webPortal}">
        <view class="picker-heading"><text class="picker-title">对话记录</text><button class="picker-close" aria-label="关闭对话记录" @click="closeSupportHistory"><uni-icons type="closeempty" :size="22" color="var(--brand-muted)"/></button></view>
        <view class="history-tabs" role="tablist" aria-label="记录类型"><button role="tab" :aria-selected="historyMode==='assistant'" :class="{selected:historyMode==='assistant'}" @click="switchHistoryMode('assistant')">助手对话</button><button role="tab" :aria-selected="historyMode==='support'" :class="{selected:historyMode==='support'}" @click="switchHistoryMode('support')">人工咨询</button></view>
        <scroll-view class="support-history-list" scroll-y>
          <template v-if="historyMode==='assistant'">
            <StatePanel v-if="assistantHistoryError" compact state="error" title="记录暂未同步" :description="assistantHistoryError" action-text="重新读取" @action="assistantHistory.loadHistory(true)"/>
            <StatePanel v-else-if="assistantHistoryLoading&&!assistantConversations.length" compact state="loading" title="正在读取对话"/>
            <view v-else-if="!assistantConversations.length" class="history-empty"><uni-icons type="chatbubble" :size="32" color="var(--brand-muted)"/><text>还没有对话记录</text><text>提问后会自动保存在这里</text></view>
            <text v-if="assistantDetailError" class="history-detail-error" role="alert">{{assistantDetailError}}</text>
            <button v-for="entry in assistantConversations" :key="entry.id" class="support-history-row" :disabled="interfaceBusy" @click="openAssistantConversation(entry.id)"><view><text class="support-history-title">{{entry.subject}}</text><text class="support-history-time">{{time(entry.updatedAt)}}</text></view><text class="support-history-preview">{{readableReply(entry.lastMessagePreview||'')}}</text></button>
            <button v-if="assistantHistoryHasMore" class="support-history-more" :disabled="assistantHistoryLoading" :loading="assistantHistoryLoading" @click="assistantHistory.loadHistory(false)">加载更多</button>
          </template>
          <template v-else>
            <StatePanel v-if="supportHistoryError" compact state="error" title="记录暂未同步" :description="supportHistoryError" action-text="重新读取" @action="supportSession.retryHistory"/>
            <StatePanel v-else-if="supportHistoryLoading&&!supportHistory.length" compact state="loading" title="正在读取人工咨询"/>
            <view v-else-if="!supportHistory.length" class="history-empty"><uni-icons type="headphones" :size="32" color="var(--brand-muted)"/><text>还没有人工咨询记录</text></view>
            <button v-for="entry in supportHistory" :key="entry.id" class="support-history-row" :disabled="interfaceBusy||supportDetailLoading" @click="openSupportConversation(entry.id)"><view><text class="support-history-title">{{entry.subject}}</text><text class="support-history-state">{{supportStatusText(entry.status)}}</text></view><text class="support-history-preview">{{entry.lastMessagePreview||'暂无消息'}}</text><text class="support-history-time">{{time(entry.updatedAt)}}</text></button>
            <button v-if="supportHistoryHasMore" class="support-history-more" :disabled="supportHistoryLoading" :loading="supportHistoryLoading" @click="supportSession.loadHistory(false)">加载更多</button>
          </template>
        </scroll-view>
      </view>
    </uni-popup>

    <uni-popup ref="productPopup" type="bottom" background-color="var(--brand-paper)" border-radius="22px 22px 0 0" :safe-area="false" @change="pickerChanged">
      <view class="product-picker">
        <view class="picker-heading"><view><text class="picker-title">选一件商品聊聊</text></view><button class="picker-close" aria-label="关闭商品选择" @click="closePicker"><uni-icons type="closeempty" :size="23" color="var(--brand-muted)"/></button></view>
        <view class="picker-search"><uni-search-bar v-model="pickerKeyword" :maxlength="100" placeholder="搜索商品、品牌或型号" :radius="20" cancel-button="none" @confirm="searchProducts" @clear="clearProductSearch"/><button @click="searchProducts">搜索</button></view>
        <scroll-view class="picker-results" scroll-y>
          <StatePanel v-if="productsError" state="error" title="商品暂时未读取成功" :description="productsError" action-text="重新加载" compact @action="searchProducts"/>
          <StatePanel v-else-if="productsLoading" state="loading" title="正在寻找在售好物" compact/>
          <StatePanel v-else-if="!products.length" title="没有找到相关商品"  compact/>
          <button v-for="product in products" :key="product.id" class="picker-product" @click="selectProduct(product)"><image v-if="(product.coverImage||product.images?.[0])&&!failedImages[product.id]" class="picker-photo" :src="media(product.coverImage||product.images[0])" mode="aspectFill" @error="failedImages[product.id]=true"/><view v-else class="picker-photo photo-empty"><uni-icons type="image" :size="23" color="var(--brand-muted)"/></view><view class="picker-product-copy"><text>{{product.title}}</text><text class="picker-seller">{{product.sellerUsername||product.sellerName||'校园卖家'}}</text><text class="picker-price">{{assistantPrice(product.price)?'¥'+assistantPrice(product.price):'价格未提供'}}</text></view><uni-icons type="right" :size="14" color="var(--brand-muted)"/></button>
          <ListPager v-if="products.length&&!productsLoading&&!productsError" :count="products.length" :total="productsTotal" :has-more="productsMore" :loading="productsLoadingMore" :error="productsMoreError" @more="moreProducts"/>
        </scroll-view>
      </view>
    </uni-popup>
  </view>
</template>

<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import { onLoad, onShow, onHide } from '@dcloudio/uni-app';
import { auth, request, query, requireAuth, go, media, statusText, time, confirm, notify } from '../../lib/api';
import { pageAccount } from '../../lib/page-session.mjs';
import { usePagedList } from '../../lib/paged-list.mjs';
import { supportContext, supportContextLabel, supportStatusText } from '../../lib/support-client.mjs';
import { useSupportSession } from '../../lib/support-session.mjs';
import { assistantId, assistantPrice, assistantActionPath, assistantPrompts, assistantReplyValid, assistantReadableText } from '../../lib/assistant-commerce.mjs';
import pagesConfig from '../../pages.json';
import {useAssistantHistory} from '../../lib/assistant-history.mjs';
import {goodsConditionText,goodsDeliveryText} from '../../lib/goods-labels.mjs';
import StatePanel from '../../components/StatePanel.vue';
import ListPager from '../../components/ListPager.vue';

const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
const pageTitles=Object.fromEntries(pagesConfig.pages.map(page=>['/'+page.path,page.style?.navigationBarTitleText||'相关页面']));
const readableReply=value=>assistantReadableText(value,pageTitles);
const question=ref(''),goodsId=ref(''),orderNo=ref(''),reservationId=ref('');
const turns=ref([]),busy=ref(false),availability=ref(null),statusError=ref(''),scrollTarget=ref('');
const context=ref(null),contextLoading=ref(false),contextError=ref(''),routeContextError=ref(''),contextImageFailed=ref(false);
const productPopup=ref(null),pickerVisible=ref(false),pickerKeyword=ref(''),appliedProductKeyword=ref(''),failedImages=ref({});
const historyPopup=ref(null),historyPopupVersion=ref(0),historyVisible=ref(false),historyMode=ref('assistant'),initialSupportId=ref(''),handoffFeedback=ref('');
let visible=false,sequence=0,statusSequence=0,contextSequence=0,turnNumber=0;
const supportSession=useSupportSession({request,account:()=>auth.accessToken?JSON.stringify([pageAccount(auth),auth.user?.campusId??'']):'',confirm});
const {selectedId:supportSelectedId,conversation:supportConversation,busy:supportBusy,detailLoading:supportDetailLoading,detailError:supportDetailError,actionError:supportActionError,history:supportHistory,historyLoading:supportHistoryLoading,historyError:supportHistoryError,historyHasMore:supportHistoryHasMore}=supportSession;
const assistantHistory=useAssistantHistory({request,account:()=>auth.accessToken?JSON.stringify([pageAccount(auth),auth.user?.campusId??'']):''});
const {selectedId:assistantConversationId,history:assistantConversations,historyLoading:assistantHistoryLoading,historyError:assistantHistoryError,detailLoading:assistantDetailLoading,detailError:assistantDetailError,hasMore:assistantHistoryHasMore}=assistantHistory;
const supportActive=computed(()=>!!supportSelectedId.value);
const interfaceBusy=computed(()=>busy.value||supportBusy.value||assistantDetailLoading.value);
const canSend=computed(()=>!interfaceBusy.value&&!!question.value.trim()&&question.value.trim().length<=600&&(supportSelectedId.value?!!supportConversation.value&&!supportDetailLoading.value&&!supportDetailError.value&&supportConversation.value.status!=='CLOSED':!contextLoading.value&&!contextError.value));
const supportRole=message=>message.role==='STAFF'?'人工客服':message.mode==='GROUNDED_MODEL'?'AI 客服':'平台指引';
const handoffBanner=computed(()=>{
  if(supportBusy.value&&['requestHuman','handoff'].includes(supportSession.operation.value))return{tone:'pending',title:'正在申请人工客服',detail:'正在确认申请结果，请稍候…'};
  if(supportConversation.value?.status==='HUMAN')return{tone:'human',title:'人工客服已接入',detail:'接下来由人工回复，助手已停止自动回复。'};
  if(supportConversation.value?.status==='WAITING')return{tone:'waiting',title:'已申请人工 · 等待接待',detail:'尚未有人工接入，助手会继续回复。接入后会提醒你。'};
  if(handoffFeedback.value)return{tone:'error',title:'人工申请暂未确认',detail:handoffFeedback.value};
  return null;
});
watch(()=>[supportSelectedId.value,supportConversation.value?.status],([id,state],[oldId,oldState])=>{
  if(!visible||!id)return;
  if(['WAITING','HUMAN','CLOSED'].includes(state))handoffFeedback.value='';
  if(id===oldId&&state==='HUMAN'&&['AI','WAITING'].includes(oldState)&&!['requestHuman','handoff'].includes(supportSession.operation.value))notify('人工客服已接入，接下来由人工回复');
},{flush:'sync'});
const answer=computed(()=>[...turns.value].reverse().find(turn=>turn.reply)?.reply||null);
const error=computed(()=>[...turns.value].reverse().find(turn=>turn.status==='failed')?.error||'');
const prompts=computed(()=>assistantPrompts(context.value?.kind||(orderNo.value?'ONLINE':reservationId.value?'MEETUP':goodsId.value?'GOODS':'GENERAL')));
const starterPrompts=computed(()=>goodsId.value||orderNo.value||reservationId.value?prompts.value.slice(0,3):[prompts.value[0],prompts.value[1],prompts.value[3]]);
// 固定开场语只负责引导，不计入问答历史，也不伪装为模型返回的分析。
const greetingText=computed(()=>{
  if(supportSelectedId.value)return supportConversation.value?.status==='HUMAN'?'人工客服已接入，你想咨询什么？':supportConversation.value?.status==='CLOSED'?'本次咨询已结束。':'正在等待人工，我可以先帮你解答。';
  if(contextError.value)return '关联信息暂未加载，请重试或换件商品。';
  if(context.value?.kind==='GOODS'&&context.value.product?.title)return '关于“'+context.value.product.title+'”，你想了解什么？';
  if(context.value?.kind==='ONLINE'||context.value?.kind==='MEETUP')return '这笔'+(context.value.kind==='ONLINE'?'订单':'预约')+'有什么想了解的？';
  if(goodsId.value||orderNo.value||reservationId.value)return '正在加载关联信息，你可以先提问。';
  return '你好，想聊点什么？';
});
const contextLabel=computed(()=>orderNo.value?'当前咨询 · 线上订单':reservationId.value?'当前咨询 · 线下预约':goodsId.value?'当前咨询的商品':'让建议更具体');
const creditScore=computed(()=>{const credit=context.value?.facts?.credit;const score=credit?.bayesianScore??credit?.creditScore??credit?.score;return score!=null&&String(score).trim()!==''&&Number.isFinite(Number(score))?Number(score).toFixed(1):'';});
const contextParams=()=>({goodsId:goodsId.value||null,orderNo:orderNo.value||null,reservationId:reservationId.value||null});
// 首次读取、重试和回到页面都以服务器会话为准；消息轮询不重复读取商品资料。
watch(()=>supportSelectedId.value&&String(supportConversation.value?.id)===supportSelectedId.value
  ?JSON.stringify([supportSelectedId.value,supportContext(supportConversation.value)]):'',linked=>{
  if(visible&&linked)syncSupportContext();
},{flush:'sync'});

const productResults=usePagedList({
  account:()=>visible&&pickerVisible.value?pageAccount(auth):'',
  path:page=>'/goods'+query({status:'APPROVED',keyword:appliedProductKeyword.value||undefined,size:12,page,sortBy:'createdAt',sortDirection:'DESC'}),
  request:async path=>{const data=await request(path);if(!data||!Array.isArray(data.content)||data.content.some(item=>!assistantId(item?.id)))throw new Error('商品列表未完整返回，请重试');return data;},
});
const {items:products,total:productsTotal,hasMore:productsMore,loading:productsLoading,loadingMore:productsLoadingMore,error:productsError,moreError:productsMoreError}=productResults;

onLoad(options=>{
  if(options?.supportId!==undefined){
    initialSupportId.value=assistantId(options.supportId);
    if(!initialSupportId.value||['goodsId','orderNo','reservationId'].some(key=>options[key])){routeContextError.value='客服会话编号或关联信息有误，请从客服记录重新打开';contextError.value=routeContextError.value;initialSupportId.value='';}
    return;
  }
  const selectedGoods=assistantId(options?.goodsId),selectedReservation=assistantId(options?.reservationId);
  const selectedOrder=typeof options?.orderNo==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(options.orderNo)?options.orderNo:'';
  const invalid=(options?.goodsId&&!selectedGoods)||(options?.reservationId&&!selectedReservation)||(options?.orderNo&&!selectedOrder);
  if(invalid||[selectedGoods,selectedOrder,selectedReservation].filter(Boolean).length>1){routeContextError.value=invalid?'关联信息格式不正确，请从详情页重新进入或重新选择商品':'一次只可关联一笔交易或一件商品，请从详情页重新进入或重新选择商品';contextError.value=routeContextError.value;return;}
  goodsId.value=selectedGoods;orderNo.value=selectedOrder;reservationId.value=selectedReservation;
});
onShow(()=>{visible=true;if(requireAuth()){supportSession.activate();assistantHistory.activate();loadStatus();if(initialSupportId.value){const id=initialSupportId.value;initialSupportId.value='';openSupportConversation(id);}else{loadContext();if(!turns.value.length&&!supportActive.value)scrollToGreeting();}}});
onHide(stop);
onBeforeUnmount(()=>{stop();supportSession.dispose();assistantHistory.dispose();});
watch(()=>JSON.stringify([pageAccount(auth),auth.user?.campusId??'']),()=>{
  sequence++;statusSequence++;contextSequence++;turns.value=[];question.value='';busy.value=false;
  goodsId.value='';orderNo.value='';reservationId.value='';context.value=null;contextError.value='';routeContextError.value='';contextLoading.value=false;
  availability.value=null;statusError.value='';closePicker();productResults.cancel(true);
  handoffFeedback.value='';initialSupportId.value='';assistantHistory.reset();closeSupportHistory();
  if(visible&&auth.accessToken){assistantHistory.activate();loadStatus();loadContext();scrollToGreeting();}
},{flush:'sync'});

function stop(){visible=false;sequence++;statusSequence++;contextSequence++;contextLoading.value=false;busy.value=false;for(const turn of turns.value)if(turn.status==='pending')turn.status='interrupted';closePicker();closeSupportHistory();productResults.cancel(true);supportSession.deactivate();assistantHistory.activate(false);}
async function loadStatus(){const version=++statusSequence;statusError.value='';try{const data=await request('/algorithms/assistant/status');if(version===statusSequence)availability.value=data;}catch(e){if(version===statusSequence)statusError.value=e.message||'读取失败';}}
async function loadContext(){
  if(!visible||!auth.accessToken)return;
  if(routeContextError.value){contextError.value=routeContextError.value;return;}
  const version=++contextSequence;contextLoading.value=true;contextError.value='';contextImageFailed.value=false;
  try{const data=await request('/algorithms/assistant/context'+query(contextParams()));if(version!==contextSequence)return;if(!data||!['GENERAL','GOODS','ONLINE','MEETUP'].includes(data.kind))throw new Error('关联信息未完整返回，请重试');context.value=data;}
  catch(e){if(version===contextSequence){context.value=null;contextError.value=e.message||'暂时无法读取关联信息';}}
  finally{if(version===contextSequence)contextLoading.value=false;}
}
function openContext(){if(orderNo.value)go('/pages/orders/detail?orderNo='+encodeURIComponent(orderNo.value));else if(reservationId.value)go('/pages/reservations/detail?id='+encodeURIComponent(reservationId.value));else if(goodsId.value)go('/pages/goods/detail?id='+encodeURIComponent(goodsId.value));}
function openAction(path){const safe=assistantActionPath(path);if(safe?.split('?')[0]==='/pages/support/index')return openSupport();if(safe)go(safe);}
async function openSupport(){
  if(!visible||interfaceBusy.value||!requireAuth())return;
  if(routeContextError.value){handoffFeedback.value=routeContextError.value;notify('关联信息有误，暂未提交人工申请');return;}
  const version=sequence;
  handoffFeedback.value='';
  let success;
  if(supportSelectedId.value){
    const state=supportConversation.value?.status;
    if(state==='WAITING'||state==='HUMAN'){notify(state==='HUMAN'?'人工客服已接入':'已在等待人工，助手会继续回复');return;}
    if(state!=='AI'){notify('请先重新读取客服状态');return;}
    success=await supportSession.handoff();
  }else{
    const subject=(goodsId.value?'商品咨询 #'+goodsId.value:orderNo.value?'订单咨询：'+orderNo.value:reservationId.value?'预约咨询 #'+reservationId.value:'申请人工客服').replace(/\s+/g,' ').slice(0,120);
    const answerIds=turns.value.filter(turn=>turn.status==='done').map(turn=>assistantId(turn.reply?.answerId)).filter(Boolean);
    success=await supportSession.requestHuman(contextParams(),subject,answerIds);
  }
  if(!visible||version!==sequence)return;
  if(success){
    const imported=new Set((supportConversation.value?.assistantAnswerIds||[]).map(String));
    turns.value=turns.value.filter(turn=>!imported.has(String(turn.reply?.answerId)));
    const state=supportConversation.value?.status;
    notify(state==='HUMAN'?'人工客服已接入，后续由人工回复':state==='CLOSED'?'该咨询已结束，可开启新对话':'人工申请已提交，等待期间助手继续回复');
    scrollSupportLatest();
  }else{
    handoffFeedback.value='人工申请暂未确认，助手会继续回复。可点击“重试转人工”重新确认。';
    notify('人工申请暂未确认，助手继续接待');
  }
}
function newConversation(){if(interfaceBusy.value||!supportSession.clearCurrent())return;sequence++;assistantHistory.clearSelection();turns.value=[];question.value='';handoffFeedback.value='';initialSupportId.value='';closeSupportHistory();scrollToGreeting();}
async function scrollToGreeting(){const version=sequence;scrollTarget.value='';await nextTick();if(visible&&version===sequence&&!turns.value.length)scrollTarget.value='conversation-start';}
function choosePrompt(item){if(supportActive.value||interfaceBusy.value)return;if(item.selectProduct)return openPicker();question.value=item.question;return ask();}
async function scrollToTurn(id){scrollTarget.value='';await nextTick();if(visible)scrollTarget.value='turn-'+id;}

async function ask(){
  if(!visible||interfaceBusy.value||supportActive.value||contextLoading.value||contextError.value||!question.value.trim()||!requireAuth())return;
  const text=question.value.trim();if(text.length>600)return;
  const previousQuestions=turns.value.filter(turn=>turn.status==='done').slice(-4).map(turn=>turn.question);
  const turn={id:++turnNumber,question:text,status:'pending',reply:null,error:'',insightsOpen:false};
  turns.value=[...turns.value.slice(-19),turn];question.value='';
  return sendTurn(turn.id,previousQuestions);
}
async function retryTurn(turn){
  if(!visible||interfaceBusy.value||supportActive.value||contextLoading.value||contextError.value||!requireAuth()||!['failed','interrupted'].includes(turn.status))return;
  const index=turns.value.findIndex(item=>item.id===turn.id);if(index<0)return;
  const previousQuestions=turns.value.slice(0,index).filter(item=>item.status==='done').slice(-4).map(item=>item.question);
  turn.status='pending';turn.error='';return sendTurn(turn.id,previousQuestions);
}
async function sendTurn(id,previousQuestions){
  const turn=turns.value.find(item=>item.id===id);if(!turn)return;
  const current=++sequence;busy.value=true;scrollToTurn(id);
  try{
    const value=await request('/algorithms/assistant','POST',{question:turn.question,...contextParams(),conversationId:assistantConversationId.value||undefined,previousQuestions});
    if(current!==sequence)return;if(!assistantReplyValid(value))throw new Error('回复未完整返回，请重新查询');
    turn.reply=value;turn.status='done';assistantHistory.acceptReply(value);
    if(value.providerStatus){statusSequence++;availability.value=value.providerStatus;statusError.value='';}
    if(value.context){contextSequence++;contextLoading.value=false;context.value=value.context;contextError.value='';}
  }catch(e){if(current===sequence){turn.status='failed';turn.error=e.message||'查询失败，请重试';}}
  finally{if(current===sequence)busy.value=false;}
}

function openPicker(){if(!visible||interfaceBusy.value||supportActive.value||!requireAuth())return;pickerVisible.value=true;pickerKeyword.value='';appliedProductKeyword.value='';failedImages.value={};productPopup.value?.open();return productResults.reload();}
function closePicker(){pickerVisible.value=false;productResults.cancel();productPopup.value?.close();}
function pickerChanged(event){if(!event.show){pickerVisible.value=false;productResults.cancel();}}
function searchProducts(event){if(!visible||!pickerVisible.value)return;if(typeof event?.value==='string')pickerKeyword.value=event.value;appliedProductKeyword.value=pickerKeyword.value.trim().slice(0,100);return productResults.reload();}
function clearProductSearch(){pickerKeyword.value='';return searchProducts();}
function moreProducts(){if(visible&&pickerVisible.value)return productResults.more();}
function selectProduct(product){
  const id=assistantId(product?.id);if(!visible||!pickerVisible.value||interfaceBusy.value||supportActive.value||!id)return;
  closePicker();newConversation();goodsId.value=id;orderNo.value='';reservationId.value='';context.value=null;routeContextError.value='';return loadContext();
}

async function sendMessage(){
  if(!visible||!canSend.value||!requireAuth())return;
  if(!supportActive.value)return ask();
  const version=sequence,text=question.value.trim();
  const success=await supportSession.send(text);
  if(success&&visible&&version===sequence){question.value='';scrollSupportLatest();}
}
async function scrollSupportLatest(target='support-latest'){
  const version=sequence,id=supportSelectedId.value;scrollTarget.value='';await nextTick();
  if(visible&&version===sequence&&id===supportSelectedId.value&&!historyVisible.value)scrollTarget.value=target;
}
function openHistory(){return showHistory(supportActive.value?'support':'assistant');}
function openSupportHistory(){return showHistory('support');}
async function showHistory(mode){if(!visible||interfaceBusy.value||!requireAuth())return;const version=++historyPopupVersion.value,accountVersion=sequence;historyMode.value=mode;historyVisible.value=true;supportSession.setHistoryVisible(mode==='support');await nextTick();if(!visible||!historyVisible.value||version!==historyPopupVersion.value||accountVersion!==sequence)return;historyPopup.value?.open();return mode==='support'?supportSession.loadHistory(true):assistantHistory.loadHistory(true);}
function switchHistoryMode(mode){if(!historyVisible.value||interfaceBusy.value||historyMode.value===mode)return;historyMode.value=mode;supportSession.setHistoryVisible(mode==='support');return mode==='support'?supportSession.loadHistory(true):assistantHistory.loadHistory(true);}
async function openAssistantConversation(id){
 if(!visible||interfaceBusy.value)return;
 const version=sequence;const restored=await assistantHistory.open(id);
 if(!restored||!visible||version!==sequence||!historyVisible.value||historyMode.value!=='assistant')return;
 if(!supportSession.clearCurrent())return;
 sequence++;contextSequence++;contextLoading.value=false;context.value=null;contextError.value='';routeContextError.value='';
 const linked=restored.context;goodsId.value=String(linked.goodsId||'');orderNo.value=linked.orderNo||'';reservationId.value=String(linked.reservationId||'');
 turns.value=restored.turns.map(turn=>({id:++turnNumber,question:turn.question,status:'done',reply:turn.reply,error:'',insightsOpen:false}));
 question.value='';handoffFeedback.value='';initialSupportId.value='';closeSupportHistory();loadContext();
 if(turns.value.length)scrollToTurn(turns.value.at(-1).id);
}
function cancelAssistantRestore(){if(assistantDetailLoading.value){assistantHistory.activate(false);if(visible)assistantHistory.activate();}}
function closeSupportHistory(){const wasOpen=historyVisible.value;historyVisible.value=false;cancelAssistantRestore();supportSession.setHistoryVisible(false);if(wasOpen)historyPopup.value?.close();}
function historyChanged(event){if(!event.show){historyVisible.value=false;cancelAssistantRestore();supportSession.setHistoryVisible(false);}}
async function openSupportConversation(id){
  if(!visible||interfaceBusy.value||!assistantId(id))return;
  sequence++;assistantHistory.clearSelection();contextSequence++;contextLoading.value=false;context.value=null;goodsId.value='';orderNo.value='';reservationId.value='';turns.value=[];question.value='';handoffFeedback.value='';routeContextError.value='';contextError.value='';closePicker();closeSupportHistory();
  const version=sequence;
  if(await supportSession.open(String(id))&&visible&&version===sequence)scrollSupportLatest();
}
function syncSupportContext(){
  const linked=supportContext(supportConversation.value||{});goodsId.value=String(linked.goodsId||'');orderNo.value=linked.orderNo||'';reservationId.value=String(linked.reservationId||'');
  context.value=null;contextError.value='';routeContextError.value='';return loadContext();
}
async function retrySupportDetail(){await supportSession.loadDetail();}
async function closeSupport(){if(!interfaceBusy.value&&await supportSession.close())scrollSupportLatest();}
</script>

<style scoped>
.handoff-banner{display:flex;align-items:flex-start;gap:9px;margin:11px 0 5px;padding:11px 12px;border-radius:8px;background:var(--brand-fill);color:var(--brand-accent-ink)}.handoff-banner>view{min-width:0;flex:1}.handoff-banner-title{display:block;font-size:12px;font-weight:650;line-height:1.5}.handoff-banner-detail{display:block;font-size:12px;line-height:1.7;margin-top:3px;color:var(--brand-accent-ink);overflow-wrap:anywhere}.handoff-human{background:var(--brand-fill);color:var(--brand-success)}.handoff-human .handoff-banner-detail{color:var(--brand-muted)}.handoff-error{background:var(--brand-fill)}
.topbar-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}.assistant-page .assistant-header-action{display:flex;align-items:center;justify-content:center;gap:7px;min-height:44px;margin:0;padding:0 14px;border:1px solid var(--brand-line);border-radius:12px;background:var(--brand-paper);color:var(--brand-ink);font-size:14px;font-weight:550;line-height:1.4;white-space:nowrap}.assistant-page .assistant-header-action.is-primary{background:var(--brand-ink);border-color:var(--brand-ink);color:var(--brand-paper)}.assistant-page .assistant-header-action[disabled]{opacity:.45}.assistant-header-action:focus-visible,.history-tabs button:focus-visible,.support-history-row:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}.support-divider{display:flex;align-items:center;gap:12px;margin:24px 0 16px;color:var(--brand-muted);font-size:12px}.support-divider>view{height:1px;flex:1;background:var(--brand-fill)}.support-thread-heading{display:flex;align-items:flex-start;gap:10px;margin-bottom:18px}.support-thread-heading>view{min-width:0;flex:1}.support-subject{display:block;font-size:12px;font-weight:600;color:var(--brand-muted);overflow-wrap:anywhere}.assistant-page .support-status{display:flex;align-items:center;gap:4px;flex-shrink:0;min-height:44px;background:var(--brand-fill);border-radius:8px;padding:6px 10px;color:var(--brand-accent-ink);font-size:12px}.support-message{margin:15px 0}.support-message .assistant-message{padding-bottom:16px}.support-message-system{text-align:center;padding:4px 16px}.support-system-copy{font-size:12px;color:var(--brand-muted);line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere}.support-message-time{font-size:12px;font-weight:400;color:var(--brand-muted);margin-left:auto}.support-citations{padding-top:10px;font-size:13px;color:var(--brand-muted)}.support-citations :deep(.uni-collapse-item__title-text){font-size:13px;color:var(--brand-muted)}.support-action-error{font-size:12px;color:var(--brand-danger);line-height:1.8;background:var(--brand-canvas);border-radius:8px;padding:12px;margin-top:12px;overflow-wrap:anywhere}.support-action-error>text{display:block;font-size:12px;margin-top:4px}.closed-composer{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 0 9px;font-size:13px;color:var(--brand-muted)}.assistant-page .closed-composer button{min-height:44px;padding:7px 12px;font-size:13px;background:var(--brand-accent);border-radius:8px;color:var(--brand-paper)}.support-history-panel{box-sizing:border-box;width:100vw;max-width:820px;margin:auto;padding:24px 24px calc(20px + env(safe-area-inset-bottom));color:var(--brand-ink)}.support-history-panel.is-desktop{width:min(560px,calc(100vw - 32px));padding:24px}.support-history-list{height:50dvh;max-height:400px;margin-top:16px}.history-tabs{display:flex;gap:4px;margin-top:20px;padding:4px;border-radius:12px;background:var(--brand-fill)}.assistant-page .history-tabs button{flex:1;min-height:44px;margin:0;padding:8px 12px;border-radius:9px;background:transparent;font-size:15px;font-weight:500;line-height:1.4;color:var(--brand-muted)}.assistant-page .history-tabs button.selected{background:var(--brand-paper);color:var(--brand-ink);box-shadow:0 1px 4px #0000000a}.history-empty{box-sizing:border-box;display:flex;min-height:230px;align-items:center;justify-content:center;flex-direction:column;gap:16px;padding:36px 16px;text-align:center}.history-empty>text{font-size:17px;font-weight:550;line-height:1.5}.history-empty>text+text{margin-top:-8px;font-size:14px;font-weight:400;color:var(--brand-muted)}.history-detail-error{display:block;padding:12px 0;font-size:14px;color:var(--brand-danger);line-height:1.6}.assistant-page .support-history-row{box-sizing:border-box;display:block;width:100%;margin:0;padding:18px 4px;background:var(--brand-paper);border-bottom:1px solid var(--brand-line);border-radius:0;text-align:left;line-height:1.5}.support-history-row>view{display:flex;align-items:center;justify-content:space-between;gap:12px}.support-history-title{flex:1;min-width:0;font-size:16px;font-weight:550;color:var(--brand-ink);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.support-history-state{flex-shrink:0;font-size:13px;font-weight:400;color:var(--brand-muted)}.support-history-preview{display:block;margin-top:8px;font-size:14px;font-weight:400;color:var(--brand-muted);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.support-history-time{display:block;font-size:12px;font-weight:400;color:var(--brand-muted);white-space:nowrap}.support-history-row>.support-history-time{margin-top:8px}.assistant-page .support-history-more{min-height:44px;width:100%;margin-top:12px;background:var(--brand-fill);border-radius:10px;font-size:14px;color:var(--brand-ink)}
@media(max-width:480px){.topbar-actions{gap:6px}.assistant-page .assistant-topbar{gap:8px;padding:12px 16px}.assistant-page .assistant-header-action{gap:5px;padding:0 10px}.assistant-logo{display:none!important}.assistant-page .identity-name{font-size:18px;white-space:nowrap}.support-history-panel{padding-left:20px;padding-right:20px}.support-history-panel.is-desktop{padding:20px}}
@media(hover:hover){.assistant-page .assistant-header-action:not([disabled]):not(.is-primary):hover,.assistant-page .support-history-row:not([disabled]):hover{background:var(--brand-canvas)}}
.greeting-turn{display:flex;align-items:flex-start;gap:10px;padding:6px 0 20px}.greeting-avatar{display:flex;align-items:center;justify-content:center;flex:0 0 34px;width:34px;height:34px;border-radius:8px;background:var(--brand-accent-soft);margin-top:22px;color:var(--brand-accent-ink)}.greeting-content{max-width:590px;min-width:0;flex:1}.greeting-name{display:block;font-size:13px;color:var(--brand-muted);margin-bottom:7px;line-height:1.4}.greeting-bubble{padding:15px 18px;border:1px solid var(--brand-line);border-radius:3px 8px 8px 8px;background:var(--brand-paper)}.greeting-text{display:block;font-size:14px;line-height:1.9;color:var(--brand-ink);white-space:pre-wrap;overflow-wrap:anywhere}.starter-replies{display:flex;flex-wrap:wrap;gap:7px;margin-top:12px}.assistant-page .starter-replies button{display:flex;align-items:center;gap:5px;min-height:44px;padding:10px 14px;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:12px;font-size:14px;font-weight:400;line-height:1.4;color:var(--brand-ink)}.starter-replies :deep(.uni-icons){transform:rotate(45deg)}
.assistant-page .context-panel{margin:0 0 4px 44px}.assistant-page .assistant-message,.assistant-page .reply-loading,.assistant-page .reply-error{margin-left:31px}.assistant-page .small-error{margin-left:44px}.assistant-page .context-loading{min-height:38px;justify-content:flex-start;margin-left:44px}.assistant-page .context-failed{margin-left:44px}.assistant-page .context-product-title{font-size:13px}
@media(max-width:380px){.greeting-turn{gap:8px}.greeting-avatar{width:30px;height:30px;flex-basis:30px}.greeting-bubble{padding:13px 14px}.greeting-text{font-size:13px}.assistant-page .context-panel,.assistant-page .context-loading,.assistant-page .context-failed,.assistant-page .small-error{margin-left:38px}.assistant-page .starter-replies button{font-size:14px;padding:10px 12px}}
.assistant-page .insights-toggle{display:flex;align-items:center;gap:7px;width:100%;min-height:39px;margin-top:15px;padding:9px 11px;border-radius:8px;background:var(--brand-fill);color:var(--brand-accent-ink);font-size:13px;text-align:left}.insights-toggle>text{flex:1}
.page.assistant-page{max-width:820px;height:calc(100vh - var(--window-top,0px));height:calc(100dvh - var(--window-top,0px));padding:0;margin:0 auto;display:flex;flex-direction:column;background:var(--brand-canvas);overflow:hidden;color:var(--brand-ink)}
.assistant-topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 20px;background:var(--brand-paper);border-bottom:1px solid var(--brand-line);flex-shrink:0}.assistant-identity{display:flex;align-items:center;gap:10px;min-width:0}.assistant-logo{width:40px;height:40px;border-radius:12px;background:var(--brand-accent-soft);display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--brand-accent-ink)}.identity-name{display:block;font-size:19px;font-weight:700;line-height:1.4}
.assistant-page .quiet-button{display:flex;align-items:center;gap:5px;padding:6px 0 6px 8px;background:transparent;font-size:13px;color:var(--brand-muted);min-height:44px;flex-shrink:0}.assistant-scroll{flex:1;min-height:0;height:0}.dialogue-body{padding:17px 20px 0}.small-error{font-size:13px;color:var(--brand-danger);padding:0 0 9px}.context-loading{display:flex;align-items:center;justify-content:center;gap:7px;min-height:72px;font-size:12px;color:var(--brand-muted)}.context-failed{display:flex;align-items:center;gap:12px;padding:14px;background:var(--brand-canvas);border-radius:8px;font-size:12px;color:var(--brand-danger)}.context-failed>text{flex:1;overflow-wrap:anywhere}.assistant-page .context-failed button{flex-shrink:0;background:var(--brand-paper);font-size:13px;min-height:44px;padding:7px 10px}
.context-panel{padding:11px 14px;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:8px}.context-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;color:var(--brand-muted)}.assistant-page .change-product{display:flex;align-items:center;gap:3px;padding:1px 0 1px 10px;min-height:27px;background:transparent;color:var(--brand-muted);font-size:13px}
.assistant-page .context-product{display:flex;align-items:center;gap:11px;width:100%;padding:7px 0 5px;min-height:0;background:transparent;text-align:left}.context-photo{width:62px;height:62px;flex:0 0 62px;border-radius:8px;background:var(--brand-fill)}.photo-empty{display:flex;align-items:center;justify-content:center}.context-product-copy{flex:1;min-width:0}.context-product-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;font-weight:650}.context-product-sub{display:block;font-size:13px;font-weight:400;color:var(--brand-muted);margin:5px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.context-price-line{display:flex;align-items:baseline;gap:12px}.context-price{font-size:15px;font-weight:750;color:var(--brand-ink)}.context-seller{flex:1;min-width:0;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:400;color:var(--brand-muted)}.context-credit{display:flex;align-items:center;gap:5px;font-size:12px;color:var(--brand-accent-ink);margin-top:9px;padding-top:10px;border-top:1px solid var(--brand-line);flex-wrap:wrap}.unlinked-note{display:block;font-size:12px;color:var(--brand-muted);line-height:1.8;padding:6px 0 2px}
.conversation-turn{padding-top:23px}.user-message{display:flex;justify-content:flex-end;margin-bottom:17px}.user-message>text{max-width:88%;padding:12px 16px;background:var(--brand-fill);border-radius:18px 18px 4px 18px;color:var(--brand-ink);font-size:15px;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere}.reply-identity{display:flex;align-items:center;gap:7px;margin-bottom:9px;color:var(--brand-muted);font-size:13px;font-weight:600}.reply-avatar{display:flex;align-items:center;justify-content:center;width:24px;height:24px;background:var(--brand-accent-soft);border-radius:8px;color:var(--brand-accent-ink)}.reply-mode{font-size:12px;color:var(--brand-muted);font-weight:400;border:1px solid var(--brand-line);border-radius:4px;padding:1px 5px;margin-left:3px}.assistant-message{padding:17px 18px 0;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:3px 8px 8px 8px}.reply-answer{display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-size:16px;color:var(--brand-ink);line-height:1.85}.insight-list{margin-top:17px;display:grid;grid-template-columns:minmax(0,1fr);gap:8px}.insight-item{border-left:2px solid var(--brand-accent-line);background:var(--brand-canvas);padding:10px 12px;border-radius:0 7px 7px 0}.insight-title{display:block;font-size:12px;font-weight:650;color:var(--brand-accent-ink)}.insight-text{display:block;font-size:12px;color:var(--brand-muted);line-height:1.85;margin-top:4px;white-space:pre-wrap;overflow-wrap:anywhere}.insight-warning{border-color:var(--brand-warning);background:var(--brand-canvas)}.advice-list{margin-top:18px}.advice-label{display:block;font-size:12px;font-weight:650;color:var(--brand-ink);margin-bottom:9px}.advice-item{display:flex;align-items:flex-start;gap:9px;font-size:12px;line-height:1.9;color:var(--brand-muted);margin-top:8px;overflow-wrap:anywhere}.advice-index{display:flex;align-items:center;justify-content:center;width:19px;height:19px;flex:0 0 19px;background:var(--brand-canvas);border-radius:50%;font-size:12px;color:var(--brand-muted);margin-top:2px}.reply-caution{display:flex;align-items:flex-start;gap:6px;margin-top:15px;padding:10px 11px;border-radius:8px;background:var(--brand-canvas);font-size:13px;line-height:1.8;color:var(--brand-warning)}.reply-caution>text{flex:1;min-width:0;overflow-wrap:anywhere}.reply-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:15px}.assistant-page .reply-actions button{display:flex;align-items:center;gap:5px;min-height:44px;padding:7px 11px;background:var(--brand-fill);color:var(--brand-accent-ink);border-radius:8px;font-size:13px}.reply-loading{display:flex;align-items:center;gap:12px;padding:19px 15px;background:white;border-radius:3px 8px 8px 8px;font-size:12px;color:var(--brand-muted)}.reply-loading-note{display:block;font-size:12px;color:var(--brand-muted);margin-top:5px}.reply-error{padding:14px 15px;background:var(--brand-canvas);border-radius:3px 8px 8px 8px;font-size:12px;color:var(--brand-danger);line-height:1.8}.assistant-page .reply-error button{display:flex;align-items:center;gap:5px;margin-top:7px;background:transparent;min-height:44px;padding:4px 0;color:var(--brand-danger);font-size:13px}.dialogue-end{height:22px}
.composer-wrap{flex-shrink:0;background:var(--brand-paper);padding:0 20px calc(9px + env(safe-area-inset-bottom));border-top:1px solid var(--brand-line)}.composer-tools{display:flex;align-items:center;gap:18px;min-width:0;padding:0}.composer-bottom{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:6px}.assistant-page .composer-link{display:flex;align-items:center;gap:5px;padding:7px 0;min-height:44px;background:transparent;color:var(--brand-muted);font-size:13px}.composer{display:block;padding:16px 16px 10px;background:var(--brand-paper);border:1px solid var(--field-border);border-radius:20px;box-shadow:0 4px 20px #00000004}.composer:focus-within{border-color:var(--brand-accent)}.question-input{display:block;box-sizing:border-box;min-width:0;width:100%;min-height:44px;max-height:144px;height:44px;padding:0;margin:0;font-size:16px;line-height:24px;background:transparent;color:var(--brand-ink);border:0;border-radius:0}.assistant-page .send-button{display:flex;align-items:center;justify-content:center;flex-shrink:0;width:44px;height:44px;min-height:44px;padding:0;border-radius:50%;background:var(--brand-ink);color:var(--brand-paper)}.assistant-page .send-button[disabled]{background:var(--brand-fill);opacity:1}.composer-caption{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 2px 0;font-size:12px;line-height:1.5;color:var(--brand-muted)}
.product-picker{width:100%;max-width:820px;margin:auto;padding:18px 18px calc(12px + env(safe-area-inset-bottom));background:var(--brand-paper);border-radius:8px 8px 0 0}.picker-heading{display:flex;align-items:center;justify-content:space-between;gap:14px}.picker-title{display:block;font-size:18px;font-weight:700}.assistant-page .picker-close{width:38px;min-height:38px;padding:0;border-radius:50%;background:var(--brand-canvas);display:flex;align-items:center;justify-content:center}.picker-search{display:flex;align-items:center;gap:4px;margin:12px 0 6px}.picker-search :deep(.uni-searchbar){flex:1;min-width:0;padding:0}.assistant-page .picker-search>button{min-height:44px;padding:8px 13px;border-radius:8px;background:var(--brand-accent);font-size:12px;font-weight:650;color:var(--brand-paper)}.picker-results{height:49vh;max-height:440px}.assistant-page .picker-product{display:flex;align-items:center;gap:12px;width:100%;padding:13px 0;text-align:left;border-radius:0;border-bottom:1px solid var(--brand-line);background:white}.picker-photo{width:62px;height:62px;flex:0 0 62px;border-radius:8px;background:var(--brand-fill)}.picker-product-copy{flex:1;min-width:0;font-size:13px;line-height:1.6}.picker-product-copy>text:first-child{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:550}.picker-seller{display:block;font-size:12px;color:var(--brand-muted);margin:3px 0}.picker-price{display:block;font-size:14px;color:var(--brand-ink);font-weight:700}
@media(min-width:700px){.dialogue-body{padding:21px 30px 0}.assistant-topbar{padding:13px 30px}.composer-wrap{padding-left:30px;padding-right:30px}.context-photo{width:66px;height:66px;flex-basis:66px}.assistant-message{padding:20px 22px 0}}
@media(max-width:380px){.assistant-topbar{padding:10px 12px}.dialogue-body{padding:13px 12px 0}.composer-wrap{padding-left:12px;padding-right:12px}.assistant-message{padding:15px 13px 0}.reply-answer{font-size:16px}.context-panel{padding:9px 11px}}
</style>
