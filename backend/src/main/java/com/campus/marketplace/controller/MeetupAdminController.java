package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.service.meetup.MeetupService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/admin/meetups")
@RequiredArgsConstructor
public class MeetupAdminController {
    private final MeetupService meetupService;

    @PostMapping("/evidence/{id}/review")
    public ApiResponse<?> reviewEvidence(@PathVariable Long id,@RequestBody Map<String,String> body) {
        return ApiResponse.success(meetupService.reviewEvidence(id,body.get("validity"),body.get("reason")));
    }

    @GetMapping("/cases")
    public ApiResponse<?> cases() {
        return ApiResponse.success(meetupService.adminCases());
    }

    @PostMapping("/cases/{id}/decide")
    public ApiResponse<Map<String, Object>> decide(@PathVariable Long id, @RequestBody Map<String, String> body) {
        return ApiResponse.success(meetupService.decide(id, body.get("decision"), body.get("penaltyType"), body.get("reason")));
    }

    @PostMapping("/cases/{id}/appeal-review")
    public ApiResponse<Map<String, Object>> appeal(@PathVariable Long id, @RequestBody Map<String, String> body) {
        return ApiResponse.success(meetupService.reviewAppeal(id, body.get("result"), body.get("note")));
    }
}
