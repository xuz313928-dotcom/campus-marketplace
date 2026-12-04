package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.RiskAssessment;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.domain.*;
import java.util.*;
public interface RiskAssessmentRepository extends JpaRepository<RiskAssessment,Long> {
    @Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from RiskAssessment r where r.id=:id")
    Optional<RiskAssessment> lockForReview(@org.springframework.data.repository.query.Param("id") Long id);
    @Query("select r from RiskAssessment r where r.reviewLabel is not null order by r.observedAt,r.id")
    List<RiskAssessment> labelled();
    Page<RiskAssessment> findAllByOrderByIdDesc(Pageable pageable);
    long countByReviewLabelIsNull();
    long countByReviewLabelIsNotNull();
    interface GoodsContext {
        Long getId();String getTitle();String getStatus();Boolean getDeleted();
    }
    interface ActorContext {
        Long getId();String getDisplayName();
    }
    // Native read-only projection includes soft-deleted goods, so history can distinguish deletion from absence.
    @Query(value="select id,title,status,deleted from t_goods where id in (:ids)",nativeQuery=true)
    List<GoodsContext> assessmentGoodsContext(@org.springframework.data.repository.query.Param("ids") Collection<Long> ids);
    @Query(value="select id,coalesce(nullif(trim(nickname),''),username) as displayName from t_user where id in (:ids)",nativeQuery=true)
    List<ActorContext> assessmentActorContext(@org.springframework.data.repository.query.Param("ids") Collection<Long> ids);

}
