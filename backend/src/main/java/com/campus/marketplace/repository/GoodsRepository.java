package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.enums.GoodsStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import jakarta.persistence.LockModeType;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import com.campus.marketplace.repository.projection.GoodsSearchProjection;

/**
 * 物品 Repository
 * 
 * 提供物品数据访问方法，包含全文搜索和复杂查询
 * 
 * @author BaSui
 * @date 2025-10-25
 */
@Repository
public interface GoodsRepository extends JpaRepository<Goods, Long>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<Goods> {

    @Override
    @EntityGraph(attributePaths = {"seller", "category"})
    Page<Goods> findAll(org.springframework.data.jpa.domain.Specification<Goods> spec, Pageable pageable);

    /**
     * 根据 ID 查询物品（包含卖家和分类信息）
     * 使用 EntityGraph 避免 N+1 查询
     */
    @EntityGraph(attributePaths = {"seller", "category"})
    @Query("SELECT g FROM Goods g WHERE g.id = :id")
    Optional<Goods> findByIdWithDetails(@Param("id") Long id);

    /**
     * 根据状态查询物品（包含卖家信息）
     */
    @Query("SELECT g FROM Goods g JOIN FETCH g.seller WHERE g.status = :status")
    List<Goods> findByStatusWithSeller(@Param("status") GoodsStatus status);

    /**
     * 根据状态分页查询物品（包含卖家、分类、校区信息）
     * 🔧 使用 EntityGraph 避免懒加载异常
     */
    @EntityGraph(attributePaths = {"seller", "category", "campus"})
    Page<Goods> findByStatus(GoodsStatus status, Pageable pageable);

    /**
     * 分页查询物品（支持多条件筛选）
     * 🔧 使用 COALESCE 保证 LIKE 参数为字符串，避免 PostgreSQL 将 NULL 判成 bytea 导致 "~~ bytea" 报错
     */
    @Query("SELECT g FROM Goods g WHERE " +
           "(:status IS NULL OR g.status = :status) AND " +
           "(:categoryId IS NULL OR g.categoryId = :categoryId) AND " +
           "(:minPrice IS NULL OR g.price >= :minPrice) AND " +
           "(:maxPrice IS NULL OR g.price <= :maxPrice) AND " +
           "(COALESCE(:keyword, '') = '' OR g.title LIKE CONCAT('%', COALESCE(:keyword, ''), '%') OR g.description LIKE CONCAT('%', COALESCE(:keyword, ''), '%'))")
    Page<Goods> findByConditions(
            @Param("status") GoodsStatus status,
            @Param("categoryId") Long categoryId,
            @Param("minPrice") BigDecimal minPrice,
            @Param("maxPrice") BigDecimal maxPrice,
            @Param("keyword") String keyword,
            Pageable pageable
    );

    /**
     * 分页查询物品（包含校区过滤）
     * 🔧 使用 COALESCE 保证 LIKE 参数为字符串，避免 PostgreSQL 将 NULL 判成 bytea 导致 "~~ bytea" 报错
     * 🔧 使用 EntityGraph 预加载 seller 和 category 避免 N+1 查询和懒加载异常
     */
    @EntityGraph(attributePaths = {"seller", "category"})
    @Query("SELECT g FROM Goods g WHERE " +
           "(:status IS NULL OR g.status = :status) AND " +
           "(:categoryId IS NULL OR g.categoryId = :categoryId) AND " +
           "(:minPrice IS NULL OR g.price >= :minPrice) AND " +
           "(:maxPrice IS NULL OR g.price <= :maxPrice) AND " +
           "(COALESCE(:keyword, '') = '' OR g.title LIKE CONCAT('%', COALESCE(:keyword, ''), '%') OR g.description LIKE CONCAT('%', COALESCE(:keyword, ''), '%')) AND " +
           "(:campusId IS NULL OR g.campusId = :campusId)")
    Page<Goods> findByConditionsWithCampus(
            @Param("status") GoodsStatus status,
            @Param("categoryId") Long categoryId,
            @Param("minPrice") BigDecimal minPrice,
            @Param("maxPrice") BigDecimal maxPrice,
            @Param("keyword") String keyword,
            @Param("campusId") Long campusId,
            Pageable pageable
    );

    /**
     * 分页查询物品（包含校区过滤和 ID 过滤）
     * 🔧 使用 COALESCE 保证 LIKE 参数为字符串，避免 PostgreSQL 将 NULL 判成 bytea 导致 "~~ bytea" 报错
     * 🔧 使用 EntityGraph 预加载 seller 和 category 避免 N+1 查询和懒加载异常
     */
    @EntityGraph(attributePaths = {"seller", "category"})
    @Query("SELECT g FROM Goods g WHERE " +
           "(:status IS NULL OR g.status = :status) AND " +
           "(:categoryId IS NULL OR g.categoryId = :categoryId) AND " +
           "(:minPrice IS NULL OR g.price >= :minPrice) AND " +
           "(:maxPrice IS NULL OR g.price <= :maxPrice) AND " +
           "(COALESCE(:keyword, '') = '' OR g.title LIKE CONCAT('%', COALESCE(:keyword, ''), '%') OR g.description LIKE CONCAT('%', COALESCE(:keyword, ''), '%')) AND " +
           "(:campusId IS NULL OR g.campusId = :campusId) AND g.id IN (:goodsIds)")
    Page<Goods> findByConditionsWithCampusAndIds(
            @Param("status") GoodsStatus status,
            @Param("categoryId") Long categoryId,
            @Param("minPrice") BigDecimal minPrice,
            @Param("maxPrice") BigDecimal maxPrice,
            @Param("keyword") String keyword,
            @Param("campusId") Long campusId,
            @Param("goodsIds") List<Long> goodsIds,
            Pageable pageable
    );

    /** 参数化标题/描述搜索，兼容 MySQL、PostgreSQL 和测试数据库。 */
    @Query("SELECT g FROM Goods g WHERE g.status = com.campus.marketplace.common.enums.GoodsStatus.APPROVED " +
            "AND g.deleted = false AND (LOWER(g.title) LIKE CONCAT('%', LOWER(COALESCE(:query, '')), '%') " +
            "OR LOWER(COALESCE(g.description, '')) LIKE CONCAT('%', LOWER(COALESCE(:query, '')), '%')) " +
            "ORDER BY g.createdAt DESC, g.id DESC")
    List<Goods> fullTextSearch(@Param("query") String query);

    /** 保留搜索投影契约；返回纯文本摘要，以标题命中优先。 */
    @Query(value = "SELECT g.id as id, g.title as title, " +
            "SUBSTRING(COALESCE(g.description, ''), 1, 180) as snippet, " +
            "CASE WHEN LOWER(g.title) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%') THEN 2.0 ELSE 1.0 END as rank, " +
            "g.campusId as campusId, g.price as price FROM Goods g " +
            "WHERE g.status = com.campus.marketplace.common.enums.GoodsStatus.APPROVED AND g.deleted = false " +
            "AND (LOWER(g.title) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%') " +
            "OR LOWER(COALESCE(g.description, '')) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%')) " +
            "AND (:campusId IS NULL OR g.campusId = :campusId) ORDER BY rank DESC, g.createdAt DESC, g.id DESC",
            countQuery = "SELECT COUNT(g) FROM Goods g WHERE g.status = com.campus.marketplace.common.enums.GoodsStatus.APPROVED " +
            "AND g.deleted = false AND (LOWER(g.title) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%') " +
            "OR LOWER(COALESCE(g.description, '')) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%')) " +
            "AND (:campusId IS NULL OR g.campusId = :campusId)")
    Page<GoodsSearchProjection> searchGoodsFts(@Param("q") String q,
                                               @Param("campusId") Long campusId,
                                               Pageable pageable);

    default Page<GoodsSearchProjection> searchGoodsFtsWithIds(String q, Long campusId, Long[] goodsIds, Pageable pageable) {
        if (goodsIds == null || goodsIds.length == 0) return Page.empty(pageable);
        return searchGoodsByIds(q, campusId, java.util.Arrays.asList(goodsIds), pageable);
    }

    @Query(value = "SELECT g.id as id, g.title as title, " +
            "SUBSTRING(COALESCE(g.description, ''), 1, 180) as snippet, " +
            "CASE WHEN LOWER(g.title) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%') THEN 2.0 ELSE 1.0 END as rank, " +
            "g.campusId as campusId, g.price as price FROM Goods g " +
            "WHERE g.status = com.campus.marketplace.common.enums.GoodsStatus.APPROVED AND g.deleted = false " +
            "AND (LOWER(g.title) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%') " +
            "OR LOWER(COALESCE(g.description, '')) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%')) " +
            "AND (:campusId IS NULL OR g.campusId = :campusId) AND g.id IN :goodsIds " +
            "ORDER BY rank DESC, g.createdAt DESC, g.id DESC",
            countQuery = "SELECT COUNT(g) FROM Goods g WHERE g.status = com.campus.marketplace.common.enums.GoodsStatus.APPROVED " +
            "AND g.deleted = false AND (LOWER(g.title) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%') " +
            "OR LOWER(COALESCE(g.description, '')) LIKE CONCAT('%', LOWER(COALESCE(:q, '')), '%')) " +
            "AND (:campusId IS NULL OR g.campusId = :campusId) AND g.id IN :goodsIds")
    Page<GoodsSearchProjection> searchGoodsByIds(@Param("q") String q,
                                               @Param("campusId") Long campusId,
                                               @Param("goodsIds") java.util.List<Long> goodsIds,
                                               Pageable pageable);

    /**
     * 根据卖家 ID 查询物品
     */
    Page<Goods> findBySellerId(Long sellerId, Pageable pageable);

    /**
     * 根据分类 ID 查询物品
     */
    Page<Goods> findByCategoryIdAndStatus(Long categoryId, GoodsStatus status, Pageable pageable);
    /** Same-campus, same-category saleable recommendations, filtered before the database limit is applied. */
    @EntityGraph(attributePaths = {"seller", "category"})
    @Query("""
        SELECT g FROM Goods g
        WHERE g.id <> :goodsId AND g.campusId = :campusId AND g.deleted = false
          AND g.status = com.campus.marketplace.common.enums.GoodsStatus.APPROVED
          AND g.stock > 0 AND g.price >= 0
          AND g.seller.status = com.campus.marketplace.common.enums.UserStatus.ACTIVE
          AND g.seller.deletedAt IS NULL
          AND g.categoryId = :categoryId
        ORDER BY ABS(g.price - :price), g.createdAt DESC, g.id DESC
        """)
    List<Goods> findSimilarAvailableGoods(@Param("goodsId") Long goodsId,
            @Param("campusId") Long campusId, @Param("categoryId") Long categoryId,
            @Param("price") BigDecimal price, Pageable pageable);

    /**
     * 查询热门物品（按浏览量和收藏量排序）
     */
    @Query("SELECT g FROM Goods g WHERE g.status = :status " +
           "ORDER BY (g.viewCount * 0.7 + g.favoriteCount * 0.3) DESC")
    List<Goods> findHotGoods(@Param("status") GoodsStatus status, Pageable pageable);

    /**
     * 查询热门物品（按浏览量和收藏量排序，支持按校区过滤）
     */
    @Query("SELECT g FROM Goods g WHERE g.status = :status " +
           "AND (:campusId IS NULL OR g.campusId = :campusId) " +
           "ORDER BY (g.viewCount * 0.7 + g.favoriteCount * 0.3) DESC")
    List<Goods> findHotGoodsByCampus(@Param("status") GoodsStatus status,
                                     @Param("campusId") Long campusId,
                                     Pageable pageable);

    /**
     * 查询热门物品（按分类集合与校区过滤）
     */
    @Query("SELECT g FROM Goods g WHERE g.status = :status " +
           "AND (:campusId IS NULL OR g.campusId = :campusId) " +
           "AND g.categoryId IN :categoryIds " +
           "ORDER BY (g.viewCount * 0.7 + g.favoriteCount * 0.3) DESC, g.createdAt DESC")
    List<Goods> findHotGoodsByCampusAndCategories(@Param("status") GoodsStatus status,
                                                  @Param("campusId") Long campusId,
                                                  @Param("categoryIds") java.util.List<Long> categoryIds,
                                                  Pageable pageable);

    /**
     * 统计指定状态的物品数量
     */
    long countByStatus(GoodsStatus status);

    /**
     * 统计卖家的物品数量
     */
    long countBySellerId(Long sellerId);

    /**
     * 按校区统计数量
     */
    long countByCampusId(Long campusId);

    /**
     * 根据分类统计数量
     */
    long countByCategoryId(Long categoryId);

    /**
     * 🎯 BaSui 新增：按分类和状态统计商品数量
     */
    long countByCategoryIdAndStatus(Long categoryId, com.campus.marketplace.common.enums.GoodsStatus status);

    /**
     * 统计卖家的在售商品数量（前端需要）
     * @param sellerId 卖家ID
     * @param status 商品状态
     * @return 商品数量
     */
    long countBySellerIdAndStatus(Long sellerId, GoodsStatus status);

    /**
     * 加行级写锁查询（用于下单场景防并发超卖/重复下单）
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT g FROM Goods g WHERE g.id = :id")
    Optional<Goods> findByIdForUpdate(@Param("id") Long id);
}
