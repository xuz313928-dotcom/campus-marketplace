package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.request.PaymentCallbackRequest;
import com.campus.marketplace.common.dto.response.OrderResponse;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.service.*;
import com.campus.marketplace.service.impl.AlipayPaymentService;
import org.junit.jupiter.api.*;
import org.springframework.test.util.ReflectionTestUtils;
import java.math.BigDecimal;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class PaymentSandboxSyncTest {
    OrderService orders=mock(OrderService.class);RefundService refunds=mock(RefundService.class);
    AlipayPaymentService alipay=mock(AlipayPaymentService.class);
    PaymentController controller=new PaymentController(orders,refunds);
    OrderResponse order(OrderStatus status){return OrderResponse.builder().orderNo("O1").actualAmount(new BigDecimal("12.34")).paymentMethod("ALIPAY").status(status).build();}
    @BeforeEach void setup(){ReflectionTestUtils.setField(controller,"alipayPaymentService",alipay);}
    @Test void authorizedPaidQueryReusesIdempotentOrderCallback(){
        when(orders.getOrderDetail("O1")).thenReturn(order(OrderStatus.PENDING_PAYMENT),order(OrderStatus.PAID));
        when(alipay.queryPayment("O1")).thenReturn(new AlipayPaymentService.TradeQuery("TRADE_SUCCESS","T1",new BigDecimal("12.34")));
        when(orders.handlePaymentCallback(any(),eq(true))).thenReturn(true);
        var result=controller.syncPaymentStatus("O1").getData();assertThat(result.status()).isEqualTo("SUCCESS");
        verify(orders).handlePaymentCallback(new PaymentCallbackRequest("O1","T1",new BigDecimal("12.34"),"SUCCESS",null),true);
    }
    @Test void forbiddenCallerNeverQueriesProvider(){
        when(orders.getOrderDetail("O1")).thenThrow(new BusinessException(ErrorCode.FORBIDDEN));
        assertThatThrownBy(()->controller.syncPaymentStatus("O1")).isInstanceOf(BusinessException.class);verifyNoInteractions(alipay);
    }
    @Test void pendingClosedAndMissingTradesDoNotWritePayment(){
        when(orders.getOrderDetail("O1")).thenReturn(order(OrderStatus.PENDING_PAYMENT));
        for(String status:new String[]{"WAIT_BUYER_PAY","TRADE_CLOSED","NOT_FOUND"}){
            when(alipay.queryPayment("O1")).thenReturn(new AlipayPaymentService.TradeQuery(status,null,null));
            assertThat(controller.syncPaymentStatus("O1").getData().status()).isEqualTo("PENDING");
        }
        verify(orders,never()).handlePaymentCallback(any(),anyBoolean());
    }
    @Test void cancelledOrRefundedOrderIsNotReopened(){
        when(orders.getOrderDetail("O1")).thenReturn(order(OrderStatus.CANCELLED));
        assertThat(controller.syncPaymentStatus("O1").getData().status()).isEqualTo("FAILED");
        when(orders.getOrderDetail("O1")).thenReturn(order(OrderStatus.REFUNDED));
        assertThat(controller.syncPaymentStatus("O1").getData().status()).isEqualTo("REFUNDED");verifyNoInteractions(alipay);
    }
    @Test void amountMismatchCannotWritePayment(){
        when(orders.getOrderDetail("O1")).thenReturn(order(OrderStatus.PENDING_PAYMENT));
        when(alipay.queryPayment("O1")).thenReturn(new AlipayPaymentService.TradeQuery("TRADE_SUCCESS","T1",BigDecimal.ONE));
        assertThatThrownBy(()->controller.syncPaymentStatus("O1")).isInstanceOf(BusinessException.class);
        verify(orders,never()).handlePaymentCallback(any(),anyBoolean());
    }
    @Test void concurrentCancellationCannotReportSuccess(){
        when(orders.getOrderDetail("O1")).thenReturn(order(OrderStatus.PENDING_PAYMENT));
        when(alipay.queryPayment("O1")).thenReturn(new AlipayPaymentService.TradeQuery("TRADE_SUCCESS","T1",new BigDecimal("12.34")));
        when(orders.handlePaymentCallback(any(),eq(true))).thenReturn(false);
        assertThatThrownBy(()->controller.syncPaymentStatus("O1")).isInstanceOf(BusinessException.class).hasMessageContaining("平台订单状态");
    }
    @Test void orderWithoutPaymentAttemptDoesNotQueryProvider(){
        when(orders.getOrderDetail("O1")).thenReturn(OrderResponse.builder().orderNo("O1").status(OrderStatus.PENDING_PAYMENT).build());
        assertThat(controller.syncPaymentStatus("O1").getData().channelStatus()).isEqualTo("NOT_CREATED");verifyNoInteractions(alipay);
    }
}