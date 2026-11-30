package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.*;
import com.campus.marketplace.service.impl.CreditServiceImpl;
import com.campus.marketplace.service.meetup.*;
import org.junit.jupiter.api.Test;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class CreditStatisticsAvailabilityTest {
    final BayesianCreditService credit=mock(BayesianCreditService.class);
    final OrderRepository orders=mock(OrderRepository.class);
    final UserRepository users=mock(UserRepository.class);
    final MeetupReservationRepository meetups=mock(MeetupReservationRepository.class);
    final MeetupReviewRepository offline=mock(MeetupReviewRepository.class);
    final ReviewRepository online=mock(ReviewRepository.class);
    final CreditPolicy policy=new CreditPolicy(Clock.fixed(Instant.parse("2026-10-22T00:00:00Z"),ZoneId.of("Asia/Shanghai")));
    CreditServiceImpl service(){
        var user=User.builder().username("unit-user").build();user.setId(1L);when(users.findById(1L)).thenReturn(Optional.of(user));
        when(credit.minimumEvidence()).thenReturn(3d);
        when(credit.score(1L)).thenReturn(BayesianCredit.calculate(List.of(),policy.now(),60,3));
        return new CreditServiceImpl(credit,orders,mock(ReviewStatisticsService.class),users,mock(CreditAccountRepository.class),
            mock(CreditEventRepository.class),mock(CreditLedgerService.class),meetups,offline,online,policy);
    }
    @Test void absentStatisticsRemainMissingRatherThanFakeZero(){
        var result=service().getMyCredit(1L);
        assertThat(result.getPositiveRate()).isNull();
        assertThat(result.getAvgResponseTime()).isNull();
        assertThat(result.getAsOf()).isEqualTo(policy.now());
        assertThat(result.getBayesianScore()).isEqualTo(50);
        assertThat(result.getInsufficientEvidence()).isTrue();
    }
    @Test void publicStarRateUsesRealSampleCountWithoutChangingCredit(){
        when(online.findPublicIncoming(eq(1L),any())).thenReturn(List.of(Review.builder().rating(5).build(),Review.builder().rating(2).build()));
        var result=service().getUserCredit(1L);
        assertThat(result.getPositiveRate()).isEqualTo(.5);
        assertThat(result.getBayesianScore()).isEqualTo(50);
    }
    @Test void identityChecksDoNotAwardPointsOrInventSchoolVerification(){
        var target=service();var user=User.builder().username("verified-user").emailVerified(true).phoneVerified(false).build();user.setId(1L);
        when(users.findById(1L)).thenReturn(Optional.of(user));
        var result=target.getMyCredit(1L);
        assertThat(result.getBayesianScore()).isEqualTo(50);
        assertThat(result.getGrowth().getEmailVerified()).isTrue();assertThat(result.getGrowth().getPhoneVerified()).isFalse();
        assertThat(result.getGrowth().getReferenceProgress()).isZero();assertThat(result.getGrowth().getRecordStatus()).isEqualTo("LIMITED");
        assertThat(result.getGrowth().getObservationDays()).isEqualTo(7);
    }
    @Test void referenceProgressUsesEffectiveEvidenceRatherThanAnArbitraryBonus(){
        var target=service();when(credit.score(1L)).thenReturn(new BayesianCredit.Score(66.51,.99,0,.99,1,0,60,true));
        var result=target.getMyCredit(1L);
        assertThat(result.getGrowth().getReferenceProgress()).isEqualTo(33);
        assertThat(result.getGrowth().getMinimumEvidence()).isEqualTo(3);
        assertThat(result.getFulfillmentPoints()).isEqualTo(1);assertThat(result.getBayesianScore()).isEqualTo(66.51);
    }
    @Test void enoughNegativeRecordsImproveReferenceQuantityWithoutBeingCalledGoodCredit(){
        var target=service();when(credit.score(1L)).thenReturn(new BayesianCredit.Score(100d/7,0,5,5,0,5,60,false));
        var result=target.getMyCredit(1L);
        assertThat(result.getGrowth().getReferenceProgress()).isEqualTo(100);assertThat(result.getGrowth().getRecordStatus()).isEqualTo("REFERENCE");
        assertThat(result.getPenaltyPoints()).isEqualTo(5);assertThat(result.getBayesianScore()).isLessThan(20);
    }

}
