package com.campus.marketplace.controller;
import com.campus.marketplace.common.dto.PresentationDtos.*;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.entity.Banner;
import com.campus.marketplace.service.*;
import com.campus.marketplace.common.exception.*;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.util.Map;
@RestController @RequiredArgsConstructor
public class SitePresentationController {
 @GetMapping("/site/assets/{file}") public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> asset(@PathVariable String file){
  if(!java.util.Set.of("campus.svg","market-launch.svg","campus-stories.svg","campus-campaign.png").contains(file))throw new BusinessException(ErrorCode.NOT_FOUND);
  var type=file.endsWith(".png")?org.springframework.http.MediaType.IMAGE_PNG:org.springframework.http.MediaType.parseMediaType("image/svg+xml");
  return org.springframework.http.ResponseEntity.ok().contentType(type).cacheControl(org.springframework.http.CacheControl.maxAge(java.time.Duration.ofHours(1))).body(new org.springframework.core.io.ClassPathResource("static/presentation/"+file));
 }
 private final SitePresentationService service;
 private final FileService files;
 @GetMapping("/site/presentation") public ApiResponse<Presentation> publicView(){return ApiResponse.success(service.publicPresentation());}
 @GetMapping("/admin/presentation") @PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')") public ApiResponse<Presentation> administration(){return ApiResponse.success(service.administration());}
 @PutMapping("/admin/presentation/branding") @PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')") public ApiResponse<Branding> saveBrand(@Valid @RequestBody Branding input){return ApiResponse.success(service.saveBrand(input));}
 @PostMapping("/admin/presentation/banners") @PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')") public ApiResponse<Banner> create(@Valid @RequestBody BannerInput input){return ApiResponse.success(service.saveBanner(null,input));}
 @PutMapping("/admin/presentation/banners/{id}") @PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')") public ApiResponse<Banner> update(@PathVariable Long id,@Valid @RequestBody BannerInput input){return ApiResponse.success(service.saveBanner(id,input));}
 @DeleteMapping("/admin/presentation/banners/{id}") @PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')") public ApiResponse<Void> remove(@PathVariable Long id){service.removeBanner(id);return ApiResponse.success(null);}
 @PostMapping("/admin/presentation/upload") @PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN')") public ApiResponse<Map<String,String>> upload(@RequestParam("file") MultipartFile file) throws IOException {
  var type=file.getContentType();if(!java.util.Set.of("image/png","image/jpeg","image/webp","image/gif","video/mp4").contains(type==null?"":type))throw new BusinessException(ErrorCode.INVALID_PARAM,"支持 PNG、JPG、WebP、GIF 图片或 MP4 视频");
  return ApiResponse.success(Map.of("url",files.uploadFile(file,"video/mp4".equals(type)?"post":"goods")));
 }
}
