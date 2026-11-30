package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;
@Getter @Setter @Entity
@Table(name="t_risk_assessment",indexes={@Index(name="idx_risk_observed",columnList="observed_at"),@Index(name="idx_risk_goods",columnList="goods_id")})
public class RiskAssessment {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="goods_id",nullable=false) private Long goodsId;
    @Column(name="seller_id",nullable=false) private Long sellerId;
    @Column(name="requester_id",nullable=false) private Long requesterId;
    @Column(name="observed_at",nullable=false) private LocalDateTime observedAt;
    @Column(columnDefinition="longtext",nullable=false) private String featuresJson;
    @Column(columnDefinition="longtext",nullable=false) private String resultJson;
    private Integer reviewLabel;
    private Long reviewerId;
    @Column(length=500) private String reviewReason;
    private LocalDateTime reviewedAt;
}
