package com.campus.marketplace.controller;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.enums.AuditActionType;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.service.algorithm.ExternalResearchService;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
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
    @GetMapping("/export") public ApiResponse<?> exportBundle(){return ApiResponse.success(research.exportBundle());}
    @PostMapping("/verify") public ApiResponse<?> verify(){return ApiResponse.success(research.verify());}
}