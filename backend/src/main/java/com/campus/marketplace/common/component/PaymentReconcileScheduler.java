package com.campus.marketplace.common.component;

import com.campus.marketplace.common.dto.request.PaymentCallbackRequest;
import com.campus.marketplace.common.lock.DistributedLockManager;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.service.OrderService;
import com.campus.marketplace.service.impl.AlipayPaymentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import java.util.concurrent.TimeUnit;

/** 运行期间以小批次核对真实支付宝交易；每笔落库复用独立事务和回调幂等逻辑。 */
@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "alipay.sandbox-query-only", havingValue = "true")
public class PaymentReconcileScheduler {
    private final OrderRepository orders;
    private final OrderService orderService;
    private final AlipayPaymentService alipay;
    private final DistributedLockManager locks;
    private long cursor = 0;

    @Scheduled(initialDelayString = "${alipay.reconcile.initial-delay:10000}", fixedDelayString = "${alipay.reconcile.interval:20000}")
    public void reconcile() {
        try (var lock = locks.tryLock("lock:payment:reconcile", 0, 240, TimeUnit.SECONDS)) {
            if (!lock.acquired()) return;
            var batch = orders.findPendingPaymentsForReconciliation(cursor, PageRequest.of(0, 10));
            if (batch.isEmpty()) {
                cursor = 0;
                return;
            }
            for (var order : batch) {
                cursor = order.getId();
                try {
                    var trade = alipay.queryPayment(order.getOrderNo());
                    if (!trade.paid()) continue;
                    boolean handled = orderService.handlePaymentCallback(new PaymentCallbackRequest(
                            order.getOrderNo(), trade.tradeNo(), trade.totalAmount(), "SUCCESS", null), true);
                    if (!handled) log.warn("支付宝付款已查到，平台状态待人工核对: orderNo={}", order.getOrderNo());
                } catch (Exception e) {
                    // 当前交易失败不阻塞后续交易；不记录 SDK 原始响应和签名材料。
                    log.warn("支付宝定时查单本轮未完成: orderNo={}, errorType={}", order.getOrderNo(), e.getClass().getSimpleName());
                }
            }
        } catch (Exception e) {
            log.warn("支付宝定时查单本轮未启动: errorType={}", e.getClass().getSimpleName());
        }
    }
}