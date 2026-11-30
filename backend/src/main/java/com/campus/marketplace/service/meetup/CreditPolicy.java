package com.campus.marketplace.service.meetup;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import java.time.*;

/** 规则和时间来源集中配置，测试可以注入固定 Clock。 */
@Getter @Setter @Component
@ConfigurationProperties(prefix = "marketplace.credit")
public class CreditPolicy {
    private final Clock clock;
    private Duration observationPeriod = Duration.ofDays(7);
    private Duration reviewPeriod = Duration.ofDays(7);
    private Duration afterSalesPeriod = Duration.ofDays(30);
    private int initialScore = 50;
    private int halfLifeDays = 60;
    private int rewardCap = 20;
    private int noShowPenalty = 5;
    private int mismatchPenalty = 10;

    public CreditPolicy(Clock clock) { this.clock = clock; }
    public static boolean allowsFulfillment(Long buyer,Long seller) {
        return buyer!=null&&seller!=null&&buyer>0&&seller>0&&!buyer.equals(seller);
    }
    public LocalDateTime now() { return LocalDateTime.now(clock); }
    public LocalDateTime eligibleAt(LocalDateTime completedAt) {
        if (observationPeriod.isNegative()) throw new IllegalStateException("观察期不能为负数");
        return completedAt.plus(observationPeriod);
    }
    public int validatedHalfLife() {
        if(halfLifeDays!=30 && halfLifeDays!=60 && halfLifeDays!=90)throw new IllegalStateException("半衰期必须为30、60或90日");
        return halfLifeDays;
    }
    public String ruleText() {
        return "Beta(1,1)先验：C=100×(1+r)/(2+r+f)，N=r+f。无证据为50分，并标记证据不足。交易完成后观察"
            +observationPeriod.toDays()+"天，无未决争议、申诉或退款后记正证据；责任违约须经裁决后记负证据。半衰期"
            +validatedHalfLife()+"日（初始候选，尚待真实验证集选取），每经半衰期权重减半。同一对手按成交自然月仅首笔有效履约计正证据，线上线下共用；订单去重，买卖双方同一账号不记履约证据，申诉改判重算。账号核验与记录参考度分别展示，认证、登录、发帖及星级评价不直接加分，风险预警不扣分。";
    }
}
