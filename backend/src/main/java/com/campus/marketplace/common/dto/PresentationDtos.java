package com.campus.marketplace.common.dto;
import com.campus.marketplace.common.entity.Banner;
import com.campus.marketplace.common.enums.BannerStatus;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;
import java.util.List;
public final class PresentationDtos {
 private PresentationDtos(){}
 public record Branding(@NotBlank @Size(max=40) String siteName,@NotBlank @Size(max=500) String logoUrl,@NotBlank @Size(max=500) String faviconUrl,Long version){}
 public record Presentation(Branding branding,List<Banner> banners){}
 public record BannerInput(@NotBlank @Size(max=100) String title,@Size(max=200) String description,@NotBlank @Size(max=500) String imageUrl,@Size(max=500) String videoUrl,@Size(max=500) String linkUrl,@Size(max=30) String overline,@Size(max=20) String buttonText,@Pattern(regexp="DARK|LIGHT|NONE") String textTone,@NotNull @Min(0) @Max(9999) Integer sortOrder,@NotNull BannerStatus status,LocalDateTime startTime,LocalDateTime endTime,@Pattern(regexp="HOME|SHOWCASE|FEATURE|AUTH|MESSAGES|COMMUNITY") String placement,Boolean motionEnabled,Boolean desktopEditorial,@Size(max=500) String desktopImageUrl){}
}
