package com.campus.marketplace.service.meetup;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

/** 唯一信用账本；每一项变化保留来源、规则版本、前后分和冲正关联。 */
@Service @RequiredArgsConstructor
public class CreditLedgerService {
    public static final String RULE_VERSION = "v3.1-verified-fulfillment";
    public static final String RULE_TEXT = "Beta(1,1)先验与时间衰减；观察期后记正证据，裁决责任违约记负证据；星级独立。";
    private final CreditAccountRepository accountRepository;
    private final CreditEventRepository eventRepository;
    private final MonthQuotaRepository quotaRepository;
    private final UserRepository userRepository;
    private final CreditPolicy policy;
    private final org.springframework.cache.CacheManager cacheManager;

    @Transactional
    public CreditAccount ensure(Long userId) { return lock(userId); }

    /** 兼容旧调用；业务入口必须通过观察期结算服务。 */
    @Transactional
    public void rewardBoth(Long buyerId, Long sellerId, Long reservationId) {
        rewardBoth("MEETUP", buyerId, sellerId, reservationId, policy.now().minus(policy.getObservationPeriod()));
    }

    @Transactional
    public boolean rewardBoth(String sourceType, Long buyerId, Long sellerId, Long sourceId, LocalDateTime completedAt) {
        requireSource(sourceType);
        if(!CreditPolicy.allowsFulfillment(buyerId,sellerId))return false;
        if(completedAt==null||policy.eligibleAt(completedAt).isAfter(policy.now()))return false;
        long first = Math.min(buyerId, sellerId), second = Math.max(buyerId, sellerId);
        lock(first); if (second != first) lock(second);
        String pair = first + ":" + second;
        String month = YearMonth.from(completedAt).toString();
        String key = "fulfill:" + sourceType + ":" + sourceId + ":" + buyerId;
        if (eventRepository.lockByKey(key).isPresent()) return true;
        var existingQuota=quotaRepository.lockQuota(pair,month);
        if(existingQuota.isPresent()){
            var old=existingQuota.get();
            if(eventRepository.findRewardEvents(old.getSourceType(),old.getOrderId()).stream().anyMatch(e->!e.isReversed()))return false;
        }
        MonthQuota quota = existingQuota.orElseGet(MonthQuota::new);
        quota.setPairKey(pair); quota.setMonthKey(month); quota.setOrderId(sourceId); quota.setSourceType(sourceType); quota.setCreatedAt(policy.now());
        quotaRepository.saveAndFlush(quota);
        write(buyerId, sourceType, sourceId, null, "FULFILLMENT", "观察期结束，登记一笔正履约证据", 1, key, null, sellerId, completedAt, policy.eligibleAt(completedAt));
        if (!buyerId.equals(sellerId)) write(sellerId, sourceType, sourceId, null, "FULFILLMENT", "观察期结束，登记一笔正履约证据", 1, "fulfill:" + sourceType + ":" + sourceId + ":" + sellerId, null, buyerId, completedAt, policy.eligibleAt(completedAt));
        return true;
    }

    @Transactional
    public Long penalize(Long userId, Long caseId, int points, String reason) { return penalize("MEETUP",userId,null,caseId,points,reason); }

    @Transactional
    public Long penalize(String sourceType, Long userId, Long sourceId, Long caseId, int points, String reason) {
        requireSource(sourceType); lock(userId);
        String key = "penalty:" + sourceType + ":" + caseId;
        var existing = eventRepository.lockByKey(key);
        if (existing.isPresent()) return existing.get().getId();
        if (points <= 0) throw new BusinessException(ErrorCode.INVALID_PARAM,"处罚分值必须为正数");
        return write(userId,sourceType,sourceId,caseId,"PENALTY",reason,points,key,null).getId();
    }

    @Transactional
    public void revoke(Long eventId, String reason) {
        Long userId=eventRepository.findUserId(eventId).orElseThrow(()->new BusinessException(ErrorCode.MEETUP_NOT_FOUND,"信用记录不存在"));
        lock(userId);
        CreditEvent origin=eventRepository.lockById(eventId).orElseThrow();
        // 重试返回既有冲正结果，不产生第二条流水。
        if (origin.isReversed() || eventRepository.findByReversesEventId(eventId).isPresent()) return;
        origin.setReversed(true); eventRepository.saveAndFlush(origin);
        write(origin.getUserId(),origin.getSourceType()==null?"MEETUP":origin.getSourceType(),origin.getOrderId(),origin.getCaseId(),"REVOKE",reason,0,"revoke:"+eventId,eventId);
    }

    @Transactional
    public void revokeRewards(String sourceType, Long sourceId, String reason) {
        eventRepository.findRewardEvents(sourceType,sourceId).stream()
            .sorted(Comparator.comparing(CreditEvent::getUserId)).forEach(event -> revoke(event.getId(),reason));
    }

    @Transactional
    public boolean restoreRewards(String sourceType,Long sourceId,String reason) {
        boolean restored=false;
        for(CreditEvent event:eventRepository.findRewardEvents(sourceType,sourceId).stream().sorted(Comparator.comparing(CreditEvent::getUserId)).toList()) {
            if(!event.isReversed() || Objects.equals(event.getUserId(),event.getCounterpartyId())) continue;
            lock(event.getUserId());
            String key="restore:"+event.getId();
            if(eventRepository.lockByKey(key).isEmpty()) {
                CreditEvent restoration=write(event.getUserId(),sourceType,sourceId,event.getCaseId(),"FULFILLMENT",reason,event.getRuleDelta(),key,null,event.getCounterpartyId(),event.getTradeCompletedAt(),event.getEffectiveAt()==null?event.getCreatedAt():event.getEffectiveAt());
                restoration.setRelatedEventId(event.getId()); eventRepository.save(restoration);
            }
            restored=true;
        }
        return restored;
    }

    private CreditEvent write(Long userId, String sourceType, Long orderId, Long caseId, String type, String reason, int ruleDelta, String key, Long reversesId) {
        return write(userId,sourceType,orderId,caseId,type,reason,ruleDelta,key,reversesId,null,null,null);
    }
    private CreditEvent write(Long userId,String sourceType,Long orderId,Long caseId,String type,String reason,int ruleDelta,String key,
            Long reversesId,Long counterparty,LocalDateTime completedAt,LocalDateTime effectiveAt) {
        CreditAccount account = lock(userId);
        CreditEvent event = new CreditEvent();
        event.setUserId(userId); event.setSourceType(sourceType); event.setOrderId(orderId); event.setCaseId(caseId);
        event.setEventType(type); event.setReason(reason==null?"信用规则处理":reason.substring(0,Math.min(200,reason.length())));
        event.setRuleDelta(ruleDelta); event.setScoreBefore(account.getScore()); event.setScoreAfter(account.getScore());
        event.setRuleVersion(RULE_VERSION); event.setIdempotencyKey(key); event.setCreatedAt(policy.now()); event.setReversesEventId(reversesId);
        event.setCounterpartyId(counterparty);event.setTradeCompletedAt(completedAt);event.setEffectiveAt(effectiveAt==null?policy.now():effectiveAt);
        eventRepository.saveAndFlush(event);
        List<CreditEvent> events = eventRepository.lockUserEvents(userId);
        var projection=project(events,null);
        int score=projection.rounded();
        var previous=project(events.stream().filter(e->!Objects.equals(e.getId(),event.getId())).toList(),reversesId);
        event.setScoreBefore(previous.rounded());event.setScoreAfter(score);event.setActualDelta(score-previous.rounded());
        account.setScore(score);account.setFulfillmentPoints(projection.positiveRecords());account.setPenaltyPoints(projection.negativeRecords());account.setUpdatedAt(policy.now());
        accountRepository.save(account); eventRepository.save(event);
        userRepository.findById(userId).ifPresent(user -> { user.setCreditScore(score); userRepository.save(user); });
        if(org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization() {
                @Override public void afterCommit() { var cache=cacheManager.getCache("user"); if(cache!=null) cache.evictIfPresent(userId); }
            });
        }
        return event;
    }
    private com.campus.marketplace.service.algorithm.BayesianCredit.Score project(List<CreditEvent> events,Long includeReversed) {
        var facts=events.stream().filter(e->!"FULFILLMENT".equals(e.getEventType())||e.getCounterpartyId()==null||!Objects.equals(e.getUserId(),e.getCounterpartyId())).filter(e->(!e.isReversed()||Objects.equals(e.getId(),includeReversed)) && Set.of("FULFILLMENT","PENALTY").contains(e.getEventType()))
            .map(e->new com.campus.marketplace.service.algorithm.BayesianCredit.Evidence(
                (e.getSourceType()==null?"MEETUP":e.getSourceType())+":"+(e.getOrderId()==null?"case-"+e.getCaseId():e.getOrderId()),
                e.getCounterpartyId(),YearMonth.from(e.getTradeCompletedAt()==null?e.getCreatedAt():e.getTradeCompletedAt()).toString(),
                "FULFILLMENT".equals(e.getEventType()),e.getEffectiveAt()==null?e.getCreatedAt():e.getEffectiveAt())).toList();
        return com.campus.marketplace.service.algorithm.BayesianCredit.calculate(facts,policy.now(),policy.validatedHalfLife(),3);
    }
    private CreditAccount lock(Long userId) {
        // 先锁用户，首次建账也不会产生竞争；账户必须首次通过锁定查询加载，避免一级缓存旧分数。
        userRepository.lockById(userId);
        return accountRepository.lockByUserId(userId).orElseGet(()->{
            CreditAccount account=new CreditAccount();account.setUserId(userId);account.setScore(policy.getInitialScore());account.setFulfillmentPoints(0);account.setPenaltyPoints(0);account.setUpdatedAt(policy.now());return accountRepository.saveAndFlush(account);
        });
    }
    private void requireSource(String source) { if (!Set.of("MEETUP","ONLINE").contains(source)) throw new IllegalArgumentException("Unknown credit source"); }
}
