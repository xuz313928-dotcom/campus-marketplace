package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.ApiPerformanceLog;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Map;
import static org.assertj.core.api.Assertions.assertThat;

@SpringJUnitConfig(PortableQpsRepositoryTest.Config.class)
@Transactional
class PortableQpsRepositoryTest {
    @Autowired ApiPerformanceLogRepository repository;
    @jakarta.persistence.PersistenceContext jakarta.persistence.EntityManager em;
    void insert(String time) {
        var log=ApiPerformanceLog.builder().apiPath("/goods").httpMethod("GET").responseTime(20).statusCode(200).build();
        log.setCreatedAt(LocalDateTime.parse(time)); log.setUpdatedAt(log.getCreatedAt()); repository.saveAndFlush(log);
        // Keep historical fixture times independent of auditing enabled in other test contexts.
        em.createNativeQuery("update t_api_performance_log set created_at = :time where id = :id")
                .setParameter("time", LocalDateTime.parse(time)).setParameter("id", log.getId()).executeUpdate();
    }
    @Test void groupsByFullMinuteAcrossYearBoundaryAndPreservesTimestampContract() {
        insert("2026-12-31T23:59:01"); insert("2026-12-31T23:59:59"); insert("2027-01-01T00:00:01");
        var rows=repository.getQpsStatistics(LocalDateTime.parse("2026-12-31T23:59:00"),LocalDateTime.parse("2027-01-01T00:01:00"));
        assertThat(rows).hasSize(2);
        assertThat(rows.get(0)[0]).isEqualTo(Timestamp.valueOf("2026-12-31 23:59:00"));
        assertThat(rows.get(0)[1]).isEqualTo(2L);
        assertThat(rows.get(1)[0]).isEqualTo(Timestamp.valueOf("2027-01-01 00:00:00"));
        assertThat(rows.get(1)[1]).isEqualTo(1L);
    }
    @Test void excludesRequestsOutsideRequestedTimeRange() {
        insert("2026-10-19T10:00:00"); insert("2026-10-19T10:00:30");
        var rows=repository.getQpsStatistics(LocalDateTime.parse("2026-10-19T10:00:10"),LocalDateTime.parse("2026-10-19T10:00:59"));
        assertThat(rows).hasSize(1); assertThat(rows.get(0)[1]).isEqualTo(1L);
        assertThat(repository.getQpsStatistics(LocalDateTime.parse("2026-10-19T11:00:00"),LocalDateTime.parse("2026-10-19T12:00:00"))).isEmpty();
    }
    @Configuration
    @EnableJpaRepositories(basePackageClasses=ApiPerformanceLogRepository.class,
        includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=ApiPerformanceLogRepository.class))
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:portable-qps;MODE=MySQL;DB_CLOSE_DELAY=-1","sa",""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(ds);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            f.setManagedTypes(PersistenceManagedTypes.of(ApiPerformanceLog.class.getName()));
            f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
    }
}
