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
}
