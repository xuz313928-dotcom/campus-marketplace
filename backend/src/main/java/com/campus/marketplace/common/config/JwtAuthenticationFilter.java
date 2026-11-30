package com.campus.marketplace.common.config;

import com.campus.marketplace.common.utils.JwtUtil;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.entity.Role;
import com.campus.marketplace.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.stream.Stream;

/**
 * JWT 认证过滤器
 * 
 * 拦截所有请求，从请求头中提取 JWT Token 并验证
 * 验证通过后将用户信息存入 SecurityContext
 * 
 * @author BaSui
 * @date 2025-10-25
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtUtil jwtUtil;
    private final RedisTemplate<String, Object> redisTemplate;
    private final UserRepository userRepository;
    private final JwtAuthenticationEntryPoint authenticationEntryPoint;

    private static final String TOKEN_PREFIX = "Bearer ";
    private static final String HEADER_NAME = "Authorization";

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        
        String token = extractToken(request);
        try {
            
            if (token != null && SecurityContextHolder.getContext().getAuthentication() == null) {
                // 验证 Token 是否在 Redis 中（检查是否已登出）
                String redisKey = "token:" + token;
                Boolean hasKey = redisTemplate.hasKey(redisKey);
                
                if (Boolean.TRUE.equals(hasKey)) {
                    // 从 Token 中提取用户信息
                    String username = jwtUtil.getUsernameFromToken(token);
                    
                    // 验证 Token 有效性
                    if (jwtUtil.validateToken(token, username)) {
                        // JWT 仅证明会话身份；角色、权限和账号状态以当前数据库为准。
                        // 管理员撤权后，旧 JWT 以及并发登录签发的旧权限 JWT 均不能继续越权。
                        User user = userRepository.findByIdWithRolesAndPermissions(jwtUtil.getUserIdFromToken(token))
                                .orElse(null);
                        if (user != null && user.isActive() && username.equals(user.getUsername())) {
                            List<String> roles = user.getRoles().stream().map(Role::getName).toList();
                            List<String> permissions = user.getRoles().stream()
                                    .flatMap(role -> role.getPermissions().stream())
                                    .map(permission -> permission.getName()).distinct().toList();
                            List<SimpleGrantedAuthority> authorities = Stream.concat(
                                    roles.stream(), permissions.stream()
                            ).distinct().map(SimpleGrantedAuthority::new).toList();

                            UsernamePasswordAuthenticationToken authentication =
                                    new UsernamePasswordAuthenticationToken(username, null, authorities);
                            authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                            SecurityContextHolder.getContext().setAuthentication(authentication);
                            log.debug("用户 {} 认证成功", username);
                        }
                    }
                }
            }
        } catch (Exception e) {
            log.error("JWT 认证失败", e);
        }
        
        // A supplied expired/revoked token is not a guest session. Return 401 so the
        // existing clients can refresh before reading account-dependent public details.
        String path = request.getRequestURI().substring(request.getContextPath().length());
        boolean loginRoute = path.startsWith("/auth/") || path.startsWith("/captcha/");
        if (token != null && !loginRoute && SecurityContextHolder.getContext().getAuthentication() == null) {
            authenticationEntryPoint.commence(request, response,
                    new BadCredentialsException("登录已过期，请重新登录"));
            return;
        }

        filterChain.doFilter(request, response);
    }

    /**
     * 从请求头中提取 Token
     */
    private String extractToken(HttpServletRequest request) {
        String bearerToken = request.getHeader(HEADER_NAME);
        
        if (StringUtils.hasText(bearerToken) && bearerToken.startsWith(TOKEN_PREFIX)) {
            return bearerToken.substring(TOKEN_PREFIX.length());
        }
        
        return null;
    }
}
