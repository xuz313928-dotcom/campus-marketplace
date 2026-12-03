package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.response.NotificationResponse;
import com.campus.marketplace.common.entity.Notification;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.NotificationStatus;
import com.campus.marketplace.common.enums.NotificationType;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.NotificationRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.EmailTemplateService;
import com.campus.marketplace.service.NotificationService;
import com.campus.marketplace.service.NotificationPreferenceService;
import com.campus.marketplace.service.WebPushService;
import com.campus.marketplace.common.enums.NotificationChannel;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.env.Environment;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 通知服务实现类 - 真实实现不使用模拟数据！
 *
 * @author BaSui 😎
 * @since 2025-10-27
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationServiceImpl implements NotificationService {

    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;
    private final EmailTemplateService emailTemplateService;
    private final RedisTemplate<String, Object> redisTemplate;
    private final NotificationPreferenceService preferenceService;
    private final WebPushService webPushService;
    private final com.campus.marketplace.service.NotificationTemplateService templateService;
    private final Environment environment;

    private static final String EMAIL_RATE_KEY = "notification:email:rate:";

    @org.springframework.beans.factory.annotation.Value("${notifications.email.rate.perMinute:20}")
    private int emailPerMinute;

    @Override
    @Transactional
    public void sendNotification(
            Long receiverId,
            NotificationType type,
            String title,
            String content,
            Long relatedId,
            String relatedType,
            String link
    ) {
        // 退订与偏好检查（站内信按模板退订，但不受静默时段约束）
        String templateCode = type.name();
        if (preferenceService.isUnsubscribed(receiverId, templateCode, NotificationChannel.IN_APP)) {
            log.info("用户已退订站内通知，跳过发送: userId={}, template={}", receiverId, templateCode);
            return;
        }
        // 🎯 创建通知
        Notification notification = Notification.builder()
                .receiverId(receiverId)
                .type(type)
                .title(title)
                .content(content)
                .relatedId(relatedId)
                .relatedType(relatedType)
                .link(link)
                .status(NotificationStatus.UNREAD)
                .emailSent(false)
                .createdAt(LocalDateTime.now())
                .build();

        // 🎯 保存到数据库
        notificationRepository.save(notification);


        log.info("站内通知发送成功: receiverId={}, type={}, title={}", receiverId, type, title);
    }

    @Override
    @Async
    @Transactional
    public void sendEmailNotification(Long receiverId, String subject, String text) {
        // 偏好与静默/退订检查
        if (!preferenceService.isChannelEnabled(receiverId, NotificationChannel.EMAIL)) {
            log.info("用户关闭了邮件通知: userId={}", receiverId);
            return;
        }
        if (preferenceService.isInQuietHours(receiverId, NotificationChannel.EMAIL, java.time.LocalTime.now())) {
            log.info("当前处于静默时段，跳过邮件发送: userId={}", receiverId);
            return;
        }
        // 🎯 查询用户邮箱
        User user = userRepository.findById(receiverId)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 速率限制：每用户每分钟最多 N 封
        try {
            String rateKey = EMAIL_RATE_KEY + receiverId;
            Long count = redisTemplate.opsForValue().increment(rateKey);
            if (count != null && count == 1) {
                redisTemplate.expire(rateKey, java.time.Duration.ofMinutes(1));
            }
            if (count != null && count > emailPerMinute) {
                log.warn("达到邮件速率限制: userId={}, perMinute={}", receiverId, emailPerMinute);
                return;
            }
        } catch (Exception e) {
            log.warn("邮件速率限制检查失败，忽略: {}", e.getMessage());
        }

        // 🎯 发送HTML邮件
        try {
            emailTemplateService.sendNotification(user.getEmail(), subject, subject, text, null);
            log.info("✅ HTML邮件通知发送成功: receiverId={}, email={}, subject={}", receiverId, user.getEmail(), subject);
        } catch (Exception e) {
            log.error("❌ HTML邮件通知发送失败: receiverId={}, error={}", receiverId, e.getMessage(), e);
            // 邮件发送失败不影响主流程，只记录错误日志
        }
    }

    @Override
    @Transactional
    public void sendNotificationWithEmail(
            Long receiverId,
            NotificationType type,
            String title,
            String content,
            Long relatedId,
            String relatedType,
            String link
    ) {
        // 🎯 检查退订
        String templateCode = type.name();
        boolean unsubInApp = preferenceService.isUnsubscribed(receiverId, templateCode, NotificationChannel.IN_APP);
        boolean unsubEmail = preferenceService.isUnsubscribed(receiverId, templateCode, NotificationChannel.EMAIL);

        // 🎯 发送站内通知（若未退订）
        Notification notification = Notification.builder()
                .receiverId(receiverId)
                .type(type)
                .title(title)
                .content(content)
                .relatedId(relatedId)
                .relatedType(relatedType)
                .link(link)
                .status(NotificationStatus.UNREAD)
                .emailSent(!unsubEmail) // 如果退订了邮件，则不标记
                .createdAt(LocalDateTime.now())
                .build();
        if (!unsubInApp) {
            notificationRepository.save(notification);
        }


        // 🎯 异步发送邮件（若未退订）
        if (!unsubEmail) {
            sendEmailNotification(receiverId, title, content);
        }

        // 🎯 WebPush（尊重偏好/退订/静默）
        if (!preferenceService.isUnsubscribed(receiverId, templateCode, NotificationChannel.WEB_PUSH)) {
            try {
                webPushService.send(receiverId, title, content, link);
            } catch (Exception e) {
                log.warn("WebPush 发送失败: userId={}, err={}", receiverId, e.getMessage());
            }
        }

        log.info("站内通知和邮件通知发送成功: receiverId={}, type={}, title={}", receiverId, type, title);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<NotificationResponse> listNotifications(NotificationStatus status, Pageable pageable) {
        // 🎯 获取当前用户ID
        Long currentUserId = SecurityUtil.getCurrentUserId();

        // 🎯 查询通知列表
        Page<Notification> page = notificationRepository.findByReceiverIdAndStatus(
                currentUserId,
                status,
                pageable
        );

        return page.map(this::convertToResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public NotificationResponse getNotification(Long id) {
        Long currentUserId = SecurityUtil.getCurrentUserId();
        if (id == null || id <= 0) throw new BusinessException(ErrorCode.NOT_FOUND, "通知不存在或已删除");
        Notification notification = notificationRepository.findVisibleForReceiver(id, currentUserId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "通知不存在或已删除"));
        return convertToResponse(notification);
    }

    @Override
    @Transactional(readOnly = true)
    public long getUnreadCount() {
        // 🎯 获取当前用户ID
        Long currentUserId = SecurityUtil.getCurrentUserId();

        // 直接统计已提交的站内通知，避免缓存过期、重复已读和事务回滚造成角标漂移。
        return notificationRepository.countUnreadByReceiverId(currentUserId);
    }

    @Override
    @Transactional
    public void markAsRead(List<Long> notificationIds) {
        // 🎯 获取当前用户ID
        Long currentUserId = SecurityUtil.getCurrentUserId();

        // 🎯 批量标记为已读
        if (notificationIds == null || notificationIds.isEmpty()) return;
        int updatedCount = notificationRepository.markAsRead(currentUserId, notificationIds);

        log.info("标记通知为已读: userId={}, count={}", currentUserId, updatedCount);
    }

    @Override
    @Transactional
    public void markAllAsRead() {
        // 🎯 获取当前用户ID
        Long currentUserId = SecurityUtil.getCurrentUserId();

        // 🎯 全部标记为已读
        int updatedCount = notificationRepository.markAllAsRead(currentUserId);

        log.info("全部标记为已读: userId={}, count={}", currentUserId, updatedCount);
    }

    @Override
    @Transactional
    public void deleteNotifications(List<Long> notificationIds) {
        // 🎯 获取当前用户ID
        Long currentUserId = SecurityUtil.getCurrentUserId();

        // 🎯 软删除通知
        int deletedCount = notificationRepository.deleteByIds(currentUserId, notificationIds);

        log.info("删除通知: userId={}, count={}", currentUserId, deletedCount);
    }

    /**
     * 转换为响应DTO
     */
    private NotificationResponse convertToResponse(Notification notification) {
        return NotificationResponse.builder()
                .id(notification.getId())
                .type(notification.getType())
                .title(notification.getTitle())
                .content(notification.getContent())
                .relatedId(notification.getRelatedId())
                .relatedType(notification.getRelatedType())
                .link(notification.getLink())
                .status(notification.getStatus())
                .emailSent(notification.getEmailSent())
                .createdAt(notification.getCreatedAt())
                .readAt(notification.getReadAt())
                .build();
    }

    @Override
    @Transactional
    public void sendTemplateNotification(Long receiverId,
                                         String templateCode,
                                         Map<String, Object> params,
                                         NotificationType type,
                                         Long relatedId,
                                         String relatedType,
                                         String link) {
        var locale = org.springframework.context.i18n.LocaleContextHolder.getLocale();
        var rendered = templateService.render(templateCode, locale, params == null ? Map.of() : params);

        boolean enableInApp = rendered.channels() != null && rendered.channels().contains(com.campus.marketplace.common.enums.NotificationChannel.IN_APP);
        boolean enableEmail = rendered.channels() != null && rendered.channels().contains(com.campus.marketplace.common.enums.NotificationChannel.EMAIL);
        boolean enableWebPush = rendered.channels() != null && rendered.channels().contains(com.campus.marketplace.common.enums.NotificationChannel.WEB_PUSH);

        // 站内通知（受退订控制）
        if (enableInApp) {
            try {
                sendNotification(receiverId, type, rendered.title(), rendered.content(), relatedId, relatedType, link);
            } catch (Exception e) {
                log.warn("站内通知发送失败（模板）：userId={}, tpl={}", receiverId, templateCode, e);
            }
        }

        // 邮件通知（受退订与静默控制）
        if (enableEmail) {
            boolean unsubEmail = preferenceService.isUnsubscribed(receiverId, type.name(), NotificationChannel.EMAIL);
            if (!unsubEmail) {
                try {
                    sendEmailNotification(receiverId, rendered.title(), rendered.content());
                } catch (Exception e) {
                    log.warn("邮件通知发送失败（模板）：userId={}, tpl={}", receiverId, templateCode, e);
                }
            } else {
                log.debug("用户退订了邮件渠道，跳过：userId={}, template={}", receiverId, templateCode);
            }
        }

        // WebPush（受退订控制）
        if (enableWebPush) {
            boolean unsubWebPush = preferenceService.isUnsubscribed(receiverId, type.name(), NotificationChannel.WEB_PUSH);
            if (!unsubWebPush) {
                try {
                    webPushService.send(receiverId, rendered.title(), rendered.content(), link);
                } catch (Exception e) {
                    log.warn("WebPush 发送失败（模板）：userId={}, tpl={}", receiverId, templateCode, e);
                }
            }
        }
    }

}
