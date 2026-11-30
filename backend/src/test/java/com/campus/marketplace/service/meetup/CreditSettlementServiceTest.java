package com.campus.marketplace.service.meetup;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.repository.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
@ExtendWith(MockitoExtension.class)
class CreditSettlementServiceTest {
    @Mock CreditSettlementRepository repository;
    @Mock MeetupReservationRepository meetups;
    @Mock OrderRepository orders;
    @Mock TradeCompletionGuard guard;
    @Mock CreditLedgerService ledger;
    MutableClock clock; CreditPolicy policy; CreditSettlementService service; CreditSettlement item; MeetupReservation meetup; Order online;
    @BeforeEach void setup() {
        clock=new MutableClock(Instant.parse("2026-08-31T15:59:00Z")); policy=new CreditPolicy(clock);
        service=new CreditSettlementService(repository,meetups,orders,guard,ledger,policy);
        item=new CreditSettlement();item.setId(1L);item.setSourceType("MEETUP");item.setSourceId(100L);item.setBuyerId(10L);item.setSellerId(20L);item.setCompletedAt(policy.now());item.setEligibleAt(policy.eligibleAt(policy.now()));item.setStatus("PENDING");
        meetup=new MeetupReservation();meetup.setId(100L);meetup.setStatus("COMPLETED");
        online=new Order();online.setId(100L);online.setStatus(OrderStatus.COMPLETED);
        lenient().when(repository.findCoordinate(1L)).thenAnswer(i->Optional.of(new CreditSettlementRepository.Coordinate(){public String getSourceType(){return item.getSourceType();}public Long getSourceId(){return 100L;}}));
        lenient().when(repository.lockById(1L)).thenReturn(Optional.of(item));
        lenient().when(repository.findBySourceTypeAndSourceId(anyString(),eq(100L))).thenReturn(Optional.of(item));
        lenient().when(meetups.lockById(100L)).thenReturn(Optional.of(meetup));
        lenient().when(orders.lockById(100L)).thenReturn(Optional.of(online));
        lenient().when(orders.findById(100L)).thenReturn(Optional.of(online));
    }
    @Test void beforeDeadlineDoesNotRewardEvenWithBothConfirmations() {
        assertThat(service.settleOne(1L)).isFalse();verifyNoInteractions(ledger);assertThat(item.getStatus()).isEqualTo("PENDING");
    }
    @Test void deadlineRewardsUsingAugustCompletionMonthEvenThoughSettlementIsSeptember() {
        clock.instant=clock.instant.plus(Duration.ofDays(7));
        when(ledger.rewardBoth("MEETUP",10L,20L,100L,LocalDateTime.of(2026,8,31,23,59))).thenReturn(true);
        assertThat(service.settleOne(1L)).isTrue(); assertThat(service.settleOne(1L)).isFalse();
        assertThat(item.getStatus()).isEqualTo("REWARDED");verify(ledger,times(1)).rewardBoth(anyString(),anyLong(),anyLong(),anyLong(),any());
    }
    @Test void unresolvedCaseOrAppealKeepsDueRewardPending() {
        clock.instant=clock.instant.plus(Duration.ofDays(8));when(guard.meetupBlocked(100L)).thenReturn(true);
        assertThat(service.settleOne(1L)).isFalse();verifyNoInteractions(ledger);
    }
    @Test void pendingOnlineRefundBlocksReward() {
        clock.instant=clock.instant.plus(Duration.ofDays(8));item.setSourceType("ONLINE");when(guard.onlineBlocked(online)).thenReturn(true);
        assertThat(service.settleOne(1L)).isFalse();verifyNoInteractions(ledger);
    }
    @Test void refundedOnlineOrderNeverRewards() {
        clock.instant=clock.instant.plus(Duration.ofDays(8));item.setSourceType("ONLINE");online.setStatus(OrderStatus.REFUNDED);
        assertThat(service.settleOne(1L)).isFalse();verifyNoInteractions(ledger);
    }
    @Test void existingMonthlyQuotaIsExplainedWithoutRepeatedReward() {
        clock.instant=clock.instant.plus(Duration.ofDays(8));
        assertThat(service.settleOne(1L)).isTrue();assertThat(item.getStatus()).isEqualTo("MONTHLY_LIMIT");
    }
    @Test void upheldViolationPreventsRewardAfterObservation() {
        clock.instant=clock.instant.plus(Duration.ofDays(8));when(guard.meetupAdverse(100L)).thenReturn(true);
        assertThat(service.settleOne(1L)).isFalse();assertThat(item.getStatus()).isEqualTo("REVOKED");verifyNoInteractions(ledger);
    }
    @Test void scheduleStoresDeadlineWithoutImmediateLedgerMutation() {
        when(repository.findBySourceTypeAndSourceId("MEETUP",101L)).thenReturn(Optional.empty());
        service.schedule("MEETUP",101L,10L,20L,policy.now());
        var captor=ArgumentCaptor.forClass(CreditSettlement.class);verify(repository).save(captor.capture());
        assertThat(captor.getValue().getEligibleAt()).isEqualTo(policy.now().plusDays(7));verifyNoInteractions(ledger);
    }
    @Test void selfTradeCannotScheduleCreditGrowth(){
        assertThatThrownBy(()->service.schedule("MEETUP",101L,10L,10L,policy.now())).isInstanceOf(com.campus.marketplace.common.exception.BusinessException.class);
        verify(repository,never()).save(any());verifyNoInteractions(ledger);
    }
    @Test void importedSelfTradeIsRejectedAtSettlementInsteadOfUsingMonthlyAllowance(){
        clock.instant=clock.instant.plus(Duration.ofDays(8));item.setSellerId(10L);
        assertThat(service.settleOne(1L)).isFalse();assertThat(item.getStatus()).isEqualTo("REVOKED");verifyNoInteractions(ledger);
    }
    @Test void appealCannotReactivateSelfTradeSettlement(){
        item.setStatus("REVOKED");item.setSellerId(10L);
        service.restoreAfterAppeal("MEETUP",100L);
        assertThat(item.getStatus()).isEqualTo("REVOKED");verifyNoInteractions(ledger);verify(repository,never()).save(any());
    }    static class MutableClock extends Clock {
        Instant instant; MutableClock(Instant instant){this.instant=instant;}
        public ZoneId getZone(){return ZoneId.of("Asia/Shanghai");}
        public Clock withZone(ZoneId zone){return Clock.fixed(instant,zone);}
        public Instant instant(){return instant;}
    }
}
