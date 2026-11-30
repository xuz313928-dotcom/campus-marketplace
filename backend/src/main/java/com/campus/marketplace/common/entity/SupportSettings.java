package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;
@Getter @Setter @Entity @Table(name="t_support_settings")
public class SupportSettings {
    @Id @Column(length=16) private String id;
    @Column(name="ai_enabled",nullable=false) private boolean aiEnabled;
    @Column(nullable=false,length=36) private String revision;
    @Column(name="updated_by",nullable=false) private Long updatedBy;
    @Column(name="updated_at",nullable=false) private LocalDateTime updatedAt;
}