package com.campus.marketplace.service;
import com.campus.marketplace.service.impl.NotificationServiceImpl;
import com.campus.marketplace.repository.NotificationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.List;
import static org.mockito.Mockito.*;
import static org.assertj.core.api.Assertions.assertThat;
@ExtendWith(MockitoExtension.class)
class NotificationUnreadServiceTest {
 @Mock NotificationRepository repository;
 @Mock RedisTemplate<String,Object> redis;
 @InjectMocks NotificationServiceImpl service;
 void login(){SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(7L,null,List.of()));}
 @AfterEach void cleanup(){SecurityContextHolder.clearContext();}
 @Test void badgeAlwaysUsesDatabaseEvenAfterCacheExpiryOrRollback(){
  login();when(repository.countUnreadByReceiverId(7L)).thenReturn(3L,2L,0L);
  assertThat(service.getUnreadCount()).isEqualTo(3);
  assertThat(service.getUnreadCount()).isEqualTo(2);
  assertThat(service.getUnreadCount()).isZero();
  verifyNoInteractions(redis);
 }
 @Test void readNeverDecrementsAnAbsentRedisCounter(){
  login();when(repository.markAsRead(7L,List.of(4L))).thenReturn(1,0);
  service.markAsRead(List.of(4L));service.markAsRead(List.of(4L));
  verifyNoInteractions(redis);
 }
 @Test void emptyReadIsANoOp(){login();service.markAsRead(List.of());verifyNoInteractions(repository,redis);}
}
