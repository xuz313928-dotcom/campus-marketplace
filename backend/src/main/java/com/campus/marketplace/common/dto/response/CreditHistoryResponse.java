package com.campus.marketplace.common.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 信用历史记录响应 DTO
 * 
 * @author BaSui 😎
 * @date 2025-11-11
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreditHistoryResponse {
    
    private Long id;
    private String changeType;
    private Integer changeValue;
    private String reason;
    private LocalDateTime createdAt;
    private Integer scoreBefore;
    private Integer scoreAfter;
    private String ruleVersion;
    private Long orderId;
    private Long reservationId;
    private String sourceType;
    private String creditStatus;
    private Long caseId;
    private Long reversesEventId;
    private Long relatedEventId;
    private Boolean reversed;
}
