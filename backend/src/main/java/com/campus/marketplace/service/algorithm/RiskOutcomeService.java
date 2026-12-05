package com.campus.marketplace.service.algorithm;

import com.campus.marketplace.common.entity.RiskAssessment;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.time.LocalDateTime;
import java.util.*;

/** Derives current labels from the ledger; never overwrites the pre-trade snapshot. */
@Service @RequiredArgsConstructor
public class RiskOutcomeService {
    public static final String SOURCE="TRADE_OUTCOME_V1";
    public static final String CONTROLLED_SOURCE="CONTROLLED_TRADE_OUTCOME_V1";
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final CreditPolicy clock;
    public boolean linked(RiskAssessment a){
        try{return "TRADE_CREATED".equals(json.readTree(a.getFeaturesJson()).path("collectionSource").asText());}catch(Exception e){return false;}
    }
    public boolean automatic(RiskAssessment a){
        try{return Set.of(SOURCE,CONTROLLED_SOURCE).contains(json.readTree(a.getFeaturesJson()).path("outcomeLabel").path("source").asText());}catch(Exception e){return false;}
    }
    private List<Map<String,Object>> rows(String sql,Object... args){return jdbc.queryForList(sql,args);}
    private static long number(Map<String,Object> row,String key){return row.get(key) instanceof Number n?n.longValue():0;}
    private static boolean flag(Map<String,Object> row,String key){Object v=row.get(key);return Boolean.TRUE.equals(v)||v instanceof Number n&&n.intValue()!=0;}
    private static LocalDateTime date(Map<String,Object> row,String key){Object v=row.get(key);return v instanceof java.sql.Timestamp ts?ts.toLocalDateTime():v instanceof LocalDateTime t?t:null;}
    private static LocalDateTime latest(LocalDateTime current,LocalDateTime value){return value!=null&&(current==null||value.isAfter(current))?value:current;}
    public Optional<RiskAssessment> resolve(RiskAssessment original){return resolve(original,false);}
    public Optional<RiskAssessment> resolveControlled(RiskAssessment original){return resolve(original,true);}
    private Optional<RiskAssessment> resolve(RiskAssessment original,boolean controlled){
        try{
            var root=json.readTree(original.getFeaturesJson());String kind=root.path("tradeType").asText();long id=root.path("tradeId").asLong();
            if(!linked(original)||id<1||!Set.of("ORDER","MEETUP").contains(kind))return Optional.empty();
            if(!controlled&&"CONTROLLED_QA".equals(root.path("datasetOrigin").asText())||"CONTAMINATED_QA".equals(root.path("dataQualityStatus").asText()))return Optional.empty();
            String partition=null;
            if(controlled){
                var actors=rows("select id,qa_cohort from t_user where id in (?,?) and qa_cohort is not null",original.getSellerId(),original.getRequesterId());
                if(actors.size()!=2||!Objects.equals(actors.getFirst().get("qa_cohort"),actors.getLast().get("qa_cohort")))return Optional.empty();
                String cohort=Objects.toString(actors.getFirst().get("qa_cohort"),"");for(String p:List.of("train","validation","test"))if(cohort.endsWith("_"+p))partition=p;
                if(partition==null)return Optional.empty();
            }else if(jdbc.queryForObject("select count(*) from t_user where id in (?,?) and qa_cohort is not null",Integer.class,original.getSellerId(),original.getRequesterId())>0)return Optional.empty();
            boolean meetup=kind.equals("MEETUP");String ledgerKind=meetup?"MEETUP":"ONLINE";String table=meetup?"t_meetup_reservation":"t_order";
            var trades=rows("select id,goods_id,buyer_id,seller_id,status,created_at,completed_at"+(meetup?"":",order_no,payment_time,payment_transaction_id")+" from "+table+" where id=?",id);
            if(trades.size()!=1)return Optional.empty();var t=trades.getFirst();
            if(!Objects.equals(original.getGoodsId(),number(t,"goods_id"))||!Objects.equals(original.getSellerId(),number(t,"seller_id"))||!Objects.equals(original.getRequesterId(),number(t,"buyer_id"))||Objects.equals(original.getSellerId(),original.getRequesterId())||original.getObservedAt()==null||date(t,"created_at")==null||original.getObservedAt().isAfter(date(t,"created_at")))return Optional.empty();
            var decisions=meetup?rows("select id,status,decision,appeal_status,penalty_type,penalty_event_id,updated_at from t_meetup_case where reservation_id=?",id):rows("select id,status,penalty_event_id,penalty_overturned,updated_at from t_dispute where order_id=?",id);
            LocalDateTime changed=null;boolean sellerBreach=false;
            for(var d:decisions){
                String state=Objects.toString(d.get("status"),"");
                if(meetup?Set.of("PENDING","PROCESSING","ESCALATED").contains(state)||"PENDING".equals(d.get("appeal_status")):!Set.of("COMPLETED","CLOSED").contains(state))return Optional.empty();
                changed=latest(changed,date(d,"updated_at"));
                if(!meetup){
                    var appeals=rows("select status,reviewed_at from t_appeal where target_type='DISPUTE_DECISION' and target_id=?",number(d,"id"));
                    for(var a:appeals){if(Set.of("PENDING","REVIEWING").contains(Objects.toString(a.get("status"),"")))return Optional.empty();changed=latest(changed,date(a,"reviewed_at"));}
                }
                boolean upheld=meetup?"UPHELD".equals(d.get("decision"))&&!"OVERTURNED".equals(d.get("appeal_status"))&&Set.of("NO_SHOW","MISMATCH").contains(Objects.toString(d.get("penalty_type"),"")):!flag(d,"penalty_overturned");
                if(upheld&&number(d,"penalty_event_id")>0){
                    var events=rows("select user_id,reversed,event_type,source_type,order_id from t_credit_event where id=?",number(d,"penalty_event_id"));
                    sellerBreach|=events.stream().anyMatch(e->number(e,"user_id")==original.getSellerId()&&!flag(e,"reversed")&&"PENALTY".equals(e.get("event_type"))&&ledgerKind.equals(e.get("source_type"))&&number(e,"order_id")==id);
                }
            }
            LocalDateTime available;int label;
            if(sellerBreach){if(changed==null)return Optional.empty();available=controlled?changed:changed.plusDays(7);label=1;}
            else{
                if(!Set.of("COMPLETED","REVIEWED").contains(Objects.toString(t.get("status"),"")))return Optional.empty();
                if(!meetup){
                    if(t.get("payment_time")==null||Objects.toString(t.get("payment_transaction_id"),"").isBlank())return Optional.empty();
                    var refunds=rows("select status from t_refund_request where order_no=?",t.get("order_no"));
                    if(refunds.stream().anyMatch(r->!Set.of("REJECTED","CANCELLED").contains(Objects.toString(r.get("status"),""))))return Optional.empty();
                }
                var settlements=rows("select status,eligible_at from t_credit_settlement where source_type=? and source_id=?",ledgerKind,id);
                if(settlements.size()!=1||!(controlled?Set.of("REWARDED","MONTHLY_LIMIT","PENDING"):Set.of("REWARDED","MONTHLY_LIMIT")).contains(Objects.toString(settlements.getFirst().get("status"),"")))return Optional.empty();
                var completed=date(t,"completed_at");available=date(settlements.getFirst(),"eligible_at");
                if(completed==null||completed.isBefore(date(t,"created_at"))||available==null)return Optional.empty();available=controlled?completed:latest(available,completed.plusDays(7));available=latest(available,changed);label=0;
            }
            if(available.isAfter(clock.now()))return Optional.empty();
            RiskAssessment result=new RiskAssessment();BeanUtils.copyProperties(original,result);
            var envelope=(com.fasterxml.jackson.databind.node.ObjectNode)root.deepCopy();if(controlled){envelope.put("datasetOrigin","CONTROLLED_QA");envelope.put("controlledPartition",partition);}
            envelope.putObject("outcomeLabel").put("source",controlled?CONTROLLED_SOURCE:SOURCE).put("tradeType",kind).put("tradeId",id);
            result.setFeaturesJson(json.writeValueAsString(envelope));result.setReviewLabel(label);result.setReviewerId(null);result.setReviewedAt(available);
            result.setReviewReason(controlled?(label==1?"受控责任场景已结案，仅用于测试模型；申诉待处理时撤回标签":"受控双方已确认交付，仅用于测试模型；信誉仍按七天观察期结算"):label==1?"卖家责任违约裁决有效，申诉已结且裁决观察期结束":"真实交易完成且履约观察期结束，无待处理争议或有效卖家责任处罚");
            return Optional.of(result);
        }catch(com.fasterxml.jackson.core.JsonProcessingException e){return Optional.empty();}
    }
}
