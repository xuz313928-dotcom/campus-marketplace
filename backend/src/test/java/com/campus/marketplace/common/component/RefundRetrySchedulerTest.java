package com.campus.marketplace.common.component;

import com.campus.marketplace.common.entity.RefundRequest;
import com.campus.marketplace.common.enums.RefundStatus;
import com.campus.marketplace.common.lock.DistributedLockManager;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.RefundRequestRepository;
import com.campus.marketplace.service.RefundService;
import com.campus.marketplace.service.impl.RefundChannelException;
import org.junit.jupiter.api.*;
import org.springframework.test.util.ReflectionTestUtils;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.TimeUnit;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class RefundRetrySchedulerTest {
    RefundRequestRepository refunds=mock(RefundRequestRepository.class);
    RefundService service=mock(RefundService.class);
    DistributedLockManager locks=mock(DistributedLockManager.class);
    DistributedLockManager.LockHandle lock=mock(DistributedLockManager.LockHandle.class);
    RefundRetryScheduler scheduler=new RefundRetryScheduler(refunds,mock(OrderRepository.class),service,locks);
    @BeforeEach void setup() {
        ReflectionTestUtils.setField(scheduler,"maxRetry",5); ReflectionTestUtils.setField(scheduler,"backoffMinutes",10);
        when(locks.tryLock(anyString(),anyLong(),anyLong(),any(TimeUnit.class))).thenReturn(lock);
    }
    @Test void retryUsesTheSameTransactionalServiceAndNeverOverwritesOldSnapshot() {
        when(lock.acquired()).thenReturn(true);
        when(refunds.findRetryCandidates(eq(5),any(LocalDateTime.class))).thenReturn(List.of(
                RefundRequest.builder().refundNo("R1").status(RefundStatus.FAILED).build()));
        scheduler.retryFailedRefunds(); verify(service).approveAndRefund("R1"); verify(refunds,never()).save(any()); verify(lock).close();
    }
    @Test void failureDoesNotStopLaterRefundAndCannotOverwriteConcurrentCallback() {
        when(lock.acquired()).thenReturn(true);
        when(refunds.findRetryCandidates(eq(5),any(LocalDateTime.class))).thenReturn(List.of(
                RefundRequest.builder().refundNo("R1").build(),RefundRequest.builder().refundNo("R2").build()));
        doThrow(new RefundChannelException()).when(service).approveAndRefund("R1");
        scheduler.retryFailedRefunds(); verify(service).approveAndRefund("R2"); verify(refunds,never()).save(any());
    }
    @Test void anotherSchedulerHoldsLockSoNoRetry() {
        when(lock.acquired()).thenReturn(false); scheduler.retryFailedRefunds(); verifyNoInteractions(service);
        verify(refunds,never()).findRetryCandidates(anyInt(),any());
    }
}
