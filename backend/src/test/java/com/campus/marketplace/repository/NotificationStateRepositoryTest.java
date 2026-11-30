package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.Notification;
import com.campus.marketplace.common.enums.NotificationStatus;
import com.campus.marketplace.common.enums.NotificationType;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import javax.sql.DataSource;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import static org.assertj.core.api.Assertions.assertThat;
@SpringJUnitConfig(NotificationStateRepositoryTest.Config.class)
@Transactional
class NotificationStateRepositoryTest {
 @Autowired NotificationRepository repository;
 Notification insert(long owner,NotificationStatus status){
  return repository.saveAndFlush(Notification.builder().receiverId(owner).title("审核结果").content("测试通知").type(NotificationType.GOODS_APPROVED).status(status).createdAt(LocalDateTime.parse("2026-10-20T12:00:00")).build());
 }
 @Test void repeatedReadDoesNotChangeCountAgain(){
  var n=insert(1,NotificationStatus.UNREAD);
  assertThat(repository.markAsRead(1L,List.of(n.getId()))).isEqualTo(1);
  assertThat(repository.countUnreadByReceiverId(1L)).isZero();
  assertThat(repository.markAsRead(1L,List.of(n.getId()))).isZero();
 }
 @Test void deletedAndOtherUsersNotificationsCannotBeMarkedRead(){
  var deleted=insert(1,NotificationStatus.DELETED);var other=insert(2,NotificationStatus.UNREAD);
  assertThat(repository.markAsRead(1L,List.of(deleted.getId(),other.getId()))).isZero();
  assertThat(repository.countUnreadByReceiverId(2L)).isEqualTo(1);
  assertThat(repository.findByReceiverIdAndStatus(1L,null,PageRequest.of(0,10))).isEmpty();
 }
 @Test void equalTimestampsHaveStableNewestIdFirstAcrossPages(){
  var a=insert(1,NotificationStatus.UNREAD);var b=insert(1,NotificationStatus.UNREAD);
  assertThat(repository.findByReceiverIdAndStatus(1L,null,PageRequest.of(0,1)).getContent().get(0).getId()).isEqualTo(b.getId());
  assertThat(repository.findByReceiverIdAndStatus(1L,null,PageRequest.of(1,1)).getContent().get(0).getId()).isEqualTo(a.getId());
 }
 @Test void markAllReadOnlyAffectsCurrentReceiverUnreadRows(){
  insert(1,NotificationStatus.UNREAD);insert(1,NotificationStatus.DELETED);insert(2,NotificationStatus.UNREAD);
  assertThat(repository.markAllAsRead(1L)).isEqualTo(1);
  assertThat(repository.countUnreadByReceiverId(1L)).isZero();
  assertThat(repository.countUnreadByReceiverId(2L)).isEqualTo(1);
  assertThat(repository.markAllAsRead(1L)).isZero();
 }
    @Configuration
    @EnableJpaRepositories(basePackageClasses=NotificationRepository.class,
        includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=NotificationRepository.class))
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:notification-state;MODE=MySQL;DB_CLOSE_DELAY=-1","sa",""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(ds);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            f.setManagedTypes(PersistenceManagedTypes.of(Notification.class.getName()));
            f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
    }
}
