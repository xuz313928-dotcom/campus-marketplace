package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.request.CreateReviewRequest;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.Review;
import com.campus.marketplace.common.enums.ReviewStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.ReviewRepository;
import com.campus.marketplace.service.ReviewService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 评价服务实现
 *
 * @author BaSui 😎
 * @since 2025-11-08
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ReviewServiceImpl implements ReviewService {

    private final ReviewRepository reviewRepository;
    private final OrderRepository orderRepository;
    private final com.campus.marketplace.service.meetup.CreditPolicy creditPolicy;
    private com.campus.marketplace.service.GoodsPublicReviewService publicReviews;
    @org.springframework.beans.factory.annotation.Autowired
    public void setPublicReviews(com.campus.marketplace.service.GoodsPublicReviewService publicReviews) { this.publicReviews=publicReviews; }

    @Override
    @Transactional
    public Long createReview(CreateReviewRequest request, Long buyerId) {
        Order order = orderRepository.lockById(request.orderId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "订单不存在"));

        if(!buyerId.equals(order.getBuyerId()) && !buyerId.equals(order.getSellerId())) throw new BusinessException(ErrorCode.PERMISSION_DENIED,"只能评价自己参与的交易");
        if(order.getStatus()!=com.campus.marketplace.common.enums.OrderStatus.COMPLETED && order.getStatus()!=com.campus.marketplace.common.enums.OrderStatus.REVIEWED) throw new BusinessException(ErrorCode.INVALID_OPERATION,"交易完成后才可评价");
        java.time.LocalDateTime completed=order.getCompletedAt()==null?order.getUpdatedAt():order.getCompletedAt();
        if(completed==null || completed.plus(creditPolicy.getReviewPeriod()).isBefore(creditPolicy.now())) throw new BusinessException(ErrorCode.INVALID_OPERATION,"评价窗口已结束");
        if(request.rating()==null || request.rating()<1 || request.rating()>5 || request.content()==null || request.content().isBlank() || request.content().length()>500) throw new BusinessException(ErrorCode.INVALID_PARAM,"请填写1至5星和500字以内评价内容");
        for(Integer dimension:new Integer[]{request.qualityScore(),request.serviceScore(),request.deliveryScore()}) if(dimension!=null && (dimension<1||dimension>5)) throw new BusinessException(ErrorCode.INVALID_PARAM,"分项评分需在1至5星之间");
        if (reviewRepository.hasReviewed(request.orderId(),buyerId)) {
            throw new BusinessException(ErrorCode.INVALID_OPERATION, "该订单已评价");
        }

        Review review = Review.builder()
                .orderId(request.orderId())
                .buyerId(order.getBuyerId())
                .reviewerId(buyerId)
                .revieweeId(buyerId.equals(order.getBuyerId())?order.getSellerId():order.getBuyerId())
                .reviewerRole(buyerId.equals(order.getBuyerId())?"BUYER":"SELLER")
                .sellerId(order.getSellerId())
                .rating(request.rating())
                .content(request.content())
                .qualityScore(request.qualityScore() != null ? request.qualityScore() : request.rating())
                .serviceScore(request.serviceScore() != null ? request.serviceScore() : request.rating())
                .deliveryScore(request.deliveryScore() != null ? request.deliveryScore() : request.rating())
                .isAnonymous(request.isAnonymous() != null ? request.isAnonymous() : false)
                .status(ReviewStatus.NORMAL)
                .build();

        review = reviewRepository.save(review);
        log.info("创建评价成功：reviewId={}, orderId={}", review.getId(), request.orderId());
        return review.getId();
    }

    @Override
    public Page<Review> getMyReviews(Long userId, int page, int size) {
        PageRequest pageRequest = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
        return reviewRepository.findAuthored(userId,pageRequest);
    }

    @Override
    public Page<Review> getGoodsReviews(Long goodsId,int page,int size,Integer rating,String sortBy,Boolean hasImages,String group) {
        return publicReviews.legacyGoodsReviews(goodsId,page,size,rating,sortBy,hasImages,group);
    }
    @Override
    @Transactional(readOnly=true)
    public java.util.List<Review> getOrderReviews(Long orderId,Long viewerId) {
        Order order=orderRepository.findById(orderId).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"订单不存在"));
        var rows=reviewRepository.findAllByOrderIdOrderByIdAsc(orderId);
        java.time.LocalDateTime completed=order.getCompletedAt()==null?order.getUpdatedAt():order.getCompletedAt();
        boolean visible=rows.size()>=2 || (completed!=null && !completed.plus(creditPolicy.getReviewPeriod()).isAfter(creditPolicy.now()));
        return rows.stream().filter(r->visible || r.authorId().equals(viewerId) || com.campus.marketplace.common.utils.SecurityUtil.hasRole("ADMIN"))
            .filter(r->r.getStatus()!=ReviewStatus.HIDDEN || r.authorId().equals(viewerId) || com.campus.marketplace.common.utils.SecurityUtil.hasRole("ADMIN")).toList();
    }

    @Override
    @Transactional
    public void deleteReview(Long reviewId, Long userId) {
        Review review = reviewRepository.findById(reviewId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "评价不存在"));

        if (!review.authorId().equals(userId)) {
            throw new BusinessException(ErrorCode.PERMISSION_DENIED, "无权删除该评价");
        }

        // 保留原记录防止删除重评，同时保留审核追溯。
        review.setStatus(ReviewStatus.HIDDEN);
        reviewRepository.save(review);
        log.info("删除评价成功：reviewId={}", reviewId);
    }

    @Override
    public Page<Review> getPendingReviews(int page, int size) {
        PageRequest pageRequest = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
        return reviewRepository.findByStatus(ReviewStatus.REPORTED, pageRequest);
    }

    @Override
    @Transactional
    public void auditReview(Long reviewId, boolean approved, String reason) {
        Review review = reviewRepository.findById(reviewId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "评价不存在"));

        review.setStatus(approved ? ReviewStatus.NORMAL : ReviewStatus.HIDDEN);
        reviewRepository.save(review);
        log.info("审核评价成功：reviewId={}, approved={}, reason={}", reviewId, approved, reason);
    }
}
