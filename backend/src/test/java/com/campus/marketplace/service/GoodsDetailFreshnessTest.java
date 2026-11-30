package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.response.GoodsDetailResponse;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.enums.UserStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.GoodsServiceImpl;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.cache.annotation.AnnotationCacheOperationSource;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.cache.interceptor.CacheInterceptor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Optional;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

@ExtendWith(MockitoExtension.class)
class GoodsDetailFreshnessTest {
    @Mock GoodsRepository goodsRepository;
    @Mock UserRepository users;
    @Mock OrderRepository orders;
    @Mock FavoriteRepository favorites;
    @Mock ReviewRepository reviews;
    @Mock GoodsTagRepository goodsTags;
    @Mock TagRepository tags;
    @InjectMocks GoodsServiceImpl target;
    GoodsService service;
    Goods goods;
    User first,second,seller;

    User user(long id,String name,long campus){User u=User.builder().username(name).campusId(campus).build();u.setId(id);return u;}
    void authenticate(User u){SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(u.getUsername(),null,List.of()));}
    @BeforeEach void setup(){
        first=user(11,"first",3);second=user(12,"second",3);seller=user(22,"seller",3);
        goods=Goods.builder().title("实时商品").sellerId(22L).seller(seller).campusId(3L).status(GoodsStatus.APPROVED).build();goods.setId(50L);
        lenient().when(goodsRepository.findByIdWithDetails(50L)).thenReturn(Optional.of(goods));
        lenient().when(users.findByUsername("first")).thenReturn(Optional.of(first));
        lenient().when(users.findByUsername("second")).thenReturn(Optional.of(second));
        lenient().when(users.findByUsername("seller")).thenReturn(Optional.of(seller));
        var caches=new ConcurrentMapCacheManager("goods:detail");
        caches.getCache("goods:detail").put(50L,GoodsDetailResponse.builder().id(50L).title("旧缓存").status(GoodsStatus.PENDING).isFavorited(true).build());
        var interceptor=new CacheInterceptor();interceptor.setCacheManager(caches);interceptor.setCacheOperationSources(new AnnotationCacheOperationSource());interceptor.afterPropertiesSet();interceptor.afterSingletonsInstantiated();
        var proxy=new ProxyFactory(target);proxy.addAdvice(interceptor);service=(GoodsService)proxy.getProxy();authenticate(first);
    }
    @AfterEach void clear(){SecurityContextHolder.clearContext();}

    @Test void legacyCacheCannotLeakAnotherAccountsFavoriteOrHideCurrentStatus(){
        when(favorites.existsByUserIdAndGoodsId(11L,50L)).thenReturn(true);
        assertThat(service.getGoodsDetail(50L).getIsFavorited()).isTrue();
        authenticate(second);goods.setStatus(GoodsStatus.SOLD);goods.setTitle("交易已完成");
        var response=service.getGoodsDetail(50L);assertThat(response.getIsFavorited()).isFalse();assertThat(response.getTitle()).isEqualTo("交易已完成");assertThat(response.getStatus()).isEqualTo(GoodsStatus.SOLD);
        verify(goodsRepository,times(2)).findByIdWithDetails(50L);
    }
    @Test void aPreviouslyCachedDetailNeverBypassesCampusAuthorization(){
        service.getGoodsDetail(50L);second.setCampusId(4L);authenticate(second);
        assertThatThrownBy(()->service.getGoodsDetail(50L)).isInstanceOf(BusinessException.class).hasFieldOrPropertyWithValue("code",ErrorCode.FORBIDDEN.getCode());
        verify(goodsRepository,times(1)).save(any());
    }
    @Test void unknownCampusCannotBeUsedAsGlobalAccess(){first.setCampusId(null);assertThatThrownBy(()->service.getGoodsDetail(50L)).isInstanceOf(BusinessException.class);verify(goodsRepository,never()).save(any());}
    @ParameterizedTest @EnumSource(value=GoodsStatus.class,names={"PENDING","REJECTED","OFFLINE"})
    void onlyTheOwnerCanReadNonPublicGoodsWithoutOperationalPermission(GoodsStatus state){
        goods.setStatus(state);assertThatThrownBy(()->service.getGoodsDetail(50L)).isInstanceOf(BusinessException.class);
        authenticate(seller);assertThat(service.getGoodsDetail(50L).getStatus()).isEqualTo(state);
    }
    @Test void lockedGoodsRemainVisibleToAnActualPaidBuyerButNotOtherUsers(){
        goods.setStatus(GoodsStatus.LOCKED);
        when(orders.existsByGoodsIdAndBuyerIdAndStatusIn(eq(50L),eq(11L),argThat(states->states.contains(OrderStatus.PAID)&&states.contains(OrderStatus.SHIPPED)&&!states.contains(OrderStatus.CANCELLED)))).thenReturn(true);
        assertThat(service.getGoodsDetail(50L).getStatus()).isEqualTo(GoodsStatus.LOCKED);
        authenticate(second);assertThatThrownBy(()->service.getGoodsDetail(50L)).isInstanceOf(BusinessException.class);
    }
    @Test void hiddenOrDeletedSellerCannotLeavePublicDetailsInLegacyCache(){seller.setStatus(UserStatus.BANNED);assertThatThrownBy(()->service.getGoodsDetail(50L)).isInstanceOf(BusinessException.class);seller.setStatus(UserStatus.ACTIVE);goods.setDeleted(true);assertThatThrownBy(()->service.getGoodsDetail(50L)).isInstanceOf(BusinessException.class);verify(goodsRepository,never()).save(any());}
    @Test void guestCanReadPublicGoodsButNeverPendingGoods(){SecurityContextHolder.clearContext();assertThat(service.getGoodsDetail(50L).getStatus()).isEqualTo(GoodsStatus.APPROVED);goods.setStatus(GoodsStatus.PENDING);assertThatThrownBy(()->service.getGoodsDetail(50L)).isInstanceOf(BusinessException.class);}
}
