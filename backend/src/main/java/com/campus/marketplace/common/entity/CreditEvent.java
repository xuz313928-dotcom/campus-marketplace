package com.campus.marketplace.common.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Getter
@Setter
@Entity
@Table(name = "t_credit_event", indexes = @Index(name = "idx_credit_event_user", columnList = "user_id,created_at"))
public class CreditEvent {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "source_type", length = 16)
    private String sourceType;

    @Column(name = "order_id")
    private Long orderId;

    @Column(name = "case_id")
    private Long caseId;

    @Column(name = "event_type", nullable = false, length = 24)
    private String eventType;

    @Column(nullable = false, length = 200)
    private String reason;

    @Column(name = "rule_delta", nullable = false)
    private int ruleDelta;

    @Column(name = "actual_delta", nullable = false)
    private int actualDelta;

    @Column(name = "score_before", nullable = false)
    private int scoreBefore;

    @Column(name = "score_after", nullable = false)
    private int scoreAfter;

    @Column(name = "rule_version", nullable = false, length = 32)
    private String ruleVersion;

    @Column(name = "idempotency_key", nullable = false, unique = true, length = 80)
    private String idempotencyKey;

    @Column(nullable = false)
    private boolean reversed;

    @Column(name = "related_event_id")
    private Long relatedEventId;

    @Column(name = "reverses_event_id", unique = true)
    private Long reversesEventId;

    private Long counterpartyId;
    private LocalDateTime tradeCompletedAt;
    private LocalDateTime effectiveAt;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
