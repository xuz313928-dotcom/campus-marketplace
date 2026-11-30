package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.Role;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.AppealServiceImpl;
import jakarta.persistence.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.*;
import org.springframework.data.domain.PageRequest;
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
import static org.assertj.core.api.Assertions.*;

@SpringJUnitConfig(DisputeOrderQueryTest.Config.class)
@Transactional
class DisputeOrderQueryTest {
    @PersistenceContext EntityManager em;
    DisputeRepository disputes;AppealRepository appeals;AppealServiceImpl appealService;
    User buyer,seller,outsider;Goods goods;Order first,second;Dispute caseOne,caseTwo;
    final LocalDateTime now=LocalDateTime.now();
    <T extends BaseEntity>T persist(T row){row.setCreatedAt(now);row.setUpdatedAt(now);em.persist(row);return row;}
    User user(String name){var row=User.builder().username(name).password("unused-fixture").build();row.setCreatedAt(now);row.setUpdatedAt(now);em.persist(row);return row;}
    Order order(String number){return persist(Order.builder().orderNo(number).goodsId(goods.getId()).buyerId(buyer.getId()).sellerId(seller.getId()).amount(BigDecimal.TEN).actualAmount(BigDecimal.TEN).status(OrderStatus.COMPLETED).build());}
    Dispute dispute(Order order,String number){var row=new Dispute();row.setDisputeCode(number);row.setOrderId(order.getId());row.setInitiatorId(buyer.getId());row.setInitiatorRole(DisputeRole.BUYER);row.setRespondentId(seller.getId());row.setDisputeType(DisputeType.QUALITY_ISSUE);row.setDescription("真实隔离数据库测试");row.setStatus(DisputeStatus.NEGOTIATING);return persist(row);}
    void appeal(Long owner,AppealTargetType type,Long target){var row=Appeal.builder().userId(owner).targetType(type).targetId(target).appealType(AppealType.OTHER).reason("隔离数据库中的申诉记录").status(AppealStatus.PENDING).deadline(now.plusDays(3)).build();persist(row);}
    @BeforeEach void fixtures(){
        var factory=new JpaRepositoryFactory(em);disputes=factory.getRepository(DisputeRepository.class);appeals=factory.getRepository(AppealRepository.class);appealService=new AppealServiceImpl(appeals,null,null,null,null,null,null,null,null,null);
        buyer=user("case-buyer");seller=user("case-seller");outsider=user("case-outsider");var category=persist(Category.builder().name("测试分类").build());goods=persist(Goods.builder().title("测试教材").description("数据库验收").sellerId(seller.getId()).categoryId(category.getId()).price(BigDecimal.TEN).build());
        first=order("ORDER-FIRST");second=order("ORDER-SECOND");caseOne=dispute(first,"CASE-FIRST");caseTwo=dispute(second,"CASE-SECOND");
        appeal(buyer.getId(),AppealTargetType.DISPUTE_DECISION,caseOne.getId());appeal(buyer.getId(),AppealTargetType.DISPUTE_DECISION,caseTwo.getId());appeal(outsider.getId(),AppealTargetType.DISPUTE_DECISION,caseOne.getId());appeal(buyer.getId(),AppealTargetType.GOODS_OFFLINE,caseOne.getId());em.flush();
    }
    @Test void orderFilteringIncludesBuyerAndSellerButExcludesOtherUsersAndOrders(){
        var page=PageRequest.of(0,1);
        assertThat(disputes.findByUserIdAndOrderIdWithStatus(buyer.getId(),first.getId(),null,page).getContent()).extracting(Dispute::getId).containsExactly(caseOne.getId());
        assertThat(disputes.findByUserIdAndOrderIdWithStatus(seller.getId(),first.getId(),null,page).getTotalElements()).isEqualTo(1);
        assertThat(disputes.findByUserIdAndOrderIdWithStatus(outsider.getId(),first.getId(),null,page)).isEmpty();
    }
    @Test void orderFilteringComposesWithStatusAndKeepsCounts(){
        assertThat(disputes.findByUserIdAndOrderIdWithStatus(buyer.getId(),first.getId(),DisputeStatus.COMPLETED,PageRequest.of(0,20))).isEmpty();
        assertThat(disputes.findByUserIdAndOrderIdWithStatus(buyer.getId(),second.getId(),DisputeStatus.NEGOTIATING,PageRequest.of(0,20)).getTotalElements()).isEqualTo(1);
    }
    @Test void appealLookupComposesOwnerTargetTypeAndTargetId(){
        var result=appealService.getUserAppeals(buyer.getId(),AppealTargetType.DISPUTE_DECISION,caseOne.getId(),PageRequest.of(0,20));
        assertThat(result.getTotalElements()).isEqualTo(1);
        assertThat(result.getContent()).allSatisfy(row->{assertThat(row.getUserId()).isEqualTo(buyer.getId());assertThat(row.getTargetType()).isEqualTo(AppealTargetType.DISPUTE_DECISION);assertThat(row.getTargetId()).isEqualTo(caseOne.getId());});
    }
    @Test void incompleteAppealFilterIsRejectedInsteadOfReturningAllPrivateHistory(){
        assertThatThrownBy(()->appealService.getUserAppeals(buyer.getId(),null,caseOne.getId(),PageRequest.of(0,20))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->appealService.getUserAppeals(buyer.getId(),AppealTargetType.DISPUTE_DECISION,null,PageRequest.of(0,20))).isInstanceOf(BusinessException.class);
    }
    @Configuration static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:dispute-order-filter;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds){var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(ds);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());f.setManagedTypes(PersistenceManagedTypes.of(Dispute.class.getName(),Appeal.class.getName(),Order.class.getName(),Goods.class.getName(),Category.class.getName(),User.class.getName(),Campus.class.getName(),Role.class.getName(),Permission.class.getName(),Tag.class.getName(),GoodsTag.class.getName()));f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.globally_quoted_identifiers","true","hibernate.globally_quoted_identifiers_skip_column_definitions","true","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;}
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
    }
}
