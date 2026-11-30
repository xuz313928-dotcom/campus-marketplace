package com.campus.marketplace.common.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Getter @Setter @Entity
@Table(name="t_knowledge_chunk",uniqueConstraints=@UniqueConstraint(name="uk_knowledge_chunk",columnNames={"document_id","chunk_no"}))
public class KnowledgeChunk {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="document_id",nullable=false) private Long documentId;
    @Column(name="chunk_no",nullable=false) private int chunkNo;
    @Column(nullable=false,columnDefinition="text") private String text;
    @Column(name="page_number") private Integer pageNumber;
}
