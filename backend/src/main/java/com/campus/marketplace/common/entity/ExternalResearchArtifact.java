package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.Instant;

/** 外部研究工件独立存储，不属于校园风险模型的可激活类型。 */
@Getter @Setter @Entity
@Table(name="t_external_research_artifact",uniqueConstraints=@UniqueConstraint(name="uk_external_research_sha",columnNames="artifact_sha256"))
public class ExternalResearchArtifact {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="artifact_sha256",nullable=false,length=64) private String artifactSha256;
    @Column(name="source_type",nullable=false,length=64) private String sourceType;
    @Column(name="usage",nullable=false,length=32) private String usage;
    @Column(name="bundle_json",nullable=false,columnDefinition="text") private String bundleJson;
    @Column(name="imported_by",nullable=false) private Long importedBy;
    @Column(name="imported_at",nullable=false) private Instant importedAt;
}