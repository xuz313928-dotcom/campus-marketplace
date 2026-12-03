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
        result.put("assistant",model.availability());result.put("knowledgeVersion",knowledge.version());
        return ApiResponse.success(result);
    }
    @GetMapping("/knowledge") public ApiResponse<?> knowledge(){return ApiResponse.success(Map.of("version",knowledge.version(),"rules",knowledge.all()));}
    @GetMapping("/assessments") public ApiResponse<?> list(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="20")int size){
        return ApiResponse.success(assessments.findAllByOrderByIdDesc(PageRequest.of(Math.max(0,page),Math.max(1,Math.min(100,size)))));
    }
    @PostMapping("/assessments/{id}/review") @Transactional public ApiResponse<?> review(@PathVariable Long id,@Valid @RequestBody Review request){
        String reason=request.reason()==null?"":request.reason().trim();
        if(reason.length()<10||reason.length()>500)throw new BusinessException(ErrorCode.PARAM_ERROR,"复核依据须为10至500字有效内容");
        RiskAssessment row=assessments.lockForReview(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND));
        Long operator=SecurityUtil.getCurrentUserId();
        if(operator.equals(row.getSellerId())||operator.equals(row.getRequesterId()))
            throw new BusinessException(ErrorCode.FORBIDDEN,"风险标签须由非交易决策参与方独立复核");
        if(row.getReviewLabel()!=null)throw new BusinessException(ErrorCode.INVALID_OPERATION,"该快照已有复核标签，避免覆盖实验真值");
        row.setReviewLabel(request.label());row.setReviewReason(reason);row.setReviewerId(operator);row.setReviewedAt(clock.now());
        assessments.save(row);return ApiResponse.success(Map.of("id",id,"label",request.label(),"notice","仅登记复核标签，不扣分或处置账号"));
    }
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
    private String exportGroup(Long goodsId) throws Exception {
        Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(exportGroupKey.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(("risk-export-v1:"+goodsId).getBytes(StandardCharsets.UTF_8)));
    }
    private Double recordedProbability(com.fasterxml.jackson.databind.JsonNode result,String key){
        var node=result.get(key);if(node==null||!node.isNumber())return null;double value=node.asDouble();
        return Double.isFinite(value)&&value>=0&&value<=1?value:null;
    }
}
