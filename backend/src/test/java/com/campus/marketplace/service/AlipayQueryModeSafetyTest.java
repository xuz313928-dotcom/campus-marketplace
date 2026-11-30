package com.campus.marketplace.service;

import com.alipay.api.*;
import com.alipay.api.domain.*;
import com.alipay.api.request.*;
import com.alipay.api.response.*;
import com.campus.marketplace.common.config.AlipayConfig;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.service.impl.AlipayPaymentService;
import org.junit.jupiter.api.*;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;
import java.math.BigDecimal;
import java.time.*;
import java.time.format.DateTimeFormatter;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class AlipayQueryModeSafetyTest {
    AlipayClient client=mock(AlipayClient.class);
    AlipayConfig config=new AlipayConfig();
    AlipayPaymentService service=new AlipayPaymentService(client,config);
    Clock clock=Clock.fixed(Instant.parse("2026-10-26T04:00:00Z"),ZoneId.of("Asia/Shanghai"));
    Order order;
    @BeforeEach void setup(){
        config.setAppId("test-app");config.setSellerId("test-seller");config.setPrivateKey("test-private");config.setAlipayPublicKey("test-public");
        config.setGatewayUrl("https://openapi-sandbox.dl.alipaydev.com/gateway.do");config.setNotifyUrl("http://localhost:8200/api/payment/alipay/notify");config.setReturnUrl("http://localhost:8220/");config.setSandboxQueryOnly(true);
        ReflectionTestUtils.setField(service,"clock",clock);
        order=Order.builder().orderNo("O1").actualAmount(new BigDecimal("12.34")).paymentMethod("ALIPAY").build();order.setCreatedAt(LocalDateTime.now(clock).minusMinutes(5));
    }
    AlipayTradeQueryResponse trade(String status){var r=new AlipayTradeQueryResponse();r.setCode("10000");r.setOutTradeNo("O1");r.setTradeNo("T1");r.setTotalAmount("12.34");r.setTradeStatus(status);return r;}
    AlipayTradeQueryResponse missing(){var r=new AlipayTradeQueryResponse();r.setCode("40004");r.setSubCode("ACQ.TRADE_NOT_EXIST");return r;}
    @Test void queryOnlyCreatesRealSignedFormWithoutNotifyAndKeepsOriginalDeadlineOnRetry() throws Exception {
        var r=new AlipayTradePagePayResponse();r.setCode("10000");r.setBody("<form></form>");when(client.pageExecute(any(AlipayTradePagePayRequest.class))).thenReturn(r);
        assertThat(service.availability()).containsEntry("available",true).containsEntry("resultMode","QUERY");
        assertThat(service.createPayment(order).expireSeconds()).isEqualTo(1500);
        ReflectionTestUtils.setField(service,"clock",Clock.offset(clock,Duration.ofMinutes(1)));
        assertThat(service.createPayment(order).expireSeconds()).isEqualTo(1440);
        var cap=ArgumentCaptor.forClass(AlipayTradePagePayRequest.class);verify(client,times(2)).pageExecute(cap.capture());
        for(var req:cap.getAllValues()) {assertThat(req.getNotifyUrl()).isNull();var model=(AlipayTradePagePayModel)req.getBizModel();assertThat(model.getTimeExpire()).isEqualTo("2026-10-26 12:25:00");assertThat(model.getTimeoutExpress()).isNull();}
    }
    @Test void callbackModeStillRequiresPublicCallbackAndProductionGatewayNeverAllowed(){
        config.setSandboxQueryOnly(false);assertThat(service.availability()).containsEntry("available",false);
        config.setSandboxQueryOnly(true);config.setGatewayUrl("https://openapi.alipay.com/gateway.do");assertThat(service.availability()).containsEntry("available",false);verifyNoInteractions(client);
    }
    @Test void expiredOrNearlyExpiredOrderCannotGenerateFreshPaymentWindow(){
        order.setCreatedAt(LocalDateTime.now(clock).minusMinutes(31));assertThatThrownBy(()->service.createPayment(order)).isInstanceOf(BusinessException.class);
        order.setCreatedAt(LocalDateTime.now(clock).minusMinutes(29).minusSeconds(30));assertThatThrownBy(()->service.createPayment(order)).isInstanceOf(BusinessException.class);verifyNoInteractions(client);
    }
    @Test void liveUnsubmittedFormCannotBeCancelledBeforeItsAbsoluteExpiry() throws Exception {
        when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(missing());
        assertThatThrownBy(()->service.requireUnpaidBeforeCancellation(order)).isInstanceOf(BusinessException.class).hasMessageContaining("付款期限");
        order.setCreatedAt(LocalDateTime.now(clock).minusMinutes(32));assertThatCode(()->service.requireUnpaidBeforeCancellation(order)).doesNotThrowAnyException();verify(client,never()).execute(any(AlipayTradeCloseRequest.class));
    }
    @Test void waitingTradeMustBeClosedBeforeLocalCancellation() throws Exception {
        when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(trade("WAIT_BUYER_PAY"));
        var r=new AlipayTradeCloseResponse();r.setCode("10000");r.setOutTradeNo("O1");r.setTradeNo("T1");when(client.execute(any(AlipayTradeCloseRequest.class))).thenReturn(r);
        service.requireUnpaidBeforeCancellation(order);var cap=ArgumentCaptor.forClass(AlipayTradeCloseRequest.class);verify(client).execute(cap.capture());assertThat(((AlipayTradeCloseModel)cap.getValue().getBizModel()).getOutTradeNo()).isEqualTo("O1");
    }
    @Test void paidTradeCannotBeCancelledEvenAfterLocalTimeout() throws Exception {
        order.setCreatedAt(LocalDateTime.now(clock).minusHours(1));when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(trade("TRADE_SUCCESS"));
        assertThatThrownBy(()->service.requireUnpaidBeforeCancellation(order)).isInstanceOf(BusinessException.class).hasMessageContaining("已付款");verify(client,never()).execute(any(AlipayTradeCloseRequest.class));
    }
    @Test void amountMismatchCannotCloseAnotherPayment() throws Exception {
        var r=trade("WAIT_BUYER_PAY");r.setTotalAmount("99.00");when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(r);
        assertThatThrownBy(()->service.requireUnpaidBeforeCancellation(order)).isInstanceOf(BusinessException.class);verify(client,never()).execute(any(AlipayTradeCloseRequest.class));
    }
    @Test void unknownCloseResultOrConcurrentPaymentNeverAllowsLocalCancellation() throws Exception {
        when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(trade("WAIT_BUYER_PAY"));
        for(String code:new String[]{"ACQ.TRADE_HAS_SUCCESS","ACQ.SYSTEM_ERROR","ACQ.TRADE_NOT_EXIST"}) {var r=new AlipayTradeCloseResponse();r.setCode("40004");r.setSubCode(code);when(client.execute(any(AlipayTradeCloseRequest.class))).thenReturn(r);assertThatThrownBy(()->service.requireUnpaidBeforeCancellation(order)).isInstanceOf(BusinessException.class);}
        var r=new AlipayTradeCloseResponse();r.setCode("10000");r.setOutTradeNo("OTHER");r.setTradeNo("T1");when(client.execute(any(AlipayTradeCloseRequest.class))).thenReturn(r);assertThatThrownBy(()->service.requireUnpaidBeforeCancellation(order)).isInstanceOf(BusinessException.class);
    }
    @Test void closedTradeNeedsNoSecondClose() throws Exception {when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(trade("TRADE_CLOSED"));service.requireUnpaidBeforeCancellation(order);verify(client,never()).execute(any(AlipayTradeCloseRequest.class));}
    @Test void queryFailureCannotBeTreatedAsUnpaid() throws Exception {when(client.execute(any(AlipayTradeQueryRequest.class))).thenThrow(new AlipayApiException("test timeout"));assertThatThrownBy(()->service.requireUnpaidBeforeCancellation(order)).isInstanceOf(BusinessException.class);verify(client,never()).execute(any(AlipayTradeCloseRequest.class));}
}