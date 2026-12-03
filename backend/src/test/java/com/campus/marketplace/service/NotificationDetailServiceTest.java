package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.Notification;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.NotificationServiceImpl;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.*;
import javax.sql.DataSource;
import java.time.LocalDateTime;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(NotificationDetailServiceTest.Config.class) @Transactional
class NotificationDetailServiceTest {
    @Autowired NotificationService service;
    @Autowired NotificationRepository repository;
    @Autowired EmailTemplateService email;
    @Autowired WebPushService push;
    @BeforeEach void login(){SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(7L,null,List.of(new SimpleGrantedAuthority("ROLE_USER"))));clearInvocations(email,push);}
    @AfterEach void logout(){SecurityContextHolder.clearContext();}
    Notification stored(Long owner,NotificationStatus status){return repository.saveAndFlush(Notification.builder()
            .receiverId(owner).status(status).type(NotificationType.ORDER_PAID).title("交易进度更新")
            .content("完整正文第一段\n\n"+"完整说明".repeat(300)+"<script>仅作为文本</script>")
            .relatedId(28L).relatedType("order").link("/orders/ORD123")
            .createdAt(LocalDateTime.parse("2026-12-03T09:30:00")).build());}
    @Test void readsFullOwnedNotificationWithoutChangingReadStateOrSendingAnything(){
        Notification row=stored(7L,NotificationStatus.UNREAD);long unread=service.getUnreadCount();
        var response=service.getNotification(row.getId());
        assertThat(response.getTitle()).isEqualTo(row.getTitle());assertThat(response.getContent()).isEqualTo(row.getContent());
        assertThat(response.getType()).isEqualTo(row.getType());assertThat(response.getCreatedAt()).isEqualTo(row.getCreatedAt());
        assertThat(response.getRelatedId()).isEqualTo(28L);assertThat(response.getRelatedType()).isEqualTo("order");assertThat(response.getLink()).isEqualTo("/orders/ORD123");
        assertThat(response.getStatus()).isEqualTo(NotificationStatus.UNREAD);assertThat(response.getReadAt()).isNull();
        assertThat(service.getUnreadCount()).isEqualTo(unread);assertThat(repository.findById(row.getId()).orElseThrow().getStatus()).isEqualTo(NotificationStatus.UNREAD);
        verifyNoInteractions(email,push);
    }
    @Test void missingDeletedAndAnotherAccountsNotificationHaveTheSameNotFoundResult(){
        Notification own=stored(7L,NotificationStatus.UNREAD),other=stored(9L,NotificationStatus.UNREAD),deleted=stored(7L,NotificationStatus.DELETED);
        for(Long id:List.of(other.getId(),deleted.getId(),Long.MAX_VALUE,0L)){
            assertThatThrownBy(()->service.getNotification(id)).isInstanceOfSatisfying(BusinessException.class,error->{
                assertThat(error.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND);assertThat(error.getMessage()).isEqualTo("通知不存在或已删除");});
        }
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(9L,null,List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
        assertThatThrownBy(()->service.getNotification(own.getId())).isInstanceOf(BusinessException.class);
        assertThat(service.getNotification(other.getId()).getId()).isEqualTo(other.getId());
        verifyNoInteractions(email,push);
    }
    @Test void authenticationIsRequiredEvenWhenServiceIsCalledDirectly(){
        Notification row=stored(7L,NotificationStatus.UNREAD);SecurityContextHolder.clearContext();
        assertThatThrownBy(()->service.getNotification(row.getId())).isInstanceOfSatisfying(BusinessException.class,error->assertThat(error.getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED));
    }

    @Configuration @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses=NotificationRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=NotificationRepository.class))
    static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:notification-detail;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(source);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());f.setManagedTypes(PersistenceManagedTypes.of(Notification.class.getName()));f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;}
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
        @Bean EmailTemplateService email(){return mock(EmailTemplateService.class);}
        @Bean WebPushService push(){return mock(WebPushService.class);}
        @Bean NotificationService service(NotificationRepository repository,EmailTemplateService email,WebPushService push){return new NotificationServiceImpl(repository,mock(UserRepository.class),email,null,mock(NotificationPreferenceService.class),push,mock(NotificationTemplateService.class),mock(org.springframework.core.env.Environment.class));}
    }
}
