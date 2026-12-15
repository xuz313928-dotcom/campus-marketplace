package com.campus.marketplace.service.meetup;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.support.SpringContextHolder;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.NotificationService;
import com.campus.marketplace.service.algorithm.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.*;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import javax.sql.DataSource;
import java.io.*;
import java.math.BigDecimal;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.mock;

/** 手动启用的真实 MySQL 事务验证；只向独立验证库添加唯一测试数据，从不清库或删表。 */
@EnabledIfSystemProperty(named="mysql.integration",matches="true")
@SpringJUnitConfig(MySqlMeetupIntegrationTest.Config.class)
class MySqlMeetupIntegrationTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;
    @Autowired RiskAssessmentRepository assessments;
    @Autowired MeetupService service;
    @Autowired CreditLedgerService ledger;
    @Autowired CreditSettlementService settlementService;
    @Autowired CreditSettlementRepository settlements;
    @Autowired CreditAccountRepository accounts;
    @Autowired CreditEventRepository events;
    @Autowired MeetupReservationRepository reservations;
    @Autowired UserRepository users;
    @Autowired GoodsRepository goods;
    @Autowired CategoryRepository categories;
    @Autowired MutableClock clock;
    @Autowired CreditPolicy policy;
    @Autowired com.campus.marketplace.service.algorithm.BayesianCreditService projection;
    User buyer,seller,admin,reviewAdmin;
    Long categoryId;
    @BeforeEach void fixtures(){
        clock.set(Instant.parse("2026-09-01T04:00:00Z"));
        String unique=UUID.randomUUID().toString().replace("-","");
        buyer=user("b_"+unique);seller=user("s_"+unique);admin=user("a_"+unique);reviewAdmin=user("r_"+unique);
        categoryId=categories.saveAndFlush(Category.builder().name("验证_"+unique).description("独立测试库保留记录").build()).getId();
        ledger.ensure(buyer.getId());ledger.ensure(seller.getId());
    }
    @AfterEach void clearAuthentication(){SecurityContextHolder.clearContext();}
    private User user(String username){return users.saveAndFlush(User.builder().username(username).password("integration-only-not-a-login-password").nickname("事务验证").build());}
    private void login(User user,boolean adminRole){SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user.getUsername(),"n/a",List.of(new SimpleGrantedAuthority(adminRole?"ROLE_ADMIN":"ROLE_USER"))));}
    private Long newGoods(){return goods.saveAndFlush(Goods.builder().title("MySQL事务验证_"+UUID.randomUUID()).description("独立数据库验证商品").categoryId(categoryId).sellerId(seller.getId()).status(GoodsStatus.APPROVED).price(new BigDecimal("25.00")).deliveryMethod("MEET").build()).getId();}
    private Long completedMeetup(){
        login(buyer,false);Long id=Long.valueOf(service.create(newGoods(),"图书馆门口",policy.now().plusHours(1)).get("id").toString());
        login(seller,false);service.accept(id);service.confirm(id);
        login(buyer,false);assertThat(service.confirm(id).get("status")).isEqualTo("COMPLETED");
        return id;
    }
    private CreditSettlement plan(Long meetupId){return settlements.findBySourceTypeAndSourceId("MEETUP",meetupId).orElseThrow();}
    private void assertScores(int buyerScore,int sellerScore){
        // 当前信用由有效证据按当前Clock重算；账户列只保留最近记账快照。
        assertThat(projection.score(buyer.getId()).rounded()).isEqualTo(buyerScore);
        assertThat(projection.score(seller.getId()).rounded()).isEqualTo(sellerScore);
    }
    @Test void realTransactionsCoverObservationDisputeMonthlyLimitAndAppeal(){
        Long first=completedMeetup();
        login(buyer,false);service.review(first,1,"沟通记录完整","星级低不直接扣信用");
        login(seller,false);assertThat(service.detail(first).get("reviews")).asList().isEmpty();
        assertThat(service.review(first,5,"按时交接","双方评价与信用账本分离").get("reviews")).asList().hasSize(2);
        assertScores(50,50);assertThat(settlementService.settleOne(plan(first).getId())).isFalse();
        login(buyer,false);Long pending=Long.valueOf(service.openCase(first,"观察期内提交争议，等待核验",List.of("/uploads/integration-evidence.png")).get("id").toString());
        clock.advance(Duration.ofDays(8));assertThat(settlementService.settleOne(plan(first).getId())).isFalse();assertScores(50,50);
        assertThat(service.detail(first).get("creditStatus")).isEqualTo("BLOCKED");
        login(admin,true);service.decide(pending,"REJECTED",null,"双方证据核验后不支持该争议");assertScores(50,50);
        assertThat(settlementService.settleOne(plan(first).getId())).isTrue();assertScores(67,67);
        int buyerHistory=events.findByUserIdOrderByIdAsc(buyer.getId()).size();
        assertThat(settlementService.settleOne(plan(first).getId())).isFalse();assertScores(67,67);
        assertThat(events.findByUserIdOrderByIdAsc(buyer.getId())).hasSize(buyerHistory);
        Long second=completedMeetup();clock.advance(Duration.ofDays(8));
        assertThat(settlementService.settleOne(plan(second).getId())).isTrue();assertThat(plan(second).getStatus()).isEqualTo("MONTHLY_LIMIT");assertScores(66,66);
        login(buyer,false);Long caseId=Long.valueOf(service.openCase(first,"完成后售后核查物品描述",List.of("/uploads/integration-after-sale.png")).get("id").toString());
        login(admin,true);service.decide(caseId,"UPHELD","MISMATCH","证据初审判定描述不符");assertScores(50,33);
        login(seller,false);service.appeal(caseId,"补充完整交接记录申请独立复核");
        login(reviewAdmin,true);service.reviewAppeal(caseId,"OVERTURNED","复核证明原处罚依据不足，撤销处罚并保留冲正记录");assertScores(66,66);
        int finalHistory=events.findByUserIdOrderByIdAsc(seller.getId()).size();
        service.reviewAppeal(caseId,"OVERTURNED","重复提交必须幂等");assertScores(66,66);
        var trail=events.findByUserIdOrderByIdAsc(seller.getId());assertThat(trail).hasSize(finalHistory);
        assertThat(trail).anyMatch(CreditEvent::isReversed).anyMatch(e->e.getReversesEventId()!=null).anyMatch(e->e.getRelatedEventId()!=null);
        assertThat(plan(first).getStatus()).isEqualTo("REWARDED");
    }
    @Test void realCoordinatesRoundTripThroughTheReservationTableAndPartyDetail(){
        login(buyer,false);
        var created=service.create(newGoods(),"图书馆东门",policy.now().plusHours(1),"校园路 1 号",
            new BigDecimal("39.123456789"),new BigDecimal("116.987654321"),"GCJ02");
        Long id=Long.valueOf(created.get("id").toString());
        var stored=reservations.findById(id).orElseThrow();
        assertThat(stored.getMeetupAddress()).isEqualTo("校园路 1 号");
        assertThat(stored.getMeetupLatitude()).isEqualByComparingTo("39.1234568");
        assertThat(stored.getMeetupLongitude()).isEqualByComparingTo("116.9876543");
        assertThat(stored.getMeetupCoordinateSystem()).isEqualTo("GCJ02");
        login(seller,false);
        var detail=service.detail(id);
        assertThat(detail.get("meetupAddress")).isEqualTo(stored.getMeetupAddress());
        assertThat((BigDecimal)detail.get("meetupLatitude")).isEqualByComparingTo(stored.getMeetupLatitude());
        assertThat((BigDecimal)detail.get("meetupLongitude")).isEqualByComparingTo(stored.getMeetupLongitude());
        assertThat(detail.get("meetupCoordinateSystem")).isEqualTo("GCJ02");
    }    @Test void concurrentReservationsCanHoldOneGoodsOnlyOnce() throws Exception {
        Long goodsId=newGoods();User other=user("c_"+UUID.randomUUID().toString().replace("-",""));
        CountDownLatch ready=new CountDownLatch(2),start=new CountDownLatch(1);
        try(ExecutorService pool=Executors.newFixedThreadPool(2)) {
            Future<Boolean> one=pool.submit(()->reserveAfterBarrier(buyer,goodsId,ready,start));
            Future<Boolean> two=pool.submit(()->reserveAfterBarrier(other,goodsId,ready,start));
            assertThat(ready.await(5,TimeUnit.SECONDS)).isTrue();start.countDown();
            assertThat(List.of(one.get(20,TimeUnit.SECONDS),two.get(20,TimeUnit.SECONDS))).containsExactlyInAnyOrder(true,false);
        }
        assertThat(reservations.existsByActiveGoodsId(goodsId)).isTrue();
        // Only the winning reservation should leave a linked risk snapshot.
        var ids=jdbc.queryForList("select id from t_risk_assessment where goods_id=?",Long.class,goodsId);
        assertThat(ids).hasSize(1);
        var assessment=assessments.findById(ids.getFirst()).orElseThrow();
        var snapshot=json.readTree(assessment.getFeaturesJson());
        assertThat(snapshot.path("tradeType").asText()).isEqualTo("MEETUP");
        var winner=reservations.findById(snapshot.path("tradeId").asLong()).orElseThrow();
        assertThat(winner.getGoodsId()).isEqualTo(goodsId);
        assertThat(winner.getBuyerId()).isEqualTo(assessment.getRequesterId());
    }
    private boolean reserveAfterBarrier(User user,Long goodsId,CountDownLatch ready,CountDownLatch start) throws Exception {
        login(user,false);ready.countDown();start.await(5,TimeUnit.SECONDS);
        try { service.create(goodsId,"图书馆门口",policy.now().plusHours(1));return true; }
        catch(BusinessException expectedConflict){return false;}
        finally {SecurityContextHolder.clearContext();}
    }
    static final class MutableClock extends Clock {
        private volatile Instant value=Instant.parse("2026-09-01T04:00:00Z");
        void set(Instant value){this.value=value;} void advance(Duration duration){value=value.plus(duration);}
        public ZoneId getZone(){return ZoneId.of("Asia/Shanghai");}public Clock withZone(ZoneId zone){return Clock.fixed(value,zone);}public Instant instant(){return value;}
    }
    @Configuration @EnableTransactionManagement @EnableJpaAuditing
    @EnableJpaRepositories(basePackageClasses=UserRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes={UserRepository.class,GoodsRepository.class,CategoryRepository.class,OrderRepository.class,MeetupReservationRepository.class,MeetupEventRepository.class,MeetupCaseRepository.class,MeetupReviewRepository.class,MeetupEvidenceRepository.class,CreditAccountRepository.class,CreditEventRepository.class,MonthQuotaRepository.class,CreditSettlementRepository.class,DisputeRepository.class,RefundRequestRepository.class,AppealRepository.class,
        RiskModelRepository.class,RiskAssessmentRepository.class,SupportSettingsRepository.class}))
    @Import({MeetupService.class,CreditSettlementService.class,CreditLedgerService.class,TradeCompletionGuard.class,SpringContextHolder.class,BayesianCreditService.class,
        TransactionRiskService.class,RiskFeatureService.class,RiskModelService.class,RiskOutcomeService.class,RiskAdvisoryExposure.class})
    static class Config {
        @Bean JdbcTemplate jdbcTemplate(DataSource source){return new JdbcTemplate(source);}
        @Bean ObjectMapper json(){return new ObjectMapper().findAndRegisterModules();}
        @Bean(destroyMethod="close") HikariDataSource dataSource() throws IOException {
            Properties properties=new Properties();try(Reader input=Files.newBufferedReader(Path.of(".runtime/mysql/application-local.properties"))){properties.load(input);}
            String original=Objects.requireNonNull(properties.getProperty("spring.datasource.url"),"Missing JDBC URL");
            if(!original.startsWith("jdbc:mysql://127.0.0.1:3307/campus_marketplace?")) throw new IllegalStateException("Unexpected source database; test refused");
            String url=original.replace("/campus_marketplace?","/campus_marketplace_verify?");
            HikariDataSource source=new HikariDataSource();source.setJdbcUrl(url);source.setUsername(properties.getProperty("spring.datasource.username"));source.setPassword(properties.getProperty("spring.datasource.password"));source.setMaximumPoolSize(6);source.setTransactionIsolation("TRANSACTION_READ_COMMITTED");source.setPoolName("meetup-independent-verification");return source;
        }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){
            var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(source);factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());factory.setPackagesToScan("com.campus.marketplace.common.entity");
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","update","hibernate.auto_quote_keyword","true","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false","hibernate.jdbc.time_zone","Asia/Shanghai"));return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
        @Bean MutableClock clock(){return new MutableClock();}
        @Bean CreditPolicy policy(MutableClock clock){return new CreditPolicy(clock);}
        @Bean com.campus.marketplace.service.algorithm.AlgorithmProperties algorithmProperties(){return new com.campus.marketplace.service.algorithm.AlgorithmProperties();}
        @Bean CacheManager cacheManager(){return new ConcurrentMapCacheManager("user","goods:detail");}
        @Bean NotificationService notificationService(){return mock(NotificationService.class);}
    }
}
