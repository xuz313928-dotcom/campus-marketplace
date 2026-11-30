package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.response.PaymentResponse;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.enums.PaymentMethod;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.service.impl.AlipayPaymentService;
import com.campus.marketplace.service.impl.PaymentServiceImpl;
import com.campus.marketplace.service.impl.WechatPaymentService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.ObjectProvider;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

/**
 * Payment Service Impl Test
 *
 * @author BaSui
 * @date 2025-10-29
 */

@ExtendWith(MockitoExtension.class)
@DisplayName("PaymentServiceImpl 路由与分支测试")
class PaymentServiceImplTest {

    @Mock AlipayPaymentService alipayPaymentService;
    @Mock ObjectProvider<WechatPaymentService> wechatProvider;

    @InjectMocks
    PaymentServiceImpl paymentService;

    private Order newOrder() {
        Order o = Order.builder()
                .orderNo("O1")
                .amount(new BigDecimal("100"))
                .discountAmount(BigDecimal.ZERO)
                .actualAmount(new BigDecimal("100"))
                .status(OrderStatus.PENDING_PAYMENT)
                .build();
        o.setId(1L);
        return o;
    }

    @Test
    @DisplayName("ALIPAY 路由到 AlipayPaymentService.createPayment")
    void createPayment_alipay_routed() {
        Order o = newOrder();
        when(alipayPaymentService.createPayment(o)).thenReturn(PaymentResponse.builder().orderNo("O1").paymentUrl("html").build());

        PaymentResponse resp = paymentService.createPayment(o, PaymentMethod.ALIPAY);

        assertThat(resp.paymentUrl()).isEqualTo("html");
        verify(alipayPaymentService).createPayment(o);
        verifyNoInteractions(wechatProvider);
    }

    @Test
    @DisplayName("未开放的微信支付不能调用渠道")
    void createPayment_wechat_rejected() {
        assertThatThrownBy(() -> paymentService.createPayment(newOrder(), PaymentMethod.WECHAT))
                .isInstanceOf(BusinessException.class).hasMessageContaining("尚未开放");
        verifyNoInteractions(wechatProvider, alipayPaymentService);
    }

    @Test
    @DisplayName("退款：ALIPAY 分支返回底层结果")
    void refund_alipay() {
        Order o = newOrder();
        when(alipayPaymentService.refund(o, new BigDecimal("1"), "RFD-O1")).thenReturn(true);

        boolean ok = paymentService.refund(o, new BigDecimal("1"), PaymentMethod.ALIPAY);
        assertThat(ok).isTrue();
    }

    @Test
    @DisplayName("未开放的微信退款不能调用渠道")
    void refund_wechat_rejected() {
        assertThatThrownBy(() -> paymentService.refund(newOrder(), BigDecimal.ONE, PaymentMethod.WECHAT))
                .isInstanceOf(BusinessException.class).hasMessageContaining("仅支持支付宝沙箱");
        verifyNoInteractions(wechatProvider, alipayPaymentService);
    }
}
