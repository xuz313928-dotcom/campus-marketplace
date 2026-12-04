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
    interface TradeEvidence {Long getId();String getKind();String getStatus();java.time.LocalDateTime getCreatedAt();java.time.LocalDateTime getCompletedAt();}
    interface DecisionEvidence {Long getId();String getKind();String getStatus();Long getTradeId();String getPenaltyType();}
    @Query(value="select id,'order' as kind,status,created_at as createdAt,completed_at as completedAt from t_order where goods_id=:goods union all select id,'meetup' as kind,status,created_at as createdAt,completed_at as completedAt from t_meetup_reservation where goods_id=:goods",nativeQuery=true)
    List<TradeEvidence> tradeEvidence(@org.springframework.data.repository.query.Param("goods") Long goods);
    @Query(value="select c.id,'case' as kind,c.status,c.reservation_id as tradeId,c.penalty_type as penaltyType from t_meetup_case c join t_meetup_reservation m on c.reservation_id=m.id where m.goods_id=:goods union all select d.id,'dispute' as kind,d.status,d.order_id as tradeId,cast(null as char) as penaltyType from t_dispute d join t_order o on d.order_id=o.id where o.goods_id=:goods union all select r.id,'refund' as kind,r.status,o.id as tradeId,cast(null as char) as penaltyType from t_refund_request r join t_order o on r.order_no=o.order_no where o.goods_id=:goods",nativeQuery=true)
    List<DecisionEvidence> decisionEvidence(@org.springframework.data.repository.query.Param("goods") Long goods);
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
