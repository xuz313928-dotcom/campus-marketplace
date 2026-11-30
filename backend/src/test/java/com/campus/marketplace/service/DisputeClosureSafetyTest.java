package com.campus.marketplace.service;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.dto.request.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.*;
import com.campus.marketplace.service.meetup.*;
import com.campus.marketplace.websocket.DisputeWebSocketHandler;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import java.time.*;
import java.util.*;
import java.math.BigDecimal;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.assertj.core.api.Assertions.*;
@ExtendWith(MockitoExtension.class)
class DisputeClosureSafetyTest {
    @Mock DisputeRepository disputes; @Mock OrderRepository orders; @Mock UserRepository users;
    @Mock DisputeNegotiationRepository negotiations; @Mock DisputeArbitrationRepository arbitrations;
    @Mock NotificationService notifications; @Mock AuditLogService audit; @Mock DisputeWebSocketHandler websocket;
    @Mock OnlineCompletionService completion; @Mock CreditLedgerService ledger; @Mock CreditSettlementService settlements;
    @Mock RefundService refunds;
    CreditPolicy policy=new CreditPolicy(Clock.fixed(Instant.parse("2026-09-10T00:00:00Z"),ZoneId.of("Asia/Shanghai")));
    DisputeServiceImpl disputeService; DisputeNegotiationServiceImpl negotiationService; DisputeArbitrationServiceImpl arbitrationService;
    Dispute dispute; Order order;
    @BeforeEach void setup(){
        disputeService=new DisputeServiceImpl(policy,completion,disputes,orders,users,websocket,audit,notifications);
        negotiationService=new DisputeNegotiationServiceImpl(negotiations,disputes,notifications,orders,completion,policy);
        arbitrationService=new DisputeArbitrationServiceImpl(arbitrations,disputes,notifications,refunds,audit,orders,ledger,settlements,policy,completion);
        order=new Order();order.setId(1L);order.setOrderNo("ORDER-1");order.setBuyerId(10L);order.setSellerId(20L);order.setStatus(OrderStatus.DELIVERED);order.setActualAmount(new BigDecimal("100.00"));
        dispute=Dispute.builder().orderId(1L).initiatorId(10L).respondentId(20L).initiatorRole(DisputeRole.BUYER).status(DisputeStatus.NEGOTIATING).build();dispute.setId(2L);
        lenient().when(disputes.findOrderId(2L)).thenReturn(Optional.of(1L));lenient().when(disputes.findById(2L)).thenReturn(Optional.of(dispute));lenient().when(orders.lockById(1L)).thenReturn(Optional.of(order));
        lenient().when(disputes.saveAndFlush(any())).thenAnswer(i->i.getArgument(0));
    }
    @AfterEach void cleanup(){SecurityContextHolder.clearContext();}
    private void login(Long user,boolean admin){SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user,"n/a",List.of(new SimpleGrantedAuthority(admin?"ROLE_ADMIN":"ROLE_USER"))));}
    private void proposal(BigDecimal amount){
        var p=DisputeNegotiation.builder().disputeId(2L).senderId(10L).proposalStatus(ProposalStatus.PENDING).proposedRefundAmount(amount).build();p.setId(3L);
        when(negotiations.findDisputeId(3L)).thenReturn(Optional.of(2L));when(negotiations.findById(3L)).thenReturn(Optional.of(p));
    }
    @Test void acceptedMoneyProposalStaysUnresolvedUntilPlatformRefund(){
        proposal(new BigDecimal("20.00"));negotiationService.respondToProposal(new RespondProposalRequest(3L,true,"同意"),20L);
        assertThat(dispute.getStatus()).isEqualTo(DisputeStatus.PENDING_ARBITRATION);assertThat(dispute.getCompletedAt()).isNull();verifyNoInteractions(completion);
    }
    @Test void acceptedZeroMoneyAgreementCanResumeCompletion(){
        proposal(BigDecimal.ZERO);negotiationService.respondToProposal(new RespondProposalRequest(3L,true,"同意"),20L);
        assertThat(dispute.getStatus()).isEqualTo(DisputeStatus.COMPLETED);verify(completion).completeIfReady(order);
    }
    @Test void overdueArbitrationReturnsToQueueInsteadOfClosing(){
        dispute.setStatus(DisputeStatus.ARBITRATING);dispute.setArbitratorId(99L);dispute.setArbitrationDeadline(policy.now().minusDays(1));when(disputes.findExpiredArbitrationIds(policy.now())).thenReturn(List.of(2L));
        assertThat(disputeService.markExpiredArbitrations()).isEqualTo(1);assertThat(dispute.getStatus()).isEqualTo(DisputeStatus.PENDING_ARBITRATION);assertThat(dispute.getArbitratorId()).isNull();assertThat(dispute.getClosedAt()).isNull();
    }
    @Test void overduePendingRefundIsNotSilentlyClosed(){
        dispute.setStatus(DisputeStatus.ARBITRATING);dispute.setArbitrationResult(ArbitrationResult.FULL_REFUND);dispute.setArbitrationDeadline(policy.now().minusDays(1));when(disputes.findExpiredArbitrationIds(policy.now())).thenReturn(List.of(2L));
        assertThat(disputeService.markExpiredArbitrations()).isZero();assertThat(dispute.getStatus()).isEqualTo(DisputeStatus.ARBITRATING);
    }
    @Test void refundDecisionCreatesRealRequestAndKeepsDisputeOpen(){
        dispute.setStatus(DisputeStatus.ARBITRATING);dispute.setArbitratorId(99L);when(arbitrations.save(any())).thenAnswer(i->{DisputeArbitration a=i.getArgument(0);a.setId(4L);return a;});
        var request=ArbitrateDisputeRequest.builder().disputeId(2L).result(ArbitrationResult.PARTIAL_REFUND).refundAmount(new BigDecimal("20.00")).reason("经核对双方提交的证据，判定部分退款二十元").build();
        arbitrationService.submitArbitration(request,99L);verify(refunds).createArbitrationRefund("ORDER-1",new BigDecimal("20.00"),2L,request.getReason());
        assertThat(dispute.getStatus()).isEqualTo(DisputeStatus.ARBITRATING);assertThat(dispute.getCompletedAt()).isNull();
    }
    @Test void executionCannotBeMarkedBeforeSuccessfulRefund(){
        login(99L,true);var a=DisputeArbitration.builder().disputeId(2L).result(ArbitrationResult.FULL_REFUND).executed(false).build();
        when(arbitrations.findDisputeId(4L)).thenReturn(Optional.of(2L));when(arbitrations.findById(4L)).thenReturn(Optional.of(a));
        assertThatThrownBy(()->arbitrationService.markExecuted(4L,"操作完成")).isInstanceOf(BusinessException.class);verify(arbitrations,never()).save(any());
    }
    @Test void unrelatedUserCannotReadDispute(){login(30L,false);assertThatThrownBy(()->disputeService.getDisputeDetail(2L)).isInstanceOf(BusinessException.class);}
    @Test void partyAdministratorCannotCloseOwnCase(){login(10L,true);assertThatThrownBy(()->disputeService.closeDispute(2L,"关闭")).isInstanceOf(BusinessException.class);verifyNoInteractions(completion);}
}
