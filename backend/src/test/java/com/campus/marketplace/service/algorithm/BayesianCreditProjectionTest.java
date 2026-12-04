package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.*;
import org.junit.jupiter.api.*;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class BayesianCreditProjectionTest {
    final CreditEventRepository events=mock(CreditEventRepository.class);
    final CreditSettlementRepository settlements=mock(CreditSettlementRepository.class);
    final TradeCompletionGuard guard=mock(TradeCompletionGuard.class);
    final OrderRepository orders=mock(OrderRepository.class);
    final CreditPolicy clock=new CreditPolicy(Clock.fixed(Instant.parse("2026-10-22T04:00:00Z"),ZoneId.of("Asia/Shanghai")));
    final UserRepository users=mock(UserRepository.class);
    final BayesianCreditService service=new BayesianCreditService(events,settlements,guard,orders,clock,new AlgorithmProperties(),users);
    CreditEvent reward(long id,long trade,boolean reversed){var e=new CreditEvent();e.setId(id);e.setUserId(1L);e.setOrderId(trade);e.setEventType("FULFILLMENT");e.setSourceType("MEETUP");e.setReversed(reversed);e.setCreatedAt(clock.now());return e;}
    CreditSettlement settlement(long trade,String status,int days){var s=new CreditSettlement();s.setSourceType("MEETUP");s.setSourceId(trade);s.setBuyerId(1L);s.setSellerId(2L);s.setCompletedAt(clock.now().minusDays(days));s.setEligibleAt(s.getCompletedAt().plusDays(7));s.setStatus(status);return s;}
    @Test void observationPeriodCannotBeBypassedByAnEvent(){
        when(events.findByUserIdOrderByIdAsc(1L)).thenReturn(List.of(reward(1,11,false)));
        when(settlements.findForUser(1L)).thenReturn(List.of(settlement(11,"PENDING",2)));
        assertThat(service.score(1L).score()).isEqualTo(50);
    }
    @Test void unresolvedCaseBlocksPositiveEvidence(){
        when(events.findByUserIdOrderByIdAsc(1L)).thenReturn(List.of(reward(1,11,false)));
        when(settlements.findForUser(1L)).thenReturn(List.of(settlement(11,"REWARDED",7)));
        when(guard.meetupBlocked(11L)).thenReturn(true);
        assertThat(service.score(1L).positiveRecords()).isZero();
    }
    @Test void overturnedFirstRewardLetsNextValidMonthlyCandidateContributeOnce(){
        when(events.findByUserIdOrderByIdAsc(1L)).thenReturn(List.of(reward(1,11,true)));
        when(settlements.findForUser(1L)).thenReturn(List.of(settlement(11,"REVOKED",10),settlement(12,"MONTHLY_LIMIT",7)));
        assertThat(service.score(1L).positiveRecords()).isEqualTo(1);
        assertThat(service.score(1L).rounded()).isEqualTo(67);
    }
    @Test void onlyActiveAdjudicatedNegativeEventsCountOncePerTrade(){
        var a=new CreditEvent();a.setUserId(1L);a.setOrderId(11L);a.setCaseId(20L);a.setEventType("PENALTY");a.setSourceType("MEETUP");a.setCreatedAt(clock.now());
        var b=new CreditEvent();b.setUserId(1L);b.setOrderId(11L);b.setCaseId(21L);b.setEventType("PENALTY");b.setSourceType("MEETUP");b.setCreatedAt(clock.now());
        when(events.findByUserIdOrderByIdAsc(1L)).thenReturn(List.of(a,b));
        assertThat(service.score(1L).negativeRecords()).isEqualTo(1);
        a.setReversed(true);b.setReversed(true);assertThat(service.score(1L).score()).isEqualTo(50);
    }
    @Test void selfTradeCannotRaiseCreditEvenWithAnImportedReward(){
        var trade=settlement(11,"REWARDED",8);trade.setSellerId(1L);
        when(events.findByUserIdOrderByIdAsc(1L)).thenReturn(List.of(reward(1,11,false)));
        when(settlements.findForUser(1L)).thenReturn(List.of(trade));
        assertThat(service.score(1L).score()).isEqualTo(50);
        assertThat(service.score(1L).positiveRecords()).isZero();
    }
    @Test void settlementMustActuallyBelongToTheEvaluatedUser(){
        var trade=settlement(11,"REWARDED",8);trade.setBuyerId(3L);trade.setSellerId(4L);
        when(events.findByUserIdOrderByIdAsc(1L)).thenReturn(List.of(reward(1,11,false)));
        when(settlements.findForUser(1L)).thenReturn(List.of(trade));
        assertThat(service.score(1L).positiveRecords()).isZero();
    }
    @Test void noHistoryNeverCountsAsSufficientEvenWithAZeroThreshold(){
        assertThat(BayesianCredit.calculate(List.of(),clock.now(),60,0).insufficientEvidence()).isTrue();
    }

    @Test void nonPositiveReferenceThresholdIsRejected(){
        var properties=new AlgorithmProperties();properties.setMinimumEvidence(0);
        assertThatThrownBy(properties::validatedMinimumEvidence).isInstanceOf(IllegalStateException.class);
        properties.setMinimumEvidence(Double.NaN);
        assertThatThrownBy(properties::validatedMinimumEvidence).isInstanceOf(IllegalStateException.class);
    }

    @Test void controlledCounterpartyCannotRaiseOrLowerARealUsersReputation(){
        when(users.controlledAccountIds()).thenReturn(Set.of(2L));
        var negative=new CreditEvent();negative.setUserId(1L);negative.setCounterpartyId(2L);negative.setOrderId(11L);negative.setCaseId(20L);negative.setEventType("PENALTY");negative.setCreatedAt(clock.now());
        when(events.findByUserIdOrderByIdAsc(1L)).thenReturn(List.of(reward(1,11,false),negative));
        when(settlements.findForUser(1L)).thenReturn(List.of(settlement(11,"REWARDED",8)));
        assertThat(service.score(1L).positiveRecords()).isZero();assertThat(service.score(1L).negativeRecords()).isZero();assertThat(service.score(1L).score()).isEqualTo(50);
    }
    @Test void controlledActorsStillHaveAnIsolatedAcceptanceProjection(){
        when(users.controlledAccountIds()).thenReturn(Set.of(1L,2L));
        when(events.findByUserIdOrderByIdAsc(1L)).thenReturn(List.of(reward(1,11,false)));
        when(settlements.findForUser(1L)).thenReturn(List.of(settlement(11,"REWARDED",8)));
        assertThat(service.score(1L).positiveRecords()).isEqualTo(1);
    }
}
