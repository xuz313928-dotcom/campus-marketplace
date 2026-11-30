package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.PostCollect;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * 帖子收藏数据访问接口
 * 
 * @author BaSui
 * @date 2025-11-03
 */
@Repository
public interface PostCollectRepository extends JpaRepository<PostCollect, Long> {

    /**
     * 根据帖子ID和用户ID查询收藏记录
     */
    Optional<PostCollect> findByPostIdAndUserId(Long postId, Long userId);

    /**
     * 根据帖子ID查询所有收藏记录
     */
    List<PostCollect> findByPostId(Long postId);

    /**
     * 根据用户ID查询所有收藏记录
     */
    List<PostCollect> findByUserId(Long userId);

    /**
     * 检查用户是否已收藏
     */
    @Query("SELECT COUNT(record) > 0 FROM PostCollect record WHERE record.postId = :postId AND record.userId = :userId AND record.deleted = false")
    boolean existsByPostIdAndUserId(@Param("postId") Long postId, @Param("userId") Long userId);

    /**
     * 统计帖子的收藏数
     */
    @Query("SELECT COUNT(record) FROM PostCollect record WHERE record.postId = :postId AND record.deleted = false")
    long countByPostId(@Param("postId") Long postId);
}
