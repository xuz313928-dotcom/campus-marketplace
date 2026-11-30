package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.ReviewStatisticsDTO;
import com.campus.marketplace.service.GoodsPublicReviewService;
import com.campus.marketplace.service.ReviewStatisticsService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Legacy statistics retain their shape, while sharing the public review visibility rules. */
@Service
@RequiredArgsConstructor
public class ReviewStatisticsServiceImpl implements ReviewStatisticsService {
    private final GoodsPublicReviewService publicReviews;
    @Override public ReviewStatisticsDTO getGoodsReviewStatistics(Long goodsId) { return publicReviews.goodsStatistics(goodsId); }
    @Override public ReviewStatisticsDTO getSellerReviewStatistics(Long sellerId) { return publicReviews.sellerStatistics(sellerId); }
    @Override public Double calculatePositiveRate(Long sellerId) { return getSellerReviewStatistics(sellerId).getPositiveRate(); }
    @Override public Double[] calculateAverageScores(Long sellerId) {
        ReviewStatisticsDTO stats=getSellerReviewStatistics(sellerId);
        return new Double[]{stats.getQualityScore(),stats.getServiceScore(),stats.getLogisticsScore()};
    }
}