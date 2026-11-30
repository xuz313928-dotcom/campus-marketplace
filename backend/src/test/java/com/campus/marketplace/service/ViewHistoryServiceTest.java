package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.response.GoodsResponse;
import com.campus.marketplace.common.entity.Category;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.GlobalExceptionHandler;
import com.campus.marketplace.controller.GoodsDetailController;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.GoodsDetailServiceImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Pageable;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ViewHistoryServiceTest {
    GoodsRepository goods;UserRepository users;ViewLogRepository views;GoodsDetailServiceImpl service;User viewer;
    @BeforeEach void setup(){goods=mock(GoodsRepository.class);users=mock(UserRepository.class);views=mock(ViewLogRepository.class);service=new GoodsDetailServiceImpl(goods,users,mock(FavoriteRepository.class),views,mock(ReviewRepository.class),mock(OrderRepository.class),mock(GoodsPublicReviewService.class));viewer=User.builder().username("history-reader").campusId(3L).build();viewer.setId(11L);}
    @AfterEach void cleanup(){SecurityContextHolder.clearContext();}
    @ParameterizedTest @ValueSource(ints={-1,0,51,Integer.MAX_VALUE})
    void requestLimitIsBoundedBeforeAnyDatabaseRead(int limit){assertThatThrownBy(()->service.getUserViewHistory(11L,limit)).isInstanceOf(BusinessException.class);verifyNoInteractions(users,views,goods);}
    @Test void missingUserOrCampusDoesNotFallBackToUnrestrictedHistory(){assertThatThrownBy(()->service.getUserViewHistory(null,10)).isInstanceOf(BusinessException.class);assertThatThrownBy(()->service.getUserViewHistory(11L,10)).isInstanceOf(BusinessException.class);when(users.findById(11L)).thenReturn(Optional.of(viewer));viewer.setCampusId(null);assertThat(service.getUserViewHistory(11L,50)).isEmpty();verifyNoInteractions(views,goods);}
    @Test void readUsesOwnCampusAndRealGoodsInRepositoryOrder(){
        when(users.findById(11L)).thenReturn(Optional.of(viewer));when(views.findRecentViewedGoodsIds(eq(11L),eq(3L),anyList(),any())).thenReturn(List.of(9L,8L));
        User seller=User.builder().username("real-seller").avatar("/uploads/avatars/real.png").build();seller.setId(22L);Category category=Category.builder().name("数码电子").build();
        Goods first=Goods.builder().title("真实商品").description("真实描述").campusId(3L).category(category).seller(seller).sellerId(22L).price(new BigDecimal("25.00")).status(GoodsStatus.APPROVED).images(new String[]{"/uploads/goods/real.png"}).build();first.setId(9L);
        Goods second=Goods.builder().title("另一个商品").campusId(3L).status(GoodsStatus.SOLD).build();second.setId(8L);when(goods.findById(9L)).thenReturn(Optional.of(first));when(goods.findById(8L)).thenReturn(Optional.of(second));
        List<GoodsResponse> result=service.getUserViewHistory(11L,50);assertThat(result).extracting(GoodsResponse::getId).containsExactly(9L,8L);assertThat(result.getFirst().getSellerUsername()).isEqualTo("real-seller");assertThat(result.getFirst().getCoverImage()).isEqualTo("/uploads/goods/real.png");assertThat(result.getFirst().getPrice()).isEqualByComparingTo("25.00");
        ArgumentCaptor<Pageable> page=ArgumentCaptor.forClass(Pageable.class);verify(views).findRecentViewedGoodsIds(eq(11L),eq(3L),eq(List.of(GoodsStatus.APPROVED,GoodsStatus.SOLD)),page.capture());assertThat(page.getValue().getPageSize()).isEqualTo(50);assertThat(page.getValue().getPageNumber()).isZero();verify(views,never()).save(any());
    }
    @Test void changedOrDeletedGoodsAreRemovedFromDisplay(){when(users.findById(11L)).thenReturn(Optional.of(viewer));when(views.findRecentViewedGoodsIds(anyLong(),anyLong(),anyList(),any())).thenReturn(List.of(1L,2L,3L));Goods deleted=Goods.builder().campusId(3L).build();deleted.setDeleted(true);Goods moved=Goods.builder().campusId(4L).build();when(goods.findById(1L)).thenReturn(Optional.of(deleted));when(goods.findById(2L)).thenReturn(Optional.of(moved));assertThat(service.getUserViewHistory(11L,50)).isEmpty();}
    @Test void controllerIgnoresSubmittedUserIdAndUsesAuthenticatedAccountForReadAndClear()throws Exception{
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated("history-reader",null,List.of()));when(users.findByUsername("history-reader")).thenReturn(Optional.of(viewer));when(users.findById(11L)).thenReturn(Optional.of(viewer));
        MockMvc mvc=MockMvcBuilders.standaloneSetup(new GoodsDetailController(service,users)).setControllerAdvice(new GlobalExceptionHandler()).build();
        mvc.perform(get("/goods/view-history").param("userId","999").param("limit","50")).andExpect(status().isOk()).andExpect(jsonPath("$.data").isArray());verify(views).findRecentViewedGoodsIds(eq(11L),eq(3L),anyList(),any());
        mvc.perform(delete("/goods/view-history").param("userId","999")).andExpect(status().isOk());verify(views).deleteByUserId(11L);verify(views,never()).deleteByUserId(999L);
    }
}
