package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.response.UserProfileResponse;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.UserStatus;
import com.campus.marketplace.common.utils.EncryptUtil;
import com.campus.marketplace.repository.BanLogRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.algorithm.BayesianCredit;
import com.campus.marketplace.service.algorithm.BayesianCreditService;
import com.campus.marketplace.service.impl.UserServiceImpl;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.cache.annotation.AnnotationCacheOperationSource;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.cache.interceptor.CacheInterceptor;
import java.util.Optional;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UserProfileFreshnessTest {
    @Mock UserRepository users;
    @Mock BayesianCreditService credit;
    @Mock EncryptUtil encryption;
    @Mock BanLogRepository bans;
    @InjectMocks UserServiceImpl target;
    @Test void profileChangesAndSettledCreditAreReadAgainDespiteOldPublicProfileCache(){
        User user=User.builder().username("real-user").nickname("原昵称").build();user.setId(11L);
        when(users.findByIdWithRolesAndPermissions(11L)).thenReturn(Optional.of(user));
        when(credit.score(11L)).thenReturn(new BayesianCredit.Score(50,0,0,0,0,0,60,true),new BayesianCredit.Score(67,1,0,1,1,0,60,true));
        var cache=new ConcurrentMapCacheManager("user");cache.getCache("user").put(11L,UserProfileResponse.builder().username("stale").creditScore(99).build());
        var interceptor=new CacheInterceptor();interceptor.setCacheManager(cache);interceptor.setCacheOperationSources(new AnnotationCacheOperationSource());interceptor.afterPropertiesSet();interceptor.afterSingletonsInstantiated();
        var proxy=new ProxyFactory(target);proxy.addAdvice(interceptor);UserService service=(UserService)proxy.getProxy();
        assertThat(service.getUserProfile(11L).getCreditScore()).isEqualTo(50);
        user.setNickname("修改后的昵称");user.setStatus(UserStatus.BANNED);
        var updated=service.getUserProfile(11L);assertThat(updated.getNickname()).isEqualTo("修改后的昵称");assertThat(updated.getStatus()).isEqualTo("BANNED");assertThat(updated.getCreditScore()).isEqualTo(67);
        verify(users,times(2)).findByIdWithRolesAndPermissions(11L);verify(credit,times(2)).score(11L);
    }
}
