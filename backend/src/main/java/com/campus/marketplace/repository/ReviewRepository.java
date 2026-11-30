package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.Review;
import com.campus.marketplace.common.enums.ReviewStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

/**
 * 评价数据访问接口
 * 
 * @author BaSui
 * @date 2025-10-27
 */
@Repository
public interface ReviewRepository extends JpaRepository<Review, Long>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<Review> {

    /**
     * 根据订单ID查询评价
     */
    Optional<Review> findFirstByOrderIdOrderByIdAsc(Long orderId);
    default Optional<Review> findByOrderId(Long orderId) { return findFirstByOrderIdOrderByIdAsc(orderId); }
    java.util.List<Review> findAllByOrderIdOrderByIdAsc(Long orderId);
    @org.springframework.data.jpa.repository.Query("select count(r)>0 from Review r where r.orderId=:id and coalesce(r.reviewerId,r.buyerId)=:userId")
    boolean hasReviewed(@org.springframework.data.repository.query.Param("id") Long orderId,@org.springframework.data.repository.query.Param("userId") Long userId);
    @org.springframework.data.jpa.repository.Query("select r from Review r where coalesce(r.reviewerId,r.buyerId)=:userId")
    Page<Review> findAuthored(@org.springframework.data.repository.query.Param("userId") Long userId,Pageable pageable);
    @org.springframework.data.jpa.repository.Query("select r from Review r join Order o on o.id=r.orderId where coalesce(r.revieweeId,r.sellerId)=:userId and r.status='NORMAL' and ((select count(v) from Review v where v.orderId=r.orderId)>=2 or coalesce(o.completedAt,o.updatedAt)<=:cutoff)")
    java.util.List<Review> findPublicIncoming(@org.springframework.data.repository.query.Param("userId") Long userId,@org.springframework.data.repository.query.Param("cutoff") java.time.LocalDateTime cutoff);
    @org.springframework.data.jpa.repository.Query("select r from Review r join Order o on o.id=r.orderId where o.goodsId=:goodsId and r.status='NORMAL' and r.rating between :min and :max and (coalesce(r.reviewerId,r.buyerId)=:viewerId or (select count(v) from Review v where v.orderId=r.orderId)>=2 or coalesce(o.completedAt,o.updatedAt)<=:cutoff) and (:images=false or exists(select m.id from ReviewMedia m where m.reviewId=r.id and m.mediaType=com.campus.marketplace.common.enums.MediaType.IMAGE))")
    Page<Review> findVisibleGoodsReviews(@org.springframework.data.repository.query.Param("goodsId") Long goodsId,@org.springframework.data.repository.query.Param("viewerId") Long viewerId,@org.springframework.data.repository.query.Param("cutoff") java.time.LocalDateTime cutoff,@org.springframework.data.repository.query.Param("min") int min,@org.springframework.data.repository.query.Param("max") int max,@org.springframework.data.repository.query.Param("images") boolean images,Pageable pageable);

    /**
     * 检查订单是否已评价
     */
    boolean existsByOrderId(Long orderId);

    /**
     * 根据卖家ID查询所有评价
     */
    @org.springframework.data.jpa.repository.Query("select r from Review r where coalesce(r.revieweeId,r.sellerId)=:sellerId")
    java.util.List<Review> findBySellerId(@org.springframework.data.repository.query.Param("sellerId") Long sellerId);

    /**
     * 根据订单ID列表查询评价
     */
    java.util.List<Review> findByOrderIdIn(java.util.List<Long> orderIds);

    /**
     * 根据状态查询评价（分页）
     */
    Page<Review> findByStatus(ReviewStatus status, Pageable pageable);

    /**
     * 计算卖家的平均评分（前端需要）
     * @param sellerId 卖家ID
     * @return 平均评分（0-5分），如果没有评价则返回null
     */
    @org.springframework.data.jpa.repository.Query("SELECT AVG(r.rating) FROM Review r WHERE r.sellerId = :sellerId AND r.status = 'NORMAL'")
    Double getAverageRatingBySellerId(@org.springframework.data.repository.query.Param("sellerId") Long sellerId);
    
    /**
     * 根据商品ID和状态查询评价（分页）
     * 通过子查询关联订单表获取商品ID
     */
    @org.springframework.data.jpa.repository.Query("SELECT r FROM Review r WHERE r.orderId IN (SELECT o.id FROM Order o WHERE o.goodsId = :goodsId) AND r.status = :status")
    Page<Review> findByOrderGoodsIdAndStatus(
        @org.springframework.data.repository.query.Param("goodsId") Long goodsId,
        @org.springframework.data.repository.query.Param("status") ReviewStatus status,
        Pageable pageable
    );
    
    /**
     * 根据商品ID、评分和状态查询评价（分页）
     * 通过子查询关联订单表获取商品ID
     */
    @org.springframework.data.jpa.repository.Query("SELECT r FROM Review r WHERE r.orderId IN (SELECT o.id FROM Order o WHERE o.goodsId = :goodsId) AND r.rating = :rating AND r.status = :status")
    Page<Review> findByOrderGoodsIdAndRatingAndStatus(
        @org.springframework.data.repository.query.Param("goodsId") Long goodsId,
        @org.springframework.data.repository.query.Param("rating") Integer rating,
        @org.springframework.data.repository.query.Param("status") ReviewStatus status,
        Pageable pageable
    );

    /**
     * 根据商品ID、评分区间和状态查询评价（分页）
     */
    @org.springframework.data.jpa.repository.Query("""
        SELECT r FROM Review r
        WHERE r.orderId IN (SELECT o.id FROM Order o WHERE o.goodsId = :goodsId)
          AND r.rating BETWEEN :minRating AND :maxRating
          AND r.status = :status
        """)
    Page<Review> findByOrderGoodsIdAndRatingBetweenAndStatus(
        @org.springframework.data.repository.query.Param("goodsId") Long goodsId,
        @org.springframework.data.repository.query.Param("minRating") Integer minRating,
        @org.springframework.data.repository.query.Param("maxRating") Integer maxRating,
        @org.springframework.data.repository.query.Param("status") ReviewStatus status,
        Pageable pageable
    );

    /**
     * 只看有图：根据商品ID和状态查询“包含图片”的评价（分页）
     */
    @org.springframework.data.jpa.repository.Query("""
        SELECT r FROM Review r
        WHERE r.orderId IN (SELECT o.id FROM Order o WHERE o.goodsId = :goodsId)
          AND r.status = :status
          AND EXISTS (
              SELECT 1 FROM ReviewMedia m
              WHERE m.reviewId = r.id AND m.mediaType = com.campus.marketplace.common.enums.MediaType.IMAGE
          )
        """)
    Page<Review> findHasImageByOrderGoodsIdAndStatus(
        @org.springframework.data.repository.query.Param("goodsId") Long goodsId,
        @org.springframework.data.repository.query.Param("status") ReviewStatus status,
        Pageable pageable
    );
}
