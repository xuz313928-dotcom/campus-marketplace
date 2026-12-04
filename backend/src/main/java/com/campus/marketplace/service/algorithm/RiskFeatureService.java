package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;
@Service @RequiredArgsConstructor @Transactional(readOnly=true)
public class RiskFeatureService {
    private final EntityManager em;
    private final GoodsRepository goods;
    private final UserRepository users;
    private final CreditEventRepository events;
    private final BayesianCreditService credit;
    private final CreditPolicy clock;
    public record Snapshot(Long goodsId,Long sellerId,LocalDateTime observedAt,Map<String,Double> features,
                           Map<String,Object> support,Map<String,Double> creditCandidates) {
        @com.fasterxml.jackson.annotation.JsonProperty("featureSchemaVersion") public String featureSchemaVersion(){return "RISK_FEATURES_V1";}
        @com.fasterxml.jackson.annotation.JsonProperty("datasetOrigin") public String datasetOrigin(){return Objects.toString(support.get("datasetOrigin"),"CAMPUS_REVIEW");}
        public double[] vector(){return RiskRules.FEATURES.stream().mapToDouble(k->features.get(k)==null?Double.NaN:features.get(k)).toArray();}
    }
    public Goods visibleGoods(Long id,Long viewer){
        Goods g=goods.findById(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"商品不存在"));
        User u=users.findById(viewer).orElseThrow(()->new BusinessException(ErrorCode.USER_NOT_FOUND));
        if(!Objects.equals(g.getSellerId(),viewer) && (g.getStatus()!=GoodsStatus.APPROVED || !Objects.equals(g.getCampusId(),u.getCampusId())))
            throw new BusinessException(ErrorCode.FORBIDDEN,"无权查询该商品");
        return g;
    }
    public Snapshot capture(Long goodsId,Long viewer){var snapshot=captureVisible(visibleGoods(goodsId,viewer));if(users.controlledAccountIds().contains(viewer))snapshot.support().put("datasetOrigin","CONTROLLED_QA");return snapshot;}
    public Snapshot captureVisible(Goods g){
        Long uid=g.getSellerId();Set<Long> controlled=users.controlledAccountIds();boolean qaSubject=controlled.contains(uid);String origin=qaSubject?"":" and not exists(select q.id from User q where q.qaCohort is not null and (q.id=o.buyerId or q.id=o.sellerId))";LocalDateTime now=clock.now(),start=now.minusDays(30);
        List<Object[]> rows=new ArrayList<>();
        List<Object[]> online=em.createQuery("select o.id,o.buyerId,o.sellerId,o.createdAt,o.completedAt,o.status from Order o "
            +"where (o.buyerId=:uid or o.sellerId=:uid) and o.createdAt<=:now and (o.createdAt>=:start or o.completedAt>=:start)"+origin,Object[].class)
            .setParameter("uid",uid).setParameter("now",now).setParameter("start",start).getResultList();
        List<Object[]> offline=em.createQuery("select m.id,m.buyerId,m.sellerId,m.createdAt,m.completedAt,m.status from MeetupReservation m "
            +"where (m.buyerId=:uid or m.sellerId=:uid) and m.createdAt<=:now and (m.createdAt>=:start or m.completedAt>=:start)"+origin.replace("o.buyerId","m.buyerId").replace("o.sellerId","m.sellerId"),Object[].class)
            .setParameter("uid",uid).setParameter("now",now).setParameter("start",start).getResultList();
        long created=0,cancelled=0,orders24=0,completed=0;Map<Long,Integer> counterparties=new HashMap<>();Set<String> closed=new HashSet<>();
        for(String source:List.of("ONLINE","MEETUP")){
            for(Object[] row:source.equals("ONLINE")?online:offline){
                LocalDateTime made=(LocalDateTime)row[3],done=(LocalDateTime)row[4];String status=String.valueOf(row[5]);
                if(!made.isBefore(start)){created++;if(status.equals("CANCELLED")||status.equals("CANCELED"))cancelled++;}
                if(Objects.equals(row[1],uid)&&!made.isBefore(now.minusHours(24)))orders24++;
                if(done!=null&&!done.isBefore(start)&&!done.isAfter(now)&&Set.of("COMPLETED","REVIEWED").contains(status)){
                    completed++;closed.add(source+":"+row[0]);Long other=(Long)(Objects.equals(row[1],uid)?row[2]:row[1]);counterparties.merge(other,1,Integer::sum);
                }
            }
        }
        Set<String> breaches=new HashSet<>();
        for(CreditEvent e:events.findByUserIdOrderByIdAsc(uid)){
            if((qaSubject||e.getCounterpartyId()==null||!controlled.contains(e.getCounterpartyId()))&&!e.isReversed()&&"PENALTY".equals(e.getEventType())&&e.getCreatedAt()!=null&&!e.getCreatedAt().isBefore(start)
                &&!e.getCreatedAt().isAfter(now)&&e.getCaseId()!=null){
                String key=(e.getSourceType()==null?"MEETUP":e.getSourceType())+":"+(e.getOrderId()==null?"case-"+e.getCaseId():e.getOrderId());
                breaches.add(key);closed.add(key);
            }
        }
        List<Double> prices=new ArrayList<>();
        if(g.getCategoryId()!=null&&g.getCondition()!=null&&!g.getCondition().isBlank()){
            for(Number n:em.createQuery("select o.actualAmount from Order o join o.goods g where g.categoryId=:cat and g.condition=:condition "
                +"and o.completedAt>=:start and o.completedAt<:now and o.status in ('COMPLETED','REVIEWED') and o.goodsId<>:goods and not exists(select q.id from User q where q.qaCohort is not null and (q.id=o.buyerId or q.id=o.sellerId))",Number.class)
                .setParameter("cat",g.getCategoryId()).setParameter("condition",g.getCondition()).setParameter("start",now.minusDays(90))
                .setParameter("now",now).setParameter("goods",g.getId()).getResultList())if(n!=null&&n.doubleValue()>0)prices.add(n.doubleValue());
            for(Number n:em.createQuery("select m.price from MeetupReservation m, Goods g where m.goodsId=g.id and g.categoryId=:cat "
                +"and g.condition=:condition and m.completedAt>=:start and m.completedAt<:now and m.status='COMPLETED' and m.goodsId<>:goods and not exists(select q.id from User q where q.qaCohort is not null and (q.id=m.buyerId or q.id=m.sellerId))",Number.class)
                .setParameter("cat",g.getCategoryId()).setParameter("condition",g.getCondition()).setParameter("start",now.minusDays(90))
                .setParameter("now",now).setParameter("goods",g.getId()).getResultList())if(n!=null&&n.doubleValue()>0)prices.add(n.doubleValue());
        }
        prices.sort(Double::compare);Double median=prices.size()<3?null:prices.size()%2==1?prices.get(prices.size()/2)
            :(prices.get(prices.size()/2-1)+prices.get(prices.size()/2))/2;
        var score=credit.score(uid);Map<String,Double> f=new LinkedHashMap<>();
        f.put("cancelRate30d",created==0?null:(double)cancelled/created);
        f.put("breachRate30d",closed.isEmpty()?null:(double)breaches.size()/closed.size());
        f.put("counterpartyConcentration30d",completed==0?null:(double)counterparties.values().stream().mapToInt(x->x).max().orElse(0)/completed);
        f.put("orders24h",(double)orders24);
        f.put("priceDeviation",median==null||g.getPrice()==null?null:Math.abs(g.getPrice().doubleValue()-median)/median);
        f.put("creditProbability",score.probability());f.put("creditEvidence",score.evidenceAmount());
        Map<String,Object> support=new LinkedHashMap<>();
        support.put("datasetOrigin",qaSubject?"CONTROLLED_QA":"CAMPUS_REVIEW");
        support.put("featureWindowEndedAt",now);
        support.put("created30d",created);support.put("cancelled30d",cancelled);support.put("closed30d",closed.size());
        support.put("responsibleBreaches30d",breaches.size());support.put("completed30d",completed);
        support.put("historicalPriceSamples",prices.size());support.put("historicalMedianPrice",median);
        support.put("priceWindowDays",90);support.put("credit",score);
        support.put("cancelDefinition","取消率仅为异常核验信号，不能推定取消方责任");
        Map<String,Double> candidates=new LinkedHashMap<>();
        for(int half:List.of(30,60,90))candidates.put(String.valueOf(half),credit.score(uid,half).probability());
        double penaltyPoints=events.findByUserIdOrderByIdAsc(uid).stream().filter(e->(qaSubject||e.getCounterpartyId()==null||!controlled.contains(e.getCounterpartyId()))&&!e.isReversed()&&"PENALTY".equals(e.getEventType()))
            .mapToInt(CreditEvent::getRuleDelta).sum();
        candidates.put("fixed",Math.max(0,Math.min(100,80+Math.min(20,score.positiveRecords())-penaltyPoints))/100.0);
        candidates.put("noDecay",(1.0+score.positiveRecords())/(2+score.positiveRecords()+score.negativeRecords()));
        // 决策时间记录于采集完成之后，任何采集时可见信息均早于本次快照。
        support.put("linkRisk",UrlRiskSupport.assess(g.getTitle(),g.getDescription()));
        return new Snapshot(g.getId(),uid,clock.now(),f,support,candidates);
    }
}
