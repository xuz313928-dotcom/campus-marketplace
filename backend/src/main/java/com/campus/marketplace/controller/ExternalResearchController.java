package com.campus.marketplace.controller;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.enums.AuditActionType;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.service.algorithm.ExternalResearchService;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

@RestController @RequestMapping("/admin/algorithms/external-research")
@RequiredArgsConstructor @PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')")
public class ExternalResearchController {
    private final ExternalResearchService research;
    private final AuditLogService audit;
    public record Import(@NotNull JsonNode bundle) {}
    @GetMapping public ApiResponse<?> status(){return ApiResponse.success(research.status());}
    @PostMapping("/import") public ApiResponse<?> importBundle(@Valid @RequestBody Import request){
        Long operator=SecurityUtil.getCurrentUserId();var result=research.importBundle(request.bundle(),operator);
        audit.logAction(operator,SecurityContextHolder.getContext().getAuthentication().getName(),AuditActionType.UPDATE,
            "ExternalResearchArtifact",result.path("recordId").asLong(),"导入Olist外部研究工件；不激活校园风险模型，不记录原始订单", "SUCCESS",null,null);
        return ApiResponse.success(result);
    }
    public record Activation(@NotNull @Positive Long recordId,@NotNull @Min(0) Long expectedRevision) {}
    public record Revision(@NotNull @Min(0) Long expectedRevision) {}
    @GetMapping("/models") public ApiResponse<?> models(){return ApiResponse.success(research.models());}
    @PostMapping("/activate") public ApiResponse<?> activate(@Valid @RequestBody Activation request){
        var result=research.activate(request.recordId(),request.expectedRevision(),SecurityUtil.getCurrentUserId());recordStateAction("启用外部交付辅助模型",request.recordId());return ApiResponse.success(result);
    }
    @PostMapping("/disable") public ApiResponse<?> disable(@Valid @RequestBody Revision request){
        var result=research.disable(request.expectedRevision(),SecurityUtil.getCurrentUserId());recordStateAction("停用外部交付辅助模型",null);return ApiResponse.success(result);
    }
    @GetMapping("/cases") public ApiResponse<?> cases(){return ApiResponse.success(research.cases());}
    @PostMapping("/predict") public ApiResponse<?> predict(@RequestBody JsonNode request){return ApiResponse.success(research.predictRequest(request));}
    public record RankingRevision(Long expectedRevision) {}
    @PostMapping("/rank") public ApiResponse<?> rank(@Valid @RequestBody RankingRevision request){return ApiResponse.success(research.rank(request.expectedRevision()));}
    @ExceptionHandler({ExternalResearchService.StateConflict.class,OptimisticLockingFailureException.class}) @ResponseStatus(HttpStatus.CONFLICT)
    public ApiResponse<?> stateConflict(RuntimeException error){return ApiResponse.error(409,error instanceof ExternalResearchService.StateConflict?error.getMessage():"模型启用状态已变化，请刷新后重试");}
    private void recordStateAction(String action,Long recordId){
        audit.logAction(SecurityUtil.getCurrentUserId(),SecurityContextHolder.getContext().getAuthentication().getName(),AuditActionType.UPDATE,
            "ExternalDeliveryModelState",recordId,action+"；用途仅为外部交付辅助，不激活校园风险模型","SUCCESS",null,null);
    }
    @GetMapping("/export") public ApiResponse<?> exportBundle(){return ApiResponse.success(research.exportBundle());}
    @PostMapping("/verify") public ApiResponse<?> verify(){return ApiResponse.success(research.verify());}
}