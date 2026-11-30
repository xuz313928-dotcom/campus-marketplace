package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.ViewLog;
import com.campus.marketplace.common.enums.GoodsStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 浏览足迹数据访问接口
 * 
 * @author BaSui
 * @date 2025-11-03
 */
@Repository
public interface ViewLogRepository extends JpaRepository<ViewLog, Long> {
    @Query("SELECT v FROM ViewLog v JOIN v.goods g WHERE g.sellerId = :sellerId "
            + "AND v.deleted = false AND v.createdAt >= :start AND v.createdAt < :end")
    List<ViewLog> findMerchantViews(@Param("sellerId") Long sellerId,
            @Param("start") LocalDateTime start, @Param("end") LocalDateTime end);

    @Query("SELECT DISTINCT v.userId FROM ViewLog v JOIN v.goods g WHERE g.sellerId = :sellerId "
            + "AND v.deleted = false AND v.createdAt < :start")
    List<Long> findPreviousVisitors(@Param("sellerId") Long sellerId, @Param("start") LocalDateTime start);


    /**
     * 根据用户ID查询浏览历史（按时间倒序）
     */
    List<ViewLog> findByUserIdOrderByCreatedAtDesc(Long userId, Pageable pageable);

    /**
     * 根据用户ID和商品ID查询最近的浏览记录
     */
    ViewLog findFirstByUserIdAndGoodsIdOrderByCreatedAtDesc(Long userId, Long goodsId);

    /**
     * 删除用户的所有浏览历史
     */
    void deleteByUserId(Long userId);

    /**
     * 删除指定时间之前的浏览记录
     */
    void deleteByCreatedAtBefore(LocalDateTime dateTime);

    /**
     * 统计商品的浏览次数
     */
    long countByGoodsId(Long goodsId);

    /**
     * 获取用户最近浏览的商品ID列表（去重）
     */
    @Query("SELECT vl.goodsId FROM ViewLog vl JOIN vl.goods g JOIN g.seller seller "
            + "WHERE vl.userId = :userId AND vl.deleted = false AND g.deleted = false "
            + "AND g.campusId = :campusId AND seller.deletedAt IS NULL "
            + "AND seller.status = com.campus.marketplace.common.enums.UserStatus.ACTIVE "
            + "AND (g.sellerId = :userId OR g.status IN :publicStatuses) "
            + "GROUP BY vl.goodsId ORDER BY MAX(vl.createdAt) DESC, vl.goodsId DESC")
    List<Long> findRecentViewedGoodsIds(@Param("userId") Long userId,
            @Param("campusId") Long campusId, @Param("publicStatuses") List<GoodsStatus> publicStatuses,
            Pageable pageable);
}
