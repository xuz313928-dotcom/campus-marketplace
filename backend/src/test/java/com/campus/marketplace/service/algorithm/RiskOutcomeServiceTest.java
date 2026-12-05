package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.RiskAssessment;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class RiskOutcomeServiceTest {
    JdbcTemplate db;RiskOutcomeService service;RiskAssessment snapshot;
    @BeforeEach void setup()throws Exception{
        db=new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:"+UUID.randomUUID()+";MODE=MySQL;DB_CLOSE_DELAY=-1","sa",""));
        db.execute("create table t_user(id bigint primary key,qa_cohort varchar(80))");db.update("insert into t_user(id) values(2),(3)");
        db.execute("create table t_meetup_reservation(id bigint,goods_id bigint,buyer_id bigint,seller_id bigint,status varchar(30),created_at timestamp,completed_at timestamp)");
        db.execute("create table t_meetup_case(id bigint,reservation_id bigint,status varchar(30),decision varchar(30),appeal_status varchar(30),penalty_type varchar(30),penalty_event_id bigint,updated_at timestamp)");
        db.execute("create table t_credit_event(id bigint,user_id bigint,reversed boolean,event_type varchar(30),source_type varchar(30),order_id bigint)");
        db.execute("create table t_credit_settlement(source_type varchar(30),source_id bigint,status varchar(30),eligible_at timestamp)");
        db.update("insert into t_meetup_reservation values(7,9,2,3,'COMPLETED','2026-10-01 00:00:00','2026-10-02 00:00:00')");
        db.update("insert into t_credit_settlement values('MEETUP',7,'REWARDED','2026-10-09 00:00:00')");
        var json=new ObjectMapper().findAndRegisterModules();service=new RiskOutcomeService(db,json,new CreditPolicy(Clock.fixed(Instant.parse("2026-12-04T00:00:00Z"),ZoneOffset.UTC)));
        snapshot=new RiskAssessment();snapshot.setId(1L);snapshot.setGoodsId(9L);snapshot.setSellerId(3L);snapshot.setRequesterId(2L);snapshot.setObservedAt(LocalDateTime.of(2026,10,1,0,0));
        snapshot.setFeaturesJson("{\"collectionSource\":\"TRADE_CREATED\",\"tradeType\":\"MEETUP\",\"tradeId\":7,\"featureSchemaVersion\":\"RISK_FEATURES_V1\",\"features\":{}}");snapshot.setResultJson("{}");
    }
    @Test void maturedFulfillmentBecomesAutomaticLabelWithoutMutatingOriginal(){
        var result=service.resolve(snapshot).orElseThrow();assertThat(result.getReviewLabel()).isZero();assertThat(result.getReviewedAt()).isEqualTo(LocalDateTime.of(2026,10,9,0,0));
        assertThat(service.automatic(result)).isTrue();assertThat(snapshot.getReviewLabel()).isNull();assertThat(snapshot.getFeaturesJson()).doesNotContain("outcomeLabel");
    }
    @Test void disputeAndAppealChangesWithdrawAndReplaceTheSameOutcome(){
        db.update("insert into t_meetup_case values(8,7,'PENDING',null,null,null,null,'2026-11-01 00:00:00')");assertThat(service.resolve(snapshot)).isEmpty();
        db.update("insert into t_credit_event values(10,3,false,'PENALTY','MEETUP',7)");db.update("update t_meetup_case set status='RESOLVED',decision='UPHELD',penalty_type='NO_SHOW',penalty_event_id=10");
        assertThat(service.resolve(snapshot).orElseThrow().getReviewLabel()).isEqualTo(1);
        db.update("update t_meetup_case set appeal_status='PENDING'");assertThat(service.resolve(snapshot)).isEmpty();
        db.update("update t_meetup_case set appeal_status='OVERTURNED',updated_at='2026-11-20 00:00:00'");db.update("update t_credit_event set reversed=true where id=10");
        var restored=service.resolve(snapshot).orElseThrow();assertThat(restored.getId()).isEqualTo(snapshot.getId());assertThat(restored.getReviewLabel()).isZero();assertThat(restored.getReviewedAt()).isEqualTo(LocalDateTime.of(2026,11,20,0,0));
    }
    @Test void buyerResponsibilityCannotBecomeASellerRiskLabel(){
        db.update("insert into t_credit_event values(10,2,false,'PENALTY','MEETUP',7)");db.update("insert into t_meetup_case values(8,7,'RESOLVED','UPHELD',null,'NO_SHOW',10,'2026-11-01 00:00:00')");
        db.update("update t_credit_settlement set status='REVOKED'");assertThat(service.resolve(snapshot)).isEmpty();
    }
    @Test void mismatchedTradeIdentityAndControlledActorsAreExcluded(){
        snapshot.setRequesterId(99L);assertThat(service.resolve(snapshot)).isEmpty();snapshot.setRequesterId(2L);
        db.update("update t_user set qa_cohort='controlled' where id=2");assertThat(service.resolve(snapshot)).isEmpty();
    }
    @Test void immatureFulfillmentCannotBeLabelledNormal(){db.update("update t_credit_settlement set status='PENDING'");assertThat(service.resolve(snapshot)).isEmpty();}
    @Test void controlledCompletedTradeIsUsableImmediatelyOnlyInItsAssignedTestGroup() throws Exception {
        db.update("update t_user set qa_cohort='isolated_train'");db.update("update t_credit_settlement set status='PENDING'");
        assertThat(service.resolve(snapshot)).isEmpty();var result=service.resolveControlled(snapshot).orElseThrow();assertThat(result.getReviewLabel()).isZero();assertThat(result.getReviewReason()).contains("受控").doesNotContain("观察期结束");
        var root=new ObjectMapper().readTree(result.getFeaturesJson());assertThat(root.path("datasetOrigin").asText()).isEqualTo("CONTROLLED_QA");assertThat(root.path("controlledPartition").asText()).isEqualTo("train");
        assertThat(root.path("outcomeLabel").path("source").asText()).isEqualTo(RiskOutcomeService.CONTROLLED_SOURCE);assertThat(result.getReviewedAt()).isEqualTo(LocalDateTime.of(2026,10,2,0,0));
        db.update("update t_user set qa_cohort='isolated_test' where id=2");assertThat(service.resolveControlled(snapshot)).isEmpty();
    }
    @Test void pendingControlledAppealWithdrawsTheTestLabelToo(){
        db.update("update t_user set qa_cohort='isolated_test'");db.update("insert into t_credit_event values(10,3,false,'PENALTY','MEETUP',7)");db.update("insert into t_meetup_case values(8,7,'RESOLVED','UPHELD','PENDING','MISMATCH',10,'2026-12-03 00:00:00')");
        assertThat(service.resolveControlled(snapshot)).isEmpty();db.update("update t_meetup_case set appeal_status='REJECTED'");assertThat(service.resolveControlled(snapshot).orElseThrow().getReviewLabel()).isEqualTo(1);
        assertThat(service.resolve(snapshot)).isEmpty();
    }
    @Test void paidOnlineOutcomeUsesTheExistingOnlineLedgerAndRefundRemovesIt(){
        db.execute("create table t_order(id bigint,goods_id bigint,buyer_id bigint,seller_id bigint,status varchar(30),created_at timestamp,completed_at timestamp,order_no varchar(50),payment_time timestamp,payment_transaction_id varchar(100))");
        db.execute("create table t_dispute(id bigint,order_id bigint,status varchar(30),penalty_event_id bigint,penalty_overturned boolean,updated_at timestamp)");
        db.execute("create table t_refund_request(order_no varchar(50),status varchar(30))");
        db.update("insert into t_order values(7,9,2,3,'COMPLETED','2026-10-01 00:00:00','2026-10-02 00:00:00','ISOLATED','2026-10-01 01:00:00','ISOLATED_CHANNEL')");
        db.update("insert into t_credit_settlement values('ONLINE',7,'REWARDED','2026-10-09 00:00:00')");
        snapshot.setFeaturesJson(snapshot.getFeaturesJson().replace("MEETUP","ORDER"));
        assertThat(service.resolve(snapshot).orElseThrow().getReviewLabel()).isZero();
        db.update("insert into t_refund_request values('ISOLATED','REFUNDED')");assertThat(service.resolve(snapshot)).isEmpty();
    }
}
