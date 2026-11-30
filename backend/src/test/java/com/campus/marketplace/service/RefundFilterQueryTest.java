package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.request.RefundFilterRequest;
import com.campus.marketplace.common.entity.RefundRequest;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.RefundStatus;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.RefundRequestRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.impl.RefundServiceImpl;
import jakarta.persistence.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.support.JpaRepositoryFactory;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import javax.sql.DataSource;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(RefundFilterQueryTest.Config.class)
@Transactional
class RefundFilterQueryTest {
    @PersistenceContext EntityManager em;
    RefundServiceImpl service;
    UserRepository users;
    @BeforeEach void setup() {
        users=mock(UserRepository.class);
        var repository=new JpaRepositoryFactory(em).getRepository(RefundRequestRepository.class);
        service=new RefundServiceImpl(repository,null,null,users,null,null,null,null,null,null,null,null);
        refund("RFD-match-paid", "ORD-match-1", 1L, RefundStatus.REFUNDED);
        refund("RFD-match-open", "ORD-match-2", 1L, RefundStatus.APPLIED);
        refund("RFD-match-other", "ORD-match-3", 2L, RefundStatus.APPLIED);
        refund("RFD-unrelated", "ORD-other", 1L, RefundStatus.APPLIED);
    }
    void refund(String number,String order,Long owner,RefundStatus status) {
        var row=RefundRequest.builder().refundNo(number).orderNo(order).applicantId(owner)
                .status(status).amount(BigDecimal.TEN).channel("ALIPAY").build();
        row.setCreatedAt(LocalDateTime.now());row.setUpdatedAt(row.getCreatedAt());em.persist(row);em.flush();
    }
    @Test void adminSearchCombinesKeywordWithStatusAndKeepsTotalAccurate() {
        var result=service.listAllRefunds(RefundFilterRequest.builder().keyword("match").status(RefundStatus.APPLIED).size(1).build());
        assertThat(result.getTotalElements()).isEqualTo(2);
        assertThat(result.getContent()).extracting(RefundRequest::getStatus).containsOnly(RefundStatus.APPLIED);
    }
    @Test void adminOrderNumberIsAnExactFilter() {
        var result=service.listAllRefunds(RefundFilterRequest.builder().orderNo("ORD-match-2").build());
        assertThat(result.getContent()).extracting(RefundRequest::getRefundNo).containsExactly("RFD-match-open");
    }
    @Test void studentSearchKeepsOwnershipWhenCombiningFilters() {
        var user=User.builder().username("refund-buyer").build();user.setId(1L);
        when(users.findByUsername("refund-buyer")).thenReturn(Optional.of(user));
        try(var security=mockStatic(SecurityUtil.class)) {
            security.when(SecurityUtil::getCurrentUsername).thenReturn("refund-buyer");
            var result=service.listMyRefunds(RefundFilterRequest.builder().keyword(" match ").status(RefundStatus.APPLIED).build());
            assertThat(result.getTotalElements()).isEqualTo(1);
            assertThat(result.getContent()).extracting(RefundRequest::getRefundNo).containsExactly("RFD-match-open");
        }
    }
    @Test void wildcardCharactersAreSearchedLiterally() {
        assertThat(service.listAllRefunds(RefundFilterRequest.builder().keyword("%").build()).getTotalElements()).isZero();
    }
    @Configuration static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:refund-filter;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds){
            var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(ds);factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setManagedTypes(PersistenceManagedTypes.of(RefundRequest.class.getName()));
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false"));return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
    }
}
