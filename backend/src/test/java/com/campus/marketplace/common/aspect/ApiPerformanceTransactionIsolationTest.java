package com.campus.marketplace.common.aspect;

import com.campus.marketplace.common.entity.ApiPerformanceLog;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.repository.ApiPerformanceLogRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.ApiPerformanceLogWriter;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import jakarta.servlet.http.HttpServletRequest;
import org.aspectj.lang.ProceedingJoinPoint;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.*;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import javax.sql.DataSource;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

/** 使用实际 JPA 事务验证日志事务独立；约束错误会回滚日志，但只读调用仍能提交。 */
@SpringJUnitConfig(ApiPerformanceTransactionIsolationTest.Config.class)
class ApiPerformanceTransactionIsolationTest {
    @Autowired ReadOnlyQuery query;
    @Autowired ApiPerformanceLogRepository logs;
    @Autowired Observation observation;

    @BeforeEach void authenticate(){
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("log-reader","n/a",List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
    }
    @AfterEach void clear(){SecurityContextHolder.clearContext();RequestContextHolder.resetRequestAttributes();}
    private void request(String path){
        HttpServletRequest request=mock(HttpServletRequest.class);
        when(request.getMethod()).thenReturn("GET");when(request.getRequestURI()).thenReturn(path);when(request.getRemoteAddr()).thenReturn("127.0.0.1");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
    }
    private ProceedingJoinPoint success() throws Throwable {var point=mock(ProceedingJoinPoint.class);when(point.proceed()).thenReturn("trade-list");return point;}

    @Test void logPersistsInSeparateWritableTransactionAndOuterQueryRemainsReadOnly() throws Throwable {
        request("/admin/trades");long before=logs.count();
        assertThat(query.invoke(success())).isEqualTo("trade-list");
        assertThat(observation.writerReadOnly).isFalse();assertThat(observation.writerTransactionActive).isTrue();
        assertThat(observation.writerEntityManager).isNotSameAs(observation.outerEntityManager);
        assertThat(observation.outerAfterEntityManager).isSameAs(observation.outerEntityManager);
        assertThat(observation.outerAfterReadOnly).isTrue();assertThat(logs.count()).isEqualTo(before+1);
    }

    @Test void failedLogInsertDoesNotMarkReadOnlyBusinessTransactionRollbackOnly() throws Throwable {
        request(null);long before=logs.count();
        // api_path 的真实非空约束使 saveAndFlush 失败，原事务仍可读取并正常结束。
        assertThat(query.invoke(success())).isEqualTo("trade-list");
        assertThat(observation.outerAfterReadOnly).isTrue();assertThat(observation.writerEntityManager).isNotSameAs(observation.outerEntityManager);
        assertThat(observation.lastCount).isEqualTo(before);assertThat(logs.count()).isEqualTo(before);
    }

    @Test void failedLogDoesNotReplaceOriginalBusinessException() throws Throwable {
        request(null);var point=mock(ProceedingJoinPoint.class);var original=new IllegalStateException("business failed");when(point.proceed()).thenThrow(original);
        assertThatThrownBy(()->query.invoke(point)).isSameAs(original);
    }

    static class Observation {
        EntityManager outerEntityManager,writerEntityManager,outerAfterEntityManager;
        boolean writerReadOnly,writerTransactionActive,outerAfterReadOnly;
        long lastCount;
    }
    static class ReadOnlyQuery {
        private final ApiPerformanceAspect aspect;
        private final ApiPerformanceLogRepository logs;
        private final EntityManagerFactory factory;
        private final Observation observation;
        ReadOnlyQuery(ApiPerformanceAspect aspect,ApiPerformanceLogRepository logs,EntityManagerFactory factory,Observation observation){this.aspect=aspect;this.logs=logs;this.factory=factory;this.observation=observation;}
        @Transactional(readOnly=true)
        public Object invoke(ProceedingJoinPoint point) throws Throwable {
            observation.outerEntityManager=EntityManagerFactoryUtils.getTransactionalEntityManager(factory);
            Object result=aspect.monitorApiPerformance(point);
            observation.outerAfterEntityManager=EntityManagerFactoryUtils.getTransactionalEntityManager(factory);
            observation.outerAfterReadOnly=TransactionSynchronizationManager.isCurrentTransactionReadOnly();
            observation.lastCount=logs.count();
            return result;
        }
    }
    @Configuration @EnableTransactionManagement @EnableJpaAuditing
    @EnableJpaRepositories(basePackageClasses=ApiPerformanceLogRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=ApiPerformanceLogRepository.class))
    @Import({ApiPerformanceAspect.class,ApiPerformanceLogWriter.class})
    static class Config {
        @Bean DataSource dataSource(){return new org.springframework.jdbc.datasource.DriverManagerDataSource("jdbc:h2:mem:api-log-isolation;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){
            var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(source);factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setManagedTypes(PersistenceManagedTypes.of(ApiPerformanceLog.class.getName()));
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
        @Bean Observation observation(){return new Observation();}
        @Bean UserRepository users(EntityManagerFactory factory,Observation observation){
            UserRepository users=mock(UserRepository.class);
            when(users.findByUsername("log-reader")).thenAnswer(invocation->{
                observation.writerReadOnly=TransactionSynchronizationManager.isCurrentTransactionReadOnly();
                observation.writerTransactionActive=TransactionSynchronizationManager.isActualTransactionActive();
                observation.writerEntityManager=EntityManagerFactoryUtils.getTransactionalEntityManager(factory);
                User user=new User();user.setId(42L);return Optional.of(user);
            });return users;
        }
        @Bean ReadOnlyQuery query(ApiPerformanceAspect aspect,ApiPerformanceLogRepository logs,EntityManagerFactory factory,Observation observation){return new ReadOnlyQuery(aspect,logs,factory,observation);}
    }
}
