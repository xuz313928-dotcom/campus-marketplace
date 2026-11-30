package com.campus.marketplace.service;
import com.campus.marketplace.common.component.PaymentReconcileScheduler;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.lock.DistributedLockManager;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.service.impl.AlipayPaymentService;
import org.junit.jupiter.api.*;
import java.math.BigDecimal;
import java.util.List;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
class PaymentReconcileSchedulerTest {
 OrderRepository orders=mock(OrderRepository.class);OrderService service=mock(OrderService.class);AlipayPaymentService alipay=mock(AlipayPaymentService.class);DistributedLockManager locks=mock(DistributedLockManager.class);DistributedLockManager.LockHandle handle=mock(DistributedLockManager.LockHandle.class);
 PaymentReconcileScheduler scheduler=new PaymentReconcileScheduler(orders,service,alipay,locks);
 Order order(long id,String no){var o=Order.builder().orderNo(no).build();o.setId(id);return o;}
 @BeforeEach void setup(){when(locks.tryLock(anyString(),anyLong(),anyLong(),any())).thenReturn(handle);when(handle.acquired()).thenReturn(true);}
 @Test void onlyPaidChannelResultUsesIdempotentCallback(){when(orders.findPendingPaymentsForReconciliation(eq(0L),any())).thenReturn(List.of(order(1,"O1"),order(2,"O2")));when(alipay.queryPayment("O1")).thenReturn(new AlipayPaymentService.TradeQuery("TRADE_SUCCESS","T1",new BigDecimal("12.34")));when(alipay.queryPayment("O2")).thenReturn(new AlipayPaymentService.TradeQuery("WAIT_BUYER_PAY","T2",BigDecimal.ONE));when(service.handlePaymentCallback(any(),eq(true))).thenReturn(true);scheduler.reconcile();verify(service).handlePaymentCallback(argThat(r->r.orderNo().equals("O1")&&r.transactionId().equals("T1")&&r.amount().compareTo(new BigDecimal("12.34"))==0),eq(true));verify(service,times(1)).handlePaymentCallback(any(),anyBoolean());}
 @Test void failureDoesNotStarveNextOrderAndCursorWraps(){when(orders.findPendingPaymentsForReconciliation(eq(0L),any())).thenReturn(List.of(order(10,"BAD"),order(11,"GOOD")));when(alipay.queryPayment("BAD")).thenThrow(new IllegalStateException());when(alipay.queryPayment("GOOD")).thenReturn(new AlipayPaymentService.TradeQuery("NOT_FOUND",null,null));when(orders.findPendingPaymentsForReconciliation(eq(11L),any())).thenReturn(List.of());scheduler.reconcile();scheduler.reconcile();scheduler.reconcile();verify(alipay,times(2)).queryPayment("GOOD");verify(orders,times(2)).findPendingPaymentsForReconciliation(eq(0L),argThat(p->p.getPageSize()==10));verifyNoInteractions(service);}
 @Test void lockPreventsOverlappingReconciliation(){when(handle.acquired()).thenReturn(false);scheduler.reconcile();verifyNoInteractions(orders,alipay,service);}
}