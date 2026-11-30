package com.campus.marketplace.common.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** 卖家提交虚拟商品交付说明。 */
public record VirtualDeliveryRequest(
        @NotBlank(message = "请填写交付说明")
        @Size(min = 2, max = 1000, message = "交付说明长度需在2至1000个字符之间")
        String deliveryNote
) {}
