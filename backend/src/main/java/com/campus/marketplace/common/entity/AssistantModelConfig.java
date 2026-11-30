package com.campus.marketplace.common.entity;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;
@Getter @Setter @Entity @Table(name="t_assistant_model_config")
public class AssistantModelConfig {
    @Id @Column(length=16) private String slot;
    @Version private Long version;
    @Column(length=40,nullable=false) private String revision;
    @Column(length=80,nullable=false) private String providerName="";
    @Column(length=500,nullable=false) private String endpoint="";
    @Column(length=160,nullable=false) private String model="";
    @JsonIgnore @Column(columnDefinition="longtext") private String encryptedApiKey;
    @Column(nullable=false) private boolean jsonMode=true;
    @Column(nullable=false) private boolean enabled;
    @Column(nullable=false) private LocalDateTime updatedAt;
    private Long updatedBy;
    @Column(length=40) private String testedRevision;
    @Column(length=40) private String testAttempt;
    private LocalDateTime testedAt;
    @Column(length=32) private String testStatus;
    @Column(length=200) private String testMessage;
    private Long testLatencyMs;
}
