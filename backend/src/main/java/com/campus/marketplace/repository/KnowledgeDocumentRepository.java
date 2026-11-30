package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.KnowledgeDocument;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.*;

public interface KnowledgeDocumentRepository extends JpaRepository<KnowledgeDocument,Long> {
    Optional<KnowledgeDocument> findByCreatedByAndClientRequestId(Long createdBy,String clientRequestId);
    @Lock(LockModeType.PESSIMISTIC_WRITE) @Query("select d from KnowledgeDocument d where d.id=:id")
    Optional<KnowledgeDocument> lockById(@Param("id") Long id);
    List<KnowledgeDocument> findByEnabledTrueAndStatus(String status);
    List<KnowledgeDocument> findByStatus(String status);
    long countByEnabledTrueAndStatus(String status);
    long countByStatus(String status);
}
