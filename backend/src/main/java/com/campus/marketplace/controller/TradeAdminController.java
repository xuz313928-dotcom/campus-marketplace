package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.entity.MeetupReservation;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.MeetupReservationRepository;
import com.campus.marketplace.service.CreditService;
import com.campus.marketplace.service.meetup.MeetupService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.util.LinkedHashMap;
import java.util.Map;

/** 管理员订单巡查：显式字段，避免把关联用户或认证信息序列化到页面。 */
@RestController
@RequestMapping("/admin/trades")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
@Transactional(readOnly = true)
public class TradeAdminController {
    private final OrderRepository orders;
    private final MeetupReservationRepository meetups;
    private final MeetupService meetupService;
    private final CreditService creditService;

    @GetMapping
    public ApiResponse<?> list(@RequestParam(defaultValue="ONLINE") String type,
            @RequestParam(defaultValue="") String status,
            @RequestParam(defaultValue="0") int page, @RequestParam(defaultValue="20") int size) {
        var pageable=PageRequest.of(Math.max(0,page),Math.max(1,Math.min(100,size)),Sort.by("id").descending());
        if ("ONLINE".equals(type)) {
            if (status.isBlank()) return ApiResponse.success(orders.findAll(pageable).map(this::online));
            OrderStatus filter;
            try {
                filter = OrderStatus.valueOf(status);
            } catch (IllegalArgumentException e) {
                throw new BusinessException(ErrorCode.INVALID_PARAMETER, "订单状态无效");
            }
            return ApiResponse.success(orders.findByStatus(filter, pageable).map(this::online));
        }
        if ("MEETUP".equals(type)) {
            var results = status.isBlank() ? meetups.findAll(pageable) : meetups.findByStatus(status, pageable);
            return ApiResponse.success(results.map(this::offline));
        }
        throw new BusinessException(ErrorCode.INVALID_PARAMETER,"交易类型应为 ONLINE 或 MEETUP");
    }

    @GetMapping("/{type}/{id}")
    public ApiResponse<?> detail(@PathVariable String type,@PathVariable Long id) {
        if ("MEETUP".equals(type)) return ApiResponse.success(meetupService.detail(id));
        if (!"ONLINE".equals(type)) throw new BusinessException(ErrorCode.INVALID_PARAMETER,"交易类型无效");
        var order=orders.findById(id).orElseThrow(()->new BusinessException(ErrorCode.ORDER_NOT_FOUND,"订单不存在"));
        var row=online(order);
        row.put("paymentMethod",order.getPaymentMethod()); row.put("paymentTime",order.getPaymentTime());
        row.put("deliveryMethod",order.getDeliveryMethod()); row.put("receiverName",order.getReceiverName());
        row.put("receiverAddress",order.getReceiverAddress()); row.put("buyerNote",order.getBuyerNote());
        row.put("receiptConfirmedAt",order.getReceiptConfirmedAt());
        return ApiResponse.success(row);
    }

    // 首次查询可初始化信用账户，需要允许写入；其他巡查接口仍使用只读事务。
    @Transactional
    @GetMapping("/credit")
    public ApiResponse<?> credit(@RequestParam Long userId,@RequestParam(defaultValue="0") int page,
            @RequestParam(defaultValue="20") int size) {
        Map<String,Object> result=new LinkedHashMap<>();
        result.put("account",creditService.getUserCredit(userId));
        result.put("events",creditService.getCreditHistory(userId,Math.max(0,page),Math.max(1,Math.min(100,size))));
        return ApiResponse.success(result);
    }

    private Map<String,Object> online(Order o) {
        Map<String,Object> r=new LinkedHashMap<>();
        r.put("id",o.getId()); r.put("type","ONLINE"); r.put("orderNo",o.getOrderNo());
        r.put("goodsId",o.getGoodsId()); r.put("title",o.getGoods()==null ? "商品 #"+o.getGoodsId() : o.getGoods().getTitle());
        r.put("buyerId",o.getBuyerId()); r.put("sellerId",o.getSellerId()); r.put("amount",o.getActualAmount());
        r.put("status",o.getStatus()); r.put("createdAt",o.getCreatedAt()); r.put("completedAt",o.getCompletedAt());
        return r;
    }
    private Map<String,Object> offline(MeetupReservation o) {
        Map<String,Object> r=new LinkedHashMap<>();
        r.put("id",o.getId()); r.put("type","MEETUP"); r.put("orderNo","预约 #"+o.getId());
        r.put("goodsId",o.getGoodsId()); r.put("title",o.getTitle()); r.put("amount",o.getPrice());
        r.put("buyerId",o.getBuyerId()); r.put("sellerId",o.getSellerId()); r.put("status",o.getStatus());
        r.put("cancelRequesterId",o.getCancelRequesterId());
        r.put("buyerConfirmed",o.isBuyerConfirmed()); r.put("sellerConfirmed",o.isSellerConfirmed());
        r.put("meetupPlace",o.getMeetupPlace()); r.put("meetupTime",o.getMeetupTime());
        r.put("meetupAddress",o.getMeetupAddress()); r.put("meetupLatitude",o.getMeetupLatitude());
        r.put("meetupLongitude",o.getMeetupLongitude()); r.put("meetupCoordinateSystem",o.getMeetupCoordinateSystem());
        r.put("createdAt",o.getCreatedAt()); r.put("completedAt",o.getCompletedAt());
        return r;
    }
}