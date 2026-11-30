package com.campus.marketplace.common.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;

@Getter @Setter @Entity
@Table(name="t_knowledge_document",uniqueConstraints=@UniqueConstraint(name="uk_knowledge_request",columnNames={"created_by","client_request_id"}),indexes=@Index(name="idx_knowledge_published",columnList="enabled,status"))
public class KnowledgeDocument {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Version private Long version;
    @Column(nullable=false,length=200) private String title;
    @Column(nullable=false,length=255) private String filename;
    @Column(nullable=false,length=64) private String sha256;
    @Column(nullable=false,length=36) private String revision;
    @Column(nullable=false,length=36) private String generation;
    @Column(nullable=false,length=16) private String status;
    @Column(nullable=false) private boolean enabled;
    @Column(name="chunk_count",nullable=false) private int chunkCount;
    @Column(name="indexed_chunk_count",nullable=false) private int indexedChunkCount;
    @Column(length=240) private String error;
    @Column(name="created_by",nullable=false) private Long createdBy;
    @Column(name="client_request_id",nullable=false,length=64) private String clientRequestId;
    @Column(name="created_at",nullable=false) private LocalDateTime createdAt;
    @Column(name="updated_at",nullable=false) private LocalDateTime updatedAt;
}
