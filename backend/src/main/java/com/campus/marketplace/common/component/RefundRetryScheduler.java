package com.campus.marketplace.common.component;

import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.RefundRequest;
import com.campus.marketplace.common.enums.PaymentMethod;
import com.campus.marketplace.common.enums.RefundStatus;
import com.campus.marketplace.common.lock.DistributedLockManager;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.RefundRequestRepository;
import com.campus.marketplace.service.PaymentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * 退款失败重试调度器
 *
 * @author BaSui
 * @date 2025-10-29
 */

@Slf4j
@Component
@RequiredArgsConstructor
public class RefundRetryScheduler {

    private final RefundRequestRepository refundRepository;
    private final OrderRepository orderRepository;
    private final com.campus.marketplace.service.RefundService refundService;
    private final DistributedLockManager lockManager;

    @Value("${refund.retry.max:5}")
    private int maxRetry;

    @Value("${refund.retry.backoff.minutes:10}")
    private int backoffMinutes;

    private static final String LOCK_KEY = "lock:refund:retry";

    @Scheduled(fixedDelayString = "${refund.retry.scan.interval.ms:600000}")
    public void retryFailedRefunds() {
        try (DistributedLockManager.LockHandle lock = lockManager.tryLock(LOCK_KEY, 2, 30, TimeUnit.SECONDS)) {
            if (!lock.acquired()) {
                return;
            }
            LocalDateTime before = LocalDateTime.now().minusMinutes(backoffMinutes);
            List<RefundRequest> candidates = refundRepository.findRetryCandidates(maxRetry, before);
            for (RefundRequest r : candidates) {
                try {
                    refundService.approveAndRefund(r.getRefundNo());
                } catch (Exception ex) {
                    log.error("退款重试失败: refundNo={}", r.getRefundNo(), ex);
                    // 统一服务已提交FAILED或已回滚，不能用扫描到的旧对象覆盖并发回调结果。
                }
            }
        } catch (Exception e) {
            log.error("执行退款重试任务失败", e);
        }
    }
}
