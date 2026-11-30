package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;

/** 渠道失败需要向前端报错，但已记录的失败退款必须提交，供稳定退款号重试。 */
public class RefundChannelException extends BusinessException {
    public RefundChannelException() {
        super(ErrorCode.PAYMENT_FAILED, "退款尚未成功，失败记录已保存，可在售后管理中重试");
    }
}
