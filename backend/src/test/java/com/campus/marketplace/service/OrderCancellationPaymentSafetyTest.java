package com.campus.marketplace.service;
import com.campus.marketplace.common.config.properties.OrderProperties;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.mockito.*;
import java.time.LocalDateTime;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
class OrderCancellationPaymentSafetyTest {
    @org.mockito.Mock com.campus.marketplace.service.algorithm.TransactionRiskService transactionRisk;
 @Mock AuditLogService audit;@Mock OrderRepository orders;@Mock GoodsRepository goods;@Mock UserRepository users;@Mock AlipayPaymentService alipay;@Mock OrderProperties properties;@Mock CouponUserRelationRepository coupons;
 @InjectMocks OrderServiceImpl service;
 AutoCloseable mocks;MockedStatic<SecurityUtil> security;Order order;User user;
 @BeforeEach void setup(){mocks=MockitoAnnotations.openMocks(this);org.springframework.test.util.ReflectionTestUtils.setField(service,"alipayPaymentService",alipay);org.springframework.transaction.support.TransactionSynchronizationManager.initSynchronization();security=mockStatic(SecurityUtil.class);security.when(SecurityUtil::getCurrentUsername).thenReturn("buyer");user=User.builder().username("buyer").build();user.setId(1L);when(users.findByUsername("buyer")).thenReturn(Optional.of(user));order=Order.builder().orderNo("O1").buyerId(1L).sellerId(2L).goodsId(3L).paymentMethod("ALIPAY").status(OrderStatus.PENDING_PAYMENT).build();order.setId(9L);when(orders.lockByOrderNo("O1")).thenReturn(Optional.of(order));when(coupons.findFirstByOrderIdAndStatus(any(),any())).thenReturn(Optional.empty());}
 @AfterEach void done() throws Exception {security.close();mocks.close();org.springframework.transaction.support.TransactionSynchronizationManager.clearSynchronization();}
 @Test void manualCancellationKeepsResourcesOnUnknownOrPaidChannel(){doThrow(new BusinessException(ErrorCode.PAYMENT_QUERY_FAILED,"待核对")).when(alipay).requireUnpaidBeforeCancellation(order);assertThatThrownBy(()->service.cancelOrder("O1")).isInstanceOf(BusinessException.class);assertThat(order.getStatus()).isEqualTo(OrderStatus.PENDING_PAYMENT);verify(alipay).requireUnpaidBeforeCancellation(order);verify(orders,never()).save(any());verifyNoInteractions(goods);}
 @Test void confirmedUnpaidCancellationReleasesResources(){var g=Goods.builder().status(GoodsStatus.LOCKED).build();g.setId(3L);when(goods.findByIdForUpdate(3L)).thenReturn(Optional.of(g));service.cancelOrder("O1");verify(alipay).requireUnpaidBeforeCancellation(order);assertThat(order.getStatus()).isEqualTo(OrderStatus.CANCELLED);assertThat(g.getStatus()).isEqualTo(GoodsStatus.APPROVED);}
 @Test void orderWithoutPaymentAttemptCanBeCancelledLocally(){order.setPaymentMethod(null);service.cancelOrder("O1");assertThat(order.getStatus()).isEqualTo(OrderStatus.CANCELLED);verifyNoInteractions(alipay);}
 @Test void unauthorizedUserCannotCallTheChannel(){user.setId(10L);assertThatThrownBy(()->service.cancelOrder("O1")).isInstanceOf(BusinessException.class);verifyNoInteractions(alipay);}
 @Test void timeoutKeepsAttemptedPaymentLockedUntilChannelIsConfirmed(){when(properties.getMinutes()).thenReturn(30);when(orders.findTimeoutOrderIds(any(LocalDateTime.class))).thenReturn(List.of(9L));when(orders.lockById(9L)).thenReturn(Optional.of(order));doThrow(new BusinessException(ErrorCode.PAYMENT_QUERY_FAILED,"未知")).when(alipay).requireUnpaidBeforeCancellation(order);assertThat(service.cancelTimeoutOrders()).isZero();assertThat(order.getStatus()).isEqualTo(OrderStatus.PENDING_PAYMENT);verify(alipay).requireUnpaidBeforeCancellation(order);verify(orders,never()).save(any());verifyNoInteractions(goods);}
}