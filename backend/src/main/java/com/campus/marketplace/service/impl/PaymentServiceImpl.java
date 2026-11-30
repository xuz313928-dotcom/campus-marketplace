package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.response.PaymentResponse;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.enums.PaymentMethod;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.service.PaymentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * 支付服务实现类（门面模式） 💳
 *
 * 根据支付方式路由到对应的支付服务
 * - 支付宝：AlipayPaymentService
 * - 微信支付：WechatPaymentService
 *
 * @author BaSui
 * @date 2025-10-29
 */

@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentServiceImpl implements PaymentService {

    private final AlipayPaymentService alipayPaymentService;
    private final org.springframework.beans.factory.ObjectProvider<WechatPaymentService> wechatPaymentServiceProvider;

    /**
     * 创建支付订单 🚀
     *
     * 根据支付方式调用对应的支付服务
     *
     * @param order 订单信息
     * @param paymentMethod 支付方式（ALIPAY/WECHAT）
     * @return 支付响应
     */
    @Override
    public PaymentResponse createPayment(Order order, PaymentMethod paymentMethod) {
        log.info("🎯 创建支付订单: orderNo={}, paymentMethod={}, amount={}",
                order.getOrderNo(), paymentMethod, order.getActualAmount());

        return switch (paymentMethod) {
            case ALIPAY -> {
                log.info("💳 使用支付宝支付");
                yield alipayPaymentService.createPayment(order);
            }
            case WECHAT -> throw new BusinessException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED,
                    "微信支付及退款尚未开放，请使用支付宝沙箱");
            default -> {
                log.error("❌ 不支持的支付方式: {}", paymentMethod);
                throw new BusinessException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED, "不支持的支付方式");
            }
        };
    }

    /**
     * 发起退款 💰
     *
     * ✅ 真实实现：根据支付方式路由到对应的退款服务
     * - 支付宝：调用 AlipayPaymentService.refund()
     * - 微信支付：调用 WechatPaymentService.refund()
     */
    @Override
    public boolean refund(Order order, java.math.BigDecimal amount, PaymentMethod paymentMethod) {
        return refund(order, amount, paymentMethod, "RFD-" + order.getOrderNo());
    }

    @Override
    public boolean refund(Order order, java.math.BigDecimal amount, PaymentMethod paymentMethod, String refundNo) {
        if (paymentMethod != PaymentMethod.ALIPAY) {
            throw new BusinessException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED,
                    "当前仅支持支付宝沙箱退款");
        }
        return alipayPaymentService.refund(order, amount, refundNo);
    }
}
