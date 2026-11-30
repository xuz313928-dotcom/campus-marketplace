package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.enums.AuditActionType;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.service.knowledge.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController @RequestMapping("/admin/knowledge") @RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')")
public class KnowledgeAdminController {
    private final KnowledgeDocumentService documents;private final KnowledgeRetrievalService retrieval;private final AuditLogService audit;
    public record Revision(@NotBlank @Size(max=64) String expectedRevision){}
    public record Enabled(@NotNull Boolean enabled,@NotBlank @Size(max=64) String expectedRevision){}
    public record Search(@NotBlank @Size(max=600) String question,@Min(1) @Max(10) int limit){@Override public String toString(){return "KnowledgeSearch[question=REDACTED]";}}
    @GetMapping("/status") public ApiResponse<?> status(){return ApiResponse.success(documents.status(user()));}
    @GetMapping("/documents") public ApiResponse<?> list(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){return ApiResponse.success(documents.list(user(),page,size));}
    @PostMapping(value="/documents",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<?> upload(@RequestParam("file") MultipartFile file,@RequestParam String title,@RequestParam String clientRequestId){var result=documents.upload(user(),title,clientRequestId,file);record(Long.valueOf(result.id()),"上传知识文档并排队索引");return ApiResponse.success(result);}
    @GetMapping("/documents/{id}") public ApiResponse<?> detail(@PathVariable Long id){return ApiResponse.success(documents.detail(user(),id));}
    @PostMapping("/documents/{id}/index") public ApiResponse<?> index(@PathVariable Long id,@Valid @RequestBody Revision request){var result=documents.index(user(),id,request.expectedRevision());record(id,"提交知识索引");return ApiResponse.success(result);}
    @PutMapping("/documents/{id}/enabled") public ApiResponse<?> enabled(@PathVariable Long id,@Valid @RequestBody Enabled request){var result=documents.enabled(user(),id,request.enabled(),request.expectedRevision());record(id,request.enabled()?"发布知识文档":"停用知识文档");return ApiResponse.success(result);}
    @PostMapping("/search") public ApiResponse<?> search(@Valid @RequestBody Search request){return ApiResponse.success(retrieval.retrieve(request.question(),request.limit()));}
    private static Long user(){return SecurityUtil.getCurrentUserId();}
    private void record(Long id,String action){audit.logAction(user(),SecurityUtil.getAuthentication().getName(),AuditActionType.UPDATE,"KnowledgeDocument",id,action+"；不记录原文、检索问题或认证信息","SUCCESS",null,null);}
}
