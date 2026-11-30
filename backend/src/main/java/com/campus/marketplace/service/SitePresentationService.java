package com.campus.marketplace.service;
import com.campus.marketplace.common.dto.PresentationDtos.*;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.BannerStatus;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.net.URI;
import java.util.*;
@Service @RequiredArgsConstructor @Transactional(readOnly=true)
public class SitePresentationService {
 private final SiteBrandingRepository branding;
 private final BannerRepository banners;
 public Branding brand(){return branding.findById(1L).map(b->new Branding(b.getSiteName(),b.getLogoUrl(),b.getFaviconUrl(),b.getVersion())).orElse(new Branding("校园集市","/api/site/assets/campus.svg","/api/site/assets/campus.svg",null));}
 public Presentation publicPresentation(){return new Presentation(brand(),banners.findByStatusOrderBySortOrderAsc(BannerStatus.ENABLED).stream().filter(b->!b.isDeleted()&&b.isInValidPeriod()).toList());}
 public Presentation administration(){return new Presentation(brand(),banners.findAll().stream().filter(b->!b.isDeleted()).sorted(Comparator.comparing(Banner::getSortOrder).thenComparing(Banner::getId)).toList());}
 @Transactional public Branding saveBrand(Branding input){
  mediaUrl(input.logoUrl());mediaUrl(input.faviconUrl());
  SiteBranding value=branding.findById(1L).orElseGet(()->{var b=new SiteBranding();b.setId(1L);return b;});
  if(!Objects.equals(value.getVersion(),input.version()))throw new BusinessException(ErrorCode.INVALID_PARAM,"品牌配置已被更新，请重新读取后保存");
  value.setSiteName(input.siteName().trim());value.setLogoUrl(input.logoUrl().trim());value.setFaviconUrl(input.faviconUrl().trim());
  var saved=branding.saveAndFlush(value);return new Branding(saved.getSiteName(),saved.getLogoUrl(),saved.getFaviconUrl(),saved.getVersion());
 }
 @Transactional public Banner saveBanner(Long id,BannerInput input){
  mediaUrl(input.imageUrl());if(input.desktopImageUrl()!=null&&!input.desktopImageUrl().isBlank())mediaUrl(input.desktopImageUrl());if(input.videoUrl()!=null&&!input.videoUrl().isBlank())mediaUrl(input.videoUrl());link(input.linkUrl());
  if(input.startTime()!=null&&input.endTime()!=null&&!input.endTime().isAfter(input.startTime()))throw new BusinessException(ErrorCode.INVALID_PARAM,"结束时间必须晚于开始时间");
  var value=id==null?new Banner():banners.findById(id).filter(b->!b.isDeleted()).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND));
  String placement=input.placement()==null?Objects.requireNonNullElse(value.getPlacement(),"HOME"):input.placement();
  if(!Set.of("HOME","SHOWCASE","FEATURE","AUTH","MESSAGES","COMMUNITY").contains(placement))throw new BusinessException(ErrorCode.INVALID_PARAM,"宣传位置无效");
  value.setPlacement(placement);
  if(input.motionEnabled()!=null)value.setMotionEnabled(input.motionEnabled());
  if(input.desktopEditorial()!=null)value.setDesktopEditorial(input.desktopEditorial());
  if(input.desktopImageUrl()!=null)value.setDesktopImageUrl(trim(input.desktopImageUrl()));
  value.setTitle(input.title().trim());value.setDescription(trim(input.description()));value.setImageUrl(input.imageUrl().trim());value.setVideoUrl(trim(input.videoUrl()));value.setLinkUrl(trim(input.linkUrl()));value.setOverline(trim(input.overline()));value.setButtonText(trim(input.buttonText()));value.setTextTone(input.textTone()==null?"DARK":input.textTone());value.setSortOrder(input.sortOrder());value.setStatus(input.status());value.setStartTime(input.startTime());value.setEndTime(input.endTime());return banners.saveAndFlush(value);
 }
 @Transactional public void removeBanner(Long id){var value=banners.findById(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND));value.markDeleted();banners.save(value);}
 private static String trim(String s){return s==null?"":s.trim();}
 private static void mediaUrl(String value){
  String s=trim(value);if(s.length()>500||s.isEmpty()||s.contains("\\")||s.contains("..")||s.contains("\n")||s.contains("\r"))throw new BusinessException(ErrorCode.INVALID_PARAM,"素材地址无效");
  if(s.equals("/api/site/assets/campus-campaign.png"))return;
  if(s.matches("^/api/site/assets/(?:campus|market-launch|campus-stories)\\.svg$"))return;
  if(s.matches("^/(?:api/)?uploads/(?:goods|posts)/[^?#]+$")||s.matches("^/static/(?:branding|campaigns)/[A-Za-z0-9_.-]+$"))return;
  try{URI u=URI.create(s);if("https".equalsIgnoreCase(u.getScheme())&&u.getHost()!=null&&u.getUserInfo()==null)return;}catch(Exception ignored){}
  throw new BusinessException(ErrorCode.INVALID_PARAM,"请选择公开图片／视频，或使用 HTTPS 素材地址");
 }
 private static void link(String value){String s=trim(value);if(s.isEmpty())return;if(s.matches("^/pages/[A-Za-z0-9/_-]+(?:\\?[^\\s#]*)?$")||s.equals("/"))return;throw new BusinessException(ErrorCode.INVALID_PARAM,"跳转地址请使用站内页面，例如 /pages/search/index?keyword=耳机");}
}
