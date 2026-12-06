package com.campus.marketplace.service.impl;

import com.alipay.api.AlipayApiException;
import com.alipay.api.AlipayClient;
import com.alipay.api.domain.AlipayTradePagePayModel;
import com.alipay.api.request.AlipayTradePagePayRequest;
import com.alipay.api.response.AlipayTradePagePayResponse;
import com.campus.marketplace.common.config.AlipayConfig;
import com.campus.marketplace.common.dto.response.PaymentResponse;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;


/**
 * 支付宝支付服务实现类 💳
 *
 * 使用支付宝SDK实现支付功能（沙箱环境）
 *
 * <p>主要功能：
 * <ul>
 *   <li>创建支付订单（电脑网站支付）</li>
 *   <li>验证支付回调签名</li>
 *   <li>处理异步通知</li>
 * </ul>
 * </p>
 *
 * @author BaSui
 * @date 2025-10-27
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AlipayPaymentService {

    private final AlipayClient alipayClient;
    private final AlipayConfig alipayConfig;

    /**
     * 支付超时时间（分钟）
     */
    @org.springframework.beans.factory.annotation.Autowired
    private com.campus.marketplace.common.config.properties.OrderProperties orderProperties = new com.campus.marketplace.common.config.properties.OrderProperties();
    private java.time.Clock clock = java.time.Clock.systemDefaultZone();

    /**
     * 创建支付宝支付订单 🚀
     *
     * 使用电脑网站支付（alipay.trade.page.pay）
     *
     * @param order 订单信息
     * @return 支付响应（包含支付表单HTML）
     */
    public PaymentResponse createPayment(Order order) {
        requireSandboxConfiguration();
        log.info("🎯 创建支付宝支付订单: orderNo={}, amount={}",
                order.getOrderNo(), order.getActualAmount());

        try {
            // 1. 创建支付请求对象
            AlipayTradePagePayRequest request = new AlipayTradePagePayRequest();

            // 2. 设置异步通知地址
            if (!alipayConfig.isSandboxQueryOnly()) request.setNotifyUrl(alipayConfig.getNotifyUrl());

            // 3. 设置同步跳转地址
            request.setReturnUrl(orderReturnUrl(order.getOrderNo()));

            // 4. 设置业务参数
            AlipayTradePagePayModel model = new AlipayTradePagePayModel();
            model.setOutTradeNo(order.getOrderNo()); // 商户订单号
            model.setTotalAmount(order.getActualAmount().toString()); // 订单金额（元）
            model.setSubject("校园轻享集市 - 订单支付"); // 订单标题
            model.setBody("订单号：" + order.getOrderNo()); // 订单描述
            model.setProductCode("FAST_INSTANT_TRADE_PAY"); // 产品码（电脑网站支付固定值）
            // 截止时间从平台下单时起算，重新打开付款页不能延长或复活旧支付表单。
            var deadline = paymentDeadline(order);
            long remaining = java.time.Duration.between(java.time.LocalDateTime.now(clock), deadline).toSeconds();
            if (remaining < 60) throw new BusinessException(ErrorCode.PAYMENT_CREATE_FAILED, "付款期限不足一分钟，请取消后重新下单");
            String channelDeadline = deadline.atZone(clock.getZone()).withZoneSameInstant(java.time.ZoneId.of("Asia/Shanghai"))
                    .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
            model.setTimeExpire(channelDeadline);

            request.setBizModel(model);

            // 5. 调用SDK生成支付表单
            AlipayTradePagePayResponse response = alipayClient.pageExecute(request);

            if (response.isSuccess()) {
                log.info("✅ 支付宝支付订单创建成功: orderNo={}", order.getOrderNo());

                // 返回支付表单HTML（前端直接渲染即可跳转到支付宝）
                return PaymentResponse.builder()
                        .orderNo(order.getOrderNo())
                        .paymentUrl(response.getBody()) // 支付表单HTML
                        .qrCode(null) // 电脑网站支付不需要二维码
                        .expireSeconds(Math.toIntExact(remaining))
                        .build();
            } else {
                log.error("❌ 支付宝支付订单创建失败: code={}, msg={}, subCode={}, subMsg={}",
                        response.getCode(), response.getMsg(),
                        response.getSubCode(), response.getSubMsg());

                throw new BusinessException(ErrorCode.PAYMENT_CREATE_FAILED,
                        "支付宝支付创建失败：" + response.getSubMsg());
            }

        } catch (AlipayApiException e) {
            log.warn("支付宝支付表单生成失败: orderNo={}, errorType={}", order.getOrderNo(), e.getClass().getSimpleName());
            throw new BusinessException(ErrorCode.PAYMENT_CREATE_FAILED,
                    "支付宝API调用异常，请核对沙箱配置后重试");
        }
    }

    /**
     * 验证支付回调签名 🔐
     *
     * 使用支付宝公钥验证回调数据的签名，确保数据未被篡改
     *
     * @param params 支付宝回调参数（Map格式）
     * @return 验证是否通过
     */
    public boolean verifySignature(java.util.Map<String, String> params) {
        if (params == null || !hasText(params.get("sign")) || !hasText(alipayConfig.getAlipayPublicKey())) return false;
        try {
            // 使用支付宝SDK验证签名
            boolean isValid = com.alipay.api.internal.util.AlipaySignature.rsaCheckV1(
                    params,
                    alipayConfig.getAlipayPublicKey(),
                    alipayConfig.getCharset(),
                    alipayConfig.getSignType()
            );

            log.info("🔍 支付宝签名验证结果: {}", isValid ? "✅ 通过" : "❌ 失败");
            return isValid;

        } catch (Exception e) {
            log.warn("支付宝签名验证失败: errorType={}", e.getClass().getSimpleName());
            return false;
        }
    }

    /**
     * 处理支付成功回调 🎉
     *
     * 解析支付宝异步通知参数，返回订单号和交易流水号
     *
     * @param params 支付宝回调参数
     * @return 包含订单号和交易流水号的数组 [orderNo, transactionId]
     */
    public String[] handleNotify(java.util.Map<String, String> params) {
        String tradeStatus = params.get("trade_status");
        String outTradeNo = params.get("out_trade_no"); // 商户订单号
        String tradeNo = params.get("trade_no"); // 支付宝交易号
        String totalAmount = params.get("total_amount"); // 交易金额

        log.info("📥 支付宝异步通知: orderNo={}, tradeNo={}, status={}, amount={}",
                outTradeNo, tradeNo, tradeStatus, totalAmount);

        // 判断支付状态
        // TRADE_SUCCESS: 交易支付成功
        // TRADE_FINISHED: 交易结束，不可退款
        if (hasText(outTradeNo) && hasText(tradeNo) && hasText(totalAmount)
                && ("TRADE_SUCCESS".equals(tradeStatus) || "TRADE_FINISHED".equals(tradeStatus))) {
            log.info("✅ 支付宝支付成功: orderNo={}, tradeNo={}", outTradeNo, tradeNo);
            return new String[]{outTradeNo, tradeNo};
        } else {
            log.warn("⚠️ 支付宝支付状态异常: orderNo={}, status={}", outTradeNo, tradeStatus);
            return null;
        }
    }

    /**
     * 发起支付宝退款
     */
    public boolean refund(Order order, java.math.BigDecimal amount) {
        return refund(order, amount, "RFD-" + order.getOrderNo());
    }

    public boolean refund(Order order, java.math.BigDecimal amount, String refundNo) {
        requireSandboxConfiguration();
        if (!hasText(refundNo) || refundNo.length() > 64 || amount == null || amount.signum() <= 0) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "退款金额和退款号必须有效");
        }
        try {
            var request = new com.alipay.api.request.AlipayTradeRefundRequest();
            var model = new com.alipay.api.domain.AlipayTradeRefundModel();
            model.setOutTradeNo(order.getOrderNo());
            model.setRefundAmount(amount.toPlainString());
            model.setOutRequestNo(refundNo);
            model.setRefundReason("校园交易售后退款");
            request.setBizModel(model);
            var response = alipayClient.execute(request);
            if (response != null && response.isSuccess()) return true;
            // Already-paid + channel-closed + identical transaction/amount proves a prior full refund.
            // This reconciles the outcome; it does not claim that this request moved funds.
            if (response != null && "ACQ.TRADE_HAS_CLOSE".equals(response.getSubCode())
                    && "ALIPAY".equals(order.getPaymentMethod()) && order.getPaymentTime() != null
                    && hasText(order.getPaymentTransactionId()) && order.getActualAmount() != null
                    && amount.compareTo(order.getActualAmount()) == 0
                    && java.util.Set.of(com.campus.marketplace.common.enums.OrderStatus.PAID,
                            com.campus.marketplace.common.enums.OrderStatus.SHIPPED, com.campus.marketplace.common.enums.OrderStatus.DELIVERED,
                            com.campus.marketplace.common.enums.OrderStatus.COMPLETED, com.campus.marketplace.common.enums.OrderStatus.REVIEWED,
                            com.campus.marketplace.common.enums.OrderStatus.REFUNDING).contains(order.getStatus())) {
                try {
                    var trade = queryPayment(order.getOrderNo());
                    if ("TRADE_CLOSED".equals(trade.tradeStatus()) && order.getPaymentTransactionId().equals(trade.tradeNo())
                            && amount.compareTo(trade.totalAmount()) == 0) {
                        log.info("支付宝已核实原支付的全额退款终态: orderNo={}", order.getOrderNo());
                        return true;
                    }
                } catch (BusinessException unresolved) { return false; }
            }
            return false;
        } catch (AlipayApiException e) {
            log.warn("支付宝退款请求失败，后续使用相同退款号重试: refundNo={}", refundNo);
            return false;
        }
    }

    public boolean matchesMerchant(java.util.Map<String, String> params) {
        return params != null && hasText(alipayConfig.getAppId()) && hasText(alipayConfig.getSellerId())
                && alipayConfig.getAppId().equals(params.get("app_id"))
                && alipayConfig.getSellerId().equals(params.get("seller_id"));
    }

    /** 只报告配置可用性，不表示渠道已经受理支付或交易成功。 */
    public java.util.Map<String,Object> availability() {
        try {
            requireSandboxConfiguration();
            return java.util.Map.of("available", true, "mode", "SANDBOX",
                    "resultMode", alipayConfig.isSandboxQueryOnly() ? "QUERY" : "NOTIFY",
                    "message", alipayConfig.isSandboxQueryOnly()
                            ? "支付宝沙箱主动查单已启用，付款后后台自动核实，也可点击查询付款结果"
                            : "支付宝沙箱已配置，付款结果以渠道验签回调或主动查单为准");
        } catch (BusinessException e) {
            return java.util.Map.of("available", false, "mode", "SANDBOX",
                    "message", e.getMessage());
        }
    }

    private void requireSandboxCredentials() {
        if (!hasText(alipayConfig.getAppId()) || !hasText(alipayConfig.getSellerId())
                || !hasText(alipayConfig.getPrivateKey()) || !hasText(alipayConfig.getAlipayPublicKey())) {
            throw new BusinessException(ErrorCode.PAYMENT_CREATE_FAILED, "支付宝沙箱配置不完整，请配置应用、商户ID及签名密钥");
        }
        String gateway = alipayConfig.getGatewayUrl();
        if (!"https://openapi-sandbox.dl.alipaydev.com/gateway.do".equals(gateway)) {
            throw new BusinessException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED, "本项目当前只开放支付宝沙箱支付");
        }
    }

    private void requireSandboxConfiguration() {
        requireSandboxCredentials();
        if (alipayConfig.isSandboxQueryOnly()) return;
        try {
            java.net.URI callback = java.net.URI.create(alipayConfig.getNotifyUrl() == null ? "" : alipayConfig.getNotifyUrl());
            String host = callback.getHost();
            if (!"https".equalsIgnoreCase(callback.getScheme()) || host == null
                    || "localhost".equalsIgnoreCase(host) || host.startsWith("127.") || host.equals("[::1]")) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException e) {
            throw new BusinessException(ErrorCode.PAYMENT_CREATE_FAILED, "支付宝回调地址未配置为公网 HTTPS，暂不能付款");
        }

    }

    /** SDK 会验证渠道响应签名；只有查到确切的成功交易才允许同步支付状态。 */
    public TradeQuery queryPayment(String orderNo) {
        requireSandboxCredentials();
        if (!hasText(orderNo)) throw new BusinessException(ErrorCode.INVALID_PARAM, "订单号不能为空");
        try {
            var request = new com.alipay.api.request.AlipayTradeQueryRequest();
            var model = new com.alipay.api.domain.AlipayTradeQueryModel();
            model.setOutTradeNo(orderNo);
            request.setBizModel(model);
            var response = alipayClient.execute(request);
            if (response != null && !response.isSuccess() && "ACQ.TRADE_NOT_EXIST".equals(response.getSubCode())) {
                return new TradeQuery("NOT_FOUND", null, null);
            }
            if (response == null || !response.isSuccess() || !orderNo.equals(response.getOutTradeNo())
                    || !hasText(response.getTradeNo()) || !hasText(response.getTotalAmount())
                    || !java.util.Set.of("WAIT_BUYER_PAY", "TRADE_CLOSED", "TRADE_SUCCESS", "TRADE_FINISHED")
                            .contains(response.getTradeStatus() == null ? "" : response.getTradeStatus())) {
                throw queryFailed();
            }
            var amount = new java.math.BigDecimal(response.getTotalAmount());
            if (amount.signum() <= 0) throw queryFailed();
            return new TradeQuery(response.getTradeStatus(), response.getTradeNo(), amount);
        } catch (AlipayApiException | NumberFormatException e) {
            // 不把可能包含签名参数或响应正文的 SDK 异常返回到页面和日志。
            log.warn("支付宝沙箱查单未能确认结果: orderNo={}, errorType={}", orderNo, e.getClass().getSimpleName());
            throw queryFailed();
        }
    }

    private BusinessException queryFailed() {
        return new BusinessException(ErrorCode.PAYMENT_QUERY_FAILED, "未能确认支付宝付款结果，请稍后重试；请勿据此重复付款");
    }

    public java.time.LocalDateTime paymentDeadline(Order order) {
        if (order == null || order.getCreatedAt() == null) {
            throw new BusinessException(ErrorCode.PAYMENT_CREATE_FAILED, "订单创建时间缺失，无法确定付款期限");
        }
        return order.getCreatedAt().plusMinutes(Math.max(1, orderProperties.getMinutes()));
    }

    /** 未取得确切渠道结果时保留商品占用；不能把网络错误当成未付款。 */
    public void requireUnpaidBeforeCancellation(Order order) {
        var trade = queryPayment(order.getOrderNo());
        if (trade.paid()) throw new BusinessException(ErrorCode.OPERATION_FAILED, "支付宝已付款，请查询付款结果后按退款流程处理");
        if ("NOT_FOUND".equals(trade.tradeStatus())) {
            // 未提交的已签名表单仍可能被打开。等绝对期限与一分钟缓冲都结束才释放商品。
            if (!java.time.LocalDateTime.now(clock).isAfter(paymentDeadline(order).plusMinutes(1))) {
                throw new BusinessException(ErrorCode.OPERATION_FAILED, "支付宝暂未返回交易，请稍后查询；付款期限结束并完成核对后才能取消");
            }
            return;
        }
        if (trade.totalAmount() == null || order.getActualAmount() == null || trade.totalAmount().compareTo(order.getActualAmount()) != 0) {
            throw new BusinessException(ErrorCode.PAYMENT_QUERY_FAILED, "渠道金额与订单不一致，暂不能取消，请联系平台核对");
        }
        if ("TRADE_CLOSED".equals(trade.tradeStatus())) return;
        if (!"WAIT_BUYER_PAY".equals(trade.tradeStatus())) throw queryFailed();
        try {
            var request = new com.alipay.api.request.AlipayTradeCloseRequest();
            var model = new com.alipay.api.domain.AlipayTradeCloseModel();
            model.setOutTradeNo(order.getOrderNo());
            request.setBizModel(model);
            var response = alipayClient.execute(request);
            if (response == null || !response.isSuccess() || !order.getOrderNo().equals(response.getOutTradeNo())
                    || !trade.tradeNo().equals(response.getTradeNo())) {
                throw new BusinessException(ErrorCode.PAYMENT_QUERY_FAILED, "支付宝交易关闭尚未确认，请查询付款结果后重试取消");
            }
        } catch (AlipayApiException e) {
            log.warn("支付宝关单结果未确认: orderNo={}, errorType={}", order.getOrderNo(), e.getClass().getSimpleName());
            throw new BusinessException(ErrorCode.PAYMENT_QUERY_FAILED, "支付宝交易关闭尚未确认，请稍后查询，勿重复付款");
        }
    }
    public record TradeQuery(String tradeStatus, String tradeNo, java.math.BigDecimal totalAmount) {
        public boolean paid() {
            return "TRADE_SUCCESS".equals(tradeStatus) || "TRADE_FINISHED".equals(tradeStatus);
        }
    }

    private String orderReturnUrl(String orderNo) {
        try {
            var base = java.net.URI.create(alipayConfig.getReturnUrl() == null ? "" : alipayConfig.getReturnUrl());
            if (base.getHost() == null || base.getUserInfo() != null
                    || !("https".equalsIgnoreCase(base.getScheme()) || "http".equalsIgnoreCase(base.getScheme()))) {
                throw new IllegalArgumentException();
            }
            String path = base.getRawPath();
            String prefix = base.getScheme() + "://" + base.getRawAuthority() + (path == null || path.isEmpty() ? "/" : path);
            return prefix + "#/pages/orders/detail?orderNo="
                    + java.net.URLEncoder.encode(orderNo, java.nio.charset.StandardCharsets.UTF_8) + "&paymentReturn=1";
        } catch (IllegalArgumentException e) {
            throw new BusinessException(ErrorCode.PAYMENT_CREATE_FAILED, "请配置有效的学生端支付返回地址");
        }
    }

    private boolean hasText(String value) {
        return value != null && !value.isBlank();
    }
}
