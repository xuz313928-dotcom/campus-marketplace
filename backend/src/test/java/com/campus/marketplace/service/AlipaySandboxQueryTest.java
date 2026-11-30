package com.campus.marketplace.service;

import com.alipay.api.*;
import com.alipay.api.domain.AlipayTradeQueryModel;
import com.alipay.api.request.AlipayTradeQueryRequest;
import com.alipay.api.response.AlipayTradeQueryResponse;
import com.campus.marketplace.common.config.AlipayConfig;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.service.impl.AlipayPaymentService;
import org.junit.jupiter.api.*;
import org.mockito.ArgumentCaptor;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class AlipaySandboxQueryTest {
    AlipayClient client=mock(AlipayClient.class);
    AlipayConfig config=new AlipayConfig();
    AlipayPaymentService service=new AlipayPaymentService(client,config);
    @BeforeEach void setup(){
        config.setAppId("test-app");config.setSellerId("test-seller");
        config.setPrivateKey("test-private");config.setAlipayPublicKey("test-public");
        config.setGatewayUrl("https://openapi-sandbox.dl.alipaydev.com/gateway.do");
        config.setNotifyUrl("http://localhost:8200/api/payment/alipay/notify");
    }
    AlipayTradeQueryResponse response(String status){
        var r=new AlipayTradeQueryResponse();r.setCode("10000");r.setOutTradeNo("ORDER-1");
        r.setTradeNo("TRADE-1");r.setTradeStatus(status);r.setTotalAmount("12.34");return r;
    }
    @Test void queryUsesSignedSdkResponseAndWorksWithoutPublicCallback() throws Exception {
        when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(response("TRADE_SUCCESS"));
        var result=service.queryPayment("ORDER-1");
        assertThat(result.paid()).isTrue();assertThat(result.totalAmount()).isEqualByComparingTo("12.34");
        var captor=ArgumentCaptor.forClass(AlipayTradeQueryRequest.class);verify(client).execute(captor.capture());
        assertThat(((AlipayTradeQueryModel)captor.getValue().getBizModel()).getOutTradeNo()).isEqualTo("ORDER-1");
        assertThat(service.availability()).containsEntry("available",false);
    }
    @Test void missingTradeIsPendingNotPaid() throws Exception {
        var r=new AlipayTradeQueryResponse();r.setCode("40004");r.setSubCode("ACQ.TRADE_NOT_EXIST");
        when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(r);
        var result=service.queryPayment("ORDER-1");assertThat(result.paid()).isFalse();assertThat(result.tradeStatus()).isEqualTo("NOT_FOUND");
    }
    @Test void closedOrWaitingTradeNeverBecomesPaid() throws Exception {
        for(String status:new String[]{"TRADE_CLOSED","WAIT_BUYER_PAY"}){
            when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(response(status));
            assertThat(service.queryPayment("ORDER-1").paid()).isFalse();
        }
    }
    @Test void finishedTradeIsPaid() throws Exception {
        when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(response("TRADE_FINISHED"));
        assertThat(service.queryPayment("ORDER-1").paid()).isTrue();
    }
    @Test void mismatchedOrderMissingTradeInvalidAmountOrUnknownStatusIsRejected() throws Exception {
        for(int i=0;i<5;i++){
            var r=response("TRADE_SUCCESS");
            switch(i){case 0->r.setOutTradeNo("OTHER");case 1->r.setTradeNo("");case 2->r.setTotalAmount("bad");case 3->r.setTotalAmount("0");case 4->r.setTradeStatus("UNKNOWN");}
            when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(r);
            assertThatThrownBy(()->service.queryPayment("ORDER-1")).isInstanceOf(BusinessException.class);
        }
    }
    @Test void queryFailureOrSdkSignatureErrorNeverMeansUnpaid() throws Exception {
        var r=new AlipayTradeQueryResponse();r.setCode("40004");r.setSubCode("ACQ.SYSTEM_ERROR");
        when(client.execute(any(AlipayTradeQueryRequest.class))).thenReturn(r);
        assertThatThrownBy(()->service.queryPayment("ORDER-1")).isInstanceOf(BusinessException.class).hasMessageContaining("未能确认");
        when(client.execute(any(AlipayTradeQueryRequest.class))).thenThrow(new AlipayApiException("invalid signature"));
        assertThatThrownBy(()->service.queryPayment("ORDER-1")).isInstanceOf(BusinessException.class).hasMessageContaining("未能确认");
    }
    @Test void incompleteConfigOrProductionGatewayCannotCallChannel(){
        config.setSellerId("");assertThatThrownBy(()->service.queryPayment("ORDER-1")).isInstanceOf(BusinessException.class);
        config.setSellerId("test");config.setGatewayUrl("https://openapi.alipay.com/gateway.do");
        assertThatThrownBy(()->service.queryPayment("ORDER-1")).isInstanceOf(BusinessException.class);verifyNoInteractions(client);
    }
    @Test void paymentReturnTargetsThisOrderAndDiscardsOldReturnQuery() throws Exception {
        config.setNotifyUrl("https://notify.example.com/api/payment/alipay/notify");
        config.setReturnUrl("http://localhost:8220/?old=1#/pages/orders/index");
        var response = new com.alipay.api.response.AlipayTradePagePayResponse();response.setCode("10000");response.setBody("<form></form>");
        when(client.pageExecute(any(com.alipay.api.request.AlipayTradePagePayRequest.class))).thenReturn(response);
        service.createPayment(paymentOrder("A&B"));
        var captor=ArgumentCaptor.forClass(com.alipay.api.request.AlipayTradePagePayRequest.class);verify(client).pageExecute(captor.capture());
        assertThat(captor.getValue().getReturnUrl()).isEqualTo("http://localhost:8220/#/pages/orders/detail?orderNo=A%26B&paymentReturn=1");
    }
    @Test void invalidReturnAddressCannotCreatePayment() {
        config.setNotifyUrl("https://notify.example.com/api/payment/alipay/notify");config.setReturnUrl("javascript:alert(1)");
        assertThatThrownBy(()->service.createPayment(paymentOrder("O1")))
                .isInstanceOf(BusinessException.class).hasMessageContaining("返回地址");verifyNoInteractions(client);
    }
    com.campus.marketplace.common.entity.Order paymentOrder(String no) {
        var order=com.campus.marketplace.common.entity.Order.builder().orderNo(no).actualAmount(java.math.BigDecimal.ONE).build();
        order.setCreatedAt(java.time.LocalDateTime.now());return order;
    }
}
