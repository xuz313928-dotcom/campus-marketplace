package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.service.meetup.MeetupService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.Map;

@RestController
@RequestMapping("/meetups")
@RequiredArgsConstructor
public class MeetupController {
    private final MeetupService meetupService;

    @PostMapping
    public ApiResponse<Map<String, Object>> create(@RequestBody Map<String, String> body) {
        Long goodsId;
        LocalDateTime meetupTime;
        try {
            goodsId = Long.valueOf(body.get("goodsId"));
            meetupTime = body.get("meetupTime") == null ? null : LocalDateTime.parse(body.get("meetupTime"));
        } catch (NumberFormatException | DateTimeParseException ex) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "商品编号或见面时间格式不正确");
        }
        return ApiResponse.success(meetupService.create(goodsId, body.get("meetupPlace"), meetupTime,
                body.get("meetupAddress"), coordinate(body.get("meetupLatitude")), coordinate(body.get("meetupLongitude")),
                body.get("meetupCoordinateSystem")));
    }

    private BigDecimal coordinate(String value) {
        if (value == null || value.isBlank()) return null;
        if (value.length() > 64) throw new BusinessException(ErrorCode.INVALID_PARAM, "地图坐标格式不正确");
        try {
            return new BigDecimal(value.trim());
        } catch (NumberFormatException ex) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "地图坐标必须是有效数值");
        }
    }
    @GetMapping
    public ApiResponse<?> mine(@RequestParam(required = false) String role) {
        return ApiResponse.success(meetupService.mine(role));
    }

    @GetMapping("/{id}")
    public ApiResponse<Map<String, Object>> detail(@PathVariable Long id) {
        return ApiResponse.success(meetupService.detail(id));
    }

    @PostMapping("/{id}/accept")
    public ApiResponse<Map<String, Object>> accept(@PathVariable Long id) {
        return ApiResponse.success(meetupService.accept(id));
    }

    @PostMapping("/{id}/reject")
    public ApiResponse<Map<String, Object>> reject(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        return ApiResponse.success(meetupService.reject(id, body == null ? null : body.get("reason")));
    }

    @PostMapping("/{id}/cancel")
    public ApiResponse<Map<String, Object>> cancel(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        return ApiResponse.success(meetupService.cancel(id, body == null ? null : body.get("reason")));
    }

    @PostMapping("/{id}/cancel-respond")
    public ApiResponse<Map<String, Object>> respond(@PathVariable Long id, @RequestBody Map<String, Boolean> body) {
        return ApiResponse.success(meetupService.respondCancel(id, Boolean.TRUE.equals(body.get("accept"))));
    }

    @PostMapping("/{id}/confirm")
    public ApiResponse<Map<String, Object>> confirm(@PathVariable Long id) {
        return ApiResponse.success(meetupService.confirm(id));
    }

    @PostMapping("/{id}/reviews")
    public ApiResponse<Map<String, Object>> review(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        int stars = Integer.parseInt(String.valueOf(body.get("stars")));
        return ApiResponse.success(meetupService.review(id, stars, string(body.get("tags")), string(body.get("content"))));
    }

    @PostMapping("/{id}/cases")
    public ApiResponse<Map<String, Object>> openCase(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        java.util.List<String> attachments = body.get("attachments") instanceof java.util.List<?> list ? list.stream().map(String::valueOf).toList() : java.util.List.of();
        return ApiResponse.success(meetupService.openCase(id, string(body.get("description")),attachments));
    }

    @PostMapping("/cases/{id}/evidence")
    public ApiResponse<?> addEvidence(@PathVariable Long id,@RequestBody Map<String,String> body) {
        return ApiResponse.success(meetupService.addEvidence(id,body.get("url"),body.get("description")));
    }

    @PostMapping("/cases/{id}/appeal")
    public ApiResponse<Map<String, Object>> appeal(@PathVariable Long id, @RequestBody Map<String, String> body) {
        return ApiResponse.success(meetupService.appeal(id, body.get("reason")));
    }

    private String string(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
