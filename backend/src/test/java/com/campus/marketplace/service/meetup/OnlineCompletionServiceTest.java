package com.campus.marketplace.service.meetup;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.repository.OrderRepository;
import org.junit.jupiter.api.*;
import java.time.*;
import static org.mockito.Mockito.*;
import static org.assertj.core.api.Assertions.*;
class OnlineCompletionServiceTest {
    OrderRepository orders=mock(OrderRepository.class);TradeCompletionGuard guard=mock(TradeCompletionGuard.class);CreditSettlementService settlement=mock(CreditSettlementService.class);
    CreditPolicy policy=new CreditPolicy(Clock.fixed(Instant.parse("2026-09-07T00:00:00Z"),ZoneId.of("Asia/Shanghai")));
    OnlineCompletionService service=new OnlineCompletionService(orders,guard,settlement,policy);
    Order order;
    @BeforeEach void setup(){order=new Order();order.setId(1L);order.setBuyerId(10L);order.setSellerId(20L);order.setStatus(OrderStatus.SHIPPED);order.setReceiptConfirmedAt(policy.now());}
    @Test void receiptConfirmationDuringDisputeStaysPendingAndResumesAfterResolution(){
        when(guard.onlineBlocked(order)).thenReturn(true,false);
        assertThat(service.completeIfReady(order)).isFalse();assertThat(order.getStatus()).isEqualTo(OrderStatus.SHIPPED);verifyNoInteractions(settlement);
        assertThat(service.completeIfReady(order)).isTrue();assertThat(order.getCompletedAt()).isEqualTo(policy.now());
        assertThat(service.completeIfReady(order)).isFalse();verify(settlement).schedule("ONLINE",1L,10L,20L,policy.now());
    }
    @Test void paidOrderCannotCompleteBeforeShipping(){order.setStatus(OrderStatus.PAID);assertThat(service.completeIfReady(order)).isFalse();verifyNoInteractions(settlement);}
}
