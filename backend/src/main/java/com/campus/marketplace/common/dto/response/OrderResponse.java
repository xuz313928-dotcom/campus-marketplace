package com.campus.marketplace.common.dto.response;

import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.enums.DeliveryMethod;
import lombok.Builder;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 订单响应 DTO
 * 
 * 返回给前端的订单信息
 * 
 * @author BaSui
 * @date 2025-10-27
 */
@Builder
public record OrderResponse(
        Long id,
        String orderNo,
        Long goodsId,
        String goodsTitle,
        String goodsImage,
        Long buyerId,
        String buyerUsername,
        Long sellerId,
        String sellerUsername,
        BigDecimal amount,
        BigDecimal discountAmount,
        BigDecimal actualAmount,
        OrderStatus status,
        String paymentMethod,
        LocalDateTime paymentTime,
        LocalDateTime createdAt,
        // ==================== 配送/收货信息 ====================
        DeliveryMethod deliveryMethod,
        String receiverName,
        String receiverPhone,
        String receiverAddress,
        String buyerNote,
        /**
         * 支付截止时间（由后端根据配置计算），用于前端倒计时显示
         */
        LocalDateTime paymentExpireAt,
        /**
         * 待支付超时阈值（分钟），用于前端说明文案
         */
        String viewerRole,
        Boolean hasReviewed,
        Boolean canReview,
        LocalDateTime reviewDeadline,
        java.util.List<com.campus.marketplace.common.entity.Review> reviews,
        LocalDateTime completedAt,
        LocalDateTime receiptConfirmedAt,
        LocalDateTime sellerDeliveryConfirmedAt,
        String sellerDeliveryNote,
        LocalDateTime autoReceiptAt,
        Boolean autoReceipt,
        Boolean completionBlocked,
        java.util.Map<String,Object> creditInfo,
        RefundProgress latestRefund,
        Integer timeoutMinutes
) {
    public record RefundProgress(String refundNo, String status) {}
}
