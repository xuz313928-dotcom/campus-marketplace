package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;
@Service @RequiredArgsConstructor @Transactional(readOnly=true)
public class BayesianCreditService {
    private final CreditEventRepository events;
    private final CreditSettlementRepository settlements;
    private final TradeCompletionGuard guard;
    private final OrderRepository orders;
    private final CreditPolicy policy;
    private final AlgorithmProperties properties;
    private final UserRepository users;
    public double minimumEvidence(){return properties.validatedMinimumEvidence();}
    public BayesianCredit.Score score(Long userId){return score(userId,policy.validatedHalfLife());}
    public BayesianCredit.Score score(Long userId,int halfLife){
        return BayesianCredit.calculate(evidence(userId),policy.now(),halfLife,minimumEvidence());
    }
    public List<BayesianCredit.Evidence> evidence(Long userId){
        LocalDateTime now=policy.now();Set<Long> controlled=users.controlledAccountIds();boolean qaSubject=controlled.contains(userId);
        List<CreditEvent> history=events.findByUserIdOrderByIdAsc(userId);
        Map<Long,CreditEvent> byId=new HashMap<>();history.forEach(e->byId.put(e.getId(),e));
        List<BayesianCredit.Evidence> out=new ArrayList<>();
        for(CreditEvent e:history){
            if(!qaSubject&&e.getCounterpartyId()!=null&&controlled.contains(e.getCounterpartyId()))continue;
            if(e.isReversed()||!"PENALTY".equals(e.getEventType())||e.getCaseId()==null)continue;
            String key=source(e)+":"+(e.getOrderId()==null?"case-"+e.getCaseId():e.getOrderId());
            out.add(new BayesianCredit.Evidence(key,null,null,false,e.getCreatedAt()));
        }
        Map<String,CreditEvent> active=new HashMap<>();
        for(CreditEvent e:history)if(!e.isReversed()&&"FULFILLMENT".equals(e.getEventType()))
            active.putIfAbsent(source(e)+":"+e.getOrderId(),e);
        for(CreditSettlement s:settlements.findForUser(userId)){
            if(!CreditPolicy.allowsFulfillment(s.getBuyerId(),s.getSellerId())
                    || !Objects.equals(userId,s.getBuyerId())&&!Objects.equals(userId,s.getSellerId()))continue;
            if(!qaSubject&&(controlled.contains(s.getBuyerId())||controlled.contains(s.getSellerId())))continue;
            String key=s.getSourceType()+":"+s.getSourceId();
            if(s.getEligibleAt()==null||s.getEligibleAt().isAfter(now)||s.getCompletedAt()==null)continue;
            // 未结算/已撤销不会凭空生效；旧月额度记录可以在首笔失效后重新参与排序。
            if(!active.containsKey(key)&&!"MONTHLY_LIMIT".equals(s.getStatus()))continue;
            boolean valid;
            if("MEETUP".equals(s.getSourceType()))valid=!guard.meetupBlocked(s.getSourceId())&&!guard.meetupAdverse(s.getSourceId());
            else valid=orders.findById(s.getSourceId()).map(o->!guard.onlineBlocked(o)&&!guard.onlineAdverse(o)).orElse(false);
            if(!valid)continue;
            Long other=Objects.equals(userId,s.getBuyerId())?s.getSellerId():s.getBuyerId();
            out.add(new BayesianCredit.Evidence(key,other,YearMonth.from(s.getCompletedAt()).toString(),true,s.getEligibleAt()));
        }
        return out;
    }
    private static String source(CreditEvent e){return e.getSourceType()==null?"MEETUP":e.getSourceType();}
}
