package com.campus.marketplace.controller;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.entity.RiskAssessment;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.algorithm.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.util.*;
import java.nio.charset.StandardCharsets;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
@RestController @RequestMapping("/admin/algorithms") @RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')")
public class AlgorithmAdminController {
    private final RiskAssessmentRepository assessments;
    private final RiskModelService models;
    private final PlatformKnowledge knowledge;
    private final CreditPolicy clock;
    private final ObjectMapper json;
    private final GroundedModelClient model;
    @Value("${jwt.secret:}") private String exportGroupKey;
    public record Review(@NotNull @Min(0) @Max(1) Integer label,@NotBlank @Size(min=10,max=500) String reason) {}
    @GetMapping("/status") public ApiResponse<?> status(){
        Map<String,Object> result=new LinkedHashMap<>(models.status());
        var snapshots=assessments.findAll().stream().filter(a->!models.controlledTest(a)).toList();
        var pending=snapshots.stream().filter(a->a.getReviewLabel()==null).toList();Long operator=SecurityUtil.getCurrentUserId();
        var reviewable=pending.stream().filter(a->reviewBlockReason(a,operator)==null).toList();var data=models.reviewedDataset().rows();
        result.put("sampleCollection",Map.of("snapshots",snapshots.size(),"uniqueGoods",snapshots.stream().map(RiskAssessment::getGoodsId).filter(Objects::nonNull).distinct().count(),"reviewableGoods",reviewable.stream().map(RiskAssessment::getGoodsId).distinct().count(),"readOnlySnapshots",pending.size()-reviewable.size(),"normalLabels",data.stream().filter(a->a.getReviewLabel()==0).count(),"riskLabels",data.stream().filter(a->a.getReviewLabel()==1).count(),"remainingGoods",Math.max(0,120-data.size()),"automaticCapture",true,"automaticOutcomeLabels",data.stream().filter(models::automaticOutcome).count()));
        result.put("automaticOutcomeCollection",true);
        result.put("controlledTraining",models.controlledStatus());
        result.put("externalLinkModel",UrlRiskSupport.status());
        result.put("feedbackPretraining",FeedbackResearchSupport.status());
        result.put("scenarioVerification",FeedbackResearchSupport.scenarios());
        result.put("assistant",model.availability());result.put("knowledgeVersion",knowledge.version());
        return ApiResponse.success(result);
    }
    @GetMapping("/link-risk/samples") public ApiResponse<?> linkSamples(){return ApiResponse.success(UrlRiskSupport.proof());}
    @GetMapping("/knowledge") public ApiResponse<?> knowledge(){return ApiResponse.success(Map.of("version",knowledge.version(),"rules",knowledge.all()));}
    @GetMapping("/assessments") public ApiResponse<?> list(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="20")int size){
        Long operator=SecurityUtil.getCurrentUserId();
        var result=assessments.findAllByOrderByIdDesc(PageRequest.of(Math.max(0,page),Math.max(1,Math.min(100,size))));
        Set<Long> goodsIds=new HashSet<>(),actorIds=new HashSet<>();
        for(var a:result){if(a.getGoodsId()!=null)goodsIds.add(a.getGoodsId());if(a.getSellerId()!=null)actorIds.add(a.getSellerId());if(a.getRequesterId()!=null)actorIds.add(a.getRequesterId());}
        Map<Long,RiskAssessmentRepository.GoodsContext> goods=new HashMap<>();Map<Long,String> actors=new HashMap<>();
        if(!goodsIds.isEmpty())for(var g:assessments.assessmentGoodsContext(goodsIds))goods.put(g.getId(),g);
        if(!actorIds.isEmpty())for(var u:assessments.assessmentActorContext(actorIds))actors.put(u.getId(),u.getDisplayName());
        return ApiResponse.success(result.map(a->assessmentView(a,operator,goods.get(a.getGoodsId()),actors)));
    }
    @PostMapping("/assessments/{id}/review") @Transactional public ApiResponse<?> review(@PathVariable Long id,@Valid @RequestBody Review request){
        String reason=request.reason()==null?"":request.reason().trim();
        if(reason.length()<10||reason.length()>500)throw new BusinessException(ErrorCode.PARAM_ERROR,"复核依据须为10至500字有效内容");
        RiskAssessment row=assessments.lockForReview(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND));
        Long operator=SecurityUtil.getCurrentUserId();
        if(operator.equals(row.getSellerId())||operator.equals(row.getRequesterId()))
            throw new BusinessException(ErrorCode.FORBIDDEN,"风险标签须由非交易决策参与方独立复核");
        if(row.getReviewLabel()!=null)throw new BusinessException(ErrorCode.INVALID_OPERATION,"该快照已有复核标签，避免覆盖实验真值");
        String block=reviewBlockReason(row,operator);if(block!=null)throw new BusinessException(ErrorCode.PARAM_ERROR,block);
        row.setReviewLabel(request.label());row.setReviewReason(reason);row.setReviewerId(operator);row.setReviewedAt(clock.now());
        assessments.save(row);return ApiResponse.success(Map.of("id",id,"label",request.label(),"notice","仅登记复核标签，不扣分或处置账号"));
    }
    @GetMapping("/assessments/{id}/evidence") public ApiResponse<?> reviewEvidence(@PathVariable Long id){
        var a=assessments.findById(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND));
        var result=new LinkedHashMap<String,Object>();result.put("assessmentId",id);result.put("observedAt",a.getObservedAt());result.put("automaticLabel",false);
        result.put("trades",assessments.tradeEvidence(a.getGoodsId()));result.put("decisions",assessments.decisionEvidence(a.getGoodsId()));return ApiResponse.success(result);
    }
    public record Exposure(@NotNull Boolean enabled,@NotNull @Min(0) Long expectedRevision) {}
    @PostMapping("/controlled/exposure") public ApiResponse<?> exposure(@Valid @RequestBody Exposure request){return ApiResponse.success(models.setSiteWideExposure(request.enabled(),request.expectedRevision(),SecurityUtil.getCurrentUserId()));}
    @PostMapping("/controlled/train") public ApiResponse<?> trainControlled(){return ApiResponse.success(models.trainControlled());}
    @PostMapping("/train") public ApiResponse<?> train(){return ApiResponse.success(models.train());}
    @GetMapping("/export") public ApiResponse<?> export(){
        if(exportGroupKey==null||exportGroupKey.isBlank())throw new BusinessException(ErrorCode.INVALID_OPERATION,"缺少服务端导出脱敏密钥，暂时不能导出");
        var dataset=models.reviewedDataset();List<Map<String,Object>> rows=new ArrayList<>();
        for(var a:dataset.rows()){
            try{
                Map<String,Object> row=new LinkedHashMap<>();
                row.put("groupId",exportGroup(a.getGoodsId()));
                row.put("observedAt",a.getObservedAt());row.put("labelAvailableAt",a.getReviewedAt());row.put("riskLabel",a.getReviewLabel());
                var snapshot=json.readTree(a.getFeaturesJson());row.put("features",snapshot.get("features"));
                // 只导出决策时已记录的预测；旧快照缺少的模型分数保持缺失。
                com.fasterxml.jackson.databind.JsonNode recorded;
                try{recorded=json.readTree(a.getResultJson());}catch(Exception ex){recorded=json.createObjectNode();}
                if(recorded==null)recorded=json.createObjectNode();Map<String,Object> predictions=new LinkedHashMap<>();
                predictions.put("rule",recordedProbability(recorded,"ruleScore"));
                predictions.put("forest",recordedProbability(recorded,"anomalyScore"));
                predictions.put("fusion","VALIDATED_FUSION".equals(recorded.path("mode").asText())?recordedProbability(recorded,"riskScore"):null);
                row.put("predictions",predictions);rows.add(row);
            }catch(Exception e){throw new IllegalStateException("特征导出失败",e);}
        }
        return ApiResponse.success(Map.of("datasetType","REAL_REVIEWED_SNAPSHOTS","featureSchema",RiskRules.FEATURES,"rows",rows,
            "sampleFiltering",dataset.filtering(),"containsPersonalData",false,
            "notice","风险标签不能代替履约标签；不含联系人、账号、原始聊天和收货信息"));
    }
    private Map<String,Object> evidence(RiskAssessment a){
        var result=new LinkedHashMap<String,Object>();var missing=new ArrayList<String>();Map<String,Object> features=null;String state="MISSING";
        try{
            var snapshot=json.readTree(a.getFeaturesJson());var f=snapshot==null?null:snapshot.get("features");
            if(f!=null&&f.isObject()){
                features=new LinkedHashMap<>();for(String key:RiskRules.FEATURES){var value=f.get(key);boolean valid=value!=null&&value.isNumber()&&Double.isFinite(value.asDouble());features.put(key,valid?value.asDouble():null);if(!valid)missing.add(key);}
                state=!models.compatibleFeatures(a)?"INCOMPATIBLE":missing.size()==RiskRules.FEATURES.size()?"MISSING":missing.isEmpty()?"COMPLETE":"PARTIAL";
            }else if(f!=null&&!f.isNull())state="INCOMPATIBLE";
        }catch(Exception ex){state="INCOMPATIBLE";}
        if(features==null)missing.addAll(RiskRules.FEATURES);
        boolean resultAvailable=false;try{var recorded=json.readTree(a.getResultJson());resultAvailable=recorded!=null&&Set.of("HIGH","MEDIUM","LOW","INSUFFICIENT_DATA").contains(recorded.path("riskLevel").asText());}catch(Exception ignored){}
        result.put("evidenceStatus",state);result.put("features",features);result.put("missingFeatures",missing);result.put("resultAvailable",resultAvailable);return result;
    }
    private String reviewBlockReason(RiskAssessment a,Long operator){
        if(models.controlledTest(a))return "受控测试记录不用于独立训练样本";
        try{if("TRADE_CREATED".equals(json.readTree(a.getFeaturesJson()).path("collectionSource").asText()))return "此记录按交易结算与最终裁决自动更新训练标签";}catch(com.fasterxml.jackson.core.JsonProcessingException e){return "交易快照格式不兼容";}
        if(Objects.equals(operator,a.getSellerId())||Objects.equals(operator,a.getRequesterId()))return "发布者和核验发起人不能为本快照提供独立标签";
        if(a.getReviewLabel()!=null)return "该快照已登记复核标签，不能覆盖独立真值";
        if(a.getGoodsId()==null||a.getGoodsId()<1||a.getSellerId()==null||a.getSellerId()<1||a.getRequesterId()==null||a.getRequesterId()<1)return "历史快照缺少商品、发布者或核验发起人，不能登记用于独立训练的标签";
        if(a.getObservedAt()==null||a.getObservedAt().isAfter(clock.now()))return "快照缺少有效决策时间，不能登记独立训练标签";
        String state=(String)evidence(a).get("evidenceStatus");
        if("MISSING".equals(state))return "快照缺少可核验的决策特征，不能登记独立结论";
        if("INCOMPATIBLE".equals(state))return "历史快照特征版本缺失或不兼容，不能作为独立训练证据";
        return null;
    }
    private Map<String,Object> assessmentView(RiskAssessment a,Long operator,RiskAssessmentRepository.GoodsContext goods,Map<Long,String> actors){
        Map<String,Object> row=new LinkedHashMap<>();row.put("id",a.getId());row.put("goodsId",a.getGoodsId());row.put("sellerId",a.getSellerId());row.put("requesterId",a.getRequesterId());
        row.put("observedAt",a.getObservedAt());row.put("featuresJson",a.getFeaturesJson());row.put("resultJson",a.getResultJson());row.put("reviewerId",a.getReviewerId());row.put("reviewReason",a.getReviewReason());row.put("reviewedAt",a.getReviewedAt());
        Integer label=a.getReviewLabel();boolean valid=label!=null&&Set.of(0,1).contains(label);row.put("reviewLabel",valid?label:null);row.put("reviewState",label==null?"PENDING":valid?"REVIEWED":"INVALID");
        row.putAll(evidence(a));row.put("goodsTitle",goods==null?null:goods.getTitle());row.put("goodsStatus",goods==null?null:goods.getStatus());
        row.put("goodsAvailability",goods==null?"NOT_FOUND":Boolean.TRUE.equals(goods.getDeleted())?"DELETED":Set.of("APPROVED","LOCKED","SOLD").contains(Objects.toString(goods.getStatus(),""))?"AVAILABLE":"OFFLINE");
        row.put("sellerDisplayName",actors.get(a.getSellerId()));row.put("requesterDisplayName",actors.get(a.getRequesterId()));String block=reviewBlockReason(a,operator);row.put("canReview",block==null);row.put("reviewBlockReason",block);return row;
    }
    private String exportGroup(Long goodsId) throws Exception {
        Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(exportGroupKey.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(("risk-export-v1:"+goodsId).getBytes(StandardCharsets.UTF_8)));
    }
    private Double recordedProbability(com.fasterxml.jackson.databind.JsonNode result,String key){
        var node=result.get(key);if(node==null||!node.isNumber())return null;double value=node.asDouble();
        return Double.isFinite(value)&&value>=0&&value<=1?value:null;
    }
}
