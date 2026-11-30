package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.response.GoodsDetailResponse;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.GoodsRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.impl.GoodsServiceImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.cache.Cache;
import org.springframework.cache.annotation.AnnotationCacheOperationSource;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.cache.interceptor.CacheInterceptor;
import org.springframework.cache.transaction.TransactionAwareCacheManagerProxy;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

/** Exercises the real cache and transaction advice with an H2 transaction and isolated repositories. */
@ExtendWith(MockitoExtension.class)
class GoodsApprovalCacheTest {

    @Mock private GoodsRepository goodsRepository;
    @Mock private UserRepository users;
    @Mock private MessageService messages;
    @Mock private FollowService follows;
    @Mock private SubscriptionService subscriptions;
    @Mock private com.campus.marketplace.service.NotificationService notificationService;

    @InjectMocks private GoodsServiceImpl target;

    private GoodsService service;
    private Cache cache;
    private TransactionTemplate transaction;
    private Goods goods;
    private GoodsDetailResponse pendingDetail;

    @BeforeEach
    void setUp() {
        goods = new Goods();
        goods.setId(50L);
        goods.setSellerId(20L);
        goods.setTitle("Used textbook");
        goods.setStatus(GoodsStatus.PENDING);
        User admin = new User();
        admin.setId(30L);
        when(users.findByUsername("admin")).thenReturn(Optional.of(admin));
        when(goodsRepository.findById(50L)).thenReturn(Optional.of(goods));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "admin", "", List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));

        TransactionAwareCacheManagerProxy cacheManager = new TransactionAwareCacheManagerProxy(
                new ConcurrentMapCacheManager("goods:detail"));
        cache = cacheManager.getCache("goods:detail");
        pendingDetail = GoodsDetailResponse.builder().id(50L).status(GoodsStatus.PENDING).build();
        cache.put(50L, pendingDetail);
        cache.put(51L, GoodsDetailResponse.builder().id(51L).status(GoodsStatus.PENDING).build());

        CacheInterceptor caching = new CacheInterceptor();
        caching.setCacheManager(cacheManager);
        caching.setCacheOperationSources(new AnnotationCacheOperationSource());
        caching.afterPropertiesSet();
        caching.afterSingletonsInstantiated();

        DataSourceTransactionManager transactions = new DataSourceTransactionManager(
                new DriverManagerDataSource("jdbc:h2:mem:goods-approval-cache;DB_CLOSE_DELAY=-1", "sa", ""));
        transaction = new TransactionTemplate(transactions);
        TransactionInterceptor transactional = new TransactionInterceptor(
                transactions, new AnnotationTransactionAttributeSource());
        ProxyFactory proxy = new ProxyFactory(target);
        proxy.addAdvice(caching);
        proxy.addAdvice(transactional);
        service = (GoodsService) proxy.getProxy();

        // Legacy cache entries are still evicted by review commits; detail reads no longer trust them.
        assertThat(cache.get(50L).get()).isSameAs(pendingDetail);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void successfulReviewEvictsOnlyReviewedGoodsAfterCommit(boolean approved) {
        transaction.executeWithoutResult(status -> {
            service.approveGoods(50L, approved, approved ? null : "Description is incomplete");
            assertThat(goods.getStatus()).isEqualTo(approved ? GoodsStatus.APPROVED : GoodsStatus.REJECTED);
            assertThat(cache.get(50L).get()).isSameAs(pendingDetail);
        });

        // 审核只发送一次正式通知，不能再调用会将事务标记为 rollbackOnly 的 SYSTEM 私信。
        verify(notificationService).sendNotification(eq(20L),
                eq(approved ? com.campus.marketplace.common.enums.NotificationType.GOODS_APPROVED
                            : com.campus.marketplace.common.enums.NotificationType.GOODS_REJECTED),
                anyString(), contains(goods.getTitle()), eq(50L), eq("goods"), eq("/goods/50"));
        verifyNoMoreInteractions(notificationService);
        verifyNoInteractions(messages);
        assertThat(cache.get(50L)).isNull();
        assertThat(cache.get(51L)).isNotNull();
    }

    @Test
    void rejectedReviewAttemptPreservesTheCachedDetail() {
        goods.setStatus(GoodsStatus.APPROVED);

        assertThatThrownBy(() -> service.approveGoods(50L, true, null))
                .isInstanceOf(BusinessException.class);

        assertThat(cache.get(50L).get()).isSameAs(pendingDetail);
        assertThat(cache.get(51L)).isNotNull();
    }

    @Test
    void transactionRollbackPreservesTheCachedDetailEvenAfterMethodReturns() {
        transaction.executeWithoutResult(status -> {
            service.approveGoods(50L, true, null);
            status.setRollbackOnly();
        });

        assertThat(cache.get(50L).get()).isSameAs(pendingDetail);
        assertThat(cache.get(51L)).isNotNull();
    }
}