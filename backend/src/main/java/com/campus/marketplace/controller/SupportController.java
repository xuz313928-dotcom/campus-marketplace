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
@RestController @RequestMapping("/support") @RequiredArgsConstructor @PreAuthorize("isAuthenticated()")
public class SupportController {
    private final CustomerSupportService service;
    @GetMapping("/status") public ApiResponse<Availability> status(){return ApiResponse.success(service.status(SecurityUtil.getCurrentUserId()));}
    @GetMapping("/conversations") public ApiResponse<Page<Summary>> list(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="20")int size,@RequestParam(required=false)String status){return ApiResponse.success(service.mine(SecurityUtil.getCurrentUserId(),page,size,status));}
    @PostMapping("/conversations") @RateLimit(key="support:create",maxRequests=6,timeWindow=60)
    public ApiResponse<Detail> create(@Valid @RequestBody Create body){return ApiResponse.success(service.create(SecurityUtil.getCurrentUserId(),body));}
    @GetMapping("/conversations/{id}") public ApiResponse<Detail> get(@PathVariable Long id){return ApiResponse.success(service.get(SecurityUtil.getCurrentUserId(),id));}
    @PostMapping("/conversations/{id}/messages") @RateLimit(key="support:send",maxRequests=30,timeWindow=60)
    public ApiResponse<Detail> send(@PathVariable Long id,@Valid @RequestBody Send body){return ApiResponse.success(service.send(SecurityUtil.getCurrentUserId(),id,body));}
    @PostMapping("/conversations/{id}/handoff") public ApiResponse<Detail> handoff(@PathVariable Long id){return ApiResponse.success(service.handoff(SecurityUtil.getCurrentUserId(),id));}
    @PostMapping("/conversations/{id}/close") public ApiResponse<Detail> close(@PathVariable Long id){return ApiResponse.success(service.close(SecurityUtil.getCurrentUserId(),id));}
}