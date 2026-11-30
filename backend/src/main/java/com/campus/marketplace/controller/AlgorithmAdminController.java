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
@RestController @RequestMapping("/admin/algorithms") @RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')")
public class AlgorithmAdminController {
    private final RiskAssessmentRepository assessments;
    private final RiskModelService models;
    private final PlatformKnowledge knowledge;
    private final CreditPolicy clock;
    private final ObjectMapper json;
    private final GroundedModelClient model;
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
        RiskAssessment row=assessments.lockForReview(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND));
        Long operator=SecurityUtil.getCurrentUserId();
        if(operator.equals(row.getSellerId())||operator.equals(row.getRequesterId()))
            throw new BusinessException(ErrorCode.FORBIDDEN,"风险标签须由非交易决策参与方独立复核");
        if(row.getReviewLabel()!=null)throw new BusinessException(ErrorCode.INVALID_OPERATION,"该快照已有复核标签，避免覆盖实验真值");
        row.setReviewLabel(request.label());row.setReviewReason(request.reason().trim());row.setReviewerId(operator);row.setReviewedAt(clock.now());
        assessments.save(row);return ApiResponse.success(Map.of("id",id,"label",request.label(),"notice","仅登记复核标签，不扣分或处置账号"));
    }
    @PostMapping("/train") public ApiResponse<?> train(){return ApiResponse.success(models.train());}
    @GetMapping("/export") public ApiResponse<?> export(){
        List<Map<String,Object>> rows=new ArrayList<>();Map<Long,String> groups=new HashMap<>();
        for(var a:assessments.labelled()){
            try{
                Map<String,Object> row=new LinkedHashMap<>();
                row.put("groupId",groups.computeIfAbsent(a.getGoodsId(),id->UUID.randomUUID().toString()));
                row.put("observedAt",a.getObservedAt());row.put("labelAvailableAt",a.getReviewedAt());row.put("riskLabel",a.getReviewLabel());
                row.put("snapshot",json.readValue(a.getFeaturesJson(),Map.class));var snapshot=(Map<?,?>)row.get("snapshot");
                // 导出只含算法特征和必要时间；去掉内部商品/卖家编号及复核人员信息。
                row.put("features",snapshot.get("features"));row.put("creditCandidates",snapshot.get("creditCandidates"));row.remove("snapshot");
                var recorded=json.readTree(a.getResultJson());Map<String,Object> predictions=new LinkedHashMap<>();
                predictions.put("rule",recorded.path("ruleScore").isNumber()?recorded.get("ruleScore").asDouble():null);
                predictions.put("forest",recorded.path("anomalyScore").isNumber()?recorded.get("anomalyScore").asDouble():null);
                predictions.put("fusion","VALIDATED_FUSION".equals(recorded.path("mode").asText())?recorded.path("riskScore").asDouble():null);
                row.put("predictions",predictions);
                rows.add(row);
            }catch(Exception e){throw new IllegalStateException("特征导出失败",e);}
        }
        return ApiResponse.success(Map.of("datasetType","REAL_REVIEWED_SNAPSHOTS","featureSchema",RiskRules.FEATURES,"rows",rows,
            "notice","风险标签不能代替履约标签；不含联系人、账号、原始聊天和收货信息"));
    }
}
