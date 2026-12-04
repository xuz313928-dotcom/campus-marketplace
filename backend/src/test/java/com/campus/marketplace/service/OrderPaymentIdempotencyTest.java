package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.request.PaymentCallbackRequest;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.GoodsRepository;
import com.campus.marketplace.service.impl.OrderServiceImpl;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.cache.CacheManager;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.math.BigDecimal;
import java.util.Optional;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

@ExtendWith(MockitoExtension.class)
class OrderPaymentIdempotencyTest {
    @org.mockito.Mock com.campus.marketplace.service.algorithm.TransactionRiskService transactionRisk;
    @Mock OrderRepository orders; @Mock GoodsRepository goods; @Mock CacheManager cacheManager;
    @InjectMocks OrderServiceImpl service;
    Order order;
    @BeforeEach void setup() {
        TransactionSynchronizationManager.initSynchronization();
        order=Order.builder().orderNo("O1").goodsId(10L).buyerId(1L).sellerId(2L).paymentMethod("ALIPAY")
                .status(OrderStatus.PENDING_PAYMENT).actualAmount(new BigDecimal("28.50")).build();
        order.setId(1L); when(orders.lockByOrderNo("O1")).thenReturn(Optional.of(order));
    }
    @AfterEach void cleanup() { TransactionSynchronizationManager.clearSynchronization(); }
    PaymentCallbackRequest notice(String trade, String amount) { return new PaymentCallbackRequest("O1", trade, new BigDecimal(amount), "SUCCESS", null); }
    @Test void firstNotificationAndDuplicateOnlySellOnce() {
        Goods g=Goods.builder().title("商品").status(GoodsStatus.LOCKED).build(); g.setId(10L);
        when(goods.findByIdForUpdate(10L)).thenReturn(Optional.of(g));
        assertThat(service.handlePaymentCallback(notice("T1","28.50"),true)).isTrue();
        assertThat(service.handlePaymentCallback(notice("T1","28.50"),true)).isTrue();
        assertThat(order.getStatus()).isEqualTo(OrderStatus.PAID); assertThat(order.getPaymentTransactionId()).isEqualTo("T1");
        assertThat(g.getStatus()).isEqualTo(GoodsStatus.SOLD); verify(orders,times(1)).save(order); verify(goods,times(1)).save(g);
    }
    @Test void duplicateAfterRefundNeverReopensOrder() {
        order.setStatus(OrderStatus.REFUNDED); order.setPaymentTransactionId("T1");
        assertThat(service.handlePaymentCallback(notice("T1","28.50"),true)).isTrue();
        assertThat(order.getStatus()).isEqualTo(OrderStatus.REFUNDED); verify(orders,never()).save(any()); verifyNoInteractions(goods);
    }
    @Test void anotherTransactionOrCancelledOrderIsRejected() {
        order.setStatus(OrderStatus.PAID); order.setPaymentTransactionId("T1");
        assertThat(service.handlePaymentCallback(notice("T2","28.50"),true)).isFalse();
        order.setStatus(OrderStatus.CANCELLED); assertThat(service.handlePaymentCallback(notice("T1","28.50"),true)).isFalse();
        verify(orders,never()).save(any());
    }
    @Test void wrongAmountAndUnverifiedNoticeNeverChangeOrder() {
        assertThatThrownBy(() -> service.handlePaymentCallback(notice("T1","0.01"),true)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.handlePaymentCallback(notice("T1","28.50"),false)).isInstanceOf(BusinessException.class);
        verify(orders,never()).save(any()); verifyNoInteractions(goods);
    }
}
