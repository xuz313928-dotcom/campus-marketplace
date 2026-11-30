package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.request.PaymentCallbackRequest;
import com.campus.marketplace.service.OrderService;
import com.campus.marketplace.service.RefundService;
import com.campus.marketplace.service.impl.AlipayPaymentService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import java.math.BigDecimal;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class PaymentNotificationIntegrityTest {
    OrderService orders = mock(OrderService.class);
    RefundService refunds = mock(RefundService.class);
    AlipayPaymentService alipay = mock(AlipayPaymentService.class);
    PaymentController controller = new PaymentController(orders, refunds);
    @BeforeEach void setup() { ReflectionTestUtils.setField(controller, "alipayPaymentService", alipay); }
    MockHttpServletRequest request() {
        var r = new MockHttpServletRequest();
        r.setParameter("out_trade_no", "O1"); r.setParameter("trade_no", "T1");
        r.setParameter("total_amount", "28.50"); r.setParameter("trade_status", "TRADE_SUCCESS");
        r.setParameter("app_id", "APP"); r.setParameter("seller_id", "SELLER"); r.setParameter("sign", "signed");
        return r;
    }
    void signed() { when(alipay.verifySignature(anyMap())).thenReturn(true); when(alipay.matchesMerchant(anyMap())).thenReturn(true); }
    @Test void signedChannelAmountIsPassedToOrderValidation() {
        signed(); when(alipay.handleNotify(anyMap())).thenReturn(new String[]{"O1", "T1"});
        when(orders.handlePaymentCallback(any(), eq(true))).thenReturn(true);
        assertThat(controller.alipayPayNotify(request()).getBody()).isEqualTo("success");
        var captured = ArgumentCaptor.forClass(PaymentCallbackRequest.class);
        verify(orders).handlePaymentCallback(captured.capture(), eq(true));
        assertThat(captured.getValue().amount()).isEqualByComparingTo(new BigDecimal("28.50"));
        verify(orders, never()).getOrderActualAmount(anyString());
    }
    @Test void invalidSignatureDoesNotAcknowledgeSuccess() {
        assertThat(controller.alipayPayNotify(request()).getStatusCode().value()).isEqualTo(400);
        verifyNoInteractions(orders);
    }
    @Test void wrongMerchantDoesNotTouchOrder() {
        when(alipay.verifySignature(anyMap())).thenReturn(true);
        assertThat(controller.alipayPayNotify(request()).getBody()).isEqualTo("fail"); verifyNoInteractions(orders);
    }
    @Test void persistenceFailureAsksProviderToRetry() {
        signed(); when(alipay.handleNotify(anyMap())).thenReturn(new String[]{"O1", "T1"});
        when(orders.handlePaymentCallback(any(), eq(true))).thenThrow(new IllegalStateException("database unavailable"));
        assertThat(controller.alipayPayNotify(request()).getStatusCode().value()).isEqualTo(500);
    }
    @Test void missingRefundVerifierCannotApproveRefund() {
        ReflectionTestUtils.setField(controller, "alipayPaymentService", null);
        assertThat(controller.alipayRefundNotify(request()).getStatusCode().value()).isEqualTo(400);
        verifyNoInteractions(refunds);
    }
    @Test void missingRefundResultAndRepeatedParametersAreRejected() {
        signed(); assertThat(controller.alipayRefundNotify(request()).getStatusCode().value()).isEqualTo(400);
        var r=request(); r.setParameter("total_amount", new String[]{"28.50", "0.01"});
        assertThat(controller.alipayPayNotify(r).getStatusCode().value()).isEqualTo(400); verifyNoInteractions(orders, refunds);
    }
    @Test void unsupportedWechatCallbackDoesNotReportPaid() {
        assertThat(controller.wechatPayNotify(request()).getStatusCode().value()).isEqualTo(503); verifyNoInteractions(orders);
    }
}
