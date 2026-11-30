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
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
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

@SpringJUnitConfig(FavoriteVisibilityRepositoryTest.Config.class)
@Transactional
class FavoriteVisibilityRepositoryTest {
    @Autowired FavoriteRepository repository;
    @PersistenceContext EntityManager em;
    final LocalDateTime now=LocalDateTime.parse("2026-10-27T12:00:00");
    Campus campus,otherCampus;Category category;User viewer,seller,otherViewer;
    <T extends BaseEntity>T save(T row){row.setCreatedAt(now);row.setUpdatedAt(now);em.persist(row);return row;}
    User user(String name){User row=User.builder().username(name).password("unused-test").campusId(campus.getId()).status(UserStatus.ACTIVE).build();row.setCreatedAt(now);row.setUpdatedAt(now);em.persist(row);return row;}
    Goods goods(String name,GoodsStatus status){return save(Goods.builder().title(name).description("仓储权限测试商品").categoryId(category.getId()).category(category).sellerId(seller.getId()).seller(seller).campusId(campus.getId()).price(new BigDecimal("10.00")).status(status).build());}
    Favorite favorite(User who,Goods item,int minutes){Favorite row=Favorite.builder().userId(who.getId()).user(who).goodsId(item.getId()).goods(item).build();row.setCreatedAt(now.plusMinutes(minutes));row.setUpdatedAt(row.getCreatedAt());em.persist(row);return row;}
    @BeforeEach void fixtures(){campus=save(Campus.builder().code("favorite-north").name("北校区").build());otherCampus=save(Campus.builder().code("favorite-south").name("南校区").build());category=save(Category.builder().name("favorite-digital").build());viewer=user("favorite-viewer");seller=user("favorite-seller");otherViewer=user("favorite-other");}
    Page<Favorite> query(Long campusId,boolean crossCampus,int page,int size){em.flush();return repository.findVisibleByUserIdWithGoods(viewer.getId(),campusId,crossCampus,List.of(GoodsStatus.APPROVED,GoodsStatus.SOLD),PageRequest.of(page,size,Sort.by(Sort.Direction.DESC,"createdAt","id")));}
    @Test void campusMissingOnEitherSideNeverGrantsGlobalAccess(){
        Goods same=goods("同校",GoodsStatus.APPROVED);favorite(viewer,same,1);
        Goods other=goods("跨校",GoodsStatus.APPROVED);other.setCampusId(otherCampus.getId());favorite(viewer,other,2);
        Goods missing=goods("无校区",GoodsStatus.APPROVED);missing.setCampusId(null);favorite(viewer,missing,3);
        assertThat(query(campus.getId(),false,0,20).map(Favorite::getGoodsId)).containsExactly(same.getId());
        assertThat(query(null,false,0,20)).isEmpty();
        assertThat(query(campus.getId(),true,0,20).map(Favorite::getGoodsId)).containsExactly(missing.getId(),other.getId(),same.getId());
    }
    @Test void unavailableGoodsAndSellerAreExcludedBeforePagingAndCount(){
        Goods approved=goods("在售",GoodsStatus.APPROVED),sold=goods("已售",GoodsStatus.SOLD);favorite(viewer,approved,1);favorite(viewer,sold,2);
        for(GoodsStatus status:List.of(GoodsStatus.PENDING,GoodsStatus.REJECTED,GoodsStatus.LOCKED,GoodsStatus.OFFLINE))favorite(viewer,goods("隐藏"+status,status),20);
        Goods deleted=goods("已删商品",GoodsStatus.APPROVED);deleted.setDeleted(true);favorite(viewer,deleted,21);
        Favorite removed=favorite(viewer,goods("已删收藏",GoodsStatus.APPROVED),22);removed.setDeleted(true);
        User banned=user("favorite-banned");banned.setStatus(UserStatus.BANNED);Goods blocked=goods("封禁卖家",GoodsStatus.APPROVED);blocked.setSellerId(banned.getId());blocked.setSeller(banned);favorite(viewer,blocked,23);
        User deactivated=user("favorite-deactivated");deactivated.setDeletedAt(now);Goods closed=goods("注销卖家",GoodsStatus.APPROVED);closed.setSellerId(deactivated.getId());closed.setSeller(deactivated);favorite(viewer,closed,24);
        favorite(otherViewer,goods("别人的收藏",GoodsStatus.APPROVED),25);
        Page<Favorite> first=query(campus.getId(),false,0,1),second=query(campus.getId(),false,1,1);
        assertThat(first.map(Favorite::getGoodsId)).containsExactly(sold.getId());assertThat(first.getTotalElements()).isEqualTo(2);assertThat(first.isLast()).isFalse();
        assertThat(second.map(Favorite::getGoodsId)).containsExactly(approved.getId());assertThat(second.getTotalElements()).isEqualTo(2);assertThat(second.isLast()).isTrue();
    }
    @Configuration
    @EnableJpaRepositories(basePackageClasses=FavoriteRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=FavoriteRepository.class))
    static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:favorite-visibility;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds){var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(ds);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());f.setManagedTypes(PersistenceManagedTypes.of(Favorite.class.getName(),Goods.class.getName(),Category.class.getName(),Campus.class.getName(),User.class.getName(),Role.class.getName(),Permission.class.getName(),Tag.class.getName(),GoodsTag.class.getName()));f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.globally_quoted_identifiers","true","hibernate.globally_quoted_identifiers_skip_column_definitions","true","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;}
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
    }
}