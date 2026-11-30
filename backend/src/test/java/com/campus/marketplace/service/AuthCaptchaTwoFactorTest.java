package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.request.LoginRequest;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.UserStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.utils.CryptoUtil;
import com.campus.marketplace.common.utils.JwtUtil;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.impl.AuthServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import java.util.Optional;
import java.util.Set;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class AuthCaptchaTwoFactorTest {
    final UserRepository users=mock(UserRepository.class);
    final PasswordEncoder passwords=mock(PasswordEncoder.class);
    final JwtUtil jwt=mock(JwtUtil.class);
    final RedisTemplate<String,Object> redis=mock(RedisTemplate.class);
    final ValueOperations<String,Object> values=mock(ValueOperations.class);
    final CaptchaService captcha=mock(CaptchaService.class);
    final TwoFactorAuthService twoFactor=mock(TwoFactorAuthService.class);
    final CryptoUtil crypto=mock(CryptoUtil.class);
    AuthServiceImpl service;
    User user;

    @BeforeEach void setup() {
        service=new AuthServiceImpl(users,null,passwords,jwt,redis,null,crypto,captcha,twoFactor,
                mock(LoginNotificationService.class),mock(UserService.class));
        ReflectionTestUtils.setField(service,"jwtExpiration",900000L);
        user=User.builder().username("student").password("encoded").status(UserStatus.ACTIVE)
                .roles(Set.of()).twoFactorEnabled(false).build(); user.setId(7L);
        when(users.findByUsernameWithRoles("student")).thenReturn(Optional.of(user));
        when(passwords.matches("secret","encoded")).thenReturn(true);
        when(redis.opsForValue()).thenReturn(values);
        when(jwt.generateToken(anyLong(),anyString(),anyList(),anyList())).thenReturn("access-test");
        when(jwt.generateRefreshToken(anyLong(),anyString())).thenReturn("refresh-test");
    }
    LoginRequest request(String token,String code) {
        return new LoginRequest("student","secret",token,null,null,null,null,null,code);
    }
    @Test void ordinaryUserCannotSkipCaptchaBySupplyingArbitraryTwoFactorCode() {
        assertThatThrownBy(()->service.login(request(null,"123456"),null))
                .isInstanceOfSatisfying(BusinessException.class,e->assertThat(e.getCode()).isEqualTo(ErrorCode.CAPTCHA_ERROR.getCode()));
        verifyNoInteractions(passwords,twoFactor,jwt);
    }
    @Test void ordinaryUserStillRequiresValidCaptchaWithTwoFactorField() {
        when(captcha.verifyCaptchaToken("invalid")).thenReturn(false);
        assertThatThrownBy(()->service.login(request("invalid","123456"),null)).isInstanceOf(BusinessException.class);
        verify(captcha).verifyCaptchaToken("invalid"); verifyNoInteractions(passwords,twoFactor,jwt);
    }
    @Test void ordinaryUserWithValidCaptchaCanLoginEvenIfClientSendsExtraCode() {
        when(captcha.verifyCaptchaToken("valid")).thenReturn(true);
        assertThat(service.login(request("valid","123456"),null).getAccessToken()).isEqualTo("access-test");
        verify(captcha).verifyCaptchaToken("valid"); verifyNoInteractions(twoFactor);
    }
    @Test void enabledUserMustPassRealTotpBeforeTokensAreIssuedWithoutCaptcha() {
        user.setTwoFactorEnabled(true); when(twoFactor.verify2FACode(7L,"123456")).thenReturn(true);
        assertThat(service.login(request(null,"123456"),null).getAccessToken()).isEqualTo("access-test");
        verifyNoInteractions(captcha); verify(passwords).matches("secret","encoded");
        verify(twoFactor).verify2FACode(7L,"123456"); verify(twoFactor,never()).verifyRecoveryCode(anyLong(),anyString());
    }
    @Test void invalidTotpAndRecoveryCodeCannotIssueLoginTokens() {
        user.setTwoFactorEnabled(true);
        assertThatThrownBy(()->service.login(request(null,"wrong"),null)).isInstanceOf(BusinessException.class);
        verify(twoFactor).verify2FACode(7L,"wrong"); verify(twoFactor).verifyRecoveryCode(7L,"wrong");
        verifyNoInteractions(jwt,redis);
    }
    @Test void verifiedRecoveryCodeSupportsSecondStageLogin() {
        user.setTwoFactorEnabled(true); when(twoFactor.verifyRecoveryCode(7L,"recovery-code")).thenReturn(true);
        assertThat(service.login(request(null,"recovery-code"),null).getAccessToken()).isEqualTo("access-test");
        verifyNoInteractions(captcha);
    }
    @Test void enabledUserWithoutCodeMustPassCaptchaAndReceivesOnlyChallenge() {
        user.setTwoFactorEnabled(true); when(captcha.verifyCaptchaToken("valid")).thenReturn(true);
        when(jwt.generateTempToken(7L)).thenReturn("challenge");
        var response=service.login(request("valid",null),null);
        assertThat(response.getRequires2FA()).isTrue(); assertThat(response.getAccessToken()).isNull();
        verify(captcha).verifyCaptchaToken("valid"); verifyNoInteractions(twoFactor);
        verify(jwt,never()).generateToken(anyLong(),anyString(),anyList(),anyList());
    }
}
