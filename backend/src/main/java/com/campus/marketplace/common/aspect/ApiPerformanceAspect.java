package com.campus.marketplace.common.aspect;

import com.campus.marketplace.common.entity.ApiPerformanceLog;
import com.campus.marketplace.service.ApiPerformanceLogWriter;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import java.util.concurrent.TimeUnit;

/** API 性能监控。写入跨独立 Bean 代理开启新事务，日志失败不会改变业务结果。 */
@Slf4j
@Aspect
@Component
@RequiredArgsConstructor
public class ApiPerformanceAspect {
    private final ApiPerformanceLogWriter logWriter;
    private static final long SLOW_API_THRESHOLD = 1000L;

    @Around("execution(* com.campus.marketplace.controller..*.*(..))")
    public Object monitorApiPerformance(ProceedingJoinPoint joinPoint) throws Throwable {
        long started = System.nanoTime();
        boolean success = false;
        try {
            Object result = joinPoint.proceed();
            success = true;
            return result;
        } finally {
            // 包含请求元数据读取与新事务提交在内的异常，都在业务事务之外处理。
            try {
                long duration = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
                var attributes = RequestContextHolder.getRequestAttributes();
                if (attributes instanceof ServletRequestAttributes servletAttributes) {
                    HttpServletRequest request = servletAttributes.getRequest();
                    ApiPerformanceLog entry = ApiPerformanceLog.builder()
                            .httpMethod(limit(request.getMethod(), 10))
                            .apiPath(limit(request.getRequestURI(), 200))
                            .responseTime((int) Math.min(Integer.MAX_VALUE, duration))
                            .statusCode(success ? 200 : 500)
                            .ipAddress(getClientIp(request))
                            .build();
                    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
                    String username = null;
                    if (authentication != null && authentication.isAuthenticated()
                            && !(authentication instanceof AnonymousAuthenticationToken)) {
                        Object principal = authentication.getPrincipal();
                        if (principal instanceof Number id) entry.setUserId(id.longValue());
                        else if (principal instanceof UserDetails user) username = user.getUsername();
                        else if (principal instanceof String name && !"anonymousUser".equals(name)) username = name;
                    }
                    logWriter.persist(entry, username);
                    if (duration > SLOW_API_THRESHOLD) {
                        log.warn("慢 API: {} {}, 耗时={}ms", entry.getHttpMethod(), entry.getApiPath(), duration);
                    }
                }
            } catch (Exception logFailure) {
                log.warn("性能日志写入失败，业务响应保持原结果", logFailure);
            }
        }
    }

    private static String getClientIp(HttpServletRequest request) {
        String ip = request.getHeader("X-Forwarded-For");
        if (ip == null || ip.isBlank() || "unknown".equalsIgnoreCase(ip)) ip = request.getRemoteAddr();
        if (ip != null && ip.contains(",")) ip = ip.substring(0, ip.indexOf(','));
        return limit(ip == null ? null : ip.trim(), 50);
    }

    private static String limit(String value, int maximum) {
        return value == null ? null : value.substring(0, Math.min(maximum, value.length()));
    }
}
