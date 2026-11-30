package com.campus.marketplace.common.enums;

/**
 * 配送方式
 * - FACE_TO_FACE: 面交，当面交接，无需快递信息
 * - EXPRESS: 快递，需要收货人/电话/地址
 * - VIRTUAL: 虚拟商品，卖家提交交付说明，买家确认后完成
 */
public enum DeliveryMethod {
    FACE_TO_FACE,
    EXPRESS,
    VIRTUAL
}
