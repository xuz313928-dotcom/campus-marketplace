package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.enums.UserStatus;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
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
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import static org.assertj.core.api.Assertions.assertThat;

@SpringJUnitConfig(ViewHistoryRepositoryTest.Config.class)
@Transactional
class ViewHistoryRepositoryTest {
    @Autowired ViewLogRepository repository;
    @PersistenceContext EntityManager em;
    final LocalDateTime now=LocalDateTime.parse("2026-10-27T12:00:00");
    Campus campus,otherCampus;Category category;User viewer,seller,otherViewer;
    <T extends BaseEntity>T save(T row){row.setCreatedAt(now);row.setUpdatedAt(now);em.persist(row);return row;}
    User user(String name){User row=User.builder().username(name).password("unused-test").campusId(campus.getId()).status(UserStatus.ACTIVE).build();row.setCreatedAt(now);row.setUpdatedAt(now);em.persist(row);return row;}
    Goods goods(String name,GoodsStatus status){return save(Goods.builder().title(name).description("测试商品").categoryId(category.getId()).category(category).sellerId(seller.getId()).seller(seller).campusId(campus.getId()).price(new BigDecimal("10.00")).status(status).build());}
    ViewLog view(User who,Goods item,int minutes){ViewLog row=ViewLog.builder().userId(who.getId()).user(who).goodsId(item.getId()).goods(item).build();row.setCreatedAt(now.plusMinutes(minutes));row.setUpdatedAt(row.getCreatedAt());em.persist(row);em.flush();em.createNativeQuery("update \"t_view_log\" set \"created_at\" = :time where \"id\" = :id").setParameter("time",now.plusMinutes(minutes)).setParameter("id",row.getId()).executeUpdate();return row;}
    @BeforeEach void fixtures(){campus=save(Campus.builder().code("history-north").name("北校区").build());otherCampus=save(Campus.builder().code("history-south").name("南校区").build());category=save(Category.builder().name("history-digital").build());viewer=user("history-viewer");seller=user("history-seller");otherViewer=user("history-other");}
    List<Long> query(int limit){em.flush();return repository.findRecentViewedGoodsIds(viewer.getId(),campus.getId(),List.of(GoodsStatus.APPROVED,GoodsStatus.SOLD),PageRequest.of(0,limit));}
    @Test void latestVisitWinsAndRepeatedGoodsAreDistinctWithStableTies(){
        Goods first=goods("重复浏览",GoodsStatus.APPROVED),second=goods("另一商品",GoodsStatus.APPROVED),third=goods("同时间商品",GoodsStatus.SOLD);
        view(viewer,first,0);view(viewer,second,3);view(viewer,first,5);view(viewer,third,3);
        assertThat(query(50)).containsExactly(first.getId(),third.getId(),second.getId());
    }
    @Test void hiddenAndDeletedRecordsAreFilteredBeforeLimit(){
        Goods actual=goods("正常商品",GoodsStatus.APPROVED);view(viewer,actual,0);
        for(GoodsStatus status:List.of(GoodsStatus.PENDING,GoodsStatus.REJECTED,GoodsStatus.LOCKED,GoodsStatus.OFFLINE))view(viewer,goods("隐藏"+status,status),10);
        Goods otherSchool=goods("跨校商品",GoodsStatus.APPROVED);otherSchool.setCampusId(otherCampus.getId());view(viewer,otherSchool,10);
        Goods deleted=goods("删除商品",GoodsStatus.APPROVED);deleted.setDeleted(true);view(viewer,deleted,10);
        ViewLog deletedView=view(viewer,goods("删除记录",GoodsStatus.APPROVED),10);deletedView.setDeleted(true);
        view(otherViewer,goods("其它账号",GoodsStatus.APPROVED),10);
        assertThat(query(1)).containsExactly(actual.getId());
    }
    @Test void ownNonPublicGoodsRemainVisibleAndUnknownCampusNeverBecomesGlobal(){
        Goods owned=goods("我自己的待审核商品",GoodsStatus.PENDING);owned.setSellerId(viewer.getId());owned.setSeller(viewer);view(viewer,owned,0);
        assertThat(query(50)).containsExactly(owned.getId());
        assertThat(repository.findRecentViewedGoodsIds(viewer.getId(),null,List.of(GoodsStatus.APPROVED,GoodsStatus.SOLD),PageRequest.of(0,50))).isEmpty();
    }
    @Test void inactiveOrDeletedSellerGoodsAreNotExposed(){
        Goods normal=goods("正常",GoodsStatus.APPROVED);view(viewer,normal,0);
        User banned=user("history-banned");banned.setStatus(UserStatus.BANNED);Goods unavailable=goods("封禁卖家",GoodsStatus.APPROVED);unavailable.setSellerId(banned.getId());unavailable.setSeller(banned);view(viewer,unavailable,10);
        User deleted=user("history-deleted");deleted.setDeletedAt(now);Goods removed=goods("注销卖家",GoodsStatus.APPROVED);removed.setSellerId(deleted.getId());removed.setSeller(deleted);view(viewer,removed,11);
        assertThat(query(50)).containsExactly(normal.getId());
    }
    @Test void clearingOneAccountDoesNotDeleteAnotherAccountsHistory(){
        Goods item=goods("共享商品",GoodsStatus.APPROVED);view(viewer,item,0);view(otherViewer,item,1);em.flush();repository.deleteByUserId(viewer.getId());em.flush();
        assertThat(query(50)).isEmpty();assertThat(repository.findRecentViewedGoodsIds(otherViewer.getId(),campus.getId(),List.of(GoodsStatus.APPROVED),PageRequest.of(0,50))).containsExactly(item.getId());
    }
    @Configuration
    @EnableJpaRepositories(basePackageClasses=ViewLogRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=ViewLogRepository.class))
    static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:view-history;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds){var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(ds);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());f.setManagedTypes(PersistenceManagedTypes.of(ViewLog.class.getName(),Goods.class.getName(),Category.class.getName(),Campus.class.getName(),User.class.getName(),Role.class.getName(),Permission.class.getName(),Tag.class.getName(),GoodsTag.class.getName()));f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.globally_quoted_identifiers","true","hibernate.globally_quoted_identifiers_skip_column_definitions","true","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;}
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
    }
}
