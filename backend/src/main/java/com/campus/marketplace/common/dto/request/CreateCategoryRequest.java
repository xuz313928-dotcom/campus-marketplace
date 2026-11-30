package com.campus.marketplace.common.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 创建分类请求
 *
 * @author BaSui
 * @date 2025-10-29
 */

public record CreateCategoryRequest(
        @NotBlank(message = "分类名称不能为空")
        @Size(max = 50, message = "分类名称长度不能超过 50 个字符")
        String name,
        @Size(max = 200, message = "分类描述长度不能超过 200 个字符")
        String description,
        @Size(max = 500, message = "分类图标地址长度不能超过 500 个字符")
        String iconUrl,
        Boolean enabled,
        Long parentId,
        Integer sortOrder
) {
    /** 兼容旧调用方：图标与启用状态使用默认值。 */
    public CreateCategoryRequest(String name, String description, Long parentId, Integer sortOrder) {
        this(name, description, null, null, parentId, sortOrder);
    }
}
