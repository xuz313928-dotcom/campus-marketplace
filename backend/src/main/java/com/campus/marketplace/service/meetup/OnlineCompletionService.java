package com.campus.marketplace.service.meetup;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.repository.OrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
@Service @RequiredArgsConstructor
public class OnlineCompletionService {
    private final OrderRepository orders;
    private final TradeCompletionGuard guard;
    private final CreditSettlementService settlements;
    private final CreditPolicy policy;
    /** 结案、人工和自动确认共用；调用者已经持有订单行锁。 */
    @Transactional
    public boolean completeIfReady(Order order) {
        if(order.getReceiptConfirmedAt()==null || (order.getStatus()!=OrderStatus.SHIPPED && order.getStatus()!=OrderStatus.DELIVERED) || guard.onlineBlocked(order)) return false;
        if(order.getDeliveryMethod()==com.campus.marketplace.common.enums.DeliveryMethod.VIRTUAL && order.getSellerDeliveryConfirmedAt()==null) return false;
        order.setStatus(OrderStatus.COMPLETED); order.setCompletedAt(policy.now()); orders.save(order);
        settlements.schedule("ONLINE",order.getId(),order.getBuyerId(),order.getSellerId(),order.getCompletedAt()); return true;
    }
    @Transactional
    public boolean autoComplete(Long id) {
        Order order=orders.lockById(id).orElse(null);
        if(order==null || order.getStatus()!=OrderStatus.DELIVERED || order.getUpdatedAt()==null || order.getUpdatedAt().plusDays(7).isAfter(policy.now())) return false;
        if(guard.onlineBlocked(order)) return false;
        if(order.getReceiptConfirmedAt()==null) order.setReceiptConfirmedAt(policy.now());
        return completeIfReady(order);
    }
}
