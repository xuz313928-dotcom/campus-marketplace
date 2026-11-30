package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.RiskAssessment;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.domain.*;
import java.util.*;
public interface RiskAssessmentRepository extends JpaRepository<RiskAssessment,Long> {
    @Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from RiskAssessment r where r.id=:id")
    Optional<RiskAssessment> lockForReview(@org.springframework.data.repository.query.Param("id") Long id);
    @Query("select r from RiskAssessment r where r.reviewLabel is not null and r.reviewedAt is not null order by r.observedAt,r.id")
    List<RiskAssessment> labelled();
    Page<RiskAssessment> findAllByOrderByIdDesc(Pageable pageable);
}
