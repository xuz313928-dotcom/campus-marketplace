package com.campus.marketplace.repository.specification;

import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.GoodsTag;
import com.campus.marketplace.common.entity.Tag;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import jakarta.persistence.criteria.*;
import org.springframework.data.jpa.domain.Specification;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

/** 商品搜索共用规则：常用品类/品牌别名、多词交集与数据库分页；不依赖种子商品 ID。 */
public final class GoodsSearchSpecification {
    private GoodsSearchSpecification() {}

    private record Intent(List<String> words, boolean phone) {}
    private static final Map<String, Intent> INTENTS = new LinkedHashMap<>();
    private static final Pattern TERMS;
    // 仅识别明确的手机系列与数字型号，不把小米台灯、MatePad、RedmiBook 归为手机。
    private static final String PHONE_MODELS =
            "(小米|xiaomi|红米|redmi)(note|k)?[0-9]"
            + "|(华为|huawei)(mate|pura|p|nova)[0-9]"
            + "|(荣耀|honor)(magic|数字)?[0-9]"
            + "|(三星|samsung)?galaxy(s|z|a|f|m)[0-9]"
            + "|oppo(find|reno|a|k|r)[a-z]?[0-9]"
            + "|vivo(x|s|y|v)[0-9]|(一加|oneplus|realme|真我|iqoo)[0-9]";
    private static final List<String> PHONE_ACCESSORIES =
            List.of("手机壳", "保护壳", "保护套", "钢化膜", "贴膜", "手机膜", "数据线", "充电器", "支架", "包装盒", "空盒");

    static {
        add(List.of("智能手机","智能机","手机","smartphone","phone"),
                List.of("手机","智能机","smartphone","iphone","pixel"), true);
        add(List.of("笔记本电脑","笔记本","电脑","laptop","computer"),
                List.of("电脑","笔记本","laptop","macbook","thinkpad","戴尔xps"), false);
        add(List.of("平板电脑","平板","tablet"), List.of("平板","tablet","ipad","matepad"), false);
        add(List.of("耳机","headphones","headphone","earbuds"), List.of("耳机","airpods","headphone","earbud"), false);
        add(List.of("教材","课本","教科书"), List.of("教材","课本","教科书"), false);
        add(List.of("单车","自行车"), List.of("单车","自行车"), false);
        add(List.of("苹果","apple"), List.of("苹果","apple","iphone","ipad","macbook","imac","airpods"), false);
        add(List.of("小米","xiaomi"), List.of("小米","xiaomi","红米","redmi"), false);
        add(List.of("华为","huawei"), List.of("华为","huawei","matepad"), false);
        add(List.of("手机壳","手机膜","手机支架","手机配件","手机充电器"), List.of(), false);
        String alternatives = INTENTS.keySet().stream().sorted(Comparator.comparingInt(String::length).reversed())
                .map(word -> word.matches("[a-z]+") ? "(?<![a-z])" + Pattern.quote(word) + "(?![a-z])" : Pattern.quote(word))
                .reduce((a,b) -> a + "|" + b).orElse("");
        TERMS = Pattern.compile(alternatives);
    }

    private static void add(List<String> keys, List<String> words, boolean phone) {
        keys.forEach(key -> INTENTS.put(key, new Intent(words.isEmpty() ? List.of(key) : words, phone)));
    }

    public static String normalize(String keyword) {
        String result = Normalizer.normalize(Objects.toString(keyword, ""), Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT).replaceAll("[\\s\\p{Z}]+", " ").trim();
        if (result.length() > 100) throw new BusinessException(ErrorCode.INVALID_PARAMETER, "搜索关键词不能超过 100 字");
        return result;
    }

    private static List<String> tokens(String keyword) {
        Set<String> result = new LinkedHashSet<>();
        for (String part : normalize(keyword).split(" ")) {
            if (part.isBlank()) continue;
            var matcher = TERMS.matcher(part);
            int start = 0;
            while (matcher.find()) {
                if (matcher.start() > start) result.add(part.substring(start, matcher.start()));
                result.add(matcher.group()); start = matcher.end();
            }
            if (start < part.length()) result.add(part.substring(start));
        }
        if (result.size() > 12) throw new BusinessException(ErrorCode.INVALID_PARAMETER, "搜索词过多，请精简后重试");
        return List.copyOf(result);
    }

    public static Specification<Goods> matching(String keyword, Long categoryId, BigDecimal minPrice,
            BigDecimal maxPrice, GoodsStatus status, Long campusId, List<Long> goodsIds) {
        var terms = tokens(keyword);
        return (root, query, cb) -> {
            List<Predicate> filters = new ArrayList<>();
            filters.add(cb.equal(root.get("status"), status == null ? GoodsStatus.APPROVED : status));
            // 被封禁或注销的卖家不再接收新的交易流量，原有交易记录保留。
            var seller = root.join("seller", JoinType.INNER);
            filters.add(cb.equal(seller.get("status"), com.campus.marketplace.common.enums.UserStatus.ACTIVE));
            filters.add(cb.isNull(seller.get("deletedAt")));
            if (categoryId != null) filters.add(cb.equal(root.get("categoryId"), categoryId));
            if (campusId != null) filters.add(cb.equal(root.get("campusId"), campusId));
            if (minPrice != null) filters.add(cb.greaterThanOrEqualTo(root.get("price"), minPrice));
            if (maxPrice != null) filters.add(cb.lessThanOrEqualTo(root.get("price"), maxPrice));
            if (goodsIds != null) filters.add(goodsIds.isEmpty() ? cb.disjunction() : root.get("id").in(goodsIds));
            if (!terms.isEmpty()) {
                var title = compact(cb, root.get("title"));
                var description = compact(cb, root.get("description"));
                var category = compact(cb, root.join("category", JoinType.LEFT).get("name"));
                for (String term : terms) {
                    Intent intent = INTENTS.get(term);
                    List<String> words = intent == null ? List.of(term) : intent.words();
                    List<Predicate> matches = new ArrayList<>();
                    for (String word : words) {
                        matches.add(contains(cb, title, word));
                        matches.add(contains(cb, description, word));
                        matches.add(contains(cb, category, word));
                    }
                    // 标签以 EXISTS 匹配，避免多标签 JOIN 让商品重复、分页总数膨胀。
                    Subquery<Long> tagged = query.subquery(Long.class);
                    Root<GoodsTag> binding = tagged.from(GoodsTag.class);
                    Join<GoodsTag, Tag> tag = binding.join("tag");
                    var tagName = compact(cb, tag.get("name"));
                    tagged.select(binding.get("goodsId")).where(
                            cb.equal(binding.get("goodsId"), root.get("id")),
                            cb.isTrue(tag.get("enabled")),
                            cb.or(words.stream().map(word -> contains(cb, tagName, word)).toArray(Predicate[]::new)));
                    matches.add(cb.exists(tagged));
                    if (intent != null && intent.phone()) {
                        matches.add(cb.isTrue(cb.function("regexp_like", Boolean.class, title, cb.literal(PHONE_MODELS))));
                        var isAccessory = cb.or(PHONE_ACCESSORIES.stream().map(word -> contains(cb, title, word)).toArray(Predicate[]::new));
                        filters.add(cb.and(cb.or(matches.toArray(Predicate[]::new)), cb.not(isAccessory)));
                    } else {
                        filters.add(cb.or(matches.toArray(Predicate[]::new)));
                    }
                }
            }
            return cb.and(filters.toArray(Predicate[]::new));
        };
    }

    private static Expression<String> compact(CriteriaBuilder cb, Expression<String> field) {
        var nonNull = cb.coalesce(field, "");
        return cb.lower(cb.function("replace", String.class,
                cb.function("replace", String.class, nonNull, cb.literal(" "), cb.literal("")),
                cb.literal("　"), cb.literal("")));
    }

    private static Predicate contains(CriteriaBuilder cb, Expression<String> field, String word) {
        String literal = word.replace("!", "!!").replace("%", "!%").replace("_", "!_");
        return cb.like(field, "%" + literal + "%", '!');
    }
}
