package com.campus.marketplace.controller;
import com.campus.marketplace.common.entity.RiskAssessment;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.RiskAssessmentRepository;
import com.campus.marketplace.service.algorithm.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class AlgorithmAdminExportTest {
    final ObjectMapper json=new ObjectMapper().findAndRegisterModules();
    final RiskModelService models=mock(RiskModelService.class);
    AlgorithmAdminController controller(){return new AlgorithmAdminController(mock(RiskAssessmentRepository.class),models,mock(PlatformKnowledge.class),new CreditPolicy(Clock.systemUTC()),json,mock(GroundedModelClient.class));}
    @SuppressWarnings("unchecked") @Test void exportGroupsAreStableAndMissingHistoricalPredictionsStayMissing() throws Exception {
        var a=new RiskAssessment();a.setGoodsId(4321L);a.setSellerId(9876L);a.setReviewerId(1234L);
        a.setObservedAt(LocalDateTime.of(2026,1,1,1,0));a.setReviewedAt(a.getObservedAt().plusMinutes(2));a.setReviewLabel(0);
        a.setFeaturesJson("{\"features\":{\"orders24h\":2},\"sellerId\":9876}");
        a.setResultJson("{\"mode\":\"VALIDATED_FUSION\",\"ruleScore\":0.2,\"anomalyScore\":null}");
        when(models.reviewedDataset()).thenReturn(new RiskModelService.ReviewDataset(List.of(a),1,Map.of()));
        var controller=controller();ReflectionTestUtils.setField(controller,"exportGroupKey","isolated-export-key");
        var exported=(Map<String,Object>)controller.export().getData();var again=(Map<String,Object>)controller.export().getData();
        assertThat(exported).containsEntry("datasetType","REAL_REVIEWED_SNAPSHOTS").containsEntry("containsPersonalData",false);
        var row=((List<Map<String,Object>>)exported.get("rows")).getFirst();var repeated=((List<Map<String,Object>>)again.get("rows")).getFirst();
        assertThat(row.get("groupId")).isEqualTo(repeated.get("groupId"));assertThat(row.get("groupId").toString()).hasSize(64);
        assertThat(row).containsEntry("observedAt",a.getObservedAt()).containsEntry("labelAvailableAt",a.getReviewedAt()).containsEntry("riskLabel",0);
        assertThat((Map<String,Object>)row.get("predictions")).containsEntry("rule",.2).containsEntry("forest",null).containsEntry("fusion",null);
        assertThat(json.writeValueAsString(exported)).doesNotContain("4321","9876","1234","isolated-export-key","sellerId","reviewerId");
    }
    @Test void reviewCannotPadAShortReasonWithWhitespace(){
        assertThatThrownBy(()->controller().review(1L,new AlgorithmAdminController.Review(0,"       太短       "))).isInstanceOf(BusinessException.class).hasMessageContaining("10至500字");
    }
    @Test void absentExportKeyIsReportedExplicitly(){
        assertThatThrownBy(()->controller().export()).isInstanceOf(BusinessException.class).hasMessageContaining("脱敏密钥");
        verifyNoInteractions(models);
    }
}