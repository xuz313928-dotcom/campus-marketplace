package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.*;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
class RiskFeatureSnapshotContractTest {
    @SuppressWarnings("unchecked") @Test void realAssessmentCapturePersistsExplicitSchemaWithoutInventingHistoricalEvidence() throws Exception {
        var em=mock(EntityManager.class);TypedQuery<Object[]> query=mock(TypedQuery.class);
        when(em.createQuery(anyString(),eq(Object[].class))).thenReturn(query);when(query.setParameter(anyString(),any())).thenReturn(query);when(query.getResultList()).thenReturn(List.of());
        var goods=mock(GoodsRepository.class);var users=mock(UserRepository.class);var events=mock(CreditEventRepository.class);var credit=mock(BayesianCreditService.class);
        var item=new Goods();item.setId(120L);item.setSellerId(3L);item.setCampusId(1L);item.setStatus(GoodsStatus.APPROVED);item.setPrice(new BigDecimal("20"));
        var buyer=new User();buyer.setId(2L);buyer.setCampusId(1L);when(goods.findById(120L)).thenReturn(Optional.of(item));when(users.findById(2L)).thenReturn(Optional.of(buyer));
        var clock=new CreditPolicy(Clock.fixed(Instant.parse("2026-12-04T00:00:00Z"),ZoneOffset.UTC));var prior=BayesianCredit.calculate(List.of(),clock.now(),60,3);
        when(events.findByUserIdOrderByIdAsc(3L)).thenReturn(List.of());when(credit.score(3L)).thenReturn(prior);for(int half:List.of(30,60,90))when(credit.score(3L,half)).thenReturn(prior);
        var features=new RiskFeatureService(em,goods,users,events,credit,clock);var assessments=mock(RiskAssessmentRepository.class);var json=new ObjectMapper().findAndRegisterModules();
        var models=new RiskModelService(mock(RiskModelRepository.class),assessments,new AlgorithmProperties(),clock,json,mock(UserRepository.class),new RiskOutcomeService(mock(org.springframework.jdbc.core.JdbcTemplate.class),json,clock),mock(com.campus.marketplace.service.algorithm.RiskAdvisoryExposure.class));
        when(assessments.save(any())).thenAnswer(call->{var a=(RiskAssessment)call.getArgument(0);a.setId(321L);return a;});
        var decision=new TransactionRiskService(features,models,assessments,json).assess(120L,2L);
        var captured=org.mockito.ArgumentCaptor.forClass(RiskAssessment.class);verify(assessments).save(captured.capture());var row=captured.getValue();var stored=json.readTree(row.getFeaturesJson());
        assertThat(stored.path("featureSchemaVersion").asText()).isEqualTo("RISK_FEATURES_V1");assertThat(models.compatibleFeatures(row)).isTrue();assertThat(stored.path("features").size()).isEqualTo(7);
        assertThat(stored.path("features").path("priceDeviation").isNull()).isTrue();assertThat(stored.path("features").path("cancelRate30d").isNull()).isTrue();assertThat(row.getRequesterId()).isEqualTo(2L);assertThat(row.getReviewLabel()).isNull();
        assertThat(decision).containsEntry("assessmentId",321L).containsEntry("mode","RULE_ONLY").containsEntry("riskLevel","INSUFFICIENT_DATA");
    }
    @Test void controlledRequesterIsPersistedAsControlledInsteadOfRealTrainingData() throws Exception {
        var users=mock(UserRepository.class);when(users.controlledAccountIds()).thenReturn(Set.of(2L));
        var service=spy(new RiskFeatureService(null,null,users,null,null,null));var item=new Goods();item.setId(120L);
        doReturn(item).when(service).visibleGoods(120L,2L);
        doReturn(new RiskFeatureService.Snapshot(120L,3L,LocalDateTime.now(),Map.of(),new LinkedHashMap<>(),Map.of())).when(service).captureVisible(item);
        var snapshot=service.capture(120L,2L);assertThat(snapshot.datasetOrigin()).isEqualTo("CONTROLLED_QA");
        assertThat(new ObjectMapper().findAndRegisterModules().valueToTree(snapshot).path("datasetOrigin").asText()).isEqualTo("CONTROLLED_QA");
    }
}