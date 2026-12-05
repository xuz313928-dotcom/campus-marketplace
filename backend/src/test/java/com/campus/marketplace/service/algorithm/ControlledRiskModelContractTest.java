package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class ControlledRiskModelContractTest {
 @SuppressWarnings("unchecked") @Test void controlledCohortsTrainAndActivateWithoutEnablingTheRealUserModel() throws Exception {
  var json=new ObjectMapper().findAndRegisterModules();var assessments=mock(RiskAssessmentRepository.class);var models=mock(RiskModelRepository.class);var users=mock(UserRepository.class);var outcomes=mock(RiskOutcomeService.class);
  var clock=new CreditPolicy(Clock.fixed(Instant.parse("2026-12-06T00:00:00Z"),ZoneOffset.UTC));var config=new AlgorithmProperties();config.setForestTrees(16);
  var rows=new ArrayList<RiskAssessment>();
  for(int i=0;i<30;i++){
   int group=i/10;boolean bad=i%2==1;var a=new RiskAssessment();a.setId((long)i+1);a.setGoodsId((long)i+1);a.setSellerId((long)(2+group*3+(bad?2:0)));a.setRequesterId((long)(3+group*3));a.setObservedAt(clock.now().minusHours(2).plusSeconds(i));a.setReviewedAt(a.getObservedAt().plusMinutes(5));a.setReviewLabel(bad?1:0);a.setReviewReason("Controlled scenario ledger outcome, not a real-user truth");
   var f=new LinkedHashMap<String,Object>();for(String key:RiskRules.FEATURES)f.put(key,.1);f.put("cancelRate30d",bad?.75:.05);f.put("breachRate30d",bad?.3:0);f.put("priceDeviation",bad?.7:.1);f.put("creditEvidence",4);
   a.setFeaturesJson(json.writeValueAsString(Map.of("featureSchemaVersion","RISK_FEATURES_V1","features",f,"datasetOrigin","CONTROLLED_QA","controlledPartition",List.of("train","validation","test").get(group))));rows.add(a);
   when(outcomes.linked(a)).thenReturn(true);when(outcomes.automatic(a)).thenReturn(true);when(outcomes.resolveControlled(a)).thenReturn(Optional.of(a));
  }
  when(assessments.findAll()).thenReturn(rows);var saved=new ArrayList<RiskModel>();when(models.findAllByOrderByIdDesc()).thenAnswer(x->List.copyOf(saved));
  when(models.save(any())).thenAnswer(x->{RiskModel m=x.getArgument(0);m.setId(1L);saved.addFirst(m);return m;});for(var a:rows)when(assessments.findById(a.getId())).thenReturn(Optional.of(a));
  var service=new RiskModelService(models,assessments,config,clock,json,users,outcomes);
  assertThat(service.controlledStatus()).containsEntry("samples",30).containsEntry("available",true);assertThat(service.reviewedDataset().rows()).isEmpty();
  var result=service.trainControlled();assertThat(result).containsEntry("available",true).containsEntry("activated",true).containsEntry("scope","CONTROLLED_QA").containsEntry("mode","CONTROLLED_FUSION");
  var report=(Map<String,Object>)result.get("report");assertThat(report).containsEntry("scope","CONTROLLED_QA").containsEntry("trainSize",10).containsEntry("validationSize",10).containsEntry("testSize",10);
  assertThat(service.activeControlled()).isPresent();assertThat(service.active()).isEmpty();assertThat(service.automaticControlledMaintenance()).containsEntry("skipped",true);
  rows.getLast().setReviewLabel(0);assertThat(service.activeControlled()).isEmpty();
 }
}
