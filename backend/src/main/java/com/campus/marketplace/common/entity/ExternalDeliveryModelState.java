package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.Instant;
/** 只控制外部交付辅助服务的模型指针，与校园风险模型完全独立。 */
@Getter @Setter @Entity @Table(name="t_external_delivery_model_state")
public class ExternalDeliveryModelState {
    public static final String SLOT="OLIST_DELIVERY";
    @Id @Column(length=40) private String slot;
    @Column(name="active_record_id") private Long activeRecordId;
    @Column(name="active_artifact_sha256",length=64) private String activeArtifactSha256;
    @Column(name="previous_record_id") private Long previousRecordId;
    @Column(nullable=false) private boolean enabled;
    @Version @Column(nullable=false) private Long revision;
    @Column(name="activated_at") private Instant activatedAt;
    @Column(name="updated_at",nullable=false) private Instant updatedAt;
    @Column(name="updated_by") private Long updatedBy;
}