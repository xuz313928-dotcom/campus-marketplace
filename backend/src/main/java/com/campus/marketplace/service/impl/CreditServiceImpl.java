package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.response.CreditHistoryResponse;
import com.campus.marketplace.common.dto.response.UserCreditInfoResponse;
import com.campus.marketplace.common.dto.response.UserCreditInfoResponse.CreditLevelInfo;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.CreditLevel;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.CreditService;
import com.campus.marketplace.service.ReviewStatisticsService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import com.campus.marketplace.common.entity.CreditAccount;
import com.campus.marketplace.common.entity.CreditEvent;
import com.campus.marketplace.repository.CreditAccountRepository;
import com.campus.marketplace.repository.CreditEventRepository;
import com.campus.marketplace.service.meetup.CreditLedgerService;

import java.util.Collections;

/**
 * 信用服务实现类
 * 
 * @author BaSui
 * @date 2025-11-03
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CreditServiceImpl implements CreditService {

    private final com.campus.marketplace.service.algorithm.BayesianCreditService bayesianCredit;
    private final OrderRepository orderRepository;
    private final ReviewStatisticsService reviewStatisticsService;
    private final UserRepository userRepository;
    private final CreditAccountRepository creditAccountRepository;
    private final CreditEventRepository creditEventRepository;
    private final CreditLedgerService creditLedgerService;
    private final com.campus.marketplace.repository.MeetupReservationRepository meetupReservations;
    private final com.campus.marketplace.repository.MeetupReviewRepository meetupReviews;
    private final com.campus.marketplace.repository.ReviewRepository reviews;
    private final com.campus.marketplace.service.meetup.CreditPolicy creditPolicy;

    @Override
    public CreditLevel calculateCreditLevel(Long userId) {
        log.info("计算用户信用等级: userId={}", userId);

        // 统计已完成的订单数量
        long completedOrders = orderRepository.countCompletedTrades(userId) + meetupReservations.countCompletedTrades(userId);

        // 计算好评率
        Double positiveRate = combinedPositiveRate(userId);

        // 根据订单数量和好评率计算信用等级
        return CreditLevel.fromOrderCount(completedOrders); // 交易资历与星级、贝叶斯信用分分别展示。
    }

    @Override
    public String getCreditLevelDescription(Long userId) {
        CreditLevel level = calculateCreditLevel(userId);
        return level.getDescription();
    }

    @Override
    public Integer calculateAvgResponseTime(Long sellerId) {
        log.debug("平均响应时间计算功能需要聊天系统支持，当前返回 null");
        // 需要聊天系统支持：查询卖家的聊天记录，计算首次回复时间的平均值
        // 当聊天系统实现后，可以通过 ChatMessageRepository 查询并计算
        return null;
    }

    @Override
    public UserCreditInfoResponse getMyCredit(Long userId) {
        log.info("获取用户信用信息: userId={}", userId);
        return buildCreditInfo(userId);
    }

    @Override
    public UserCreditInfoResponse getUserCredit(Long userId) {
        log.info("查询指定用户信用信息: userId={}", userId);
        return buildCreditInfo(userId);
    }

    @Override
    public Page<CreditHistoryResponse> getCreditHistory(Long userId, int page, int size) {
        log.info("获取信用历史: userId={}, page={}, size={}", userId, page, size);
        
        Pageable pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 50));
        Page<CreditEvent> events = creditEventRepository.findByUserIdOrderByIdDesc(userId, pageable);
        return events.map(event -> CreditHistoryResponse.builder()
                .id(event.getId())
                .changeType(event.getEventType())
                .changeValue(event.getActualDelta())
                .reason(event.getReason())
                .createdAt(event.getCreatedAt())
                .scoreBefore(event.getScoreBefore())
                .scoreAfter(event.getScoreAfter())
                .ruleVersion(event.getRuleVersion())
                .orderId(event.getOrderId())
                .reservationId("ONLINE".equals(event.getSourceType())?null:event.getOrderId())
                .sourceType(event.getSourceType()==null?"MEETUP":event.getSourceType())
                .caseId(event.getCaseId()).reversed(event.isReversed())
                .reversesEventId(event.getReversesEventId()).relatedEventId(event.getRelatedEventId())
                .creditStatus(event.isReversed()?"REVERSED":"POSTED")
                .build());
    }

    /**
     * 构建信用信息响应
     */
    private UserCreditInfoResponse buildCreditInfo(Long userId) {
        // 查询用户基本信息
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 计算信用等级
        CreditLevel creditLevel = calculateCreditLevel(userId);
        
        // 统计订单数量
        long orderCount = orderRepository.countCompletedTrades(userId) + meetupReservations.countCompletedTrades(userId);
        
        // 计算好评率
        Double positiveRate = combinedPositiveRate(userId);
        // 没有公开评价时保持null，不能把缺失样本表述成0%好评。
        
        // 计算平均响应时间
        Integer avgResponseTime = calculateAvgResponseTime(userId);
        // 未采集响应耗时，保持null而不是伪装成0分钟。

        // 构建当前等级信息
        CreditLevelInfo currentLevelInfo = buildLevelInfo(creditLevel);
        
        // 构建下一等级信息
        CreditLevel nextLevel = getNextLevel(creditLevel);
        CreditLevelInfo nextLevelInfo = nextLevel != null ? buildLevelInfo(nextLevel) : null;
        
        // 计算到下一等级的进度（基于订单数量）
        Double progressToNextLevel = calculateProgress(orderCount, creditLevel, nextLevel);

        var projection=bayesianCredit.score(userId);
        double minimumEvidence=bayesianCredit.minimumEvidence();
        return UserCreditInfoResponse.builder()
                .userId(userId)
                .username(user.getUsername())
                .avatar(user.getAvatar())
                .creditScore(projection.rounded())
                .bayesianScore(projection.score()).positiveEvidence(projection.positiveEvidence()).negativeEvidence(projection.negativeEvidence())
                .evidenceAmount(projection.evidenceAmount()).insufficientEvidence(projection.insufficientEvidence()).halfLifeDays(projection.halfLifeDays())
                .asOf(creditPolicy.now()).algorithmVersion(CreditLedgerService.RULE_VERSION).calibrationStatus("初始候选参数，尚待真实时间划分验证")
                .ruleText(creditPolicy.ruleText())
                .growth(UserCreditInfoResponse.CreditGrowth.builder()
                        .minimumEvidence(minimumEvidence)
                        .referenceProgress((int)Math.floor(100*Math.min(1,Math.max(0,projection.evidenceAmount())/minimumEvidence)))
                        .recordStatus(projection.insufficientEvidence()?"LIMITED":"REFERENCE")
                        .emailVerified(Boolean.TRUE.equals(user.getEmailVerified()))
                        .phoneVerified(Boolean.TRUE.equals(user.getPhoneVerified()))
                        .observationDays(creditPolicy.getObservationPeriod().toDays()).build())
                .fulfillmentPoints(projection.positiveRecords())
                .penaltyPoints(projection.negativeRecords())
                .creditLevel(creditLevel)
                .orderCount(orderCount)
                .positiveRate(positiveRate)
                .avgResponseTime(avgResponseTime)
                .currentLevelInfo(currentLevelInfo)
                .nextLevelInfo(nextLevelInfo)
                .progressToNextLevel(progressToNextLevel)
                .build();
    }

    /**
     * 构建等级信息
     */
    private Double combinedPositiveRate(Long userId) {
        var online=reviews.findPublicIncoming(userId,creditPolicy.now().minus(creditPolicy.getReviewPeriod()));
        var offline=meetupReviews.findPublicReviews(userId,creditPolicy.now().minus(creditPolicy.getReviewPeriod()));
        long total=online.size()+offline.size();
        long positive=online.stream().filter(r->r.getRating()>=4).count()+offline.stream().filter(r->r.getStars()>=4).count();
        return total==0?null:(double)positive/total;
    }

    private CreditLevelInfo buildLevelInfo(CreditLevel level) {
        return CreditLevelInfo.builder()
                .level(level.name())
                .name(level.getDescription())
                .color(getLevelColor(level))
                .minOrders(level.getMinOrders())
                .maxOrders(level.getMaxOrders())
                .build();
    }

    /**
     * 获取等级颜色
     */
    private String getLevelColor(CreditLevel level) {
        switch (level) {
            case NEWBIE: return "#95a5a6";
            case BRONZE: return "#cd7f32";
            case SILVER: return "#c0c0c0";
            case GOLD: return "#ffd700";
            case DIAMOND: return "#b9f2ff";
            default: return "#95a5a6";
        }
    }

    /**
     * 获取下一等级
     */
    private CreditLevel getNextLevel(CreditLevel current) {
        CreditLevel[] levels = CreditLevel.values();
        for (int i = 0; i < levels.length - 1; i++) {
            if (levels[i] == current) {
                return levels[i + 1];
            }
        }
        return null; // 已是最高等级
    }

    /**
     * 计算到下一等级的进度
     */
    private Double calculateProgress(long currentOrders, CreditLevel current, CreditLevel next) {
        if (next == null) {
            return 1.0; // 已是最高等级
        }
        
        int currentMin = current.getMinOrders();
        int nextMin = next.getMinOrders();
        
        if (nextMin <= currentMin) {
            return 1.0;
        }
        
        double progress = (double) (currentOrders - currentMin) / (nextMin - currentMin);
        return Math.min(Math.max(progress, 0.0), 1.0);
    }
}
