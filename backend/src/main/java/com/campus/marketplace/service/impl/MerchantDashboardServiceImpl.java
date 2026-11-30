package com.campus.marketplace.service.impl;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.MerchantDashboardService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.*;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;

/** 指标直接来自本商家的订单及浏览记录，旧日报不作为实时事实来源。 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class MerchantDashboardServiceImpl implements MerchantDashboardService {
    private final MerchantDashboardRepository merchantDashboardRepository;
    private final OrderRepository orderRepository;
    private final GoodsRepository goodsRepository;
    private final ViewLogRepository viewLogRepository;
    private static final Set<OrderStatus> PAID = EnumSet.of(OrderStatus.PAID, OrderStatus.SHIPPED,
            OrderStatus.DELIVERED, OrderStatus.COMPLETED, OrderStatus.REVIEWED);

    private List<Order> orders(Long id, LocalDate date) {
        return orderRepository.findBySellerIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                id, date.atStartOfDay(), date.plusDays(1).atStartOfDay());
    }
    private List<ViewLog> views(Long id, LocalDate date) {
        return viewLogRepository.findMerchantViews(id, date.atStartOfDay(), date.plusDays(1).atStartOfDay());
    }
    private MerchantDashboard snapshot(Long id, LocalDate date) {
        List<Order> orders = orders(id, date);
        List<Order> paid = orders.stream().filter(o -> PAID.contains(o.getStatus())).toList();
        List<ViewLog> views = views(id, date);
        Set<Long> visitors = views.stream().map(ViewLog::getUserId).filter(Objects::nonNull).collect(Collectors.toSet());
        Set<Long> previous = new HashSet<>(viewLogRepository.findPreviousVisitors(id, date.atStartOfDay()));
        int newVisitors = (int) visitors.stream().filter(v -> !previous.contains(v)).count();
        Map<String,Integer> sources = new TreeMap<>();
        views.forEach(v -> sources.merge(v.getSourcePage() == null || v.getSourcePage().isBlank()
                ? "未记录来源" : v.getSourcePage(), 1, Integer::sum));
        Map<Long,Long> goodsCounts = paid.stream().collect(Collectors.groupingBy(Order::getGoodsId, Collectors.counting()));
        List<Long> top = goodsCounts.entrySet().stream().sorted(Map.Entry.<Long,Long>comparingByValue().reversed()
                .thenComparing(Map.Entry.comparingByKey())).limit(10).map(Map.Entry::getKey).toList();
        return MerchantDashboard.builder().merchantId(id).statDate(date)
                .salesAmount(paid.stream().map(Order::getActualAmount).filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add))
                .orderCount(orders.size()).visitorCount(visitors.size()).newVisitorCount(newVisitors)
                .pageViewCount(views.size()).conversionRate(null).visitorSources(sources).topSellingGoods(top).build();
    }
    private Map<String,Object> overview(MerchantDashboard d) {
        Map<String,Object> data = new LinkedHashMap<>();
        data.put("date", d.getStatDate()); data.put("salesAmount", d.getSalesAmount());
        data.put("orderCount", d.getOrderCount()); data.put("visitorCount", d.getVisitorCount());
        data.put("newVisitorCount", d.getNewVisitorCount()); data.put("pageViewCount", d.getPageViewCount());
        data.put("conversionRate", null); data.put("topSellingGoods", d.getTopSellingGoods());
        data.put("visitorSources", d.getVisitorSources());
        data.put("metricNote", "销售额按当日创建且当前已付款的订单实付金额计算；访客仅包含已记录的浏览，转化归因尚未采集");
        return data;
    }
    @Override public Map<String,Object> getTodayOverview(Long id) {
        return overview(snapshot(id, LocalDate.now()));
    }
    @Override public Map<String,Object> getSalesTrend(Long id, int days) {
        if (days < 1 || days > 90) throw new com.campus.marketplace.common.exception.BusinessException(
                com.campus.marketplace.common.exception.ErrorCode.INVALID_PARAMETER, "统计天数需在 1 到 90 之间");
        List<MerchantDashboard> rows = new ArrayList<>();
        for (int i=days-1;i>=0;i--) rows.add(snapshot(id, LocalDate.now().minusDays(i)));
        BigDecimal total = rows.stream().map(MerchantDashboard::getSalesAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        int count = rows.stream().mapToInt(MerchantDashboard::getOrderCount).sum();
        Map<String,Object> data = new LinkedHashMap<>();
        data.put("dailyData", rows.stream().map(this::overview).toList());
        data.put("totalSales",total); data.put("totalOrders",count);
        data.put("totalVisitors",rows.stream().mapToInt(MerchantDashboard::getVisitorCount).sum());
        data.put("averageSales",total.divide(BigDecimal.valueOf(days),2,RoundingMode.HALF_UP));
        data.put("averageOrders",(double)count/days);
        return data;
    }
    @Override public Map<String,Object> getGoodsRanking(Long id) {
        List<Map<String,Object>> rows = new ArrayList<>();
        for (Long goodsId : snapshot(id,LocalDate.now()).getTopSellingGoods()) {
            goodsRepository.findById(goodsId).filter(g -> Objects.equals(g.getSellerId(),id)).ifPresent(g -> {
                Map<String,Object> row = new LinkedHashMap<>();
                row.put("id",g.getId()); row.put("title",g.getTitle()); row.put("price",g.getPrice());
                row.put("coverImage",g.getImages()!=null && g.getImages().length>0 ? g.getImages()[0] : null);
                rows.add(row);
            });
        }
        return Map.of("topSellingGoods",rows);
    }
    @Override public Map<String,Object> getVisitorAnalysis(Long id) {
        LocalDate date=LocalDate.now();
        MerchantDashboard d=snapshot(id,date);
        List<ViewLog> views=views(id,date);
        Map<String,Object> data=new LinkedHashMap<>();
        data.put("totalVisitors",d.getVisitorCount()); data.put("newVisitors",d.getNewVisitorCount());
        data.put("returningVisitors",d.getVisitorCount()-d.getNewVisitorCount());
        data.put("avgPageViews",d.getVisitorCount()==0 ? null : (double)views.size()/d.getVisitorCount());
        var durations=views.stream().map(ViewLog::getViewDuration).filter(v -> v!=null && v>=0).mapToInt(v -> v).average();
        data.put("avgStayTime",durations.isPresent() ? durations.getAsDouble() : null);
        List<Map<String,Object>> sources=new ArrayList<>();
        d.getVisitorSources().forEach((source,count) -> sources.add(Map.of("source",source,"count",count,"percentage",(double)count/views.size())));
        data.put("sources",sources);
        Map<Integer,Long> hours=views.stream().filter(v -> v.getCreatedAt()!=null)
                .collect(Collectors.groupingBy(v -> v.getCreatedAt().getHour(),Collectors.counting()));
        data.put("peakHours",hours.entrySet().stream().sorted(Map.Entry.<Integer,Long>comparingByValue().reversed()
                .thenComparing(Map.Entry.comparingByKey())).limit(3).map(Map.Entry::getKey).toList());
        return data;
    }
    @Override @Transactional public void generateDailyReport(LocalDate date) {
        for (Long id : goodsRepository.findAll().stream().map(Goods::getSellerId).distinct().toList()) {
            MerchantDashboard fresh=snapshot(id,date);
            merchantDashboardRepository.findByMerchantIdAndStatDate(id,date).ifPresent(old -> fresh.setId(old.getId()));
            merchantDashboardRepository.save(fresh);
        }
    }
}
