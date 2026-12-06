package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.RiskAssessment;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class RiskModelContractTest {
    final ObjectMapper json=new ObjectMapper().findAndRegisterModules();
    final RiskAssessmentRepository assessments=mock(RiskAssessmentRepository.class);
    final RiskModelRepository models=mock(RiskModelRepository.class);
    final CreditPolicy clock=new CreditPolicy(Clock.fixed(Instant.parse("2026-12-04T00:00:00Z"),ZoneOffset.UTC));
    final UserRepository users=mock(UserRepository.class);
    final AlgorithmProperties config=new AlgorithmProperties();
    RiskModelService service(){config.setForestTrees(16);return new RiskModelService(models,assessments,config,clock,json,users,new RiskOutcomeService(mock(org.springframework.jdbc.core.JdbcTemplate.class),json,clock),mock(com.campus.marketplace.service.algorithm.RiskAdvisoryExposure.class));}
    RiskAssessment row(int i) throws Exception {
        var a=new RiskAssessment();a.setId((long)i);a.setGoodsId((long)i);a.setSellerId(2L);a.setRequesterId(3L);a.setReviewerId(1L);
        a.setObservedAt(LocalDateTime.of(2026,1,1,0,0).plusMinutes(i));a.setReviewedAt(a.getObservedAt().plusSeconds(10));
        a.setReviewLabel(i%2);a.setReviewReason("独立核对商品与真实交易依据已完成");
        var f=new LinkedHashMap<String,Object>();for(String key:RiskRules.FEATURES)f.put(key,.5);f.put("orders24h",2);f.put("creditEvidence",3);
        a.setFeaturesJson(json.writeValueAsString(Map.of("featureSchemaVersion","RISK_FEATURES_V1","features",f)));a.setResultJson("{\"mode\":\"RULE_ONLY\",\"ruleScore\":0.2,\"riskScore\":0.2,\"anomalyScore\":null}");return a;
    }
    @SuppressWarnings("unchecked") @Test void statusTrainingAndExportEligibilityShareFiltering() throws Exception {
        var good=row(1);var duplicate=row(2);duplicate.setGoodsId(good.getGoodsId());
        var identity=row(3);identity.setRequesterId(null);var dependent=row(4);dependent.setReviewerId(dependent.getSellerId());
        var label=row(5);label.setReviewLabel(7);var time=row(6);time.setReviewedAt(clock.now().plusDays(1));
        var features=row(7);features.setFeaturesJson("{\"features\":{\"orders24h\":2}}");var reason=row(8);reason.setReviewReason("太短");
        when(assessments.labelled()).thenReturn(List.of(duplicate,reason,features,time,label,dependent,identity,good));
        when(assessments.count()).thenReturn(11L);when(assessments.countByReviewLabelIsNull()).thenReturn(3L);when(assessments.countByReviewLabelIsNotNull()).thenReturn(8L);
        var service=service();var status=service.status();
        assertThat(status).containsEntry("labelledSnapshots",8).containsEntry("trainableSamples",1).containsEntry("minimumTrainingSamples",120).containsEntry("assessmentCount",11L).containsEntry("pendingSnapshots",3L).containsEntry("reviewedSnapshots",8L);
        var filtering=(Map<String,Object>)status.get("sampleFiltering");assertThat(filtering).containsEntry("rawLabelled",8).containsEntry("eligibleUnique",1);
        assertThat((Map<String,Integer>)filtering.get("excluded")).containsEntry("duplicateGoods",1).containsEntry("invalidIdentity",1)
            .containsEntry("dependentReviewer",1).containsEntry("invalidLabel",1).containsEntry("invalidTime",1).containsEntry("incompatibleFeatures",1).containsEntry("invalidReviewReason",1);
        var ready=(Map<String,Object>)status.get("trainingReadiness");assertThat(ready).containsEntry("available",false).containsEntry("code","INSUFFICIENT_LABELS");
        assertThat(service.reviewedDataset().rows()).containsExactly(good);
        assertThat(service.train()).containsAllEntriesOf(ready);verify(models,never()).save(any());
    }
    @SuppressWarnings("unchecked") @Test void readinessChecksTimeAndClassesBeforeTraining() throws Exception {
        var rows=new ArrayList<RiskAssessment>();for(int i=1;i<=120;i++)rows.add(row(i));
        rows.get(90).setReviewedAt(rows.get(110).getObservedAt());when(assessments.labelled()).thenReturn(rows);
        var service=service();var ready=(Map<String,Object>)service.status().get("trainingReadiness");
        assertThat(ready).containsEntry("available",false).containsEntry("code","LATE_VALIDATION_LABELS");
        assertThat(service.train()).containsAllEntriesOf(ready);verify(models,never()).save(any());
        rows.get(90).setReviewedAt(rows.get(90).getObservedAt().plusSeconds(10));for(var a:rows)a.setReviewLabel(0);
        assertThat((Map<String,Object>)service.status().get("trainingReadiness")).containsEntry("code","MISSING_CLASSES");
    }
    @SuppressWarnings("unchecked") @Test void validReadinessDoesNotTrainAndTheSameDatasetCanTrain() throws Exception {
        var rows=new ArrayList<RiskAssessment>();for(int i=1;i<=120;i++)rows.add(row(i));when(assessments.labelled()).thenReturn(rows);
        var service=service();assertThat((Map<String,Object>)service.status().get("trainingReadiness")).containsEntry("available",true).containsEntry("code","READY");
        verify(models,never()).save(any());var trained=service.train();assertThat(trained).containsEntry("available",true);
        assertThat((Map<String,Object>)trained.get("report")).containsEntry("trainSize",72).containsEntry("validationSize",24).containsEntry("testSize",24);
        verify(models).save(any());
    }
    @SuppressWarnings("unchecked") @Test void lateTrainingTruthCannotUseValidationFuture() throws Exception {
        var rows=new ArrayList<RiskAssessment>();for(int i=1;i<=120;i++)rows.add(row(i));rows.get(10).setReviewedAt(rows.get(80).getObservedAt());when(assessments.labelled()).thenReturn(rows);
        assertThat((Map<String,Object>)service().status().get("trainingReadiness")).containsEntry("code","LATE_TRAINING_LABELS");verify(models,never()).save(any());
    }
    @SuppressWarnings("unchecked") @Test void continuousMatureLabelsUseOnlyTruthAvailableAtEachBoundary() throws Exception {
        var rows=new ArrayList<RiskAssessment>();for(int i=0;i<240;i++){var a=row(i+1);a.setObservedAt(LocalDateTime.of(2026,1,1,0,0).plusDays(i));a.setReviewedAt(a.getObservedAt().plusDays(8));rows.add(a);}
        when(assessments.labelled()).thenReturn(rows);var service=service();
        var ready=(Map<String,Object>)service.status().get("trainingReadiness");assertThat(ready).containsEntry("available",true);
        var split=(Map<String,Object>)ready.get("temporalSplit");assertThat(split).containsEntry("retainedSamples",224).containsEntry("purgedTraining",8).containsEntry("purgedValidation",8);
        var trained=service.train();assertThat(trained).containsEntry("available",true);
        var report=(Map<String,Object>)trained.get("report");assertThat(report).containsEntry("trainSize",136).containsEntry("validationSize",40).containsEntry("testSize",48);
        assertThat(report.get("temporalSplit")).isEqualTo(split);
        // Changing outcomes cannot move chronological cutoffs or purged record counts.
        for(var a:rows)a.setReviewLabel(1-a.getReviewLabel());
        assertThat(((Map<String,Object>)service.status().get("trainingReadiness")).get("temporalSplit")).isEqualTo(split);
    }
    @SuppressWarnings("unchecked") @Test void boundaryPurgingPreservesMinimumIndependentEvaluationPopulations() throws Exception {
        var rows=new ArrayList<RiskAssessment>();for(int i=0;i<120;i++){var a=row(i+1);a.setObservedAt(LocalDateTime.of(2026,1,1,0,0).plusDays(i));a.setReviewedAt(a.getObservedAt().plusDays(8));rows.add(a);}
        when(assessments.labelled()).thenReturn(rows);var service=service();var result=service.train();
        assertThat(result).containsEntry("available",false).containsEntry("code","LATE_TRAINING_LABELS");
        var split=(Map<String,Object>)result.get("temporalSplit");assertThat(split).containsEntry("retainedSamples",104);
        assertThat((Map<String,Integer>)split.get("minimumSizes")).containsEntry("train",72).containsEntry("validation",24).containsEntry("test",24);
        verify(models,never()).save(any());
    }
    @Test void releaseGateRejectsPoorHeldOutMetricsAndRegressionAgainstRuleBaseline(){
        var good=new AlgorithmMetrics.Classification(10,1,11,2,.909,.833,.87,.083);
        var poor=new AlgorithmMetrics.Classification(1,10,2,11,.091,.083,.087,.833);
        assertThat(RiskModelService.deploymentGate(good,poor,good)).containsEntry("passed",false);
        assertThat(RiskModelService.deploymentGate(good,good,poor)).containsEntry("passed",true);
    }
    @Test void rejectedLatestModelDoesNotReplaceValidatedIncumbent() throws Exception {
        var old=new com.campus.marketplace.common.entity.RiskModel();var rejected=new com.campus.marketplace.common.entity.RiskModel();
        var forest=IsolationForest.fit(List.of(new double[]{0,0,0,0,0,0,0},new double[]{1,1,1,1,1,1,1}),16,2,42L);
        old.setModelJson(json.writeValueAsString(new RiskModelService.Trained(forest,.5,.65,0,RiskRules.FEATURES)));old.setReportJson("{\"deploymentGate\":{\"passed\":true}}");
        rejected.setModelJson(old.getModelJson());rejected.setReportJson("{\"deploymentGate\":{\"passed\":false}}");
        when(models.findAllByOrderByIdDesc()).thenReturn(List.of(rejected,old));assertThat(service().active()).isPresent();
        when(models.findAllByOrderByIdDesc()).thenReturn(List.of(rejected));assertThat(service().active()).isEmpty();
    }
    @Test void legacyMissingVersionIsNotSilentlyAcceptedAsTrainingEvidence() throws Exception {
        var legacy=row(1);var original=(com.fasterxml.jackson.databind.node.ObjectNode)json.readTree(legacy.getFeaturesJson());original.remove("featureSchemaVersion");legacy.setFeaturesJson(json.writeValueAsString(original));
        when(assessments.labelled()).thenReturn(List.of(legacy));var dataset=service().reviewedDataset();assertThat(dataset.rows()).isEmpty();assertThat(dataset.excluded()).containsEntry("incompatibleFeatures",1);
    }

    @Test void controlledTestOriginCannotBecomeIndependentTrainingEvidence() throws Exception {
        var qa=row(1);var envelope=(com.fasterxml.jackson.databind.node.ObjectNode)json.readTree(qa.getFeaturesJson());envelope.put("datasetOrigin","CONTROLLED_QA");qa.setFeaturesJson(json.writeValueAsString(envelope));
        when(assessments.labelled()).thenReturn(List.of(qa));var service=service();assertThat(service.controlledTest(qa)).isTrue();var dataset=service.reviewedDataset();assertThat(dataset.rows()).isEmpty();assertThat(dataset.excluded()).containsEntry("testData",1);
    }
    @SuppressWarnings("unchecked") @Test void identifiedAcceptanceActorsCannotSupplyRealIndependentLabels() throws Exception {
        when(users.controlledAccountIds()).thenReturn(Set.of(2L));when(assessments.labelled()).thenReturn(List.of(row(1)));
        var status=service().status();assertThat(status).containsEntry("trainableSamples",0);
        var filtering=(Map<String,Object>)status.get("sampleFiltering");assertThat((Map<String,Integer>)filtering.get("excluded")).containsEntry("testData",1);
    }
}
