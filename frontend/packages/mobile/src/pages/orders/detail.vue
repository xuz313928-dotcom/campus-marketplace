<template>
  <view :class="['page customer-page narrow purchase-page',hasFooterAction&&'has-action-bar']">
    <PageHeader title="订单详情"><template #actions><button class="detail-back" @click="go('/pages/orders/index?role='+(isBuyer?'buyer':'seller'))">返回订单<uni-icons type="right" :size="15"/></button></template></PageHeader>
    <view v-if="needsSync" class="inline-notice" role="status">正在核对上次操作结果，请稍候</view>
    <StatePanel v-if="error" state="error" title="订单加载失败" :description="error" action-text="重新加载" @action="load"/>
    <StatePanel v-if="loading&&!order" state="loading" title="正在加载订单"/>
    <view v-if="actionError" class="action-error"><uni-icons type="info" size="17" color="var(--brand-accent-ink)"/><text>{{actionError}}</text></view>
    <template v-if="order">
      <view class="order-state">
        <view class="state-topline"><text>{{isBuyer?'我买到的':'我卖出的'}}</text><button class="quiet-button refresh-button" :disabled="loading||busy" @click="load"><uni-icons type="refreshempty" size="17" color="var(--brand-muted)"/><text>{{loading?'更新中':'刷新'}}</text></button></view>
        <view class="state-title"><uni-icons :type="statusIcon" size="25" color="var(--brand-ink)"/><text>{{statusText(order.status)}}</text></view>
        <text v-if="!['CANCELLED','COMPLETED','REVIEWED','REFUNDED'].includes(order.status)" class="state-guidance">{{guidance}}</text>
        <view v-if="order.paymentExpireAt&&order.status==='PENDING_PAYMENT'" class="payment-deadline"><uni-icons type="calendar" size="14" color="var(--brand-accent-ink)"/><text>付款截止 {{time(order.paymentExpireAt)}}</text></view>
        <view v-if="progressIndex>=0" class="trade-progress"><view v-for="(label,index) in progressLabels" :key="label" :class="['progress-item',index<=progressIndex&&'done',index===progressIndex&&'current']"><view class="progress-line"/><view class="progress-dot"><uni-icons v-if="index<progressIndex" type="checkmarkempty" size="12" color="var(--brand-ink)"/><text v-else>{{index+1}}</text></view><text>{{label}}</text></view></view>
      </view>

      <view v-scroll-reveal="{key:'order-product:'+orderNo,replay:true}" class="order-card product-card">
        <view class="party-row"><view class="party-name"><uni-icons :type="isBuyer?'shop':'person'" size="19" color="var(--brand-ink)"/><text>{{isBuyer?(order.sellerUsername||'卖家'):(order.buyerUsername||'买家')}}</text></view><button class="contact-button" :disabled="busy||loading" @click="contact"><uni-icons type="chatbubble" size="16" color="var(--brand-muted)"/><text>联系{{isBuyer?'卖家':'买家'}}</text></button></view>
        <button class="product-link" :disabled="busy||loading" @click="go('/pages/goods/detail?id='+order.goodsId)">
          <image v-if="order.goodsImage&&!imageFailed" class="goods-image" :src="media(order.goodsImage)" mode="aspectFill" @error="imageFailed=true"/><view v-else class="goods-image image-placeholder"><uni-icons type="image" size="29" color="var(--brand-muted)"/></view>
          <view class="goods-copy"><text class="goods-title">{{order.goodsTitle}}</text><text class="goods-method">{{deliveryLabel}}</text><view class="goods-price"><text>订单金额</text><view><text>¥</text>{{money(order.actualAmount)}}</view></view></view><uni-icons class="goods-arrow" type="right" size="13" color="var(--brand-muted)"/>
        </button>
      </view>

      <view v-if="isBuyer&&order.status==='PENDING_PAYMENT'" class="order-card edit-fields">
        <view class="section-heading"><view class="section-title"><uni-icons type="location" size="19" color="var(--brand-ink)"/><text>收货信息</text></view></view>
        <view v-if="order.goodsType==='VIRTUAL'" class="virtual-choice"><text class="virtual-choice-title">交付备注</text><uni-easyinput primary-color="var(--brand-accent)" v-model="note" type="textarea" :maxlength="500" :disabled="busy||loading||!!error" placeholder="给卖家的交付备注（选填）"/></view>
        <template v-else>
        <view class="address-fields"><view class="form-field"><text class="field-label">收货人</text><uni-easyinput primary-color="var(--brand-accent)" v-model="receiverName" :cursor-spacing="32" :adjust-position="true" @focus="focusField('receiverName')" @blur="blurField('receiverName')" :disabled="busy||loading||!!error" :maxlength="50" prefix-icon="person" placeholder="填写收货人姓名"/></view><view class="form-field"><text class="field-label">联系电话</text><uni-easyinput primary-color="var(--brand-accent)" v-model="receiverPhone" :cursor-spacing="32" :adjust-position="true" @focus="focusField('receiverPhone')" @blur="blurField('receiverPhone')" :disabled="busy||loading||!!error" type="tel" :maxlength="20" prefix-icon="phone" placeholder="填写手机号码"/></view></view>
        <text class="field-label">详细地址</text><uni-easyinput primary-color="var(--brand-accent)" v-model="receiverAddress" :cursor-spacing="32" :adjust-position="true" @focus="focusField('receiverAddress')" @blur="blurField('receiverAddress')" :disabled="busy||loading||!!error" type="textarea" :maxlength="255" placeholder="省市区、学校、楼栋及门牌"/>
        <text class="field-label">给卖家的备注<text class="optional">选填</text></text><uni-easyinput primary-color="var(--brand-accent)" v-model="note" :cursor-spacing="32" :adjust-position="true" @focus="focusField('note')" @blur="blurField('note')" :disabled="busy||loading||!!error" :maxlength="500" placeholder="补充快递寄送等交付约定"/>
        </template>
      </view>

      <view v-if="isBuyer&&order.status==='PENDING_PAYMENT'" class="order-card payment-card">
        <view class="section-heading"><view class="section-title"><uni-icons type="wallet" size="19" color="var(--brand-ink)"/><text>支付宝沙箱付款</text></view><text class="sandbox-badge">测试余额</text></view>
        <text v-if="paymentAvailabilityError||!paymentAvailability?.available" class="payment-availability">{{paymentAvailabilityError||paymentAvailability?.message||'正在检查支付服务…'}}</text>
        <view v-if="paymentAvailability?.available" class="sandbox-payment-help"><text class="sandbox-payment-title">沙箱支付，不扣真实资金</text><uni-collapse :show-animation="false"><uni-collapse-item title="付款帮助" :border="false"><view class="payment-help-details"><view>电脑端选择“登录账户付款”，使用沙箱买家账号。</view><view>扫码付款：仅使用官方支付宝沙箱客户端。</view></view></uni-collapse-item></uni-collapse></view>
        <button v-if="paymentReturned||order.paymentMethod==='ALIPAY'" class="query-payment-button" :disabled="busy||loading||!!error" :loading="busy" @click="checkPayment"><uni-icons type="refreshempty" size="17" color="var(--brand-ink)"/><text>查询付款结果</text></button>
        <view class="cancel-row"><button class="quiet-button" :disabled="busy||loading||!!error" @click="cancelOrder">取消订单</button></view>
      </view>

      <view v-else-if="order.deliveryMethod!=='VIRTUAL'" class="order-card edit-fields">
        <view class="section-heading"><view class="section-title"><uni-icons type="location" size="19" color="var(--brand-ink)"/><text>交付信息</text></view></view>
        <view v-if="order.receiverName||order.receiverPhone||order.receiverAddress" class="saved-address"><view class="address-person"><text>{{order.receiverName}}</text><text>{{order.receiverPhone}}</text></view><text v-if="order.receiverAddress" class="address-detail">{{order.receiverAddress}}</text></view><text v-else class="section-note">暂无收货信息</text>
        <view v-if="order.buyerNote" class="buyer-note"><text>买家备注</text><text>{{order.buyerNote}}</text></view>
        <template v-if="!isBuyer&&order.status==='PAID'&&order.deliveryMethod==='EXPRESS'">
          <view class="form-divider"/><view class="section-heading"><text class="section-title">填写发货信息</text></view>
          <view v-if="order.completionBlocked" class="inline-notice">纠纷或退款处理中，暂不能发货。</view>
          <text class="field-label">快递公司</text><picker :disabled="busy||loading||!!error||order.completionBlocked" :range="companies" range-key="name" :value="companyIndex" @change="companyIndex=Number($event.detail.value)"><view class="company-picker"><text>{{companies[companyIndex]?.name||'请选择快递公司'}}</text><uni-icons type="bottom" size="14" color="var(--brand-muted)"/></view></picker>
          <text class="field-label">物流单号</text><uni-easyinput primary-color="var(--brand-accent)" v-model="trackingNumber" :cursor-spacing="32" :adjust-position="true" @focus="focusField('trackingNumber')" @blur="blurField('trackingNumber')" :disabled="busy||loading||!!error||order.completionBlocked" :maxlength="50" prefix-icon="paperplane" placeholder="填写真实快递单号"/>
          <button class="main-button full-button" :disabled="busy||loading||!!error||order.completionBlocked" :loading="busy" @click="ship">确认发货</button>
        </template>
        <view v-if="order.receiptConfirmedAt&&order.completionBlocked" class="inline-notice">已确认收货，待售后处理完成后结单。</view>
      </view>

      <view v-if="order.deliveryMethod==='VIRTUAL'" class="order-card virtual-delivery-card">
        <view class="section-heading"><view class="section-title"><uni-icons type="compose" size="19" color="var(--brand-ink)"/><text>虚拟商品交付</text></view></view>
        <text v-if="order.status==='DELIVERED'" class="section-note">交付后无异议满 7 天自动确认</text>
        <view v-if="order.sellerDeliveryNote" class="virtual-delivery-note"><text class="field-label">卖家交付说明</text><text>{{order.sellerDeliveryNote}}</text></view>
        <view v-if="!isBuyer&&order.status==='PAID'" class="virtual-seller-form"><text class="field-label">交付说明</text><uni-easyinput primary-color="var(--brand-accent)" v-model="virtualDeliveryNote" type="textarea" :maxlength="1000" :disabled="busy||loading||!!error" placeholder="填写服务内容、交付方式或账号道具说明"/><button class="main-button full-button" :disabled="busy||loading||!!error||!virtualDeliveryNote.trim()||order.completionBlocked" :loading="busy" @click="virtualDeliver">确认已交付</button></view>
        <view v-else-if="order.status==='DELIVERED'" class="inline-notice">{{order.autoReceiptAt?'预计 '+time(order.autoReceiptAt)+' 自动确认收货。':'等待买家确认收货。'}}</view>
        
      </view>

      <view v-if="showLogistics" class="order-card logistics-card">
        <view class="section-heading"><view class="section-title"><uni-icons type="paperplane" size="19" color="var(--brand-ink)"/><text>物流信息</text></view><button class="quiet-button" :disabled="logisticsLoading||loading||busy" @click="loadLogistics(order,true)">{{logisticsLoading?'查询中':'更新物流'}}</button></view>
        <text v-if="logisticsLoading&&!logistics" class="section-note">正在查询物流信息…</text>
        <view v-else-if="logisticsError" class="logistics-error"><text>{{logisticsError}}</text><button class="quiet-button" :disabled="logisticsLoading||loading||busy" @click="loadLogistics(order,true)">重试</button></view>
        <template v-else-if="logistics">
          <view class="logistics-summary"><view><text class="carrier-name">{{logisticsCompanyName}}</text><text v-if="logistics.trackingNumber" class="tracking-number">{{logistics.trackingNumber}}</text></view><text v-if="logistics.status" class="tracking-status">{{logisticsStatusText(logistics.status)}}</text></view>
          <text v-if="logistics.trackingMessage" :class="['tracking-message',logistics.trackingAvailable===false&&'tracking-unavailable']">{{logistics.trackingMessage}}</text><text v-else-if="logistics.trackingAvailable===false" class="tracking-message tracking-unavailable">暂无物流轨迹，可凭运单号查询。</text>
          <view v-if="logistics.currentLocation||logistics.estimatedDeliveryTime||logistics.actualDeliveryTime" class="tracking-facts"><text v-if="logistics.currentLocation">当前位置：{{logistics.currentLocation}}</text><text v-if="logistics.estimatedDeliveryTime">预计送达：{{time(logistics.estimatedDeliveryTime)}}</text><text v-if="logistics.actualDeliveryTime">实际送达：{{time(logistics.actualDeliveryTime)}}</text></view>
          <uni-collapse v-if="logistics.trackRecords?.length" :show-animation="false"><uni-collapse-item title="查看物流轨迹" :border="false"><view class="tracking-list"><view v-for="(entry,index) in logistics.trackRecords" :key="String(entry.time)+'-'+index" v-scroll-reveal="{key:'tracking:'+orderNo+':'+index,replay:true,stagger:true}" class="tracking-record"><view class="tracking-point"/><view><text class="tracking-description">{{entry.statusDesc}}</text><text v-if="entry.location" class="tracking-location">{{entry.location}}</text><text v-if="entry.time" class="tracking-time">{{time(entry.time)}}</text></view></view></view></uni-collapse-item></uni-collapse><text v-else class="no-tracks">暂无已保存的物流轨迹</text>
        </template>
      </view>

      <view v-if="['COMPLETED','REVIEWED'].includes(order.status)" class="order-card review-section">
        <view class="section-heading"><view class="section-title"><uni-icons type="star" size="19" color="var(--brand-ink)"/><text>交易评价</text></view></view>
        
        <ReviewComposer v-if="canReviewReservation(order)" v-model:rating="rating" v-model:content="reviewContent" :disabled="busy||loading||!!error" :submitting="reviewSubmitting" :require-content="true" :target-label="isBuyer?'卖家':'买家'" :deadline-text="order.reviewDeadline?'请在 '+time(order.reviewDeadline)+' 前提交。':''" :error="reviewError" @submit="review"/>
        <view v-else class="inline-notice review-notice">{{reviewUnavailableText(order)}}</view>
        <view v-for="entry in order.reviews||[]" :key="entry.id" v-scroll-reveal="{key:'order-review:'+entry.id,replay:true,stagger:true}" class="published-review"><view class="published-review-heading"><text>{{entry.reviewerRole==='SELLER'?'卖家评价':'买家评价'}}</text><uni-rate :value="entry.rating||0" readonly :size="16" :margin="2" active-color="var(--brand-accent-ink)"/></view><text class="review-content">{{entry.content}}</text></view>
      </view>

      <view v-if="order.creditInfo&&order.completedAt" v-scroll-reveal="{key:'order-credit:'+orderNo,replay:true}" class="order-card credit-card">
        <view class="section-heading"><view class="section-title"><uni-icons type="medal" size="19" color="var(--brand-ink)"/><text>履约信用</text></view><button class="quiet-button" @click="go('/pages/credit/index')">查看信用<uni-icons type="right" size="12" color="var(--brand-muted)"/></button></view>
        <view class="credit-message">{{creditMessage(order.creditInfo.creditStatus)}}</view><text v-if="order.creditInfo.creditEligibleAt&&order.creditInfo.creditStatus!=='REVOKED'" class="credit-date">观察期至 {{time(order.creditInfo.creditEligibleAt)}}</text><text v-if="order.creditInfo.creditRuleText" class="credit-rule">{{order.creditInfo.creditRuleText}}</text>
      </view>

      <view v-if="!['PENDING_PAYMENT','CANCELLED'].includes(order.status)" class="order-card service-card">
        <view class="section-heading"><view class="section-title"><uni-icons type="help" size="19" color="var(--brand-ink)"/><text>售后与帮助</text></view></view>
        <button class="service-link" :disabled="busy" @click="go('/pages/disputes/index?orderId='+order.id)"><view><text>交易纠纷与证据</text></view><uni-icons type="right" size="14" color="var(--brand-muted)"/></button>
        <template v-if="canApplyRefund">
          <button class="service-link refund-toggle" :disabled="busy||loading||!!error" @click="toggleRefund"><view><text>退款与售后</text></view><view class="service-action"><text>{{refundOpen?'收起':'申请退款'}}</text><uni-icons :type="refundOpen?'top':'right'" size="13" color="var(--brand-muted)"/></view></button>
          <view v-if="refundOpen" class="refund-form edit-fields"><text class="field-label">退款原因与诉求</text><uni-easyinput primary-color="var(--brand-accent)" v-model="refundReason" :cursor-spacing="32" :adjust-position="true" @focus="focusField('refundReason')" @blur="blurField('refundReason')" type="textarea" :disabled="busy||loading||!!error" :maxlength="255" placeholder="退款原因和诉求"/><text class="input-count">{{refundReason.length}} / 255</text><view class="evidence-grid"><view v-for="(url,index) in evidence" :key="url" class="evidence-item"><ProtectedImage class="evidence-image" :src="url"/><button class="remove-evidence" :disabled="busy||loading||!!error" @click="evidence.splice(index,1)"><uni-icons type="closeempty" size="13" color="var(--brand-accent-ink)"/><text>移除</text></button></view></view><view class="refund-actions"><button class="outline-button" :disabled="busy||loading||!!error||evidence.length>=6" @click="addEvidence"><uni-icons type="camera" size="17" color="var(--brand-muted)"/><text>上传凭证</text></button><button class="main-button" :disabled="busy||loading||!!error" :loading="busy" @click="refund">提交申请</button></view></view>
        </template>
        <button v-if="refundProgress||['REFUNDING','REFUNDED'].includes(order.status)" class="service-link" :disabled="busy" @click="go('/pages/refunds/index')"><view><text>{{refundProgress||(order.status==='REFUNDED'?'退款已完成':'售后处理中')}}</text></view><uni-icons type="right" size="14" color="var(--brand-muted)"/></button>
      </view>

      <view class="order-card order-meta"><uni-collapse :show-animation="false"><uni-collapse-item title="订单信息" :border="false"><view class="order-meta-content"><view class="meta-row"><text>订单号</text><text>{{order.orderNo}}</text></view><view class="meta-row"><text>创建时间</text><text>{{time(order.createdAt)}}</text></view><view v-if="order.paymentTime" class="meta-row"><text>付款时间</text><text>{{time(order.paymentTime)}}</text></view><view v-if="order.receiptConfirmedAt" class="meta-row"><text>确认收货</text><text>{{time(order.receiptConfirmedAt)}}</text></view><view v-if="order.completedAt" class="meta-row"><text>完成时间</text><text>{{time(order.completedAt)}}</text></view><view class="meta-row"><text>订单金额</text><text>¥{{money(order.actualAmount)}}</text></view></view></uni-collapse-item></uni-collapse></view>
      <view class="order-card assistant-card"><SupportEntry :order-no="orderNo" compact/></view>

      <view v-if="footerVisible" class="order-action-bar"><view class="action-bar-inner"><view v-if="isBuyer&&order.status==='PENDING_PAYMENT'" class="footer-amount"><text>订单金额</text><view><text>¥</text>{{money(order.actualAmount)}}</view></view><button v-if="isBuyer&&order.status==='PENDING_PAYMENT'" class="main-button footer-primary" :loading="busy" :disabled="busy||loading||!!error||!paymentAvailability?.available" @click="pay">{{paymentAvailability?.available?'支付宝沙箱付款':paymentAvailability||paymentAvailabilityError?'支付暂不可用':'检查支付…'}}</button><button v-else class="main-button footer-primary" :disabled="busy||loading||!!error" :loading="busy" @click="receive">确认已收到商品</button></view></view>
    </template>
  </view>
</template>
<script setup>
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import PageHeader from '../../components/PageHeader.vue';
import SupportEntry from '../../components/SupportEntry.vue';
import { reviewUnavailableText } from '../../lib/reservation-ui.mjs';
import ReviewComposer from '../../components/ReviewComposer.vue';
import StatePanel from '../../components/StatePanel.vue';

import ProtectedImage from '../../components/ProtectedImage.vue';
import{ref,computed,watch,onBeforeUnmount}from'vue';import{onLoad,onShow,onHide}from'@dcloudio/uni-app';import{auth,request,query,requireAuth,go,money,time,media,statusText,confirm,notify,uploadImages}from'../../lib/api';import{openAlipay}from'../../lib/payment';import{creditMessage,canConfirmOnline,canReviewReservation}from'../../lib/transaction.mjs';
const needsSync=ref(false);
const virtualDeliveryNote=ref('');
const paymentAvailability=ref(null),paymentAvailabilityError=ref('');
const imageFailed=ref(false),logistics=ref(null),logisticsLoading=ref(false),logisticsError=ref(''),reviewSubmitting=ref(false),reviewError=ref('');
const orderNo=ref(''),order=ref(null),loading=ref(false),busy=ref(false),error=ref(''),actionError=ref(''),deliveryMethod=ref('EXPRESS'),receiverName=ref(''),receiverPhone=ref(''),receiverAddress=ref(''),note=ref(''),paymentReturned=ref(false),trackingNumber=ref(''),companyIndex=ref(0),rating=ref(5),reviewContent=ref(''),refundOpen=ref(false),refundReason=ref(''),evidence=ref([]);const companies=[{name:'顺丰速运',value:'SHUNFENG'},{name:'中通快递',value:'ZHONGTONG'},{name:'圆通速递',value:'YUANTONG'},{name:'韵达快递',value:'YUNDA'},{name:'邮政EMS',value:'EMS'},{name:'京东物流',value:'JINGDONG'},{name:'德邦物流',value:'DEBANG'},{name:'申通快递',value:'SHENTONG'}];const isBuyer=computed(()=>order.value?.viewerRole==='BUYER'||(!order.value?.viewerRole&&String(order.value?.buyerId)===String(auth.user?.id)));const guidance=computed(()=>{
 const item=order.value;if(!item)return '';
 if(item.deliveryMethod==='VIRTUAL'){if(item.status==='PAID')return isBuyer.value?'等待卖家提交交付说明。':'买家已付款，请完成虚拟商品交付并写清说明。';if(item.status==='DELIVERED')return isBuyer.value?'请核验卖家交付内容，确认后完成订单。':'已提交交付说明，等待买家确认；7 天无异议将自动收货。';}
 if(item.receiptConfirmedAt&&item.completionBlocked)return '收货已确认，待纠纷、退款或申诉处理完后继续完成订单。';
 return ({PENDING_PAYMENT:isBuyer.value?'核对收货信息后，使用支付宝沙箱余额付款。':'等待买家填写收货信息并完成付款。',PAID:isBuyer.value?'付款已确认，等待卖家按约定发货。':'买家已付款，请核对收货地址并填写真实发货信息。',SHIPPED:isBuyer.value?'卖家已发货，收到并核验商品后再确认收货。':'商品已发出，等待买家核验并确认收货。',DELIVERED:isBuyer.value?'请核对收到的商品，再确认收货。':'等待买家核验商品并确认收货。',COMPLETED:'交易已完成，可查看评价与信用进度，售后仍可申请。',REVIEWED:'可查看评价公开进度与履约信用，售后仍可申请。',REFUNDING:'退款申请处理中，请留意平台处理进展。',REFUNDED:'退款已处理完成。',CANCELLED:'订单已取消。'})[item.status]||'查看订单的最新处理状态。';
});
const deliveryLabel=computed(()=>order.value?.goodsType==='VIRTUAL'||order.value?.deliveryMethod==='VIRTUAL'?'虚拟交付':({SELF_PICKUP:'当面交付',EXPRESS:'快递寄送'})[order.value?.status==='PENDING_PAYMENT'?deliveryMethod.value:order.value?.deliveryMethod]||'待选择交付方式');
const refundProgress=computed(()=>({APPLIED:'退款审核中',PENDING:'退款审核中',APPROVED:'退款已同意',PROCESSING:'退款处理中',EXECUTING:'退款处理中',FAILED:'退款待平台核对',REFUNDED:'退款已完成',REJECTED:'退款未通过',CANCELLED:'退款已取消'})[order.value?.latestRefund?.status]||'');
const canApplyRefund=computed(()=>isBuyer.value&&['PAID','SHIPPED','DELIVERED','COMPLETED','REVIEWED'].includes(order.value?.status)&&(!order.value?.latestRefund||['REJECTED','CANCELLED'].includes(order.value.latestRefund.status)));
const editingField=ref('');
const hasFooterAction=computed(()=>!!order.value&&((isBuyer.value&&order.value.status==='PENDING_PAYMENT')||canConfirmOnline(order.value,isBuyer.value)));
const footerVisible=computed(()=>hasFooterAction.value&&!editingField.value);
function focusField(field){editingField.value=field;}
function blurField(field){if(editingField.value===field)editingField.value='';}
function dismissEditor(fields){
 if(!fields.includes(editingField.value))return;
 editingField.value='';
 if(typeof uni!=='undefined'&&typeof uni.hideKeyboard==='function')uni.hideKeyboard();
}
function toggleRefund(){if(!canApplyRefund.value)return;refundOpen.value=!refundOpen.value;if(!refundOpen.value)dismissEditor(['refundReason']);}
const showLogistics=computed(()=>order.value?.deliveryMethod==='EXPRESS'&&['SHIPPED','DELIVERED','COMPLETED','REVIEWED'].includes(order.value?.status));
watch(()=>order.value?.goodsImage,()=>{imageFailed.value=false;});
watch(()=>order.value?.orderNo,()=>{virtualDeliveryNote.value='';});
watch(()=>[order.value?.goodsType,order.value?.status],()=>{if(order.value?.goodsType==='VIRTUAL'&&order.value.status==='PENDING_PAYMENT')deliveryMethod.value='VIRTUAL';});
const logisticsCompanyName=computed(()=>companies.find(item=>item.value===logistics.value?.logisticsCompany)?.name||logistics.value?.logisticsCompany||'快递公司未提供');
const progressLabels=['付款','发货','收货','完成'];
const progressIndex=computed(()=>({PENDING_PAYMENT:0,PAID:1,SHIPPED:2,DELIVERED:2,COMPLETED:3,REVIEWED:3})[order.value?.status]??-1);
const statusIcon=computed(()=>['COMPLETED','REVIEWED','REFUNDED'].includes(order.value?.status)?'checkbox':order.value?.status==='CANCELLED'?'close':'info');
import {pageAccount,createPageSession} from '../../lib/page-session.mjs';
let formOrderNo='',loadVersion=0,logisticsVersion=0,operationVersion=0,reviewAttempt=0,visible=false,decisionPending=false,operationAllowsHide=false,operationActive=false,detachedOperation=0;
const session=createPageSession(()=>pageAccount(auth));
function clearSnapshot(){
 operationVersion++;reviewAttempt++;decisionPending=false;operationAllowsHide=false;operationActive=false;needsSync.value=false;
 clearLogistics();imageFailed.value=false;
 order.value=null;loading.value=false;busy.value=false;error.value='';actionError.value='';
 paymentAvailability.value=null;paymentAvailabilityError.value='';paymentReturned.value=false;
 deliveryMethod.value='EXPRESS';receiverName.value='';receiverPhone.value='';receiverAddress.value='';note.value='';
 trackingNumber.value='';companyIndex.value=0;rating.value=5;reviewContent.value='';reviewSubmitting.value=false;reviewError.value='';
 refundOpen.value=false;refundReason.value='';evidence.value=[];formOrderNo='';editingField.value='';
}
async function load(){
 if(loading.value||!requireAuth())return;
 if(!orderNo.value){order.value=null;error.value='缺少订单编号，请从订单列表重新进入。';return;}
 const version=++loadVersion,ticket=session.capture(),number=orderNo.value;
 const current=()=>version===loadVersion&&session.isCurrent(ticket)&&orderNo.value===number;
 loading.value=true;error.value='';paymentAvailability.value=null;paymentAvailabilityError.value='';clearLogistics();
 try{
  const result=await request('/orders/'+encodeURIComponent(number));
  if(!current())return;
  order.value=result;
  void loadLogistics(result);
  let paymentCheck;
  if(result.status==='PENDING_PAYMENT'&&isBuyer.value){
   paymentCheck=request('/payment/availability').then(status=>{if(current())paymentAvailability.value=status;}).catch(e=>{if(current())paymentAvailabilityError.value=e.message||'支付服务状态获取失败，请刷新重试';});
  }
  if(!current())return;
  deliveryMethod.value=result.status==='PENDING_PAYMENT'?(result.goodsType==='VIRTUAL'?'VIRTUAL':result.deliveryMethod||'EXPRESS'):result.deliveryMethod||'EXPRESS';
  if(formOrderNo!==number){
   receiverName.value=result.receiverName||'';receiverPhone.value=result.receiverPhone||'';receiverAddress.value=result.receiverAddress||'';
   note.value=result.buyerNote||'';formOrderNo=number;
  }
  loading.value=false;
  if(paymentCheck)await paymentCheck;
 }catch(e){if(current()){order.value=null;error.value=e.message||'订单加载失败，请重试';}}
 finally{if(current())loading.value=false;}
}
function clearLogistics(){
 logisticsVersion++;logistics.value=null;logisticsError.value='';logisticsLoading.value=false;
}
function logisticsStatusText(value){
 return ({PENDING:'运单已登记',PICKED_UP:'已揽件',IN_TRANSIT:'运输中',DELIVERING:'派送中',DELIVERED:'已签收',REJECTED:'已拒签',LOST:'疑似丢失',EXCEPTION:'物流异常'})[value]||value;
}
async function loadLogistics(record=order.value,sync=false){
 if(!record||record.deliveryMethod!=='EXPRESS'||!['SHIPPED','DELIVERED','COMPLETED','REVIEWED'].includes(record.status)||!requireAuth())return;
 const version=++logisticsVersion,ticket=session.capture(),number=orderNo.value,id=record.id;
 const current=()=>version===logisticsVersion&&session.isCurrent(ticket)&&orderNo.value===number&&String(order.value?.id)===String(id);
 logisticsLoading.value=true;logisticsError.value='';
 try{let result=await request('/logistics/order/'+encodeURIComponent(id));if(!current())return;logistics.value=result;if(result.trackingAvailable&&result.canSync&&(sync||!result.trackRecords?.length)){result=await request('/logistics/order/'+encodeURIComponent(id)+'/sync',{method:'POST',data:{}});if(current())logistics.value=result;}}
 catch(e){if(current())logisticsError.value=e.message||'物流信息读取失败，请重试';}
 finally{if(current())logisticsLoading.value=false;}
}
function showActionError(message){actionError.value=message;notify(message);}
async function perform(work,message,prompt,refresh=true,keepOnHide=false){
 if(busy.value||loading.value||error.value||!order.value||!requireAuth())return false;
 const ticket=session.capture(),number=orderNo.value,id=order.value.id,version=++operationVersion;
 const operationCurrent=()=>session.isCurrent(ticket)&&orderNo.value===number&&version===operationVersion;
 const isCurrent=()=>operationCurrent()&&detachedOperation!==version;
 operationActive=true;busy.value=true;actionError.value='';decisionPending=!!prompt;operationAllowsHide=keepOnHide;
 try{
  if(prompt){
   const accepted=await confirm(prompt.title,prompt.content);
   if(!isCurrent())return false;
   decisionPending=false;
   if(!accepted)return false;
  }
  if(!isCurrent())return false;
  await work({orderNo:number,orderId:id,isCurrent,allowExternalNavigation:()=>{if(isCurrent())operationAllowsHide=true;}});
  if(!isCurrent())return false;
  if(message)notify(message);
  if(refresh)await load();
  return isCurrent();
 }catch(e){
  if(isCurrent()&&!/^choose(?:Image|Media):fail(?:\s+|:)cancel(?:led)?$/i.test(String(e?.errMsg||'').trim())){
   showActionError(e.message||'操作未完成，请重试');
   // 状态冲突或响应丢失后重新读取服务端，避免继续显示旧付款、收货及评价入口。
   if(refresh)await load();
  }
  return false;
 }finally{
  if(operationCurrent()){
   if(detachedOperation===version){
    needsSync.value=true;
    if(visible){await load();if(operationCurrent()&&visible)needsSync.value=false;}
   }
   if(operationCurrent()){
    operationActive=false;busy.value=needsSync.value;decisionPending=false;operationAllowsHide=false;
   }
  }
 }
}
function contact(){
 if(!order.value)return;
 go('/pages/chat/index?userId='+(isBuyer.value?order.value.sellerId:order.value.buyerId)+'&name='+encodeURIComponent(isBuyer.value?order.value.sellerUsername:order.value.buyerUsername)+'&orderNo='+encodeURIComponent(orderNo.value));
}
async function pay(){
 if(busy.value||loading.value||error.value||!order.value||!isBuyer.value||order.value.status!=='PENDING_PAYMENT')return;
 if(!paymentAvailability.value?.available){showActionError(paymentAvailabilityError.value||paymentAvailability.value?.message||'支付服务尚不可用');return;}
 // #ifndef H5
 const webBase=import.meta.env.VITE_H5_PUBLIC_URL;
 if(!webBase){showActionError('请在浏览器打开校园集市，进入此订单后使用支付宝付款。');return;}
 const clipboardTicket=session.capture();
 uni.setClipboardData({data:webBase.replace(/\/$/,'')+'/#/pages/orders/detail?orderNo='+encodeURIComponent(orderNo.value),success:()=>{if(session.isCurrent(clipboardTicket))notify('订单链接已复制，请在浏览器打开后付款');}});return;
 // #endif
 if(deliveryMethod.value==='EXPRESS'&&(!receiverName.value.trim()||!receiverPhone.value.trim()||!receiverAddress.value.trim())){showActionError('请补充完整的收货信息');return;}
 const delivery={deliveryMethod:deliveryMethod.value,receiverName:receiverName.value.trim(),receiverPhone:receiverPhone.value.trim(),receiverAddress:receiverAddress.value.trim(),note:note.value.trim()};
 await perform(async context=>{
  const path='/orders/'+encodeURIComponent(context.orderNo);
  await request(path+'/delivery','POST',delivery);
  if(!context.isCurrent())return;
  const result=await request(path+'/pay','POST',{orderNo:context.orderNo,paymentMethod:'ALIPAY'});
  if(!context.isCurrent())return;
  if(!result.paymentUrl)throw new Error('支付渠道没有返回有效付款链接');
  paymentReturned.value=true;context.allowExternalNavigation();openAlipay(result.paymentUrl);
 });
}
async function checkPayment(){
 if(!isBuyer.value||order.value?.status!=='PENDING_PAYMENT')return;
 return perform(async context=>{
  const result=await request('/payment/status/'+encodeURIComponent(context.orderNo)+'/sync','POST');
  if(context.isCurrent())notify(result.message||'已查询，请查看最新订单状态');
 },null);
}
async function cancelOrder(){
 if(!isBuyer.value||order.value?.status!=='PENDING_PAYMENT')return;
 return perform(context=>request('/orders/'+encodeURIComponent(context.orderNo)+'/cancel','POST'),'订单已取消',
  {title:'取消订单',content:'如已发起付款，会先向支付宝核对并关闭未付款交易，再释放商品。确认取消？'});
}
async function ship(){
 if(busy.value||loading.value||error.value||!order.value||isBuyer.value||order.value.status!=='PAID'||order.value.deliveryMethod!=='EXPRESS')return;
 if(order.value.completionBlocked){showActionError('订单存在未决纠纷或退款，暂不能发货，请先查看处理进展。');return;}
 if(!trackingNumber.value.trim()){showActionError('请填写真实物流单号');return;}
 if(trackingNumber.value.trim().length>50){showActionError('物流单号不能超过 50 字');return;}
 const company=companies[companyIndex.value];
 if(!company){showActionError('请选择快递公司');return;}
 const body={trackingNumber:trackingNumber.value.trim(),company:company.value};
 await perform(context=>request('/orders/'+encodeURIComponent(context.orderNo)+'/ship','POST',body),'已提交发货信息');
}
async function virtualDeliver(){
 if(busy.value||loading.value||error.value||!order.value||isBuyer.value||order.value.deliveryMethod!=='VIRTUAL'||order.value.status!=='PAID'||!virtualDeliveryNote.value.trim())return;
 if(order.value.completionBlocked){showActionError('订单存在未决纠纷或退款，暂不能提交交付。');return;}
 return perform(context=>request('/orders/'+encodeURIComponent(context.orderNo)+'/virtual-delivery','POST',{deliveryNote:virtualDeliveryNote.value.trim()}),'已提交交付说明');
}
async function receive(){
 if(!order.value||!canConfirmOnline(order.value,isBuyer.value))return;
 return perform(context=>request('/orders/'+encodeURIComponent(context.orderNo)+'/confirm-receipt','POST'),'收货已确认',
  {title:'确认收货',content:'确认已收到商品且核验无误？'});
}
async function review(){
 if(!order.value||busy.value||loading.value||error.value||!canReviewReservation(order.value))return;
 reviewError.value='';
 const score=Number(rating.value),content=reviewContent.value.trim();
 const reject=message=>{reviewError.value=message;showActionError(message);};
 if(!Number.isInteger(score)||score<1||score>5){reject('请选择 1 至 5 星的整数评分');return;}
 if(!content){reject('请填写评价内容');return;}
 if(content.length>500){reject('评价内容不能超过 500 字');return;}
 const ticket=session.capture(),number=orderNo.value,attempt=++reviewAttempt;
 const current=()=>session.isCurrent(ticket)&&orderNo.value===number&&attempt===reviewAttempt;
 reviewSubmitting.value=true;
 try{
  const success=await perform(context=>{
   if(!canReviewReservation(order.value))throw Error('评价窗口已结束或状态已变化，请查看最新订单');
   return request('/reviews','POST',{orderId:context.orderId,rating:score,content,isAnonymous:false});
  },'评价已提交',{title:'提交 '+score+' 星评价',content:'评价提交后不支持修改。双方互评或评价期结束后公开，确认提交吗？'});
  if(!current())return;
  if(success){reviewContent.value='';reviewError.value='';}
  else if(actionError.value)reviewError.value=actionError.value;
 }finally{if(current())reviewSubmitting.value=false;}
}
async function addEvidence(){
 if(evidence.value.length>=6)return;
 return perform(async context=>{
  const urls=await uploadImages('general',6-evidence.value.length);
  if(context.isCurrent())evidence.value.push(...urls);
 },null,null,false,true);
}
async function refund(){
 if(!canApplyRefund.value){showActionError('已有退款申请，请查看售后进度');return;}
 if(busy.value||loading.value||error.value||!order.value||!isBuyer.value||!['PAID','SHIPPED','DELIVERED','COMPLETED','REVIEWED'].includes(order.value.status))return;
 const reason=refundReason.value.trim(),images=[...evidence.value];
 if(!reason){showActionError('请填写退款原因');return;}
 if(reason.length>255){showActionError('退款原因不能超过 255 字');return;}
 const success=await perform(context=>request('/orders/'+encodeURIComponent(context.orderNo)+'/refunds'+query({reason}),'POST',{images,note:reason}),'退款申请已提交');
 if(success){refundOpen.value=false;dismissEditor(['refundReason']);refundReason.value='';evidence.value=[];}
}
onLoad(options=>{
 const number=options.orderNo||options.out_trade_no||'';
 if(number!==orderNo.value){session.invalidate();loadVersion++;clearSnapshot();}
 orderNo.value=number;
 paymentReturned.value=options.paymentReturn==='1';
});
watch(()=>pageAccount(auth),()=>{
 session.invalidate();loadVersion++;clearSnapshot();
 if(visible&&auth.accessToken)void load();
},{flush:'sync'});
onShow(async()=>{
 visible=true;
 if(busy.value){
  if(needsSync.value&&!operationActive){
   const ticket=session.capture(),number=orderNo.value;
   await load();
   if(visible&&session.isCurrent(ticket)&&orderNo.value===number){needsSync.value=false;busy.value=false;}
  }
  return;
 }
 await load();
 if(visible&&paymentReturned.value&&isBuyer.value&&order.value?.status==='PENDING_PAYMENT'&&order.value.paymentMethod==='ALIPAY'){
  paymentReturned.value=false;
  await checkPayment();
 }
});
onHide(()=>{
 visible=false;editingField.value='';loadVersion++;logisticsVersion++;loading.value=false;logisticsLoading.value=false;
 // 原生图片选择器可暂时隐藏页面；尚未提交的旧确认及支付后续步骤必须失效。
 if(decisionPending){
  operationVersion++;reviewAttempt++;decisionPending=false;operationAllowsHide=false;operationActive=false;busy.value=false;reviewSubmitting.value=false;
 }else if(busy.value&&!operationAllowsHide&&operationActive){
  // 已发送的写入仍在途，保留锁到返回并真实查单；支付后续步骤仍由isCurrent阻止。
  detachedOperation=operationVersion;needsSync.value=true;
 }
});
onBeforeUnmount(()=>{session.invalidate();loadVersion++;logisticsVersion++;operationVersion++;reviewAttempt++;decisionPending=false;operationAllowsHide=false;operationActive=false;needsSync.value=false;loading.value=false;logisticsLoading.value=false;reviewSubmitting.value=false;busy.value=false;});

</script>
<style scoped>
.purchase-page{box-sizing:border-box;max-width:760px;padding:0 12px 28px;background:var(--brand-canvas);color:var(--brand-ink)}
.purchase-page.has-action-bar{padding-bottom:calc(110px + env(safe-area-inset-bottom))}
.order-state{padding:6px 16px 16px;margin:0 -12px 12px;background:var(--brand-paper);}
.state-topline{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:14px;color:var(--brand-muted)}
.purchase-page .quiet-button{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:44px;padding:7px 0 7px 8px;background:transparent;border-radius:0;font-size:14px;color:var(--brand-muted);font-weight:400;white-space:nowrap}
.purchase-page .refresh-button{padding-right:0}
.state-title{display:flex;align-items:center;gap:9px;margin-top:4px;font-size:22px;font-weight:650;line-height:1.3;color:var(--brand-ink);}
.state-guidance{display:block;margin-top:7px;font-size:14px;line-height:1.65;color:var(--brand-muted);}
.payment-deadline{display:flex;align-items:center;gap:5px;margin-top:10px;color:var(--brand-accent-ink);font-size:14px}
.trade-progress{display:flex;justify-content:space-between;margin-top:15px;}
.progress-item{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;flex:1;font-size:14px;color:var(--brand-muted)}
.progress-line{position:absolute;left:-50%;right:50%;top:10px;height:1px;background:var(--brand-fill)}
.progress-item:first-child .progress-line{display:none}
.progress-dot{position:relative;display:flex;align-items:center;justify-content:center;width:19px;height:19px;border-radius:50%;background:var(--brand-fill);font-size:14px;font-weight:600;color:var(--brand-muted);}
.progress-item.done{color:var(--brand-muted)}.progress-item.done .progress-line{background:var(--brand-accent-soft);color:var(--brand-accent-ink)}
.progress-item.done .progress-dot{background:var(--brand-accent-soft);color:var(--brand-accent-ink)}.progress-item.current{color:var(--brand-ink);font-weight:600}.progress-item.current .progress-dot{background:var(--brand-accent);color:var(--brand-paper)}
.order-card{padding:14px;margin-bottom:8px;border-radius:6px;background:var(--brand-paper);border:0;overflow:hidden;}
.action-error{display:flex;align-items:flex-start;gap:7px;margin:12px 0;padding:12px;border-radius:8px;background:var(--brand-fill);color:var(--brand-danger);font-size:14px;line-height:1.6}
.action-error text{flex:1;min-width:0;overflow-wrap:anywhere}
.party-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:-6px;margin-bottom:9px}
.party-name{display:flex;align-items:center;gap:6px;min-width:0;font-size:14px;font-weight:600}.party-name>text:first-of-type{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.purchase-page .contact-button{display:flex;align-items:center;justify-content:center;flex-shrink:0;gap:5px;min-height:44px;padding:7px 0 7px 9px;border-radius:0;background:transparent;color:var(--brand-muted);font-size:14px;font-weight:400}
.purchase-page .product-link{display:flex;align-items:flex-start;gap:12px;width:100%;padding:0;min-height:90px;border-radius:0;background:transparent;text-align:left}
.goods-image{width:90px;height:90px;flex-shrink:0;border-radius:8px;background:var(--brand-fill)}.image-placeholder{display:flex;align-items:center;justify-content:center}
.goods-copy{flex:1;min-width:0}.goods-title{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:15px;font-weight:600;line-height:21px;word-break:break-word}.goods-method{display:block;margin-top:6px;font-size:14px;color:var(--brand-muted);font-weight:400}
.goods-arrow{align-self:center} .goods-price{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:flex-end;gap:6px;margin-top:8px;font-size:14px;font-weight:400;color:var(--brand-muted)}.goods-price>view{max-width:100%;overflow-wrap:anywhere;font-size:23px;font-weight:750;color:var(--brand-ink);line-height:1.2;font-variant-numeric:tabular-nums}.goods-price>view>text{font-size:14px}
.section-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px;min-height:24px}
.section-title{display:flex;align-items:center;gap:7px;font-size:14px;font-weight:600;color:var(--brand-ink);}.section-caption{font-size:14px;color:var(--brand-muted);white-space:nowrap;}
.field-label{display:flex;align-items:baseline;gap:7px;font-size:14px;font-weight:500;color:var(--brand-muted);margin:14px 0 7px}.form-field:first-child .field-label{margin-top:0}.optional{font-size:14px;font-weight:400;color:var(--brand-muted)}
.edit-fields :deep(.uni-easyinput__content){min-height:44px}
.edit-fields :deep(.uni-easyinput__content-input),.edit-fields :deep(.uni-easyinput__content-textarea){background:transparent;font-size:14px}
.edit-fields :deep(.uni-easyinput__placeholder-class){color:var(--brand-muted);font-size:14px}
.payment-card .section-heading{margin-bottom:8px}.sandbox-badge{padding:3px 7px;border-radius:5px;background:var(--brand-fill);color:var(--brand-muted);font-size:14px}
.payment-availability{display:block;color:var(--brand-muted);font-size:14px;line-height:1.6}
.sandbox-payment-help{display:flex;flex-direction:column;gap:7px;padding:12px;margin-top:11px;background:var(--brand-fill);border-radius:8px;color:var(--brand-accent-ink);font-size:14px;line-height:1.65}.sandbox-payment-title{font-weight:600;color:var(--brand-accent-ink)}
.purchase-page .query-payment-button{display:flex;align-items:center;justify-content:center;gap:7px;width:100%;min-height:44px;margin-top:12px;padding:10px;border:1px solid var(--brand-line);border-radius:8px;background:var(--brand-paper);font-size:14px;color:var(--brand-ink)}
.cancel-row{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:14px;color:var(--brand-muted);margin:7px 0 -5px}
.saved-address{padding:0 0 3px}.address-person{overflow-wrap:anywhere;display:flex;align-items:center;flex-wrap:wrap;gap:10px;font-size:14px;font-weight:600}.address-person text:last-child{font-size:14px;color:var(--brand-muted);font-weight:400}.address-detail{display:block;margin-top:8px;font-size:14px;color:var(--brand-muted);line-height:1.6;overflow-wrap:anywhere}
.buyer-note{display:flex;gap:10px;padding-top:12px;margin-top:10px;border-top:1px solid var(--brand-line);font-size:14px;line-height:1.6;color:var(--brand-muted)}.buyer-note text:first-child{flex-shrink:0;color:var(--brand-muted)}.buyer-note text:last-child{overflow-wrap:anywhere;white-space:pre-wrap;min-width:0}
.form-divider{height:1px;background:var(--brand-fill);margin:17px 0}.company-picker{display:flex;align-items:center;justify-content:space-between;min-height:44px;padding:10px 12px;box-sizing:border-box;border:1px solid var(--brand-line);border-radius:var(--field-radius);font-size:14px;color:var(--brand-muted)}
.purchase-page .main-button{display:flex;align-items:center;justify-content:center;gap:5px;min-height:44px;padding:11px 17px;border:0;border-radius:8px;background:var(--brand-accent);color:var(--brand-paper);font-size:14px;font-weight:650}
.purchase-page .full-button{width:100%;margin-top:17px}
.inline-notice{margin-top:12px;padding:11px 12px;border-radius:8px;background:var(--brand-fill);color:var(--brand-muted);font-size:14px;line-height:1.7;overflow-wrap:anywhere}
.section-note{display:block;font-size:14px;color:var(--brand-muted);line-height:1.7}
.published-review{padding-top:14px;margin-top:15px;border-top:1px solid var(--brand-line)}.published-review-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:14px;color:var(--brand-muted)}.review-content{display:block;margin-top:8px;font-size:14px;color:var(--brand-muted);line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.credit-card .section-heading{margin-top:-7px;margin-bottom:7px}.credit-message{font-size:14px;color:var(--brand-muted);line-height:1.7}.credit-date{display:block;margin-top:9px;font-size:14px;color:var(--brand-accent-ink)}.credit-rule{display:block;margin-top:9px;color:var(--brand-muted);font-size:14px;line-height:1.65}
.purchase-page .service-link{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:63px;padding:11px 0;background:transparent;border-radius:0;text-align:left;font-size:14px;font-weight:500;color:var(--brand-ink)}.service-link>view:first-child{min-width:0;flex:1}.service-note{display:block;margin-top:4px;font-size:14px;font-weight:400;line-height:1.5;color:var(--brand-muted)}.service-action{display:flex;align-items:center;gap:4px;flex-shrink:0;font-size:14px;font-weight:400;color:var(--brand-muted)}.service-card .section-heading{margin-bottom:1px}.purchase-page .refund-toggle{border-top:1px solid var(--brand-line)}
.refund-form{padding-top:2px}.input-count{display:block;margin-top:5px;text-align:right;font-size:14px;color:var(--brand-muted)}.evidence-grid{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0}.evidence-item{width:80px}.evidence-image{display:block;width:80px;height:80px;border-radius:8px;overflow:hidden}
.purchase-page .remove-evidence{display:flex;align-items:center;justify-content:center;gap:3px;width:100%;min-height:44px;margin-top:4px;padding:6px 4px;background:var(--brand-canvas);color:var(--brand-accent-ink);font-size:14px;border-radius:8px}
.refund-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:15px}.refund-actions>button{flex:1 1 110px;min-width:0}
.purchase-page .outline-button{display:flex;align-items:center;justify-content:center;gap:5px;min-height:44px;padding:10px 12px;border:1px solid var(--brand-line);border-radius:8px;background:var(--brand-paper);font-size:14px;color:var(--brand-muted)}
.order-meta{padding:0 15px}.order-meta :deep(.uni-collapse-item__title-box){padding:0!important;height:53px!important}.order-meta :deep(.uni-collapse-item__title-text){font-size:14px!important;color:var(--brand-muted)!important;font-weight:500}.order-meta :deep(.uni-collapse-item__title-arrow){margin-right:0!important}.order-meta :deep(.uni-collapse-item__wrap-content){border-bottom:0!important}.order-meta-content{padding:0 0 13px}.meta-row{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-top:9px;font-size:14px;line-height:1.6;color:var(--brand-muted)}.meta-row>text:first-child{flex-shrink:0;color:var(--brand-muted)}.meta-row>text:last-child{text-align:right;overflow-wrap:anywhere;min-width:0}
.assistant-card{padding:0 14px;}
.order-action-bar{position:fixed;bottom:var(--window-bottom,0px);left:0;right:0;z-index:20;padding:10px 14px calc(10px + env(safe-area-inset-bottom));border-top:1px solid var(--brand-line);background:var(--brand-paper)}.action-bar-inner{display:flex;align-items:center;justify-content:space-between;gap:14px;max-width:716px;margin:0 auto}.footer-amount{flex:1;min-width:0}.footer-amount>text{font-size:14px;color:var(--brand-muted)}.footer-amount>view{overflow-wrap:anywhere;word-break:break-all;font-size:clamp(18px,5vw,25px);font-weight:750;line-height:1.3;color:var(--brand-ink);font-variant-numeric:tabular-nums}.footer-amount>view>text{font-size:14px;margin-right:1px}.purchase-page .footer-primary{flex:0 1 170px;max-width:290px;min-width:0;min-height:44px;white-space:nowrap;border-radius:4px;}
.logistics-card .section-heading{margin-top:-7px;margin-bottom:7px}.logistics-summary{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.logistics-summary>view{flex:1;min-width:0}.carrier-name{font-size:14px;font-weight:600;color:var(--brand-muted)}.tracking-number{display:block;margin-top:5px;font-size:14px;color:var(--brand-muted);overflow-wrap:anywhere}.tracking-status{flex-shrink:0;padding:3px 7px;border-radius:5px;background:var(--brand-canvas);color:var(--brand-muted);font-size:14px}.tracking-message{display:block;margin-top:11px;color:var(--brand-muted);font-size:14px;line-height:1.65}.tracking-unavailable{padding:10px 11px;border-radius:8px;background:var(--brand-fill);color:var(--brand-accent-ink)}.tracking-facts{display:flex;flex-direction:column;gap:5px;margin-top:10px;font-size:14px;color:var(--brand-muted)}.logistics-error{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:14px;color:var(--brand-danger)}.logistics-error>text{flex:1;min-width:0;overflow-wrap:anywhere}.no-tracks{display:block;margin-top:11px;font-size:14px;color:var(--brand-muted)}.logistics-card :deep(.uni-collapse-item__title-box){height:44px!important;padding:0!important}.logistics-card :deep(.uni-collapse-item__title-text){font-size:14px!important;color:var(--brand-muted)!important}.logistics-card :deep(.uni-collapse-item__title-arrow){margin-right:0!important}.tracking-list{padding:3px 0 0 6px}.tracking-record{position:relative;display:flex;gap:14px;padding:0 0 17px 0}.tracking-record:not(:last-child)::before{position:absolute;content:'';left:3px;top:8px;bottom:0;width:1px;background:var(--brand-fill)}.tracking-point{position:relative;width:7px;height:7px;flex-shrink:0;margin-top:7px;border-radius:50%;background:var(--brand-fill)}.tracking-record:first-child .tracking-point{background:var(--brand-accent);color:var(--brand-paper)}.tracking-description{display:block;font-size:14px;line-height:1.7;color:var(--brand-muted);overflow-wrap:anywhere}.tracking-location,.tracking-time{display:block;margin-top:3px;font-size:14px;color:var(--brand-muted)}
@media(min-width:600px){.address-fields{display:grid;grid-template-columns:1fr 1fr;gap:16px}.address-fields .field-label{margin-top:0}}
@media(min-width:768px){.purchase-page{padding:18px 22px 36px}.purchase-page.has-action-bar{padding-bottom:calc(112px + env(safe-area-inset-bottom))}.order-state{margin:0 0 14px;padding:6px 16px 16px;border-radius:8px;background:var(--brand-paper);}.state-title{font-size:22px;font-weight:650;}.order-card{padding:14px;margin-bottom:8px;border-radius:6px;}.goods-image{width:104px;height:104px}.goods-title{font-size:16px;line-height:23px}.goods-price{margin-top:12px}.order-meta{padding:0 21px}.assistant-card{padding:0 14px;}.section-heading{margin-bottom:14px}}
@media(max-width:360px){.purchase-page{padding:0 10px 26px}.purchase-page.has-action-bar{padding-bottom:calc(110px + env(safe-area-inset-bottom))}.order-state{margin:0 -10px 10px;padding:6px 16px 16px;background:var(--brand-paper);}.order-card{padding:14px;margin-bottom:8px;border-radius:6px;}.state-title{font-size:22px;font-weight:650;}.goods-image{width:78px;height:78px}.purchase-page .product-link{gap:10px}.goods-title{font-size:14px;line-height:20px}.goods-arrow{display:none}.goods-price{gap:4px}.goods-price>view{font-size:21px}.party-name{gap:4px;font-size:14px}.purchase-page .contact-button{gap:3px}.section-heading{gap:6px}.section-title{font-size:14px;font-weight:600;}.purchase-page .footer-primary{flex-basis:150px;min-width:0;font-size:14px;padding-left:10px;padding-right:10px;border-radius:4px;min-height:44px;}.order-action-bar{padding-left:12px;padding-right:12px}.order-meta,.assistant-card{padding:0 13px}.refund-actions{gap:8px}}
.virtual-delivery-card{background:linear-gradient(135deg,var(--brand-canvas),var(--brand-paper));border-color:var(--brand-line)}.virtual-delivery-note{display:flex;flex-direction:column;gap:6px;margin-top:12px;padding:12px;background:var(--brand-fill);border-radius:10px;color:var(--brand-muted);font-size:14px;line-height:1.6}.virtual-seller-form{display:flex;flex-direction:column;gap:8px;margin-top:14px}.virtual-seller-form .full-button{margin-top:4px}.virtual-choice{display:flex;flex-direction:column;gap:8px;padding:12px;background:var(--brand-fill);border-radius:10px;color:var(--brand-accent-ink);font-size:14px;line-height:1.6}.virtual-choice-title{font-size:14px;font-weight:650;color:var(--brand-accent-ink)}
.sandbox-payment-title{font-size:15px}.payment-help-details{padding:10px 0;font-size:15px;line-height:1.7}</style>

