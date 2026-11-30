package com.campus.marketplace.common.config.init;
import com.campus.marketplace.common.entity.Permission;
import com.campus.marketplace.common.entity.Role;
import com.campus.marketplace.common.security.PermissionCodes;
import com.campus.marketplace.common.security.RoleDefinition;
import com.campus.marketplace.repository.PermissionRepository;
import com.campus.marketplace.repository.RoleRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.*;
import java.util.stream.Collectors;

/** 只初始化系统权限字典；账号、商品、交易等业务记录由实际操作产生。 */
@Configuration
@RequiredArgsConstructor
public class ReferenceDataInitializer {
    private final RoleRepository roleRepository;
    private final PermissionRepository permissionRepository;
    private final TransactionTemplate transactionTemplate;
    @Bean @Order(200)
    public ApplicationRunner initializeReferenceData() {
        return args -> transactionTemplate.executeWithoutResult(status -> seedRolesAndPermissions());
    }
    private Map<String, Role> seedRolesAndPermissions() {
        Map<String, Permission> permissionCache = ensurePermissions();
        Map<String, Role> roleCache = new LinkedHashMap<>();

        for (RoleDefinition definition : RoleDefinition.values()) {
            Role role = roleRepository.findByNameWithPermissions(definition.getRoleName())
                    .orElseGet(() -> roleRepository.save(
                            Role.builder()
                                    .name(definition.getRoleName())
                                    .description(definition.getDescription())
                                    .build()
                    ));

            boolean updated = false;
            if (role.getDescription() == null && definition.getDescription() != null) {
                role.setDescription(definition.getDescription());
                updated = true;
            }

            Set<String> requiredPermissions = definition.getPermissions();
            if (!requiredPermissions.isEmpty()) {
                Set<String> currentCodes = role.getPermissions().stream()
                        .map(Permission::getName)
                        .collect(Collectors.toSet());
                for (String code : requiredPermissions) {
                    if (currentCodes.contains(code)) {
                        continue;
                    }
                    Permission permission = permissionCache.get(code);
                    if (permission != null) {
                        role.addPermission(permission);
                        updated = true;
                    }
                }
            }

            if (updated) {
                role = roleRepository.save(role);
            }
            roleCache.put(role.getName(), role);
        }

        return roleCache;
    }

    private Map<String, Permission> ensurePermissions() {
        Map<String, Permission> cache = new LinkedHashMap<>();
        for (String code : PermissionCodes.allCodes()) {
            Permission permission = permissionRepository.findByName(code)
                    .orElseGet(() -> permissionRepository.save(
                            Permission.builder()
                                    .name(code)
                                    .description(PermissionCodes.descriptionOf(code))
                                    .build()
                    ));
            String description = PermissionCodes.descriptionOf(code);
            if (description != null && !description.equals(permission.getDescription())) {
                permission.setDescription(description);
                permission = permissionRepository.save(permission);
            }
            cache.put(code, permission);
        }
        return cache;
    }

}
