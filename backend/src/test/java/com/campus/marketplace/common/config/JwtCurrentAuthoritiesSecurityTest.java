package com.campus.marketplace.common.config;

import com.campus.marketplace.common.dto.request.UpdateUserRolesRequest;
import com.campus.marketplace.common.entity.Permission;
import com.campus.marketplace.common.entity.Role;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.UserStatus;
import com.campus.marketplace.common.utils.JwtUtil;
import com.campus.marketplace.repository.PermissionRepository;
import com.campus.marketplace.repository.RoleRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.impl.RoleServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.web.ServerProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.context.web.WebAppConfiguration;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;

/** 真实签名 JWT 与生产安全过滤链：角色变更无需等待旧 JWT 过期。 */
@WebAppConfiguration
@TestPropertySource(properties = {
        "jwt.secret=current-authorities-test-only-secret-key-123456789",
        "jwt.expiration=3600000",
        "jwt.refresh-expiration=604800000"
})
@SpringJUnitConfig(JwtCurrentAuthoritiesSecurityTest.Config.class)
class JwtCurrentAuthoritiesSecurityTest {
    @Autowired WebApplicationContext context;
    @Autowired JwtUtil jwt;
    @Autowired RedisTemplate<String, Object> redis;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PermissionRepository permissions;
    @Autowired RoleServiceImpl roleService;
    MockMvc mvc;
    User user;
    Role admin;
    Role student;
    String oldAdminToken;

    @BeforeEach void setup() {
        reset(redis, users, roles, permissions);
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        admin = Role.builder().name("ROLE_ADMIN").permissions(new LinkedHashSet<>()).build();
        admin.setId(1L);
        student = Role.builder().name("ROLE_STUDENT").permissions(new LinkedHashSet<>()).build();
        student.setId(2L);
        user = User.builder().username("role-change-fixture").status(UserStatus.ACTIVE)
                .roles(new LinkedHashSet<>(Set.of(admin))).build();
        user.setId(29L);
        oldAdminToken = jwt.generateToken(29L, user.getUsername(), List.of("ROLE_ADMIN"), List.of("trade:inspect"));
        when(redis.hasKey("token:" + oldAdminToken)).thenReturn(true);
        when(users.findByIdWithRolesAndPermissions(29L)).thenReturn(Optional.of(user));
    }

    @Test void demotionThroughRoleServiceImmediatelyBlocksTheSameOldAdminJwt() throws Exception {
        mvc.perform(get("/admin/trades").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isOk());
        when(roles.findByNameWithPermissions("ROLE_STUDENT")).thenReturn(Optional.of(student));
        when(users.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        roleService.updateUserRoles(29L, new UpdateUserRolesRequest(Set.of("ROLE_STUDENT")));

        assertEquals(List.of("ROLE_ADMIN"), jwt.getRolesFromToken(oldAdminToken));
        mvc.perform(get("/admin/trades").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isForbidden());
        mvc.perform(get("/users/profile").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isOk());
    }

    @Test void concurrentOldRoleTokenCannotRestoreTheRemovedDatabaseRole() throws Exception {
        user.getRoles().clear();
        user.addRole(student);
        String lateToken = jwt.generateToken(29L, user.getUsername(), List.of("ROLE_ADMIN"), List.of("trade:inspect"));
        when(redis.hasKey("token:" + lateToken)).thenReturn(true);

        mvc.perform(get("/admin/trades").header("Authorization", "Bearer " + lateToken)).andExpect(status().isForbidden());
        mvc.perform(get("/admin/permission-probe").header("Authorization", "Bearer " + lateToken)).andExpect(status().isForbidden());
    }

    @Test void permissionRemovalImmediatelyChangesAuthorizationWithoutChangingTheRole() throws Exception {
        Permission permission = Permission.builder().name("trade:inspect").build();
        permission.setId(3L);
        admin.addPermission(permission);
        mvc.perform(get("/admin/permission-probe").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isOk());

        admin.removePermission(permission);

        mvc.perform(get("/admin/permission-probe").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isForbidden());
        mvc.perform(get("/admin/trades").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isOk());
    }

    @ParameterizedTest
    @EnumSource(value = UserStatus.class, names = {"BANNED", "DELETED"})
    void inactiveUsersCannotUseAnOtherwiseValidWhitelistedToken(UserStatus status) throws Exception {
        user.setStatus(status);
        mvc.perform(get("/users/profile").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isUnauthorized());
        mvc.perform(get("/admin/trades").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isUnauthorized());
    }

    @Test void missingUserCannotAuthenticateWithAnOldToken() throws Exception {
        when(users.findByIdWithRolesAndPermissions(29L)).thenReturn(Optional.empty());
        mvc.perform(get("/admin/trades").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isUnauthorized());
    }

    @Test void tokenIdentityMustMatchTheCurrentDatabaseUsername() throws Exception {
        user.setUsername("different-account-name");
        mvc.perform(get("/admin/trades").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isUnauthorized());
    }

    @Test void loggedOutTokensStillFailBeforeLoadingUserAuthorities() throws Exception {
        when(redis.hasKey("token:" + oldAdminToken)).thenReturn(false);
        mvc.perform(get("/admin/trades").header("Authorization", "Bearer " + oldAdminToken)).andExpect(status().isUnauthorized());
        verify(users, never()).findByIdWithRolesAndPermissions(any());
    }

    @Test void optionalAuthenticationPreservesValidIdentityAndAllowsTrueGuests() throws Exception {
        mvc.perform(get("/goods/optional-auth-probe")).andExpect(status().isOk()).andExpect(content().string("guest"));
        mvc.perform(get("/goods/optional-auth-probe").header("Authorization", "Bearer " + oldAdminToken))
                .andExpect(status().isOk()).andExpect(content().string(user.getUsername()));
    }

    @Test void revokedBearerMustNotSilentlyBecomeAGuestOnPublicReads() throws Exception {
        when(redis.hasKey("token:" + oldAdminToken)).thenReturn(false);
        mvc.perform(get("/goods/optional-auth-probe").header("Authorization", "Bearer " + oldAdminToken))
                .andExpect(status().isUnauthorized());
    }

    @Test void expiredBearerMustTriggerRefreshInsteadOfAnonymousProductAccess() throws Exception {
        Object previous = org.springframework.test.util.ReflectionTestUtils.getField(jwt, "expiration");
        String expired;
        try {
            org.springframework.test.util.ReflectionTestUtils.setField(jwt, "expiration", -60000L);
            expired = jwt.generateToken(29L, user.getUsername(), List.of("ROLE_STUDENT"), List.of());
        } finally { org.springframework.test.util.ReflectionTestUtils.setField(jwt, "expiration", previous); }
        when(redis.hasKey("token:" + expired)).thenReturn(true);
        mvc.perform(get("/goods/optional-auth-probe").header("Authorization", "Bearer " + expired))
                .andExpect(status().isUnauthorized());
    }

    @Test void staleBearerDoesNotBlockStartingANewLogin() throws Exception {
        when(redis.hasKey("token:" + oldAdminToken)).thenReturn(false);
        mvc.perform(get("/auth/session-probe").header("Authorization", "Bearer " + oldAdminToken))
                .andExpect(status().isOk()).andExpect(content().string("login"));
        mvc.perform(get("/captcha/image").header("Authorization", "Bearer " + oldAdminToken))
                .andExpect(status().isOk()).andExpect(content().string("login"));
    }

    @RestController static class AuthorizationProbe {
        @GetMapping("/goods/optional-auth-probe")
        public String optionalAuth(java.security.Principal principal) { return principal == null ? "guest" : principal.getName(); }
        @GetMapping({"/auth/session-probe", "/captcha/image"})
        public String loginProbe() { return "login"; }
        @GetMapping("/admin/trades") @PreAuthorize("hasRole('ADMIN')")
        public String trades() { return "inspection"; }
        @GetMapping("/admin/permission-probe") @PreAuthorize("hasAuthority('trade:inspect')")
        public String permissions() { return "permitted"; }
        @GetMapping("/users/profile")
        public String profile() { return "current-user"; }
    }

    @Configuration @EnableWebMvc
    @Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtAuthenticationEntryPoint.class,
            JwtAccessDeniedHandler.class, AuthorizationProbe.class, RoleServiceImpl.class})
    static class Config {
        @Bean ServerProperties serverProperties() { return new ServerProperties(); }
        @Bean JwtUtil jwtUtil() { return new JwtUtil(); }
        @Bean @SuppressWarnings("unchecked")
        RedisTemplate<String, Object> redisTemplate() { return mock(RedisTemplate.class); }
        @Bean UserRepository userRepository() { return mock(UserRepository.class); }
        @Bean RoleRepository roleRepository() { return mock(RoleRepository.class); }
        @Bean PermissionRepository permissionRepository() { return mock(PermissionRepository.class); }
        @Bean UserDetailsService userDetailsService() { return new InMemoryUserDetailsManager(); }
    }
}
