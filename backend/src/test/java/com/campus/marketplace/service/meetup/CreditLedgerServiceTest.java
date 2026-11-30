package com.campus.marketplace.service.meetup;

import com.campus.marketplace.common.entity.CreditAccount;
import com.campus.marketplace.common.entity.CreditEvent;
import com.campus.marketplace.common.entity.MonthQuota;
import com.campus.marketplace.repository.CreditAccountRepository;
import com.campus.marketplace.repository.CreditEventRepository;
import com.campus.marketplace.repository.MonthQuotaRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;

import javax.sql.DataSource;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Uses real H2 persistence for monthly quotas and credit events without starting the application. */
@SpringJUnitConfig(CreditLedgerServiceTest.Config.class)
@Transactional
class CreditLedgerServiceTest {

    @Autowired private CreditLedgerService service;
    @Autowired private CreditAccountRepository accounts;
    @Autowired private CreditEventRepository events;
    @Autowired private MonthQuotaRepository quotas;
    @jakarta.persistence.PersistenceContext private EntityManager entityManager;

    @Test
    void firstCompletedReservationRewardsBothParticipants() {
        service.rewardBoth(10L, 20L, 100L);
        reload();

        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(accounts.findById(20L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(events.findAll()).hasSize(2)
                .allSatisfy(event -> {
                    assertThat(event.getEventType()).isEqualTo("FULFILLMENT");
                    assertThat(event.getOrderId()).isEqualTo(100L);
                    assertThat(event.getActualDelta()).isEqualTo(17);
                });
        assertThat(events.findAll()).extracting(CreditEvent::getUserId).containsExactlyInAnyOrder(10L, 20L);
        assertThat(quotas.count()).isEqualTo(1);
    }

    @Test
    void anotherReservationAndReversedRolesDoNotRepeatMonthlyReward() {
        service.rewardBoth(10L, 20L, 100L);
        reload();
        service.rewardBoth(20L, 10L, 101L);
        service.rewardBoth(10L, 20L, 100L);
        reload();

        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(accounts.findById(20L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(events.findAll()).hasSize(2).extracting(CreditEvent::getOrderId).containsOnly(100L);
        assertThat(quotas.count()).isEqualTo(1);
    }

    @Test
    void differentCounterpartyHasAnIndependentMonthlyAllowance() {
        service.rewardBoth(10L, 20L, 100L);
        service.rewardBoth(10L, 30L, 101L);
        reload();

        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(75);
        assertThat(accounts.findById(20L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(accounts.findById(30L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(events.count()).isEqualTo(4);
        assertThat(quotas.count()).isEqualTo(2);
    }

    @Test
    void previousMonthAllowanceDoesNotBlockCurrentMonthReward() {
        MonthQuota previous = new MonthQuota();
        previous.setPairKey("10:20");
        previous.setMonthKey("2026-08");
        previous.setOrderId(99L);
        previous.setCreatedAt(LocalDateTime.now().minusMonths(1));
        quotas.saveAndFlush(previous);

        service.rewardBoth(10L, 20L, 100L);
        reload();

        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(accounts.findById(20L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(events.count()).isEqualTo(2);
        assertThat(quotas.count()).isEqualTo(2);
    }

    @Test
    void onlineAndOfflineUseCompletionMonthAndShareAllowance() {
        LocalDateTime completed=LocalDateTime.of(2026,8,31,23,59);
        assertThat(service.rewardBoth("ONLINE",10L,20L,100L,completed)).isTrue();
        assertThat(service.rewardBoth("MEETUP",20L,10L,100L,completed)).isFalse();
        reload();
        assertThat(quotas.findAll()).singleElement().satisfies(q->{assertThat(q.getMonthKey()).isEqualTo("2026-08");assertThat(q.getSourceType()).isEqualTo("ONLINE");});
        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(events.findAll()).hasSize(2);
    }

    @Test
    void equalNumericIdsInDifferentSourcesDoNotCollideAcrossMonths() {
        service.rewardBoth("ONLINE",10L,20L,100L,LocalDateTime.of(2026,8,31,23,59));
        service.rewardBoth("MEETUP",10L,20L,100L,LocalDateTime.of(2026,9,1,0,0));
        reload();
        assertThat(events.findAll()).hasSize(4);
        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(75);
    }

    @Test
    void duplicatePenaltyAndAppealReversalProduceOneTraceableCorrection() {
        Long penalty=service.penalize("MEETUP",10L,100L,200L,5,"爽约裁决");
        assertThat(service.penalize("MEETUP",10L,100L,200L,5,"重复裁决")).isEqualTo(penalty);
        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(33);
        service.revoke(penalty,"申诉通过"); service.revoke(penalty,"重复复核"); reload();
        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(50);
        assertThat(events.findAll()).hasSize(2);
        assertThat(events.findByReversesEventId(penalty)).isPresent();
    }

    @Test
    void revokedFirstEvidenceAllowsNextValidTradeAndRestorationDoesNotDoubleCount() {
        LocalDateTime completed=LocalDateTime.of(2026,9,1,8,0);
        service.rewardBoth("MEETUP",10L,20L,100L,completed);
        service.revokeRewards("MEETUP",100L,"违规裁决");
        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(50);
        assertThat(service.rewardBoth("ONLINE",10L,20L,101L,completed)).isTrue();
        service.restoreRewards("MEETUP",100L,"申诉通过"); service.restoreRewards("MEETUP",100L,"重复复核"); reload();
        assertThat(accounts.findById(10L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(quotas.count()).isEqualTo(1);
        assertThat(events.findAll().stream().filter(e->e.getRelatedEventId()!=null).count()).isEqualTo(2);
    }

    @Test
    void selfTradeDoesNotCreateAnAccountRewardOrMonthlyAllowance() {
        assertThat(service.rewardBoth("MEETUP",10L,10L,100L,LocalDateTime.of(2026,8,1,12,0))).isFalse();
        reload();assertThat(events.count()).isZero();assertThat(quotas.count()).isZero();assertThat(accounts.count()).isZero();
    }

    @Test
    void appealCannotRestoreAnImportedSelfTradeReward() {
        CreditEvent imported=new CreditEvent();imported.setUserId(10L);imported.setCounterpartyId(10L);
        imported.setSourceType("MEETUP");imported.setOrderId(100L);imported.setEventType("FULFILLMENT");
        imported.setReason("历史导入记录");imported.setRuleVersion("legacy");imported.setIdempotencyKey("imported-self-trade");
        imported.setCreatedAt(LocalDateTime.of(2026,8,1,12,0));imported.setReversed(true);events.saveAndFlush(imported);
        assertThat(service.restoreRewards("MEETUP",100L,"申诉通过")).isFalse();
        reload();assertThat(events.count()).isEqualTo(1);assertThat(accounts.count()).isZero();assertThat(quotas.count()).isZero();
    }
    private void reload() {
        entityManager.flush();
        entityManager.clear();
    }

    @Configuration
    @EnableJpaRepositories(
            basePackageClasses = CreditAccountRepository.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE,
                    classes = {CreditAccountRepository.class, CreditEventRepository.class, MonthQuotaRepository.class}))
    static class Config {
        @Bean
        DataSource dataSource() {
            return new DriverManagerDataSource(
                    "jdbc:h2:mem:meetup-credit-regression;MODE=PostgreSQL;DB_CLOSE_DELAY=-1", "sa", "");
        }

        @Bean
        LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource dataSource) {
            LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
            factory.setDataSource(dataSource);
            factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setManagedTypes(PersistenceManagedTypes.of(
                    CreditAccount.class.getName(), CreditEvent.class.getName(), MonthQuota.class.getName()));
            factory.setJpaPropertyMap(Map.of(
                    "hibernate.hbm2ddl.auto", "create-drop",
                    "hibernate.cache.use_second_level_cache", "false",
                    "hibernate.cache.use_query_cache", "false"));
            return factory;
        }

        @Bean
        PlatformTransactionManager transactionManager(EntityManagerFactory entityManagerFactory) {
            return new JpaTransactionManager(entityManagerFactory);
        }

        @Bean
        CreditLedgerService creditLedgerService(CreditAccountRepository accounts,
                                                CreditEventRepository events, MonthQuotaRepository quotas) {
            return new CreditLedgerService(accounts, events, quotas,
                    org.mockito.Mockito.mock(com.campus.marketplace.repository.UserRepository.class),
                    new CreditPolicy(java.time.Clock.fixed(java.time.Instant.parse("2026-09-08T00:00:00Z"),java.time.ZoneId.of("Asia/Shanghai"))),
                    new org.springframework.cache.concurrent.ConcurrentMapCacheManager("user"));
        }
    }
}
