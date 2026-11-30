package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.ArbitrationDTO;
import com.campus.marketplace.common.dto.request.ArbitrateDisputeRequest;
import com.campus.marketplace.common.entity.Dispute;
import com.campus.marketplace.common.entity.DisputeArbitration;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.DisputeArbitrationRepository;
import com.campus.marketplace.repository.DisputeRepository;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.service.DisputeArbitrationService;
import com.campus.marketplace.service.NotificationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * 纠纷仲裁服务实现
 *
 * 负责仲裁员分配、仲裁决定提交和执行
 *
 * @author BaSui 😎
 * @since 2025-11-03
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DisputeArbitrationServiceImpl implements DisputeArbitrationService {

    private final DisputeArbitrationRepository arbitrationRepository;
    private final DisputeRepository disputeRepository;
    private final NotificationService notificationService;
    private final com.campus.marketplace.service.RefundService refundService;
    private final AuditLogService auditLogService;
    private final com.campus.marketplace.repository.OrderRepository orderRepository;
    private final com.campus.marketplace.service.meetup.CreditLedgerService creditLedger;
    private final com.campus.marketplace.service.meetup.CreditSettlementService creditSettlements;
    private final com.campus.marketplace.service.meetup.CreditPolicy creditPolicy;
    private final com.campus.marketplace.service.meetup.OnlineCompletionService completionService;

    /**
     * 仲裁期限天数（从分配时开始计算）
     */
    private static final int ARBITRATION_DEADLINE_DAYS = 3;

    @Override
    @Transactional
    public boolean assignArbitrator(Long disputeId, Long arbitratorId) {
        log.info("分配仲裁员: disputeId={}, arbitratorId={}", disputeId, arbitratorId);

        Long orderId=disputeRepository.findOrderId(disputeId).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"纠纷不存在"));
        orderRepository.lockById(orderId).orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        Dispute dispute=disputeRepository.findById(disputeId).orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "纠纷不存在"));
        com.campus.marketplace.service.meetup.DisputeAccess.requireIndependentAdmin(dispute);
        if(arbitratorId.equals(dispute.getInitiatorId()) || arbitratorId.equals(dispute.getRespondentId())) throw new BusinessException(ErrorCode.FORBIDDEN,"不能分配当事人审核本案");
        if(dispute.getStatus()!=DisputeStatus.PENDING_ARBITRATION) throw new BusinessException(ErrorCode.INVALID_OPERATION,"仅待仲裁案件可以分配");

        // 2. 验证纠纷状态
        if (dispute.getArbitratorId() != null) {
            log.warn("纠纷已分配仲裁员: disputeId={}, existingArbitratorId={}",
                    disputeId, dispute.getArbitratorId());
            throw new BusinessException(ErrorCode.INVALID_OPERATION, "该纠纷已分配仲裁员");
        }

        // 3. 分配仲裁员并更新状态
        dispute.setArbitratorId(arbitratorId);
        dispute.setStatus(DisputeStatus.ARBITRATING);
        dispute.setArbitrationDeadline(creditPolicy.now().plusDays(ARBITRATION_DEADLINE_DAYS));
        disputeRepository.save(dispute);

        log.info("仲裁员分配成功: disputeId={}, arbitratorId={}, deadline={}",
                disputeId, arbitratorId, dispute.getArbitrationDeadline());

        // 4. 记录审计日志
        auditLogService.logEntityChange(
                arbitratorId,
                "Dispute",
                AuditActionType.DISPUTE_UPDATE,
                "分配仲裁员",
                dispute.getId(),
                null,
                dispute
        );

        // 5. 通知买卖双方
        sendArbitratorAssignedNotification(dispute, arbitratorId);

        return true;
    }

    @Override
    @Transactional
    public Long submitArbitration(ArbitrateDisputeRequest request, Long arbitratorId) {
        log.info("提交仲裁决定: disputeId={}, arbitratorId={}, result={}",
                request.getDisputeId(), arbitratorId, request.getResult());

        // 1. 查询纠纷
        Long orderId=disputeRepository.findOrderId(request.getDisputeId()).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"纠纷不存在"));
        var order=orderRepository.lockById(orderId).orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        Dispute dispute = disputeRepository.findById(request.getDisputeId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "纠纷不存在"));

        if(arbitratorId.equals(order.getBuyerId()) || arbitratorId.equals(order.getSellerId())) throw new BusinessException(ErrorCode.FORBIDDEN,"不能裁决自己参与的交易");
        // 2. 验证仲裁员权限
        if (!arbitratorId.equals(dispute.getArbitratorId())) {
            log.warn("仲裁员无权限: userId={}, assignedArbitratorId={}",
                    arbitratorId, dispute.getArbitratorId());
            throw new BusinessException(ErrorCode.FORBIDDEN, "您不是该纠纷的仲裁员，无权操作");
        }

        // 3. 检查是否已有仲裁记录
        var previous=arbitrationRepository.findByDisputeId(request.getDisputeId());
        if(previous.isPresent() && !previous.get().needsMoreEvidence()) throw new BusinessException(ErrorCode.INVALID_OPERATION,"该纠纷已有终局裁决");

        if(dispute.getStatus()!=DisputeStatus.ARBITRATING) throw new BusinessException(ErrorCode.INVALID_OPERATION,"当前案件不在仲裁处理中");
        // 4. 验证退款金额
        validateRefundAmount(request);
        if(request.getRefundAmount()!=null && request.getRefundAmount().compareTo(order.getActualAmount())>0) throw new BusinessException(ErrorCode.INVALID_PARAM,"裁定退款不能超过实付金额");
        if(request.getResult()==ArbitrationResult.FULL_REFUND && request.getRefundAmount().compareTo(order.getActualAmount())!=0)
            throw new BusinessException(ErrorCode.INVALID_PARAM,"全额退款金额必须等于订单实付金额");
        if(request.getResult()==ArbitrationResult.PARTIAL_REFUND && request.getRefundAmount().compareTo(order.getActualAmount())>=0)
            throw new BusinessException(ErrorCode.INVALID_PARAM,"部分退款金额必须小于订单实付金额");
        if(request.getResponsibleUserId()!=null) {
            if(!request.getResponsibleUserId().equals(order.getBuyerId()) && !request.getResponsibleUserId().equals(order.getSellerId())) throw new BusinessException(ErrorCode.INVALID_PARAM,"责任人必须为交易参与方");
            if(request.getPenaltyType()==null || !List.of("NO_SHOW","MISMATCH").contains(request.getPenaltyType()) || request.getResult()==ArbitrationResult.NEED_MORE_EVIDENCE) throw new BusinessException(ErrorCode.INVALID_PARAM,"处罚需明确违规类型及终局裁决");
            int points="MISMATCH".equals(request.getPenaltyType())?creditPolicy.getMismatchPenalty():creditPolicy.getNoShowPenalty();
            dispute.setPenaltyEventId(creditLedger.penalize("ONLINE",request.getResponsibleUserId(),order.getId(),dispute.getId(),points,request.getReason()));
            creditSettlements.revokeRewards("ONLINE",order.getId(),"违规裁决成立，撤销履约奖励");
        }

        // 5. 创建仲裁记录
        DisputeArbitration arbitration=previous.orElseGet(DisputeArbitration::new);
        arbitration.setDisputeId(request.getDisputeId()); arbitration.setArbitratorId(arbitratorId);
        arbitration.setResult(request.getResult()); arbitration.setRefundAmount(request.getRefundAmount()); arbitration.setReason(request.getReason());
        arbitration.setBuyerEvidenceAnalysis(request.getBuyerEvidenceAnalysis()); arbitration.setSellerEvidenceAnalysis(request.getSellerEvidenceAnalysis());
        arbitration.setArbitratedAt(creditPolicy.now()); arbitration.setExecuted(false);

        arbitration = arbitrationRepository.save(arbitration);
        log.info("仲裁记录创建成功: arbitrationId={}", arbitration.getId());

        // 退款裁决先进入平台退款审核，只有渠道成功回执可以关闭相关纠纷。
        boolean requiresRefund=request.getResult()==ArbitrationResult.FULL_REFUND || request.getResult()==ArbitrationResult.PARTIAL_REFUND;
        boolean remainsOpen=requiresRefund || request.getResult()==ArbitrationResult.NEED_MORE_EVIDENCE;
        dispute.setStatus(remainsOpen?DisputeStatus.ARBITRATING:DisputeStatus.COMPLETED);
        dispute.setCompletedAt(remainsOpen?null:creditPolicy.now());
        dispute.setArbitrationResult(request.getResult());
        disputeRepository.saveAndFlush(dispute);
        if(requiresRefund) refundService.createArbitrationRefund(order.getOrderNo(),request.getRefundAmount(),dispute.getId(),request.getReason());
        completionService.completeIfReady(order);

        // 7. 记录审计日志
        auditLogService.logEntityChange(
                arbitratorId,
                "DisputeArbitration",
                AuditActionType.DISPUTE_UPDATE,
                "提交仲裁决定",
                dispute.getId(),
                null,
                arbitration
        );

        // 8. 通知买卖双方
        sendArbitrationResultNotification(dispute, arbitration);

        return arbitration.getId();
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<ArbitrationDTO> getArbitrationDetail(Long disputeId) {
        log.debug("查询仲裁详情: disputeId={}", disputeId);

        com.campus.marketplace.service.meetup.DisputeAccess.requireViewer(disputeRepository.findById(disputeId).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"纠纷不存在")));
        return arbitrationRepository.findByDisputeId(disputeId)
                .map(ArbitrationDTO::from);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ArbitrationDTO> getArbitratorCases(Long arbitratorId) {
        log.debug("查询仲裁员案件列表: arbitratorId={}", arbitratorId);

        return arbitrationRepository.findByArbitratorIdOrderByArbitratedAtDesc(arbitratorId)
                .stream()
                .map(ArbitrationDTO::from)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public List<ArbitrationDTO> getPendingExecutions() {
        log.debug("查询待执行仲裁列表");

        return arbitrationRepository.findPendingExecution()
                .stream()
                .map(ArbitrationDTO::from)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public boolean markExecuted(Long arbitrationId, String executionNote) {
        log.info("标记仲裁为已执行: arbitrationId={}", arbitrationId);

        Long disputeId=arbitrationRepository.findDisputeId(arbitrationId).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"仲裁记录不存在"));
        Long orderId=disputeRepository.findOrderId(disputeId).orElseThrow();
        var order=orderRepository.lockById(orderId).orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        Dispute dispute=disputeRepository.findById(disputeId).orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "纠纷不存在"));
        com.campus.marketplace.service.meetup.DisputeAccess.requireIndependentAdmin(dispute);
        DisputeArbitration arbitration=arbitrationRepository.findById(arbitrationId).orElseThrow();
        if(arbitration.isExecuted()) return true;
        if(arbitration.needsMoreEvidence()) throw new BusinessException(ErrorCode.INVALID_OPERATION,"补充证据尚未形成终局裁决");
        if((arbitration.isFullRefund() || arbitration.isPartialRefund()) && order.getStatus()!=OrderStatus.REFUNDED)
            throw new BusinessException(ErrorCode.INVALID_OPERATION,"尚无成功退款回执，不能标记执行");

        // 3. 标记为已执行
        arbitration.markExecuted(executionNote);
        arbitrationRepository.save(arbitration);

        log.info("仲裁标记为已执行: arbitrationId={}, executedAt={}",
                arbitrationId, arbitration.getExecutedAt());

        return true;
    }

    /**
     * 验证退款金额
     */
    private void validateRefundAmount(ArbitrateDisputeRequest request) {
        if (request.getResult() == ArbitrationResult.FULL_REFUND ||
            request.getResult() == ArbitrationResult.PARTIAL_REFUND) {
            if (request.getRefundAmount() == null || request.getRefundAmount().signum() <= 0) {
                throw new BusinessException(ErrorCode.INVALID_PARAM,
                        "退款结果必须指定退款金额");
            }
        }
    }

    /**
     * 发送仲裁员分配通知
     */
    private void sendArbitratorAssignedNotification(Dispute dispute, Long arbitratorId) {
        try {
            // 通知买家
            notificationService.sendNotification(
                    dispute.getInitiatorId(),
                    NotificationType.DISPUTE_ESCALATED,
                    "纠纷已分配仲裁员",
                    "您的纠纷已升级至仲裁流程，仲裁员将在3个工作日内处理",
                    dispute.getId(),
                    "Dispute",
                    "/disputes/" + dispute.getId()
            );

            // 通知卖家
            notificationService.sendNotification(
                    dispute.getRespondentId(),
                    NotificationType.DISPUTE_ESCALATED,
                    "纠纷已分配仲裁员",
                    "纠纷已升级至仲裁流程，仲裁员将在3个工作日内处理",
                    dispute.getId(),
                    "Dispute",
                    "/disputes/" + dispute.getId()
            );
        } catch (Exception e) {
            log.error("发送仲裁员分配通知失败: disputeId={}", dispute.getId(), e);
        }
    }

    /**
     * 发送仲裁结果通知
     */
    private void sendArbitrationResultNotification(Dispute dispute, DisputeArbitration arbitration) {
        try {
            String resultMessage = formatArbitrationResult(arbitration);

            // 通知买家
            notificationService.sendNotification(
                    dispute.getInitiatorId(),
                    NotificationType.DISPUTE_RESOLVED,
                    "仲裁结果已出",
                    resultMessage,
                    dispute.getId(),
                    "Dispute",
                    "/disputes/" + dispute.getId()
            );

            // 通知卖家
            notificationService.sendNotification(
                    dispute.getRespondentId(),
                    NotificationType.DISPUTE_RESOLVED,
                    "仲裁结果已出",
                    resultMessage,
                    dispute.getId(),
                    "Dispute",
                    "/disputes/" + dispute.getId()
            );
        } catch (Exception e) {
            log.error("发送仲裁结果通知失败: disputeId={}", dispute.getId(), e);
        }
    }

    /**
     * 格式化仲裁结果消息
     */
    private String formatArbitrationResult(DisputeArbitration arbitration) {
        return switch (arbitration.getResult()) {
            case FULL_REFUND -> String.format("仲裁结果：全额退款%s元",
                    arbitration.getRefundAmount());
            case PARTIAL_REFUND -> String.format("仲裁结果：部分退款%s元",
                    arbitration.getRefundAmount());
            case REJECT -> "仲裁结果：驳回退款申请";
            case NEED_MORE_EVIDENCE -> "仲裁结果：需要补充证据";
        };
    }
}
