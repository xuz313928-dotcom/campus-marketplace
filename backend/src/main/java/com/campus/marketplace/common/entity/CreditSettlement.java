package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;
@Getter @Setter @Entity
@Table(name = "t_credit_settlement", uniqueConstraints = @UniqueConstraint(name = "uk_credit_source", columnNames = {"source_type", "source_id"}), indexes = @Index(name = "idx_credit_due", columnList = "status,eligible_at"))
public class CreditSettlement {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(name="source_type", nullable=false, length=16) private String sourceType;
    @Column(name="source_id", nullable=false) private Long sourceId;
    @Column(name="buyer_id", nullable=false) private Long buyerId;
    @Column(name="seller_id", nullable=false) private Long sellerId;
    @Column(name="completed_at", nullable=false) private LocalDateTime completedAt;
    @Column(name="eligible_at", nullable=false) private LocalDateTime eligibleAt;
    @Column(name="settled_at") private LocalDateTime settledAt;
    @Column(nullable=false, length=24) private String status;
}
