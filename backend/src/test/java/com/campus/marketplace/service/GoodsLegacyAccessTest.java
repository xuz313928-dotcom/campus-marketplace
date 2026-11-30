package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.GoodsDetailServiceImpl;
import org.junit.jupiter.api.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.List;
import java.util.Optional;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class GoodsLegacyAccessTest {
    GoodsRepository goods=mock(GoodsRepository.class);
    UserRepository users=mock(UserRepository.class);
    ViewLogRepository views=mock(ViewLogRepository.class);
    GoodsDetailServiceImpl service=new GoodsDetailServiceImpl(goods,users,mock(FavoriteRepository.class),views,mock(ReviewRepository.class),mock(OrderRepository.class),mock(GoodsPublicReviewService.class));
    Goods item;
    @BeforeEach void setup(){User seller=User.builder().username("seller").campusId(3L).build();seller.setId(22L);item=Goods.builder().sellerId(22L).seller(seller).campusId(3L).status(GoodsStatus.PENDING).build();item.setId(50L);when(goods.findById(50L)).thenReturn(Optional.of(item));SecurityContextHolder.clearContext();}
    @AfterEach void clear(){SecurityContextHolder.clearContext();}
    @Test void guestCannotUseTheLegacyAggregateEndpointToReadPendingGoods(){assertThatThrownBy(()->service.getGoodsDetail(50L,null)).isInstanceOf(BusinessException.class);verifyNoInteractions(views);}
    @Test void viewRecordingCannotBeUsedToAccessAnotherCampusOrPrivateGoods(){User current=User.builder().username("reader").campusId(4L).build();current.setId(11L);when(users.findByUsername("reader")).thenReturn(Optional.of(current));SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated("reader",null,List.of()));item.setStatus(GoodsStatus.APPROVED);assertThatThrownBy(()->service.recordView(50L,11L,"detail")).isInstanceOf(BusinessException.class);verifyNoInteractions(views);}
}
