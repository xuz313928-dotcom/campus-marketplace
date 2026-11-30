package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.service.knowledge.KnowledgeDocumentService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController @RequestMapping("/knowledge") @RequiredArgsConstructor @PreAuthorize("isAuthenticated()")
public class KnowledgeController {
    private final KnowledgeDocumentService documents;
    @GetMapping("/documents/{id}") public ApiResponse<?> published(@PathVariable Long id){return ApiResponse.success(documents.published(SecurityUtil.getCurrentUserId(),id));}
}
