package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.request.CreateOrderRequest;
import com.campus.marketplace.common.dto.request.PayOrderRequest;
import com.campus.marketplace.common.dto.request.PaymentCallbackRequest;
import com.campus.marketplace.common.dto.response.OrderResponse;
import com.campus.marketplace.common.dto.response.PaymentResponse;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.security.PermissionCodes;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.GoodsRepository;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.OrderService;
import com.campus.marketplace.service.PaymentService;
import com.campus.marketplace.service.NotificationService;
import com.campus.marketplace.common.component.NotificationDispatcher;
import com.campus.marketplace.common.config.properties.OrderProperties;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.repository.CouponUserRelationRepository;
import com.campus.marketplace.service.CouponService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * 订单服务实现类
 *
 * 实现订单创建、查询、支付等功能
 *
 * @author BaSui
 * @date 2025-10-29
 */

@Slf4j
@Service
@RequiredArgsConstructor
public class OrderServiceImpl implements OrderService {
    private final com.campus.marketplace.service.algorithm.TransactionRiskService transactionRisk;

    private final OrderRepository orderRepository;
    private final GoodsRepository goodsRepository;
    private final UserRepository userRepository;
    private final PaymentService paymentService;
    @org.springframework.beans.factory.annotation.Autowired
    private AlipayPaymentService alipayPaymentService;
    private final com.campus.marketplace.service.LogisticsService logisticsService;
    private final com.campus.marketplace.repository.ReviewRepository reviewRepository;
    private final com.campus.marketplace.common.utils.SensitiveWordFilter sensitiveWordFilter;
    private final NotificationService notificationService;
    private final NotificationDispatcher notificationDispatcher;
    private final OrderProperties orderProperties;
    private final AuditLogService auditLogService;
    private final CouponUserRelationRepository couponUserRelationRepository;
    private final CouponService couponService;
    private final com.campus.marketplace.repository.MeetupReservationRepository meetupReservationRepository;
    private final org.springframework.cache.CacheManager cacheManager;
    private final com.campus.marketplace.service.meetup.OnlineCompletionService completionService;
    private final com.campus.marketplace.service.meetup.CreditPolicy creditPolicy;
    private final com.campus.marketplace.service.meetup.CreditSettlementService creditSettlements;
    private final com.campus.marketplace.service.meetup.TradeCompletionGuard completionGuard;
    private final com.campus.marketplace.service.ReviewService reviewService;
    

    /**
     * 创建订单
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public String createOrder(CreateOrderRequest request) {
        log.info("创建订单: goodsId={}, couponId={}", request.goodsId(), request.couponId());

        String username = SecurityUtil.getCurrentUsername();
        User buyer = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 为避免并发下单，使用行级写锁加载商品
        Goods goods = goodsRepository.findByIdForUpdate(request.goodsId())
                .orElseThrow(() -> new BusinessException(ErrorCode.GOODS_NOT_FOUND));
        // 校区隔离：普通用户禁止跨校购买
        try {
            // 无跨校权限时，要求买家与物品同校区
            if (!com.campus.marketplace.common.utils.SecurityUtil.hasAuthority(PermissionCodes.SYSTEM_CAMPUS_CROSS)) {
                if (buyer.getCampusId() != null && goods.getCampusId() != null
                        && !buyer.getCampusId().equals(goods.getCampusId())) {
                    throw new BusinessException(ErrorCode.FORBIDDEN, "跨校区购买被禁止");
                }
            }
        } catch (BusinessException e) {
            throw e;
        } catch (Exception ignored) { }

        if (goods.getStatus() == GoodsStatus.SOLD) {
            log.warn("物品已售出: goodsId={}", goods.getId());
            throw new BusinessException(ErrorCode.GOODS_ALREADY_SOLD);
        }

        // 仅支持从 APPROVED 状态进入下单锁定
        if (goods.getStatus() != GoodsStatus.APPROVED) {
            log.warn("物品不在售: goodsId={}, status={}", goods.getId(), goods.getStatus());
            throw new BusinessException(ErrorCode.GOODS_NOT_APPROVED);
        }

        if (meetupReservationRepository != null && meetupReservationRepository.existsByActiveGoodsId(goods.getId())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "这件商品已有线下预约");
        }

        if (goods.getSellerId().equals(buyer.getId())) {
            log.warn("不能购买自己的物品: buyerId={}, goodsId={}", buyer.getId(), goods.getId());
            throw new BusinessException(ErrorCode.CANNOT_BUY_OWN_GOODS);
        }

        boolean hasActiveOrder = orderRepository.existsByGoodsIdAndStatusNot(
                goods.getId(), OrderStatus.CANCELLED
        );
        if (hasActiveOrder) {
            log.warn("物品已有未取消订单: goodsId={}", goods.getId());
            throw new BusinessException(ErrorCode.GOODS_ALREADY_SOLD);
        }

        User seller = userRepository.findById(goods.getSellerId())
                .orElseThrow(() -> new BusinessException(ErrorCode.GOODS_NOT_FOUND, "卖家账号不可用，暂不能购买"));
        if (!seller.isActive() || seller.getDeletedAt() != null) {
            throw new BusinessException(ErrorCode.GOODS_NOT_APPROVED, "卖家账号不可用，暂不能购买");
        }

        var riskSnapshot=transactionRisk.assessForTrade(goods.getId(),buyer.getId());
        String orderNo = generateOrderNo();
        BigDecimal amount = goods.getPrice();
        BigDecimal discountAmount = BigDecimal.ZERO;
        BigDecimal actualAmount = amount.subtract(discountAmount);

        Order order = Order.builder()
                .orderNo(orderNo)
                .goodsId(goods.getId())
                .buyerId(buyer.getId())
                .sellerId(goods.getSellerId())
                .campusId(buyer.getCampusId())
                .amount(amount)
                .discountAmount(discountAmount)
                .actualAmount(actualAmount)
                .status(OrderStatus.PENDING_PAYMENT)
                .couponId(request.couponId())
                .build();

        orderRepository.save(order);
        transactionRisk.linkTrade(((Number)riskSnapshot.get("assessmentId")).longValue(),"ORDER",order.getId());
        log.info("订单创建成功: orderNo={}, buyerId={}, sellerId={}, amount={}",
                orderNo, buyer.getId(), goods.getSellerId(), actualAmount);

        goods.setStatus(GoodsStatus.LOCKED);
        goodsRepository.save(goods);
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization() {
            @Override public void afterCommit() { var cache=cacheManager.getCache("goods:detail"); if(cache!=null) cache.evictIfPresent(goods.getId()); }
        });
        // 商品行锁与显式占用状态保证线上下单和线下预约互斥。

        // 依赖“存在未取消订单即视为被占用”的业务校验避免并发下单。



        // 下单即发送锁定期通知（买家/卖家）
        try {
            if (notificationDispatcher != null) {
                java.util.Map<String, Object> params = new java.util.HashMap<>();
                params.put("orderNo", orderNo);
                params.put("expireMinutes", orderProperties.getMinutes());
                params.put("goodsTitle", goods.getTitle());
                params.put("price", goods.getPrice() != null ? goods.getPrice().toPlainString() : null);

                // 买家提醒
                notificationDispatcher.enqueueTemplate(
                        buyer.getId(),
                        "ORDER_CREATED_LOCKED_BUYER",
                        params,
                        com.campus.marketplace.common.enums.NotificationType.ORDER_CREATED.name(),
                        null,
                        "ORDER",
                        "/orders/" + orderNo
                );
                // 卖家提醒
                notificationDispatcher.enqueueTemplate(
                        goods.getSellerId(),
                        "ORDER_CREATED_LOCKED_SELLER",
                        params,
                        com.campus.marketplace.common.enums.NotificationType.ORDER_CREATED.name(),
                        null,
                        "ORDER",
                        "/orders/" + orderNo
                );
            }
        } catch (Exception e) {
            log.warn("发送下单锁定通知失败: orderNo={}, error={}", orderNo, e.getMessage());
        }

        // 需求变更：提交订单后不再发送邮件/通知，改为仅在支付成功后发送购买成功通知
        // 原“ORDER_CREATED”模板通知调用已移除，避免用户在未支付时就收到邮件

        return orderNo;
    }

    /**
     * 支付订单
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public PaymentResponse payOrder(PayOrderRequest request) {
        log.info("支付订单: orderNo={}, paymentMethod={}", request.orderNo(), request.paymentMethod());

        String username = SecurityUtil.getCurrentUsername();
        User buyer = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        Order order = orderRepository.lockByOrderNo(request.orderNo())
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        if (order.getStatus() != OrderStatus.PENDING_PAYMENT) {
            log.warn("订单状态不正确: orderNo={}, status={}", order.getOrderNo(), order.getStatus());
            if (order.getStatus() == OrderStatus.PAID) {
                throw new BusinessException(ErrorCode.ORDER_PAID);
            } else if (order.getStatus() == OrderStatus.CANCELLED) {
                throw new BusinessException(ErrorCode.ORDER_CANCELLED);
            } else {
                throw new BusinessException(ErrorCode.OPERATION_FAILED);
            }
        }

        if (!order.getBuyerId().equals(buyer.getId())) {
            log.warn("非买家尝试支付订单: orderNo={}, buyerId={}, currentUserId={}",
                    order.getOrderNo(), order.getBuyerId(), buyer.getId());
            throw new BusinessException(ErrorCode.PERMISSION_DENIED);
        }

        PaymentResponse paymentResponse = paymentService.createPayment(order, request.paymentMethod());

        order.setPaymentMethod(request.paymentMethod().name());
        orderRepository.save(order);

        log.info("订单支付创建成功: orderNo={}", order.getOrderNo());
        return paymentResponse;
    }

    /**
     * 处理支付回调
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public boolean handlePaymentCallback(PaymentCallbackRequest request, boolean signatureVerified) {
        log.info("处理支付回调: orderNo={}, transactionId={}, status={}",
                request.orderNo(), request.transactionId(), request.status());

        Order order = orderRepository.lockByOrderNo(request.orderNo())
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        if (!signatureVerified) {
            log.error("支付签名验证失败: orderNo={}", request.orderNo());
            throw new BusinessException(ErrorCode.PAYMENT_FAILED);
        }

        if (request.amount() == null || request.transactionId() == null || request.transactionId().isBlank()
                || !"ALIPAY".equals(order.getPaymentMethod())
                || request.amount().compareTo(order.getActualAmount()) != 0) {
            log.error("支付金额不匹配: orderNo={}, expected={}, actual={}",
                    request.orderNo(), order.getActualAmount(), request.amount());
            throw new BusinessException(ErrorCode.PAYMENT_FAILED);
        }

        if (!"SUCCESS".equals(request.status())) return false;
        if (order.getStatus() != OrderStatus.PENDING_PAYMENT) {
            // 只确认相同渠道流水的已处理成功通知，不重新写状态或重复发送通知。
            return request.transactionId().equals(order.getPaymentTransactionId())
                    && java.util.Set.of(OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED,
                        OrderStatus.COMPLETED, OrderStatus.REVIEWED, OrderStatus.REFUNDING, OrderStatus.REFUNDED)
                        .contains(order.getStatus());
        }
        Goods paidGoods = goodsRepository.findByIdForUpdate(order.getGoodsId())
                .orElseThrow(() -> new BusinessException(ErrorCode.GOODS_NOT_FOUND));
        if (paidGoods.getStatus() != GoodsStatus.LOCKED) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "商品占用与支付订单不一致");
        }
        order.setPaymentTransactionId(request.transactionId());
        order.setStatus(OrderStatus.PAID);
        order.setPaymentTime(LocalDateTime.now());
        orderRepository.save(order);

        paidGoods.setStatus(GoodsStatus.SOLD);
        paidGoods.incrementSoldCount();
        goodsRepository.save(paidGoods);
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                new org.springframework.transaction.support.TransactionSynchronization() {
                    @Override public void afterCommit() {
                        var cache = cacheManager.getCache("goods:detail");
                        if (cache != null) cache.evictIfPresent(order.getGoodsId());
                    }
                });

        log.info("订单支付成功: orderNo={}, transactionId={}", order.getOrderNo(), request.transactionId());
        
        // 仅在此处进行一次通知发送（通过模板队列触发站内+邮件），避免重复邮件
        // 若后续需要更丰富的邮件内容，应改造模板而非在此重复直发

        // 通知卖家与买家（区分角色与配送方式，使用精简模板 + i18n）
        try {
            Goods g = null;
            try { g = goodsRepository.findById(order.getGoodsId()).orElse(null); } catch (Exception ignored) {}
            String goodsTitle = g != null ? g.getTitle() : null;

            // 公共参数
            java.util.Map<String, Object> base = new java.util.HashMap<>();
            base.put("orderNo", order.getOrderNo());
            if (goodsTitle != null) base.put("goodsTitle", goodsTitle);

            // 卖家发货提示（快递：提示发货+收件人；面交：提示约定面交）
            {
                java.util.Map<String, Object> params = new java.util.HashMap<>(base);
                String deliverHint;
                if (order.getDeliveryMethod() == com.campus.marketplace.common.enums.DeliveryMethod.EXPRESS) {
                    String rn = order.getReceiverName() != null ? order.getReceiverName() : "";
                    String rp = order.getReceiverPhone() != null ? order.getReceiverPhone() : "";
                    deliverHint = "请尽快发货；收件人" + rn + (rp.isEmpty() ? "" : "，" + rp);
                } else {
                    deliverHint = "请与买家约定时间地点当面交付";
                }
                params.put("deliverHint", deliverHint);
                notificationDispatcher.enqueueTemplate(
                        order.getSellerId(),
                        "ORDER_PAID_SELLER_SHIP",
                        params,
                        com.campus.marketplace.common.enums.NotificationType.ORDER_PAID.name(),
                        order.getId(),
                        "ORDER",
                        "/orders/" + order.getOrderNo()
                );
            }

            // 买家收货提醒（快递：留意物流签收；面交：按约定面提）
            {
                java.util.Map<String, Object> params = new java.util.HashMap<>(base);
                String deliverHint = (order.getDeliveryMethod() == com.campus.marketplace.common.enums.DeliveryMethod.EXPRESS)
                        ? "请留意物流并按时签收"
                        : "请按约定时间地点当面取货";
                params.put("deliverHint", deliverHint);
                notificationDispatcher.enqueueTemplate(
                        order.getBuyerId(),
                        "ORDER_PAID_BUYER_RECEIVE",
                        params,
                        com.campus.marketplace.common.enums.NotificationType.ORDER_PAID.name(),
                        order.getId(),
                        "ORDER",
                        "/orders/" + order.getOrderNo()
                );
            }
        } catch (Exception ignored) {}
        return true;
    }

    /**
     * 取消超时订单
     *
     * 自动取消超过30分钟未支付的订单，并恢复物品状态
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public int cancelTimeoutOrders() {
        log.info("开始取消超时订单");

        // 查找超时未支付订单：创建时间早于超时阈值
        int minutes = Math.max(1, orderProperties.getMinutes());
        LocalDateTime timeoutThreshold = LocalDateTime.now().minusMinutes(minutes);
        var timeoutOrders = orderRepository.findTimeoutOrderIds(timeoutThreshold);

        int cancelledCount = 0;
        for (Long candidate : timeoutOrders) {
            try {
                Order order=orderRepository.lockById(candidate).orElse(null);
                if(order==null || order.getStatus()!=OrderStatus.PENDING_PAYMENT) continue;
                requireChannelCancellation(order);
                // 取消订单
                order.setStatus(OrderStatus.CANCELLED);
                orderRepository.save(order);

                // 恢复物品状态（仅当处于 LOCKED 时回退到 APPROVED）
                Goods goods = goodsRepository.findById(order.getGoodsId())
                        .orElse(null);
                if (goods != null) {
                    if (goods.getStatus() == GoodsStatus.LOCKED) {
                        goods.setStatus(GoodsStatus.APPROVED);
                        goodsRepository.save(goods);
                        invalidateGoods(goods.getId());
                        log.info("超时取消，物品状态由LOCKED→APPROVED: goodsId={}, orderNo={}", goods.getId(), order.getOrderNo());
                    } else {
                        log.info("超时取消但商品状态非LOCKED，保持不变: goodsId={}, status={}", goods.getId(), goods.getStatus());
                    }
                }

                // 🎯 BaSui 新增：发送超时取消通知
                try {
                    // 通知买家：订单超时未支付已自动取消
                    if (notificationDispatcher != null) {
                        java.util.Map<String, Object> params = new java.util.HashMap<>();
                        params.put("orderNo", order.getOrderNo());
                        params.put("reason", "超时未支付");

                        notificationDispatcher.enqueueTemplate(
                                order.getBuyerId(),
                                "ORDER_TIMEOUT_CANCELLED",
                                params,
                                com.campus.marketplace.common.enums.NotificationType.ORDER_CANCELLED.name(),
                                order.getId(),
                                "ORDER",
                                "/orders/" + order.getOrderNo()
                        );

                        // 通知卖家：订单超时未支付已自动取消
                        notificationDispatcher.enqueueTemplate(
                                order.getSellerId(),
                                "ORDER_TIMEOUT_CANCELLED_SELLER",
                                params,
                                com.campus.marketplace.common.enums.NotificationType.ORDER_CANCELLED.name(),
                                order.getId(),
                                "ORDER",
                                "/orders/" + order.getOrderNo()
                        );
                    }
                } catch (Exception e) {
                    log.warn("发送超时取消通知失败: orderNo={}, error={}", order.getOrderNo(), e.getMessage());
                }

                cancelledCount++;
                log.info("订单已取消: orderNo={}, createdAt={}",
                        order.getOrderNo(), order.getCreatedAt());
            } catch (Exception e) {
                log.error("取消订单失败: orderNo={}", candidate, e);
            }
        }

        log.info("取消超时订单完成: count={}", cancelledCount);
        return cancelledCount;
    }

    /**
     * 取消订单（未支付）并回退资源
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void cancelOrder(String orderNo) {
        String username = SecurityUtil.getCurrentUsername();
        User current = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        Order order = orderRepository.lockByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        boolean isOwner = order.getBuyerId().equals(current.getId()) || order.getSellerId().equals(current.getId());
        if (!isOwner && !(SecurityUtil.hasRole("ADMIN") || SecurityUtil.hasRole("SUPER_ADMIN"))) {
            throw new BusinessException(ErrorCode.PERMISSION_DENIED);
        }

        if (order.getStatus() == OrderStatus.CANCELLED) {
            return; // 幂等
        }
        if (order.getStatus() != OrderStatus.PENDING_PAYMENT) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "非待支付订单不可直接取消，请走退款流程");
        }

        requireChannelCancellation(order);
        order.setStatus(OrderStatus.CANCELLED);
        orderRepository.save(order);

        Goods goods = goodsRepository.findByIdForUpdate(order.getGoodsId()).orElse(null);
        if (goods != null) {
            if (goods.getStatus() == GoodsStatus.LOCKED) {
                goods.setStatus(GoodsStatus.APPROVED);
                goodsRepository.save(goods);
                    invalidateGoods(goods.getId());
            }
        }

        // 优惠券回退（若有绑定）
        couponUserRelationRepository.findFirstByOrderIdAndStatus(order.getId(), com.campus.marketplace.common.enums.CouponStatus.USED)
                .ifPresent(rel -> couponService.refundCoupon(rel.getId()));

        // 通知双方（入队模板）
        java.util.Map<String, Object> params = new java.util.HashMap<>();
        params.put("orderNo", orderNo);
        if (notificationDispatcher != null) {
            try {
                notificationDispatcher.enqueueTemplate(order.getBuyerId(), "ORDER_CANCELLED", params,
                        com.campus.marketplace.common.enums.NotificationType.ORDER_CANCELLED.name(),
                        order.getId(), "ORDER", "/orders/" + orderNo);
                notificationDispatcher.enqueueTemplate(order.getSellerId(), "ORDER_CANCELLED", params,
                        com.campus.marketplace.common.enums.NotificationType.ORDER_CANCELLED.name(),
                        order.getId(), "ORDER", "/orders/" + orderNo);
            } catch (Exception ignored) {}
        }

        // 向后兼容：直接触发站内通知（单元测试使用此接口校验）
        try {
            notificationService.sendNotification(
                    order.getBuyerId(),
                    com.campus.marketplace.common.enums.NotificationType.ORDER_CANCELLED,
                    "订单已取消",
                    "您的订单 " + orderNo + " 已取消，物品已恢复上架",
                    order.getId(),
                    "ORDER",
                    "/orders/" + orderNo
            );
            notificationService.sendNotification(
                    order.getSellerId(),
                    com.campus.marketplace.common.enums.NotificationType.ORDER_CANCELLED,
                    "订单已取消",
                    "订单 " + orderNo + " 已被取消，物品已恢复上架",
                    order.getId(),
                    "ORDER",
                    "/orders/" + orderNo
            );
        } catch (Exception ignored) {}

        // 审计记录
        auditLogService.logActionAsync(current.getId(), current.getUsername(),
                com.campus.marketplace.common.enums.AuditActionType.ORDER_CANCEL,
                "ORDER", order.getId(), "CANCEL", "SUCCESS", null, null);
    }

    /**
     * 评价订单
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void reviewOrder(com.campus.marketplace.common.dto.request.ReviewOrderRequest request) {
        User reviewer=userRepository.findByUsername(SecurityUtil.getCurrentUsername()).orElseThrow(()->new BusinessException(ErrorCode.USER_NOT_FOUND));
        Order order=orderRepository.findByOrderNo(request.orderNo()).orElseThrow(()->new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        reviewService.createReview(new com.campus.marketplace.common.dto.request.CreateReviewRequest(order.getId(),request.rating(),sensitiveWordFilter.filter(request.content()),null,null,null,false),reviewer.getId());
    }

    /**
     * 查询买家订单列表
     */
    @Override
    @Transactional(readOnly = true)
    public Page<ChatPurchase> listChatPurchases(Long peerId, int page, int size) {
        if(peerId==null||peerId<1||page<0||size<1||size>50)throw new BusinessException(ErrorCode.INVALID_PARAMETER,"交易商品分页参数无效");
        User viewer=userRepository.findByUsername(SecurityUtil.getCurrentUsername())
                .orElseThrow(()->new BusinessException(ErrorCode.USER_NOT_FOUND));
        if(peerId.equals(viewer.getId()))throw new BusinessException(ErrorCode.INVALID_PARAMETER,"请选择交易对方");
        return orderRepository.findChatPurchases(viewer.getId(),peerId,
                java.util.List.of(OrderStatus.PENDING_PAYMENT,OrderStatus.CANCELLED),PageRequest.of(page,size)).map(order->{
            Goods item=order.getGoods();
            String image=item!=null&&item.getImages()!=null&&item.getImages().length>0?item.getImages()[0]:null;
            return new ChatPurchase(order.getOrderNo(),order.getGoodsId(),item!=null?item.getTitle():null,
                    image,order.getBuyerId(),order.getSellerId(),order.getActualAmount(),order.getStatus());
        });
    }

    @Override
    @Transactional(readOnly = true)
    public Page<OrderResponse> listBuyerOrders(String status, int page, int size) {
        String username = SecurityUtil.getCurrentUsername();
        User buyer = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        OrderStatus orderStatus = status != null ? OrderStatus.valueOf(status) : null;
        Pageable pageable = PageRequest.of(page, size);

        Page<Order> orders = orderRepository.findByBuyerIdWithDetails(
                buyer.getId(), orderStatus, pageable
        );

        return orders.map(this::convertToResponse);
    }

    /**
     * 查询卖家订单列表
     */
    @Override
    @Transactional(readOnly = true)
    public Page<OrderResponse> listSellerOrders(String status, int page, int size) {
        String username = SecurityUtil.getCurrentUsername();
        User seller = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        OrderStatus orderStatus = status != null ? OrderStatus.valueOf(status) : null;
        Pageable pageable = PageRequest.of(page, size);

        Page<Order> orders = orderRepository.findBySellerIdWithDetails(
                seller.getId(), orderStatus, pageable
        );

        return orders.map(this::convertToResponse);
    }

    /**
     * 查询订单详情
     */
    @Override
    public OrderResponse getOrderDetail(String orderNo) {
        Order order = orderRepository.findByOrderNoWithDetails(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        // 所有者或管理员可见；且无跨校权限的用户若非同校拒绝
        try {
            String username = SecurityUtil.getCurrentUsername();
            User current = userRepository.findByUsername(username).orElse(null);
            boolean isOwner = current != null && (order.getBuyerId().equals(current.getId()) || order.getSellerId().equals(current.getId()));
            boolean isAdmin = SecurityUtil.hasRole("ADMIN") || SecurityUtil.hasRole("SUPER_ADMIN");
            if (!isOwner && !isAdmin) {
                throw new BusinessException(ErrorCode.FORBIDDEN);
            }
            // 已有交易参与者的查看权不因校区迁移消失；管理员跨校查看仍需明确权限。
            if (!isOwner && !SecurityUtil.hasAuthority(PermissionCodes.SYSTEM_CAMPUS_CROSS)) {
                if (current != null && order.getCampusId() != null && current.getCampusId() != null
                        && !order.getCampusId().equals(current.getCampusId())) {
                    throw new BusinessException(ErrorCode.FORBIDDEN, "跨校区访问被禁止");
                }
            }
        } catch (BusinessException e) {
            throw e;
        } catch (Exception ignored) { }

        return convertToResponse(order);
    }

    /**
     * 获取订单实付金额（系统内部使用，无权限校验）
     */
    @Override
    @Transactional(readOnly = true)
    public java.math.BigDecimal getOrderActualAmount(String orderNo) {
        Order order = orderRepository.findByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        return order.getActualAmount() != null ? order.getActualAmount() : order.getAmount();
    }

    /**
     * 更新订单配送/收货信息
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void updateOrderDelivery(String orderNo, com.campus.marketplace.common.dto.request.UpdateOrderDeliveryRequest request) {
        String username = SecurityUtil.getCurrentUsername();
        User current = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        Order order = orderRepository.findByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        // 仅买家本人可更新，且仅限未支付状态
        if (!order.getBuyerId().equals(current.getId())) {
            throw new BusinessException(ErrorCode.PERMISSION_DENIED);
        }
        if (order.getStatus() != com.campus.marketplace.common.enums.OrderStatus.PENDING_PAYMENT) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "当前状态不可修改收货信息");
        }

        if (request.deliveryMethod() == com.campus.marketplace.common.enums.DeliveryMethod.VIRTUAL
                && (order.getGoods() == null || !"VIRTUAL".equals(order.getGoods().getGoodsType()))) {
            throw new BusinessException(ErrorCode.PARAM_ERROR, "只有虚拟商品可以选择双方确认交付");
        }

        // 校验：快递模式必须填写完整的收货信息
        if (request.deliveryMethod() == com.campus.marketplace.common.enums.DeliveryMethod.EXPRESS) {
            if (request.receiverName() == null || request.receiverName().isBlank()
                    || request.receiverPhone() == null || request.receiverPhone().isBlank()
                    || request.receiverAddress() == null || request.receiverAddress().isBlank()) {
                throw new BusinessException(ErrorCode.PARAM_ERROR, "快递模式下收货人/手机号/地址均为必填");
            }
        }

        order.setDeliveryMethod(request.deliveryMethod());
        order.setReceiverName(request.deliveryMethod() == com.campus.marketplace.common.enums.DeliveryMethod.EXPRESS ? request.receiverName() : null);
        order.setReceiverPhone(request.deliveryMethod() == com.campus.marketplace.common.enums.DeliveryMethod.EXPRESS ? request.receiverPhone() : null);
        order.setReceiverAddress(request.deliveryMethod() == com.campus.marketplace.common.enums.DeliveryMethod.EXPRESS ? request.receiverAddress() : null);
        order.setBuyerNote(request.note());
        orderRepository.save(order);
    }

    /**
     * 卖家发货（快递）
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void shipOrder(String orderNo, com.campus.marketplace.common.dto.request.ShipOrderRequest request) {
        String username = SecurityUtil.getCurrentUsername();
        User current = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        Order order = orderRepository.lockByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        if(completionGuard.onlineBlocked(order)) throw new BusinessException(ErrorCode.OPERATION_FAILED,"争议或退款处理中，暂不能发货");
        // 仅卖家可发货
        if (!order.getSellerId().equals(current.getId())) {
            throw new BusinessException(ErrorCode.PERMISSION_DENIED, "仅卖家可发货");
        }
        // 必须已支付
        if (order.getStatus() != com.campus.marketplace.common.enums.OrderStatus.PAID) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "当前状态不可发货");
        }
        // 仅快递模式要求发货
        if (order.getDeliveryMethod() != com.campus.marketplace.common.enums.DeliveryMethod.EXPRESS) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "面交订单无需发货");
        }

        // 创建物流单并更新订单状态为 SHIPPED
        try {
            if (logisticsService != null) {
                logisticsService.createLogistics(order.getId(), request.trackingNumber(), request.company());
            }
        } catch (Exception e) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "创建物流失败: " + e.getMessage());
        }

        order.setStatus(com.campus.marketplace.common.enums.OrderStatus.SHIPPED);
        orderRepository.save(order);

        // 通知买家
        try {
            java.util.Map<String, Object> params = new java.util.HashMap<>();
            params.put("orderNo", order.getOrderNo());
            params.put("logisticsCompany", request.company().name());
            params.put("trackingNumber", request.trackingNumber());
            notificationDispatcher.enqueueTemplate(order.getBuyerId(), "ORDER_SHIPPED", params,
                    com.campus.marketplace.common.enums.NotificationType.ORDER_SHIPPED.name(),
                    order.getId(), "ORDER", "/orders/" + order.getOrderNo());
        } catch (Exception ignored) {}
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void virtualDeliverOrder(String orderNo, com.campus.marketplace.common.dto.request.VirtualDeliveryRequest request) {
        String username = SecurityUtil.getCurrentUsername();
        User current = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
        Order order = orderRepository.lockByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        if (!order.getSellerId().equals(current.getId())) {
            throw new BusinessException(ErrorCode.PERMISSION_DENIED, "仅卖家可提交虚拟交付");
        }
        if (order.getStatus() != OrderStatus.PAID || order.getDeliveryMethod() != com.campus.marketplace.common.enums.DeliveryMethod.VIRTUAL) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "当前订单不可提交虚拟交付");
        }
        if (completionGuard.onlineBlocked(order)) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "争议或退款处理中，暂不能提交交付");
        }
        order.setSellerDeliveryNote(request.deliveryNote().trim());
        order.setSellerDeliveryConfirmedAt(creditPolicy.now());
        order.setAutoReceiptAt(creditPolicy.now().plusDays(7));
        order.setStatus(OrderStatus.DELIVERED);
        orderRepository.save(order);
        try {
            notificationDispatcher.enqueueTemplate(order.getBuyerId(), "ORDER_DELIVERED",
                    java.util.Map.of("orderNo", order.getOrderNo(), "title", order.getGoods() == null ? "虚拟商品" : order.getGoods().getTitle()),
                    com.campus.marketplace.common.enums.NotificationType.ORDER_SHIPPED.name(), order.getId(), "ORDER", "/orders/" + order.getOrderNo());
        } catch (Exception ignored) {}
    }

    /**
     * 买家确认收货（DELIVERED → COMPLETED）
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void confirmReceipt(String orderNo) {
        String username=SecurityUtil.getCurrentUsername();
        User current=userRepository.findByUsername(username).orElseThrow(()->new BusinessException(ErrorCode.USER_NOT_FOUND));
        Order order=orderRepository.lockByOrderNo(orderNo).orElseThrow(()->new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        if(!order.getBuyerId().equals(current.getId())) throw new BusinessException(ErrorCode.PERMISSION_DENIED,"仅买家可确认收货");
        if(order.getStatus()==OrderStatus.COMPLETED || order.getStatus()==OrderStatus.REVIEWED) return;
        if(order.getStatus()!=OrderStatus.SHIPPED && order.getStatus()!=OrderStatus.DELIVERED) throw new BusinessException(ErrorCode.OPERATION_FAILED,"当前状态不可确认收货");
        if(order.getReceiptConfirmedAt()==null) order.setReceiptConfirmedAt(creditPolicy.now());
        orderRepository.save(order);
        completionService.completeIfReady(order);
    }

    /**
     * 生成唯一订单号
     */
    private void requireChannelCancellation(Order order) {
        if (!"ALIPAY".equals(order.getPaymentMethod())) return;
        if (alipayPaymentService == null) throw new BusinessException(ErrorCode.PAYMENT_QUERY_FAILED, "支付渠道暂不可核对，请稍后重试取消");
        alipayPaymentService.requireUnpaidBeforeCancellation(order);
    }
    private void invalidateGoods(Long id) {
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization() {
            @Override public void afterCommit() { var cache=cacheManager.getCache("goods:detail"); if(cache!=null) cache.evictIfPresent(id); }
        });
    }

    private String generateOrderNo() {
        String timestamp = LocalDateTime.now()
                .format(DateTimeFormatter.ofPattern("yyyyMMddHHmmssSSS"));
        return "ORD" + timestamp + java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    /**
     * 转换为响应 DTO
     */
    private OrderResponse convertToResponse(Order order) {
        Long viewerId=userRepository.findByUsername(SecurityUtil.getCurrentUsername()).map(User::getId).orElse(-1L);
        boolean party=viewerId.equals(order.getBuyerId())||viewerId.equals(order.getSellerId());
        boolean reviewed=reviewRepository.hasReviewed(order.getId(),viewerId);
        LocalDateTime completed=order.getCompletedAt()==null?order.getUpdatedAt():order.getCompletedAt();
        LocalDateTime deadline=(order.getStatus()==OrderStatus.COMPLETED || order.getStatus()==OrderStatus.REVIEWED) && completed!=null?completed.plus(creditPolicy.getReviewPeriod()):null;
        boolean canReview=party && !reviewed && deadline!=null && !deadline.isBefore(creditPolicy.now());
        // 计算支付截止时间
        int minutes = 30;
        try {
            minutes = Math.max(1, orderProperties.getMinutes());
        } catch (Exception ignored) {}
        java.time.LocalDateTime expireAt = order.getCreatedAt() != null
                ? order.getCreatedAt().plusMinutes(minutes)
                : null;

        return OrderResponse.builder()
                .id(order.getId())
                .orderNo(order.getOrderNo())
                .goodsId(order.getGoodsId())
                .goodsTitle(order.getGoods() != null ? order.getGoods().getTitle() : null)
                .goodsImage(order.getGoods() != null && order.getGoods().getImages().length > 0
                        ? order.getGoods().getImages()[0] : null)
                .buyerId(order.getBuyerId())
                .buyerUsername(order.getBuyer() != null ? order.getBuyer().getUsername() : null)
                .sellerId(order.getSellerId())
                .sellerUsername(order.getSeller() != null ? order.getSeller().getUsername() : null)
                .amount(order.getAmount())
                .discountAmount(order.getDiscountAmount())
                .actualAmount(order.getActualAmount())
                .status(order.getStatus())
                .paymentMethod(order.getPaymentMethod())
                .paymentTime(order.getPaymentTime())
                .completedAt(order.getCompletedAt())
                .viewerRole(viewerId.equals(order.getBuyerId())?"BUYER":viewerId.equals(order.getSellerId())?"SELLER":"ADMIN")
                .hasReviewed(reviewed).canReview(canReview).reviewDeadline(deadline)
                .reviews(reviewService.getOrderReviews(order.getId(),viewerId))
                .receiptConfirmedAt(order.getReceiptConfirmedAt())
                .sellerDeliveryConfirmedAt(order.getSellerDeliveryConfirmedAt())
                .sellerDeliveryNote(order.getSellerDeliveryNote())
                .autoReceiptAt(order.getAutoReceiptAt())
                .autoReceipt(Boolean.TRUE.equals(order.getAutoReceipt()))
                .latestRefund(completionGuard.latestRefund(order))
                .completionBlocked(completionGuard.onlineBlocked(order))
                .creditInfo(creditSettlements.describe("ONLINE",order.getId(),order.getCompletedAt(),completionGuard.onlineBlocked(order)))
                .createdAt(order.getCreatedAt())
                .deliveryMethod(order.getDeliveryMethod())
                .receiverName(order.getReceiverName())
                .receiverPhone(order.getReceiverPhone())
                .receiverAddress(order.getReceiverAddress())
                .buyerNote(order.getBuyerNote())
                .paymentExpireAt(expireAt)
                .timeoutMinutes(minutes)
                .build();
    }
}
