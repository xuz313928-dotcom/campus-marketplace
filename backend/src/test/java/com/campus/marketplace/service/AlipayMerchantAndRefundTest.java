package com.campus.marketplace.service;

import com.alipay.api.AlipayClient;
import com.alipay.api.domain.AlipayTradeRefundModel;
import com.alipay.api.request.AlipayTradeRefundRequest;
import com.alipay.api.response.AlipayTradeRefundResponse;
import com.campus.marketplace.common.config.AlipayConfig;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.service.impl.AlipayPaymentService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import java.math.BigDecimal;
import java.util.Map;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class AlipayMerchantAndRefundTest {
    AlipayClient client = mock(AlipayClient.class);
    AlipayConfig config = new AlipayConfig();
    AlipayPaymentService service = new AlipayPaymentService(client, config);
    void configure() {
        config.setNotifyUrl("https://notify.example.com/api/payment/alipay/notify");
        config.setAppId("APP"); config.setSellerId("SELLER"); config.setPrivateKey("test-only-key");
        config.setAlipayPublicKey("test-only-public-key"); config.setGatewayUrl("https://openapi-sandbox.dl.alipaydev.com/gateway.do");
    }
    @Test void applicationAndSellerMustBothMatch() {
        configure(); assertThat(service.matchesMerchant(Map.of("app_id", "APP", "seller_id", "SELLER"))).isTrue();
        assertThat(service.matchesMerchant(Map.of("app_id", "OTHER", "seller_id", "SELLER"))).isFalse();
        assertThat(service.matchesMerchant(Map.of("app_id", "APP", "seller_id", "OTHER"))).isFalse();
        config.setSellerId(null); assertThat(service.matchesMerchant(Map.of("app_id", "APP", "seller_id", "SELLER"))).isFalse();
    }
    @Test void everyRetryUsesTheSameProviderRefundRequestNumber() throws Exception {
        configure(); var response = new AlipayTradeRefundResponse(); response.setCode("10000");
        when(client.execute(any(AlipayTradeRefundRequest.class))).thenReturn(response);
        var order=Order.builder().orderNo("O1").build();
        assertThat(service.refund(order, new BigDecimal("12.34"), "R1")).isTrue();
        assertThat(service.refund(order, new BigDecimal("12.34"), "R1")).isTrue();
        var captor=ArgumentCaptor.forClass(AlipayTradeRefundRequest.class); verify(client,times(2)).execute(captor.capture());
        assertThat(captor.getAllValues()).allSatisfy(r -> {
            var m=(AlipayTradeRefundModel)r.getBizModel();
            assertThat(m.getOutRequestNo()).isEqualTo("R1"); assertThat(m.getRefundAmount()).isEqualTo("12.34");
        });
    }
    @Test void productionGatewayAndIncompleteConfigurationAreNotUsed() {
        var order=Order.builder().orderNo("O1").build();
        assertThatThrownBy(() -> service.refund(order, BigDecimal.ONE, "R1")).isInstanceOf(BusinessException.class);
        configure(); config.setGatewayUrl("https://openapi.alipay.com/gateway.do");
        assertThatThrownBy(() -> service.refund(order, BigDecimal.ONE, "R1")).isInstanceOf(BusinessException.class);
        verifyNoInteractions(client);
    }

    Order paidOrder(){return Order.builder().orderNo("O1").actualAmount(new BigDecimal("12.34"))
            .paymentMethod("ALIPAY").paymentTransactionId("T1").paymentTime(java.time.LocalDateTime.now())
            .status(com.campus.marketplace.common.enums.OrderStatus.COMPLETED).build();}
    com.alipay.api.response.AlipayTradeQueryResponse closedTrade(){
        var r=new com.alipay.api.response.AlipayTradeQueryResponse();r.setCode("10000");r.setOutTradeNo("O1");
        r.setTradeNo("T1");r.setTotalAmount("12.34");r.setTradeStatus("TRADE_CLOSED");return r;
    }
    void closedRefund() throws Exception {configure();var r=new AlipayTradeRefundResponse();r.setCode("40004");r.setSubCode("ACQ.TRADE_HAS_CLOSE");when(client.execute(any(AlipayTradeRefundRequest.class))).thenReturn(r);}
    @Test void verifiedPaidClosedTradeReconcilesFullRefundWithoutClaimingAnotherFundsMovement() throws Exception {
        closedRefund();when(client.execute(any(com.alipay.api.request.AlipayTradeQueryRequest.class))).thenReturn(closedTrade());
        assertThat(service.refund(paidOrder(),new BigDecimal("12.34"),"R1")).isTrue();
    }
    @Test void closedUnpaidPartialOrUnverifiedOrdersCannotBeMarkedRefunded() throws Exception {
        closedRefund();var order=paidOrder();assertThat(service.refund(order,BigDecimal.ONE,"R1")).isFalse();
        order.setPaymentTime(null);assertThat(service.refund(order,new BigDecimal("12.34"),"R1")).isFalse();
        order=paidOrder();order.setStatus(com.campus.marketplace.common.enums.OrderStatus.PENDING_PAYMENT);assertThat(service.refund(order,new BigDecimal("12.34"),"R1")).isFalse();
        order=paidOrder();order.setPaymentTransactionId(null);assertThat(service.refund(order,new BigDecimal("12.34"),"R1")).isFalse();
        verify(client,never()).execute(any(com.alipay.api.request.AlipayTradeQueryRequest.class));
    }
    @Test void priorRefundRecoveryRejectsDifferentTransactionAmountOrNonterminalStatus() throws Exception {
        closedRefund();for(int i=0;i<3;i++){var q=closedTrade();if(i==0)q.setTradeNo("OTHER");if(i==1)q.setTotalAmount("9.99");if(i==2)q.setTradeStatus("TRADE_SUCCESS");
            when(client.execute(any(com.alipay.api.request.AlipayTradeQueryRequest.class))).thenReturn(q);
            assertThat(service.refund(paidOrder(),new BigDecimal("12.34"),"R1")).isFalse();}
    }
    @Test void querySignatureFailureLeavesRefundUnconfirmed() throws Exception {
        closedRefund();when(client.execute(any(com.alipay.api.request.AlipayTradeQueryRequest.class))).thenThrow(new com.alipay.api.AlipayApiException("isolated invalid signature"));
        assertThat(service.refund(paidOrder(),new BigDecimal("12.34"),"R1")).isFalse();
    }
}
