package com.campus.marketplace.service.meetup;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.util.List;
@Service @RequiredArgsConstructor
public class TradeCompletionGuard {
    private final DisputeRepository disputes;
    private final RefundRequestRepository refunds;
    private final AppealRepository appeals;
    private final MeetupCaseRepository meetupCases;
    public boolean meetupBlocked(Long id) { return meetupCases.countUnresolved(id)>0; }
    public boolean meetupAdverse(Long id) {
        return meetupCases.findByReservationIdOrderByIdAsc(id).stream().anyMatch(c->"UPHELD".equals(c.getDecision()) && !"OVERTURNED".equals(c.getAppealStatus()));
    }
    public boolean onlineAdverse(Order order) {
        return order.getStatus()==com.campus.marketplace.common.enums.OrderStatus.REFUNDED || disputes.findByOrderId(order.getId()).map(d->d.getPenaltyEventId()!=null && !d.isPenaltyOverturned()).orElse(false);
    }
    public com.campus.marketplace.common.dto.response.OrderResponse.RefundProgress latestRefund(Order order) {
        return refunds.findFirstByOrderNoOrderByIdDesc(order.getOrderNo())
            .map(r -> new com.campus.marketplace.common.dto.response.OrderResponse.RefundProgress(r.getRefundNo(), r.getStatus().name())).orElse(null);
    }
    public boolean onlineBlocked(Order order) {
        if (disputes.hasUnresolved(order.getId()) || refunds.existsActiveByOrderNo(order.getOrderNo())) return true;
        return disputes.findByOrderId(order.getId()).map(d -> appeals.existsByTargetTypeAndTargetIdAndStatusIn(AppealTargetType.DISPUTE_DECISION,d.getId(),List.of(AppealStatus.PENDING,AppealStatus.REVIEWING))).orElse(false);
    }
}
