package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.KnowledgeChunk;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.*;

public interface KnowledgeChunkRepository extends JpaRepository<KnowledgeChunk,Long> {
    List<KnowledgeChunk> findByDocumentIdOrderByChunkNoAsc(Long documentId);
    Optional<KnowledgeChunk> findByDocumentIdAndChunkNo(Long documentId,int chunkNo);
}
