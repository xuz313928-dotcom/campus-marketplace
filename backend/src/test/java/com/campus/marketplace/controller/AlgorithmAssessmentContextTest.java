package com.campus.marketplace.controller;
import com.campus.marketplace.common.entity.RiskAssessment;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.algorithm.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.springframework.data.domain.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class AlgorithmAssessmentContextTest {
    final ObjectMapper json=new ObjectMapper().findAndRegisterModules();
    final RiskAssessmentRepository assessments=mock(RiskAssessmentRepository.class);
    final CreditPolicy clock=new CreditPolicy(Clock.fixed(Instant.parse("2026-12-04T00:00:00Z"),ZoneOffset.UTC));
    final RiskModelService models=new RiskModelService(mock(RiskModelRepository.class),assessments,new AlgorithmProperties(),clock,json,mock(UserRepository.class),new RiskOutcomeService(mock(org.springframework.jdbc.core.JdbcTemplate.class),json,clock),mock(com.campus.marketplace.service.algorithm.RiskAdvisoryExposure.class));
    AlgorithmAdminController controller(){return new AlgorithmAdminController(assessments,models,mock(PlatformKnowledge.class),clock,json,mock(GroundedModelClient.class));}
    @BeforeEach void login(){login(1L);}
    void login(long id){SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(id,null,List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));}
    @AfterEach void clear(){SecurityContextHolder.clearContext();}
    RiskAssessment row(long id) throws Exception {
        var a=new RiskAssessment();a.setId(id);a.setGoodsId(id);a.setSellerId(3L);a.setRequesterId(2L);a.setObservedAt(clock.now().minusDays(1));
        Map<String,Object> f=new LinkedHashMap<>();for(String key:RiskRules.FEATURES)f.put(key,.5);f.put("priceDeviation",null);
        a.setFeaturesJson(json.writeValueAsString(Map.of("featureSchemaVersion","RISK_FEATURES_V1","features",f)));a.setResultJson("{\"riskLevel\":\"INSUFFICIENT_DATA\",\"mode\":\"RULE_ONLY\"}");return a;
    }
    RiskAssessmentRepository.GoodsContext goods(long id,String title,String status,boolean deleted){return new RiskAssessmentRepository.GoodsContext(){public Long getId(){return id;}public String getTitle(){return title;}public String getStatus(){return status;}public Boolean getDeleted(){return deleted;}};}
    RiskAssessmentRepository.ActorContext actor(long id,String name){return new RiskAssessmentRepository.ActorContext(){public Long getId(){return id;}public String getDisplayName(){return name;}};}
    @SuppressWarnings("unchecked") @Test void listEnrichesOnePageWithTwoBatchQueriesAndDoesNotPresentMissingEvidenceAsNormal() throws Exception {
        var good=row(1);var legacy=row(2);legacy.setRequesterId(null);var old=(com.fasterxml.jackson.databind.node.ObjectNode)json.readTree(legacy.getFeaturesJson());old.remove("featureSchemaVersion");legacy.setFeaturesJson(old.toString());
        var absent=row(3);absent.setFeaturesJson("{}");absent.setResultJson("{}");var invalid=row(4);invalid.setReviewLabel(7);
        when(assessments.findAllByOrderByIdDesc(any())).thenReturn(new PageImpl<>(List.of(good,legacy,absent,invalid),PageRequest.of(0,20),4));
        when(assessments.assessmentGoodsContext(anyCollection())).thenReturn(List.of(goods(1,"已售商品","SOLD",false),goods(2,"下架商品","OFFLINE",false),goods(3,"删除商品","SOLD",true)));
        when(assessments.assessmentActorContext(anyCollection())).thenReturn(List.of(actor(3,"卖家昵称"),actor(2,"买家昵称")));
        var page=(Page<Map<String,Object>>)controller().list(0,20).getData();var rows=page.getContent();
        assertThat(rows.get(0)).containsEntry("goodsTitle","已售商品").containsEntry("goodsStatus","SOLD").containsEntry("goodsAvailability","AVAILABLE").containsEntry("sellerDisplayName","卖家昵称").containsEntry("requesterDisplayName","买家昵称").containsEntry("canReview",true).containsEntry("evidenceStatus","PARTIAL").containsEntry("reviewLabel",null);
        assertThat(rows.get(1)).containsEntry("goodsAvailability","OFFLINE").containsEntry("requesterDisplayName",null).containsEntry("canReview",false);assertThat(rows.get(1).get("reviewBlockReason").toString()).contains("发起人");
        assertThat(rows.get(2)).containsEntry("goodsAvailability","DELETED").containsEntry("evidenceStatus","MISSING").containsEntry("resultAvailable",false).containsEntry("canReview",false);
        assertThat(rows.get(3)).containsEntry("goodsAvailability","NOT_FOUND").containsEntry("reviewState","INVALID").containsEntry("reviewLabel",null).containsEntry("canReview",false);
        verify(assessments,times(1)).assessmentGoodsContext(anyCollection());verify(assessments,times(1)).assessmentActorContext(anyCollection());
        assertThat(json.writeValueAsString(page)).doesNotContain("password","email","phone");
    }
    @Test void postReviewRejectsMissingRequesterMissingSchemaAndMissingEvidenceBeforeMutatingTruth() throws Exception {
        var noRequester=row(1);noRequester.setRequesterId(null);var noSchema=row(2);var features=(com.fasterxml.jackson.databind.node.ObjectNode)json.readTree(noSchema.getFeaturesJson());features.remove("featureSchemaVersion");noSchema.setFeaturesJson(features.toString());
        var missing=row(3);missing.setFeaturesJson("{}");var future=row(4);future.setObservedAt(clock.now().plusDays(1));
        for(var a:List.of(noRequester,noSchema,missing,future)){
            when(assessments.lockForReview(a.getId())).thenReturn(Optional.of(a));String before=a.getFeaturesJson();
            assertThatThrownBy(()->controller().review(a.getId(),new AlgorithmAdminController.Review(0,"独立核对真实快照字段与归档资料后进行复核"))).isInstanceOf(BusinessException.class);
            assertThat(a.getFeaturesJson()).isEqualTo(before);assertThat(a.getReviewLabel()).isNull();assertThat(a.getReviewerId()).isNull();assertThat(a.getReviewedAt()).isNull();
        }
        verify(assessments,never()).save(any());
    }
    @Test void independentReviewStillWorksForPartialEvidenceAndCannotBeOverwrittenOrSelfReviewed() throws Exception {
        var a=row(1);when(assessments.lockForReview(1L)).thenReturn(Optional.of(a));String original=a.getFeaturesJson();
        login(2);assertThatThrownBy(()->controller().review(1L,new AlgorithmAdminController.Review(0,"独立复核依据必须由非参与方进行登记"))).isInstanceOf(BusinessException.class);assertThat(a.getReviewLabel()).isNull();
        login(1);controller().review(1L,new AlgorithmAdminController.Review(0,"独立核对真实快照与商品历史资料已完成"));assertThat(a.getReviewLabel()).isZero();assertThat(a.getFeaturesJson()).isEqualTo(original);verify(assessments,times(1)).save(a);
        assertThatThrownBy(()->controller().review(1L,new AlgorithmAdminController.Review(1,"已登记的独立标签不能覆盖"))).isInstanceOf(BusinessException.class);verify(assessments,times(1)).save(a);
    }
    @SuppressWarnings("unchecked") @Test void retainedGoodsWithMissingStatusDoesNotBreakSnapshotInspection() throws Exception {
        var a=row(1);when(assessments.findAllByOrderByIdDesc(any())).thenReturn(new PageImpl<>(List.of(a),PageRequest.of(0,20),1));
        when(assessments.assessmentGoodsContext(anyCollection())).thenReturn(List.of(goods(1,"保留的商品标题",null,false)));when(assessments.assessmentActorContext(anyCollection())).thenReturn(List.of());
        var page=(Page<Map<String,Object>>)controller().list(0,20).getData();assertThat(page.getContent().getFirst()).containsEntry("goodsTitle","保留的商品标题").containsEntry("goodsStatus",null).containsEntry("goodsAvailability","OFFLINE").containsEntry("canReview",true);
    }

}