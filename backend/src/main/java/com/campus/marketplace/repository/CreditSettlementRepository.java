package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.CreditSettlement;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.LocalDateTime;
import java.util.*;
public interface CreditSettlementRepository extends JpaRepository<CreditSettlement,Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from CreditSettlement c where c.id=:id")
    Optional<CreditSettlement> lockById(@Param("id") Long id);
    @Query("select c from CreditSettlement c where c.buyerId=:userId or c.sellerId=:userId order by c.completedAt,c.id")
    List<CreditSettlement> findForUser(@Param("userId") Long userId);
    interface Coordinate { String getSourceType(); Long getSourceId(); }
    @Query("select c.sourceType as sourceType,c.sourceId as sourceId from CreditSettlement c where c.id=:id")
    Optional<Coordinate> findCoordinate(@Param("id") Long id);
    Optional<CreditSettlement> findBySourceTypeAndSourceId(String sourceType, Long sourceId);
    @Query("select c.id from CreditSettlement c where c.status='PENDING' and c.eligibleAt<=:now order by c.completedAt,c.id")
    List<Long> findDueIds(@Param("now") LocalDateTime now);
}
