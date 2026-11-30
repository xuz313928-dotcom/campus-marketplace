package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.MessageSearchHistory;
import com.campus.marketplace.common.dto.MessageSearchStatistics;
import com.campus.marketplace.common.dto.MessageSearchSuggestion;
import com.campus.marketplace.common.dto.request.MessageSearchRequest;
import com.campus.marketplace.common.dto.request.SendMessageRequest;
import com.campus.marketplace.common.dto.response.ConversationResponse;
import com.campus.marketplace.common.dto.response.MessageResponse;
import com.campus.marketplace.common.dto.response.MessageReceiptResponse;
import com.campus.marketplace.common.dto.response.MessageSearchResponse;
import com.campus.marketplace.common.entity.Conversation;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.repository.GoodsRepository;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.service.GoodsDetailAccess;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import com.campus.marketplace.common.entity.Message;
import com.campus.marketplace.common.entity.MessageSearchHistoryEntity;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.MessageStatus;
import com.campus.marketplace.common.enums.MessageType;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.security.PermissionCodes;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.common.utils.SensitiveWordFilter;
import com.campus.marketplace.service.ComplianceService;
import com.campus.marketplace.repository.BlacklistRepository;
import com.campus.marketplace.repository.ConversationRepository;
import com.campus.marketplace.repository.MessageRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.MessageService;
import com.campus.marketplace.websocket.WebSocketSessionManager;
import com.campus.marketplace.common.dto.websocket.WebSocketMessage;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.LocalDateTime;

/**
 * 消息服务实现类
 *
 * 实现私信发送、查询、未读消息数管理等功能
 *
 * 技术亮点：
 * 1. 使用 WebSocket 实时推送消息
 * 2. 使用 Redis 缓存未读消息数
 * 3. 集成敏感词过滤
 * 4. 支持黑名单拦截
 * 5. 自动创建/获取会话
 *
 * @author BaSui
 * @date 2025-10-29
 */

@Slf4j
@Service
public class MessageServiceImpl implements MessageService {

    private final UserRepository userRepository;
    private final GoodsRepository goodsRepository;
    private final OrderRepository orderRepository;
    @Value("${file.upload.dir:./uploads}") private String uploadDir = "./uploads";
    private final MessageRepository messageRepository;
    private final ConversationRepository conversationRepository;
    private final BlacklistRepository blacklistRepository;
    private final SensitiveWordFilter sensitiveWordFilter;
    private final ComplianceService complianceService;
    private final WebSocketSessionManager sessionManager;
    private final RedisTemplate<String, Object> redisTemplate;
    private final ObjectMapper objectMapper;
    private final com.campus.marketplace.repository.MessageSearchHistoryRepository searchHistoryRepository;

    /**
     * 构造函数 - 显式注入依赖
     * 
     * 注意：sessionManager 使用 @Qualifier 指定注入 messageSessionManager
     * 避免与 disputeSessionManager 和 webSocketSessionManager 冲突
     */
    public MessageServiceImpl(
            UserRepository userRepository,
            GoodsRepository goodsRepository,
            OrderRepository orderRepository,
            MessageRepository messageRepository,
            ConversationRepository conversationRepository,
            BlacklistRepository blacklistRepository,
            SensitiveWordFilter sensitiveWordFilter,
            ComplianceService complianceService,
            @Qualifier("messageSessionManager") WebSocketSessionManager sessionManager,
            RedisTemplate<String, Object> redisTemplate,
            ObjectMapper objectMapper,
            com.campus.marketplace.repository.MessageSearchHistoryRepository searchHistoryRepository
    ) {
        this.userRepository = userRepository;
        this.goodsRepository = goodsRepository;
        this.orderRepository = orderRepository;
        this.messageRepository = messageRepository;
        this.conversationRepository = conversationRepository;
        this.blacklistRepository = blacklistRepository;
        this.sensitiveWordFilter = sensitiveWordFilter;
        this.complianceService = complianceService;
        this.sessionManager = sessionManager;
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
        this.searchHistoryRepository = searchHistoryRepository;
    }

    /**
     * Redis Key 前缀：未读消息数
     */
    private static final String UNREAD_COUNT_KEY = "msg:unread:";

    /**
     * 未读消息数缓存过期时间（秒）- 1小时
     */
    private static final long UNREAD_COUNT_EXPIRE_SECONDS = 3600;

    /**
     * 发送消息
     *
     * 流程说明：
     * 1. 验证发送者和接收者
     * 2. 检查黑名单
     * 3. 敏感词过滤
     * 4. 创建或获取会话
     * 5. 保存消息到数据库
     * 6. 更新会话最后消息
     * 7. 更新未读消息数（Redis）
     * 8. 通过 WebSocket 实时推送消息
     *
     * @param request 发送消息请求
     * @return 消息ID
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public Long sendMessage(SendMessageRequest request) {
        // 1. 获取当前用户
        String username = SecurityUtil.getCurrentUsername();
        User sender = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 2. 验证接收者
        User receiver = userRepository.findById(request.receiverId())
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND, "接收者不存在"));

        if (!sender.isActive() || sender.getDeletedAt() != null) {
            throw new BusinessException(ErrorCode.USER_BANNED);
        }
        if (!receiver.isActive() || receiver.getDeletedAt() != null) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "对方账号暂不可用，无法发送消息");
        }

        // 2.1 校区限制只约束新会话；已建立的双方会话可继续沟通（例如校区迁移后）。
        try {
            if (!SecurityUtil.hasAuthority(PermissionCodes.SYSTEM_CAMPUS_CROSS)) {
                if (sender.getCampusId() != null && receiver.getCampusId() != null
                        && !sender.getCampusId().equals(receiver.getCampusId())
                        && conversationRepository.findByTwoUsers(sender.getId(), receiver.getId()).isEmpty()) {
                    throw new BusinessException(ErrorCode.FORBIDDEN, "暂不支持向其他校区发起新会话");
                }
            }
        } catch (BusinessException e) {
            throw e;
        } catch (Exception ignored) { }

        // 3. 不能给自己发消息
        if (sender.getId().equals(receiver.getId())) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "不能给自己发消息");
        }

        // 4. 检查是否被拉黑
        boolean isBlocked = blacklistRepository.existsByUserIdAndBlockedUserId(receiver.getId(), sender.getId());
        if (isBlocked) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "对方已将你拉黑，无法发送消息");
        }

        // 5. 用户不能冒充系统；图片只接受本站上传目录，避免外部跟踪地址。
        if (request.messageType() == null || request.messageType() == MessageType.SYSTEM) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "不支持发送此类型的消息");
        }
        String content = request.content();
        if (content == null || content.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "消息内容不能为空");
        }
        if (request.messageType() == MessageType.IMAGE) {
            content = content.trim();
            if (!content.matches("^/(?:api/)?uploads/messages/[0-9]{4}/[0-9]{2}/[0-9]{2}/[A-Za-z0-9_-]+\\.(?i:png|jpe?g|gif|webp|bmp)$")) {
                throw new BusinessException(ErrorCode.INVALID_PARAMETER, "请使用聊天中的图片上传功能发送图片");
            }
            Path base = Path.of(uploadDir).toAbsolutePath().normalize();
            String relative = content.replaceFirst("^/(?:api/)?uploads/", "");
            Path file = base.resolve(relative).normalize();
            if (!file.startsWith(base.resolve("messages")) || !Files.isRegularFile(file)) {
                throw new BusinessException(ErrorCode.INVALID_PARAMETER, "图片不存在，请重新上传后发送");
            }
        } else if (request.messageType() == MessageType.GOODS_CARD) {
            content = goodsCardContent(content, sender, receiver);
        } else if (complianceService != null) {
            var mod = complianceService.moderateText(content, "MESSAGE_CONTENT");
            if (mod.hit() && mod.action() == com.campus.marketplace.common.enums.ComplianceAction.BLOCK) {
                throw new BusinessException(ErrorCode.INVALID_PARAM, "消息包含敏感词，已被拦截");
            }
            content = mod.filteredText();
        } else if (sensitiveWordFilter.contains(content)) {
            log.warn("检测到敏感词：senderId={}", sender.getId());
            content = sensitiveWordFilter.filter(content);
        }

        // 6. 创建或获取会话
        Conversation conversation = getOrCreateConversation(sender.getId(), receiver.getId());

        // 7. 创建消息
        Message message = Message.builder()
                .conversationId(conversation.getId())
                .senderId(sender.getId())
                .receiverId(receiver.getId())
                .messageType(request.messageType())
                .content(content)
                .status(MessageStatus.UNREAD)
                .isRecalled(false)
                .build();

        // 8. 保存消息
        message = messageRepository.save(message);
        log.info("💬 消息已发送：messageId={}, senderId={}, receiverId={}, type={}",
                message.getId(), sender.getId(), receiver.getId(), message.getMessageType());

        // 9. 更新会话最后消息
        conversation.updateLastMessage(message.getId(), message.getCreatedAt());
        conversationRepository.save(conversation);

        // 外部可见副作用在提交后执行；未读数由真实已提交消息重新计算。
        Message savedMessage = message;
        afterCommit(() -> {
            invalidateUnreadCount(receiver.getId());
            pushMessageViaWebSocket(receiver.getId(), savedMessage, sender);
        });

        return message.getId();
    }

    /**
     * 获取当前登录用户的未读消息数
     */
    @Override
    public int getUnreadCount() {
        String username = SecurityUtil.getCurrentUsername();
        User currentUser = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        return getUnreadCount(currentUser.getId());
    }

    /**
     * 获取指定用户的未读消息数
     *
     * 优先从 Redis 缓存读取，缓存未命中则从数据库查询并更新缓存
     *
     * @param userId 用户ID
     * @return 未读消息数
     */
    @Override
    public int getUnreadCount(Long userId) {
        String key = UNREAD_COUNT_KEY + userId;

        // 1. 尝试从 Redis 获取
        Object cached = null;
        try {
            var ops = redisTemplate.opsForValue();
            if (ops != null) {
                cached = ops.get(key);
            }
        } catch (Exception e) {
            log.warn("Redis 读取未读数失败，降级为数据库查询: {}", e.getMessage());
        }
        if (cached != null) {
            return ((Number) cached).intValue();
        }

        // 2. 从数据库查询
        long count = messageRepository.countByReceiverIdAndStatus(userId, MessageStatus.UNREAD);

        // 3. 更新缓存
        try {
            var ops = redisTemplate.opsForValue();
            if (ops != null) {
                ops.set(key, count, Duration.ofSeconds(UNREAD_COUNT_EXPIRE_SECONDS));
            }
        } catch (Exception e) {
            log.warn("Redis 回填未读数失败: {}", e.getMessage());
        }

        log.debug("📊 查询未读消息数：userId={}, count={}", userId, count);
        return (int) count;
    }

    /**
     * 查询会话列表
     *
     * 返回当前用户的所有会话，按最后消息时间倒序
     *
     * @param page 页码（从0开始）
     * @param size 每页大小
     * @return 会话列表
     */
    @Override
    @Transactional(readOnly = true)
    public Page<ConversationResponse> listConversations(int page, int size) {
        // 1. 获取当前用户
        String username = SecurityUtil.getCurrentUsername();
        User currentUser = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 2. 分页查询会话
        if (page < 0 || size < 1 || size > 50)
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "分页参数无效，每页最多50条");
        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "lastMessageTime", "id"));
        Page<Conversation> conversationPage = conversationRepository.findByUserIdPaginated(currentUser.getId(), pageable);

        var lastIds = conversationPage.getContent().stream().map(Conversation::getLastMessageId)
                .filter(java.util.Objects::nonNull).toList();
        var lastMessages = messageRepository.findAllById(lastIds).stream()
                .collect(Collectors.toMap(Message::getId, message -> message));

        // 3. 转换为 DTO
        return conversationPage.map(conversation -> {
            // 获取对方用户ID
            Long otherUserId = conversation.getOtherUserId(currentUser.getId());
            User otherUser = userRepository.findById(otherUserId)
                    .orElse(null);

            // 查询未读消息数
            int unreadCount = (int) messageRepository.countByConversationIdAndReceiverIdAndStatus(
                    conversation.getId(), currentUser.getId(), MessageStatus.UNREAD);

            Message lastMessage = lastMessages.get(conversation.getLastMessageId());
            String preview = null;
            if (lastMessage != null && conversation.getId().equals(lastMessage.getConversationId())) {
                preview = Boolean.TRUE.equals(lastMessage.getIsRecalled()) ? "[消息已撤回]"
                        : lastMessage.getMessageType() == MessageType.IMAGE ? "[图片]"
                        : lastMessage.getMessageType() == MessageType.GOODS_CARD ? goodsCardPreview(lastMessage.getContent())
                        : lastMessage.getContent();
            }

            return ConversationResponse.builder()
                    .conversationId(conversation.getId())
                    .otherUserId(otherUserId)
                    .otherUsername(otherUser != null ? otherUser.getUsername() : "未知用户")
                    .otherAvatar(otherUser != null ? otherUser.getAvatar() : null)
                    .lastMessageId(conversation.getLastMessageId())
                    .lastMessageContent(preview)
                    .lastMessageTime(conversation.getLastMessageTime())
                    .unreadCount(unreadCount)
                    .build();
        });
    }

    /**
     * 查询聊天记录
     *
     * 返回指定会话的消息列表，按创建时间倒序
     *
     * @param conversationId 会话ID
     * @param page 页码（从0开始）
     * @param size 每页大小
     * @return 消息列表
     */
    @Override
    @Transactional(readOnly = true)
    public Page<MessageResponse> listMessages(Long conversationId, int page, int size) {
        return listMessages(conversationId, page, size, null);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<MessageResponse> listMessages(Long conversationId, int page, int size, Long beforeId) {
        if (page < 0 || size < 1 || size > 50 || (beforeId != null && (beforeId < 1 || page != 0))) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "消息分页参数无效，游标查询每页最多50条");
        }
        // 1. 获取当前用户
        String username = SecurityUtil.getCurrentUsername();
        User currentUser = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 2. 验证会话权限
        Conversation conversation = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "会话不存在"));

        if (!conversation.getUser1Id().equals(currentUser.getId()) &&
                !conversation.getUser2Id().equals(currentUser.getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "无权查看该会话");
        }

        // 3. 分页查询消息
        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "id"));
        Page<Message> messagePage = beforeId == null
                ? messageRepository.findByConversationIdOrderByIdDesc(conversationId, pageable)
                : messageRepository.findByConversationIdAndIdLessThanOrderByIdDesc(conversationId, beforeId, pageable);
        Map<Long, User> participants = new java.util.HashMap<>();
        participants.put(currentUser.getId(), currentUser);
        userRepository.findById(conversation.getOtherUserId(currentUser.getId()))
                .ifPresent(user -> participants.put(user.getId(), user));

        // 4. 转换为 DTO；撤回后不再向客户端返回原文，数据库保留记录供已有取证流程使用。
        return messagePage.map(message -> MessageResponse.builder()
                .messageId(message.getId())
                .conversationId(message.getConversationId())
                .senderId(message.getSenderId())
                .senderUsername(participants.containsKey(message.getSenderId()) ? participants.get(message.getSenderId()).getUsername() : null)
                .senderAvatar(participants.containsKey(message.getSenderId()) ? participants.get(message.getSenderId()).getAvatar() : null)
                .receiverId(message.getReceiverId())
                .receiverUsername(participants.containsKey(message.getReceiverId()) ? participants.get(message.getReceiverId()).getUsername() : null)
                .messageType(message.getMessageType())
                .content(Boolean.TRUE.equals(message.getIsRecalled()) ? null : message.getContent())
                .status(message.getStatus())
                .isRecalled(message.getIsRecalled())
                .createdAt(message.getCreatedAt())
                .readAt(message.getReadAt())
                .build());
    }

    /**
     * 创建或获取会话
     *
     * 规则：会话的 user1Id < user2Id，保证唯一性
     *
     * @param userId1 用户1 ID
     * @param userId2 用户2 ID
     * @return 会话
     */
    private Conversation getOrCreateConversation(Long userId1, Long userId2) {
        // 查询会话
        return conversationRepository.findByTwoUsers(userId1, userId2)
                .orElseGet(() -> {
                    // 会话不存在，创建新会话
                    // 保证 user1Id < user2Id
                    Long smallerId = Math.min(userId1, userId2);
                    Long largerId = Math.max(userId1, userId2);

                    Conversation newConversation = Conversation.builder()
                            .user1Id(smallerId)
                            .user2Id(largerId)
                            .lastMessageTime(LocalDateTime.now())
                            .build();

                    newConversation = conversationRepository.save(newConversation);
                    log.info("🆕 创建新会话：conversationId={}, user1Id={}, user2Id={}",
                            newConversation.getId(), smallerId, largerId);

                    return newConversation;
                });
    }

    private String goodsCardContent(String suppliedContent, User sender, User receiver) {
        Long id;
        try {
            var payload = objectMapper.readTree(suppliedContent);
            var rawId = payload == null ? null : payload.get("goodsId");
            if (payload == null || !payload.isObject() || rawId == null) {
                throw new IllegalArgumentException();
            }
            if (rawId.isTextual() && rawId.textValue().matches("[1-9][0-9]*")) {
                // 路由和客户端 ID 使用规范十进制文本，直接解析 Long，避免浮点精度损失。
                id = Long.valueOf(rawId.textValue());
            } else if (rawId.isIntegralNumber() && rawId.canConvertToLong() && rawId.longValue() > 0) {
                id = rawId.longValue();
            } else {
                throw new IllegalArgumentException();
            }
        } catch (Exception invalid) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "请选择有效商品后发送");
        }
        Goods goods = goodsRepository.findById(id)
                .orElseThrow(() -> new BusinessException(ErrorCode.GOODS_NOT_FOUND));
        if (!java.util.Objects.equals(goods.getSellerId(), sender.getId())
                && !java.util.Objects.equals(goods.getSellerId(), receiver.getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能分享当前双方发布的商品");
        }
        GoodsDetailAccess.requireVisible(goods, userRepository, orderRepository);
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("goodsId", goods.getId());
        card.put("title", goods.getTitle());
        card.put("price", goods.getPrice());
        card.put("coverImage", goods.getImages() != null && goods.getImages().length > 0 ? goods.getImages()[0] : null);
        card.put("sellerId", goods.getSellerId());
        card.put("status", goods.getStatus());
        try {
            return objectMapper.writeValueAsString(card);
        } catch (Exception invalid) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "商品卡片暂时无法发送，请重试");
        }
    }

    private String goodsCardPreview(String content) {
        try {
            var card = objectMapper.readTree(content);
            String title = card == null ? "" : card.path("title").asText("");
            return title.isBlank() ? "[商品]" : "[商品] " + title;
        } catch (Exception invalid) {
            return "[商品]";
        }
    }


    @Override
    @Transactional(readOnly = true)
    public List<MessageReceiptResponse> listOwnMessageReceipts(Long conversationId, List<Long> messageIds) {
        if (conversationId == null || conversationId < 1 || messageIds == null || messageIds.isEmpty()
                || messageIds.size() > 100 || messageIds.stream().anyMatch(id -> id == null || id < 1)) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "回执查询需要1至100个有效消息ID");
        }
        User currentUser = userRepository.findByUsername(SecurityUtil.getCurrentUsername())
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
        Conversation conversation = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "会话不存在"));
        if (!java.util.Objects.equals(conversation.getUser1Id(), currentUser.getId())
                && !java.util.Objects.equals(conversation.getUser2Id(), currentUser.getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "无权查看该会话");
        }
        List<Long> ids = new ArrayList<>(new java.util.LinkedHashSet<>(messageIds));
        return messageRepository.findOwnReceipts(conversationId, currentUser.getId(), ids);
    }

    private void afterCommit(Runnable work) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { work.run(); }
            });
        } else {
            work.run();
        }
    }

    private void invalidateUnreadCount(Long userId) {
        try {
            redisTemplate.delete(UNREAD_COUNT_KEY + userId);
        } catch (Exception ex) {
            log.warn("Redis 未读数缓存失效失败，下一次读取将重试: {}", ex.getMessage());
        }
    }

    /**
     * 通过 WebSocket 实时推送消息
     *
     * @param receiverId 接收者ID
     * @param message 消息实体
     * @param sender 发送者
     */
    private void pushMessageViaWebSocket(Long receiverId, Message message, User sender) {
        try {
            // 1. 检查接收者是否在线
            WebSocketSession receiverSession = sessionManager.getSession(receiverId);
            if (receiverSession == null || !receiverSession.isOpen()) {
                log.debug("📴 接收者不在线，无法实时推送：receiverId={}", receiverId);
                return;
            }

            // 2. 构建 WebSocket 消息
            WebSocketMessage wsMessage = WebSocketMessage.builder()
                    .type("NEW_MESSAGE")
                    .content(message.getContent())
                    .fromUserId(sender.getId())
                    .toUserId(receiverId)
                    .messageId(message.getId())
                    .timestamp(System.currentTimeMillis())
                    .build();

            // 3. 发送消息
            String json = objectMapper.writeValueAsString(wsMessage);
            receiverSession.sendMessage(new TextMessage(json));

            log.info("📡 消息已实时推送：receiverId={}, messageId={}", receiverId, message.getId());
        } catch (Exception e) {
            log.error("❌ WebSocket 推送消息失败：receiverId={}, messageId={}", receiverId, message.getId(), e);
        }
    }

    /**
     * 标记会话消息为已读
     *
     * 功能说明：
     * 1. 验证会话权限
     * 2. 批量标记未读消息为已读
     * 3. 更新 Redis 未读消息数
     * 4. 通过 WebSocket 通知对方（可选）
     *
     * @param conversationId 会话ID
     * @return 已读消息数量
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public int markConversationAsRead(Long conversationId) {
        // 1. 获取当前用户
        String username = SecurityUtil.getCurrentUsername();
        User currentUser = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 2. 验证会话权限
        Conversation conversation = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "会话不存在"));

        if (!conversation.getUser1Id().equals(currentUser.getId()) &&
                !conversation.getUser2Id().equals(currentUser.getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "无权访问该会话");
        }

        // 3. 批量标记消息为已读
        int count = messageRepository.markAsReadByConversation(
                conversationId, currentUser.getId(), MessageStatus.READ);

        if (count > 0) {
            afterCommit(() -> invalidateUnreadCount(currentUser.getId()));
            log.info("会话已标记为已读：conversationId={}, userId={}, count={}", conversationId, currentUser.getId(), count);
        }

        return count;
    }

    /**
     * 撤回消息
     *
     * 功能说明：
     * 1. 验证消息所有权
     * 2. 检查撤回时限（1分钟内）
     * 3. 更新消息撤回状态
     * 4. 通过 WebSocket 通知对方
     *
     * @param messageId 消息ID
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void recallMessage(Long messageId) {
        // 1. 获取当前用户
        String username = SecurityUtil.getCurrentUsername();
        User currentUser = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 2. 查询消息
        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "消息不存在"));

        // 3. 验证消息所有权
        if (!message.getSenderId().equals(currentUser.getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能撤回自己发送的消息");
        }

        // 4. 检查是否已撤回
        if (Boolean.TRUE.equals(message.getIsRecalled())) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "消息已撤回");
        }

        // 5. 检查撤回时限
        if (!message.canRecall()) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "超过撤回时限（1分钟内）");
        }

        // 6. 撤回消息
        message.recall();
        if (message.isUnread()) message.markAsRead();
        messageRepository.save(message);

        log.info("🔙 消息已撤回：messageId={}, senderId={}", messageId, currentUser.getId());

        // 7. 通过 WebSocket 通知接收者
        afterCommit(() -> {
            invalidateUnreadCount(message.getReceiverId());
            notifyMessageRecalled(message.getReceiverId(), messageId);
        });
    }

    /**
     * 通过 WebSocket 通知消息撤回
     *
     * @param receiverId 接收者ID
     * @param messageId 消息ID
     */
    private void notifyMessageRecalled(Long receiverId, Long messageId) {
        try {
            WebSocketSession receiverSession = sessionManager.getSession(receiverId);
            if (receiverSession == null || !receiverSession.isOpen()) {
                log.debug("📴 接收者不在线，无法通知撤回：receiverId={}", receiverId);
                return;
            }

            WebSocketMessage wsMessage = WebSocketMessage.builder()
                    .type("MESSAGE_RECALLED")
                    .messageId(messageId)
                    .timestamp(System.currentTimeMillis())
                    .build();

            String json = objectMapper.writeValueAsString(wsMessage);
            receiverSession.sendMessage(new TextMessage(json));

            log.info("🔙 撤回通知已发送：receiverId={}, messageId={}", receiverId, messageId);
        } catch (Exception e) {
            log.error("❌ WebSocket 通知撤回失败：receiverId={}, messageId={}", receiverId, messageId, e);
        }
    }

    @Override
    @Transactional(readOnly = true)
    public Page<MessageSearchResponse> searchMessages(MessageSearchRequest request, Long currentUserId) {
        Pageable pageable = PageRequest.of(request.getPage(), request.getSize());
        Page<Message> messages = messageRepository.findByConversationIdOrderByCreatedAtDesc(request.getDisputeId(), pageable);

        searchHistoryRepository.save(MessageSearchHistoryEntity.builder()
                .userId(currentUserId)
                .disputeId(request.getDisputeId())
                .keyword(request.getKeyword())
                .resultCount((int) messages.getTotalElements())
                .build());

        return messages.map(msg -> MessageSearchResponse.builder()
                .messageId(msg.getId())
                .content(msg.getContent())
                .senderId(msg.getSenderId())
                .timestamp(msg.getCreatedAt())
                .isOwn(msg.getSenderId().equals(currentUserId))
                .isRecalled(msg.getIsRecalled())
                .build());
    }

    @Override
    @Transactional(readOnly = true)
    public List<MessageSearchSuggestion> getSearchSuggestions(Long disputeId, String keyword, String type, int limit, Long currentUserId) {
        List<String> keywords = searchHistoryRepository.findSimilarKeywords(currentUserId, disputeId, keyword);
        return keywords.stream()
                .limit(limit)
                .map(k -> MessageSearchSuggestion.builder()
                        .text(k)
                        .type("keyword")
                        .build())
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public List<MessageSearchHistory> getSearchHistory(Long disputeId, int limit, Long currentUserId) {
        List<MessageSearchHistoryEntity> entities = searchHistoryRepository
                .findTop10ByUserIdAndDisputeIdOrderBySearchedAtDesc(currentUserId, disputeId);
        return entities.stream()
                .limit(limit)
                .map(e -> MessageSearchHistory.builder()
                        .id(e.getId())
                        .keyword(e.getKeyword())
                        .searchedAt(e.getSearchedAt())
                        .resultCount(e.getResultCount())
                        .filters(e.getFilters())
                        .build())
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void clearSearchHistory(Long disputeId, Long currentUserId) {
        searchHistoryRepository.deleteByUserIdAndDisputeId(currentUserId, disputeId);
    }

    @Override
    @Transactional(readOnly = true)
    public MessageSearchStatistics getSearchStatistics(Long disputeId, Long currentUserId) {
        Long total = searchHistoryRepository.countUserSearches(currentUserId, disputeId);
        Long successful = searchHistoryRepository.countSuccessfulSearches(currentUserId, disputeId);

        return MessageSearchStatistics.builder()
                .totalSearches(total)
                .successRate(total > 0 ? (double) successful / total : 0.0)
                .recentSearches(getSearchHistory(disputeId, 5, currentUserId))
                .popularKeywords(new ArrayList<>())
                .build();
    }
}
