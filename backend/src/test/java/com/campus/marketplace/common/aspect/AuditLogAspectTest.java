package com.campus.marketplace.common.aspect;

import com.campus.marketplace.common.dto.request.BanUserRequest;
import com.campus.marketplace.common.entity.BanLog;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.UserStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.BanLogRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.UserService;
import com.campus.marketplace.service.impl.UserServiceImpl;
import org.springframework.aop.aspectj.annotation.AspectJProxyFactory;
import org.springframework.aop.support.AopUtils;
import java.util.Optional;
import com.campus.marketplace.common.enums.AuditActionType;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.service.AuditLogService;
import org.aspectj.lang.ProceedingJoinPoint;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("AuditLogAspect 单元测试")
class AuditLogAspectTest {

    @Mock
    private AuditLogService auditLogService;

    @Mock
    private ProceedingJoinPoint joinPoint;

    @InjectMocks
    private AuditLogAspect aspect;

    @Mock
    private UserRepository userRepository;

    @Mock
    private BanLogRepository banLogRepository;

    @InjectMocks
    private UserServiceImpl userService;

    @AfterEach
    void cleanContext() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    @DisplayName("用户封禁成功时记录审计日志")
    void auditUserBan_successful() throws Throwable {
        when(joinPoint.getArgs()).thenReturn(new Object[]{new BanUserRequest(123L, "违规发布", 7)});
        when(joinPoint.proceed()).thenReturn(null);

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-Forwarded-For", "10.0.0.1");
        request.addHeader("User-Agent", "JUnit");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        try (MockedStatic<SecurityUtil> securityUtil = mockStatic(SecurityUtil.class)) {
            securityUtil.when(SecurityUtil::getCurrentUsername).thenReturn("admin");

            aspect.auditUserBan(joinPoint);
        }

        verify(auditLogService).logActionAsync(
                isNull(),
                eq("admin"),
                eq(AuditActionType.USER_BAN),
                eq("User"),
                eq(123L),
                eq("封禁用户: 违规发布；封禁天数: 7天"),
                eq("SUCCESS"),
                eq("10.0.0.1"),
                eq("JUnit")
        );
    }

    @Test
    @DisplayName("用户封禁失败时记录失败原因并抛出异常")
    void auditUserBan_failure() throws Throwable {
        when(joinPoint.getArgs()).thenReturn(new Object[]{new BanUserRequest(456L, "恶意刷单", 0)});
        doThrow(new RuntimeException("数据库异常")).when(joinPoint).proceed();

        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));

        try (MockedStatic<SecurityUtil> securityUtil = mockStatic(SecurityUtil.class)) {
            securityUtil.when(SecurityUtil::getCurrentUsername).thenReturn("root");

            assertThatThrownBy(() -> aspect.auditUserBan(joinPoint))
                    .isInstanceOf(RuntimeException.class)
                    .hasMessage("数据库异常");
        }

        ArgumentCaptor<String> detailCaptor = ArgumentCaptor.forClass(String.class);
        verify(auditLogService, times(1)).logActionAsync(
                isNull(),
                eq("root"),
                eq(AuditActionType.USER_BAN),
                eq("User"),
                eq(456L),
                detailCaptor.capture(),
                eq("FAILED"),
                eq("127.0.0.1"),
                isNull()
        );
        assertThat(detailCaptor.getValue()).contains("恶意刷单", "封禁天数: 0（永久）", "数据库异常");
    }

    @Test
    @DisplayName("物品审核通过时记录审计日志")
    void auditGoodsApprove_successful() throws Throwable {
        when(joinPoint.getArgs()).thenReturn(new Object[]{789L, true});
        when(joinPoint.proceed()).thenReturn(null);

        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));

        try (MockedStatic<SecurityUtil> securityUtil = mockStatic(SecurityUtil.class)) {
            securityUtil.when(SecurityUtil::getCurrentUsername).thenReturn("manager");

            aspect.auditGoodsApprove(joinPoint);
        }

        verify(auditLogService).logActionAsync(
                isNull(),
                eq("manager"),
                eq(AuditActionType.GOODS_APPROVE),
                eq("Goods"),
                eq(789L),
                eq("审核通过"),
                eq("SUCCESS"),
                eq("127.0.0.1"),
                isNull()
        );
    }

    @Test
    @DisplayName("举报处理失败时记录失败详情")
    void auditReportHandle_failure() throws Throwable {
        when(joinPoint.getArgs()).thenReturn(new Object[]{999L, false});
        doThrow(new RuntimeException("外部服务异常")).when(joinPoint).proceed();

        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));

        try (MockedStatic<SecurityUtil> securityUtil = mockStatic(SecurityUtil.class)) {
            securityUtil.when(SecurityUtil::getCurrentUsername).thenReturn("auditor");

            assertThatThrownBy(() -> aspect.auditReportHandle(joinPoint))
                    .isInstanceOf(RuntimeException.class)
                    .hasMessage("外部服务异常");
        }

        ArgumentCaptor<String> detailCaptor = ArgumentCaptor.forClass(String.class);
        verify(auditLogService).logActionAsync(
                isNull(),
                eq("auditor"),
                eq(AuditActionType.REPORT_HANDLE),
                eq("Report"),
                eq(999L),
                detailCaptor.capture(),
                eq("FAILED"),
                eq("127.0.0.1"),
                isNull()
        );
        assertThat(detailCaptor.getValue()).contains("外部服务异常");
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(ints = {0, 7})
    @DisplayName("实际 Spring AOP 代理接受单个封禁 DTO 并完成封禁与成功审计")
    void realServiceProxyAuditsActualBanRequestSignature(int days) {
        User admin = user(999L);
        User target = user(123L);
        BanUserRequest request = new BanUserRequest(123L, "发布违规商品", days);
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(admin));
        when(userRepository.lockById(123L)).thenReturn(Optional.of(target));
        UserService proxy = proxiedUserService();

        try (MockedStatic<SecurityUtil> securityUtil = mockStatic(SecurityUtil.class)) {
            securityUtil.when(SecurityUtil::getCurrentUsername).thenReturn("admin");
            proxy.banUser(request);
        }

        assertThat(target.getStatus()).isEqualTo(UserStatus.BANNED);
        ArgumentCaptor<BanLog> ban = ArgumentCaptor.forClass(BanLog.class);
        verify(banLogRepository).save(ban.capture());
        assertThat(ban.getValue().getUserId()).isEqualTo(123L);
        assertThat(ban.getValue().getReason()).isEqualTo(request.reason());
        assertThat(ban.getValue().getDays()).isEqualTo(days);
        ArgumentCaptor<String> details = ArgumentCaptor.forClass(String.class);
        verify(auditLogService).logActionAsync(isNull(), eq("admin"), eq(AuditActionType.USER_BAN),
                eq("User"), eq(123L), details.capture(), eq("SUCCESS"), isNull(), isNull());
        assertThat(details.getValue()).contains(request.reason(), "封禁天数: " + days);
        if (days == 0) assertThat(details.getValue()).contains("永久");
    }

    @Test
    @DisplayName("实际代理将业务异常原样抛出且审计保留封禁原因与天数")
    void realServiceProxyPreservesBusinessFailureAndAuditsIt() {
        BusinessException failure = new BusinessException(ErrorCode.USER_NOT_FOUND);
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user(999L)));
        when(userRepository.lockById(123L)).thenThrow(failure);
        UserService proxy = proxiedUserService();

        try (MockedStatic<SecurityUtil> securityUtil = mockStatic(SecurityUtil.class)) {
            securityUtil.when(SecurityUtil::getCurrentUsername).thenReturn("admin");
            assertThatThrownBy(() -> proxy.banUser(new BanUserRequest(123L, "发布违规商品", 7)))
                    .isSameAs(failure);
        }

        verify(userRepository, never()).save(any(User.class));
        verify(banLogRepository, never()).save(any(BanLog.class));
        ArgumentCaptor<String> details = ArgumentCaptor.forClass(String.class);
        verify(auditLogService).logActionAsync(isNull(), eq("admin"), eq(AuditActionType.USER_BAN),
                eq("User"), eq(123L), details.capture(), eq("FAILED"), isNull(), isNull());
        assertThat(details.getValue()).contains("发布违规商品", "封禁天数: 7", "失败原因:", failure.getMessage());
    }

    @Test
    @DisplayName("实际代理中的审计写入异常不改变已完成的封禁结果")
    void realServiceProxyKeepsSuccessfulBanWhenAuditSinkFails() {
        User target = user(123L);
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user(999L)));
        when(userRepository.lockById(123L)).thenReturn(Optional.of(target));
        doThrow(new IllegalStateException("审计服务暂不可用")).when(auditLogService)
                .logActionAsync(isNull(), eq("admin"), eq(AuditActionType.USER_BAN),
                        eq("User"), eq(123L), anyString(), eq("SUCCESS"), isNull(), isNull());
        UserService proxy = proxiedUserService();

        try (MockedStatic<SecurityUtil> securityUtil = mockStatic(SecurityUtil.class)) {
            securityUtil.when(SecurityUtil::getCurrentUsername).thenReturn("admin");
            proxy.banUser(new BanUserRequest(123L, "发布违规商品", 7));
        }

        assertThat(target.getStatus()).isEqualTo(UserStatus.BANNED);
        verify(banLogRepository).save(any(BanLog.class));
        verify(auditLogService).logActionAsync(isNull(), eq("admin"), eq(AuditActionType.USER_BAN),
                eq("User"), eq(123L), anyString(), eq("SUCCESS"), isNull(), isNull());
    }

    private UserService proxiedUserService() {
        AspectJProxyFactory factory = new AspectJProxyFactory(userService);
        factory.addAspect(aspect);
        UserService proxy = factory.getProxy();
        assertThat(AopUtils.isAopProxy(proxy)).isTrue();
        return proxy;
    }

    private static User user(Long id) {
        User user = User.builder().username(id == 999L ? "admin" : "seller")
                .status(UserStatus.ACTIVE).build();
        user.setId(id);
        return user;
    }
}
