package com.campus.marketplace.service.meetup;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.RefundRequest;
import com.campus.marketplace.common.enums.RefundStatus;
import com.campus.marketplace.repository.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.util.Optional;
class OrderRefundProgressTest {
 @Test void latestRefundKeepsActualStatusAndDoesNotChangeTheOrder() {
  var refunds=mock(RefundRequestRepository.class);
  var guard=new TradeCompletionGuard(mock(DisputeRepository.class),refunds,mock(AppealRepository.class),mock(MeetupCaseRepository.class));
  var order=new Order();order.setOrderNo("ISOLATED-ORDER");
  var request=new RefundRequest();request.setRefundNo("ISOLATED-REFUND");
  for(var status:RefundStatus.values()) {
   request.setStatus(status);when(refunds.findFirstByOrderNoOrderByIdDesc(order.getOrderNo())).thenReturn(Optional.of(request));
   var progress=guard.latestRefund(order);assertEquals("ISOLATED-REFUND",progress.refundNo());assertEquals(status.name(),progress.status());
  }
  when(refunds.findFirstByOrderNoOrderByIdDesc(order.getOrderNo())).thenReturn(Optional.empty());assertNull(guard.latestRefund(order));
  verify(refunds,never()).save(any());
 }
}
