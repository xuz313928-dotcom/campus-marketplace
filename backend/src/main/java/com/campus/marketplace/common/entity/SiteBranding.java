package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
@Getter @Setter @Entity @Table(name="t_site_branding")
public class SiteBranding {
 @Id private Long id;
 @Column(nullable=false,length=40) private String siteName;
 @Column(nullable=false,length=500) private String logoUrl;
 @Column(nullable=false,length=500) private String faviconUrl;
 @Version private Long version;
}
