package com.campus.marketplace.service;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.GoodsRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;
import java.nio.file.*;
import java.util.Optional;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class PostMediaPolicyTest {
 @TempDir Path directory;
 @Test void onlyOwnApprovedGoodsCanBeLinked(){
  var repo=mock(GoodsRepository.class);var policy=new PostMediaPolicy(repo);
  var goods=Goods.builder().sellerId(2L).status(GoodsStatus.APPROVED).build();when(repo.findById(8L)).thenReturn(Optional.of(goods));
  assertThatThrownBy(()->policy.validate(1L,8L,null)).isInstanceOf(BusinessException.class);
  policy.validate(2L,8L,null);goods.setStatus(GoodsStatus.SOLD);
  assertThatThrownBy(()->policy.validate(2L,8L,null)).isInstanceOf(BusinessException.class);
 }
 @Test void videoMustBeAnExistingPublicPostUpload() throws Exception {
  var policy=new PostMediaPolicy(mock(GoodsRepository.class));ReflectionTestUtils.setField(policy,"uploadDir",directory.toString());
  for(String url:java.util.List.of("https://example.com/video.mp4","/uploads/messages/private.mp4","/uploads/posts/../../private.mp4","/uploads/posts/2026/11/03/missing.mp4"))
   assertThatThrownBy(()->policy.validate(1L,null,url)).isInstanceOf(BusinessException.class);
  var file=directory.resolve("posts/2026/11/03/clip.mp4");Files.createDirectories(file.getParent());Files.write(file,new byte[]{1});
  policy.validate(1L,null,"/uploads/posts/2026/11/03/clip.mp4");
 }
 @Test void declaredMp4MustHaveRealContainerSignature(){
  var security=new com.campus.marketplace.service.impl.FileSecurityServiceImpl();
  assertThatThrownBy(()->security.validateFileMagicNumber(new org.springframework.mock.web.MockMultipartFile("file","a.mp4","video/mp4","pretend video".getBytes()))).isInstanceOf(IllegalArgumentException.class);
  byte[] header=new byte[]{0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0};
  security.validateFileMagicNumber(new org.springframework.mock.web.MockMultipartFile("file","a.mp4","video/mp4",header));
 }
}
