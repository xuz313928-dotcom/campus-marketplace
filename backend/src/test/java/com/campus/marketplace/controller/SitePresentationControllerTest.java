package com.campus.marketplace.controller;
import com.campus.marketplace.common.dto.PresentationDtos.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.service.*;
import org.junit.jupiter.api.*;
import org.springframework.context.annotation.*;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.List;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class SitePresentationControllerTest {
 @Configuration @EnableMethodSecurity static class Config {
  @Bean SitePresentationService service(){return mock(SitePresentationService.class);}
  @Bean FileService files(){return mock(FileService.class);}
  @Bean SitePresentationController controller(SitePresentationService s,FileService f){return new SitePresentationController(s,f);}
 }
 AnnotationConfigApplicationContext context;SitePresentationController controller;FileService files;SitePresentationService service;
 @BeforeEach void init(){context=new AnnotationConfigApplicationContext(Config.class);controller=context.getBean(SitePresentationController.class);files=context.getBean(FileService.class);service=context.getBean(SitePresentationService.class);}
 @AfterEach void close(){SecurityContextHolder.clearContext();context.close();}
 void role(String value){SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("tester","unused",List.of(new SimpleGrantedAuthority(value))));}
 @Test void studentCannotReadAdministrationOrUploadOrChangeBrand(){role("ROLE_USER");assertThatThrownBy(()->controller.administration()).isInstanceOf(AccessDeniedException.class);assertThatThrownBy(()->controller.saveBrand(new Branding("站点","/uploads/goods/l.png","/uploads/goods/i.png",0L))).isInstanceOf(AccessDeniedException.class);assertThatThrownBy(()->controller.upload(new MockMultipartFile("file","logo.png","image/png",new byte[]{1}))).isInstanceOf(AccessDeniedException.class);verifyNoInteractions(files,service);}
 @Test void anonymousPublicViewDoesNotNeedAdminSession(){controller.publicView();verify(service).publicPresentation();verifyNoInteractions(files);}
 @Test void adminImageAndVideoUseExistingPublicStoragePolicies() throws Exception {role("ROLE_ADMIN");var image=new MockMultipartFile("file","logo.png","image/png",new byte[]{1});var video=new MockMultipartFile("file","campaign.mp4","video/mp4",new byte[]{1});when(files.uploadFile(image,"goods")).thenReturn("/uploads/goods/logo.png");when(files.uploadFile(video,"post")).thenReturn("/uploads/posts/campaign.mp4");assertThat(controller.upload(image).getData().get("url")).isEqualTo("/uploads/goods/logo.png");assertThat(controller.upload(video).getData().get("url")).isEqualTo("/uploads/posts/campaign.mp4");}
 @Test void uploadedHtmlAndSvgAreRejectedBeforeStorage(){role("ROLE_ADMIN");for(String type:List.of("text/html","image/svg+xml","application/pdf")){var file=new MockMultipartFile("file","x",""+type,new byte[]{1});assertThatThrownBy(()->controller.upload(file)).isInstanceOf(BusinessException.class);}verifyNoInteractions(files);}
 @Test void publicArtworkIsAllowlistedAndAvailableWithoutAdmin() throws Exception {var image=controller.asset("campus-campaign.png");assertThat(image.getHeaders().getContentType()).isEqualTo(org.springframework.http.MediaType.IMAGE_PNG);assertThat(image.getBody().exists()).isTrue();assertThat(controller.asset("market-launch.svg").getBody().exists()).isTrue();assertThatThrownBy(()->controller.asset("../secret.png")).isInstanceOf(BusinessException.class);}
}
