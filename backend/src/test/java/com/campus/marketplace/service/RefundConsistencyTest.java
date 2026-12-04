package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.RefundServiceImpl;
import com.campus.marketplace.service.impl.RefundChannelException;
import com.campus.marketplace.service.meetup.CreditSettlementService;
import org.junit.jupiter.api.*;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import java.math.BigDecimal;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

/** Real H2 transactions verify that channel failure remains retryable after the API throws. */
class RefundConsistencyTest {
    RefundRequestRepository refunds=mock(RefundRequestRepository.class);
    PaymentLogRepository logs=mock(PaymentLogRepository.class);
    OrderRepository orders=mock(OrderRepository.class);
    UserRepository users=mock(UserRepository.class);
    PaymentService payments=mock(PaymentService.class);
    NotificationService notifications=mock(NotificationService.class);
    AuditLogService audits=mock(AuditLogService.class);
    CreditSettlementService credit=mock(CreditSettlementService.class);
    DisputeRepository disputes=mock(DisputeRepository.class);
    DisputeArbitrationRepository arbitrations=mock(DisputeArbitrationRepository.class);
    com.campus.marketplace.service.meetup.OnlineCompletionService completion=mock(com.campus.marketplace.service.meetup.OnlineCompletionService.class);
    final com.campus.marketplace.service.meetup.CreditPolicy policy=new com.campus.marketplace.service.meetup.CreditPolicy(
            java.time.Clock.fixed(java.time.Instant.parse("2026-10-19T04:00:00Z"),java.time.ZoneId.of("Asia/Shanghai")));
    JdbcTemplate jdbc;
    RefundService service;
    Order order;
    @BeforeEach void setup() {
        var ds=new DriverManagerDataSource("jdbc:h2:mem:refund-"+UUID.randomUUID()+";DB_CLOSE_DELAY=-1","sa","");
        jdbc=new JdbcTemplate(ds);
        jdbc.execute("create table refund_state (refund_no varchar(50) primary key, state varchar(20), attempts int, error_text varchar(255), dispute_id bigint, amount decimal(10,2))");
        jdbc.update("insert into refund_state values ('R1','APPLIED',0,null,null,28.50)");
        order=Order.builder().orderNo("O1").buyerId(1L).sellerId(2L).status(OrderStatus.COMPLETED)
                .paymentMethod("ALIPAY").paymentTransactionId("T1").actualAmount(new BigDecimal("28.50")).build(); order.setId(3L);
        when(orders.lockByOrderNo("O1")).thenReturn(Optional.of(order));
        when(refunds.findOrderNoByRefundNo("R1")).thenReturn(Optional.of("O1"));
        when(refunds.lockByRefundNo("R1")).thenAnswer(i -> Optional.of(stored()));
        when(refunds.save(any())).thenAnswer(i -> {
            RefundRequest r=i.getArgument(0);
            jdbc.update("merge into refund_state key(refund_no) values (?,?,?,?,?,?)",r.getRefundNo(),r.getStatus().name(),r.getRetryCount(),r.getLastError(),r.getDisputeId(),r.getAmount());
            return r;
        });
        var target=new RefundServiceImpl(refunds,logs,orders,users,payments,notifications,audits,credit,completion,policy,disputes,arbitrations);
        var factory=new ProxyFactory(target);
        factory.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(ds),new AnnotationTransactionAttributeSource()));
        service=(RefundService)factory.getProxy();
    }
    RefundRequest stored() {
        return jdbc.queryForObject("select * from refund_state where refund_no='R1'",(rs,n) -> RefundRequest.builder()
                .refundNo("R1").orderNo("O1").channel("ALIPAY").applicantId(1L).amount(rs.getBigDecimal("amount")).disputeId(rs.getObject("dispute_id",Long.class))
                .status(RefundStatus.valueOf(rs.getString("state"))).retryCount(rs.getInt("attempts")).lastError(rs.getString("error_text")).build());
    }
    Map<String,String> payload(String amount) {
        return Map.of("out_request_no","R1","refund_amount",amount,"trade_no","T1");
    }
    @Test void failedChannelStateCommitsThenSameRefundNumberRetriesAndCompletesOnce() {
        when(payments.refund(order,new BigDecimal("28.50"),PaymentMethod.ALIPAY,"R1")).thenReturn(false,true);
        assertThatThrownBy(() -> service.approveAndRefund("R1")).isInstanceOf(RefundChannelException.class);
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.FAILED);
        assertThat(stored().getRetryCount()).isEqualTo(1);
        assertThat(stored().getLastError()).isNotBlank();
        service.approveAndRefund("R1"); service.approveAndRefund("R1");
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.REFUNDED); assertThat(order.getStatus()).isEqualTo(OrderStatus.REFUNDED);
        verify(payments,times(2)).refund(order,new BigDecimal("28.50"),PaymentMethod.ALIPAY,"R1");
        verify(credit,times(1)).revokeRewards("ONLINE",3L,"退款完成，撤销履约奖励");
        verify(logs,times(2)).save(any());
    }
    @Test void channelExceptionAlsoPersistsFailure() {
        when(payments.refund(any(),any(),any(),eq("R1"))).thenThrow(new IllegalStateException("timeout"));
        assertThatThrownBy(() -> service.approveAndRefund("R1")).isInstanceOf(RefundChannelException.class);
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.FAILED);
    }
    @Test void databaseOrCreditFailureRollsBackLocalCompletionForSafeRetry() {
        when(payments.refund(any(),any(),any(),eq("R1"))).thenReturn(true);
        doThrow(new IllegalStateException("credit unavailable")).when(credit).revokeRewards(anyString(),anyLong(),anyString());
        assertThatThrownBy(() -> service.approveAndRefund("R1")).isInstanceOf(IllegalStateException.class);
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.APPLIED);
    }
    @Test void lateFailureAndDuplicateSuccessCannotDowngradeConfirmedRefund() {
        jdbc.update("update refund_state set state='PROCESSING'");
        assertThat(service.handleRefundCallback("O1","ALIPAY",true,payload("28.50"))).isTrue();
        assertThat(service.handleRefundCallback("O1","ALIPAY",false,payload("28.50"))).isTrue();
        assertThat(service.handleRefundCallback("O1","ALIPAY",true,payload("28.50"))).isTrue();
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.REFUNDED);
        verify(credit,times(1)).revokeRewards(anyString(),anyLong(),anyString()); verify(logs,times(1)).save(any());
    }
    @Test void wrongRefundAmountOrTransactionDoesNotAlterRefund() {
        jdbc.update("update refund_state set state='PROCESSING'");
        assertThat(service.handleRefundCallback("O1","ALIPAY",true,payload("0.01"))).isFalse();
        assertThat(service.handleRefundCallback("O1","ALIPAY",true,Map.of("out_request_no","R1","refund_amount","28.50","trade_no","OTHER"))).isFalse();
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.PROCESSING); verifyNoInteractions(credit);
    }
    @Test void completedAndShippedOrdersCanApplyForAfterSales() {
        User buyer=User.builder().username("buyer").build(); buyer.setId(1L);
        when(users.findByUsername("buyer")).thenReturn(Optional.of(buyer));
        try(var sec=mockStatic(SecurityUtil.class)) {
            sec.when(SecurityUtil::getCurrentUsername).thenReturn("buyer");
            String completed=service.applyRefund("O1","商品存在瑕疵",Map.of());
            assertThat(completed).startsWith("RFD");
            order.setStatus(OrderStatus.SHIPPED);
            assertThat(service.applyRefund("O1","申请退货",Map.of())).startsWith("RFD");
        }
    }
    @Test void afterSalesDeadlineIsInclusiveAndUsesConfiguredPeriod() {
        policy.setAfterSalesPeriod(java.time.Duration.ofDays(3));
        User buyer=User.builder().username("buyer").build(); buyer.setId(1L);
        when(users.findByUsername("buyer")).thenReturn(Optional.of(buyer));
        try(var sec=mockStatic(SecurityUtil.class)) {
            sec.when(SecurityUtil::getCurrentUsername).thenReturn("buyer");
            order.setCompletedAt(policy.now().minusDays(3).plusNanos(1));
            assertThat(service.applyRefund("O1","期限前申请售后",Map.of())).startsWith("RFD");
            order.setCompletedAt(policy.now().minusDays(3));
            assertThat(service.applyRefund("O1","截止时申请售后",Map.of())).startsWith("RFD");
            clearInvocations(refunds);
            order.setCompletedAt(policy.now().minusDays(3).minusNanos(1));
            assertThatThrownBy(() -> service.applyRefund("O1","期限后申请售后",Map.of()))
                    .isInstanceOf(BusinessException.class).hasMessageContaining("售后申请期限");
            verify(refunds,never()).save(any());
        }
    }
    @Test void unfinishedOrderHasNoCompletionBasedDeadlineAndActiveRefundRemainsIdempotent() {
        User buyer=User.builder().username("buyer").build(); buyer.setId(1L);
        when(users.findByUsername("buyer")).thenReturn(Optional.of(buyer));
        try(var sec=mockStatic(SecurityUtil.class)) {
            sec.when(SecurityUtil::getCurrentUsername).thenReturn("buyer");
            order.setStatus(OrderStatus.SHIPPED); order.setCompletedAt(null);
            assertThat(service.applyRefund("O1","尚未完成交易申请",Map.of())).startsWith("RFD");
            order.setStatus(OrderStatus.COMPLETED); order.setCompletedAt(policy.now().minusDays(60));
            when(refunds.findByOrderNo("O1")).thenReturn(Optional.of(stored()));
            assertThat(service.applyRefund("O1","再次查询已受理申请",Map.of())).isEqualTo("R1");
        }
    }
    Dispute linkedDispute;
    DisputeArbitration linkedArbitration;
    void prepareArbitration() {
        User admin=User.builder().username("admin").build(); admin.setId(99L);
        when(users.findByUsername("admin")).thenReturn(Optional.of(admin));
        linkedDispute=Dispute.builder().orderId(3L).status(DisputeStatus.ARBITRATING).build(); linkedDispute.setId(9L);
        linkedArbitration=DisputeArbitration.builder().disputeId(9L).result(ArbitrationResult.PARTIAL_REFUND)
                .refundAmount(new BigDecimal("10.00")).executed(false).build();
        when(disputes.findById(9L)).thenReturn(Optional.of(linkedDispute));
        when(arbitrations.findByDisputeId(9L)).thenReturn(Optional.of(linkedArbitration));
        when(refunds.findByOrderNo("O1")).thenAnswer(i->Optional.of(stored()));
    }
    @Test void arbitrationCreatesPartialRefundWithoutChannelCallAndKeepsStableNumber() {
        prepareArbitration();
        try(var sec=mockStatic(SecurityUtil.class)) {
            sec.when(SecurityUtil::getCurrentUsername).thenReturn("admin"); sec.when(()->SecurityUtil.hasRole("ADMIN")).thenReturn(true);
            assertThat(service.createArbitrationRefund("O1",new BigDecimal("10.00"),9L,"仲裁确认部分退款")).isEqualTo("R1");
            assertThat(service.createArbitrationRefund("O1",new BigDecimal("10.00"),9L,"重复提交相同裁决")).isEqualTo("R1");
        }
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.APPLIED);
        assertThat(stored().getDisputeId()).isEqualTo(9L); assertThat(stored().getAmount()).isEqualByComparingTo("10.00");
        verify(refunds,times(1)).save(any()); verifyNoInteractions(payments);
        assertThat(linkedDispute.getStatus()).isEqualTo(DisputeStatus.ARBITRATING);
    }
    @Test void partialRefundFailureStaysPendingThenRetryClosesDisputeOnlyAfterChannelSuccess() {
        prepareArbitration(); jdbc.update("update refund_state set dispute_id=9,amount=10.00");
        when(payments.refund(order,new BigDecimal("10.00"),PaymentMethod.ALIPAY,"R1")).thenReturn(false,true);
        assertThatThrownBy(()->service.approveAndRefund("R1")).isInstanceOf(RefundChannelException.class);
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.FAILED);
        assertThat(linkedDispute.getStatus()).isEqualTo(DisputeStatus.ARBITRATING);
        assertThat(linkedArbitration.isExecuted()).isFalse();
        verify(disputes,never()).save(any()); verify(arbitrations,never()).save(any());
        service.approveAndRefund("R1"); service.approveAndRefund("R1");
        assertThat(linkedDispute.getStatus()).isEqualTo(DisputeStatus.COMPLETED);
        assertThat(linkedDispute.getCompletedAt()).isEqualTo(policy.now());
        assertThat(linkedArbitration.isExecuted()).isTrue();
        assertThat(linkedArbitration.getExecutionNote()).contains("R1","10.00");
        verify(payments,times(2)).refund(order,new BigDecimal("10.00"),PaymentMethod.ALIPAY,"R1");
        verify(disputes,times(1)).save(linkedDispute); verify(arbitrations,times(1)).save(linkedArbitration);
        verify(credit,times(1)).revokeRewards("ONLINE",3L,"退款完成，撤销履约奖励");
    }
    @Test void partialRefundCallbackChecksExactAmountAndClosesLinkedCaseOnlyOnce() {
        prepareArbitration(); jdbc.update("update refund_state set state='PROCESSING',dispute_id=9,amount=10.00");
        assertThat(service.handleRefundCallback("O1","ALIPAY",true,payload("28.50"))).isFalse();
        assertThat(linkedDispute.getStatus()).isEqualTo(DisputeStatus.ARBITRATING);
        assertThat(service.handleRefundCallback("O1","ALIPAY",true,payload("10.00"))).isTrue();
        assertThat(service.handleRefundCallback("O1","ALIPAY",false,payload("10.00"))).isTrue();
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.REFUNDED);
        verify(disputes,times(1)).save(linkedDispute); verify(arbitrations,times(1)).save(linkedArbitration);
    }
    @Test void attemptedRefundAmountCannotBeChangedAndArbitrationRefundCannotBeRejected() {
        prepareArbitration(); jdbc.update("update refund_state set dispute_id=9,amount=10.00");
        assertThatThrownBy(()->service.reject("R1","改成拒绝退款")).isInstanceOf(BusinessException.class);
        linkedArbitration.setRefundAmount(new BigDecimal("12.00"));
        try(var sec=mockStatic(SecurityUtil.class)) {
            sec.when(SecurityUtil::getCurrentUsername).thenReturn("admin"); sec.when(()->SecurityUtil.hasRole("ADMIN")).thenReturn(true);
            for(String status:List.of("PROCESSING","FAILED","REFUNDED")) {
                jdbc.update("update refund_state set state=?,attempts=1",status);
                assertThatThrownBy(()->service.createArbitrationRefund("O1",new BigDecimal("12.00"),9L,"不能更改渠道退款金额"))
                        .isInstanceOf(BusinessException.class);
                assertThat(stored().getAmount()).isEqualByComparingTo("10.00");
            }
        }
        verifyNoInteractions(payments);
    }
    @Test void arbitrationRefundRejectsInvalidAmountWrongOrderAndSelfDealing() {
        prepareArbitration();
        try(var sec=mockStatic(SecurityUtil.class)) {
            sec.when(SecurityUtil::getCurrentUsername).thenReturn("admin");
            assertThatThrownBy(()->service.createArbitrationRefund("O1",new BigDecimal("10.00"),9L,"未授权用户申请"))
                    .isInstanceOf(BusinessException.class);
            sec.when(()->SecurityUtil.hasRole("ADMIN")).thenReturn(true);
            for(BigDecimal invalid:List.of(BigDecimal.ZERO,new BigDecimal("-1"),new BigDecimal("28.51"),new BigDecimal("0.001"))) {
                assertThatThrownBy(()->service.createArbitrationRefund("O1",invalid,9L,"金额边界验证")).isInstanceOf(BusinessException.class);
            }
            linkedDispute.setOrderId(123L);
            assertThatThrownBy(()->service.createArbitrationRefund("O1",new BigDecimal("10.00"),9L,"错误订单关联")).isInstanceOf(BusinessException.class);
            linkedDispute.setOrderId(3L);
            User participant=User.builder().username("admin").build(); participant.setId(1L);
            when(users.findByUsername("admin")).thenReturn(Optional.of(participant));
            assertThatThrownBy(()->service.createArbitrationRefund("O1",new BigDecimal("10.00"),9L,"管理员不能裁决自己交易"))
                    .isInstanceOf(BusinessException.class);
        }
        verify(refunds,never()).save(any()); verifyNoInteractions(payments);
    }
    @Test void processingRefundCannotBeRejectedAndAnotherChannelIsUnavailable() {
        jdbc.update("update refund_state set state='FAILED'");
        assertThatThrownBy(() -> service.reject("R1","拒绝")).isInstanceOf(BusinessException.class);
        order.setPaymentMethod("WECHAT");
        assertThatThrownBy(() -> service.approveAndRefund("R1")).isInstanceOf(BusinessException.class);
        verifyNoInteractions(payments);
    }
    @Test void partialRefundPreservesCompletedOrderStatusAndRevokesCreditOnce() {
        jdbc.update("update refund_state set amount=10.00");
        when(payments.refund(order,new BigDecimal("10.00"),PaymentMethod.ALIPAY,"R1")).thenReturn(true);
        service.approveAndRefund("R1");service.approveAndRefund("R1");
        assertThat(stored().getStatus()).isEqualTo(RefundStatus.REFUNDED);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.COMPLETED);
        verify(payments,times(1)).refund(order,new BigDecimal("10.00"),PaymentMethod.ALIPAY,"R1");
        verify(credit,times(1)).revokeRewards("ONLINE",3L,"退款完成，撤销履约奖励");
    }
}
