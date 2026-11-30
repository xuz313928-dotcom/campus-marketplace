package com.campus.marketplace.service.meetup;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.repository.*;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.*;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import javax.sql.DataSource;
import java.time.*;
import java.util.Map;
import java.util.concurrent.*;
import static org.assertj.core.api.Assertions.*;

/** 两个真实事务竞争同对用户额度，H2 执行行锁与唯一约束。 */
@SpringJUnitConfig(CreditLedgerConcurrencyTest.Config.class)
class CreditLedgerConcurrencyTest {
    @Autowired CreditLedgerService ledger;
    @Autowired CreditAccountRepository accounts;
    @Autowired CreditEventRepository events;
    @Autowired MonthQuotaRepository quotas;
    @Test void concurrentOnlineAndOfflineCompletionsRewardBothUsersOnlyOnce() throws Exception {
        ledger.ensure(501L);ledger.ensure(502L);
        CountDownLatch ready=new CountDownLatch(2), start=new CountDownLatch(1);
        LocalDateTime completed=LocalDateTime.of(2026,9,1,0,0);
        try(ExecutorService pool=Executors.newFixedThreadPool(2)) {
            Future<Boolean> first=pool.submit(()->{ready.countDown();start.await(3,TimeUnit.SECONDS);return ledger.rewardBoth("ONLINE",501L,502L,1L,completed);});
            Future<Boolean> second=pool.submit(()->{ready.countDown();start.await(3,TimeUnit.SECONDS);return ledger.rewardBoth("MEETUP",502L,501L,1L,completed);});
            assertThat(ready.await(3,TimeUnit.SECONDS)).isTrue();start.countDown();
            assertThat(java.util.List.of(first.get(10,TimeUnit.SECONDS),second.get(10,TimeUnit.SECONDS))).containsExactlyInAnyOrder(true,false);
        }
        assertThat(events.count()).isEqualTo(2);assertThat(quotas.count()).isEqualTo(1);
        assertThat(accounts.findById(501L).orElseThrow().getScore()).isEqualTo(67);
        assertThat(accounts.findById(502L).orElseThrow().getScore()).isEqualTo(67);
    }
    @Configuration @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses=CreditAccountRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes={CreditAccountRepository.class,CreditEventRepository.class,MonthQuotaRepository.class}))
    static class Config {
        @Bean DataSource dataSource(){return new org.springframework.jdbc.datasource.DriverManagerDataSource("jdbc:h2:mem:credit-concurrent;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){
            var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(source);factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setManagedTypes(PersistenceManagedTypes.of(CreditAccount.class.getName(),CreditEvent.class.getName(),MonthQuota.class.getName()));
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
        @Bean CreditLedgerService ledger(CreditAccountRepository accounts,CreditEventRepository events,MonthQuotaRepository quotas){
            return new CreditLedgerService(accounts,events,quotas,org.mockito.Mockito.mock(UserRepository.class),new CreditPolicy(Clock.fixed(Instant.parse("2026-09-08T00:00:00Z"),ZoneId.of("Asia/Shanghai"))),new org.springframework.cache.concurrent.ConcurrentMapCacheManager("user"));
        }
    }
}
