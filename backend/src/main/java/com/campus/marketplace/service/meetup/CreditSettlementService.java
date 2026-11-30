package com.campus.marketplace.service.meetup;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.OrderStatus;
import com.campus.marketplace.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.*;
@Service @RequiredArgsConstructor
public class CreditSettlementService {
    private final CreditSettlementRepository settlements;
    private final MeetupReservationRepository meetups;
    private final OrderRepository orders;
    private final TradeCompletionGuard guard;
    private final CreditLedgerService ledger;
    private final CreditPolicy policy;

    /** 调用者持有交易行锁；完成时仅排期，不改变分数。 */
    @Transactional
    public void schedule(String source, Long id, Long buyer, Long seller, LocalDateTime completedAt) {
        if(!CreditPolicy.allowsFulfillment(buyer,seller))throw new com.campus.marketplace.common.exception.BusinessException(
                com.campus.marketplace.common.exception.ErrorCode.INVALID_PARAM,"交易双方必须是不同的有效账号");
        if (settlements.findBySourceTypeAndSourceId(source,id).isPresent()) return;
        CreditSettlement item = new CreditSettlement();
        item.setSourceType(source); item.setSourceId(id); item.setBuyerId(buyer); item.setSellerId(seller);
        item.setCompletedAt(completedAt); item.setEligibleAt(policy.eligibleAt(completedAt)); item.setStatus("PENDING");
        settlements.save(item);
    }
    @Transactional
    public boolean settleOne(Long settlementId) {
        CreditSettlementRepository.Coordinate snapshot = settlements.findCoordinate(settlementId).orElse(null);
        if (snapshot==null) return false;
        // 所有入口先锁原交易，争议开案、结单和奖励检查不会交错。
        if ("MEETUP".equals(snapshot.getSourceType())) {
            var trade=meetups.lockById(snapshot.getSourceId()).orElse(null);
            if(trade==null || !"COMPLETED".equals(trade.getStatus()) || guard.meetupBlocked(trade.getId())) return false;
        } else {
            var trade=orders.lockById(snapshot.getSourceId()).orElse(null);
            if(trade==null || (trade.getStatus()!=OrderStatus.COMPLETED && trade.getStatus()!=OrderStatus.REVIEWED) || guard.onlineBlocked(trade)) return false;
        }
        CreditSettlement item=settlements.lockById(settlementId).orElseThrow();
        if(!"PENDING".equals(item.getStatus()) || item.getEligibleAt().isAfter(policy.now())) return false;
        if(!CreditPolicy.allowsFulfillment(item.getBuyerId(),item.getSellerId())) {
            item.setStatus("REVOKED");item.setSettledAt(policy.now());settlements.save(item);return false;
        }
        boolean adverse="MEETUP".equals(item.getSourceType())?guard.meetupAdverse(item.getSourceId()):guard.onlineAdverse(orders.findById(item.getSourceId()).orElseThrow());
        if(adverse) { item.setStatus("REVOKED"); item.setSettledAt(policy.now()); settlements.save(item); return false; }
        boolean rewarded=ledger.rewardBoth(item.getSourceType(),item.getBuyerId(),item.getSellerId(),item.getSourceId(),item.getCompletedAt());
        item.setStatus(rewarded?"REWARDED":"MONTHLY_LIMIT"); item.setSettledAt(policy.now()); settlements.save(item); return true;
    }
    @Transactional
    public void revokeRewards(String sourceType,Long sourceId,String reason) {
        ledger.revokeRewards(sourceType,sourceId,reason);
        settlements.findBySourceTypeAndSourceId(sourceType,sourceId).ifPresent(item->{
            item.setStatus("REVOKED");item.setSettledAt(policy.now());settlements.save(item);
            // 首笔不再有效后，同一对手当月的后续已完成交易重新接受结算检查。
            for(CreditSettlement candidate:settlements.findForUser(item.getBuyerId())){
                boolean samePair=(Objects.equals(candidate.getBuyerId(),item.getBuyerId())&&Objects.equals(candidate.getSellerId(),item.getSellerId()))
                    ||(Objects.equals(candidate.getBuyerId(),item.getSellerId())&&Objects.equals(candidate.getSellerId(),item.getBuyerId()));
                if(samePair && "MONTHLY_LIMIT".equals(candidate.getStatus()) && java.time.YearMonth.from(candidate.getCompletedAt()).equals(java.time.YearMonth.from(item.getCompletedAt()))){
                    candidate.setStatus("PENDING");candidate.setSettledAt(null);settlements.save(candidate);
                }
            }
        });
    }
    @Transactional
    public void restoreAfterAppeal(String sourceType,Long sourceId) {
        CreditSettlement current=settlements.findBySourceTypeAndSourceId(sourceType,sourceId).orElse(null);
        if(current!=null&&!CreditPolicy.allowsFulfillment(current.getBuyerId(),current.getSellerId()))return;
        boolean adverse="MEETUP".equals(sourceType)?guard.meetupAdverse(sourceId):guard.onlineAdverse(orders.findById(sourceId).orElseThrow());
        if(adverse) return;
        boolean restored=ledger.restoreRewards(sourceType,sourceId,"申诉成立，恢复该笔已撤销的履约奖励");
        settlements.findBySourceTypeAndSourceId(sourceType,sourceId).ifPresent(item->{
            if("REVOKED".equals(item.getStatus())) { item.setStatus(restored?"REWARDED":"PENDING"); item.setSettledAt(restored?policy.now():null); settlements.save(item); }
        });
    }
    public Map<String,Object> describe(String source,Long id,LocalDateTime completedAt,boolean blocked) {
        Map<String,Object> result=new LinkedHashMap<>();
        CreditSettlement item=settlements.findBySourceTypeAndSourceId(source,id).orElse(null);
        result.put("creditEligibleAt",item==null?null:item.getEligibleAt());
        String status=completedAt==null?"NOT_COMPLETED":item==null?"LEGACY":item.getStatus();
        if("PENDING".equals(status)) status=blocked?"BLOCKED":"OBSERVING";
        result.put("creditStatus",status); result.put("creditRuleText",policy.ruleText()); return result;
    }
}
