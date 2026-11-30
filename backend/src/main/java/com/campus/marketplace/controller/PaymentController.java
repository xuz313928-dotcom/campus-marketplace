package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.request.PayOrderRequest;
import com.campus.marketplace.common.dto.request.PaymentCallbackRequest;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.service.OrderService;
import com.campus.marketplace.service.impl.WechatPaymentService;
import com.campus.marketplace.service.impl.WechatPaymentServiceV2;
import com.campus.marketplace.service.impl.AlipayPaymentService;
import com.campus.marketplace.service.RefundService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import com.wechat.pay.java.core.notification.RequestParam;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.BufferedReader;
import java.util.stream.Collectors;

/**
 * 支付控制器 💳
 *
 * 提供支付创建和回调通知处理接口
 * 支持微信支付V2（沙箱）和V3（正式/沙箱）双版本切换
 *
 * @author BaSui
 * @date 2025-10-29
 */

@Slf4j
@RestController
@RequestMapping("/payment")
@RequiredArgsConstructor
@Tag(name = "支付管理", description = "支付创建、状态查询与第三方回调处理")
public class PaymentController {

    private final OrderService orderService;
    private final RefundService refundService;
    
    /**
     * 微信支付版本配置 🎯
     * v2: 使用V2沙箱环境（推荐开发测试）
     * v3: 使用V3正式/沙箱环境
     */
    @Value("${wechat.pay.version:v3}")
    private String wechatPayVersion;
    
    // V3服务（可选注入）
    @Autowired(required = false)
    private WechatPaymentService wechatPaymentService;
    
    // V2服务（可选注入）
    @Autowired(required = false)
    private WechatPaymentServiceV2 wechatPaymentServiceV2;

    // 支付宝服务（可选注入，用于回调验签）
    @Autowired(required = false)
    private AlipayPaymentService alipayPaymentService;

    @GetMapping("/availability")
    public ApiResponse<java.util.Map<String,Object>> availability() {
        return ApiResponse.success(alipayPaymentService == null
                ? java.util.Map.of("available", false, "mode", "SANDBOX", "message", "支付宝服务未配置")
                : alipayPaymentService.availability());
    }

    /**
     * 创建支付订单 🚀
     *
     * POST /api/payment/create
     *
     * 注：此接口已弃用，请直接使用 POST /api/orders 创建订单并支付
     * OrderService.payOrder() 方法会处理订单创建和支付流程
     *
     * @param request 支付请求
     * @return 提示信息
     */
    @Operation(summary = "创建支付订单")

    @PostMapping("/create")
    @Deprecated
    public ApiResponse<String> createPayment(@Valid @RequestBody PayOrderRequest request) {
        log.info("📥 收到支付请求（已弃用）: orderNo={}, paymentMethod={}", 
                request.orderNo(), request.paymentMethod());
        
        return ApiResponse.success("请使用 POST /api/orders 创建订单并支付");
    }

    /**
     * 微信支付异步通知回调 🔔
     *
     * POST /api/payment/wechat/notify
     *
     * 微信支付完成后会主动调用此接口
     * 自动根据配置的版本（V2/V3）处理回调
     *
     * @param httpRequest HTTP请求
     * @return 响应给微信服务器
     */
    @Operation(summary = "微信支付回调通知")

    @PostMapping("/wechat/notify")
    public ResponseEntity<String> wechatPayNotify(HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body("FAIL");
    }

    /**
     * 支付宝支付异步通知回调 🔔
     *
     * POST /api/payment/alipay/notify
     *
     * 说明：支付宝服务器会在用户支付完成后主动调用此接口，请务必返回字符串 "success"
     *       表示接收成功，避免重复通知。
     */
    @Operation(summary = "支付宝支付回调")
    @PostMapping("/alipay/notify")
    public ResponseEntity<String> alipayPayNotify(HttpServletRequest request) {
        try {
            var params = notificationParams(request);
            if (alipayPaymentService == null || !alipayPaymentService.verifySignature(params)
                    || !alipayPaymentService.matchesMerchant(params)) {
                return ResponseEntity.badRequest().body("fail");
            }
            String[] result = alipayPaymentService.handleNotify(params);
            if (result == null) return ResponseEntity.badRequest().body("fail");
            // 已验签的渠道金额必须与订单金额比较，不能从数据库取金额后与自己比较。
            var callback = new PaymentCallbackRequest(result[0], result[1],
                    new java.math.BigDecimal(params.get("total_amount")), "SUCCESS", null);
            boolean handled = orderService.handlePaymentCallback(callback, true);
            return handled ? ResponseEntity.ok("success") : ResponseEntity.badRequest().body("fail");
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body("fail");
        } catch (Exception e) {
            log.error("支付宝通知未完成，保留渠道重试机会", e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("fail");
        }
    }

    /**
     * 查询支付状态 🔍
     *
     * GET /api/payment/status/{orderNo}
     *
     * @param orderNo 订单号
     * @return 支付状态
     */
    @Operation(summary = "查询支付状态")

    @GetMapping("/status/{orderNo}")
    public ApiResponse<String> queryPaymentStatus(@PathVariable String orderNo) {
        // getOrderDetail 校验参与方权限；结果以已验签落库的订单为准。
        var order = orderService.getOrderDetail(orderNo);
        String status = switch (order.status()) {
            case PENDING_PAYMENT -> "PENDING";
            case CANCELLED -> "FAILED";
            case REFUNDED -> "REFUNDED";
            default -> "SUCCESS";
        };
        return ApiResponse.success(status);
    }

    /**
     * 支付宝退款异步通知回调（简化版）
     *
     * POST /api/payment/alipay/refund/notify
     */
    @Operation(summary = "支付宝退款回调")

    @PostMapping("/alipay/refund/notify")
    public ResponseEntity<String> alipayRefundNotify(HttpServletRequest request) {
        try {
            var params = notificationParams(request);
            if (alipayPaymentService == null || !alipayPaymentService.verifySignature(params)
                    || !alipayPaymentService.matchesMerchant(params)) {
                return ResponseEntity.badRequest().body("fail");
            }
            String status = params.get("refund_status");
            if (!java.util.Set.of("SUCCESS", "REFUND_SUCCESS", "FAILED", "REFUND_FAILED").contains(status == null ? "" : status)) {
                return ResponseEntity.badRequest().body("fail");
            }
            boolean success = "SUCCESS".equals(status) || "REFUND_SUCCESS".equals(status);
            boolean handled = refundService.handleRefundCallback(params.get("out_trade_no"), "ALIPAY", success, params);
            return handled ? ResponseEntity.ok("success") : ResponseEntity.badRequest().body("fail");
        } catch (Exception e) {
            log.error("支付宝退款通知处理失败", e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("fail");
        }
    }

    public record PaymentSyncResponse(String orderNo, String status, String channelStatus, String message) {}

    @Operation(summary = "向支付宝主动查单并同步已验证的付款结果")
    @PostMapping("/status/{orderNo}/sync")
    public ApiResponse<PaymentSyncResponse> syncPaymentStatus(@PathVariable String orderNo) {
        // 先检查订单参与方权限，不能替无权查看订单的用户调用渠道。
        var order = orderService.getOrderDetail(orderNo);
        if (order.status() != OrderStatus.PENDING_PAYMENT) {
            String status = switch (order.status()) {
                case CANCELLED -> "FAILED";
                case REFUNDED -> "REFUNDED";
                default -> "SUCCESS";
            };
            return ApiResponse.success(new PaymentSyncResponse(orderNo, status, "LOCAL_FINAL", "已读取平台最新订单状态"));
        }
        if (!"ALIPAY".equals(order.paymentMethod())) {
            return ApiResponse.success(new PaymentSyncResponse(orderNo, "PENDING", "NOT_CREATED", "尚未发起支付宝付款"));
        }
        if (alipayPaymentService == null) throw new BusinessException(
                ErrorCode.PAYMENT_QUERY_FAILED, "支付宝服务未配置");
        var trade = alipayPaymentService.queryPayment(orderNo);
        if (trade.paid()) {
            if (trade.totalAmount() == null || order.actualAmount() == null || trade.totalAmount().compareTo(order.actualAmount()) != 0) {
                throw new BusinessException(
                        ErrorCode.PAYMENT_QUERY_FAILED, "渠道金额与订单不一致，请联系平台核对");
            }
            var callback = new PaymentCallbackRequest(orderNo, trade.tradeNo(), trade.totalAmount(), "SUCCESS", null);
            if (!orderService.handlePaymentCallback(callback, true)) {
                throw new BusinessException(
                        ErrorCode.PAYMENT_QUERY_FAILED, "已查到付款，但平台订单状态发生变化，请联系平台核对，勿重复付款");
            }
            // 复用回调的行锁、金额检查与幂等处理，不另写支付落库分支。
            return ApiResponse.success(new PaymentSyncResponse(orderNo, "SUCCESS", trade.tradeStatus(), "支付宝已确认付款，请查看最新订单进度"));
        }
        String message = switch (trade.tradeStatus()) {
            case "WAIT_BUYER_PAY" -> "支付宝仍在等待付款，平台订单尚未支付";
            case "TRADE_CLOSED" -> "支付宝交易已关闭，请先刷新订单，勿重复付款";
            case "NOT_FOUND" -> "支付宝暂未查到此交易；若刚完成付款，请稍后再次查询，勿重复付款";
            default -> "尚未确认付款，请稍后查询";
        };
        return ApiResponse.success(new PaymentSyncResponse(orderNo, "PENDING", trade.tradeStatus(), message));
    }
    private java.util.Map<String, String> notificationParams(HttpServletRequest request) {
        java.util.Map<String, String> params = new java.util.HashMap<>();
        request.getParameterMap().forEach((key, values) -> {
            if (values == null || values.length != 1) throw new IllegalArgumentException("通知参数不能重复");
            params.put(key, values[0]);
        });
        return params;
    }
}
