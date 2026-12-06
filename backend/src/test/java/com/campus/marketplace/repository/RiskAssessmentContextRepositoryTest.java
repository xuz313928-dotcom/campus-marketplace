package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.RiskAssessment;
import com.campus.marketplace.service.algorithm.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import javax.sql.DataSource;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(RiskAssessmentContextRepositoryTest.Config.class) @Transactional
class RiskAssessmentContextRepositoryTest {
    @Autowired RiskAssessmentRepository repository;@Autowired JdbcTemplate jdbc;
    @Test void readOnlyBatchMetadataRetainsDeletedGoodsAndOnlyProvidesDisplayNames(){
        jdbc.update("insert into t_goods(id,title,status,deleted) values(1,'sold','SOLD',false),(2,'deleted','OFFLINE',true)");
        jdbc.update("insert into t_user(id,username,nickname) values(2,'buyer',''),(3,'seller','seller nickname')");
        var goods=repository.assessmentGoodsContext(List.of(1L,2L,999L));assertThat(goods).hasSize(2);
        assertThat(goods.stream().filter(g->g.getId()==1L).findFirst().orElseThrow().getStatus()).isEqualTo("SOLD");assertThat(goods.stream().filter(g->g.getId()==2L).findFirst().orElseThrow().getDeleted()).isTrue();
        var actors=repository.assessmentActorContext(List.of(2L,3L));assertThat(actors.stream().filter(a->a.getId()==2L).findFirst().orElseThrow().getDisplayName()).isEqualTo("buyer");assertThat(actors.stream().filter(a->a.getId()==3L).findFirst().orElseThrow().getDisplayName()).isEqualTo("seller nickname");
    }
    @Test void pendingAndReviewedCountsUseRawNullStateIndependentlyOfTrainingEligibility(){
        for(Integer label:Arrays.asList(null,null,0,7)){
            var a=new RiskAssessment();a.setGoodsId(1L);a.setSellerId(3L);a.setRequesterId(2L);a.setObservedAt(LocalDateTime.of(2026,1,1,0,0));a.setFeaturesJson("{}");a.setResultJson("{}");a.setReviewLabel(label);repository.saveAndFlush(a);
        }
        assertThat(repository.count()).isEqualTo(4);assertThat(repository.countByReviewLabelIsNull()).isEqualTo(2);assertThat(repository.countByReviewLabelIsNotNull()).isEqualTo(2);
        var clock=new CreditPolicy(Clock.fixed(Instant.parse("2026-12-04T00:00:00Z"),ZoneOffset.UTC));var service=new RiskModelService(mock(RiskModelRepository.class),repository,new AlgorithmProperties(),clock,new ObjectMapper().findAndRegisterModules(),mock(UserRepository.class),new com.campus.marketplace.service.algorithm.RiskOutcomeService(mock(org.springframework.jdbc.core.JdbcTemplate.class),new ObjectMapper(),clock),mock(com.campus.marketplace.service.algorithm.RiskAdvisoryExposure.class));
        assertThat(service.status()).containsEntry("assessmentCount",4L).containsEntry("pendingSnapshots",2L).containsEntry("reviewedSnapshots",2L).containsEntry("trainableSamples",0);
    }
    @Test void tradeAndDecisionEvidenceProjectsOnlyWhitelistedFacts(){
        jdbc.update("insert into t_order(id,goods_id,order_no,status,created_at,completed_at) values(8,20,'ORD-ISOLATED','COMPLETED',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)");
        jdbc.update("insert into t_meetup_reservation(id,goods_id,status,created_at,completed_at) values(9,20,'COMPLETED',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)");
        jdbc.update("insert into t_meetup_case(id,reservation_id,status,penalty_type) values(10,9,'UPHELD','MISMATCH')");
        jdbc.update("insert into t_dispute(id,order_id,status) values(11,8,'COMPLETED')");jdbc.update("insert into t_refund_request(id,order_no,status) values(12,'ORD-ISOLATED','REFUNDED')");
        assertThat(repository.tradeEvidence(20L)).hasSize(2);var decisions=repository.decisionEvidence(20L);assertThat(decisions).hasSize(3);
        assertThat(decisions.stream().filter(d->d.getKind().equals("case")).findFirst().orElseThrow().getPenaltyType()).isEqualTo("MISMATCH");assertThat(repository.tradeEvidence(999L)).isEmpty();
    }
    @Configuration @EnableJpaRepositories(basePackageClasses=RiskAssessmentRepository.class,
        includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=RiskAssessmentRepository.class))
    static class Config {
        @Bean DataSource dataSource(){
            var source=new DriverManagerDataSource("jdbc:h2:mem:risk-context;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");var jdbc=new JdbcTemplate(source);
            jdbc.execute("create table t_goods(id bigint primary key,title varchar(100),status varchar(20),deleted boolean)");jdbc.execute("create table t_user(id bigint primary key,username varchar(100),nickname varchar(100))");jdbc.execute("create table t_order(id bigint primary key,goods_id bigint,order_no varchar(50),status varchar(30),created_at timestamp,completed_at timestamp)");
            jdbc.execute("create table t_meetup_reservation(id bigint primary key,goods_id bigint,status varchar(30),created_at timestamp,completed_at timestamp)");
            jdbc.execute("create table t_meetup_case(id bigint primary key,reservation_id bigint,status varchar(30),penalty_type varchar(30))");
            jdbc.execute("create table t_dispute(id bigint primary key,order_id bigint,status varchar(30))");jdbc.execute("create table t_refund_request(id bigint primary key,order_no varchar(50),status varchar(30))");return source;
        }
        @Bean JdbcTemplate jdbc(DataSource source){return new JdbcTemplate(source);}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){
            var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(source);factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());factory.setManagedTypes(PersistenceManagedTypes.of(RiskAssessment.class.getName()));
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
    }
}