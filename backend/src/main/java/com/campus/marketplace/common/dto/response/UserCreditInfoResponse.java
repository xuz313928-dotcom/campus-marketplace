package com.campus.marketplace.common.dto.response;

import com.campus.marketplace.common.enums.CreditLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;


/**
 * 用户信用信息响应 DTO
 * 
 * @author BaSui 😎
 * @date 2025-11-11
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserCreditInfoResponse {
    
    private Long userId;
    private String username;
    private String avatar;
    
    // 当前衰减信用分；交易资历、评价星级分别展示。
    private Integer creditScore;
    private Double bayesianScore;
    private java.time.LocalDateTime asOf;
    private Double positiveEvidence;
    private Double negativeEvidence;
    private Double evidenceAmount;
    private Boolean insufficientEvidence;
    private Integer halfLifeDays;
    private String algorithmVersion;
    private String calibrationStatus;
    private CreditLevel creditLevel;
    
    // 信用评分明细
    private Long orderCount;
    private Double positiveRate;
    private Integer avgResponseTime;
    
    // 信用等级进度
    private CreditLevelInfo currentLevelInfo;
    private CreditLevelInfo nextLevelInfo;
    private Double progressToNextLevel;
    private String ruleText;
    private Integer fulfillmentPoints;
    private Integer penaltyPoints;
    private CreditGrowth growth;

    /** Records and account verification explain the score; verification itself awards no points. */
    @Data @Builder @NoArgsConstructor @AllArgsConstructor
    public static class CreditGrowth {
        private Double minimumEvidence;
        private Integer referenceProgress;
        private String recordStatus;
        private Boolean emailVerified;
        private Boolean phoneVerified;
        private Long observationDays;
    }
    
    /**
     * 信用等级信息
     */
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreditLevelInfo {
        private String level;
        private String name;
        private String color;
        private Integer minOrders;
        private Integer maxOrders;
    }
}
