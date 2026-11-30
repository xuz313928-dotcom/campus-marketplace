package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.entity.Role;
import com.campus.marketplace.repository.base.SoftDeleteJpaRepository;
import jakarta.persistence.EntityManager;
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
import java.time.LocalDateTime;
import java.util.Map;
import static org.assertj.core.api.Assertions.assertThat;

@SpringJUnitConfig(PostReactionRepositoryTest.Config.class)
@Transactional
class PostReactionRepositoryTest {
 @Autowired PostLikeRepository likes;
 @Autowired PostCollectRepository collects;
 @Autowired EntityManager em;
 private long[] postAndUser() {
  var user=new User(); user.setUsername("reaction-test");user.setPassword("test-only");user.setEmail("reaction@example.test");user.setCreatedAt(LocalDateTime.now());user.setUpdatedAt(LocalDateTime.now());em.persist(user);
  var post=new Post();post.setTitle("测试动态");post.setContent("测试正文");post.setAuthorId(user.getId());post.setCreatedAt(LocalDateTime.now());post.setUpdatedAt(LocalDateTime.now());em.persist(post);em.flush();
  return new long[]{post.getId(),user.getId()};
 }
 @Test void cancelledCollectionIsNotCurrentAndItsUniqueRowCanBeRestored() {
  var ids=postAndUser();var row=PostCollect.builder().postId(ids[0]).userId(ids[1]).build();row.setCreatedAt(LocalDateTime.now());row.setUpdatedAt(LocalDateTime.now());collects.saveAndFlush(row);
  assertThat(collects.existsByPostIdAndUserId(ids[0],ids[1])).isTrue();assertThat(collects.countByPostId(ids[0])).isEqualTo(1);
  collects.delete(row);collects.flush();em.clear();
  assertThat(collects.existsByPostIdAndUserId(ids[0],ids[1])).isFalse();assertThat(collects.countByPostId(ids[0])).isZero();
  var tombstone=collects.findByPostIdAndUserId(ids[0],ids[1]).orElseThrow();assertThat(tombstone.isDeleted()).isTrue();tombstone.setDeleted(false);tombstone.setDeletedAt(null);collects.saveAndFlush(tombstone);
  assertThat(collects.existsByPostIdAndUserId(ids[0],ids[1])).isTrue();assertThat(collects.countByPostId(ids[0])).isEqualTo(1);assertThat(collects.findAll()).hasSize(1);
 }
 @Test void cancelledLikeIsNotCurrentAndItsUniqueRowCanBeRestored() {
  var ids=postAndUser();var row=PostLike.builder().postId(ids[0]).userId(ids[1]).build();row.setCreatedAt(LocalDateTime.now());row.setUpdatedAt(LocalDateTime.now());likes.saveAndFlush(row);
  assertThat(likes.existsByPostIdAndUserId(ids[0],ids[1])).isTrue();assertThat(likes.countByPostId(ids[0])).isEqualTo(1);
  likes.delete(row);likes.flush();em.clear();
  assertThat(likes.existsByPostIdAndUserId(ids[0],ids[1])).isFalse();assertThat(likes.countByPostId(ids[0])).isZero();
  var tombstone=likes.findByPostIdAndUserId(ids[0],ids[1]).orElseThrow();tombstone.setDeleted(false);tombstone.setDeletedAt(null);likes.saveAndFlush(tombstone);
  assertThat(likes.existsByPostIdAndUserId(ids[0],ids[1])).isTrue();assertThat(likes.countByPostId(ids[0])).isEqualTo(1);assertThat(likes.findAll()).hasSize(1);
 }
 @Configuration
 @EnableJpaRepositories(basePackageClasses=PostLikeRepository.class,repositoryBaseClass=SoftDeleteJpaRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes={PostLikeRepository.class,PostCollectRepository.class}))
 static class Config {
  @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:post-reactions;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
  @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds){var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(ds);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());f.setManagedTypes(PersistenceManagedTypes.of(PostLike.class.getName(),PostCollect.class.getName(),Post.class.getName(),User.class.getName(),Campus.class.getName(),Role.class.getName(),Permission.class.getName()));f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.globally_quoted_identifiers","true","hibernate.globally_quoted_identifiers_skip_column_definitions","true","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;}
  @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
 }
}
