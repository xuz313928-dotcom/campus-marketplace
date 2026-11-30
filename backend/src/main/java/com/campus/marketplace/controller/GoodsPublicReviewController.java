package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.dto.response.GoodsPublicReviewsResponse;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.service.GoodsPublicReviewService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequiredArgsConstructor
@RequestMapping("/goods/{goodsId}")
public class GoodsPublicReviewController {
    private final GoodsPublicReviewService service;

    @GetMapping("/public-reviews")
    public ApiResponse<GoodsPublicReviewsResponse> publicReviews(@PathVariable Long goodsId,
            @RequestParam(defaultValue="0") int page, @RequestParam(defaultValue="10") int size) {
        return ApiResponse.success(service.feed(goodsId, page, size));
    }

    @GetMapping("/review-opportunities")
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<List<GoodsPublicReviewsResponse.Opportunity>> opportunities(@PathVariable Long goodsId) {
        return ApiResponse.success(service.opportunities(goodsId, SecurityUtil.getCurrentUserId()));
    }
}