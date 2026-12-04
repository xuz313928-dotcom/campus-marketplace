package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.PaymentLog;
import com.campus.marketplace.common.entity.RefundRequest;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.enums.PaymentLogType;
import com.campus.marketplace.common.enums.PaymentMethod;
import com.campus.marketplace.common.enums.RefundStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.PaymentLogRepository;
import com.campus.marketplace.repository.RefundRequestRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.service.NotificationService;
import com.campus.marketplace.service.PaymentService;
import com.campus.marketplace.service.RefundService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Map;

/**
 * Refund Service Impl
 *
 * @author BaSui
 * @date 2025-10-29
 */

@Slf4j
@Service
@RequiredArgsConstructor
public class RefundServiceImpl implements RefundService {

    private final RefundRequestRepository refundRepository;
    private final PaymentLogRepository paymentLogRepository;
    private final OrderRepository orderRepository;
    private final UserRepository userRepository;
    private final PaymentService paymentService;
    private final NotificationService notificationService;
    private final AuditLogService auditLogService;
    private final com.campus.marketplace.service.meetup.CreditSettlementService creditSettlementService;
    private final com.campus.marketplace.service.meetup.OnlineCompletionService completionService;
    private final com.campus.marketplace.service.meetup.CreditPolicy creditPolicy;
    private final com.campus.marketplace.repository.DisputeRepository disputeRepository;
    private final com.campus.marketplace.repository.DisputeArbitrationRepository arbitrationRepository;

    @Override
    @Transactional(rollbackFor = Exception.class)
    public String applyRefund(String orderNo, String reason, Map<String, Object> evidence) {
        String username = SecurityUtil.getCurrentUsername();
        User buyer = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        Order order = orderRepository.lockByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        if (!order.getBuyerId().equals(buyer.getId())) {
            throw new BusinessException(ErrorCode.PERMISSION_DENIED, "只能为自己的订单申请退款");
        }

        if (!java.util.Set.of(OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED,
                OrderStatus.COMPLETED, OrderStatus.REVIEWED).contains(order.getStatus())) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "订单状态不支持退款");
        }

        if (!"ALIPAY".equals(order.getPaymentMethod())) {
            throw new BusinessException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED, "当前只开放支付宝沙箱售后退款");
        }
        if (reason == null || reason.isBlank() || reason.length() > 255) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "请填写255字以内的退款原因");
        }
        RefundRequest existing = refundRepository.findByOrderNo(orderNo).orElse(null);
        if (existing != null) {
            if (java.util.Set.of(RefundStatus.APPLIED, RefundStatus.PROCESSING, RefundStatus.FAILED).contains(existing.getStatus())) {
                return existing.getRefundNo();
            }
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "该订单已有退款处理结果，请查看售后记录或提交申诉");
        }

        // 已受理的退款仍可查询/重试；新申请按真正完成时间计算售后期限。
        if (order.getCompletedAt() != null
                && creditPolicy.now().isAfter(order.getCompletedAt().plus(creditPolicy.getAfterSalesPeriod()))) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "已超过交易完成后的售后申请期限");
        }

        String refundNo = generateRefundNo();
        RefundRequest refund = RefundRequest.builder()
                .refundNo(refundNo)
                .orderNo(orderNo)
                .applicantId(buyer.getId())
                .reason(reason)
                .evidence(evidence)
                .status(RefundStatus.APPLIED)
                .channel(order.getPaymentMethod())
                .amount(order.getActualAmount())
                .build();
        refundRepository.save(refund);

        notificationService.sendNotification(order.getSellerId(),
                com.campus.marketplace.common.enums.NotificationType.SYSTEM_ANNOUNCEMENT,
                "买家发起退款申请",
                "订单 " + orderNo + " 发起退款，原因：" + reason,
                order.getId(), "ORDER", "/orders/" + orderNo);

        auditLogService.logActionAsync(buyer.getId(), buyer.getUsername(),
                com.campus.marketplace.common.enums.AuditActionType.ORDER_CANCEL,
                "REFUND", refund.getId(), "APPLY", "SUCCESS", null, null);

        return refundNo;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public String createArbitrationRefund(String orderNo, java.math.BigDecimal amount, Long disputeId, String reason) {
        if (!SecurityUtil.hasRole("ADMIN")) throw new BusinessException(ErrorCode.PERMISSION_DENIED, "需要管理员权限");
        User admin = userRepository.findByUsername(SecurityUtil.getCurrentUsername())
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
        Order order = orderRepository.lockByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        if (admin.getId().equals(order.getBuyerId()) || admin.getId().equals(order.getSellerId())) {
            throw new BusinessException(ErrorCode.PERMISSION_DENIED, "不能裁决自己参与交易的退款");
        }
        if (amount == null || amount.signum() <= 0 || amount.stripTrailingZeros().scale() > 2
                || order.getActualAmount() == null || amount.compareTo(order.getActualAmount()) > 0) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "裁定退款金额必须大于0、精确到分且不超过实付金额");
        }
        if (disputeId == null || reason == null || reason.isBlank() || reason.length() > 2000) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "请提供关联纠纷和有效裁决依据");
        }
        if (!"ALIPAY".equals(order.getPaymentMethod())) {
            throw new BusinessException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED, "当前只开放支付宝沙箱退款");
        }
        var dispute = disputeRepository.findById(disputeId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "关联纠纷不存在"));
        var arbitration = arbitrationRepository.findByDisputeId(disputeId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "退款裁决不存在"));
        if (!order.getId().equals(dispute.getOrderId()) || !arbitration.requiresRefund()
                || arbitration.getRefundAmount() == null || amount.compareTo(arbitration.getRefundAmount()) != 0) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "退款须与该订单的有效退款裁决一致");
        }
        if ((arbitration.isFullRefund() && amount.compareTo(order.getActualAmount()) != 0)
                || (arbitration.isPartialRefund() && amount.compareTo(order.getActualAmount()) >= 0)) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "全额退款须等于实付金额，部分退款须低于实付金额");
        }
        RefundRequest refund = refundRepository.findByOrderNo(orderNo).orElse(null);
        if (refund != null && disputeId.equals(refund.getDisputeId())
                && amount.compareTo(refund.getAmount()) == 0
                && refund.getStatus() != RefundStatus.REJECTED) return refund.getRefundNo();
        if (!java.util.Set.of(OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED,
                OrderStatus.COMPLETED, OrderStatus.REVIEWED).contains(order.getStatus())) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "订单状态不支持创建裁定退款");
        }
        if (refund != null) {
            // 只有尚未调用渠道的普通申请可被裁决接管；已调用渠道后绝不变更幂等键的金额。
            boolean untouched = java.util.Set.of(RefundStatus.APPLIED, RefundStatus.REJECTED).contains(refund.getStatus())
                    && (refund.getRetryCount() == null || refund.getRetryCount() == 0) && refund.getDisputeId() == null;
            if (!untouched) throw new BusinessException(ErrorCode.OPERATION_FAILED, "已有退款正在处理或已有裁定，不能修改金额或重复退款");
        } else {
            refund = RefundRequest.builder().refundNo(generateRefundNo()).orderNo(orderNo)
                    .applicantId(order.getBuyerId()).channel("ALIPAY").build();
        }
        refund.setDisputeId(disputeId);
        refund.setAmount(amount);
        refund.setReason(reason.substring(0, Math.min(255, reason.length())));
        Map<String, Object> evidence = new HashMap<>(refund.getEvidence() == null ? Map.of() : refund.getEvidence());
        evidence.put("disputeId", disputeId); evidence.put("arbitrationReason", reason);
        refund.setEvidence(evidence);
        refund.setStatus(RefundStatus.APPLIED);
        refund.setLastError(null);
        refundRepository.save(refund);
        return refund.getRefundNo();
    }

    @Override
    @Transactional(rollbackFor = Exception.class, noRollbackFor = RefundChannelException.class)
    public void approveAndRefund(String refundNo) {
        String orderNo = refundRepository.findOrderNoByRefundNo(refundNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "退款不存在"));
        // 所有入口保持订单锁→退款锁；与结单、售后申请和信用结算互斥。
        Order order = orderRepository.lockByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        RefundRequest refund = refundRepository.lockByRefundNo(refundNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "退款不存在"));
        if (refund.getStatus() == RefundStatus.REFUNDED) return;
        if (refund.getStatus() == RefundStatus.REJECTED) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "退款申请已被驳回");
        }
        if (!"ALIPAY".equals(order.getPaymentMethod()) || !"ALIPAY".equals(refund.getChannel())) {
            throw new BusinessException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED, "当前只开放支付宝沙箱退款");
        }
        if (!java.util.Set.of(OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED,
                OrderStatus.COMPLETED, OrderStatus.REVIEWED, OrderStatus.REFUNDING).contains(order.getStatus())) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "订单当前状态不能执行退款");
        }
        refund.setStatus(RefundStatus.PROCESSING);
        refundRepository.save(refund);
        boolean success;
        try {
            success = paymentService.refund(order, refund.getAmount(), PaymentMethod.ALIPAY, refund.getRefundNo());
        } catch (Exception channelError) {
            // 只捕获渠道调用异常；数据库或信用结算异常仍回滚并依赖渠道幂等重试。
            success = false;
            log.warn("渠道退款请求未完成: refundNo={}", refundNo);
        }
        if (!success) {
            refund.setStatus(RefundStatus.FAILED);
            refund.setRetryCount(refund.getRetryCount() == null ? 1 : refund.getRetryCount() + 1);
            refund.setLastError("渠道退款未确认成功，将使用同一退款号重试");
            refundRepository.save(refund);
            logRefund(order, refund, false, Map.of("error", refund.getLastError()));
            // 明确向调用方报告失败，同时提交FAILED状态供后续扫描重试。
            throw new RefundChannelException();
        }
        completeRefund(order, refund);
        logRefund(order, refund, true, Map.of());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void reject(String refundNo, String reason) {
        String orderNo = refundRepository.findOrderNoByRefundNo(refundNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "退款不存在"));
        Order order = orderRepository.lockByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        RefundRequest refund = refundRepository.lockByRefundNo(refundNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "退款不存在"));
        if (refund.getDisputeId() != null) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "裁定退款不能通过普通驳回取消，请按仲裁申诉流程处理");
        }
        if (refund.getStatus() == RefundStatus.REJECTED) return;
        if (refund.getStatus() != RefundStatus.APPLIED) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "渠道处理中的退款不能改为驳回，请先核对渠道结果");
        }
        refund.setStatus(RefundStatus.REJECTED);
        refund.setLastError(reason == null ? "管理员驳回申请" : reason.substring(0, Math.min(reason.length(), 255)));
        refundRepository.saveAndFlush(refund);
        completionService.completeIfReady(order);
    }

    private void completeRefund(Order order, RefundRequest refund) {
        // 同事务关闭关联纠纷；任何本地失败均回滚并使用原退款号安全重试。
        if (refund.getDisputeId() != null) {
            var dispute = disputeRepository.findById(refund.getDisputeId())
                    .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "关联纠纷不存在"));
            var arbitration = arbitrationRepository.findByDisputeId(refund.getDisputeId())
                    .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "关联裁决不存在"));
            if (!order.getId().equals(dispute.getOrderId()) || !arbitration.requiresRefund()
                    || arbitration.getRefundAmount() == null
                    || refund.getAmount().compareTo(arbitration.getRefundAmount()) != 0) {
                throw new BusinessException(ErrorCode.OPERATION_FAILED, "退款回执与裁决不一致，需核对后重试");
            }
            dispute.setStatus(com.campus.marketplace.common.enums.DisputeStatus.COMPLETED);
            dispute.setCompletedAt(creditPolicy.now());
            disputeRepository.save(dispute);
            arbitration.setExecuted(true);
            arbitration.setExecutedAt(creditPolicy.now());
            arbitration.setExecutionNote("渠道已确认退款成功，退款单 " + refund.getRefundNo() + "，金额 " + refund.getAmount().toPlainString());
            arbitrationRepository.save(arbitration);
        }
        refund.setStatus(RefundStatus.REFUNDED);
        refund.setLastError(null);
        refundRepository.save(refund);
        if (refund.getAmount().compareTo(order.getActualAmount()) == 0) {
            order.setStatus(OrderStatus.REFUNDED);
        }
        orderRepository.save(order);
        creditSettlementService.revokeRewards("ONLINE", order.getId(), "退款完成，撤销履约奖励");
        try {
            notificationService.sendNotification(order.getBuyerId(),
                    com.campus.marketplace.common.enums.NotificationType.SYSTEM_ANNOUNCEMENT,
                    "退款成功", "订单 " + order.getOrderNo() + " 退款已完成",
                    order.getId(), "ORDER", "/orders/" + order.getOrderNo());
        } catch (Exception ignored) { }
    }

    private void logRefund(Order order, RefundRequest refund, boolean success, Map<String, ?> details) {
        Map<String, Object> payload = new HashMap<>(details);
        payload.put("refundNo", refund.getRefundNo());
        payload.put("amount", refund.getAmount());
        paymentLogRepository.save(PaymentLog.builder().orderNo(order.getOrderNo())
                .tradeNo(order.getPaymentTransactionId()).channel(refund.getChannel())
                .type(PaymentLogType.REFUND).payload(payload).success(success).build());
    }

    @Override
    @Transactional(readOnly = true)
    public RefundRequest getByRefundNo(String refundNo) {
        return refundRepository.findByRefundNo(refundNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "退款不存在"));
    }

    @Override
    @Transactional(readOnly = true)
    public com.campus.marketplace.common.dto.response.RefundResponseDTO getRefundDetail(String refundNo) {
        RefundRequest refund = refundRepository.findByRefundNo(refundNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "退款不存在"));

        // 通过订单号查询订单及其关联的商品、买家、卖家信息
        Order order = orderRepository.findByOrderNoWithDetails(refund.getOrderNo())
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        return convertToResponseDTO(refund, order);
    }

    /**
     * 将 RefundRequest 转换为 RefundResponseDTO（包含关联信息）
     *
     * @param refund 退款实体
     * @param order 订单实体（已加载关联的 goods、buyer、seller）
     * @return RefundResponseDTO
     */
    private com.campus.marketplace.common.dto.response.RefundResponseDTO convertToResponseDTO(
            RefundRequest refund, Order order) {
        return com.campus.marketplace.common.dto.response.RefundResponseDTO.builder()
                // 基础退款信息
                .id(refund.getId())
                .refundNo(refund.getRefundNo())
                .orderNo(refund.getOrderNo())
                .disputeId(refund.getDisputeId())
                .amount(refund.getAmount())
                .reason(refund.getReason())
                .evidence(refund.getEvidence())
                .status(refund.getStatus().name())
                .channel(refund.getChannel())
                .retryCount(refund.getRetryCount())
                .lastError(refund.getLastError())
                .createdAt(refund.getCreatedAt())
                .updatedAt(refund.getUpdatedAt())
                // 关联商品信息
                .goodsId(order.getGoods() != null ? order.getGoods().getId() : order.getGoodsId())
                .goodsTitle(order.getGoods() != null ? order.getGoods().getTitle() : null)
                .goodsImage(order.getGoods() != null && order.getGoods().getImages() != null 
                        && order.getGoods().getImages().length > 0 ? order.getGoods().getImages()[0] : null)
                // 关联买家信息
                .buyerId(order.getBuyer() != null ? order.getBuyer().getId() : order.getBuyerId())
                .buyerUsername(order.getBuyer() != null ? order.getBuyer().getUsername() : null)
                .buyerAvatar(order.getBuyer() != null ? order.getBuyer().getAvatar() : null)
                // 关联卖家信息
                .sellerId(order.getSeller() != null ? order.getSeller().getId() : order.getSellerId())
                .sellerUsername(order.getSeller() != null ? order.getSeller().getUsername() : null)
                .sellerAvatar(order.getSeller() != null ? order.getSeller().getAvatar() : null)
                .build();
    }

    /**
     * 用户查询自己的退款列表（使用统一筛选参数）
     *
     * @param filterRequest 筛选请求参数
     * @return 分页退款列表
     */
    @Override
    @Transactional(readOnly = true)
    public org.springframework.data.domain.Page<RefundRequest> listMyRefunds(com.campus.marketplace.common.dto.request.RefundFilterRequest filterRequest) {
        String username = SecurityUtil.getCurrentUsername();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 构建分页排序对象
        org.springframework.data.domain.Sort.Direction direction = "ASC".equalsIgnoreCase(filterRequest.getSortDirectionOrDefault())
                ? org.springframework.data.domain.Sort.Direction.ASC
                : org.springframework.data.domain.Sort.Direction.DESC;

        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(
                filterRequest.getPageOrDefault(),
                filterRequest.getSizeOrDefault(),
                org.springframework.data.domain.Sort.by(direction, filterRequest.getSortByOrDefault())
        );

        return refundRepository.findAll(refundFilters(filterRequest, user.getId()), pageable);
    }

    /**
     * 用户查询自己的退款详情（权限校验）
     *
     * @param refundNo 退款单号
     * @return 退款详情
     * @throws BusinessException 如果不是自己的退款
     */
    @Override
    @Transactional(readOnly = true)
    public RefundRequest getMyRefund(String refundNo) {
        String username = SecurityUtil.getCurrentUsername();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        RefundRequest refund = refundRepository.findByRefundNo(refundNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "退款不存在"));

        // 权限校验：只能查看自己的退款
        if (!refund.getApplicantId().equals(user.getId())) {
            throw new BusinessException(ErrorCode.PERMISSION_DENIED, "只能查看自己的退款");
        }

        return refund;
    }

    /**
     * 管理员查询所有退款列表（使用统一筛选参数）
     *
     * @param filterRequest 筛选请求参数
     * @return 分页退款列表
     */
    @Override
    @Transactional(readOnly = true)
    public org.springframework.data.domain.Page<RefundRequest> listAllRefunds(com.campus.marketplace.common.dto.request.RefundFilterRequest filterRequest) {
        // 构建分页排序对象
        org.springframework.data.domain.Sort.Direction direction = "ASC".equalsIgnoreCase(filterRequest.getSortDirectionOrDefault())
                ? org.springframework.data.domain.Sort.Direction.ASC
                : org.springframework.data.domain.Sort.Direction.DESC;

        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(
                filterRequest.getPageOrDefault(),
                filterRequest.getSizeOrDefault(),
                org.springframework.data.domain.Sort.by(direction, filterRequest.getSortByOrDefault())
        );

        return refundRepository.findAll(refundFilters(filterRequest, null), pageable);
    }

    private org.springframework.data.jpa.domain.Specification<RefundRequest> refundFilters(
            com.campus.marketplace.common.dto.request.RefundFilterRequest filter, Long applicantId) {
        return (root, query, cb) -> {
            var conditions = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (applicantId != null) conditions.add(cb.equal(root.get("applicantId"), applicantId));
            if (filter.getStatus() != null) conditions.add(cb.equal(root.get("status"), filter.getStatus()));
            if (filter.getOrderNo() != null && !filter.getOrderNo().isBlank()) {
                conditions.add(cb.equal(root.get("orderNo"), filter.getOrderNo().trim()));
            }
            if (filter.getKeyword() != null && !filter.getKeyword().isBlank()) {
                String keyword = filter.getKeyword().trim().toLowerCase(java.util.Locale.ROOT)
                        .replace("!", "!!").replace("%", "!%").replace("_", "!_");
                String pattern = "%" + keyword + "%";
                conditions.add(cb.or(cb.like(cb.lower(root.get("refundNo")), pattern, '!'),
                        cb.like(cb.lower(root.get("orderNo")), pattern, '!')));
            }
            if (filter.getStartTime() != null) conditions.add(cb.greaterThanOrEqualTo(root.get("createdAt"), filter.getStartTime()));
            if (filter.getEndTime() != null) conditions.add(cb.lessThanOrEqualTo(root.get("createdAt"), filter.getEndTime()));
            return cb.and(conditions.toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
    }

    private String generateRefundNo() {
        return "RFD" + java.util.UUID.randomUUID().toString().replace("-", "");
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public boolean handleRefundCallback(String orderNo, String channel, boolean success, Map<String, String> payload) {
        if (orderNo == null || payload == null || !"ALIPAY".equals(channel)) return false;
        String refundNo = payload.get("out_request_no");
        String amountText = payload.getOrDefault("refund_amount", payload.get("refund_fee"));
        if (refundNo == null || amountText == null) return false;
        Order order = orderRepository.lockByOrderNo(orderNo).orElse(null);
        if (order == null || !channel.equals(order.getPaymentMethod())) return false;
        RefundRequest refund = refundRepository.lockByRefundNo(refundNo).orElse(null);
        if (refund == null || !orderNo.equals(refund.getOrderNo()) || !channel.equals(refund.getChannel())) return false;
        try {
            if (new java.math.BigDecimal(amountText).compareTo(refund.getAmount()) != 0) return false;
        } catch (NumberFormatException e) { return false; }
        if (order.getPaymentTransactionId() != null
                && !order.getPaymentTransactionId().equals(payload.get("trade_no"))) return false;
        // 成功不可被迟到的失败通知降级；相同成功通知也不重复撤销信用或写日志。
        if (refund.getStatus() == RefundStatus.REFUNDED) return true;
        if (!java.util.Set.of(RefundStatus.PROCESSING, RefundStatus.FAILED).contains(refund.getStatus())) return false;
        if (success) {
            completeRefund(order, refund);
            logRefund(order, refund, true, Map.of("notification", "ALIPAY"));
        } else if (refund.getStatus() != RefundStatus.FAILED) {
            refund.setStatus(RefundStatus.FAILED);
            refund.setLastError("渠道通知退款失败，可使用原退款号重试");
            refundRepository.save(refund);
            logRefund(order, refund, false, Map.of("error", refund.getLastError()));
        }
        return true;
    }
}
