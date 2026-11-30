package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;
@Getter @Setter @Entity @Table(name="t_risk_model")
public class RiskModel {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(nullable=false) private LocalDateTime trainedAt;
    @Column(columnDefinition="longtext",nullable=false) private String modelJson;
    @Column(columnDefinition="longtext",nullable=false) private String reportJson;
}
