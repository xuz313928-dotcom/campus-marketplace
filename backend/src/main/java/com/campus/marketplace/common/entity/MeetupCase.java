package com.campus.marketplace.common.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Getter
@Setter
@Entity
@Table(name = "t_meetup_case", indexes = @Index(name = "idx_meetup_case_status", columnList = "status,created_at"))
public class MeetupCase {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "reservation_id", nullable = false)
    private Long reservationId;

    @Column(name = "reporter_id", nullable = false)
    private Long reporterId;

    @Column(name = "accused_id")
    private Long accusedId;

    @Column(nullable = false, length = 1000)
    private String description;

    @Column(nullable = false, length = 24)
    private String status;

    @Column(length = 24)
    private String decision;

    @Column(name = "penalty_type", length = 24)
    private String penaltyType;

    @Column(name = "decision_reason", length = 500)
    private String decisionReason;

    @Column(name = "decider_id")
    private Long deciderId;

    @Column(name = "appeal_reason", length = 500)
    private String appealReason;

    @Column(name = "appeal_status", length = 24)
    private String appealStatus;

    @Column(name = "appeal_note", length = 500)
    private String appealNote;

    @Column(name = "appeal_reviewer_id")
    private Long appealReviewerId;

    @Column(name = "penalty_event_id")
    private Long penaltyEventId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
