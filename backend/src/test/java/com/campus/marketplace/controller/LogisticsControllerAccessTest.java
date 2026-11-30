package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.LogisticsDTO;
import com.campus.marketplace.common.dto.request.ShipOrderRequest;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.LogisticsCompany;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.security.PermissionCodes;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.LogisticsService;
import com.campus.marketplace.service.OrderService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.List;
import java.util.Optional;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class LogisticsControllerAccessTest {
    @Mock LogisticsService logisticsService;
    @Mock OrderService orderService;
    @Mock OrderRepository orderRepository;
    @Mock UserRepository userRepository;
    @InjectMocks LogisticsController controller;

    private void actor(long id, long campus, String... permissions) {
        String username="actor-"+id;
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                username, null, java.util.stream.Stream.concat(java.util.stream.Stream.of("ROLE_USER"),
                java.util.Arrays.stream(permissions)).map(SimpleGrantedAuthority::new).toList()));
        when(userRepository.findByUsername(username)).thenReturn(Optional.of(User.builder()
                .id(id).username(username).campusId(campus).build()));
        Order order=Order.builder().orderNo("ORDER-100").buyerId(1L).sellerId(2L).campusId(10L).build();
        order.setId(100L);
        when(orderRepository.findById(100L)).thenReturn(Optional.of(order));
    }
    private LogisticsDTO logistics() {
        return LogisticsDTO.builder().orderId(100L).trackingNumber("SF1234567890")
                .logisticsCompany(LogisticsCompany.SHUNFENG).trackRecords(List.of()).build();
    }
    @AfterEach void clearAuthentication(){ SecurityContextHolder.clearContext(); }

    @Test void buyerAndSellerCanReadTheirSavedLogistics() {
        LogisticsDTO saved=logistics();when(logisticsService.getLogisticsByOrderId(100L)).thenReturn(saved);
        actor(1,10);assertThat(controller.getLogisticsByOrderId(100L).getData()).isSameAs(saved);
        actor(2,10);assertThat(controller.getLogisticsByOrderId(100L).getData()).isSameAs(saved);
    }
    @Test void warmCachedLogisticsNeverBypassesTheNextViewersAccessCheck() {
        actor(1,10);when(logisticsService.getLogisticsByOrderId(100L)).thenReturn(logistics());
        controller.getLogisticsByOrderId(100L);
        actor(3,10);
        assertThatThrownBy(()->controller.getLogisticsByOrderId(100L)).isInstanceOf(BusinessException.class).hasMessageContaining("参与方");
        verify(logisticsService,times(1)).getLogisticsByOrderId(100L);
    }
    @Test void trackingNumberLookupAlsoChecksTheRelatedOrder() {
        actor(3,10);when(logisticsService.getLogisticsByTrackingNumber("SF1234567890")).thenReturn(logistics());
        assertThatThrownBy(()->controller.getLogisticsByTrackingNumber("SF1234567890")).isInstanceOf(BusinessException.class).hasMessageContaining("参与方");
    }
    @Test void anOutsiderCannotTriggerExternalLogisticsSync() {
        actor(3,10);
        assertThatThrownBy(()->controller.syncLogistics(100L)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(logisticsService);
    }
    @Test void participantCannotCrossCampusWithoutExplicitPermission() {
        actor(1,20);
        assertThatThrownBy(()->controller.getLogisticsByOrderId(100L)).isInstanceOf(BusinessException.class).hasMessageContaining("跨校区");
        verifyNoInteractions(logisticsService);
    }
    @Test void explicitCrossCampusPermissionStillRequiresParticipation() {
        actor(1,20,PermissionCodes.SYSTEM_CAMPUS_CROSS);when(logisticsService.getLogisticsByOrderId(100L)).thenReturn(logistics());
        assertThat(controller.getLogisticsByOrderId(100L).getData().getOrderId()).isEqualTo(100L);
        actor(3,20,PermissionCodes.SYSTEM_CAMPUS_CROSS);
        assertThatThrownBy(()->controller.getLogisticsByOrderId(100L)).isInstanceOf(BusinessException.class);
    }
    @Test void buyerCannotUseTheLegacyCreateRouteToShip() {
        actor(1,10);
        assertThatThrownBy(()->controller.createLogistics(100L,"SF1234567890",LogisticsCompany.SHUNFENG)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(orderService,logisticsService);
    }
    @Test void sellerCreationUsesTheExistingOrderShippingRules() {
        actor(2,10);when(logisticsService.getLogisticsByOrderId(100L)).thenReturn(logistics());
        controller.createLogistics(100L,"SF1234567890",LogisticsCompany.SHUNFENG);
        verify(orderService).shipOrder("ORDER-100",new ShipOrderRequest("SF1234567890",LogisticsCompany.SHUNFENG));
        verify(logisticsService,never()).createLogistics(any(),any(),any());
    }
    @Test void shippingRefusalDoesNotCreateOrReturnLogistics() {
        actor(2,10);
        doThrow(new BusinessException(ErrorCode.OPERATION_FAILED,"争议或退款处理中，暂不能发货"))
                .when(orderService).shipOrder(eq("ORDER-100"),any());
        assertThatThrownBy(()->controller.createLogistics(100L,"SF1234567890",LogisticsCompany.SHUNFENG))
                .isInstanceOf(BusinessException.class).hasMessageContaining("暂不能发货");
        verifyNoInteractions(logisticsService);
    }
}