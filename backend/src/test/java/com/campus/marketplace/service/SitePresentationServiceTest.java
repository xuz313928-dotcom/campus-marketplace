package com.campus.marketplace.service;
import com.campus.marketplace.common.dto.PresentationDtos.*;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.BannerStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import org.junit.jupiter.api.*;
import java.time.LocalDateTime;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class SitePresentationServiceTest {
 SiteBrandingRepository branding=mock(SiteBrandingRepository.class);BannerRepository banners=mock(BannerRepository.class);
 SitePresentationService service=new SitePresentationService(branding,banners);
 Banner banner(long id){var b=new Banner();b.setId(id);b.setTitle("校园活动");b.setSortOrder(0);b.setStatus(BannerStatus.ENABLED);b.setImageUrl("/uploads/goods/banner.png");return b;}
 BannerInput input(String image,String link,LocalDateTime start,LocalDateTime end){return new BannerInput("新活动","说明",image,"","链接".equals(link)?"/pages/search/index?keyword=耳机":link,"上新","看看","LIGHT",0,BannerStatus.ENABLED,start,end,null,null,null,null);}
 @Test void publicResponseFiltersDisabledPeriodAndDeletedWithoutPersistingDefaults(){
  var visible=banner(1);var future=banner(2);future.setStartTime(LocalDateTime.now().plusDays(1));var ended=banner(3);ended.setEndTime(LocalDateTime.now().minusDays(1));var deleted=banner(4);deleted.markDeleted();
  when(branding.findById(1L)).thenReturn(Optional.empty());when(banners.findByStatusOrderBySortOrderAsc(BannerStatus.ENABLED)).thenReturn(List.of(visible,future,ended,deleted));
  var result=service.publicPresentation();assertThat(result.banners()).extracting(Banner::getId).containsExactly(1L);assertThat(result.branding().faviconUrl()).isEqualTo("/api/site/assets/campus.svg");verify(branding,never()).save(any());
 }
 @Test void brandUpdateRequiresCurrentVersionAndPersistsRealUrls(){
  var value=new SiteBranding();value.setId(1L);value.setVersion(7L);when(branding.findById(1L)).thenReturn(Optional.of(value));when(branding.saveAndFlush(any())).thenAnswer(i->i.getArgument(0));
  assertThatThrownBy(()->service.saveBrand(new Branding("新品牌","/uploads/goods/logo.png","/uploads/goods/icon.png",6L))).isInstanceOf(BusinessException.class);
  var result=service.saveBrand(new Branding(" 新品牌 ","/uploads/goods/logo.png","/uploads/goods/icon.png",7L));assertThat(result.siteName()).isEqualTo("新品牌");assertThat(result.logoUrl()).isEqualTo("/uploads/goods/logo.png");verify(branding,times(1)).saveAndFlush(value);
 }
 @Test void bannerRejectsScriptUrlsPrivateFilesTraversalAndInvalidWindow(){
  for(var image:List.of("javascript:alert(1)","//bad.test/logo.png","/uploads/messages/private.png","/api/uploads/goods/../secret","data:image/svg+xml,evil"))assertThatThrownBy(()->service.saveBanner(null,input(image,"",null,null))).isInstanceOf(BusinessException.class);
  assertThatThrownBy(()->service.saveBanner(null,input("/uploads/goods/a.png","https://evil.test",null,null))).isInstanceOf(BusinessException.class);
  var now=LocalDateTime.now();assertThatThrownBy(()->service.saveBanner(null,input("/uploads/goods/a.png","",now,now.minusHours(1)))).isInstanceOf(BusinessException.class);verifyNoInteractions(banners);
 }
 @Test void bannerSavePreservesStatisticsAndSupportsStationQuery(){
  var value=banner(9);value.setClickCount(21);value.setViewCount(100);when(banners.findById(9L)).thenReturn(Optional.of(value));when(banners.saveAndFlush(any())).thenAnswer(i->i.getArgument(0));
  var result=service.saveBanner(9L,input("/api/site/assets/market-launch.svg","链接",null,null));assertThat(result.getLinkUrl()).isEqualTo("/pages/search/index?keyword=耳机");assertThat(result.getClickCount()).isEqualTo(21);assertThat(result.getViewCount()).isEqualTo(100);
 }
 @Test void removalIsSoftAndDoesNotDeleteUploadedMedia(){var value=banner(8);when(banners.findById(8L)).thenReturn(Optional.of(value));service.removeBanner(8L);assertThat(value.isDeleted()).isTrue();verify(banners).save(value);verify(banners,never()).delete(any());}
 @Test void placementMediaAndMotionArePersistedAndLegacyEditsKeepThem(){
  var value=banner(9);value.setPlacement("AUTH");value.setMotionEnabled(false);value.setDesktopEditorial(true);value.setDesktopImageUrl("/api/site/assets/campus-campaign.png");
  when(banners.findById(9L)).thenReturn(Optional.of(value));when(banners.saveAndFlush(any())).thenAnswer(i->i.getArgument(0));
  service.saveBanner(9L,input("/uploads/goods/actual.png","",null,null));
  assertThat(value.getPlacement()).isEqualTo("AUTH");assertThat(value.getMotionEnabled()).isFalse();assertThat(value.getDesktopEditorial()).isTrue();assertThat(value.getDesktopImageUrl()).endsWith("campus-campaign.png");
  service.saveBanner(9L,new BannerInput("社区新宣传","新文案","/api/site/assets/campus-campaign.png","/uploads/posts/actual.mp4","/pages/community/index","校园社区","去看看","DARK",2,BannerStatus.ENABLED,null,null,"COMMUNITY",true,false,""));
  assertThat(value.getPlacement()).isEqualTo("COMMUNITY");assertThat(value.getMotionEnabled()).isTrue();assertThat(value.getDesktopEditorial()).isFalse();assertThat(value.getDesktopImageUrl()).isEmpty();assertThat(value.getVideoUrl()).endsWith("actual.mp4");
 }
 @Test void independentWebShowcasePlacementIsAcceptedAndRetained(){
  when(banners.saveAndFlush(any())).thenAnswer(i->i.getArgument(0));
  var saved=service.saveBanner(null,new BannerInput("网页轮播","","/uploads/goods/promo.jpg","","/pages/community/index","本期精选","浏览","LIGHT",1,BannerStatus.ENABLED,null,null,"SHOWCASE",true,false,""));
  assertThat(saved.getPlacement()).isEqualTo("SHOWCASE");assertThat(saved.getMotionEnabled()).isTrue();assertThat(saved.getLinkUrl()).isEqualTo("/pages/community/index");
 }
 @Test void invalidPlacementAndPrivateDesktopMediaAreRejected(){
  assertThatThrownBy(()->service.saveBanner(null,new BannerInput("宣传","","/api/site/assets/campus-campaign.png","","","","","DARK",0,BannerStatus.ENABLED,null,null,"PRIVATE",true,false,""))).isInstanceOf(BusinessException.class);
  assertThatThrownBy(()->service.saveBanner(null,new BannerInput("宣传","","/api/site/assets/campus-campaign.png","","","","","DARK",0,BannerStatus.ENABLED,null,null,"AUTH",true,false,"/uploads/messages/private.png"))).isInstanceOf(BusinessException.class);
  verify(banners,never()).saveAndFlush(any());
 }
}
