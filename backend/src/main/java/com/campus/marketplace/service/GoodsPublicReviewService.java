package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.ReviewStatisticsDTO;
import com.campus.marketplace.common.dto.response.GoodsPublicReviewsResponse;
import com.campus.marketplace.common.dto.response.GoodsPublicReviewsResponse.*;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly=true)
public class GoodsPublicReviewService {
    private final GoodsReviewReadRepository read;
    private final GoodsRepository goods;
    private final UserRepository users;
    private final ReviewMediaRepository media;
    private final ReviewTagRepository tags;
    private final CreditPolicy policy;

    private record Rows(List<Review> online, List<MeetupReview> meetup) {}
    private record Item(String source, long id, LocalDateTime createdAt, Review online, MeetupReview meetup) {}
    private Rows rows(Long goodsId) {
        LocalDateTime cutoff = policy.now().minus(policy.getReviewPeriod());
        return new Rows(read.onlinePublic(goodsId, cutoff), read.meetupPublic(goodsId, cutoff));
    }
    private Rows incoming(Long userId) {
        LocalDateTime cutoff = policy.now().minus(policy.getReviewPeriod());
        return new Rows(read.onlineIncoming(userId, cutoff), read.meetupIncoming(userId, cutoff));
    }
    private void requireGoods(Long goodsId) {
        if (goodsId == null || goodsId <= 0 || goods.findById(goodsId).filter(g -> !g.isDeleted()).isEmpty())
            throw new BusinessException(ErrorCode.NOT_FOUND, "商品不存在");
    }

    public GoodsPublicReviewsResponse feed(Long goodsId, int page, int size) {
        if (page < 0 || size < 1 || size > 50) throw new BusinessException(ErrorCode.INVALID_PARAM, "页码需非负，每页1至50条");
        requireGoods(goodsId);
        Rows rows = rows(goodsId);
        List<Item> items = new ArrayList<>();
        rows.online().forEach(r -> items.add(new Item("ONLINE", r.getId(), r.getCreatedAt(), r, null)));
        rows.meetup().forEach(r -> items.add(new Item("MEETUP", r.getId(), r.getCreatedAt(), null, r)));
        items.sort(Comparator.comparing(Item::createdAt, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(Item::source).thenComparing(Comparator.comparingLong(Item::id).reversed()));
        int start = (int)Math.min((long)page * size, items.size());
        List<Item> slice = items.subList(start, Math.min(start + size, items.size()));
        Set<Long> authorIds = slice.stream().filter(i -> i.online() == null || !Boolean.TRUE.equals(i.online().getIsAnonymous()))
                .map(i -> i.online() == null ? i.meetup().getReviewerId() : i.online().authorId()).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<Long, User> authors = authorIds.isEmpty() ? Map.of() : users.findAllById(authorIds).stream().collect(Collectors.toMap(User::getId, u -> u));
        List<Entry> content = slice.stream().map(i -> entry(i, authors)).toList();
        int pages = (int)Math.ceil((double)items.size() / size);
        return new GoodsPublicReviewsResponse(content, items.size(), pages, page, size, page == 0,
                page >= pages - 1, new Summary(items.size(), rows.online().size(), rows.meetup().size(), averageRating(rows)));
    }
    private Entry entry(Item item, Map<Long, User> authors) {
        Review online = item.online(); MeetupReview meetup = item.meetup();
        boolean anonymous = online != null && Boolean.TRUE.equals(online.getIsAnonymous());
        boolean hidden = meetup != null && meetup.isHiddenText();
        Long authorId = online == null ? meetup.getReviewerId() : online.authorId();
        User author = anonymous ? null : authors.get(authorId);
        boolean deleted = author != null && (author.getDeletedAt() != null || author.getStatus() == UserStatus.DELETED);
        String name = anonymous ? "匿名用户" : deleted ? "已注销用户" : author == null ? "校园用户"
                : nonBlank(author.getNickname()) ? author.getNickname() : nonBlank(author.getUsername()) ? author.getUsername() : "校园用户";
        String avatar = anonymous || deleted || author == null ? null : author.getAvatar();
        List<String> labels = hidden ? List.of() : online == null ? splitTags(meetup.getTags())
                : tags.findByReviewId(online.getId()).stream().filter(t -> !t.isDeleted()).map(ReviewTag::getTagName).filter(GoodsPublicReviewService::nonBlank).distinct().toList();
        List<String> images = online == null ? List.of() : media.findByReviewIdOrderBySortOrderAsc(online.getId()).stream()
                .filter(m -> !m.isDeleted() && m.getMediaType() == MediaType.IMAGE).map(ReviewMedia::getMediaUrl).filter(GoodsPublicReviewService::nonBlank).toList();
        String role = online == null ? meetup.getReviewerRole() : Objects.equals(online.authorId(), online.getBuyerId()) ? "BUYER" : "SELLER";
        return new Entry(item.source() + ":" + item.id(), item.source(), role,
                online == null ? meetup.getStars() : online.getRating(), hidden ? null : online == null ? meetup.getContent() : online.getContent(),
                labels, images, name, avatar, anonymous, hidden, item.createdAt());
    }
    private static boolean nonBlank(String value) { return value != null && !value.isBlank(); }
    private static List<String> splitTags(String value) {
        return nonBlank(value) ? Arrays.stream(value.split("[、,，|]" )).map(String::trim).filter(GoodsPublicReviewService::nonBlank).distinct().toList() : List.of();
    }
    private static Double averageRating(Rows rows) {
        return ratings(rows).stream().mapToInt(Integer::intValue).average().stream().boxed().findFirst().orElse(null);
    }
    private static List<Integer> ratings(Rows rows) {
        List<Integer> result = new ArrayList<>();
        rows.online().stream().map(Review::getRating).filter(Objects::nonNull).forEach(result::add);
        rows.meetup().forEach(r -> result.add(r.getStars()));
        return result;
    }

    public List<Opportunity> opportunities(Long goodsId, Long viewerId) {
        if (viewerId == null || viewerId <= 0) throw new BusinessException(ErrorCode.UNAUTHORIZED, "请先登录");
        requireGoods(goodsId);
        Set<Long> onlineDone = new HashSet<>(read.onlineReviewed(goodsId, viewerId));
        Set<Long> meetupDone = new HashSet<>(read.meetupReviewed(goodsId, viewerId));
        List<Opportunity> result = new ArrayList<>(); LocalDateTime now = policy.now();
        for (Order order : read.onlineTrades(goodsId, viewerId)) {
            if (!Objects.equals(order.getGoodsId(), goodsId) || !party(viewerId, order.getBuyerId(), order.getSellerId())) continue;
            boolean completed = order.getStatus() == OrderStatus.COMPLETED || order.getStatus() == OrderStatus.REVIEWED;
            LocalDateTime at = order.getCompletedAt() == null ? order.getUpdatedAt() : order.getCompletedAt();
            LocalDateTime deadline = completed && at != null ? at.plus(policy.getReviewPeriod()) : null;
            boolean reviewed = onlineDone.contains(order.getId());
            result.add(new Opportunity("ONLINE", order.getOrderNo(), order.getStatus().name(), Objects.equals(viewerId, order.getBuyerId()) ? "BUYER" : "SELLER",
                    completed && deadline != null && !deadline.isBefore(now) && !reviewed, reviewed,
                    "/pages/orders/detail?orderNo=" + encode(order.getOrderNo()), deadline));
        }
        for (MeetupReservation reservation : read.meetupTrades(goodsId, viewerId)) {
            if (!Objects.equals(reservation.getGoodsId(), goodsId) || !party(viewerId, reservation.getBuyerId(), reservation.getSellerId())) continue;
            LocalDateTime deadline = "COMPLETED".equals(reservation.getStatus()) && reservation.getCompletedAt() != null
                    ? reservation.getCompletedAt().plus(policy.getReviewPeriod()) : null;
            boolean reviewed = meetupDone.contains(reservation.getId());
            result.add(new Opportunity("MEETUP", String.valueOf(reservation.getId()), reservation.getStatus(), Objects.equals(viewerId, reservation.getBuyerId()) ? "BUYER" : "SELLER",
                    deadline != null && !deadline.isBefore(now) && !reviewed, reviewed,
                    "/pages/reservations/detail?id=" + reservation.getId(), deadline));
        }
        return result;
    }
    private static boolean party(Long viewer, Long buyer, Long seller) { return Objects.equals(viewer, buyer) || Objects.equals(viewer, seller); }
    private static String encode(String value) { return URLEncoder.encode(value, StandardCharsets.UTF_8); }

    public ReviewStatisticsDTO goodsStatistics(Long goodsId) { return statistics(rows(goodsId)); }
    public ReviewStatisticsDTO sellerStatistics(Long sellerId) { return statistics(incoming(sellerId)); }
    private static ReviewStatisticsDTO statistics(Rows rows) {
        List<Integer> ratings = ratings(rows); long total = ratings.size(), positive = ratings.stream().filter(r -> r >= 4).count();
        return ReviewStatisticsDTO.builder().totalCount(total).positiveCount(positive)
                .neutralCount(ratings.stream().filter(r -> r == 3).count()).negativeCount(ratings.stream().filter(r -> r <= 2).count())
                .positiveRate(total == 0 ? 0d : (double)positive / total).avgRating(total == 0 ? 0d : averageRating(rows))
                .qualityScore(dimension(rows.online(), Review::getQualityScore)).serviceScore(dimension(rows.online(), Review::getServiceScore))
                .logisticsScore(dimension(rows.online(), Review::getDeliveryScore)).build();
    }
    private static double dimension(List<Review> rows, java.util.function.Function<Review,Integer> value) {
        return rows.stream().map(value).filter(Objects::nonNull).mapToInt(Integer::intValue).average().orElse(0d);
    }

    public List<Review> recentOnline(Long goodsId, int limit) {
        return read.onlinePublic(goodsId, policy.now().minus(policy.getReviewPeriod())).stream()
                .sorted(Comparator.comparing(Review::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Review::getId, Comparator.reverseOrder())).limit(Math.max(0, limit)).map(GoodsPublicReviewService::publicOnlineCopy).toList();
    }
    public Page<Review> legacyGoodsReviews(Long goodsId, int page, int size, Integer rating, String sortBy, Boolean hasImages, String group) {
        int lower = rating != null ? rating : "positive".equalsIgnoreCase(group) ? 4 : "neutral".equalsIgnoreCase(group) ? 3 : 1;
        int upper = rating != null ? rating : "negative".equalsIgnoreCase(group) ? 2 : "neutral".equalsIgnoreCase(group) ? 3 : 5;
        Comparator<Review> order = "like".equalsIgnoreCase(sortBy) || "helpful".equalsIgnoreCase(sortBy)
                ? Comparator.comparing(Review::getLikeCount, Comparator.nullsLast(Comparator.reverseOrder()))
                : Comparator.comparing(Review::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()));
        List<Review> rows = read.onlinePublic(goodsId, policy.now().minus(policy.getReviewPeriod())).stream()
                .filter(r -> r.getRating() != null && r.getRating() >= lower && r.getRating() <= upper)
                .filter(r -> !Boolean.TRUE.equals(hasImages) || media.findByReviewIdOrderBySortOrderAsc(r.getId()).stream().anyMatch(m -> !m.isDeleted() && m.getMediaType() == MediaType.IMAGE))
                .sorted(order.thenComparing(Review::getId, Comparator.reverseOrder())).toList();
        PageRequest request = PageRequest.of(Math.max(0, page), Math.min(50, Math.max(1, size)));
        int start = (int)Math.min(request.getOffset(), rows.size()), end = Math.min(start + request.getPageSize(), rows.size());
        return new PageImpl<>(rows.subList(start, end).stream().map(GoodsPublicReviewService::publicOnlineCopy).toList(), request, rows.size());
    }
    /** Detached legacy shape: public output must not expose trade IDs or anonymous author IDs. */
    public static Review publicOnlineCopy(Review source) {
        Review copy = Review.builder().rating(source.getRating()).content(source.getContent()).qualityScore(source.getQualityScore())
                .serviceScore(source.getServiceScore()).deliveryScore(source.getDeliveryScore()).reviewerRole(source.getReviewerRole())
                .isAnonymous(source.getIsAnonymous()).hasAppendReview(source.getHasAppendReview()).appendContent(source.getAppendContent())
                .appendAt(source.getAppendAt()).likeCount(source.getLikeCount()).replyCount(source.getReplyCount()).status(source.getStatus()).build();
        copy.setId(source.getId()); copy.setCreatedAt(source.getCreatedAt()); copy.setUpdatedAt(source.getUpdatedAt());
        return copy;
    }
}