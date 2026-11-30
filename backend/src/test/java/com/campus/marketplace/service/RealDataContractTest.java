package com.campus.marketplace.service;

import com.alipay.api.AlipayClient;
import com.campus.marketplace.common.config.AlipayConfig;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.logistics.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class RealDataContractTest {
    @Test void missingProviderPreservesOnlySubmittedShipment() {
        var repo=mock(LogisticsRepository.class);
        when(repo.findByOrderId(10L)).thenReturn(Optional.empty());
        when(repo.save(any(Logistics.class))).thenAnswer(i -> i.getArgument(0));
        var service=new LogisticsServiceImpl(repo,new LogisticsProviderFactory(List.of()),mock(OrderRepository.class),null);
        var result=service.createLogistics(10L,"SF1234567890",LogisticsCompany.SHUNFENG);
        assertThat(result.getStatus()).isEqualTo(LogisticsStatus.PENDING);
        assertThat(result.getActualDeliveryTime()).isNull();
        assertThat(result.getEstimatedDeliveryTime()).isNull();
        assertThat(result.getTrackRecords()).isNullOrEmpty();
        assertThat(result.getTrackingAvailable()).isFalse();
        assertThat(result.getSyncCount()).isZero();
    }
    @Test void unsupportedSyncCannotInventProgress() {
        var repo=mock(LogisticsRepository.class);
        var record=Logistics.builder().orderId(10L).trackingNumber("SF1234567890")
                .logisticsCompany(LogisticsCompany.SHUNFENG).status(LogisticsStatus.PENDING).build();
        when(repo.findByOrderId(10L)).thenReturn(Optional.of(record));
        var service=new LogisticsServiceImpl(repo,new LogisticsProviderFactory(List.of()),mock(OrderRepository.class),null);
        assertThatThrownBy(() -> service.syncLogistics(10L)).isInstanceOf(BusinessException.class).hasMessageContaining("未配置");
        verify(repo,never()).save(any());
        assertThat(record.getStatus()).isEqualTo(LogisticsStatus.PENDING);
    }
    @Test void absentRatingsAndDeliverySamplesRemainUnknown() {
        var repo=mock(LogisticsRepository.class);
        var service=new LogisticsServiceImpl(repo,new LogisticsProviderFactory(List.of()),mock(OrderRepository.class),null);
        var stats=service.getLogisticsStatistics(LocalDate.now().atStartOfDay(),LocalDateTime.now());
        assertThat(stats.getTotalOrders()).isZero();
        assertThat(stats.getUserRating().values()).allMatch(Objects::isNull);
        assertThat(stats.getAverageDeliveryTime().values()).allMatch(Objects::isNull);
    }
    @Test void merchantMetricsUseOwnOrdersAndRecordedDurations() {
        var orders=mock(OrderRepository.class);var views=mock(ViewLogRepository.class);
        var paid=Order.builder().sellerId(7L).goodsId(12L).status(OrderStatus.PAID).actualAmount(new BigDecimal("19.80")).build();
        var unpaid=Order.builder().sellerId(7L).goodsId(13L).status(OrderStatus.PENDING_PAYMENT).actualAmount(new BigDecimal("999")).build();
        when(orders.findBySellerIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(eq(7L),any(),any())).thenReturn(List.of(paid,unpaid));
        var a=ViewLog.builder().userId(8L).goodsId(12L).viewDuration(10).sourcePage("搜索").build();
        var b=ViewLog.builder().userId(8L).goodsId(12L).viewDuration(30).build();
        var c=ViewLog.builder().userId(9L).goodsId(13L).build();
        a.setCreatedAt(LocalDate.now().atTime(9,0));b.setCreatedAt(LocalDate.now().atTime(9,15));c.setCreatedAt(LocalDate.now().atTime(16,0));
        when(views.findMerchantViews(eq(7L),any(),any())).thenReturn(List.of(a,b,c));
        when(views.findPreviousVisitors(eq(7L),any())).thenReturn(List.of(8L));
        var service=new MerchantDashboardServiceImpl(mock(MerchantDashboardRepository.class),orders,mock(GoodsRepository.class),views);
        var today=service.getTodayOverview(7L);
        assertThat(today.get("salesAmount")).isEqualTo(new BigDecimal("19.80"));
        assertThat(today.get("orderCount")).isEqualTo(2);
        assertThat(today.get("visitorCount")).isEqualTo(2);
        assertThat(today.get("newVisitorCount")).isEqualTo(1);
        assertThat(today.get("conversionRate")).isNull();
        var analysis=service.getVisitorAnalysis(7L);
        assertThat(analysis.get("avgStayTime")).isEqualTo(20.0);
        assertThat(analysis.get("peakHours")).isEqualTo(List.of(9,16));
        verify(orders,never()).findAll();
    }
    @Test void missingVisitDurationsDoNotBecomeTwoMinutes() {
        var service=new MerchantDashboardServiceImpl(mock(MerchantDashboardRepository.class),mock(OrderRepository.class),
                mock(GoodsRepository.class),mock(ViewLogRepository.class));
        var analysis=service.getVisitorAnalysis(1L);
        assertThat(analysis.get("avgStayTime")).isNull();
        assertThat(analysis.get("sources")).isEqualTo(List.of());
        assertThat(analysis.get("peakHours")).isEqualTo(List.of());
    }
    @Test void unconfiguredPaymentDoesNotCallProviderOrReturnSuccess() {
        var client=mock(AlipayClient.class);var config=new AlipayConfig();
        var service=new AlipayPaymentService(client,config);
        assertThat(service.availability()).containsEntry("available",false);
        assertThatThrownBy(() -> service.createPayment(new Order())).isInstanceOf(BusinessException.class);
        verifyNoInteractions(client);
    }
    @Test void localCallbackCannotEnablePayment() {
        var config=new AlipayConfig();
        config.setAppId("test");config.setSellerId("test");config.setPrivateKey("test");config.setAlipayPublicKey("test");
        config.setGatewayUrl("https://openapi-sandbox.dl.alipaydev.com/gateway.do");config.setNotifyUrl("http://localhost:8200/api/payment/alipay/notify");
        var service=new AlipayPaymentService(mock(AlipayClient.class),config);
        assertThat(service.availability()).containsEntry("available",false);
    }
    @Test void fileTypeValidationDoesNotClaimVirusScanPassed() {
        var result=new FileSecurityServiceImpl().scanForVirus(new MockMultipartFile("file","test.png","image/png",new byte[]{1,2,3}));
        assertThat(result).isEqualTo("UNSCANNED");
    }
}

