package com.campus.marketplace.controller;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.enums.AuditActionType;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.service.algorithm.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
@RestController @RequestMapping("/admin/algorithms/assistant")
@RequiredArgsConstructor @PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')")
public class AssistantModelAdminController {
    private final AssistantConfigurationService configurations;
    private final GroundedModelClient model;
    private final AuditLogService audit;
    public record Save(@Size(max=40) String expectedRevision,@Size(max=80) String providerName,@Size(max=500) String endpoint,
                       @Size(max=160) String model,@Size(max=8192) String apiKey,boolean jsonMode){
        @Override public String toString(){return "AssistantModelSave[credentials=REDACTED]";}
    }
    public record Revision(@Size(max=40) String revision) {}
    @GetMapping("/config") public ApiResponse<?> read(){return ApiResponse.success(configurations.read());}
    @PutMapping("/config") public ApiResponse<?> save(@Valid @RequestBody Save request){
        var result=configurations.saveDraft(new AssistantConfigurationService.Update(request.expectedRevision(),request.providerName(),request.endpoint(),request.model(),request.apiKey(),request.jsonMode()),SecurityUtil.getCurrentUserId());
        record("保存模型配置草稿","SUCCESS");return ApiResponse.success(result);
    }
    @PostMapping("/config/test") public ApiResponse<?> test(@Valid @RequestBody Revision request){
        var ticket=configurations.beginTest(request.revision());
        var probe=model.probe(ticket.settings());
        var result=configurations.finishTest(ticket,probe);
        record("模型连通测试："+probe.code(),probe.success()?"SUCCESS":"FAILED");return ApiResponse.success(result);
    }
    @PostMapping("/config/activate") public ApiResponse<?> activate(@Valid @RequestBody Revision request){
        var result=configurations.activate(request.revision(),SecurityUtil.getCurrentUserId());
        record("启用已验证模型配置","SUCCESS");return ApiResponse.success(result);
    }
    @PostMapping("/config/disable") public ApiResponse<?> disable(@Valid @RequestBody Revision request){
        var result=configurations.disable(request.revision(),SecurityUtil.getCurrentUserId());
        record("停用模型并恢复固定指引","SUCCESS");return ApiResponse.success(result);
    }
    /** 反序列化错误不能把包含API密钥的原始JSON带入通用异常日志。 */
    @ExceptionHandler(HttpMessageNotReadableException.class) @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiResponse<?> unreadable(){return ApiResponse.error(400,"配置请求格式不正确，请检查字段类型");}
    private void record(String action,String outcome){
        audit.logAction(SecurityUtil.getCurrentUserId(),SecurityUtil.getCurrentUsername(),AuditActionType.UPDATE,"AssistantModelConfig",null,
            action+"；不记录密钥、端点或请求正文",outcome,null,null);
    }
}
