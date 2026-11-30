package com.campus.marketplace.common.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Getter
@Setter
@Entity
@Table(name = "t_credit_account")
public class CreditAccount {
    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(nullable = false)
    private int score;

    @Column(name = "fulfillment_points", nullable = false)
    private int fulfillmentPoints;

    @Column(name = "penalty_points", nullable = false)
    private int penaltyPoints;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
