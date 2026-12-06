package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.GoodsRepository;
import com.campus.marketplace.repository.MeetupReservationRepository;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.impl.GoodsServiceImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.List;
import java.util.Optional;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class GoodsAvailabilityTest {
    @Mock GoodsRepository goodsRepository;
    @Mock UserRepository userRepository;
    @Mock OrderRepository orderRepository;
    @Mock MeetupReservationRepository meetupReservationRepository;
    @InjectMocks GoodsServiceImpl service;
    Goods goods;
    @BeforeEach void setup() {
        var user = new User(); user.setId(18L);
        when(userRepository.findByUsername("seller")).thenReturn(Optional.of(user));
        goods = new Goods(); goods.setId(7L); goods.setSellerId(18L); goods.setStatus(GoodsStatus.OFFLINE);
        when(goodsRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(goods));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("seller", "", List.of()));
    }
    @AfterEach void cleanup() { SecurityContextHolder.clearContext(); }
    @ParameterizedTest @ValueSource(booleans={true,false})
    void ownerCanChangeAvailabilityAfterHistoricalTrades(boolean online) {
        goods.setStatus(online ? GoodsStatus.OFFLINE : GoodsStatus.APPROVED);
        var cancelled = new Order(); cancelled.setStatus(OrderStatus.CANCELLED);
        var refunded = new Order(); refunded.setStatus(OrderStatus.REFUNDED);
        when(orderRepository.findByGoodsId(7L)).thenReturn(List.of(cancelled,refunded));
        service.setAvailability(7L,online);
        assertThat(goods.getStatus()).isEqualTo(online ? GoodsStatus.APPROVED : GoodsStatus.OFFLINE);
        verify(goodsRepository).save(goods);
    }
    @Test void foreignOwnerCannotChangeAvailability() {
        goods.setSellerId(19L);
        assertThatThrownBy(()->service.setAvailability(7L,true)).isInstanceOf(BusinessException.class).hasMessageContaining("自己");
        verifyNoInteractions(orderRepository,meetupReservationRepository); verify(goodsRepository,never()).save(any());
    }
    @ParameterizedTest @EnumSource(value=GoodsStatus.class,names={"SOLD","LOCKED","PENDING","REJECTED"})
    void protectedStatesCannotBeRelisted(GoodsStatus status) {
        goods.setStatus(status);
        assertThatThrownBy(()->service.setAvailability(7L,true)).isInstanceOf(BusinessException.class);
        assertThat(goods.getStatus()).isEqualTo(status); verify(goodsRepository,never()).save(any());
    }
    @Test void activeMeetupBlocksAvailabilityChange() {
        when(meetupReservationRepository.existsByActiveGoodsId(7L)).thenReturn(true);
        assertThatThrownBy(()->service.setAvailability(7L,true)).isInstanceOf(BusinessException.class).hasMessageContaining("进行中");
        verifyNoInteractions(orderRepository); verify(goodsRepository,never()).save(any());
    }
    @ParameterizedTest @EnumSource(value=OrderStatus.class,names={"PENDING_PAYMENT","PAID","SHIPPED","DELIVERED","REFUNDING"})
    void activeOnlineOrderBlocksAvailabilityChange(OrderStatus status) {
        var order = new Order(); order.setStatus(status); when(orderRepository.findByGoodsId(7L)).thenReturn(List.of(order));
        assertThatThrownBy(()->service.setAvailability(7L,true)).isInstanceOf(BusinessException.class).hasMessageContaining("进行中");
        assertThat(goods.getStatus()).isEqualTo(GoodsStatus.OFFLINE); verify(goodsRepository,never()).save(any());
    }
    @Test void repeatedTargetStateDoesNotWriteAgain() {
        when(orderRepository.findByGoodsId(7L)).thenReturn(List.of());
        service.setAvailability(7L,false); verify(goodsRepository,never()).save(any());
    }
}
