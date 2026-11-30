package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
@Service @RequiredArgsConstructor
public class RiskModelService {
    private final RiskModelRepository models;
    private final RiskAssessmentRepository assessments;
    private final AlgorithmProperties properties;
    private final CreditPolicy clock;
    private final ObjectMapper json;
    public record Trained(IsolationForest.Model forest,double lambda,double threshold,int ruleProfile,List<String> featureSchema) {}
    public Optional<Trained> active(){
        return models.findFirstByOrderByIdDesc().flatMap(m->{try{return Optional.of(json.readValue(m.getModelJson(),Trained.class));}
            catch(Exception ex){return Optional.empty();}});
    }
    public Map<String,Object> status(){
        Map<String,Object> status=new LinkedHashMap<>();
        status.put("mode",active().isPresent()?"VALIDATED_FUSION":"RULE_ONLY");
        status.put("labelledSnapshots",assessments.labelled().size());
        status.put("minimumTrainingSamples",properties.getMinimumTrainingSamples());
        status.put("halfLifeDays",clock.validatedHalfLife());
        status.put("halfLifeCalibration","信用半衰期仍为候选，须由独立履约标签验证，风险标签不能替代履约结果");
        models.findFirstByOrderByIdDesc().ifPresent(m->{status.put("modelId",m.getId());status.put("trainedAt",m.getTrainedAt());
            try{status.put("report",json.readValue(m.getReportJson(),Map.class));}catch(Exception ignored){}});
        return status;
    }
    @Transactional public Map<String,Object> train(){
        // 每件商品只保留最早的独立复核快照，重复浏览不能充当独立样本。
        Map<Long,RiskAssessment> unique=new LinkedHashMap<>();
        for(RiskAssessment a:assessments.labelled())if(a.getReviewerId()!=null
            &&!a.getReviewerId().equals(a.getSellerId())&&!a.getReviewerId().equals(a.getRequesterId())
            &&a.getObservedAt()!=null&&a.getReviewedAt()!=null&&!a.getReviewedAt().isBefore(a.getObservedAt()))unique.putIfAbsent(a.getGoodsId(),a);
        List<RiskAssessment> rows=new ArrayList<>(unique.values());
        if(rows.size()<Math.max(120,properties.getMinimumTrainingSamples()))return unavailable(rows.size(),"真实独立复核样本不足，继续仅规则模式，不生成训练结果");
        int trainEnd=(int)(rows.size()*.6),validationEnd=(int)(rows.size()*.8);
        List<RiskAssessment> train=rows.subList(0,trainEnd),valid=rows.subList(trainEnd,validationEnd),test=rows.subList(validationEnd,rows.size());
        if(!train.getLast().getObservedAt().isBefore(valid.getFirst().getObservedAt())
            ||!valid.getLast().getObservedAt().isBefore(test.getFirst().getObservedAt()))
            return unavailable(rows.size(),"相同时间的决策快照不能跨时间分区，请补充独立时段样本");
        if(valid.stream().anyMatch(a->!a.getReviewedAt().isBefore(test.getFirst().getObservedAt())))
            return unavailable(rows.size(),"验证标签在测试决策之后才可用，不能用于回放调参");
        if(valid.stream().map(RiskAssessment::getReviewLabel).distinct().count()<2||test.stream().map(RiskAssessment::getReviewLabel).distinct().count()<2)
            return unavailable(rows.size(),"验证集和测试集必须同时包含正常与已复核风险标签");
        var forest=IsolationForest.fit(train.stream().map(this::vector).toList(),Math.max(16,Math.min(256,properties.getForestTrees())),
            Math.max(16,Math.min(256,properties.getForestSampleSize())),20261022L);
        Trained best=null;AlgorithmMetrics.Classification bestMetrics=null;
        for(int profile=0;profile<2;profile++)for(double lambda:new double[]{0,.25,.5,.75,1})for(double threshold:new double[]{.35,.45,.55,.65,.75}){
            Trained candidate=new Trained(forest,lambda,threshold,profile,RiskRules.FEATURES);
            var metrics=evaluate(valid,candidate,"FUSION");
            if(bestMetrics==null||metrics.f1()>bestMetrics.f1()||metrics.f1()==bestMetrics.f1()&&metrics.falsePositiveRate()<bestMetrics.falsePositiveRate()){
                best=candidate;bestMetrics=metrics;
            }
        }
        Map<String,Object> report=new LinkedHashMap<>();
        report.put("dataset","真实业务快照及独立人工复核标签；不包含场景合成样本");
        report.put("trainSize",train.size());report.put("validationSize",valid.size());report.put("testSize",test.size());
        report.put("validationStart",valid.getFirst().getObservedAt());report.put("testStart",test.getFirst().getObservedAt());
        report.put("featureSchema",RiskRules.FEATURES);report.put("lambda",best.lambda());report.put("threshold",best.threshold());report.put("ruleProfile",best.ruleProfile());
        report.put("validation",bestMetrics);report.put("testFusion",evaluate(test,best,"FUSION"));
        report.put("testRuleOnly",evaluate(test,best,"RULE"));report.put("testForestOnly",evaluate(test,best,"FOREST"));
        report.put("creditBrier","未计算：需独立履约结果标签与预测快照，不能用风险标签冒充");
        try{
            RiskModel row=new RiskModel();row.setTrainedAt(clock.now());row.setModelJson(json.writeValueAsString(best));
            row.setReportJson(json.writeValueAsString(report));models.save(row);
        }catch(Exception e){throw new IllegalStateException("算法模型保存失败",e);}
        return Map.of("available",true,"report",report);
    }
    private Map<String,Object> unavailable(int n,String reason){return Map.of("available",false,"samples",n,"reason",reason,"mode","RULE_ONLY");}
    private double[] vector(RiskAssessment row){
        try{
            var tree=json.readTree(row.getFeaturesJson());var f=tree.get("features");double[] vector=new double[RiskRules.FEATURES.size()];
            for(int i=0;i<vector.length;i++){var value=f.get(RiskRules.FEATURES.get(i));vector[i]=value==null||value.isNull()?Double.NaN:value.asDouble();}
            return vector;
        }catch(Exception e){throw new IllegalStateException("历史特征版本不兼容，不能训练",e);}
    }
    private AlgorithmMetrics.Classification evaluate(List<RiskAssessment> rows,Trained model,String mode){
        int[] labels=rows.stream().mapToInt(RiskAssessment::getReviewLabel).toArray();double[] scores=new double[rows.size()];
        for(int i=0;i<scores.length;i++){double[] x=vector(rows.get(i));double r=RiskRules.score(x,model.ruleProfile()).score(),a=IsolationForest.score(model.forest(),x);
            scores[i]=mode.equals("RULE")?r:mode.equals("FOREST")?a:model.lambda()*r+(1-model.lambda())*a;}
        return AlgorithmMetrics.classification(labels,scores,model.threshold());
    }
}
