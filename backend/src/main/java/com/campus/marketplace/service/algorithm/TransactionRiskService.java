package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.repository.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
@Service @RequiredArgsConstructor
public class TransactionRiskService {
    private final RiskFeatureService features;
    private final RiskModelService models;
    private final RiskAssessmentRepository assessments;
    private final ObjectMapper json;
    public Map<String,Object> preview(Long goodsId,Long viewer){return explain(features.capture(goodsId,viewer));}
    public Map<String,Object> explain(RiskFeatureService.Snapshot snapshot){
        boolean controlled="CONTROLLED_QA".equals(snapshot.datasetOrigin());
        double[] x=snapshot.vector();var trained=(controlled?models.activeControlled():models.active()).filter(m->RiskRules.FEATURES.equals(m.featureSchema()));
        int profile=trained.map(RiskModelService.Trained::ruleProfile).orElse(0);
        var rule=RiskRules.score(x,profile);Double anomaly=trained.map(m->IsolationForest.score(m.forest(),x)).orElse(null);
        double lambda=trained.map(RiskModelService.Trained::lambda).orElse(1.0);
        double risk=anomaly==null?rule.score():lambda*rule.score()+(1-lambda)*anomaly;
        double threshold=trained.map(RiskModelService.Trained::threshold).orElse(.65);
        String level=risk>=threshold?"HIGH":risk>=threshold*.6?"MEDIUM":"LOW";
        Double creditEvidence=snapshot.features().get("creditEvidence");
        boolean insufficient=creditEvidence==null||!Double.isFinite(creditEvidence)||creditEvidence<3||rule.missing().size()>2;
        if(level.equals("LOW")&&insufficient)level="INSUFFICIENT_DATA";
        Map<String,Object> result=new LinkedHashMap<>();
        result.put("goodsId",snapshot.goodsId());result.put("observedAt",snapshot.observedAt());result.put("mode",trained.isPresent()?controlled?"CONTROLLED_FUSION":"VALIDATED_FUSION":"RULE_ONLY");
        if(controlled)result.put("scope","CONTROLLED_QA");
        result.put("riskLevel",level);result.put("riskScore",risk);result.put("ruleScore",rule.score());result.put("anomalyScore",anomaly);
        result.put("lambda",lambda);result.put("threshold",threshold);result.put("ruleHits",rule.hits());result.put("missingFeatures",rule.missing());
        Object linkEvidence=snapshot.support().get("linkRisk");
        boolean linkSignal=linkEvidence instanceof Map<?,?> links&&Boolean.TRUE.equals(links.get("flagged"));
        boolean signals=level.equals("HIGH")||level.equals("MEDIUM")||!rule.hits().isEmpty()||linkSignal;
        result.put("assessmentStatus",signals?"REVIEW_SIGNALS":insufficient?"VERIFY_DETAILS":"NO_RULE_ALERT");
        result.put("assessmentSummary",signals?"已有记录出现需核对的交易信号，请逐项核实；信誉仍按实际履约和裁决计分。":insufficient?"履约记录较少，请核对商品、卖家身份与交付约定，交易完成后会按真实记录更新信誉。":"已核对现有履约记录，当前未触发风险规则。");
        var nextActions=new ArrayList<>(List.of("核对商品实物、成色与约定的交付方式","保留站内沟通和交付凭证"));
        if(rule.missing().contains("priceDeviation"))nextActions.add(0,"同类成交参考不足，请结合成色对照商品价格");
        if(signals)nextActions.add(0,"逐项核对下方已记录的风险信号");
        if(linkSignal)nextActions.add(0,"商品含需核对的站外链接，请留在站内沟通与付款");
        result.put("nextActions",List.copyOf(nextActions));
        result.put("linkRisk",snapshot.support().get("linkRisk"));
        result.put("features",snapshot.features());result.put("support",snapshot.support());result.put("insufficientEvidence",insufficient);
        result.put("calibration",trained.isPresent()?controlled?"受控账号组验证，未作为真实用户独立效果":"权重、融合参数与阈值来自时间划分验证":"初始规则尚未校准；样本不足时禁用孤立森林与融合");
        List<Map<String,Object>> deviations=new ArrayList<>();
        if(trained.isPresent()){
            double[] baseline=trained.get().forest().medians();
            for(int i=0;i<x.length;i++)if(Double.isFinite(x[i])){
                Map<String,Object> item=new LinkedHashMap<>();
                item.put("feature",RiskRules.FEATURES.get(i));item.put("value",x[i]);item.put("trainingMedian",baseline[i]);
                item.put("relativeDeviation",Math.abs(x[i]-baseline[i])/Math.max(1,Math.abs(baseline[i])));deviations.add(item);
            }
            deviations.sort((a,b)->Double.compare((Double)b.get("relativeDeviation"),(Double)a.get("relativeDeviation")));
        }
        result.put("featureDeviations",deviations.stream().limit(3).toList());
        result.put("deviationNote","相对训练集中位数的描述性偏离，不是因果归因；未训练时不生成参考值");
        result.put("notice","预警仅供核验和人工复核，不直接扣分，也不保证交易安全");
        return result;
    }
    @Transactional public Map<String,Object> assess(Long goodsId,Long viewer){
        return record(features.capture(goodsId,viewer),viewer,"USER_REQUEST");
    }
    @Transactional public Map<String,Object> assessForTrade(Long goodsId,Long viewer){
        return record(features.capture(goodsId,viewer),viewer,"TRADE_CREATED");
    }
    @Transactional public void linkTrade(Long assessmentId,String kind,Long tradeId){
        var row=assessments.findById(assessmentId).orElseThrow();
        try{var root=(com.fasterxml.jackson.databind.node.ObjectNode)json.readTree(row.getFeaturesJson());root.put("tradeType",kind);root.put("tradeId",tradeId);row.setFeaturesJson(json.writeValueAsString(root));assessments.save(row);}
        catch(Exception e){throw new IllegalStateException("交易与风险快照关联失败",e);}
    }
    private Map<String,Object> record(RiskFeatureService.Snapshot snapshot,Long viewer,String source){
        var result=explain(snapshot);
        try{
            RiskAssessment row=new RiskAssessment();row.setGoodsId(snapshot.goodsId());row.setSellerId(snapshot.sellerId());row.setRequesterId(viewer);row.setObservedAt(snapshot.observedAt());
            var envelope=(com.fasterxml.jackson.databind.node.ObjectNode)json.valueToTree(snapshot);envelope.put("collectionSource",source);
            row.setFeaturesJson(json.writeValueAsString(envelope));row.setResultJson(json.writeValueAsString(result));assessments.save(row);
            result.put("assessmentId",row.getId());return result;
        }catch(Exception e){throw new IllegalStateException("风险核验记录保存失败",e);}
    }
}
