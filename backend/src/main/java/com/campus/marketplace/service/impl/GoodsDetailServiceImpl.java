package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.*;
import com.campus.marketplace.common.dto.response.GoodsResponse;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.Review;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.entity.ViewLog;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.GoodsDetailService;
import com.campus.marketplace.service.ReviewStatisticsService;
import com.campus.marketplace.service.CreditService;
import com.campus.marketplace.service.OnlineStatusService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.stream.Collectors;

/**
 * 商品详情服务实现类
 * 
 * @author BaSui
 * @date 2025-11-03
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GoodsDetailServiceImpl implements GoodsDetailService {

    private final GoodsRepository goodsRepository;
    private final UserRepository userRepository;
    private final FavoriteRepository favoriteRepository;
    private final ViewLogRepository viewLogRepository;
    private final ReviewRepository reviewRepository;
    private final OrderRepository orderRepository;
    private final com.campus.marketplace.service.GoodsPublicReviewService publicReviews;
    
    @org.springframework.context.annotation.Lazy
    private ReviewStatisticsService reviewStatisticsService;
    
    @org.springframework.context.annotation.Lazy
    private CreditService creditService;
    
    @org.springframework.context.annotation.Lazy
    private OnlineStatusService onlineStatusService;

    @org.springframework.beans.factory.annotation.Autowired
    public void setReviewStatisticsService(@org.springframework.context.annotation.Lazy ReviewStatisticsService reviewStatisticsService) {
        this.reviewStatisticsService = reviewStatisticsService;
    }

    @org.springframework.beans.factory.annotation.Autowired
    public void setCreditService(@org.springframework.context.annotation.Lazy CreditService creditService) {
        this.creditService = creditService;
    }

    @org.springframework.beans.factory.annotation.Autowired
    public void setOnlineStatusService(@org.springframework.context.annotation.Lazy OnlineStatusService onlineStatusService) {
        this.onlineStatusService = onlineStatusService;
    }

    @Override
    // 详情聚合读取懒加载关联，并在同一请求写入浏览记录，必须由入口开启读写事务。
    @Transactional(rollbackFor = Exception.class)
    public GoodsDetailDTO getGoodsDetail(Long goodsId, Long userId) {
        log.info("获取商品详情: goodsId={}, userId={}", goodsId, userId);

        // 1. 获取商品基本信息
        Goods goods = goodsRepository.findById(goodsId)
            .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "商品不存在"));

        com.campus.marketplace.service.GoodsDetailAccess.requireVisible(goods, userRepository, orderRepository);

        GoodsResponse goodsResponse = convertToResponse(goods);

        // 2. 获取卖家信息
        SellerInfoDTO sellerInfo = getSellerInfo(goods.getSellerId());

        // 3. 获取相似商品推荐
        List<GoodsResponse> similarGoods = getSimilarGoods(goodsId, 10);

        // 4. 获取评价统计
        ReviewStatisticsDTO reviewStatistics = reviewStatisticsService != null 
            ? reviewStatisticsService.getSellerReviewStatistics(goods.getSellerId())
            : null;

        // 5. 获取最新评价（前3条）
        List<Review> recentReviews = getRecentReviews(goodsId, 3);

        // 6. 判断是否已收藏
        Boolean isFavorited = false;
        if (userId != null) {
            isFavorited = favoriteRepository.existsByUserIdAndGoodsId(userId, goodsId);
        }

        // 7. 获取浏览次数
        Long viewCount = viewLogRepository.countByGoodsId(goodsId);

        // 8. 记录浏览行为
        if (userId != null) {
            recordView(goodsId, userId, "detail");
        }

        return GoodsDetailDTO.builder()
            .goods(goodsResponse)
            .seller(sellerInfo)
            .similarGoods(similarGoods)
            .reviewStatistics(reviewStatistics)
            .recentReviews(recentReviews)
            .isFavorited(isFavorited)
            .viewCount(viewCount)
            .build();
    }

    @Override
    @Transactional(readOnly = true)
    public List<GoodsResponse> getSimilarGoods(Long goodsId, int limit) {
        if (goodsId == null || goodsId <= 0 || limit < 1 || limit > 20) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "商品ID需为正数，推荐数量为1至20条");
        }
        Goods goods = goodsRepository.findById(goodsId)
                .filter(item -> !item.isDeleted())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "商品不存在"));
        // Missing campus, category or price cannot justify a same-category recommendation.
        if (goods.getCampusId() == null || goods.getCategoryId() == null || goods.getPrice() == null || goods.getPrice().signum() < 0) return List.of();
        if (com.campus.marketplace.common.utils.SecurityUtil.isAuthenticated()
                && !com.campus.marketplace.common.utils.SecurityUtil.hasAuthority(com.campus.marketplace.common.security.PermissionCodes.SYSTEM_CAMPUS_CROSS)) {
            User current = userRepository.findByUsername(com.campus.marketplace.common.utils.SecurityUtil.getCurrentUsername())
                    .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
            if (current.getCampusId() == null) return List.of();
            if (!goods.getCampusId().equals(current.getCampusId())) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "跨校区访问被禁止");
            }
        }
        return goodsRepository.findSimilarAvailableGoods(goodsId, goods.getCampusId(), goods.getCategoryId(),
                        goods.getPrice(), PageRequest.of(0, limit)).stream()
                .map(this::convertSimilarToResponse).toList();
    }

    private GoodsResponse convertSimilarToResponse(Goods goods) {
        GoodsResponse response = convertToResponse(goods);
        response.setCategoryName(goods.getCategory() == null ? null : goods.getCategory().getName());
        response.setSellerUsername(goods.getSeller() == null ? null : goods.getSeller().getUsername());
        response.setSellerAvatar(goods.getSeller() == null ? null : goods.getSeller().getAvatar());
        response.setOriginalPrice(goods.getOriginalPrice());
        response.setStock(goods.getStock());
        response.setSoldCount(goods.getSoldCount());
        return response;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void recordView(Long goodsId, Long userId, String sourcePage) {
        log.debug("记录商品浏览: goodsId={}, userId={}, sourcePage={}", goodsId, userId, sourcePage);

        Goods viewed = goodsRepository.findById(goodsId)
                .orElseThrow(() -> new BusinessException(ErrorCode.GOODS_NOT_FOUND));
        com.campus.marketplace.service.GoodsDetailAccess.requireVisible(viewed, userRepository, orderRepository);

        // 检查最近是否已浏览过（5分钟内不重复记录）
        ViewLog recentView = viewLogRepository.findFirstByUserIdAndGoodsIdOrderByCreatedAtDesc(userId, goodsId);
        if (recentView != null) {
            long minutesSinceLastView = java.time.Duration.between(
                recentView.getCreatedAt(),
                java.time.LocalDateTime.now()
            ).toMinutes();

            if (minutesSinceLastView < 5) {
                log.debug("5分钟内已浏览过，跳过记录");
                return;
            }
        }

        // 创建浏览记录
        ViewLog viewLog = ViewLog.builder()
            .userId(userId)
            .goodsId(goodsId)
            .sourcePage(sourcePage)
            .build();

        viewLogRepository.save(viewLog);

        // 更新商品浏览量
        Goods goods = goodsRepository.findById(goodsId).orElse(null);
        if (goods != null) {
            goods.setViewCount(goods.getViewCount() + 1);
            goodsRepository.save(goods);
        }
    }

    @Override
    @Transactional(readOnly = true)
    public List<GoodsResponse> getUserViewHistory(Long userId, int limit) {
        if (userId == null || userId <= 0 || limit < 1 || limit > 50) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "浏览足迹最多查询50件商品");
        }
        User viewer = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
        if (viewer.getCampusId() == null) return List.of();
        // 先过滤访问范围再排序限量，未通过审核或其它校区商品不暴露给非卖家。
        List<Long> goodsIds = viewLogRepository.findRecentViewedGoodsIds(userId, viewer.getCampusId(),
                List.of(com.campus.marketplace.common.enums.GoodsStatus.APPROVED,
                        com.campus.marketplace.common.enums.GoodsStatus.SOLD), PageRequest.of(0, limit));
        return goodsIds.stream().map(goodsRepository::findById).flatMap(java.util.Optional::stream)
                .filter(goods -> !goods.isDeleted() && viewer.getCampusId().equals(goods.getCampusId()))
                .map(this::convertSimilarToResponse).toList();
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void clearUserViewHistory(Long userId) {
        log.info("清空用户浏览历史: userId={}", userId);
        viewLogRepository.deleteByUserId(userId);
    }

    /**
     * 获取卖家信息
     */
    private SellerInfoDTO getSellerInfo(Long sellerId) {
        User seller = userRepository.findById(sellerId)
            .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 统计卖家商品数量
        long totalGoodsCount = goodsRepository.countBySellerId(sellerId);

        // 获取信用等级
        String creditLevel = creditService.getCreditLevelDescription(sellerId);

        // 检查在线状态
        boolean isOnline = onlineStatusService.isUserOnline(sellerId);

        // 计算平均响应时间
        Integer avgResponseTime = creditService.calculateAvgResponseTime(sellerId);

        // 计算好评率
        Double positiveRate = reviewStatisticsService.calculatePositiveRate(sellerId);

        return SellerInfoDTO.builder()
            .sellerId(sellerId)
            .username(seller.getUsername())
            .avatar(seller.getAvatar())
            .creditLevel(creditLevel)
            .isOnline(isOnline)
            .avgResponseTime(avgResponseTime)
            .totalGoodsCount(totalGoodsCount)
            .positiveRate(positiveRate)
            .build();
    }



    /**
     * 转换商品实体为响应 DTO
     */
    private GoodsResponse convertToResponse(Goods goods) {
        String coverImage = goods.getImages() != null && goods.getImages().length > 0
                ? goods.getImages()[0]
                : null;

        return GoodsResponse.builder()
            .id(goods.getId())
            .title(goods.getTitle())
            .description(goods.getDescription())
            .price(goods.getPrice())
            .categoryId(goods.getCategoryId())
            .sellerId(goods.getSellerId())
            .status(goods.getStatus())
            .viewCount(goods.getViewCount())
            .favoriteCount(goods.getFavoriteCount())
            .coverImage(coverImage)
            .images(goods.getImages())  // ✅ 新增：所有图片（支持轮播）
            .createdAt(goods.getCreatedAt())
            .build();
    }

    /**
     * 获取商品的最新评价
     */
    private List<Review> getRecentReviews(Long goodsId, int limit) {
        return publicReviews.recentOnline(goodsId, limit);
    }
}