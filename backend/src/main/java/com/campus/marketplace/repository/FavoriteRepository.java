package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.Favorite;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

/**
 * 收藏 Repository
 * 
 * @author BaSui
 * @date 2025-10-27
 */
@Repository
public interface FavoriteRepository extends JpaRepository<Favorite, Long> {

    /**
     * 查询用户是否已收藏物品
     */
    boolean existsByUserIdAndGoodsId(Long userId, Long goodsId);

    /**
     * 查询用户对物品的收藏记录
     */
    Optional<Favorite> findByUserIdAndGoodsId(Long userId, Long goodsId);

    /**
     * 查询用户的收藏列表（包含物品信息）
     */
    // 收藏按当前校区和商品可见状态实时读取；JOIN 排除已经删除的商品。
    @Query(value = "SELECT f FROM Favorite f JOIN FETCH f.goods g JOIN g.seller seller WHERE f.userId = :userId " +
            "AND seller.deletedAt IS NULL AND seller.status = com.campus.marketplace.common.enums.UserStatus.ACTIVE AND g.status IN :statuses AND (:crossCampus = true OR g.campusId = :campusId)",
            countQuery = "SELECT COUNT(f) FROM Favorite f JOIN f.goods g JOIN g.seller seller WHERE f.userId = :userId " +
            "AND seller.deletedAt IS NULL AND seller.status = com.campus.marketplace.common.enums.UserStatus.ACTIVE AND g.status IN :statuses AND (:crossCampus = true OR g.campusId = :campusId)")
    Page<Favorite> findVisibleByUserIdWithGoods(@Param("userId") Long userId,
            @Param("campusId") Long campusId, @Param("crossCampus") boolean crossCampus,
            @Param("statuses") java.util.Collection<com.campus.marketplace.common.enums.GoodsStatus> statuses,
            Pageable pageable);

    /**
     * 统计用户收藏数量
     */
    long countByUserId(Long userId);

    /**
     * 统计物品被收藏数量
     */
    long countByGoodsId(Long goodsId);

    /**
     * 获取用户收藏最多的分类（按次数降序）
     * 返回 Object[]{categoryId(Long), count(Long)}
     */
    @Query("select f.goods.categoryId as categoryId, count(f.id) as cnt " +
            "from Favorite f where f.userId = :userId and f.goods.categoryId is not null " +
            "group by f.goods.categoryId order by cnt desc")
    java.util.List<Object[]> findTopCategoryIdsByUserFavorites(@Param("userId") Long userId);
}
