package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;
/** 线下争议附件与线上 DisputeEvidence 分表，避免两个案件 ID 空间混淆。 */
@Getter @Setter @Entity
@Table(name="t_meetup_evidence", indexes=@Index(name="idx_meetup_evidence_case",columnList="case_id"))
public class MeetupEvidence {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="case_id",nullable=false) private Long caseId;
    @Column(name="uploader_id",nullable=false) private Long uploaderId;
    @Column(nullable=false,length=1000) private String url;
    @Column(length=1000) private String description;
    @Column(length=24) private String validity;
    @Column(name="review_reason",length=1000) private String reviewReason;
    @Column(name="reviewer_id") private Long reviewerId;
    @Column(name="created_at",nullable=false) private LocalDateTime createdAt;
    @Column(name="reviewed_at") private LocalDateTime reviewedAt;
}
