package com.campus.marketplace.service.meetup;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.enums.NotificationType;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.common.enums.UserStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.common.security.PermissionCodes;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.CacheManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class MeetupService {
    private final com.campus.marketplace.service.algorithm.TransactionRiskService transactionRisk;

    private final MeetupReservationRepository reservationRepository;
    private final MeetupEventRepository eventRepository;
    private final MeetupCaseRepository caseRepository;
    private final MeetupReviewRepository reviewRepository;
    private final GoodsRepository goodsRepository;
    private final OrderRepository orderRepository;
    private final UserRepository userRepository;
    private final CreditLedgerService creditLedgerService;
    private final NotificationService notificationService;
    private final CacheManager cacheManager;
    private final CreditSettlementService creditSettlementService;
    private final CreditPolicy policy;
    private final MeetupEvidenceRepository evidenceRepository;

    @Transactional
    public Map<String, Object> create(Long goodsId, String place, LocalDateTime meetupTime) {
        return create(goodsId, place, meetupTime, null, null, null, null);
    }

    @Transactional
    public Map<String, Object> create(Long goodsId, String place, LocalDateTime meetupTime,
                                      String address, BigDecimal latitude, BigDecimal longitude, String coordinateSystem) {
        User buyer = currentUser();
        if (place == null || place.isBlank() || place.length() > 80) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "请填写见面地点");
        }
        if (meetupTime == null || meetupTime.isBefore(policy.now().plusMinutes(10))) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "见面时间至少要在 10 分钟之后");
        }
        MeetingLocation location = normalizeLocation(address, latitude, longitude, coordinateSystem);
        Goods goods = goodsRepository.findByIdForUpdate(goodsId)
                .orElseThrow(() -> new BusinessException(ErrorCode.MEETUP_NOT_FOUND, "商品不存在"));
        // 与线上购买共用校区边界，跨校例外只取已有明确权限。
        if (!SecurityUtil.hasAuthority(PermissionCodes.SYSTEM_CAMPUS_CROSS)
                && buyer.getCampusId() != null && goods.getCampusId() != null
                && !buyer.getCampusId().equals(goods.getCampusId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "跨校区预约被禁止");
        }
        if (goods.getSellerId().equals(buyer.getId())) {
            throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN, "不能预约自己的商品");
        }
        if (goods.getStatus() != GoodsStatus.APPROVED) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "只有在售商品可以预约");
        }
        if (reservationRepository.existsByActiveGoodsId(goods.getId())
                || orderRepository.existsByGoodsIdAndStatusNot(goods.getId(), OrderStatus.CANCELLED)) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "这件商品已经有进行中的交易");
        }
        User seller = userRepository.findById(goods.getSellerId())
                .orElseThrow(() -> new BusinessException(ErrorCode.MEETUP_CONFLICT, "卖家账号不可用，暂不能预约"));
        if (!seller.isActive() || seller.getDeletedAt() != null) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "卖家账号不可用，暂不能预约");
        }
        var riskSnapshot=transactionRisk.assessForTrade(goods.getId(),buyer.getId());
        LocalDateTime now = policy.now();
        MeetupReservation reservation = new MeetupReservation();
        reservation.setGoodsId(goods.getId());
        reservation.setBuyerId(buyer.getId());
        reservation.setSellerId(goods.getSellerId());
        reservation.setTitle(goods.getTitle());
        reservation.setPrice(goods.getPrice());
        reservation.setMeetupPlace(place.trim());
        reservation.setMeetupAddress(location.address());
        reservation.setMeetupLatitude(location.latitude());
        reservation.setMeetupLongitude(location.longitude());
        reservation.setMeetupCoordinateSystem(location.coordinateSystem());
        reservation.setMeetupTime(meetupTime);
        reservation.setStatus("PENDING_SELLER");
        reservation.setExpireAt(now.plusMinutes(30));
        reservation.setActiveGoodsId(goods.getId());
        reservation.setCreatedAt(now);
        reservation.setUpdatedAt(now);
        reservationRepository.save(reservation);
        transactionRisk.linkTrade(((Number)riskSnapshot.get("assessmentId")).longValue(),"MEETUP",reservation.getId());
        note(reservation.getId(), buyer.getId(), "买家发起线下预约");
        notifyLater(goods.getSellerId(), "有新的线下预约", reservation.getTitle(), reservation.getId());
        return view(reservation, buyer.getId());
    }

    private record MeetingLocation(String address, BigDecimal latitude, BigDecimal longitude, String coordinateSystem) {}

    private MeetingLocation normalizeLocation(String address, BigDecimal latitude, BigDecimal longitude, String coordinateSystem) {
        String normalizedAddress = address == null || address.isBlank() ? null : address.trim();
        if (normalizedAddress != null && normalizedAddress.length() > 255) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "详细地址不能超过 255 字");
        }
        if ((latitude == null) != (longitude == null)) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "见面地点经纬度必须成对提供");
        }
        String system = coordinateSystem == null || coordinateSystem.isBlank() ? null : coordinateSystem.trim();
        if (system != null && !"GCJ02".equals(system)) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "仅支持 GCJ02 坐标系，请重新选择地图地点");
        }
        if (latitude == null) {
            if (system != null) throw new BusinessException(ErrorCode.INVALID_PARAM, "未提供经纬度时不能指定坐标系");
            return new MeetingLocation(normalizedAddress, null, null, null);
        }
        if (system == null) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "提供地图坐标时必须声明 GCJ02 坐标系");
        }
        if (latitude.abs().compareTo(BigDecimal.valueOf(90)) > 0 || longitude.abs().compareTo(BigDecimal.valueOf(180)) > 0) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "地图坐标超出有效范围：纬度 -90 至 90，经度 -180 至 180");
        }
        // 地图 SDK 的常规浮点精度足够；拒绝极端指数，避免不必要的大数缩放。
        if (latitude.scale() > 20 || longitude.scale() > 20) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "地图坐标小数位不能超过 20 位");
        }
        return new MeetingLocation(normalizedAddress, latitude.setScale(7, RoundingMode.HALF_UP),
                longitude.setScale(7, RoundingMode.HALF_UP), system);
    }
    @Transactional
    public Map<String, Object> accept(Long id) {
        MeetupReservation reservation = locked(id);
        User user = currentUser();
        requireSeller(reservation, user);
        if (!"PENDING_SELLER".equals(reservation.getStatus())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "当前状态不能接受");
        }
        if (reservation.getExpireAt() != null && reservation.getExpireAt().isBefore(policy.now())) {
            release(reservation, "EXPIRED", "卖家确认超时，预约已释放");
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "预约已超时");
        }
        reservation.setStatus("AWAITING_MEETUP");
        reservation.setExpireAt(null);
        touch(reservation);
        note(id, user.getId(), "卖家接受预约");
        notifyLater(reservation.getBuyerId(), "卖家已接受预约", reservation.getTitle(), id);
        return view(reservation, user.getId());
    }

    @Transactional
    public Map<String, Object> reject(Long id, String reason) {
        MeetupReservation reservation = locked(id);
        User user = currentUser();
        requireSeller(reservation, user);
        reason = checkedCancelReason(reason);
        if (!"PENDING_SELLER".equals(reservation.getStatus())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "当前状态不能拒绝");
        }
        reservation.setCancelReason(blank(reason, "卖家拒绝预约"));
        release(reservation, "REJECTED", "卖家拒绝预约");
        notifyLater(reservation.getBuyerId(), "卖家拒绝了预约", reservation.getTitle(), id);
        return view(reservation, user.getId());
    }

    @Transactional
    public Map<String, Object> cancel(Long id, String reason) {
        MeetupReservation reservation = locked(id);
        User user = currentUser();
        requireParty(reservation, user);
        reason = checkedCancelReason(reason);
        if ("PENDING_SELLER".equals(reservation.getStatus()) && reservation.getBuyerId().equals(user.getId())) {
            reservation.setCancelReason(blank(reason, "买家取消预约"));
            release(reservation, "CANCELLED", "买家在卖家接受前取消");
            return view(reservation, user.getId());
        }
        if (!"AWAITING_MEETUP".equals(reservation.getStatus())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "当前状态不能取消");
        }
        if (reservation.isBuyerConfirmed() || reservation.isSellerConfirmed()) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "已有人确认交付，不能单方取消");
        }
        if (reservation.getCancelRequesterId() != null) {
            // 同方重试沿用原申请；对方必须通过接受/拒绝接口处理。
            if (reservation.getCancelRequesterId().equals(user.getId())) {
                return view(reservation, user.getId());
            }
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "已有对方的取消申请，请先选择同意或拒绝");
        }
        reservation.setCancelRequesterId(user.getId());
        reservation.setCancelReason(blank(reason, "申请取消"));
        touch(reservation);
        note(id, user.getId(), "发起取消协商");
        Long other = reservation.getBuyerId().equals(user.getId()) ? reservation.getSellerId() : reservation.getBuyerId();
        notifyLater(other, "对方申请取消见面", reservation.getTitle(), id);
        return view(reservation, user.getId());
    }

    @Transactional
    public Map<String, Object> respondCancel(Long id, boolean accept) {
        MeetupReservation reservation = locked(id);
        User user = currentUser();
        requireParty(reservation, user);
        if (!"AWAITING_MEETUP".equals(reservation.getStatus())
                || reservation.isBuyerConfirmed() || reservation.isSellerConfirmed()) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "当前状态不能处理取消申请");
        }
        if (reservation.getCancelRequesterId() == null || reservation.getCancelRequesterId().equals(user.getId())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "没有需要你处理的取消申请");
        }
        if (accept) {
            release(reservation, "CANCELLED", "双方同意取消");
        } else {
            reservation.setCancelRequesterId(null);
            touch(reservation);
            note(id, user.getId(), "拒绝取消申请");
        }
        return view(reservation, user.getId());
    }

    @Transactional
    public Map<String, Object> confirm(Long id) {
        MeetupReservation reservation = locked(id);
        User user = currentUser();
        requireParty(reservation, user);
        if ("COMPLETED".equals(reservation.getStatus())) {
            return view(reservation, user.getId());
        }
        if (!"AWAITING_MEETUP".equals(reservation.getStatus()) && !"PARTIALLY_CONFIRMED".equals(reservation.getStatus())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "当前状态不能确认交付");
        }
        if (reservation.getCancelRequesterId() != null) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "取消协商尚未结束，请先处理取消申请");
        }
        boolean buyer = reservation.getBuyerId().equals(user.getId());
        boolean alreadyConfirmed = buyer ? reservation.isBuyerConfirmed() : reservation.isSellerConfirmed();
        if (!alreadyConfirmed) {
            if (buyer) {
                reservation.setBuyerConfirmed(true);
            } else {
                reservation.setSellerConfirmed(true);
            }
            note(id, user.getId(), buyer ? "买家确认收到物品" : "卖家确认已交付并收款");
        }
        reservation.setStatus("PARTIALLY_CONFIRMED");
        if (!completeIfReady(reservation) && !alreadyConfirmed
                && reservation.isBuyerConfirmed() && reservation.isSellerConfirmed()) {
            note(id, null, "存在未决争议，暂不完成");
        }
        touch(reservation);
        return view(reservation, user.getId());
    }

    @Transactional
    public Map<String, Object> review(Long id, int stars, String tags, String content) {
        MeetupReservation reservation = locked(id);
        User user = currentUser();
        requireParty(reservation, user);
        if (!"COMPLETED".equals(reservation.getStatus()) || reservation.getCompletedAt() == null) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "只有完成后的约定可以评价");
        }
        if (reservation.getCompletedAt().plus(policy.getReviewPeriod()).isBefore(policy.now())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "评价窗口已结束");
        }
        if (stars < 1 || stars > 5) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "星级为 1 到 5");
        }
        if (reviewRepository.findByReservationIdAndReviewerId(id, user.getId()).isPresent()) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "你已经评价过这笔约定");
        }
        MeetupReview review = new MeetupReview();
        review.setReservationId(id);
        review.setReviewerId(user.getId());
        review.setRevieweeId(reservation.getBuyerId().equals(user.getId()) ? reservation.getSellerId() : reservation.getBuyerId());
        review.setReviewerRole(reservation.getBuyerId().equals(user.getId()) ? "BUYER" : "SELLER");
        review.setStars(stars);
        if ((tags != null && tags.length()>200) || (content != null && content.length()>500)) {
            throw new BusinessException(ErrorCode.INVALID_PARAM,"评价标签最多200字，内容最多500字");
        }
        review.setTags(tags);
        review.setContent(content);
        review.setCreatedAt(policy.now());
        reviewRepository.save(review);
        return view(reservation, user.getId());
    }

    @Transactional
    public Map<String, Object> openCase(Long id, String description) {
        return openCase(id,description,List.of());
    }

    @Transactional
    public Map<String, Object> openCase(Long id, String description, List<String> attachments) {
        // 与确认、结案共用预约行锁，避免争议创建和完成判断交错。
        MeetupReservation reservation = locked(id);
        User user = currentUser();
        requireParty(reservation, user);
        if (reservation.getCompletedAt()!=null && reservation.getCompletedAt().plus(policy.getAfterSalesPeriod()).isBefore(policy.now())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT,"售后申请窗口已结束");
        }
        if (description == null || description.isBlank() || description.length()>1000) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "请填写说明");
        }
        MeetupCase item = new MeetupCase();
        item.setReservationId(id);
        item.setReporterId(user.getId());
        item.setAccusedId(reservation.getBuyerId().equals(user.getId()) ? reservation.getSellerId() : reservation.getBuyerId());
        item.setDescription(description.trim());
        item.setStatus("PENDING");
        item.setCreatedAt(policy.now());
        item.setUpdatedAt(item.getCreatedAt());
        caseRepository.saveAndFlush(item);
        if(attachments!=null) {
            if(attachments.size()>9) throw new BusinessException(ErrorCode.INVALID_PARAM,"最多上传9份证据");
            for(String url:attachments) saveEvidence(item,user.getId(),url,null);
        }
        note(id, user.getId(), "提交交付争议，未决期间暂停结单与信用结算");
        return caseView(item);
    }

    @Transactional
    public Map<String, Object> appeal(Long caseId, String reason) {
        MeetupCase item = lockedCase(caseId);
        User user = currentUser();
        if (!user.getId().equals(item.getReporterId()) && !user.getId().equals(item.getAccusedId())) {
            throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN, "不能申诉别人的案件");
        }
        locked(item.getReservationId());
        if ("PENDING".equals(item.getStatus())) throw new BusinessException(ErrorCode.MEETUP_CONFLICT,"案件裁决后才可申请复核");
        if (reason==null || reason.isBlank() || reason.length()>500) throw new BusinessException(ErrorCode.INVALID_PARAM,"请填写500字以内的申诉理由");
        if (item.getAppealStatus() != null) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "已经提交过申诉");
        }
        item.setAppealReason(blank(reason, "申请复核"));
        item.setAppealStatus("PENDING");
        item.setUpdatedAt(policy.now());
        caseRepository.save(item);
        note(item.getReservationId(),user.getId(),"提交申诉，等待独立管理员复核");
        return caseView(item);
    }

    @Transactional
    public void expireOne(Long id) {
        MeetupReservation reservation = reservationRepository.lockById(id).orElse(null);
        if (reservation == null || !"PENDING_SELLER".equals(reservation.getStatus())) {
            return;
        }
        if (reservation.getExpireAt() == null || reservation.getExpireAt().isAfter(policy.now())) {
            return;
        }
        goodsRepository.findByIdForUpdate(reservation.getGoodsId());
        if (!reservation.getId().equals(currentHold(reservation))) {
            return;
        }
        release(reservation, "EXPIRED", "待确认超时，释放商品");
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> mine(String role) {
        User user = currentUser();
        List<MeetupReservation> selected = reservationRepository.findByBuyerIdOrSellerIdOrderByIdDesc(user.getId(), user.getId()).stream()
                .filter(item -> role == null || role.isBlank()
                        || ("buyer".equals(role) && item.getBuyerId().equals(user.getId()))
                        || ("seller".equals(role) && item.getSellerId().equals(user.getId())))
                .toList();
        if (selected.isEmpty()) return List.of();
        List<Long> goodsIds = selected.stream().map(MeetupReservation::getGoodsId).filter(Objects::nonNull).distinct().toList();
        List<Long> counterpartIds = selected.stream().map(item -> counterpartyId(item, user.getId())).filter(Objects::nonNull).distinct().toList();
        Map<Long, Goods> products = new LinkedHashMap<>();
        Map<Long, User> counterparties = new LinkedHashMap<>();
        if (!goodsIds.isEmpty()) goodsRepository.findAllById(goodsIds).forEach(item -> products.put(item.getId(), item));
        if (!counterpartIds.isEmpty()) userRepository.findAllById(counterpartIds).forEach(item -> counterparties.put(item.getId(), item));
        return selected.stream().map(item -> view(item, user.getId(), preview(products.get(item.getGoodsId()),
                counterparties.get(counterpartyId(item, user.getId()))))).toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> detail(Long id) {
        MeetupReservation reservation = reservationRepository.findById(id)
                .orElseThrow(() -> new BusinessException(ErrorCode.MEETUP_NOT_FOUND, "预约不存在"));
        User user = currentUser();
        if (!SecurityUtil.hasRole("ADMIN")) {
            requireParty(reservation, user);
        }
        return view(reservation, user.getId());
    }

    @Transactional
    public Map<String, Object> decide(Long caseId, String decision, String penaltyType, String reason) {
        if (!SecurityUtil.hasRole("ADMIN")) {
            throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN, "需要管理员权限");
        }
        MeetupCase item = lockedCase(caseId);
        User admin = currentUser();
        MeetupReservation reservation = reservationRepository.lockById(item.getReservationId())
                .orElseThrow(() -> new BusinessException(ErrorCode.MEETUP_NOT_FOUND, "预约不存在"));
        if (admin.getId().equals(reservation.getBuyerId()) || admin.getId().equals(reservation.getSellerId())) {
            throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN, "不能处理自己参与的交易");
        }
        if (!"PENDING".equals(item.getStatus())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "案件已经处理过");
        }
        if (!List.of("UPHELD", "REJECTED", "INSUFFICIENT").contains(decision)) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "决定必须是成立、不成立或证据不足");
        }
        item.setStatus(decision);
        item.setDecision(decision);
        item.setDecisionReason(blank(reason, "管理员已处理"));
        item.setDeciderId(admin.getId());
        item.setUpdatedAt(policy.now());
        if ("UPHELD".equals(decision)) {
            if(!List.of("MISMATCH","NO_SHOW").contains(penaltyType)) throw new BusinessException(ErrorCode.INVALID_PARAM,"请选择明确的违规类型");
            int points = "MISMATCH".equals(penaltyType) ? policy.getMismatchPenalty() : policy.getNoShowPenalty();
            item.setPenaltyType("MISMATCH".equals(penaltyType) ? "MISMATCH" : "NO_SHOW");
            Long eventId = creditLedgerService.penalize("MEETUP",item.getAccusedId(),item.getReservationId(),item.getId(),points,item.getDecisionReason());
            item.setPenaltyEventId(eventId);
            creditSettlementService.revokeRewards("MEETUP",reservation.getId(),"争议裁决成立，撤销该笔履约奖励");
        }
        caseRepository.saveAndFlush(item);
        note(reservation.getId(), admin.getId(), "争议处理：" + decision);
        if (completeIfReady(reservation)) {
            touch(reservation);
        }
        return caseView(item);
    }

    @Transactional
    public Map<String, Object> reviewAppeal(Long caseId, String result, String noteText) {
        if (!SecurityUtil.hasRole("ADMIN")) {
            throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN, "需要管理员权限");
        }
        MeetupCase item = lockedCase(caseId);
        User admin = currentUser();
        MeetupReservation reservation=locked(item.getReservationId());
        if(admin.getId().equals(reservation.getBuyerId()) || admin.getId().equals(reservation.getSellerId())) throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN,"不能复核自己参与的交易");
        if(!List.of("OVERTURNED","MAINTAINED").contains(result)) throw new BusinessException(ErrorCode.INVALID_PARAM,"复核结果无效");
        if(result.equals(item.getAppealStatus())) return caseView(item);
        if (admin.getId().equals(item.getDeciderId())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "原处理人不能复核自己的决定，需要另一名管理员");
        }
        if (!"PENDING".equals(item.getAppealStatus())) {
            throw new BusinessException(ErrorCode.MEETUP_CONFLICT, "没有待复核的申诉");
        }
        item.setAppealReviewerId(admin.getId());
        item.setAppealNote(blank(noteText, ""));
        item.setUpdatedAt(policy.now());
        if ("OVERTURNED".equals(result)) {
            if(item.getPenaltyEventId()!=null) creditLedgerService.revoke(item.getPenaltyEventId(), "申诉成立，撤销处罚");
            item.setAppealStatus("OVERTURNED");
        } else {
            item.setAppealStatus("MAINTAINED");
        }
        caseRepository.saveAndFlush(item);
        note(item.getReservationId(),admin.getId(),"申诉复核："+result);
        if("OVERTURNED".equals(result)) creditSettlementService.restoreAfterAppeal("MEETUP",reservation.getId());
        if(completeIfReady(reservation)) touch(reservation);
        return caseView(item);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> adminCases() {
        if (!SecurityUtil.hasRole("ADMIN")) {
            throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN, "需要管理员权限");
        }
        return caseRepository.findTop50ByOrderByIdDesc().stream().map(this::caseView).toList();
    }

    /** 在预约行锁保护下统一完成交易；确认与争议结案都复用此入口。 */
    private boolean completeIfReady(MeetupReservation reservation) {
        if (!"PARTIALLY_CONFIRMED".equals(reservation.getStatus())
                || !reservation.isBuyerConfirmed() || !reservation.isSellerConfirmed()
                || caseRepository.countUnresolved(reservation.getId()) > 0) {
            return false;
        }
        Goods goods = goodsRepository.findByIdForUpdate(reservation.getGoodsId())
                .orElseThrow(() -> new BusinessException(ErrorCode.MEETUP_NOT_FOUND, "商品不存在"));
        if (goods.getStatus() != GoodsStatus.SOLD) {
            goods.setStatus(GoodsStatus.SOLD);
            goods.incrementSoldCount();
            goodsRepository.save(goods);
        }
        reservation.setStatus("COMPLETED");
        reservation.setCompletedAt(policy.now());
        reservation.setActiveGoodsId(null);
        reservation.setCancelRequesterId(null);
        creditSettlementService.schedule("MEETUP",reservation.getId(),reservation.getBuyerId(),reservation.getSellerId(),reservation.getCompletedAt());
        note(reservation.getId(), null, "双方确认，订单完成");
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                var cache = cacheManager.getCache("goods:detail");
                if (cache != null) {
                    cache.evictIfPresent(reservation.getGoodsId());
                }
            }
        });
        notifyLater(reservation.getBuyerId(), "线下约定已完成", reservation.getTitle(), reservation.getId());
        notifyLater(reservation.getSellerId(), "线下约定已完成", reservation.getTitle(), reservation.getId());
        return true;
    }

    private Long currentHold(MeetupReservation reservation) {
        return reservation.getActiveGoodsId() == null ? null : reservation.getId();
    }

    private void release(MeetupReservation reservation, String status, String message) {
        if (reservation.getActiveGoodsId() != null) {
            reservation.setActiveGoodsId(null);
        }
        reservation.setStatus(status);
        reservation.setCancelRequesterId(null);
        touch(reservation);
        note(reservation.getId(), null, message);
    }

    private MeetupCase lockedCase(Long id) {
        Long reservationId=caseRepository.findReservationId(id).orElseThrow(()->new BusinessException(ErrorCode.MEETUP_NOT_FOUND,"案件不存在"));
        locked(reservationId);
        return caseRepository.findById(id).orElseThrow();
    }

    private MeetupReservation locked(Long id) {
        MeetupReservation reservation = reservationRepository.lockById(id)
                .orElseThrow(() -> new BusinessException(ErrorCode.MEETUP_NOT_FOUND, "预约不存在"));
        goodsRepository.findByIdForUpdate(reservation.getGoodsId());
        return reservation;
    }

    private void note(Long reservationId, Long actorId, String message) {
        MeetupEvent event = new MeetupEvent();
        event.setReservationId(reservationId);
        event.setActorId(actorId);
        event.setNote(message);
        event.setCreatedAt(policy.now());
        eventRepository.save(event);
    }

    private void touch(MeetupReservation reservation) {
        reservation.setUpdatedAt(policy.now());
        reservationRepository.save(reservation);
    }

    private void notifyLater(Long userId, String title, String content, Long id) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                try {
                    notificationService.sendNotification(userId, NotificationType.ORDER_CREATED, title, content, id, "MEETUP", "/reservations/" + id);
                } catch (RuntimeException ignored) {
                    // 通知失败不回滚已经完成的预约。
                }
            }
        });
    }

    private User currentUser() {
        return userRepository.findByUsername(SecurityUtil.getCurrentUsername())
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
    }

    private void requireParty(MeetupReservation reservation, User user) {
        if (!reservation.getBuyerId().equals(user.getId()) && !reservation.getSellerId().equals(user.getId())) {
            throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN, "不能操作别人的预约");
        }
    }

    private void requireSeller(MeetupReservation reservation, User user) {
        if (!reservation.getSellerId().equals(user.getId())) {
            throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN, "只有卖家可以处理这步");
        }
    }

    private String checkedCancelReason(String reason) {
        String value = reason == null ? null : reason.trim();
        if (value != null && value.length() > 200) {
            throw new BusinessException(ErrorCode.INVALID_PARAM, "取消或拒绝原因最多200字");
        }
        return value;
    }

    private String blank(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }

    /** Public current presentation data, separate from the reservation's title and price snapshots. */
    private record ReservationPreview(String goodsCoverImage, String counterpartyId, String counterpartyName, String counterpartyAvatar) {}

    private Long counterpartyId(MeetupReservation reservation, Long viewerId) {
        if (Objects.equals(reservation.getBuyerId(), viewerId)) return reservation.getSellerId();
        if (Objects.equals(reservation.getSellerId(), viewerId)) return reservation.getBuyerId();
        return null;
    }

    private ReservationPreview preview(Goods goods, User counterparty) {
        String cover = null;
        if (goods != null && !goods.isDeleted() && goods.getDeletedAt() == null && goods.getImages() != null) {
            for (String image : goods.getImages()) {
                if (image != null && !image.isBlank()) { cover = image.trim(); break; }
            }
        }
        boolean available = counterparty != null && counterparty.getId() != null
                && counterparty.getDeletedAt() == null && counterparty.getStatus() != UserStatus.DELETED;
        return new ReservationPreview(cover, available ? String.valueOf(counterparty.getId()) : null,
                available ? blank(counterparty.getNickname(), blank(counterparty.getUsername(), null)) : null,
                available ? blank(counterparty.getAvatar(), null) : null);
    }

    private Map<String, Object> view(MeetupReservation reservation, Long viewerId) {
        Long peerId = counterpartyId(reservation, viewerId);
        Goods product = reservation.getGoodsId() == null ? null : goodsRepository.findById(reservation.getGoodsId()).orElse(null);
        User peer = peerId == null ? null : userRepository.findById(peerId).orElse(null);
        return view(reservation, viewerId, preview(product, peer));
    }

    private Map<String, Object> view(MeetupReservation reservation, Long viewerId, ReservationPreview preview) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("goodsCoverImage", preview.goodsCoverImage());
        body.put("counterpartyId", preview.counterpartyId());
        body.put("counterpartyName", preview.counterpartyName());
        body.put("counterpartyAvatar", preview.counterpartyAvatar());
        body.put("id", String.valueOf(reservation.getId()));
        body.put("goodsId", reservation.getGoodsId());
        body.put("title", reservation.getTitle());
        body.put("price", reservation.getPrice());
        body.put("status", reservation.getStatus());
        long unresolved=caseRepository.countUnresolved(reservation.getId());
        boolean party=reservation.getBuyerId().equals(viewerId)||reservation.getSellerId().equals(viewerId);
        boolean reviewed=reviewRepository.findByReservationIdAndReviewerId(reservation.getId(),viewerId).isPresent();
        LocalDateTime deadline=reservation.getCompletedAt()==null?null:reservation.getCompletedAt().plus(policy.getReviewPeriod());
        boolean canReview=party && "COMPLETED".equals(reservation.getStatus()) && deadline!=null && !deadline.isBefore(policy.now()) && !reviewed;
        body.put("statusLabel",unresolved>0 && reservation.isBuyerConfirmed() && reservation.isSellerConfirmed() && !"COMPLETED".equals(reservation.getStatus())?"争议处理中，暂停完成":label(reservation.getStatus()));
        body.put("viewerRole",reservation.getBuyerId().equals(viewerId)?"BUYER":reservation.getSellerId().equals(viewerId)?"SELLER":"ADMIN");
        body.put("hasReviewed",reviewed); body.put("canReview",canReview); body.put("reviewDeadline",deadline);
        body.put("pendingCaseCount",unresolved);
        body.putAll(creditSettlementService.describe("MEETUP",reservation.getId(),reservation.getCompletedAt(),unresolved>0));
        body.put("meetupPlace", reservation.getMeetupPlace());
        body.put("meetupAddress", reservation.getMeetupAddress());
        body.put("meetupLatitude", reservation.getMeetupLatitude());
        body.put("meetupLongitude", reservation.getMeetupLongitude());
        body.put("meetupCoordinateSystem", reservation.getMeetupCoordinateSystem());
        body.put("meetupTime", reservation.getMeetupTime());
        body.put("expireAt", reservation.getExpireAt());
        body.put("buyerConfirmed", reservation.isBuyerConfirmed());
        body.put("sellerConfirmed", reservation.isSellerConfirmed());
        body.put("cancelReason", reservation.getCancelReason());
        body.put("cancelRequesterId", reservation.getCancelRequesterId() == null ? null : String.valueOf(reservation.getCancelRequesterId()));
        body.put("completedAt", reservation.getCompletedAt());
        body.put("amountNote", "约定金额，线下自行结算，不是平台收款");
        body.put("actions", actions(reservation, viewerId));
        body.put("events", eventRepository.findByReservationIdOrderByIdAsc(reservation.getId()).stream().map(event -> Map.of(
                "note", event.getNote(),
                "createdAt", event.getCreatedAt()
        )).toList());
        body.put("reviews", visibleReviews(reservation, viewerId));
        body.put("cases",caseRepository.findByReservationIdOrderByIdAsc(reservation.getId()).stream().map(this::caseView).toList());
        return body;
    }

    private List<String> actions(MeetupReservation reservation, Long viewerId) {
        List<String> actions = new ArrayList<>();
        boolean seller = reservation.getSellerId().equals(viewerId);
        boolean buyer = reservation.getBuyerId().equals(viewerId);
        if (seller && "PENDING_SELLER".equals(reservation.getStatus())) {
            actions.add("accept");
            actions.add("reject");
        }
        if (buyer && "PENDING_SELLER".equals(reservation.getStatus())) {
            actions.add("cancel");
        }
        if ("AWAITING_MEETUP".equals(reservation.getStatus()) && reservation.getCancelRequesterId() == null) {
            actions.add("requestCancel");
            actions.add("confirm");
        }
        if ("AWAITING_MEETUP".equals(reservation.getStatus()) && reservation.getCancelRequesterId() != null
                && !reservation.getCancelRequesterId().equals(viewerId)) {
            actions.add("respondCancel");
        }
        if ("PARTIALLY_CONFIRMED".equals(reservation.getStatus())) {
            if ((buyer && !reservation.isBuyerConfirmed()) || (seller && !reservation.isSellerConfirmed())) {
                actions.add("confirm");
            }
        }
        if ((buyer||seller) && "COMPLETED".equals(reservation.getStatus()) && reservation.getCompletedAt()!=null
                && !reservation.getCompletedAt().plus(policy.getReviewPeriod()).isBefore(policy.now())
                && reviewRepository.findByReservationIdAndReviewerId(reservation.getId(),viewerId).isEmpty()) {
            actions.add("review");
        }
        if ((buyer || seller) && (reservation.getCompletedAt()==null || !reservation.getCompletedAt().plus(policy.getAfterSalesPeriod()).isBefore(policy.now()))) {
            actions.add("report");
        }
        return actions;
    }

    private List<Map<String, Object>> visibleReviews(MeetupReservation reservation, Long viewerId) {
        List<MeetupReview> reviews = reviewRepository.findByReservationId(reservation.getId());
        boolean both = reviews.size() >= 2;
        boolean windowClosed = reservation.getCompletedAt() != null && reservation.getCompletedAt().plus(policy.getReviewPeriod()).isBefore(policy.now());
        return reviews.stream()
                .filter(review -> both || windowClosed || review.getReviewerId().equals(viewerId) || SecurityUtil.hasRole("ADMIN"))
                .filter(review -> !review.isVoided())
                .map(review -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("role", review.getReviewerRole());
                    row.put("stars", review.getStars());
                    row.put("content", review.isHiddenText() ? "文字已隐藏" : review.getContent());
                    row.put("tags", review.getTags());
                    return row;
                }).toList();
    }

    private Map<String, Object> caseView(MeetupCase item) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", String.valueOf(item.getId()));
        body.put("reservationId", String.valueOf(item.getReservationId()));
        body.put("description", item.getDescription());
        body.put("status", item.getStatus());
        body.put("decision", item.getDecision());
        body.put("penaltyType", item.getPenaltyType());
        body.put("decisionReason", item.getDecisionReason());
        body.put("appealStatus", item.getAppealStatus());
        body.put("appealReason", item.getAppealReason());
        body.put("createdAt", item.getCreatedAt());
        body.put("sourceType","MEETUP");
        body.put("appealNote",item.getAppealNote());
        body.put("penaltyEventId",item.getPenaltyEventId());
        body.put("evidence",evidenceRepository.findByCaseIdOrderByIdAsc(item.getId()).stream().map(this::evidenceView).toList());
        return body;
    }

    @Transactional
    public Map<String,Object> addEvidence(Long caseId,String url,String description) {
        MeetupCase item=caseRepository.findById(caseId).orElseThrow(()->new BusinessException(ErrorCode.MEETUP_NOT_FOUND,"案件不存在"));
        MeetupReservation reservation=locked(item.getReservationId()); User user=currentUser(); requireParty(reservation,user);
        if(!"PENDING".equals(item.getStatus()) && !"PENDING".equals(item.getAppealStatus())) throw new BusinessException(ErrorCode.MEETUP_CONFLICT,"案件已结案，不能追加证据");
        MeetupEvidence evidence=saveEvidence(item,user.getId(),url,description);
        note(reservation.getId(),user.getId(),"提交争议证据"); return evidenceView(evidence);
    }

    @Transactional
    public Map<String,Object> reviewEvidence(Long id,String validity,String reason) {
        if(!SecurityUtil.hasRole("ADMIN")) throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN,"需要管理员权限");
        MeetupEvidence item=evidenceRepository.findById(id).orElseThrow(()->new BusinessException(ErrorCode.MEETUP_NOT_FOUND,"证据不存在"));
        MeetupCase caseItem=caseRepository.findById(item.getCaseId()).orElseThrow();
        MeetupReservation reservation=locked(caseItem.getReservationId()); User admin=currentUser();
        if(admin.getId().equals(reservation.getBuyerId()) || admin.getId().equals(reservation.getSellerId())) throw new BusinessException(ErrorCode.MEETUP_FORBIDDEN,"不能审核自己交易的证据");
        if(!List.of("VALID","INVALID","DOUBTFUL").contains(validity) || reason==null || reason.isBlank() || reason.length()>1000) throw new BusinessException(ErrorCode.INVALID_PARAM,"请填写有效的证据审核结果和理由");
        item.setValidity(validity); item.setReviewReason(reason); item.setReviewerId(admin.getId()); item.setReviewedAt(policy.now()); evidenceRepository.save(item);
        note(reservation.getId(),admin.getId(),"证据受理："+validity); return evidenceView(item);
    }

    private MeetupEvidence saveEvidence(MeetupCase item,Long userId,String url,String description) {
        if(url==null || url.length()>1000 || !(url.startsWith("/uploads/") || url.startsWith("http://") || url.startsWith("https://")) || (description!=null && description.length()>1000)) throw new BusinessException(ErrorCode.INVALID_PARAM,"请提供有效的证据附件地址");
        MeetupEvidence evidence=new MeetupEvidence(); evidence.setCaseId(item.getId()); evidence.setUploaderId(userId); evidence.setUrl(url); evidence.setDescription(description); evidence.setCreatedAt(policy.now());
        return evidenceRepository.save(evidence);
    }
    private Map<String,Object> evidenceView(MeetupEvidence evidence) {
        Map<String,Object> row=new LinkedHashMap<>();
        row.put("id",String.valueOf(evidence.getId())); row.put("sourceType","MEETUP"); row.put("url",evidence.getUrl()); row.put("description",evidence.getDescription()); row.put("validity",evidence.getValidity()); row.put("reviewReason",evidence.getReviewReason()); row.put("createdAt",evidence.getCreatedAt()); row.put("reviewedAt",evidence.getReviewedAt()); return row;
    }

    private String label(String status) {
        return switch (status) {
            case "PENDING_SELLER" -> "待卖家确认";
            case "AWAITING_MEETUP" -> "待见面";
            case "PARTIALLY_CONFIRMED" -> "部分确认";
            case "COMPLETED" -> "已完成";
            case "CANCELLED" -> "已取消";
            case "REJECTED" -> "已拒绝";
            case "EXPIRED" -> "已过期";
            default -> status;
        };
    }
}
