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
        return models.findFirstByOrderByIdDesc().flatMap(m->{try{return Optional.of(json.readValue(m.getModelJson(),Trained.class)).filter(t->RiskRules.FEATURES.equals(t.featureSchema())&&t.forest()!=null&&t.forest().sampleSize()>1&&t.forest().medians()!=null&&t.forest().medians().length==RiskRules.FEATURES.size()&&t.forest().trees()!=null&&!t.forest().trees().isEmpty());}
            catch(Exception ex){return Optional.empty();}});
    }
    public record ReviewDataset(List<RiskAssessment> rows,int rawLabelled,Map<String,Integer> excluded) {
        public Map<String,Object> filtering(){return Map.of("rawLabelled",rawLabelled,"eligibleUnique",rows.size(),"excluded",excluded);}
    }
    @Transactional(readOnly=true) public ReviewDataset reviewedDataset(){
        List<RiskAssessment> source=new ArrayList<>(assessments.labelled());
        source.sort(Comparator.comparing(RiskAssessment::getObservedAt,Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(RiskAssessment::getId,Comparator.nullsLast(Comparator.naturalOrder())));
        Map<String,Integer> excluded=new LinkedHashMap<>();
        for(String key:List.of("invalidIdentity","dependentReviewer","invalidLabel","invalidTime","incompatibleFeatures","invalidReviewReason","duplicateGoods"))excluded.put(key,0);
        Map<Long,RiskAssessment> unique=new LinkedHashMap<>();var now=clock.now();
        for(var a:source){
            String reason=null;
            if(controlledTest(a))reason="testData";
            else if(a.getGoodsId()==null||a.getGoodsId()<1||a.getSellerId()==null||a.getSellerId()<1||a.getRequesterId()==null||a.getRequesterId()<1||a.getReviewerId()==null||a.getReviewerId()<1)reason="invalidIdentity";
            else if(a.getReviewerId().equals(a.getSellerId())||a.getReviewerId().equals(a.getRequesterId()))reason="dependentReviewer";
            else if(a.getReviewLabel()==null||!Set.of(0,1).contains(a.getReviewLabel()))reason="invalidLabel";
            else if(a.getObservedAt()==null||a.getReviewedAt()==null||a.getReviewedAt().isBefore(a.getObservedAt())||a.getReviewedAt().isAfter(now))reason="invalidTime";
            else if(!compatibleFeatures(a))reason="incompatibleFeatures";
            else if(a.getReviewReason()==null||a.getReviewReason().trim().length()<10||a.getReviewReason().trim().length()>500)reason="invalidReviewReason";
            else if(unique.containsKey(a.getGoodsId()))reason="duplicateGoods";
            if(reason==null)unique.put(a.getGoodsId(),a);else excluded.merge(reason,1,Integer::sum);
        }
        return new ReviewDataset(List.copyOf(unique.values()),source.size(),Collections.unmodifiableMap(excluded));
    }
    public boolean controlledTest(RiskAssessment a){
        try{return "CONTROLLED_QA".equals(json.readTree(a.getFeaturesJson()).path("datasetOrigin").asText());}
        catch(Exception ex){return false;}
    }
    public boolean compatibleFeatures(RiskAssessment a){
        try{
            var root=json.readTree(a.getFeaturesJson());var f=root.get("features");
            if(!"RISK_FEATURES_V1".equals(root.path("featureSchemaVersion").asText()))return false;
            if(f==null||!f.isObject()||f.size()!=RiskRules.FEATURES.size())return false;
            for(String key:RiskRules.FEATURES){var value=f.get(key);if(value==null||!value.isNull()&&(!value.isNumber()||!Double.isFinite(value.asDouble())))return false;}
            return true;
        }catch(Exception ex){return false;}
    }
    private int minimumTrainingSamples(){return Math.max(120,properties.getMinimumTrainingSamples());}
    private Map<String,Object> readiness(ReviewDataset dataset){
        var rows=dataset.rows();String code="READY",reason="独立样本与时间划分已满足训练条件";
        if(rows.size()<minimumTrainingSamples()){code="INSUFFICIENT_LABELS";reason="真实独立复核样本不足，至少需要"+minimumTrainingSamples()+"件不同商品的有效独立标签";}
        else{
            int a=(int)(rows.size()*.6),b=(int)(rows.size()*.8);var train=rows.subList(0,a);var valid=rows.subList(a,b);var test=rows.subList(b,rows.size());
            if(!train.getLast().getObservedAt().isBefore(valid.getFirst().getObservedAt())||!valid.getLast().getObservedAt().isBefore(test.getFirst().getObservedAt())){
                code="TEMPORAL_OVERLAP";reason="相同时间的决策快照不能跨时间分区，请补充独立时段样本";
            }else if(valid.stream().anyMatch(r->!r.getReviewedAt().isBefore(test.getFirst().getObservedAt()))){
                code="LATE_VALIDATION_LABELS";reason="验证标签在测试决策之后才可用，不能用于回放调参";
            }else if(valid.stream().map(RiskAssessment::getReviewLabel).distinct().count()<2||test.stream().map(RiskAssessment::getReviewLabel).distinct().count()<2){
                code="MISSING_CLASSES";reason="验证集和测试集必须同时包含正常与已复核风险标签";
            }
        }
        return Map.of("available","READY".equals(code),"samples",rows.size(),"minimumTrainingSamples",minimumTrainingSamples(),"code",code,"reason",reason);
    }
    public Map<String,Object> status(){
        var dataset=reviewedDataset();Map<String,Object> status=new LinkedHashMap<>();boolean ready=active().isPresent();
        status.put("mode",ready?"VALIDATED_FUSION":"RULE_ONLY");status.put("modelReady",ready);
        status.put("labelledSnapshots",dataset.rawLabelled());status.put("trainableSamples",dataset.rows().size());
        status.put("assessmentCount",assessments.count());status.put("pendingSnapshots",assessments.countByReviewLabelIsNull());status.put("reviewedSnapshots",assessments.countByReviewLabelIsNotNull());
        status.put("sampleFiltering",dataset.filtering());status.put("trainingReadiness",readiness(dataset));
        status.put("minimumTrainingSamples",minimumTrainingSamples());
        status.put("halfLifeDays",clock.validatedHalfLife());
        status.put("halfLifeCalibration","信用半衰期仍为候选，须由独立履约标签验证，风险标签不能替代履约结果");
        models.findFirstByOrderByIdDesc().ifPresent(m->{status.put("modelId",m.getId());status.put("trainedAt",m.getTrainedAt());
            try{status.put("report",json.readValue(m.getReportJson(),Map.class));}catch(Exception ignored){}});
        return status;
    }
    @Transactional public Map<String,Object> train(){
        var dataset=reviewedDataset();var readiness=readiness(dataset);
        if(!Boolean.TRUE.equals(readiness.get("available"))){var result=new LinkedHashMap<>(readiness);result.put("mode",active().isPresent()?"VALIDATED_FUSION":"RULE_ONLY");result.put("sampleFiltering",dataset.filtering());return result;}
        var rows=dataset.rows();int trainEnd=(int)(rows.size()*.6),validationEnd=(int)(rows.size()*.8);
        List<RiskAssessment> train=rows.subList(0,trainEnd),valid=rows.subList(trainEnd,validationEnd),test=rows.subList(validationEnd,rows.size());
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
        return Map.of("available",true,"report",report,"sampleFiltering",dataset.filtering());
    }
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
