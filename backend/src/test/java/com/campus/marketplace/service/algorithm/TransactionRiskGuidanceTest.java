package com.campus.marketplace.service.algorithm;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.util.*;
import java.time.LocalDateTime;
import com.fasterxml.jackson.databind.ObjectMapper;
class TransactionRiskGuidanceTest {
    private Map<String,Object> explain(Map<String,Double> features){
        RiskModelService model=mock(RiskModelService.class);when(model.active()).thenReturn(Optional.empty());
        return new TransactionRiskService(null,model,null,new ObjectMapper()).explain(new RiskFeatureService.Snapshot(1L,2L,LocalDateTime.now(),features,Map.of(),Map.of()));
    }
    @Test void initialCreditReceivesConcreteChecksWithoutInventingLowRisk(){
        var f=new LinkedHashMap<String,Double>();for(String key:RiskRules.FEATURES)f.put(key,null);f.put("creditEvidence",0.0);f.put("creditProbability",0.5);f.put("orders24h",0.0);
        var r=explain(f);assertEquals("INSUFFICIENT_DATA",r.get("riskLevel"));assertEquals("VERIFY_DETAILS",r.get("assessmentStatus"));assertFalse(((List<?>)r.get("nextActions")).isEmpty());assertTrue(r.get("assessmentSummary").toString().contains("真实记录"));
    }
    @Test void availableRecordsProduceARealRuleConclusionAndKnownBreachesStayVisible(){
        var f=new LinkedHashMap<String,Double>();for(String key:RiskRules.FEATURES)f.put(key,0.0);f.put("creditEvidence",10.0);f.put("creditProbability",0.95);
        assertEquals("NO_RULE_ALERT",explain(f).get("assessmentStatus"));
        f.put("breachRate30d",1.0);assertEquals("REVIEW_SIGNALS",explain(f).get("assessmentStatus"));
    }
    @Test void linkWarningRequiresReviewWithoutChangingCreditOrBehaviorScore(){
        var f=new LinkedHashMap<String,Double>();for(String key:RiskRules.FEATURES)f.put(key,0.0);f.put("creditEvidence",10.0);f.put("creditProbability",0.95);
        var before=explain(f);RiskModelService model=mock(RiskModelService.class);when(model.active()).thenReturn(Optional.empty());
        var after=new TransactionRiskService(null,model,null,new ObjectMapper()).explain(new RiskFeatureService.Snapshot(1L,2L,LocalDateTime.now(),f,Map.of("linkRisk",Map.of("flagged",true,"creditImpact",false)),Map.of()));
        assertEquals("REVIEW_SIGNALS",after.get("assessmentStatus"));assertEquals(before.get("riskScore"),after.get("riskScore"));assertEquals(before.get("features"),after.get("features"));
        assertTrue(after.get("nextActions").toString().contains("站内沟通与付款"));
    }
    @Test void controlledPredictionDoesNotFlagAnEmptyHistoryWithoutRecordedSignals(){
        var model=mock(RiskModelService.class);when(model.active()).thenReturn(Optional.empty());when(model.siteWideEnabled()).thenReturn(true);
        var forest=IsolationForest.fit(List.of(new double[]{0,0,0,0,0,.5,0},new double[]{1,1,1,1,1,.5,0}),16,2,42L);
        when(model.activeControlled()).thenReturn(Optional.of(new RiskModelService.Trained(forest,0,.1,0,RiskRules.FEATURES)));
        var f=new LinkedHashMap<String,Double>();for(String key:RiskRules.FEATURES)f.put(key,null);f.put("creditEvidence",0.0);f.put("creditProbability",.5);f.put("orders24h",0.0);
        var result=new TransactionRiskService(null,model,null,new ObjectMapper()).explain(new RiskFeatureService.Snapshot(1L,2L,LocalDateTime.now(),f,Map.of(),Map.of()));
        assertEquals("CONTROLLED_FUSION",result.get("mode"));assertEquals("VERIFY_DETAILS",result.get("assessmentStatus"));assertEquals("INSUFFICIENT_DATA",result.get("riskLevel"));assertEquals(true,result.get("evidenceLimited"));
        f.put("breachRate30d",1.0);var flagged=new TransactionRiskService(null,model,null,new ObjectMapper()).explain(new RiskFeatureService.Snapshot(1L,2L,LocalDateTime.now(),f,Map.of(),Map.of()));assertEquals("REVIEW_SIGNALS",flagged.get("assessmentStatus"));assertNull(flagged.get("evidenceLimited"));
    }
    @Test void unavailableModelRegistryFallsBackToRulesWithoutBlockingVerification(){
        var model=mock(RiskModelService.class);when(model.active()).thenThrow(new IllegalStateException("isolated registry failure"));
        var f=new LinkedHashMap<String,Double>();for(String key:RiskRules.FEATURES)f.put(key,.1);f.put("creditEvidence",4.0);
        var result=new TransactionRiskService(null,model,null,new ObjectMapper()).explain(new RiskFeatureService.Snapshot(1L,2L,LocalDateTime.now(),f,Map.of(),Map.of()));
        assertEquals("RULE_ONLY",result.get("mode"));assertEquals(true,result.get("modelFallback"));assertNotNull(result.get("riskScore"));
    }
}
