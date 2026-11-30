package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.Category;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.exception.GlobalExceptionHandler;
import com.campus.marketplace.controller.GoodsDetailController;
import com.campus.marketplace.repository.FavoriteRepository;
import com.campus.marketplace.repository.GoodsRepository;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.ReviewRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.repository.ViewLogRepository;
import com.campus.marketplace.service.impl.GoodsDetailServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Pageable;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class GoodsSimilarServiceTest {
    GoodsRepository repository;UserRepository users;GoodsDetailServiceImpl service;Goods source;MockMvc mvc;
    @BeforeEach void setup(){
        SecurityContextHolder.clearContext();repository=mock(GoodsRepository.class);users=mock(UserRepository.class);
        service=new GoodsDetailServiceImpl(repository,users,mock(FavoriteRepository.class),mock(ViewLogRepository.class),mock(ReviewRepository.class),mock(OrderRepository.class),mock(GoodsPublicReviewService.class));
        source=Goods.builder().categoryId(2L).campusId(3L).price(new BigDecimal("100.00")).build();source.setId(28L);
        when(repository.findById(28L)).thenReturn(Optional.of(source));
        mvc=MockMvcBuilders.standaloneSetup(new GoodsDetailController(service,users)).setControllerAdvice(new GlobalExceptionHandler()).build();
    }
    @ParameterizedTest @ValueSource(ints={-1,0,21,Integer.MAX_VALUE})
    void invalidLimitIsAClientErrorWithoutQueryingGoods(int limit)throws Exception{
        mvc.perform(get("/goods/28/similar").param("limit",String.valueOf(limit))).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(ErrorCode.INVALID_PARAM.getCode()));
        verify(repository,never()).findById(anyLong());verify(repository,never()).findSimilarAvailableGoods(any(),any(),any(),any(),any());
    }
    @Test void invalidIdAndMissingOrDeletedSourceAreRejected(){
        assertThatThrownBy(()->service.getSimilarGoods(0L,10)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.getSimilarGoods(999L,10)).isInstanceOf(BusinessException.class);
        source.setDeleted(true);assertThatThrownBy(()->service.getSimilarGoods(28L,10)).isInstanceOf(BusinessException.class);
    }
    @Test void missingCampusOrPriceNeverFallsBackToAllCampuses(){
        source.setCampusId(null);assertThat(service.getSimilarGoods(28L,10)).isEmpty();
        source.setCampusId(3L);source.setPrice(null);assertThat(service.getSimilarGoods(28L,10)).isEmpty();
        source.setPrice(BigDecimal.valueOf(-1));assertThat(service.getSimilarGoods(28L,10)).isEmpty();
        verify(repository,never()).findSimilarAvailableGoods(any(),any(),any(),any(),any());
    }
    @Test void queryUsesSourceCampusCategoryPriceAndBoundedLimitWithNoExtraFallback(){
        assertThat(service.getSimilarGoods(28L,20)).isEmpty();
        ArgumentCaptor<Pageable> pageable=ArgumentCaptor.forClass(Pageable.class);
        verify(repository).findSimilarAvailableGoods(eq(28L),eq(3L),eq(2L),eq(new BigDecimal("100.00")),pageable.capture());
        assertThat(pageable.getValue().getPageNumber()).isZero();assertThat(pageable.getValue().getPageSize()).isEqualTo(20);
        verify(repository,never()).findByConditions(any(),any(),any(),any(),any(),any());
        verify(repository,never()).findBySellerId(any(),any());
    }
    @Test void endpointKeepsListShapeAndReturnsOnlyRealDisplayFieldsInRepositoryOrder()throws Exception{
        Category category=Category.builder().name("数码电子").build();User seller=User.builder().username("real-seller").avatar("/uploads/avatars/real.png").build();seller.setId(8L);
        Goods row=Goods.builder().title("真实二手商品").description("真实介绍").categoryId(2L).category(category).sellerId(8L).seller(seller).campusId(3L).status(GoodsStatus.APPROVED).price(new BigDecimal("102.00")).originalPrice(new BigDecimal("150.00")).stock(1).soldCount(0).images(new String[]{"/uploads/goods/real.jpg"}).build();row.setId(31L);row.setCreatedAt(LocalDateTime.parse("2026-10-26T12:00:00"));
        when(repository.findSimilarAvailableGoods(any(),any(),any(),any(),any())).thenReturn(List.of(row));
        mvc.perform(get("/goods/28/similar")).andExpect(status().isOk()).andExpect(jsonPath("$.data").isArray())
                .andExpect(jsonPath("$.data[0].id").value(31)).andExpect(jsonPath("$.data[0].price").value(102))
                .andExpect(jsonPath("$.data[0].originalPrice").value(150)).andExpect(jsonPath("$.data[0].stock").value(1))
                .andExpect(jsonPath("$.data[0].categoryName").value("数码电子")).andExpect(jsonPath("$.data[0].sellerUsername").value("real-seller"))
                .andExpect(jsonPath("$.data[0].sellerAvatar").value("/uploads/avatars/real.png")).andExpect(jsonPath("$.data[0].coverImage").value("/uploads/goods/real.jpg"));
        ArgumentCaptor<Pageable> pageable=ArgumentCaptor.forClass(Pageable.class);verify(repository).findSimilarAvailableGoods(eq(28L),eq(3L),eq(2L),any(),pageable.capture());assertThat(pageable.getValue().getPageSize()).isEqualTo(10);
    }
    @Test void nonNumericLimitIsRejectedByBinding()throws Exception{
        mvc.perform(get("/goods/28/similar").param("limit","anything")).andExpect(status().isBadRequest());verify(repository,never()).findById(anyLong());
    }
    @AfterEach void clearAuthentication(){SecurityContextHolder.clearContext();}
    User login(Long campus,boolean cross){
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated("current-student",null,
                cross?List.of(new SimpleGrantedAuthority("system:campus:cross")):List.of()));
        User user=User.builder().username("current-student").campusId(campus).build();user.setId(55L);when(users.findByUsername("current-student")).thenReturn(Optional.of(user));return user;
    }
    @Test void loggedInStudentCannotUseAnotherCampusGoodsAsRecommendationSource(){
        login(9L,false);
        assertThatThrownBy(()->service.getSimilarGoods(28L,10)).isInstanceOfSatisfying(BusinessException.class,error->assertThat(error.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        verify(repository,never()).findSimilarAvailableGoods(any(),any(),any(),any(),any());
    }
    @Test void crossCampusPermissionStillRestrictsCandidatesToTheSourceCampus(){
        login(9L,true);assertThat(service.getSimilarGoods(28L,10)).isEmpty();
        verify(repository).findSimilarAvailableGoods(eq(28L),eq(3L),eq(2L),any(),any());verifyNoInteractions(users);
    }
    @Test void sameCampusStudentCanReadButUnknownStudentCampusDoesNotDisableFiltering(){
        User current=login(3L,false);service.getSimilarGoods(28L,10);verify(repository).findSimilarAvailableGoods(eq(28L),eq(3L),eq(2L),any(),any());
        clearInvocations(repository);current.setCampusId(null);assertThat(service.getSimilarGoods(28L,10)).isEmpty();
        verify(repository,never()).findSimilarAvailableGoods(any(),any(),any(),any(),any());
    }
    @Test void missingSourceCategoryReturnsEmptyWithoutQueryingCandidates(){
        source.setCategoryId(null);
        assertThat(service.getSimilarGoods(28L,10)).isEmpty();
        verify(repository,never()).findSimilarAvailableGoods(any(),any(),any(),any(),any());
    }}