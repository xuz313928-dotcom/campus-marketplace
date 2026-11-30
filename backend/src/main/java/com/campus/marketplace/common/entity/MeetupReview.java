package com.campus.marketplace.common.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Getter
@Setter
@Entity
@Table(name = "t_meetup_review", uniqueConstraints = @UniqueConstraint(name = "uk_meetup_review", columnNames = {"reservation_id", "reviewer_id"}))
public class MeetupReview {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "reservation_id", nullable = false)
    private Long reservationId;

    @Column(name = "reviewer_id", nullable = false)
    private Long reviewerId;

    @Column(name = "reviewee_id", nullable = false)
    private Long revieweeId;

    @Column(name = "reviewer_role", nullable = false, length = 16)
    private String reviewerRole;

    @Column(nullable = false)
    private int stars;

    @Column(length = 200)
    private String tags;

    @Column(length = 500)
    private String content;

    @Column(name = "hidden_text", nullable = false)
    private boolean hiddenText;

    @Column(nullable = false)
    private boolean voided;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
