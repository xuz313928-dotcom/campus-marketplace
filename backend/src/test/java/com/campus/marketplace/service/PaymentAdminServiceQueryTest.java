package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.entity.Role;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.service.impl.PaymentAdminServiceImpl;
import jakarta.persistence.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.*;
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

@SpringJUnitConfig(PaymentAdminServiceQueryTest.Config.class)
@Transactional
class PaymentAdminServiceQueryTest {
 @PersistenceContext EntityManager em;
 User buyer,seller;Goods goods;PaymentAdminServiceImpl service;OrderRepository orders;
 final LocalDateTime at=LocalDateTime.of(2026,11,4,12,0);
 <T extends BaseEntity>T persist(T entity){entity.setCreatedAt(at);entity.setUpdatedAt(at);em.persist(entity);return entity;}
 User user(String name){User user=new User();user.setUsername(name);user.setPassword("test-only");user.setEmail(name+"@example.test");user.setCreatedAt(at);user.setUpdatedAt(at);em.persist(user);return user;}
 @BeforeEach void setup(){orders=mock(OrderRepository.class);service=new PaymentAdminServiceImpl(orders,em);buyer=user("pay-query-buyer");seller=user("pay-query-seller");var category=persist(Category.builder().name("查询测试").build());goods=persist(Goods.builder().title("查询商品").description("测试").price(BigDecimal.TEN).categoryId(category.getId()).category(category).sellerId(seller.getId()).seller(seller).status(GoodsStatus.APPROVED).build());}
 Order order(String number,OrderStatus status,boolean paid){var row=Order.builder().orderNo(number).goodsId(goods.getId()).goods(goods).buyerId(buyer.getId()).buyer(buyer).sellerId(seller.getId()).seller(seller).amount(BigDecimal.TEN).actualAmount(BigDecimal.TEN).status(status).paymentMethod("ALIPAY").paymentTime(paid?at:null).paymentTransactionId(paid?"20261104-"+number:null).build();return persist(row);}
 @Test void deliveryAndRefundStagesRemainInDefaultPaymentRecordsAndStatistics(){
  var states=List.of(OrderStatus.PAID,OrderStatus.SHIPPED,OrderStatus.DELIVERED,OrderStatus.COMPLETED,OrderStatus.REVIEWED,OrderStatus.REFUNDING,OrderStatus.REFUNDED);
  for(var status:states)order("ORD-"+status,status,true);order("ORD-UNPAID",OrderStatus.PENDING_PAYMENT,false);order("ORD-LEGACY",OrderStatus.COMPLETED,false);em.flush();
  var page=service.listPayments(null,null,null,null,null,0,20);assertThat(page.getTotalElements()).isEqualTo(7);assertThat(page.getContent()).extracting(r->r.status()).containsExactlyInAnyOrderElementsOf(states.stream().map(Enum::name).toList());
  var stats=service.getStatistics(null,null);assertThat(stats.totalPayments()).isEqualTo(7);assertThat(stats.totalAmount()).isEqualByComparingTo("70.00");assertThat(stats.refundedPayments()).isEqualTo(1);assertThat(stats.successPayments()).isEqualTo(6);
 }
 @Test void merchantOrderNumberAndChannelTransactionRemainSeparate(){var row=order("ORD-MERCHANT",OrderStatus.PAID,true);when(orders.findByOrderNoWithDetails("ORD-MERCHANT")).thenReturn(Optional.of(row));var dto=service.getPaymentDetail("ORD-MERCHANT");assertThat(dto.orderNo()).isEqualTo("ORD-MERCHANT");assertThat(dto.transactionId()).isEqualTo("20261104-ORD-MERCHANT");}
 @Test void missingChannelTransactionIsNotFabricatedFromMerchantOrderNumber(){var row=order("ORD-LEGACY",OrderStatus.COMPLETED,false);when(orders.findByOrderNoWithDetails("ORD-LEGACY")).thenReturn(Optional.of(row));assertThat(service.getPaymentDetail("ORD-LEGACY").transactionId()).isNull();}
 @Configuration static class Config {
  @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:payment-admin-query;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa","");}
  @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds){var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(ds);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());f.setManagedTypes(PersistenceManagedTypes.of(Order.class.getName(),Goods.class.getName(),Category.class.getName(),User.class.getName(),Campus.class.getName(),Role.class.getName(),Permission.class.getName(),Tag.class.getName(),GoodsTag.class.getName()));f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.globally_quoted_identifiers","true","hibernate.globally_quoted_identifiers_skip_column_definitions","true","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;}
  @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
 }
}
