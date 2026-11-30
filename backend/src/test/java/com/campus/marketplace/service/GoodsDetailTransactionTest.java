package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.GoodsDetailServiceImpl;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.Hibernate;
import org.hibernate.LazyInitializationException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import javax.sql.DataSource;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

/** 真实 H2/JPA 与 Spring 事务代理：测试方法不持有事务，也不依赖 OpenEntityManagerInView。 */
@SpringJUnitConfig(GoodsDetailTransactionTest.Config.class)
class GoodsDetailTransactionTest {
    @Autowired GoodsDetailService service;
    @Autowired GoodsRepository goods;
    @Autowired UserRepository users;
    @Autowired ViewLogRepository views;
    @Autowired EntityManagerFactory factory;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired CreditService credit;
    Long goodsId;
    User buyer;

    @BeforeEach void setup() {
        SecurityContextHolder.clearContext();
        String suffix = UUID.randomUUID().toString();
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            EntityManager em = EntityManagerFactoryUtils.getTransactionalEntityManager(factory);
            Campus campus = Campus.builder().code(suffix).name("事务回归校区").build();
            Category category = Category.builder().name(suffix).build();
            em.persist(campus);
            em.persist(category);
            User seller = User.builder().username("seller-" + suffix).password("test-only")
                    .campusId(campus.getId()).build();
            buyer = User.builder().username("buyer-" + suffix).password("test-only")
                    .campusId(campus.getId()).build();
            em.persist(seller);
            em.persist(buyer);
            Goods item = Goods.builder().title("懒加载事务验证").description("只保存在隔离的内存测试库")
                    .price(new BigDecimal("12.34")).categoryId(category.getId())
                    .sellerId(seller.getId()).campusId(campus.getId()).status(GoodsStatus.PENDING).build();
            em.persist(item);
            goodsId = item.getId();
        });
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(buyer.getUsername(), null, List.of()));
        doAnswer(invocation -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isTrue();
            assertThat(TransactionSynchronizationManager.isCurrentTransactionReadOnly()).isFalse();
            return "真实测试记录";
        }).when(credit).getCreditLevelDescription(anyLong());
    }

    @AfterEach void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test void pendingDetailReturnsBusinessDenialInsteadOfLazyInitializationAfterRepositorySessionClosed() {
        // 明确构造真实 Hibernate 懒代理并关闭 EntityManager，证明测试覆盖生产出错条件。
        Goods detached;
        EntityManager em = factory.createEntityManager();
        try {
            detached = em.find(Goods.class, goodsId);
            assertThat(Hibernate.isInitialized(detached.getSeller())).isFalse();
        } finally {
            em.close();
        }
        assertThatThrownBy(() -> detached.getSeller().getDeletedAt())
                .isInstanceOf(LazyInitializationException.class);
        assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
        assertThatThrownBy(() -> service.getGoodsDetail(goodsId, buyer.getId()))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.getErrorCode()).isEqualTo(ErrorCode.GOODS_NOT_FOUND));
        assertThat(views.countByGoodsId(goodsId)).isZero();
        assertThat(goods.findById(goodsId).orElseThrow().getViewCount()).isZero();
    }

    @Test void approvedDetailLoadsSellerAndCommitsOneViewInWritableServiceTransaction() {
        new TransactionTemplate(transactionManager).executeWithoutResult(status ->
                goods.findById(goodsId).orElseThrow().setStatus(GoodsStatus.APPROVED));
        assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();

        var detail = service.getGoodsDetail(goodsId, buyer.getId());
        assertThat(detail.getGoods().getStatus()).isEqualTo(GoodsStatus.APPROVED);
        assertThat(detail.getSeller().getSellerId()).isNotNull();
        // 从新的仓储事务读取，确认浏览记录与计数已经真正提交，而非只变更内存对象。
        assertThat(views.countByGoodsId(goodsId)).isEqualTo(1);
        assertThat(goods.findById(goodsId).orElseThrow().getViewCount()).isEqualTo(1);
        service.getGoodsDetail(goodsId, buyer.getId());
        assertThat(views.countByGoodsId(goodsId)).isEqualTo(1);
        assertThat(goods.findById(goodsId).orElseThrow().getViewCount()).isEqualTo(1);
        assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
    }

    @Configuration
    @EnableTransactionManagement
    @EnableJpaAuditing
    @EnableJpaRepositories(basePackageClasses = GoodsRepository.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE,
                    classes = {GoodsRepository.class, UserRepository.class, ViewLogRepository.class}))
    @Import(GoodsDetailServiceImpl.class)
    static class Config {
        @Bean DataSource dataSource() {
            return new org.springframework.jdbc.datasource.DriverManagerDataSource(
                    "jdbc:h2:mem:goods-detail-transaction;MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source) {
            var factory = new LocalContainerEntityManagerFactoryBean();
            factory.setDataSource(source);
            factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setManagedTypes(PersistenceManagedTypes.of(Goods.class.getName(), User.class.getName(),
                    Campus.class.getName(), Category.class.getName(), GoodsTag.class.getName(), Tag.class.getName(),
                    Role.class.getName(), Permission.class.getName(), ViewLog.class.getName()));
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "create",
                    "hibernate.auto_quote_keyword", "true", "hibernate.cache.use_second_level_cache", "false",
                    "hibernate.cache.use_query_cache", "false"));
            return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory) {
            return new JpaTransactionManager(factory);
        }
        @Bean FavoriteRepository favorites() { return mock(FavoriteRepository.class); }
        @Bean ReviewRepository reviews() { return mock(ReviewRepository.class); }
        @Bean OrderRepository orders() { return mock(OrderRepository.class); }
        @Bean GoodsPublicReviewService publicReviews() { return mock(GoodsPublicReviewService.class); }
        @Bean CreditService credit() { return mock(CreditService.class); }
        @Bean ReviewStatisticsService reviewStatistics() { return mock(ReviewStatisticsService.class); }
        @Bean OnlineStatusService onlineStatus() { return mock(OnlineStatusService.class); }
    }
}