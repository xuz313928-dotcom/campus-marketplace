package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.dto.request.CreateGoodsRequest;
import com.campus.marketplace.common.dto.response.GoodsDetailResponse;
import com.campus.marketplace.common.dto.response.GoodsResponse;
import com.campus.marketplace.common.dto.response.TagResponse;
import com.campus.marketplace.common.entity.Category;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.GoodsTag;
import com.campus.marketplace.common.entity.Tag;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.security.PermissionCodes;
import com.campus.marketplace.common.utils.EncryptUtil;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.common.utils.SensitiveWordFilter;
import com.campus.marketplace.repository.CategoryRepository;
import com.campus.marketplace.repository.GoodsRepository;
import com.campus.marketplace.repository.specification.GoodsSearchSpecification;
import com.campus.marketplace.repository.GoodsTagRepository;
import com.campus.marketplace.repository.TagRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.GoodsService;
import com.campus.marketplace.service.FollowService;
import com.campus.marketplace.service.SubscriptionService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

/**
 * 物品服务实现类
 *
 * @author BaSui
 * @date 2025-10-29
 */

@Slf4j
@Service
@RequiredArgsConstructor
public class GoodsServiceImpl implements GoodsService {

    private final GoodsRepository goodsRepository;
    private final com.campus.marketplace.repository.MeetupReservationRepository meetupReservationRepository;
    private final UserRepository userRepository;
    private final com.campus.marketplace.repository.OrderRepository orderRepository;
    private final CategoryRepository categoryRepository;
    private final SensitiveWordFilter sensitiveWordFilter;
    private final com.campus.marketplace.service.ComplianceService complianceService;
    private final com.campus.marketplace.service.NotificationService notificationService;
    private final TagRepository tagRepository;
    private final GoodsTagRepository goodsTagRepository;
    private final FollowService followService;
    private final SubscriptionService subscriptionService;
    private final EncryptUtil encryptUtil;
    private final com.campus.marketplace.repository.FavoriteRepository favoriteRepository;  // 🆕 收藏Repository
    private final com.campus.marketplace.repository.ReviewRepository reviewRepository;  // 🆕 评价Repository

    /**
     * 修改本人商品的在售状态
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    @CacheEvict(value = "goods:detail", key = "#goodsId")
    public void setAvailability(Long goodsId, boolean online) {
        User user = userRepository.findByUsername(SecurityUtil.getCurrentUsername())
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
        Goods goods = goodsRepository.findByIdForUpdate(goodsId)
                .orElseThrow(() -> new BusinessException(ErrorCode.GOODS_NOT_FOUND));
        if (!Objects.equals(user.getId(), goods.getSellerId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能管理自己发布的商品");
        }
        if (goods.getStatus() != GoodsStatus.APPROVED && goods.getStatus() != GoodsStatus.OFFLINE) {
            throw new BusinessException(ErrorCode.INVALID_OPERATION, "当前商品状态不能上下架");
        }
        var activeOrderStatuses = Set.of(com.campus.marketplace.common.enums.OrderStatus.PENDING_PAYMENT,
                com.campus.marketplace.common.enums.OrderStatus.PAID, com.campus.marketplace.common.enums.OrderStatus.SHIPPED,
                com.campus.marketplace.common.enums.OrderStatus.DELIVERED, com.campus.marketplace.common.enums.OrderStatus.REFUNDING);
        if (meetupReservationRepository.existsByActiveGoodsId(goodsId)
                || orderRepository.findByGoodsId(goodsId).stream().anyMatch(order -> activeOrderStatuses.contains(order.getStatus()))) {
            throw new BusinessException(ErrorCode.INVALID_OPERATION, "商品存在进行中的交易");
        }
        GoodsStatus target = online ? GoodsStatus.APPROVED : GoodsStatus.OFFLINE;
        if (goods.getStatus() == target) return;
        goods.setStatus(target);
        goodsRepository.save(goods);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public Long createGoods(CreateGoodsRequest request) {
        log.info("发布物品: title={}, price={}, categoryId={}", 
                request.title(), request.price(), request.categoryId());

        // 1. 获取当前登录用户
        String username = SecurityUtil.getCurrentUsername();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        if (user.getStatus() == com.campus.marketplace.common.enums.UserStatus.BANNED) {
            throw new BusinessException(ErrorCode.USER_BANNED);
        }

        // 2. 验证分类是否存在
        if (!categoryRepository.existsById(request.categoryId())) {
            throw new BusinessException(ErrorCode.CATEGORY_NOT_FOUND);
        }

        // 3. 合规：文本与图片
        String filteredTitle;
        String filteredDescription;
        if (complianceService != null) {
            var titleMod = complianceService.moderateText(request.title(), "GOODS_TITLE");
            var descMod = complianceService.moderateText(request.description(), "GOODS_DESC");
            if ((titleMod.hit() && titleMod.action() == com.campus.marketplace.common.enums.ComplianceAction.BLOCK)
                    || (descMod.hit() && descMod.action() == com.campus.marketplace.common.enums.ComplianceAction.BLOCK)) {
                throw new BusinessException(ErrorCode.INVALID_PARAMETER, "包含敏感词，请修改后再发布");
            }
            filteredTitle = titleMod.filteredText();
            filteredDescription = descMod.filteredText();
            if (request.images() != null && !request.images().isEmpty()) {
                var imgRes = complianceService.scanImages(request.images(), "GOODS_IMAGES");
                if (imgRes.action() == com.campus.marketplace.service.ComplianceService.ImageAction.REJECT) {
                    throw new BusinessException(ErrorCode.INVALID_PARAMETER, "图片未通过安全检测");
                }
            }
        } else {
            filteredTitle = sensitiveWordFilter.filter(request.title());
            filteredDescription = sensitiveWordFilter.filter(request.description());
        }

        // 4. 创建物品
        Goods goods = Goods.builder()
                .title(filteredTitle)
                .description(filteredDescription)
                .condition(request.condition())
                .goodsType(request.goodsType() == null ? "PHYSICAL" : request.goodsType())
                .virtualDeliveryMode(request.goodsType() != null && request.goodsType().equals("VIRTUAL") ? request.virtualDeliveryMode() : null)
                .price(request.price())
                .categoryId(request.categoryId())
                .sellerId(user.getId())
                .campusId(user.getCampusId())
                .status(GoodsStatus.APPROVED) // 发布后直接在售，后台按违规事实事后处理
                .viewCount(0)
                .favoriteCount(0)
                .images(request.images().toArray(new String[0]))
                .build();

        // 5. 保存物品
        goodsRepository.save(goods);
        syncGoodsTags(goods.getId(), request.tagIds());
        followService.notifyFollowersOnGoodsApproved(goods);
        subscriptionService.notifySubscribersOnGoodsApproved(goods);

        log.info("物品发布成功: goodsId={}, sellerId={}, title={}", 
                goods.getId(), user.getId(), goods.getTitle());

        return goods.getId();
    }

    /**
     * 查询物品列表
     * 
     * 🔧 缓存策略优化：不缓存 Page 对象（避免 Pageable 序列化问题）
     * 原因：Spring Data 的 Sort.Order 内部字段变更会导致 Redis 反序列化失败
     * 解决方案：分页查询不适合缓存，因为参数组合过多，缓存命中率低
     */
    @Override
    @Transactional(readOnly = true)
    public Page<GoodsResponse> listGoods(
            String keyword,
            Long categoryId,
            BigDecimal minPrice,
            BigDecimal maxPrice,
            GoodsStatus status,
            int page,
            int size,
            String sortBy,
            String sortDirection,
            List<Long> tagIds
    ) {
        List<Long> sanitizedTagIds = tagIds == null
                ? List.of()
                : tagIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .collect(Collectors.toList());

        log.info("查询物品列表: keyword={}, categoryId={}, minPrice={}, maxPrice={}, status={}, page={}, size={}, tags={}",
                keyword, categoryId, minPrice, maxPrice, status, page, size, sanitizedTagIds);

        if (sanitizedTagIds.size() > 10) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "最多选择 10 个标签");
        }

        Sort.Direction direction = "ASC".equalsIgnoreCase(sortDirection)
                ? Sort.Direction.ASC
                : Sort.Direction.DESC;

        String sortField = switch (sortBy != null ? sortBy : "createdAt") {
            case "price" -> "price";
            case "viewCount" -> "viewCount";
            default -> "createdAt";
        };

        Sort sort = Sort.by(direction, sortField).and(Sort.by(direction, "id"));
        Pageable pageable = PageRequest.of(page, size, sort);

        Long campusFilter = null;
        try {
            if (SecurityUtil.isAuthenticated() && !SecurityUtil.hasAuthority(PermissionCodes.SYSTEM_CAMPUS_CROSS)) {
                String username = SecurityUtil.getCurrentUsername();
                User u = userRepository.findByUsername(username).orElse(null);
                campusFilter = u != null ? u.getCampusId() : null;
            }
        } catch (Exception ignored) {
        }

        List<Long> goodsIdsFilter = null;
        if (!sanitizedTagIds.isEmpty()) {
            List<Long> goodsIds = goodsTagRepository.findGoodsIdsByAllTagIds(
                    sanitizedTagIds,
                    sanitizedTagIds.size()
            );
            if (goodsIds.isEmpty()) {
                return Page.empty(pageable);
            }
            goodsIdsFilter = goodsIds.stream().distinct().toList();
        }

        // ✅ 使用传入的 status 参数，如果为 null 则默认查询 APPROVED 状态
        GoodsStatus queryStatus = status != null ? status : GoodsStatus.APPROVED;

        Page<Goods> goodsPage = goodsRepository.findAll(
                GoodsSearchSpecification.matching(keyword, categoryId, minPrice, maxPrice, queryStatus, campusFilter, goodsIdsFilter),
                pageable);

        // 🔧 记录查询结果，便于排查问题
        log.info("📊 查询到 {} 条商品记录（总数：{}）", 
                goodsPage.getContent().size(), 
                goodsPage.getTotalElements());

        Map<Long, List<TagResponse>> tagsMap = loadTagsForGoods(
                goodsPage.getContent().stream().map(Goods::getId).toList()
        );

        return goodsPage.map(goods -> convertToResponse(goods, tagsMap));
    }

    /**
     * 查询物品详情
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public GoodsDetailResponse getGoodsDetail(Long id) {
        log.info("查询物品详情: goodsId={}", id);

        // 1. 查询物品（包含卖家和分类信息）
        Goods goods = goodsRepository.findByIdWithDetails(id)
                .orElseThrow(() -> new BusinessException(ErrorCode.GOODS_NOT_FOUND));

        com.campus.marketplace.service.GoodsDetailAccess.requireVisible(goods, userRepository, orderRepository);

        // 3. 增加浏览量
        goods.incrementViewCount();
        goodsRepository.save(goods);

        // 4. 转换为响应 DTO
        return convertToDetailResponse(goods);
    }

    /**
     * 转换为列表响应 DTO（不包含标签）
     * 🔧 优先使用已加载的关联实体（EntityGraph），避免额外查询
     */
    private GoodsResponse convertToResponse(Goods goods) {
        try {
            // 🔧 优先使用已加载的 category 关联（EntityGraph 预加载）
            String categoryName = "未知分类";
            if (goods.getCategory() != null) {
                categoryName = goods.getCategory().getName();
            } else if (goods.getCategoryId() != null) {
                // 备用方案：如果关联未加载，再查询数据库
                categoryName = categoryRepository.findById(goods.getCategoryId())
                        .map(Category::getName)
                        .orElse("未知分类");
            } else {
                log.warn("⚠️ 商品 {} 的 categoryId 为 null", goods.getId());
            }

            // 🔧 优先使用已加载的 seller 关联（EntityGraph 预加载）
            String sellerUsername = "未知用户";
            String sellerAvatar = null;
            if (goods.getSeller() != null) {
                sellerUsername = goods.getSeller().getUsername();
                sellerAvatar = goods.getSeller().getAvatar();
            } else if (goods.getSellerId() != null) {
                // 备用方案：如果关联未加载，再查询数据库
                User seller = userRepository.findById(goods.getSellerId()).orElse(null);
                sellerUsername = seller != null ? seller.getUsername() : "未知用户";
                sellerAvatar = seller != null ? seller.getAvatar() : null;
                
                if (seller == null) {
                    log.warn("⚠️ 商品 {} 的卖家 {} 不存在", goods.getId(), goods.getSellerId());
                }
            } else {
                log.warn("⚠️ 商品 {} 的 sellerId 为 null", goods.getId());
            }

            String coverImage = goods.getImages() != null && goods.getImages().length > 0
                    ? goods.getImages()[0]
                    : null;

            return GoodsResponse.builder()
                    .id(goods.getId())
                    .title(goods.getTitle())
                    .description(truncateDescription(goods.getDescription()))
                    .price(goods.getPrice())
                    .categoryId(goods.getCategoryId())
                    .categoryName(categoryName)
                    .sellerId(goods.getSellerId())
                    .sellerUsername(sellerUsername)
                    .sellerAvatar(sellerAvatar)  // ✅ 新增：卖家头像
                    .status(goods.getStatus())
                    .viewCount(goods.getViewCount())
                    .favoriteCount(goods.getFavoriteCount())
                    .stock(goods.getStock())  // ✅ 新增：库存
                    .soldCount(goods.getSoldCount())  // ✅ 新增：已售数量
                    .originalPrice(goods.getOriginalPrice())  // ✅ 新增：原价
                    .coverImage(coverImage)
                    .images(goods.getImages())  // ✅ 新增：所有图片（支持轮播）
                    .goodsType(goods.getGoodsType())
                    .virtualDeliveryMode(goods.getVirtualDeliveryMode())
                    .createdAt(goods.getCreatedAt())
                    .build();
        } catch (Exception e) {
            log.error("❌ 转换商品响应失败: goodsId={}, error={}", goods.getId(), e.getMessage(), e);
            throw new BusinessException(ErrorCode.SYSTEM_ERROR, "商品数据转换失败");
        }
    }

    /**
     * 转换为详情响应 DTO
     */
    private GoodsDetailResponse convertToDetailResponse(Goods goods) {
        // 获取分类名称
        String categoryName = goods.getCategory() != null
                ? goods.getCategory().getName()
                : "未知分类";

        // 🆕 获取当前用户是否已收藏（前端需要）
        Boolean isFavorited = false;
        try {
            if (SecurityUtil.isAuthenticated()) {
                String username = SecurityUtil.getCurrentUsername();
                User currentUser = userRepository.findByUsername(username).orElse(null);
                if (currentUser != null) {
                    isFavorited = favoriteRepository.existsByUserIdAndGoodsId(currentUser.getId(), goods.getId());
                }
            }
        } catch (Exception e) {
            log.debug("获取收藏状态失败（未登录或其他原因）: {}", e.getMessage());
        }

        // 获取卖家信息（敏感信息脱敏）
        User seller = goods.getSeller();
        if (seller == null && goods.getSellerId() != null) {
            seller = userRepository.findById(goods.getSellerId())
                    .orElse(null);
        }
        if (seller == null) {
            throw new BusinessException(ErrorCode.USER_NOT_FOUND, "卖家信息缺失");
        }

        // 🆕 获取卖家评分（前端需要）
        Double sellerRating = null;
        try {
            sellerRating = reviewRepository.getAverageRatingBySellerId(seller.getId());
        } catch (Exception e) {
            log.debug("获取卖家评分失败: {}", e.getMessage());
        }

        // 🆕 获取卖家在售商品数量（前端需要）
        Integer sellerGoodsCount = null;
        try {
            sellerGoodsCount = (int) goodsRepository.countBySellerIdAndStatus(seller.getId(), GoodsStatus.APPROVED);
        } catch (Exception e) {
            log.debug("获取卖家商品数量失败: {}", e.getMessage());
        }

        GoodsDetailResponse.SellerInfo sellerInfo = GoodsDetailResponse.SellerInfo.builder()
                .id(seller.getId())
                .username(seller.getUsername())
                .avatar(seller.getAvatar())
                .points(seller.getPoints())
                .phone(seller.getPhone() != null ? encryptUtil.maskPhone(seller.getPhone()) : null)
                .email(seller.getEmail() != null ? encryptUtil.maskEmail(seller.getEmail()) : null)
                .rating(sellerRating)  // 🆕 卖家评分
                .goodsCount(sellerGoodsCount)  // 🆕 在售商品数量
                .build();

        // 转换图片数组为列表
        List<String> images = goods.getImages() != null
                ? Arrays.asList(goods.getImages())
                : List.of();

        List<TagResponse> tags = loadTagsForGoods(List.of(goods.getId()))
                .getOrDefault(goods.getId(), List.of());

        return GoodsDetailResponse.builder()
                .id(goods.getId())
                .title(goods.getTitle())
                .description(goods.getDescription())
                .price(goods.getPrice())
                .categoryId(goods.getCategoryId())
                .categoryName(categoryName)
                .status(goods.getStatus())
                .viewCount(goods.getViewCount())
                .favoriteCount(goods.getFavoriteCount())
                .images(images)
                .tags(tags)
                .seller(sellerInfo)
                .createdAt(goods.getCreatedAt())
                .updatedAt(goods.getUpdatedAt())
                .isFavorited(isFavorited)  // 🆕 是否已收藏
                .condition(goods.getCondition())  // 🆕 商品成色
                .deliveryMethod(goods.getDeliveryMethod())  // 🆕 交易方式
                .goodsType(goods.getGoodsType())
                .virtualDeliveryMode(goods.getVirtualDeliveryMode())
                .originalPrice(goods.getOriginalPrice())  // 🆕 原价
                .build();
    }

    /**
     * 查询待审核物品列表
     */
    @Override
    @Transactional(readOnly = true)
    public Page<GoodsResponse> listPendingGoods(String keyword, int page, int size) {
        log.info("查询待审核物品列表: keyword={}, page={}, size={}", keyword, page, size);

        // 构建分页参数（按创建时间倒序）
        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));

        // 查询待审核物品（支持关键词搜索）
        Page<Goods> goodsPage = goodsRepository.findByConditions(
                GoodsStatus.PENDING,
                null, null, null, keyword,
                pageable
        );

        Map<Long, List<TagResponse>> tagsMap = loadTagsForGoods(
                goodsPage.getContent().stream().map(Goods::getId).toList()
        );

        // 转换为响应 DTO
        return goodsPage.map(goods -> convertToResponse(goods, tagsMap));
    }

    /**
     * 审核物品
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    @CacheEvict(value = "goods:detail", key = "#id")
    public void approveGoods(Long id, boolean approved, String rejectReason) {
        log.info("审核物品: goodsId={}, approved={}, rejectReason={}", id, approved, rejectReason);

        // 1. 获取当前审核人
        String adminUsername = SecurityUtil.getCurrentUsername();
        User admin = userRepository.findByUsername(adminUsername)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 2. 查询物品
        Goods goods = goodsRepository.findById(id)
                .orElseThrow(() -> new BusinessException(ErrorCode.GOODS_NOT_FOUND));

        // 3. 验证物品状态（只能审核待审核的物品）
        if (goods.getStatus() != GoodsStatus.PENDING) {
            throw new BusinessException(ErrorCode.OPERATION_FAILED, "该物品已审核，无法重复审核");
        }

        // 4. 更新物品状态
        if (approved) {
            goods.setStatus(GoodsStatus.APPROVED);
            log.info("物品审核通过: goodsId={}, adminId={}, adminUsername={}", 
                    id, admin.getId(), adminUsername);
        } else {
            goods.setStatus(GoodsStatus.REJECTED);
            log.info("物品审核拒绝: goodsId={}, adminId={}, adminUsername={}, reason={}", 
                    id, admin.getId(), adminUsername, rejectReason);
        }

        // 5. 保存物品
        goodsRepository.save(goods);

        // 6. 记录审核日志
        log.info("【审核日志】审核人: {}, 物品ID: {}, 审核结果: {}, 拒绝原因: {}, 时间: {}", 
                adminUsername, id, approved ? "通过" : "拒绝", rejectReason, LocalDateTime.now());

        notificationService.sendNotification(goods.getSellerId(),
                approved ? com.campus.marketplace.common.enums.NotificationType.GOODS_APPROVED
                         : com.campus.marketplace.common.enums.NotificationType.GOODS_REJECTED,
                approved ? "商品审核通过" : "商品未通过审核",
                approved ? "您发布的《" + goods.getTitle() + "》已上架，可以接收预约。"
                         : "您发布的《" + goods.getTitle() + "》未通过审核。原因：" + rejectReason,
                id, "goods", "/goods/" + id);

        // 审核通知统一由 NotificationService 发送；私信入口不接受 SYSTEM 类型。

        if (approved) {
            followService.notifyFollowersOnGoodsApproved(goods);
            subscriptionService.notifySubscribersOnGoodsApproved(goods);
        }

        log.info("物品审核完成: goodsId={}, status={}", id, goods.getStatus());
    }

    private Map<Long, List<TagResponse>> loadTagsForGoods(List<Long> goodsIds) {
        if (goodsIds == null || goodsIds.isEmpty()) {
            return Map.of();
        }
        List<GoodsTag> bindings = goodsTagRepository.findByGoodsIdIn(goodsIds);
        if (bindings.isEmpty()) {
            return Map.of();
        }
        Set<Long> tagIds = bindings.stream()
                .map(GoodsTag::getTagId)
                .collect(Collectors.toCollection(HashSet::new));
        Map<Long, Tag> tagMap = StreamSupport.stream(
                        tagRepository.findAllById(tagIds).spliterator(), false)
                .collect(Collectors.toMap(Tag::getId, tag -> tag));

        Map<Long, List<TagResponse>> result = new HashMap<>();
        for (GoodsTag binding : bindings) {
            Tag tag = tagMap.get(binding.getTagId());
            if (tag == null) {
                continue;
            }
            result.computeIfAbsent(binding.getGoodsId(), key -> new ArrayList<>())
                    .add(toTagResponse(tag));
        }
        result.values().forEach(list -> list.sort(Comparator.comparing(TagResponse::name)));
        return result;
    }

    private TagResponse toTagResponse(Tag tag) {
        return TagResponse.builder()
                .id(tag.getId())
                .name(tag.getName())
                .description(tag.getDescription())
                .enabled(tag.getEnabled())
                .createdAt(tag.getCreatedAt())
                .updatedAt(tag.getUpdatedAt())
                .build();
    }

    private void syncGoodsTags(Long goodsId, List<Long> tagIds) {
        goodsTagRepository.deleteByGoodsId(goodsId);
        if (tagIds == null || tagIds.isEmpty()) {
            return;
        }
        List<Long> distinct = tagIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .collect(Collectors.toList());
        if (distinct.size() > 10) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "最多绑定 10 个标签");
        }
        List<Tag> tags = StreamSupport.stream(
                        tagRepository.findAllById(distinct).spliterator(), false)
                .toList();
        if (tags.size() != distinct.size()) {
            throw new BusinessException(ErrorCode.TAG_NOT_FOUND, "存在已失效的标签");
        }
        tags.forEach(tag -> {
            if (Boolean.FALSE.equals(tag.getEnabled())) {
                throw new BusinessException(ErrorCode.OPERATION_FAILED, "标签已被禁用: " + tag.getName());
            }
        });
        distinct.forEach(tagId -> goodsTagRepository.save(
                GoodsTag.builder().goodsId(goodsId).tagId(tagId).build()
        ));
    }

    /**
     * 截断描述（列表展示时只显示前 100 个字符）
     */
    private String truncateDescription(String description) {
        if (description == null) {
            return null;
        }
        return description.length() > 100 
                ? description.substring(0, 100) + "..." 
                : description;
    }

    

    private GoodsResponse convertToResponse(Goods goods, Map<Long, List<TagResponse>> tagsMap) {
        GoodsResponse base = convertToResponse(goods);
        base.setTags(tagsMap.getOrDefault(goods.getId(), List.of()));
        return base;
    }

    /**
     * 查询当前用户发布的物品列表
     */
    @Override
    @Transactional(readOnly = true)
    public Page<GoodsResponse> getMyGoods(int page, int size, String sortBy, String sortDirection) {
        log.info("查询我的发布: page={}, size={}, sortBy={}, sortDirection={}", page, size, sortBy, sortDirection);

        // 1. 获取当前登录用户
        String username = SecurityUtil.getCurrentUsername();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        // 2. 构建排序参数
        Sort.Direction direction = "ASC".equalsIgnoreCase(sortDirection)
                ? Sort.Direction.ASC
                : Sort.Direction.DESC;
        
        String sortField = switch (sortBy == null ? "createdAt" : sortBy.toLowerCase()) {
            case "price" -> "price";
            case "viewcount" -> "viewCount";
            default -> "createdAt";
        };

        Sort sort = Sort.by(direction, sortField).and(Sort.by(direction, "id"));
        Pageable pageable = PageRequest.of(page, size, sort);

        // 3. 查询我的商品（所有状态）
        Page<Goods> goodsPage = goodsRepository.findBySellerId(user.getId(), pageable);

        Map<Long, List<TagResponse>> tagsMap = loadTagsForGoods(
                goodsPage.getContent().stream().map(Goods::getId).toList()
        );

        // 4. 转换为响应 DTO
        return goodsPage.map(goods -> convertToResponse(goods, tagsMap));
    }
}
