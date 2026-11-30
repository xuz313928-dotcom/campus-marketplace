package com.campus.marketplace.controller;
import com.campus.marketplace.common.annotation.RateLimit;
import com.campus.marketplace.common.dto.SupportDtos.*;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.service.CustomerSupportService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
@RestController @RequestMapping("/admin/support") @RequiredArgsConstructor @PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')")
public class SupportAdminController {
    private final CustomerSupportService service;
    @GetMapping("/config") public ApiResponse<Availability> config(){return ApiResponse.success(service.adminStatus(SecurityUtil.getCurrentUserId()));}
    @PutMapping("/config") public ApiResponse<Availability> configure(@Valid @RequestBody Configure body){return ApiResponse.success(service.configure(SecurityUtil.getCurrentUserId(),body.aiEnabled()));}
    @GetMapping("/conversations") public ApiResponse<Page<Summary>> list(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="20")int size,@RequestParam(required=false)String status){return ApiResponse.success(service.queue(SecurityUtil.getCurrentUserId(),page,size,status));}
    @GetMapping("/conversations/{id}") public ApiResponse<Detail> get(@PathVariable Long id){return ApiResponse.success(service.adminGet(SecurityUtil.getCurrentUserId(),id));}
    @PostMapping("/conversations/{id}/messages") @RateLimit(key="support:staff:send",maxRequests=60,timeWindow=60)
    public ApiResponse<Detail> send(@PathVariable Long id,@Valid @RequestBody Send body){return ApiResponse.success(service.staffSend(SecurityUtil.getCurrentUserId(),id,body));}
    @PostMapping("/conversations/{id}/takeover") public ApiResponse<Detail> takeover(@PathVariable Long id){return ApiResponse.success(service.takeover(SecurityUtil.getCurrentUserId(),id));}
    @PostMapping("/conversations/{id}/close") public ApiResponse<Detail> close(@PathVariable Long id){return ApiResponse.success(service.adminClose(SecurityUtil.getCurrentUserId(),id));}
}