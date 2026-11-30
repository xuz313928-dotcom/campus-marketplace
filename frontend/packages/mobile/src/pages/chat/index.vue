<template>
  <view class="page chat-page" :style="shellStyle">
    <view class="chat-heading">
      <button class="icon-button back-button" aria-label="返回消息" @click="back"><uni-icons type="left" :size="23" color="var(--brand-ink)"/></button>
      <view class="peer-avatar"><image v-if="peerAvatar&&!peerAvatarFailed" :src="media(peerAvatar)" mode="aspectFill" @error="peerAvatarFailed=true"/><text v-else>{{name.slice(0,1).toUpperCase()}}</text></view>
      <view class="peer-identity"><text class="peer-name">{{name}}</text></view>
      <button class="icon-button" :disabled="busy||!canSend" aria-label="选择已购商品" @click="openProductPicker"><uni-icons type="shop" :size="22" color="var(--brand-ink)"/></button>
      <button class="icon-button" :disabled="!ready" aria-label="更多聊天功能" @click="showMore"><uni-icons type="more-filled" :size="23" color="var(--brand-ink)"/></button>
    </view>
    <view v-if="searchOpen" class="history-search"><uni-search-bar v-model="searchTerm" placeholder="查找已加载的聊天记录" cancel-button="always" cancel-text="关闭" :radius="7" @cancel="searchOpen=false;searchTerm=''"/><text v-if="searchTerm.trim()" class="search-count">{{filteredMessages.length}} 条匹配记录</text></view>
    <view v-if="goods" class="goods-context">
      <button class="context-main" @click="openGoods"><image v-if="goods.images?.[0]||goods.coverImage" :src="media(goods.images?.[0]||goods.coverImage)" mode="aspectFill" class="context-image"/><view v-else class="context-image image-placeholder"><uni-icons type="image" :size="22" color="var(--brand-muted)"/></view><view class="context-copy"><text class="context-title">{{goods.title}}</text><view class="context-meta"><text class="context-price"><text v-if="purchaseOrder" class="paid-prefix">实付 </text>¥{{money(goods.price)}}</text><text class="context-status">{{statusText(goods.status)}}</text></view></view></button>
      <view class="context-actions"><button class="context-action" @click="purchaseOrder?openPurchase():openGoods()">{{purchaseOrder?'查看订单':'查看宝贝'}}</button><button class="context-change" :disabled="!canSend||busy" @click="openProductPicker">换一件</button></view>
    </view>
    <view v-else-if="contextError" class="context-note"><text>{{contextError}}</text><button @click="loadContext">重试</button></view>
    <scroll-view id="chat-scroll" class="chat-scroll" scroll-y :scroll-into-view="scrollTarget" :scroll-with-animation="scrollAnimate" :scroll-anchoring="true" :upper-threshold="40" @scroll="trackScroll" @scrolltoupper="loadOlder">
      <view class="chat-body">
        <StatePanel v-if="!auth.accessToken" title="登录后查看聊天" action-text="去登录" compact @action="go('/pages/auth/index')"/>
        <StatePanel v-else-if="routeError" state="error" title="无法开始聊天" :description="routeError" action-text="返回消息" compact @action="go('/pages/messages/index')"/>
        <StatePanel v-else-if="loading&&!ready&&!items.length" state="loading" title="正在加载消息" compact/>
        <template v-else>
          <button v-if="hasMore||historyGap" class="history-more" :disabled="olderLoading||loading" @click="loadOlder"><uni-load-more v-if="olderLoading" status="loading" :show-text="false"/><template v-else><uni-icons type="up" :size="12" color="var(--brand-muted)"/><text>{{historyGap?'加载未同步的消息':'查看更早消息'}}</text></template></button>
          <view v-if="olderError" class="sync-error"><text>{{olderError}}</text><button @click="loadOlder">重试</button></view>
          <view v-if="error" class="sync-error"><text>{{error}}</text><button :disabled="loading" @click="refresh">重新同步</button></view>
          <view v-if="ready&&!items.length" class="chat-empty"><view class="empty-avatar"><uni-icons type="chatbubble" :size="28" color="var(--brand-muted)"/></view><text>和 {{name}} 聊一聊</text><view class="empty-prompts"><button @click="chooseQuick('你好，这件商品还在吗？')">还在吗？</button><button @click="chooseQuick('方便拍一下商品细节吗？')">看看细节</button></view></view>
          <view v-if="searchTerm.trim()&&!filteredMessages.length&&items.length" class="search-empty">已加载记录中没有找到</view>
          <template v-for="entry in timeline" :key="entry.key">
            <view v-if="entry.kind==='time'" class="chat-time">{{entry.label}}</view>
            <button v-else-if="entry.kind==='gap'" class="history-more history-gap" :disabled="olderLoading" @click="loadOlder">还有消息未加载，点击查看</button>
            <view v-else-if="entry.message.isRecalled" :id="entry.key" class="recall-note">{{isSelf(entry.message)?'你':'对方'}}撤回了一条消息</view>
            <view v-else :id="entry.key" :class="['chat-row',isSelf(entry.message)&&'chat-row-self',entry.continued&&'is-continuation']">
              <view class="chat-avatar"><image v-if="messageAvatar(entry.message)&&!failedAvatars[entry.message.senderId]" :src="media(messageAvatar(entry.message))" mode="aspectFill" @error="failedAvatars[entry.message.senderId]=true"/><text v-else>{{messageInitial(entry.message)}}</text></view>
              <view class="message-stack">
                <view :class="['chat-bubble',isSelf(entry.message)&&'self',entry.message.messageType==='IMAGE'&&'image-bubble',entry.message.messageType==='GOODS_CARD'&&'product-bubble']" @longpress="messageActions(entry.message)" @contextmenu.prevent="messageActions(entry.message)">
                  <ProtectedImage v-if="entry.message.messageType==='IMAGE'" :src="entry.message.content" class="chat-image" mode="aspectFit"/>
                  <button v-else-if="entry.message.messageType==='GOODS_CARD'&&parseGoodsCard(entry.message.content)" class="message-product" @click="openProductMessage(entry.message)"><view class="product-message-heading"><uni-icons type="shop" :size="13" color="var(--brand-muted)"/><text>商品分享</text><uni-icons type="right" :size="11" color="var(--brand-muted)"/></view><view class="product-message-content"><image v-if="parseGoodsCard(entry.message.content).image" :src="media(parseGoodsCard(entry.message.content).image)" mode="aspectFill"/><view v-else class="message-product-empty"><uni-icons type="image" :size="28" color="var(--brand-muted)"/></view><view class="product-message-copy"><text class="message-product-title">{{parseGoodsCard(entry.message.content).title}}</text><view class="message-product-bottom"><text>¥{{money(parseGoodsCard(entry.message.content).price)}}</text><uni-icons type="right" :size="13" color="var(--brand-muted)"/></view></view></view></button>
                  <text v-else-if="entry.message.messageType==='GOODS_CARD'" class="unavailable-card">商品信息暂不可用</text>
                  <text v-else class="message-text" selectable>{{entry.message.content}}</text>
                </view>
                <text v-if="isSelf(entry.message)" :class="['message-receipt',entry.message.status==='READ'&&'is-read']">{{entry.message.status==='READ'?'已读':'未读'}}</text>
              </view>
            </view>
          </template>
          <view id="chat-bottom" class="chat-bottom"/>
        </template>
      </view>
    </scroll-view>
    <view v-if="newMessageCount" class="new-message-wrap"><button class="new-message-button" @click="scrollBottom">{{newMessageCount}} 条新消息<uni-icons type="bottom" :size="13" color="var(--brand-accent-ink)"/></button></view>
    <view class="composer-wrap">
      <view v-if="sendError" class="send-error"><text>{{sendError}}</text><button :disabled="busy||loading" @click="retrySend">{{uncertainSend?'刷新核对':'重试'}}</button></view>
      <view v-if="pendingImages.length" class="pending-images"><text>{{pendingImages.length}} 张图片待发送</text><button :disabled="busy||uncertainSend" @click="retryImages">继续发送</button><button :disabled="busy" @click="pendingImages=[]">取消</button></view>      <view class="chat-composer">
        <textarea v-model="content" class="composer-input" :maxlength="2000" :disabled="busy||!canSend" auto-height :adjust-position="false" :cursor-spacing="14" placeholder="发消息…" confirm-type="send" :show-confirm-bar="false" @confirm="send" @focus="closeTools" @keyboardheightchange="keyboardChanged" @linechange="composerResized"/>
        <button class="icon-button emoji-toggle" :disabled="busy||!canSend" aria-label="表情" @click="toggleTools('emoji')"><view class="emoji-face"><view/></view></button>
        <button v-if="content.trim()" class="send-button" role="button" tabindex="0" :loading="busy" :disabled="busy||!canSend||uncertainSend" @keydown.enter.prevent="send" @keydown.space.prevent="send" @click="send">发送</button>
        <button v-else class="icon-button more-toggle" :disabled="busy||!canSend" aria-label="图片、拍照和商品" @click="toggleTools('more')"><uni-icons :type="tools==='more'?'closeempty':'plus'" :size="27" color="var(--brand-ink)"/></button>
      </view>
      <view v-if="tools==='more'" class="attachment-tools"><button :disabled="busy" @click="sendImage(['album'])"><view><uni-icons type="image" :size="27" color="var(--brand-ink)"/></view><text>相册</text></button><button :disabled="busy" @click="sendImage(['camera'])"><view><uni-icons type="camera" :size="27" color="var(--brand-ink)"/></view><text>拍照</text></button><button :disabled="busy" @click="openProductPicker"><view><uni-icons type="shop" :size="26" color="var(--brand-ink)"/></view><text>已购商品</text></button><button :disabled="busy" @click="toggleTools('quick')"><view><uni-icons type="chatboxes" :size="26" color="var(--brand-ink)"/></view><text>快捷回复</text></button></view>
      <view v-else-if="tools==='emoji'" class="emoji-panel"><button v-for="emoji in emojis" :key="emoji" @click="addEmoji(emoji)">{{emoji}}</button></view>
      <view v-else-if="tools==='quick'" class="quick-panel"><button v-for="phrase in quickPhrases" :key="phrase" @click="chooseQuick(phrase)">{{phrase}}</button></view>
    </view>
    <uni-popup ref="productPopup" type="bottom" background-color="var(--brand-paper)" border-radius="16px 16px 0 0">
      <view class="chat-sheet"><view class="sheet-heading"><text>选择已购商品</text><button class="icon-button" aria-label="关闭商品选择" @click="productPopup?.close()"><uni-icons type="closeempty" :size="23" color="var(--brand-muted)"/></button></view><uni-search-bar v-model="productQuery" placeholder="搜索已加载的商品、订单号" cancel-button="none" :radius="7"/><scroll-view scroll-y class="product-picker-list"><StatePanel v-if="productsLoading" state="loading" title="加载商品" compact/><view v-if="productError" class="sync-error"><text>{{productError}}</text><button @click="loadProducts">重试</button></view><button v-for="item in productOptions" :key="item.orderNo" class="picker-product" :disabled="busy" @click="selectPurchase(item)"><image v-if="item.coverImage||item.images?.[0]" :src="media(item.coverImage||item.images[0])" mode="aspectFill"/><view v-else class="picker-photo-empty"><uni-icons type="image" :size="25" color="var(--brand-muted)"/></view><view><text>{{item.title}}</text><text class="picker-price">实付 ¥{{money(item.price)}}</text><text class="picker-order">{{statusText(item.status)}} · {{item.orderNo}}</text></view><uni-icons type="right" :size="16" color="var(--brand-muted)"/></button><button v-if="productsMore" class="purchase-more" :disabled="productsLoading" :loading="productsLoading" @click="loadProducts(false)">加载更多订单</button><view v-if="!productsLoading&&!productOptions.length&&!productError" class="picker-empty">{{productQuery.trim()?'没有匹配的已购商品':'你与对方暂无已付款订单'}}</view></scroll-view></view>
    </uni-popup>
    <uni-popup ref="reportPopup" type="bottom" background-color="var(--brand-paper)" border-radius="16px 16px 0 0"><view class="chat-sheet report-sheet"><view class="sheet-heading"><text>举报用户</text><button class="icon-button" :disabled="reporting" aria-label="关闭举报" @click="reportPopup?.close()"><uni-icons type="closeempty" :size="23" color="var(--brand-muted)"/></button></view><text class="report-target">{{name}}</text><uni-easyinput primary-color="var(--brand-accent)" v-model="reportReason" type="textarea" :maxlength="450" :disabled="reporting" placeholder="请描述骚扰、虚假交易或其他违规情况"/><view v-if="reportError" class="send-error">{{reportError}}</view><button class="sheet-submit" :loading="reporting" :disabled="reporting||reportReason.trim().length<5" @click="submitReport">提交举报</button></view></uni-popup>
  </view>
</template>
<script setup>
import {takeConversationEntry} from '../../lib/conversation-entry.mjs';
import ProtectedImage from '../../components/ProtectedImage.vue';
import StatePanel from '../../components/StatePanel.vue';
import { ref, computed, watch, nextTick } from 'vue';
import { onLoad,onShow,onHide,onUnload } from '@dcloudio/uni-app';
import { auth,request,requireAuth,time,uploadImages,go,money,media,statusText,notify } from '../../lib/api';
import { chatPurchases } from '../../lib/chat-purchases.mjs';
import { pageAccount,createPageSession } from '../../lib/page-session.mjs';
import { mergeChatMessages,chatTimeline,parseGoodsCard,canRecallMessage,chatReceiptBatch,mergeChatReceipts } from '../../lib/chat.mjs';
const userId=ref(''),conversationId=ref(''),goodsId=ref(''),name=ref('聊天'),peerAvatar=ref(''),items=ref([]),content=ref(''),error=ref(''),sendError=ref(''),busy=ref(false),loading=ref(false),ready=ref(false);
const requestedOrderNo=ref('');
const purchaseOrder=ref(null),productsPage=ref(0),productsMore=ref(false);
const goods=ref(null),contextLoading=ref(false),contextError=ref(''),peerAvatarFailed=ref(false),failedAvatars=ref({});
const session=createPageSession(()=>pageAccount(auth));
let polling,requestVersion=0,contextVersion=0,operationVersion=0,historyVersion=0,alive=true,initialScrollDone=false,conversationResolved=false,imagePicking=false,resumeImage;
const active=ref(false),hasMore=ref(false),olderLoading=ref(false),olderError=ref(''),scrollTarget=ref(''),scrollAnimate=ref(false),newMessageCount=ref(0),atBottom=ref(true);
const historyGap=ref(null);
let receiptVersion=0,receiptLoading=false,lastReceiptCheck=-Infinity,receiptCursor='',latestReceiptIds=new Set();
const navigating=ref(false);
let navigationVersion=0;
const tools=ref(''),searchOpen=ref(false),searchTerm=ref(''),clock=ref(Date.now()),pendingImages=ref([]),uncertainSend=ref(false);
const viewportHeight=ref(0),statusBarHeight=ref(0),keyboardHeight=ref(0),listViewportHeight=ref(400);
const productPopup=ref(null),reportPopup=ref(null),products=ref([]),productsLoading=ref(false),productError=ref(''),productQuery=ref(''),reportReason=ref(''),reportError=ref(''),reporting=ref(false);
let productsVersion=0;
const positiveId=value=>/^[1-9]\d*$/.test(String(value||''))?String(value):'';
const compareIds=(left,right)=>String(left).length-String(right).length||(String(left)<String(right)?-1:String(left)>String(right)?1:0);
const isSelf=entry=>String(entry.senderId)===String(auth.user?.id);
const routeError=computed(()=>!userId.value?'聊天对象缺失，请从商品详情或消息列表重新进入。':String(auth.user?.id)===userId.value?'这是你自己的账号，无需给自己发送消息。':'');
const canSend=computed(()=>!!auth.accessToken&&active.value&&ready.value&&!routeError.value);
const shellStyle=computed(()=>({paddingTop:statusBarHeight.value+'px',...(viewportHeight.value?{height:`max(200px, calc(${viewportHeight.value-keyboardHeight.value}px - var(--chat-shell-offset, 0px)))`}:{})}));
const filteredMessages=computed(()=>{const term=searchTerm.value.trim().toLocaleLowerCase();return !term?items.value:items.value.filter(item=>!item.isRecalled&&String(item.messageType==='GOODS_CARD'?parseGoodsCard(item.content)?.title||'':item.messageType==='TEXT'?item.content:'').toLocaleLowerCase().includes(term));});
const timeline=computed(()=>{const rows=chatTimeline(filteredMessages.value,clock.value);if(historyGap.value&&!searchTerm.value.trim()){const index=rows.findIndex(row=>row.kind==='message'&&String(row.message.messageId)===historyGap.value.beforeId);if(index>=0)rows.splice(index,0,{kind:'gap',key:'gap-'+historyGap.value.beforeId});}let previous=null;for(const row of rows){if(row.kind==='message'&&!row.message.isRecalled){row.continued=!!previous&&String(previous.senderId)===String(row.message.senderId);previous=row.message;}else previous=null;}return rows;});
const emojis=['😀','😊','😄','😉','🤝','👍','👌','🙏','❤️','🎉','🤔','😅','🥰','💪','✅','📦','📍','🕐','👀','✨','😂','🥳','😎','🙌'];
const quickPhrases=computed(()=>String(goods.value?.seller?.id??goods.value?.sellerId)===String(auth.user?.id)?['在的，你想了解哪些细节？','可以当面验货。','配件和使用情况都可以拍给你看。','你什么时候方便见面？']:['你好，这件商品还在吗？','方便拍一下商品细节吗？','有没有使用痕迹或维修记录？','配件都还在吗？','方便在哪里当面交易？']);
const productOptions=computed(()=>products.value.filter(item=>!productQuery.value.trim()||(String(item.title)+' '+item.orderNo).toLowerCase().includes(productQuery.value.trim().toLowerCase())));
function current(ticket,version){return alive&&active.value&&session.isCurrent(ticket)&&version===requestVersion;}
function back(){if(typeof getCurrentPages==='function'&&getCurrentPages().length>1&&uni.navigateBack)uni.navigateBack({fail:()=>go('/pages/messages/index')});else go('/pages/messages/index');}
function messageAvatar(item){return item.senderAvatar||(isSelf(item)?auth.user?.avatar:peerAvatar.value)||'';}
function messageInitial(item){return String(item.senderUsername||(isSelf(item)?auth.user?.nickname||auth.user?.username:name.value)||'同学').slice(0,1).toUpperCase();}
function measure(){const query=uni.createSelectorQuery?.();query?.select('#chat-scroll').boundingClientRect(rect=>{if(rect?.height)listViewportHeight.value=rect.height;}).exec();}
async function scrollBottom(){scrollTarget.value='';await nextTick();if(!alive||!active.value)return;scrollTarget.value='chat-bottom';atBottom.value=true;newMessageCount.value=0;}
function trackScroll(event){const detail=event.detail||{};atBottom.value=detail.scrollHeight-detail.scrollTop-listViewportHeight.value<75;if(atBottom.value)newMessageCount.value=0;}
function resize(event){viewportHeight.value=Number(event?.size?.windowHeight)||Number(uni.getSystemInfoSync?.().windowHeight)||0;composerResized();}
function keyboardChanged(event){
  // #ifdef MP-WEIXIN
  keyboardHeight.value=Math.max(0,Number(event.detail?.height)||0);
  // #endif
  composerResized();
}
function composerResized(){const pinned=atBottom.value;void nextTick(()=>{measure();if(pinned)void scrollBottom();});}
function closeTools(){tools.value='';composerResized();}
function toggleTools(panel){tools.value=tools.value===panel?'':panel;uni.hideKeyboard?.();void nextTick(()=>{measure();if(atBottom.value)void scrollBottom();});}
function addEmoji(emoji){if(canSend.value&&!busy.value)content.value=(content.value+emoji).slice(0,2000);}
function chooseQuick(phrase){if(!canSend.value||busy.value)return;content.value=phrase;closeTools();}
async function resolveConversation(ticket,version){
  const supplied=conversationId.value;
  const known=takeConversationEntry(auth.accessToken,supplied,userId.value);
  if(known){name.value=known.otherUsername||'校园同学';peerAvatar.value=known.otherAvatar||'';conversationResolved=true;return;}
  for(let page=0;;page++){
    const response=await request('/messages/conversations?size=50&page='+page);
    if(!current(ticket,version))return;
    const rows=response.content||[],match=rows.find(row=>supplied?String(row.conversationId)===supplied:String(row.otherUserId)===userId.value);
    if(match){
      if(String(match.otherUserId)!==userId.value)throw new Error('会话与聊天对象不一致，请从消息列表重新进入。');
      conversationId.value=String(match.conversationId);name.value=match.otherUsername||'校园同学';peerAvatar.value=match.otherAvatar||'';conversationResolved=true;return;
    }
    if(!rows.length||response.last===true||page+1>=Number(response.totalPages||1))break;
  }
  if(supplied)throw new Error('会话不存在或当前账号无权访问，请从消息列表重新进入。');
  const peer=await request('/users/'+userId.value);
  if(!current(ticket,version))return;
  if(String(peer.id)!==userId.value)throw new Error('聊天对象无法确认，请重新进入。');
  name.value=peer.nickname||peer.username||'校园同学';peerAvatar.value=peer.avatar||'';
}
function denied(error){return /无权|无权限|不属于|不存在|会话.*不一致|账号.*切换|登录.*过期|请先登录|forbidden|access denied|unauthoriz/i.test(error?.message||'');}
async function load(force=false){
  if(!active.value||!alive||!auth.accessToken||routeError.value||loading.value||(!force&&busy.value))return;
  const ticket=session.capture(),version=++requestVersion;loading.value=true;clock.value=Date.now();
  try{
    if(!conversationResolved)await resolveConversation(ticket,version);
    if(!current(ticket,version))return;
    if(conversationId.value){
      const page=await request('/messages/conversations/'+conversationId.value+'/messages?size=50');
      if(!current(ticket,version))return;
      latestReceiptIds=new Set((page.content||[]).map(item=>positiveId(item.messageId)).filter(Boolean));
      const incoming=page.content||[],known=new Set(items.value.map(item=>String(item.messageId))),wasReady=ready.value;
      const previousTail=positiveId(items.value[items.value.length-1]?.messageId),incomingFirst=positiveId(mergeChatMessages([],incoming)[0]?.messageId);
      if(incoming.length===50&&previousTail&&incomingFirst&&!incoming.some(item=>known.has(String(item.messageId)))&&compareIds(incomingFirst,previousTail)>0)
        historyGap.value={beforeId:incomingFirst,afterId:historyGap.value?.afterId||previousTail};
      const newRows=incoming.filter(item=>!known.has(String(item.messageId))&&!isSelf(item));
      if(!items.value.length)hasMore.value=page.last===false||incoming.length===50;
      items.value=mergeChatMessages(items.value,incoming);
      if(wasReady&&!atBottom.value)newMessageCount.value+=newRows.length;
      void request('/messages/conversations/'+conversationId.value+'/mark-read','POST').catch(readError=>{
        if(!current(ticket,version))return;
        error.value=denied(readError)?readError.message:'消息已收到，已读状态稍后同步';
        if(denied(readError)){ready.value=false;items.value=[];hasMore.value=false;}
      });
      if(!current(ticket,version))return;
    }
    error.value='';ready.value=true;void syncReceipts();
    await nextTick();if(!current(ticket,version))return;measure();
    if(!initialScrollDone||atBottom.value){scrollAnimate.value=initialScrollDone;await scrollBottom();initialScrollDone=true;}
  }catch(e){if(current(ticket,version)){error.value=e.message||'暂时无法读取聊天记录';if(denied(e)||!ready.value){ready.value=false;items.value=[];hasMore.value=false;}}}
  finally{if(current(ticket,version))loading.value=false;}
}
async function loadOlder(){
  if(!active.value||!ready.value||(!hasMore.value&&!historyGap.value)||olderLoading.value||loading.value||!items.value.length||!conversationId.value)return;
  const ticket=session.capture(),version=++historyVersion,id=conversationId.value,gap=historyGap.value?{...historyGap.value}:null,first=positiveId(gap?.beforeId||items.value[0]?.messageId);if(!first)return;
  const valid=()=>alive&&active.value&&session.isCurrent(ticket)&&version===historyVersion&&id===conversationId.value;
  olderLoading.value=true;olderError.value='';
  try{const page=await request('/messages/conversations/'+id+'/messages?size=50&beforeId='+first);if(!valid())return;
    const incoming=page.content||[];items.value=mergeChatMessages(items.value,incoming);void syncReceipts();
    if(gap){if(historyGap.value?.beforeId===gap.beforeId&&historyGap.value?.afterId===gap.afterId){const reached=incoming.some(item=>positiveId(item.messageId)&&compareIds(item.messageId,gap.afterId)<=0);historyGap.value=reached||page.last===true||!incoming.length?null:{...gap,beforeId:positiveId(mergeChatMessages([],incoming)[0]?.messageId)};}}
    else hasMore.value=page.last===false||incoming.length===50;
    if(incoming.length){scrollAnimate.value=false;scrollTarget.value='';await nextTick();if(valid())scrollTarget.value='message-'+first;}
  }catch(e){if(valid()){olderError.value=e.message||'更早消息加载失败';if(denied(e)){items.value=[];ready.value=false;}}}
  finally{if(valid())olderLoading.value=false;}
}

async function syncReceipts(now=Date.now()){
  if(!alive||!active.value||!ready.value||!auth.accessToken||routeError.value||!conversationId.value||receiptLoading||now-lastReceiptCheck<15000)return;
  const ids=chatReceiptBatch(items.value,auth.user?.id,conversationId.value,latestReceiptIds,receiptCursor);
  if(!ids.length)return;
  const ticket=session.capture(),version=++receiptVersion,id=conversationId.value,receiver=userId.value;
  const valid=()=>alive&&active.value&&session.isCurrent(ticket)&&version===receiptVersion&&id===conversationId.value&&receiver===userId.value;
  receiptLoading=true;lastReceiptCheck=now;
  try{
    const rows=await request('/messages/conversations/'+id+'/receipts?messageIds='+ids.join(','));
    if(!valid())return;
    if(!Array.isArray(rows))throw new Error('消息回执响应无效');
    items.value=mergeChatReceipts(items.value,rows,auth.user?.id,id,ids);receiptCursor=ids[ids.length-1];
  }catch(e){if(valid()&&denied(e)){error.value=e.message;ready.value=false;items.value=[];hasMore.value=false;}}
  finally{if(valid())receiptLoading=false;}
}

async function loadContext(){
  if(purchaseOrder.value||!active.value||!alive||!auth.accessToken||(!goodsId.value&&!requestedOrderNo.value)||routeError.value)return;
  const ticket=session.capture(),version=++contextVersion,id=goodsId.value;contextLoading.value=true;contextError.value='';
  const valid=()=>alive&&active.value&&session.isCurrent(ticket)&&version===contextVersion&&id===goodsId.value;
  try{
    if(requestedOrderNo.value){
      const result=await request('/orders/'+encodeURIComponent(requestedOrderNo.value));if(!valid())return;
      const rows=chatPurchases([result],auth.user?.id,userId.value);
      if(!rows.length)throw Error('此订单不属于与对方的已付款交易');
      products.value=[rows[0],...products.value.filter(row=>row.orderNo!==rows[0].orderNo)];selectPurchase(rows[0],false);return;
    }
    const result=await request('/goods/'+id);if(!valid())return;
    if(String(result.id)!==id||String(result.seller?.id??result.sellerId)!==userId.value)throw new Error('这件商品与当前会话不匹配，请从商品详情重新进入。');
    goods.value=result;
  }catch(e){if(valid()){goods.value=null;contextError.value=e.message||'商品暂不可查看';}}
  finally{if(valid())contextLoading.value=false;}
}
function openTrade(section){
  if(!active.value||!canSend.value||busy.value||navigating.value||!['orders','reservations'].includes(section))return;
  const version=++navigationVersion,ticket=session.capture();navigating.value=true;
  const fail=()=>{if(alive&&active.value&&version===navigationVersion&&session.isCurrent(ticket)){navigating.value=false;notify('交易页面暂未打开，请重试');}};
  try{uni.navigateTo({url:'/pages/'+section+'/index',fail});}catch{fail();}
}
function openGoods(){if(goods.value&&auth.accessToken)go('/pages/goods/detail?id='+goods.value.id);}
function openProductMessage(item){const card=parseGoodsCard(item.content);if(card&&!item.isRecalled&&auth.accessToken)go('/pages/goods/detail?id='+card.goodsId);}
function operation(){const ticket=session.capture(),version=++operationVersion,receiver=userId.value;busy.value=true;sendError.value='';return{receiver,valid:()=>alive&&session.isCurrent(ticket)&&version===operationVersion&&receiver===userId.value,finish:()=>{if(alive&&session.isCurrent(ticket)&&version===operationVersion)busy.value=false;}};}
function sendingError(error){sendError.value=error.message||'消息发送失败，请重试';uncertainSend.value=/可能已提交|先刷新核对/.test(sendError.value);}
async function send(){
  if(!active.value||!content.value.trim()||busy.value||uncertainSend.value||!canSend.value||!requireAuth())return;
  const op=operation(),draft=content.value.trim();closeTools();
  try{await request('/messages/send','POST',{receiverId:op.receiver,messageType:'TEXT',content:draft});if(!op.valid())return;content.value='';await load(true);if(op.valid())await scrollBottom();}
  catch(e){if(op.valid())sendingError(e);}finally{op.finish();}
}
async function retrySend(){
  if(uncertainSend.value){await load(true);if(!active.value||!ready.value)return;
    const ticket=session.capture();uni.showModal({title:'核对发送结果',content:'请先查看聊天中是否已有这条消息，避免重复发送。',confirmText:'确认未发送',cancelText:'已经发送',success:result=>{if(!session.isCurrent(ticket)||!active.value)return;uncertainSend.value=false;sendError.value='';if(!result.confirm){content.value='';pendingImages.value=[];}}});return;}
  if(pendingImages.value.length)await retryImages();else await send();
}
async function sendImage(sourceType=['album','camera']){
  if(!active.value||busy.value||!canSend.value||uncertainSend.value||!requireAuth())return;
  const op=operation();imagePicking=true;closeTools();let uploaded=[],queued=false;
  try{const urls=await uploadImages('message',sourceType.length===1&&sourceType[0]==='camera'?1:9,false,{sourceType,onUploaded:url=>uploaded.push(url)});if(!op.valid())return;
    if(!uploaded.length)uploaded=urls;
    if(!active.value){const resumed=await new Promise(resolve=>{resumeImage=resolve;});if(!resumed||!op.valid())return;}
    imagePicking=false;pendingImages.value=[...pendingImages.value,...uploaded];queued=true;
    while(pendingImages.value.length){if(!op.valid()||!active.value)return;await request('/messages/send','POST',{receiverId:op.receiver,messageType:'IMAGE',content:pendingImages.value[0]});if(!op.valid())return;pendingImages.value.shift();}
    if(op.valid()){await load(true);await scrollBottom();}
  }catch(e){if(op.valid()&&!/^choose(?:Image|Media):fail(?:\s+|:)cancel(?:led)?$/i.test(String(e.errMsg||''))){if(uploaded.length&&!queued)pendingImages.value=[...pendingImages.value,...uploaded];sendingError(e);}}
  finally{if(op.valid())imagePicking=false;op.finish();}
}
async function retryImages(){
  if(!canSend.value||busy.value||uncertainSend.value||!pendingImages.value.length)return;const op=operation();
  try{while(pendingImages.value.length){if(!op.valid()||!active.value)return;await request('/messages/send','POST',{receiverId:op.receiver,messageType:'IMAGE',content:pendingImages.value[0]});if(!op.valid())return;pendingImages.value.shift();}if(op.valid()){await load(true);await scrollBottom();}}
  catch(e){if(op.valid())sendingError(e);}finally{op.finish();}
}
function messageActions(item){
  if(!active.value||!ready.value||item.isRecalled)return;
  const ticket=session.capture(),actions=[];
  if(item.messageType==='TEXT')actions.push({label:'复制',run:()=>uni.setClipboardData({data:item.content})});
  if(item.messageType==='GOODS_CARD'&&parseGoodsCard(item.content))actions.push({label:'查看商品',run:()=>openProductMessage(item)});
  if(canRecallMessage(item,auth.user?.id,Date.now()))actions.push({label:'撤回（1分钟内）',run:()=>recall(item)});
  if(!actions.length)return;
  uni.showActionSheet({itemList:actions.map(action=>action.label),success:result=>{if(active.value&&session.isCurrent(ticket))actions[result.tapIndex]?.run();}});
}
async function recall(item){
  if(!canSend.value||busy.value)return;const op=operation();
  try{await request('/messages/messages/'+positiveId(item.messageId)+'/recall','POST');if(!op.valid())return;items.value=mergeChatMessages(items.value,[{...item,isRecalled:true,content:''}]);await load(true);}
  catch(e){if(op.valid())notify(e.message||'撤回失败');}finally{op.finish();}
}
function showMore(){
  if(!ready.value)return;const ticket=session.capture();uni.showActionSheet({itemList:['查找聊天记录','举报用户','平台客服','交易订单','我的预约','刷新消息'],success:result=>{if(!active.value||!session.isCurrent(ticket))return;if(result.tapIndex===0)searchOpen.value=true;if(result.tapIndex===1){reportReason.value='';reportError.value='';reportPopup.value?.open();}if(result.tapIndex===2)go('/pages/assistant/index?from=support'+(goodsId.value?'&goodsId='+goodsId.value:''));if(result.tapIndex===3)openTrade('orders');if(result.tapIndex===4)openTrade('reservations');if(result.tapIndex===5)void refresh();}});
}
async function openProductPicker(){if(!canSend.value||busy.value)return;closeTools();productQuery.value='';productPopup.value?.open();await loadProducts();}
function selectPurchase(item,close=true){
  if(!active.value||busy.value||!auth.accessToken)return;
  const order=products.value.find(row=>row.orderNo===item?.orderNo);if(!order)return;
  contextVersion++;contextLoading.value=false;contextError.value='';purchaseOrder.value=order;goodsId.value=order.id;
  goods.value={id:order.id,title:order.title,price:order.price,status:order.status,sellerId:order.sellerId,images:order.coverImage?[order.coverImage]:[]};
  if(close)productPopup.value?.close();void nextTick(measure);
}
function openPurchase(){if(active.value&&canSend.value&&purchaseOrder.value)go('/pages/orders/detail?orderNo='+encodeURIComponent(purchaseOrder.value.orderNo));}
async function loadProducts(reset=true){
  if(!active.value||!auth.accessToken||productsLoading.value||routeError.value||!reset&&!productsMore.value)return;
  const ticket=session.capture(),version=++productsVersion,peer=userId.value,next=reset?0:productsPage.value+1;
  const valid=()=>alive&&active.value&&session.isCurrent(ticket)&&version===productsVersion&&peer===userId.value;
  productsLoading.value=true;productError.value='';
  try{
    const result=await request('/orders/chat/'+peer+'/purchases?page='+next+'&size=20');if(!valid())return;
    if(!Array.isArray(result?.content)||typeof result.last!=='boolean')throw Error('已购订单暂未完整返回，请重试');
    const rows=chatPurchases(result.content,auth.user?.id,peer);
    products.value=[...new Map((reset?(purchaseOrder.value?[purchaseOrder.value,...rows]:rows):[...products.value,...rows]).map(row=>[row.orderNo,row])).values()];productsPage.value=next;productsMore.value=!result.last;
    const selected=products.value.find(row=>row.orderNo===purchaseOrder.value?.orderNo)||(requestedOrderNo.value?products.value.find(row=>row.orderNo===requestedOrderNo.value):goodsId.value?products.value.find(row=>row.id===goodsId.value):products.value[0]);
    if(selected&&!busy.value)selectPurchase(selected,false);
  }catch(e){if(valid())productError.value=e.message||'已购商品加载失败，请重试';}
  finally{if(valid())productsLoading.value=false;}
}
async function sendProduct(item){
  if(!canSend.value||busy.value||uncertainSend.value||!positiveId(item.id))return;
  const op=operation();
  try{await request('/messages/send','POST',{receiverId:op.receiver,messageType:'GOODS_CARD',content:JSON.stringify({goodsId:positiveId(item.id)})});if(!op.valid())return;goodsId.value=String(item.id);productPopup.value?.close();void loadContext();await load(true);await scrollBottom();}
  catch(e){if(op.valid()){sendingError(e);productError.value=sendError.value;if(uncertainSend.value)productPopup.value?.close();}}finally{op.finish();}
}
async function submitReport(){
  if(!canSend.value||reporting.value||reportReason.value.trim().length<5)return;
  const ticket=session.capture();reporting.value=true;reportError.value='';
  try{await request('/reports','POST',{targetType:'USER',targetId:userId.value,reason:(conversationId.value?'会话 #'+conversationId.value+'：':'')+reportReason.value.trim()});if(!active.value||!session.isCurrent(ticket))return;reportPopup.value?.close();notify('举报已提交');}
  catch(e){if(active.value&&session.isCurrent(ticket))reportError.value=e.message||'举报未提交成功';}
  finally{if(session.isCurrent(ticket))reporting.value=false;}
}
function stop(){productsVersion++;productsLoading.value=false;navigationVersion++;navigating.value=false;receiptVersion++;receiptLoading=false;active.value=false;requestVersion++;contextVersion++;historyVersion++;loading.value=false;contextLoading.value=false;olderLoading.value=false;clearInterval(polling);polling=undefined;}
function clearSession(){navigationVersion++;navigating.value=false;receiptVersion++;receiptLoading=false;lastReceiptCheck=-Infinity;receiptCursor='';latestReceiptIds=new Set();session.invalidate();operationVersion++;productsVersion++;resumeImage?.(false);resumeImage=undefined;busy.value=false;imagePicking=false;items.value=[];content.value='';conversationId.value='';goods.value=null;name.value='聊天';peerAvatar.value='';peerAvatarFailed.value=false;failedAvatars.value={};error.value='';sendError.value='';contextError.value='';ready.value=false;conversationResolved=false;initialScrollDone=false;hasMore.value=false;historyGap.value=null;olderError.value='';newMessageCount.value=0;atBottom.value=true;tools.value='';searchOpen.value=false;searchTerm.value='';pendingImages.value=[];uncertainSend.value=false;purchaseOrder.value=null;requestedOrderNo.value='';productsPage.value=0;productsMore.value=false;products.value=[];productsLoading.value=false;productError.value='';reporting.value=false;reportReason.value='';reportError.value='';productPopup.value?.close();reportPopup.value?.close();}
function refresh(){void loadContext();void loadProducts();return load(true);}
watch(()=>pageAccount(auth),()=>{stop();clearSession();},{flush:'sync'});
onLoad(options=>{stop();clearSession();alive=true;userId.value=positiveId(options.userId);conversationId.value=positiveId(options.conversationId);goodsId.value=positiveId(options.goodsId);requestedOrderNo.value=typeof options.orderNo==='string'&&/^[A-Za-z0-9_-]{1,50}$/.test(options.orderNo)?options.orderNo:'';const info=uni.getSystemInfoSync?.()||{};viewportHeight.value=Number(info.windowHeight)||0;statusBarHeight.value=Number(info.statusBarHeight)||0;uni.onWindowResize?.(resize);});
onShow(()=>{if(!requireAuth())return;stop();active.value=true;resumeImage?.(true);resumeImage=undefined;void loadContext();void loadProducts();if(!busy.value)void load();polling=setInterval(()=>load(),5000);});
// Ordinary navigation pauses reads, but an in-flight write still owns its result.
// Account/route changes and unload revoke it through clearSession instead.
onHide(()=>{stop();productPopup.value?.close();reportPopup.value?.close();});
onUnload(()=>{stop();alive=false;uni.offWindowResize?.(resize);clearSession();});
</script>
<style scoped>
/* 交互参考：闲鱼商品联系与购买流程 https://jingyan.baidu.com/article/2fb0ba40f08efd00f2ec5f93.html */
.page.chat-page{max-width:820px;width:100%;height:100vh;height:100dvh;min-height:0;padding:0;display:flex;flex-direction:column;overflow:hidden;position:relative;background:var(--brand-canvas);color:var(--brand-ink)}
.chat-heading{display:flex;align-items:center;gap:8px;min-height:54px;padding:5px 10px 5px 3px;background:var(--brand-paper);flex:none;border-bottom:1px solid var(--brand-line)}
.chat-page .icon-button{display:flex;align-items:center;justify-content:center;flex:none;width:44px;min-height:44px;padding:0;margin:0;background:transparent;border-radius:8px;line-height:1}.chat-page .back-button{width:44px}
.peer-avatar,.chat-avatar{display:flex;align-items:center;justify-content:center;overflow:hidden;flex:none;background:var(--brand-fill);color:var(--brand-muted);font-weight:600}.peer-avatar{width:32px;height:32px;border-radius:50%;font-size:14px}.peer-avatar image,.chat-avatar image{width:100%;height:100%;display:block}.peer-identity{min-width:0;flex:1}.peer-name{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:16px;font-weight:650;line-height:1.5}
.history-search{flex:none;background:var(--brand-paper)}.search-count{display:block;padding:0 16px 8px;color:var(--brand-muted);font-size:13px}
.goods-context{display:flex;align-items:center;gap:10px;margin:10px 12px 3px;padding:11px;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:12px;flex:none;box-shadow:0 2px 5px rgba(var(--brand-ink-rgb), 0.012)}
.chat-page .context-main{display:flex;align-items:center;gap:10px;flex:1;min-width:0;min-height:58px;padding:0;background:transparent;text-align:left;line-height:1.4;border-radius:0}
.context-image{width:58px;height:58px;border-radius:7px;flex:none;background:var(--brand-fill)}.image-placeholder{display:flex;align-items:center;justify-content:center}.context-copy{flex:1;min-width:0}.context-title{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:13px;line-height:1.45;font-weight:500;color:var(--brand-ink)}.context-meta{display:flex;align-items:center;gap:7px;margin-top:7px;flex-wrap:wrap}.context-price{font-size:18px;line-height:1.2;font-weight:700;color:var(--brand-ink);font-variant-numeric:tabular-nums}.context-status{font-size:12px;color:var(--brand-muted);line-height:1.4}.context-actions{display:flex;flex-direction:column;align-items:center;flex:none}
.chat-page .context-action{min-width:66px;min-height:44px;padding:7px 11px;border:0;border-radius:18px;background:var(--brand-accent);color:var(--brand-paper);font-size:12px;font-weight:650}.chat-page .context-change{min-height:44px;padding:4px 8px;background:transparent;color:var(--brand-muted);font-size:12px;font-weight:400}
.context-note{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:8px 12px 0;padding:7px 10px;border-radius:8px;background:var(--brand-canvas);color:var(--brand-muted);font-size:13px}.context-note text{flex:1;min-width:0}.chat-page .context-note button{min-height:44px;padding:0 6px;background:transparent;color:var(--brand-muted);font-size:13px}
.chat-scroll{height:0;min-height:0;flex:1;width:100%;overflow-anchor:auto}.chat-body{padding:3px 13px 0}.chat-page .history-more{display:flex;align-items:center;justify-content:center;gap:5px;width:100%;min-height:42px;padding:6px 0;background:transparent;color:var(--brand-muted);font-size:13px;font-weight:400}.chat-time{padding:17px 0 20px;text-align:center;color:var(--brand-muted);font-size:12px;line-height:1.5;letter-spacing:.2px}
.chat-row{display:flex;align-items:flex-start;gap:9px;margin-bottom:18px}.chat-row-self{flex-direction:row-reverse}.chat-avatar{width:34px;height:34px;border-radius:7px;font-size:14px}.message-stack{display:flex;flex-direction:column;align-items:flex-start;min-width:0;max-width:calc(100% - 66px)}.chat-row-self .message-stack{align-items:flex-end}.chat-row.is-continuation{margin-top:-11px}.is-continuation .chat-avatar{visibility:hidden}
.chat-page .chat-bubble{max-width:100%;min-width:29px;margin:0;padding:10px 13px;border:1px solid var(--brand-line);border-radius:3px 13px 13px 13px;background:var(--brand-paper);color:var(--brand-ink);line-height:1.6;box-shadow:0 1px 1px rgba(var(--brand-ink-rgb), 0.008)}.chat-page .chat-bubble.self{border-color:var(--brand-accent-line);border-radius:13px 3px 13px 13px;background:var(--brand-accent-soft);color:var(--brand-accent-ink)}.message-text{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font-size:16px;line-height:1.6}.message-receipt{display:block;margin:4px 2px 0;font-size:12px;line-height:1.3;color:var(--brand-muted)}.message-receipt.is-read{color:var(--brand-muted)}.recall-note{text-align:center;padding:5px 0;margin:12px 0 18px;font-size:13px;color:var(--brand-muted)}
.chat-page .image-bubble{padding:0;overflow:hidden;border-radius:9px}.chat-image{display:flex;width:180px;height:170px;max-width:100%;border-radius:8px;background:var(--brand-fill)}
.chat-page .product-bubble,.chat-page .product-bubble.self{padding:0;background:var(--brand-paper);border-color:var(--brand-line);border-radius:11px}.chat-page .message-product{display:block;width:236px;max-width:100%;padding:11px;margin:0;background:var(--brand-paper);border-radius:11px;text-align:left;line-height:1.4;box-sizing:border-box}.product-message-heading{display:flex;align-items:center;gap:4px;padding-bottom:9px;border-bottom:1px solid var(--brand-line);color:var(--brand-muted);font-size:12px}.product-message-heading>text{flex:1}.product-message-content{display:flex;align-items:flex-start;gap:10px;padding-top:10px}.product-message-content>image,.product-message-content>.message-product-empty{display:flex;align-items:center;justify-content:center;width:66px;height:66px;flex:none;border-radius:6px;background:var(--brand-fill)}.product-message-copy{min-width:0;flex:1}.message-product-title{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12px;font-weight:500;line-height:1.5;color:var(--brand-ink)}.message-product-bottom{display:flex;align-items:center;justify-content:space-between;padding-top:7px}.message-product-bottom>text{font-size:17px;font-weight:700;color:var(--brand-accent-ink)}.unavailable-card{font-size:12px;color:var(--brand-muted)}
.chat-bottom{height:16px}.chat-empty{padding:46px 10px;text-align:center;color:var(--brand-muted);font-size:12px}.empty-avatar{display:flex;align-items:center;justify-content:center;width:52px;height:52px;margin:0 auto 14px;border-radius:16px;background:var(--brand-fill)}.empty-prompts{display:flex;justify-content:center;gap:9px;margin-top:18px}.chat-page .empty-prompts button{min-height:44px;padding:7px 12px;border:1px solid var(--brand-line);border-radius:18px;background:var(--brand-paper);color:var(--brand-muted);font-size:13px}.search-empty,.picker-empty{padding:28px 12px;text-align:center;color:var(--brand-muted);font-size:12px;line-height:1.8}
.sync-error,.send-error{display:flex;align-items:center;justify-content:space-between;gap:9px;padding:8px 10px;border-radius:7px;background:var(--brand-fill);color:var(--brand-danger);font-size:12px;overflow-wrap:anywhere}.sync-error text,.send-error text{flex:1;min-width:0}.chat-page .sync-error button,.chat-page .send-error button{min-height:44px;padding:2px 6px;background:transparent;color:var(--brand-danger);font-size:13px}
.new-message-wrap{height:0;position:relative;z-index:3}.chat-page .new-message-button{position:absolute;right:14px;bottom:12px;display:flex;align-items:center;gap:6px;min-height:44px;padding:7px 12px;border:1px solid var(--brand-line);border-radius:20px;background:var(--brand-paper);box-shadow:0 2px 10px rgba(var(--brand-ink-rgb), 0.035);color:var(--brand-accent-ink);font-size:13px}
.composer-wrap{flex:none;z-index:4;padding:0 10px calc(9px + env(safe-area-inset-bottom));border-top:1px solid var(--brand-line);background:var(--brand-canvas)}.composer-wrap>.send-error{margin-top:8px;margin-bottom:0}
.chat-composer{display:flex;align-items:flex-end;gap:7px;padding-top:8px}.chat-page .composer-input{flex:1;min-width:0;min-height:44px;height:44px;max-height:116px;margin:0;padding:10px 12px;border:1px solid var(--brand-line);border-radius:12px;background:var(--brand-paper);font-size:16px;line-height:22px;box-sizing:border-box}.chat-page .emoji-toggle,.chat-page .more-toggle{width:44px;min-height:44px}.emoji-face{position:relative;width:23px;height:23px;border:1.6px solid var(--brand-muted);border-radius:50%}.emoji-face:before,.emoji-face:after{content:'';position:absolute;top:6px;width:2px;height:3px;border-radius:2px;background:var(--brand-muted)}.emoji-face:before{left:6px}.emoji-face:after{right:6px}.emoji-face>view{position:absolute;left:5px;right:5px;bottom:5px;height:5px;border-bottom:1.5px solid var(--brand-muted);border-radius:0 0 9px 9px}.chat-page .send-button{min-height:44px;padding:10px 14px;border-radius:10px;background:var(--brand-accent);color:var(--brand-paper);font-size:13px;font-weight:650}
.attachment-tools{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;padding:18px 3px 8px}.chat-page .attachment-tools button{display:flex;flex-direction:column;align-items:center;gap:7px;padding:0;background:transparent;color:var(--brand-muted);font-size:13px}.attachment-tools button>view{display:flex;align-items:center;justify-content:center;width:54px;height:54px;border:1px solid var(--brand-line);border-radius:14px;background:var(--brand-paper)}.emoji-panel{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:1px;padding-top:12px}.chat-page .emoji-panel button{min-height:44px;padding:6px 0;background:transparent;font-size:25px;line-height:1.2}.quick-panel{max-height:210px;overflow-y:auto;padding-top:8px}.chat-page .quick-panel button{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:44px;padding:11px 4px;border-bottom:1px solid var(--brand-line);border-radius:0;background:transparent;text-align:left;font-size:13px;font-weight:400;color:var(--brand-muted)}
.pending-images{display:flex;align-items:center;gap:10px;padding-top:7px;font-size:13px;color:var(--brand-muted)}.pending-images text{flex:1}.chat-page .pending-images button{min-height:44px;padding:0 3px;background:transparent;color:var(--brand-warning);font-size:13px}.chat-sheet{width:100%;max-width:820px;max-height:75vh;margin:auto;padding:10px 14px calc(14px + env(safe-area-inset-bottom));border-radius:16px 16px 0 0;background:var(--brand-paper)}.sheet-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:16px;font-weight:650}.product-picker-list{height:45vh}.chat-page .picker-product{display:flex;align-items:center;gap:10px;width:100%;padding:11px 1px;border-bottom:1px solid var(--brand-line);border-radius:0;background:var(--brand-paper);text-align:left;font-size:13px;font-weight:400}.picker-product>image,.picker-photo-empty{width:54px;height:54px;flex:none;border-radius:7px;background:var(--brand-canvas)}.picker-photo-empty{display:flex;align-items:center;justify-content:center}.picker-product>view:not(.picker-photo-empty){flex:1;min-width:0}.picker-product>view>text:first-child{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.picker-price{display:block;margin-top:6px;color:var(--brand-ink);font-size:14px}.report-target{display:block;margin:7px 0 15px;color:var(--brand-muted);font-size:12px}.report-sheet .send-error{margin-top:9px}.chat-page .sheet-submit{width:100%;min-height:44px;margin-top:15px;border-radius:9px;background:var(--brand-accent);font-size:14px;color:var(--brand-paper)}
@media(max-width:360px){.chat-heading{gap:6px;padding-right:6px}.chat-body{padding-left:10px;padding-right:10px}.peer-avatar{width:30px;height:30px}.peer-name{font-size:15px}.goods-context{margin-left:9px;margin-right:9px;padding:9px}.context-image{width:50px;height:50px}.context-title{font-size:12px}.chat-page .context-action{min-width:62px;padding:7px 10px}.chat-page .message-product{width:210px}.product-message-content>image,.product-message-content>.message-product-empty{width:58px;height:58px}.chat-image{width:155px;height:150px}.chat-page .send-button{padding-left:12px;padding-right:12px}}
.paid-prefix{font-size:12px;font-weight:400;color:var(--brand-muted)}.picker-order{display:block;margin-top:5px;font-size:12px;color:var(--brand-muted);overflow-wrap:anywhere}.chat-page .purchase-more{width:100%;min-height:44px;padding:8px;background:var(--brand-canvas);color:var(--brand-muted);font-size:12px}
</style>
