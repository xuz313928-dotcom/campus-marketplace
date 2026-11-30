package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.SupportConversation;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.Optional;
public interface SupportConversationRepository extends JpaRepository<SupportConversation,Long> {
    Optional<SupportConversation> findByOwnerIdAndClientRequestId(Long ownerId,String clientRequestId);
    @Lock(LockModeType.PESSIMISTIC_WRITE) @Query("select c from SupportConversation c where c.id=:id")
    Optional<SupportConversation> lockById(@Param("id") Long id);
    @Query("select c from SupportConversation c where c.ownerId=:owner and (:status is null or c.status=:status)")
    Page<SupportConversation> findMine(@Param("owner") Long owner,@Param("status") String status,Pageable pageable);
    @Query("select c from SupportConversation c where :status is null or c.status=:status")
    Page<SupportConversation> findQueue(@Param("status") String status,Pageable pageable);
    @Query("select c.id from SupportConversation c where c.status in ('AI','WAITING') and c.pendingToken is not null and (c.pendingSince is null or c.pendingSince<=:cutoff) and (:owner is null or c.ownerId=:owner) order by c.id")
    java.util.List<Long> findExpiredPending(@Param("owner") Long owner,@Param("cutoff") java.time.LocalDateTime cutoff,Pageable pageable);}
