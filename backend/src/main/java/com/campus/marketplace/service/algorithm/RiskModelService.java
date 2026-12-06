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
    private final UserRepository users;
    private final RiskOutcomeService outcomes;
    private final RiskAdvisoryExposure exposure;
    public record Trained(IsolationForest.Model forest,double lambda,double threshold,int ruleProfile,List<String> featureSchema) {}
    public Optional<Trained> active(){return active(false);}
    public Optional<Trained> activeControlled(){return active(true);}
    public boolean siteWideEnabled(){return exposure.enabled();}
    @Transactional public Map<String,Object> setSiteWideExposure(boolean enabled,long revision,Long operator){
        if(enabled&&activeControlled().isEmpty())throw new com.campus.marketplace.common.exception.BusinessException(com.campus.marketplace.common.exception.ErrorCode.INVALID_OPERATION,"模型尚不可用，请先完成训练验证");
        exposure.update(enabled,revision,operator);return controlledStatus();
    }
    private Optional<Trained> active(boolean controlled){
        return models.findAllByOrderByIdDesc().stream().filter(m->{try{var report=json.readTree(m.getReportJson());if(controlled!="CONTROLLED_QA".equals(report.path("scope").asText()))return false;if(!report.path("deploymentGate").path("passed").asBoolean(false))return false;for(var source:report.path("outcomeSources")){var original=assessments.findById(source.get(0).asLong());if(original.isEmpty())return false;var current=controlled?outcomes.resolveControlled(original.get()):outcomes.resolve(original.get());if(current.isEmpty()||current.get().getReviewLabel()!=source.get(1).asInt()||!current.get().getReviewedAt().toString().equals(source.get(2).asText())||controlled&&!controlledPartition(current.get()).equals(source.path(3).asText()))return false;}return true;}catch(Exception ex){return false;}}).map(m->{try{return Optional.of(json.readValue(m.getModelJson(),Trained.class)).filter(t->RiskRules.FEATURES.equals(t.featureSchema())&&t.forest()!=null&&t.forest().sampleSize()>1&&t.forest().medians()!=null&&t.forest().medians().length==RiskRules.FEATURES.size()&&t.forest().trees()!=null&&!t.forest().trees().isEmpty());}
            catch(Exception ex){return Optional.<Trained>empty();}}).flatMap(Optional::stream).findFirst();
    }
    public record ReviewDataset(List<RiskAssessment> rows,int rawLabelled,Map<String,Integer> excluded) {
        public Map<String,Object> filtering(){return Map.of("rawLabelled",rawLabelled,"eligibleUnique",rows.size(),"excluded",excluded);}
    }
    @Transactional(readOnly=true) public ReviewDataset reviewedDataset(){return reviewedDataset(false);}
    private ReviewDataset reviewedDataset(boolean controlled){
        var linked=assessments.findAll().stream().filter(outcomes::linked).toList();
        var linkedGoods=linked.stream().map(RiskAssessment::getGoodsId).collect(java.util.stream.Collectors.toSet());
        List<RiskAssessment> source=new ArrayList<>(controlled?List.of():assessments.labelled().stream().filter(a->!outcomes.linked(a)&&!linkedGoods.contains(a.getGoodsId())).toList());
        for(var a:linked)(controlled?outcomes.resolveControlled(a):outcomes.resolve(a)).ifPresent(source::add);
        source.sort(Comparator.comparing(RiskAssessment::getObservedAt,Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(RiskAssessment::getId,Comparator.nullsLast(Comparator.naturalOrder())));
        Map<String,Integer> excluded=new LinkedHashMap<>();
        for(String key:List.of("invalidIdentity","dependentReviewer","invalidLabel","invalidTime","incompatibleFeatures","invalidReviewReason","duplicateGoods"))excluded.put(key,0);
        Map<Long,RiskAssessment> unique=new LinkedHashMap<>();var now=clock.now();Set<Long> controlledIds=users.controlledAccountIds();
        for(var a:source){
            String reason=null;
            if(controlled?!controlledTest(a):controlledTest(a)||a.getSellerId()!=null&&controlledIds.contains(a.getSellerId())||a.getRequesterId()!=null&&controlledIds.contains(a.getRequesterId())||a.getReviewerId()!=null&&controlledIds.contains(a.getReviewerId()))reason="testData";
            else if(a.getGoodsId()==null||a.getGoodsId()<1||a.getSellerId()==null||a.getSellerId()<1||a.getRequesterId()==null||a.getRequesterId()<1||!outcomes.automatic(a)&&(a.getReviewerId()==null||a.getReviewerId()<1))reason="invalidIdentity";
            else if(!outcomes.automatic(a)&&(a.getReviewerId().equals(a.getSellerId())||a.getReviewerId().equals(a.getRequesterId())))reason="dependentReviewer";
            else if(a.getReviewLabel()==null||!Set.of(0,1).contains(a.getReviewLabel()))reason="invalidLabel";
            else if(a.getObservedAt()==null||a.getReviewedAt()==null||a.getReviewedAt().isBefore(a.getObservedAt())||a.getReviewedAt().isAfter(now))reason="invalidTime";
            else if(!compatibleFeatures(a))reason="incompatibleFeatures";
            else if(a.getReviewReason()==null||a.getReviewReason().trim().length()<10||a.getReviewReason().trim().length()>500)reason="invalidReviewReason";
            else if(unique.containsKey(a.getGoodsId()))reason="duplicateGoods";
            if(reason==null)unique.put(a.getGoodsId(),a);else excluded.merge(reason,1,Integer::sum);
        }
        return new ReviewDataset(List.copyOf(unique.values()),source.size(),Collections.unmodifiableMap(excluded));
    }
    public boolean automaticOutcome(RiskAssessment a){return outcomes.automatic(a);}
    public boolean controlledTest(RiskAssessment a){
        try{return "CONTROLLED_QA".equals(json.readTree(a.getFeaturesJson()).path("datasetOrigin").asText());}
        catch(Exception ex){return false;}
    }
    public boolean compatibleFeatures(RiskAssessment a){
        try{
            var root=json.readTree(a.getFeaturesJson());var f=root.get("features");
            if("CONTAMINATED_QA".equals(root.path("dataQualityStatus").asText())||!"RISK_FEATURES_V1".equals(root.path("featureSchemaVersion").asText()))return false;
            if(f==null||!f.isObject()||f.size()!=RiskRules.FEATURES.size())return false;
            for(String key:RiskRules.FEATURES){var value=f.get(key);if(value==null||!value.isNull()&&(!value.isNumber()||!Double.isFinite(value.asDouble())))return false;}
            return true;
        }catch(Exception ex){return false;}
    }
    private int minimumTrainingSamples(){return Math.max(120,properties.getMinimumTrainingSamples());}
    private record TemporalSplit(List<RiskAssessment> train,List<RiskAssessment> valid,List<RiskAssessment> test,
            Map<String,Object> metadata,boolean overlappingBoundaries,int minTrain,int minValid,int minTest) {}
    private TemporalSplit temporalSplit(List<RiskAssessment> rows){
        int a=(int)(rows.size()*.6),b=(int)(rows.size()*.8),minimum=minimumTrainingSamples();
        var rawTrain=rows.subList(0,a);var rawValid=rows.subList(a,b);var test=rows.subList(b,rows.size());
        var validationCutoff=rawValid.isEmpty()?null:rawValid.getFirst().getObservedAt();
        var testCutoff=test.isEmpty()?null:test.getFirst().getObservedAt();
        // Boundaries depend only on observation time, never held-out labels.
        var train=rawTrain.stream().filter(r->validationCutoff!=null&&r.getObservedAt().isBefore(validationCutoff)&&r.getReviewedAt().isBefore(validationCutoff)).toList();
        var valid=rawValid.stream().filter(r->testCutoff!=null&&r.getObservedAt().isBefore(testCutoff)&&r.getReviewedAt().isBefore(testCutoff)).toList();
        int minTrain=(int)(minimum*.6),minValid=(int)(minimum*.8)-minTrain,minTest=minimum-(int)(minimum*.8);
        Map<String,Object> metadata=new LinkedHashMap<>();metadata.put("policy","LABEL_AVAILABILITY_PURGE_V1");metadata.put("nominalRatios",List.of(.6,.2,.2));
        metadata.put("rawSamples",rows.size());metadata.put("retainedSamples",train.size()+valid.size()+test.size());
        metadata.put("purgedTraining",rawTrain.size()-train.size());metadata.put("purgedValidation",rawValid.size()-valid.size());
        metadata.put("minimumSizes",Map.of("train",minTrain,"validation",minValid,"test",minTest));
        metadata.put("validationCutoff",validationCutoff);metadata.put("testCutoff",testCutoff);
        boolean overlap=!rawTrain.isEmpty()&&!rawValid.isEmpty()&&!test.isEmpty()&&(!rawTrain.getLast().getObservedAt().isBefore(validationCutoff)||!rawValid.getLast().getObservedAt().isBefore(testCutoff));
        return new TemporalSplit(train,valid,test,Collections.unmodifiableMap(metadata),overlap,minTrain,minValid,minTest);
    }
    private Map<String,Object> readiness(ReviewDataset dataset){return readiness(dataset,temporalSplit(dataset.rows()));}
    private Map<String,Object> readiness(ReviewDataset dataset,TemporalSplit split){
        var rows=dataset.rows();String code="READY",reason="独立样本与时间隔离已满足训练条件";
        if(rows.size()<minimumTrainingSamples()){code="INSUFFICIENT_LABELS";reason="本站成熟履约结果与独立复核样本不足，至少需要"+minimumTrainingSamples()+"件不同商品的有效独立标签";}
        else if(split.train().size()<split.minTrain()||split.valid().size()<split.minValid()||split.test().size()<split.minTest()){
            if(split.overlappingBoundaries()){code="TEMPORAL_OVERLAP";reason="移除跨时间边界的同刻快照后，独立时间分区样本不足";}
            else if(split.train().size()<split.minTrain()){code="LATE_TRAINING_LABELS";reason="已移除验证时尚不可用的训练标签，训练区间样本仍不足";}
            else{code="LATE_VALIDATION_LABELS";reason="已移除测试时尚不可用的验证标签，独立评估区间样本仍不足";}
        }else if(split.valid().stream().map(RiskAssessment::getReviewLabel).distinct().count()<2||split.test().stream().map(RiskAssessment::getReviewLabel).distinct().count()<2){
            code="MISSING_CLASSES";reason="验证集和测试集必须同时包含正常与已复核风险标签";
        }
        return Map.of("available","READY".equals(code),"samples",rows.size(),"minimumTrainingSamples",minimumTrainingSamples(),"code",code,"reason",reason,"temporalSplit",split.metadata());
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
        latest(false).ifPresent(m->{status.put("modelId",m.getId());status.put("trainedAt",m.getTrainedAt());
            try{var report=json.readValue(m.getReportJson(),Map.class);status.put("report",report);status.put("latestTraining",Map.of("id",m.getId(),"report",report,"trainedAt",m.getTrainedAt(),"activated",json.readTree(m.getReportJson()).path("deploymentGate").path("passed").asBoolean(false)));}catch(Exception ignored){}});
        return status;
    }
    @Transactional public Map<String,Object> train(){return train(false);}
    @Transactional public Map<String,Object> trainControlled(){return train(true);}
    private Map<String,Object> train(boolean controlled){
        var dataset=reviewedDataset(controlled);var split=controlled?controlledSplit(dataset.rows()):temporalSplit(dataset.rows());var readiness=controlled?controlledReadiness(dataset,split):readiness(dataset,split);
        if(!Boolean.TRUE.equals(readiness.get("available"))){var result=new LinkedHashMap<>(readiness);result.put("mode",active(controlled).isPresent()?controlled?"CONTROLLED_FUSION":"VALIDATED_FUSION":"RULE_ONLY");result.put("sampleFiltering",dataset.filtering());return result;}
        var rows=dataset.rows();List<RiskAssessment> train=split.train(),valid=split.valid(),test=split.test();
        var used=java.util.stream.Stream.of(train,valid,test).flatMap(Collection::stream).toList();
        var forest=IsolationForest.fit(train.stream().map(this::vector).toList(),Math.max(16,Math.min(256,properties.getForestTrees())),
            Math.max(16,Math.min(256,properties.getForestSampleSize())),20261022L);
        Trained best=null,baseline=null;AlgorithmMetrics.Classification bestMetrics=null,baselineMetrics=null;
        int candidates=0,eligible=0;int[] validationLabels=valid.stream().mapToInt(RiskAssessment::getReviewLabel).toArray();
        for(int profile=0;profile<2;profile++)for(double lambda:new double[]{0,.25,.5,.75,1}){
            double[] values=scores(valid,new Trained(forest,lambda,.5,profile,RiskRules.FEATURES),"FUSION");
            var thresholds=new TreeSet<Double>(Comparator.reverseOrder());thresholds.add(1.0);
            for(double value:values)if(Double.isFinite(value)&&value>0&&value<=1)thresholds.add(value);
            for(double threshold:thresholds){
                Trained candidate=new Trained(forest,lambda,threshold,profile,RiskRules.FEATURES);
                var metrics=AlgorithmMetrics.classification(validationLabels,values,threshold);candidates++;if(meetsReleaseMetrics(metrics))eligible++;
                if(lambda==1&&betterValidation(metrics,baselineMetrics)){baseline=candidate;baselineMetrics=metrics;}
                if(betterValidation(metrics,bestMetrics)){best=candidate;bestMetrics=metrics;}
            }
        }
        Map<String,Object> report=new LinkedHashMap<>();
        report.put("dataset",controlled?"本站受控交易与责任裁决":"本站交易前快照与成熟履约结果、独立复核标签");
        if(controlled){report.put("scope","CONTROLLED_QA");report.put("validationScope","DISJOINT_CONTROLLED_ACTORS");}
        report.put("temporalSplit",split.metadata());
        report.put("trainSize",train.size());report.put("validationSize",valid.size());report.put("testSize",test.size());
        report.put("validationStart",valid.getFirst().getObservedAt());report.put("testStart",test.getFirst().getObservedAt());
        report.put("featureSchema",RiskRules.FEATURES);report.put("lambda",best.lambda());report.put("threshold",best.threshold());report.put("ruleProfile",best.ruleProfile());
        report.put("validation",bestMetrics);
        report.put("datasetFingerprint",fingerprint(dataset.rows()));
        report.put("outcomeSources",used.stream().filter(outcomes::automatic).map(a->controlled?List.of(a.getId(),a.getReviewLabel(),a.getReviewedAt().toString(),controlledPartition(a)):List.of(a.getId(),a.getReviewLabel(),a.getReviewedAt().toString())).toList());
        boolean feasible=meetsReleaseMetrics(bestMetrics);
        report.put("selection",Map.of("policy","VALIDATION_CONSTRAINTS_V2","thresholdSource","VALIDATION_OBSERVED_SCORES","candidates",candidates,"eligible",eligible,"feasible",feasible));
        report.put("testEvaluated",feasible);report.put("testFusion",feasible?evaluate(test,best,"FUSION"):null);
        report.put("ruleBaseline",Map.of("threshold",baseline.threshold(),"ruleProfile",baseline.ruleProfile(),"validation",baselineMetrics));report.put("testRuleOnly",feasible?evaluate(test,baseline,"RULE"):null);report.put("testForestOnly",feasible?evaluate(test,best,"FOREST"):null);
        var gate=deploymentGate((AlgorithmMetrics.Classification)report.get("validation"),(AlgorithmMetrics.Classification)report.get("testFusion"),(AlgorithmMetrics.Classification)report.get("testRuleOnly"));
        report.put("deploymentGate",gate);
        report.put("creditBrier","未计算：需独立履约结果标签与预测快照，不能用风险标签冒充");
        try{
            RiskModel row=new RiskModel();row.setTrainedAt(clock.now());row.setModelJson(json.writeValueAsString(best));
            row.setReportJson(json.writeValueAsString(report));models.save(row);
        }catch(Exception e){throw new IllegalStateException("算法模型保存失败",e);}
        return Map.of("available",true,"activated",gate.get("passed"),"deploymentGate",gate,"reason",Boolean.TRUE.equals(gate.get("passed"))?controlled?"受控验证通过，模型已启用；运行范围以全站核验开关为准":"验证通过，模型已启用":String.join("；",(List<String>)gate.get("failures")),"report",report,"sampleFiltering",dataset.filtering(),"scope",controlled?"CONTROLLED_QA":"CAMPUS_PRODUCTION","mode",active(controlled).isPresent()?controlled?"CONTROLLED_FUSION":"VALIDATED_FUSION":"RULE_ONLY");
    }
    private String fingerprint(List<RiskAssessment> rows){
        try{var value=rows.stream().map(a->List.of(a.getId(),a.getReviewLabel(),a.getReviewedAt().toString(),controlledPartition(a))).toList();return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(value)));}
        catch(Exception e){throw new IllegalStateException("训练样本指纹生成失败",e);}
    }
    @Transactional public Map<String,Object> automaticMaintenance(){
        var dataset=reviewedDataset();var ready=readiness(dataset);if(!Boolean.TRUE.equals(ready.get("available")))return ready;
        String signature=fingerprint(dataset.rows());var last=latest(false);
        if(last.isPresent())try{if(signature.equals(json.readTree(last.get().getReportJson()).path("datasetFingerprint").asText()))return Map.of("skipped",true,"reason","样本及结论未变化，本轮不重复训练");}catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new IllegalStateException("历史训练报告读取失败",e);}
        return train();
    }
    private Optional<RiskModel> latest(boolean controlled){return models.findAllByOrderByIdDesc().stream().filter(m->{try{return controlled=="CONTROLLED_QA".equals(json.readTree(m.getReportJson()).path("scope").asText());}catch(Exception e){return false;}}).findFirst();}
    private String controlledPartition(RiskAssessment a){try{return json.readTree(a.getFeaturesJson()).path("controlledPartition").asText();}catch(Exception e){return "";}}
    private TemporalSplit controlledSplit(List<RiskAssessment> rows){
        var train=rows.stream().filter(a->controlledPartition(a).equals("train")).toList();var valid=rows.stream().filter(a->controlledPartition(a).equals("validation")).toList();var test=rows.stream().filter(a->controlledPartition(a).equals("test")).toList();
        return new TemporalSplit(train,valid,test,Map.of("policy","DISJOINT_CONTROLLED_ACTORS_V1","train",train.size(),"validation",valid.size(),"test",test.size()),false,10,10,10);
    }
    private Map<String,Object> controlledReadiness(ReviewDataset dataset,TemporalSplit split){
        String code="READY",reason="受控账号组已分别准备训练、验证和测试记录";boolean dependent=false;Map<Long,Integer> actorParts=new HashMap<>();var parts=List.of(split.train(),split.valid(),split.test());
        for(int i=0;i<parts.size();i++)for(var a:parts.get(i))for(Long actor:List.of(a.getSellerId(),a.getRequesterId())){Integer previous=actorParts.put(actor,i);if(previous!=null&&previous!=i)dependent=true;}
        if(parts.stream().anyMatch(p->p.size()<10)){code="INSUFFICIENT_CONTROLLED_CASES";reason="受控训练、验证和测试组各需10件不同商品的已结案场景";}
        else if(dependent){code="DEPENDENT_CONTROLLED_GROUPS";reason="训练、验证和测试不能共用交易账号";}
        else if(parts.stream().anyMatch(p->p.stream().map(RiskAssessment::getReviewLabel).distinct().count()<2)){code="MISSING_CLASSES";reason="每个受控账号组都需正常履约和责任成立场景";}
        return Map.of("available",code.equals("READY"),"code",code,"reason",reason,"samples",dataset.rows().size(),"minimumTrainingSamples",30,"scope","CONTROLLED_QA","validationScope","DISJOINT_CONTROLLED_ACTORS");
    }
    public Map<String,Object> controlledStatus(){
        var d=reviewedDataset(true);var split=controlledSplit(d.rows());Map<String,Object> result=new LinkedHashMap<>(controlledReadiness(d,split));boolean active=activeControlled().isPresent();
        var serving=exposure.read();result.putAll(serving);boolean siteWide=Boolean.TRUE.equals(serving.get("siteWideEnabled"));result.put("siteWideServing",siteWide&&active);result.put("servingScope",siteWide?"SITE_WIDE":"CONTROLLED_ACCOUNTS");result.put("trainingSource","CONTROLLED_QA");
        result.put("enabled",active);result.put("mode",active?"CONTROLLED_FUSION":"RULE_ONLY");result.put("normalSamples",d.rows().stream().filter(a->a.getReviewLabel()==0).count());result.put("riskSamples",d.rows().stream().filter(a->a.getReviewLabel()==1).count());result.put("partitions",split.metadata());
        latest(true).ifPresent(m->{result.put("modelId",m.getId());result.put("trainedAt",m.getTrainedAt());try{result.put("report",json.readValue(m.getReportJson(),Map.class));}catch(Exception e){throw new IllegalStateException(e);}});
        result.put("scopeNotice",siteWide?"受控样本训练，已接入全站辅助核验；真实交易效果继续校准，信誉按实际履约与裁决结算。":"受控样本训练，当前服务测试账号；可在验证通过后启用全站辅助核验。");return result;
    }
    @Transactional public Map<String,Object> automaticControlledMaintenance(){
        var dataset=reviewedDataset(true);var ready=controlledReadiness(dataset,controlledSplit(dataset.rows()));if(!Boolean.TRUE.equals(ready.get("available")))return ready;
        var last=latest(true);if(last.isPresent())try{if(fingerprint(dataset.rows()).equals(json.readTree(last.get().getReportJson()).path("datasetFingerprint").asText()))return Map.of("skipped",true);}catch(Exception e){throw new IllegalStateException(e);}return train(true);
    }
    public static boolean meetsReleaseMetrics(AlgorithmMetrics.Classification m){
        return m!=null&&Double.isFinite(m.precision())&&Double.isFinite(m.recall())&&Double.isFinite(m.f1())&&Double.isFinite(m.falsePositiveRate())
            &&m.precision()>=.6&&m.precision()<=1&&m.recall()>=.5&&m.recall()<=1&&m.f1()>=.6&&m.f1()<=1&&m.falsePositiveRate()>=0&&m.falsePositiveRate()<=.2;
    }
    public static boolean betterValidation(AlgorithmMetrics.Classification candidate,AlgorithmMetrics.Classification current){
        if(current==null)return true;
        boolean safe=meetsReleaseMetrics(candidate),incumbent=meetsReleaseMetrics(current);
        if(safe!=incumbent)return safe;
        return candidate.f1()>current.f1()||candidate.f1()==current.f1()&&candidate.falsePositiveRate()<current.falsePositiveRate();
    }
    public static Map<String,Object> deploymentGate(AlgorithmMetrics.Classification validation,AlgorithmMetrics.Classification test,AlgorithmMetrics.Classification baseline){
        var failures=new ArrayList<String>();
        for(String name:List.of("验证集","测试集")){
            var m=name.equals("验证集")?validation:test;
            if(!meetsReleaseMetrics(m))failures.add(name+"未达到精确率60%、召回率50%、F1 60%、误报率不超过20%的上线条件");
        }
        if(test==null)failures.add("验证集没有合格候选，未评估独立测试集");
        if(test!=null&&baseline!=null&&test.f1()+1e-12<baseline.f1())failures.add("独立测试效果低于规则基线");
        return Map.of("passed",failures.isEmpty(),"failures",failures,"policyVersion","RISK_RELEASE_V1","thresholds",Map.of("precision",.6,"recall",.5,"f1",.6,"falsePositiveRate",.2));
    }
    private double[] vector(RiskAssessment row){
        try{
            var tree=json.readTree(row.getFeaturesJson());var f=tree.get("features");double[] vector=new double[RiskRules.FEATURES.size()];
            for(int i=0;i<vector.length;i++){var value=f.get(RiskRules.FEATURES.get(i));vector[i]=value==null||value.isNull()?Double.NaN:value.asDouble();}
            return vector;
        }catch(Exception e){throw new IllegalStateException("历史特征版本不兼容，不能训练",e);}
    }
    private AlgorithmMetrics.Classification evaluate(List<RiskAssessment> rows,Trained model,String mode){
        return AlgorithmMetrics.classification(rows.stream().mapToInt(RiskAssessment::getReviewLabel).toArray(),scores(rows,model,mode),model.threshold());
    }
    private double[] scores(List<RiskAssessment> rows,Trained model,String mode){
        double[] scores=new double[rows.size()];
        for(int i=0;i<scores.length;i++){double[] x=vector(rows.get(i));double r=RiskRules.score(x,model.ruleProfile()).score(),a=IsolationForest.score(model.forest(),x);
            scores[i]=mode.equals("RULE")?r:mode.equals("FOREST")?a:model.lambda()*r+(1-model.lambda())*a;}
        return scores;
    }
}
