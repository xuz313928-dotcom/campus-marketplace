package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.security.PermissionCodes;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.UserRepository;
import java.util.List;

/** 两个商品详情接口共用同一访问边界，避免旧聚合接口绕过实时权限检查。 */
public final class GoodsDetailAccess {
    private GoodsDetailAccess() {}
    public static void requireVisible(Goods goods,UserRepository users,OrderRepository orders) {
        // 详情包含收藏与实时交易状态，每次查询都要重新鉴权，不能按商品ID缓存整个响应。
        if (goods.isDeleted()) throw new BusinessException(ErrorCode.GOODS_NOT_FOUND);
        User viewer = SecurityUtil.isAuthenticated()
                ? users.findByUsername(SecurityUtil.getCurrentUsername())
                    .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND)) : null;
        Long viewerId = viewer == null ? null : viewer.getId();
        boolean owner = viewerId != null && viewerId.equals(goods.getSellerId());
        boolean operator = SecurityUtil.hasAuthority(PermissionCodes.SYSTEM_GOODS_VIEW)
                || SecurityUtil.hasAuthority(PermissionCodes.SYSTEM_GOODS_APPROVE)
                || SecurityUtil.hasAuthority(PermissionCodes.MARKET_GOODS_APPROVE);
        if (viewer != null && !owner && !SecurityUtil.hasAuthority(PermissionCodes.SYSTEM_CAMPUS_CROSS)
                && (viewer.getCampusId() == null || goods.getCampusId() == null
                    || !viewer.getCampusId().equals(goods.getCampusId()))) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "跨校区访问被禁止");
        }
        User seller = goods.getSeller();
        if (seller == null && goods.getSellerId() != null) seller = users.findById(goods.getSellerId()).orElse(null);
        if (!owner && !operator && (seller == null || seller.getDeletedAt() != null || !seller.isActive())) {
            throw new BusinessException(ErrorCode.GOODS_NOT_FOUND);
        }
        if (!owner && !operator && goods.getStatus() != GoodsStatus.APPROVED && goods.getStatus() != GoodsStatus.SOLD) {
            // 已付款、待发货和配送中的买家仍需查看锁定商品；其他人不能读取非公开商品。
            boolean tradingBuyer = goods.getStatus() == GoodsStatus.LOCKED && viewerId != null
                    && orders.existsByGoodsIdAndBuyerIdAndStatusIn(goods.getId(), viewerId,
                        List.of(com.campus.marketplace.common.enums.OrderStatus.PENDING_PAYMENT,
                            com.campus.marketplace.common.enums.OrderStatus.PAID,
                            com.campus.marketplace.common.enums.OrderStatus.SHIPPED,
                            com.campus.marketplace.common.enums.OrderStatus.DELIVERED,
                            com.campus.marketplace.common.enums.OrderStatus.REFUNDING));
            if (!tradingBuyer) throw new BusinessException(ErrorCode.GOODS_NOT_FOUND);
        }

    }
}
