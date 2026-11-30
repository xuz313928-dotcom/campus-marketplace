package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import jakarta.persistence.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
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

@SpringJUnitConfig(GoodsReviewReadRepositoryTest.Config.class)
@Transactional
class GoodsReviewReadRepositoryTest {
    @Autowired GoodsReviewReadRepository repository;
    @PersistenceContext EntityManager em;
    final LocalDateTime now=LocalDateTime.parse("2026-10-26T12:00:00");
    User buyer,seller,outsider; Goods goods,otherGoods; int sequence;
    <T extends BaseEntity> T save(T entity){entity.setCreatedAt(now);entity.setUpdatedAt(now);em.persist(entity);return entity;}
    User user(String name){User row=User.builder().username(name).password("test-only-unused").build();row.setCreatedAt(now);row.setUpdatedAt(now);em.persist(row);return row;}
    @BeforeEach void setup(){
        buyer=user("buyer");seller=user("seller");outsider=user("outsider");
        Category category=save(Category.builder().name("图书").build());
        goods=save(Goods.builder().title("原商品").description("说明").categoryId(category.getId()).sellerId(seller.getId()).price(BigDecimal.TEN).build());
        otherGoods=save(Goods.builder().title("其它商品").description("说明").categoryId(category.getId()).sellerId(seller.getId()).price(BigDecimal.TEN).build());
    }
    Order order(Goods item,LocalDateTime completed){return save(Order.builder().orderNo("TEST"+(++sequence)).goodsId(item.getId()).buyerId(buyer.getId()).sellerId(seller.getId()).amount(BigDecimal.TEN).actualAmount(BigDecimal.TEN).status(OrderStatus.COMPLETED).completedAt(completed).build());}
    Review online(Order order,User author){return save(Review.builder().orderId(order.getId()).buyerId(buyer.getId()).sellerId(seller.getId()).reviewerId(author.getId()).revieweeId(author==buyer?seller.getId():buyer.getId()).reviewerRole(author==buyer?"BUYER":"SELLER").rating(5).content("真实评价").build());}
    MeetupReservation meetup(Goods item,LocalDateTime completed){
        MeetupReservation row=new MeetupReservation();row.setGoodsId(item.getId());row.setBuyerId(buyer.getId());row.setSellerId(seller.getId());row.setTitle("线下交易");row.setPrice(BigDecimal.TEN);row.setMeetupPlace("校门");row.setMeetupTime(now);row.setStatus("COMPLETED");row.setCompletedAt(completed);row.setCreatedAt(now);row.setUpdatedAt(now);em.persist(row);return row;
    }
    MeetupReview offline(MeetupReservation trade,User author){MeetupReview row=new MeetupReview();row.setReservationId(trade.getId());row.setReviewerId(author.getId());row.setRevieweeId(author==buyer?seller.getId():buyer.getId());row.setReviewerRole(author==buyer?"BUYER":"SELLER");row.setStars(4);row.setContent("真实线下评价");row.setCreatedAt(now);em.persist(row);return row;}
    List<Review> online(){em.flush();return repository.onlinePublic(goods.getId(),now.minusDays(7));}
    List<MeetupReview> offline(){em.flush();return repository.meetupPublic(goods.getId(),now.minusDays(7));}

    @Test void onlineStaysBlindUntilBothActualPartiesSubmit(){
        Order order=order(goods,now);Review first=online(order,buyer);
        assertThat(online()).isEmpty();online(order,outsider);assertThat(online()).isEmpty();
        Review second=online(order,seller);assertThat(online()).containsExactlyInAnyOrder(first,second);
        assertThat(repository.onlineIncoming(seller.getId(),now.minusDays(7))).containsExactly(first);
    }
    @Test void singleOnlinePublishesAtDeadlineAndLegacyBuyerColumnsRemainSupported(){
        Order order=order(goods,now.minusDays(7).plusNanos(1_000_000));Review row=online(order,buyer);row.setReviewerId(null);row.setRevieweeId(null);row.setReviewerRole(null);
        assertThat(online()).isEmpty();order.setCompletedAt(now.minusDays(7));assertThat(online()).containsExactly(row);
        order.setCompletedAt(null);em.flush();
        em.createNativeQuery("update \"t_order\" set \"updated_at\" = :time where \"id\" = :id").setParameter("time",now.minusDays(7)).setParameter("id",order.getId()).executeUpdate();
        em.refresh(order);assertThat(online()).containsExactly(row);
    }
    @Test void hiddenReportedDeletedWrongProductAndUnfinishedOnlineAreNotPublic(){
        Order complete=order(goods,now.minusDays(8));Review hidden=online(complete,buyer);hidden.setStatus(ReviewStatus.HIDDEN);
        Review reported=online(complete,seller);reported.setStatus(ReviewStatus.REPORTED);
        Order deletedTrade=order(goods,now.minusDays(8));online(deletedTrade,buyer);deletedTrade.setDeleted(true);
        Order reviewDeleted=order(goods,now.minusDays(8));online(reviewDeleted,buyer).setDeleted(true);
        Order unfinished=order(goods,now.minusDays(8));online(unfinished,buyer);unfinished.setStatus(OrderStatus.SHIPPED);
        online(order(otherGoods,now.minusDays(8)),buyer);
        assertThat(online()).isEmpty();
    }
    @Test void meetupBlindWindowExcludesVoidedCounterpartButKeepsHiddenTextRowForRedaction(){
        MeetupReservation trade=meetup(goods,now);MeetupReview buyerReview=offline(trade,buyer);
        assertThat(offline()).isEmpty();MeetupReview counterpart=offline(trade,seller);counterpart.setVoided(true);assertThat(offline()).isEmpty();
        counterpart.setVoided(false);buyerReview.setHiddenText(true);assertThat(offline()).containsExactlyInAnyOrder(buyerReview,counterpart);
        assertThat(repository.meetupIncoming(seller.getId(),now.minusDays(7))).containsExactly(buyerReview);
    }
    @Test void meetupSinglePublishesAtDeadlineButNeverWhenVoidedOrUnfinished(){
        MeetupReservation trade=meetup(goods,now.minusDays(7).plusNanos(1_000_000));MeetupReview row=offline(trade,buyer);
        assertThat(offline()).isEmpty();trade.setCompletedAt(now.minusDays(7));assertThat(offline()).containsExactly(row);
        row.setVoided(true);assertThat(offline()).isEmpty();row.setVoided(false);trade.setStatus("ACCEPTED");assertThat(offline()).isEmpty();
        trade.setStatus("COMPLETED");trade.setCompletedAt(null);assertThat(offline()).isEmpty();
        offline(meetup(otherGoods,now.minusDays(8)),buyer);assertThat(offline()).isEmpty();
    }
    @Test void opportunitiesAreScopedToBothProductAndCurrentParticipantIncludingHiddenAuthorship(){
        Order own=order(goods,now);Review online=online(own,buyer);online.setStatus(ReviewStatus.HIDDEN);
        Order other=order(otherGoods,now);online(other,buyer);
        MeetupReservation trade=meetup(goods,now);MeetupReview offline=offline(trade,buyer);offline.setVoided(true);
        MeetupReservation unrelated=meetup(otherGoods,now);offline(unrelated,buyer);em.flush();
        assertThat(repository.onlineTrades(goods.getId(),buyer.getId())).containsExactly(own);
        assertThat(repository.meetupTrades(goods.getId(),buyer.getId())).containsExactly(trade);
        assertThat(repository.onlineReviewed(goods.getId(),buyer.getId())).containsExactly(own.getId());
        assertThat(repository.meetupReviewed(goods.getId(),buyer.getId())).containsExactly(trade.getId());
        assertThat(repository.onlineTrades(goods.getId(),outsider.getId())).isEmpty();
        assertThat(repository.meetupTrades(goods.getId(),outsider.getId())).isEmpty();
        assertThat(repository.onlineReviewed(goods.getId(),seller.getId())).isEmpty();
        assertThat(repository.meetupReviewed(goods.getId(),seller.getId())).isEmpty();
    }
    @Configuration static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:goods-public-review;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds){
            var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(ds);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            f.setManagedTypes(PersistenceManagedTypes.of(Goods.class.getName(),Category.class.getName(),Campus.class.getName(),User.class.getName(),Role.class.getName(),Permission.class.getName(),Tag.class.getName(),GoodsTag.class.getName(),Order.class.getName(),Review.class.getName(),MeetupReservation.class.getName(),MeetupReview.class.getName()));
            f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.globally_quoted_identifiers","true","hibernate.globally_quoted_identifiers_skip_column_definitions","true","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory f){return new JpaTransactionManager(f);}
        @Bean GoodsReviewReadRepository repository(EntityManagerFactory f){return new GoodsReviewReadRepository(SharedEntityManagerCreator.createSharedEntityManager(f));}
    }
}