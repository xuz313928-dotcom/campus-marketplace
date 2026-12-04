package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.ExternalResearchArtifact;
import com.campus.marketplace.common.entity.ExternalDeliveryModelState;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.ExternalResearchArtifactRepository;
import com.campus.marketplace.repository.ExternalDeliveryModelStateRepository;
import org.springframework.data.domain.Sort;
import org.springframework.data.domain.PageRequest;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;

/** 只保存和验证外部公开数据研究结果，不向校园风险模型或真实交易写入任何内容。 */
@Service @RequiredArgsConstructor
public class ExternalResearchService {
    public static final String SOURCE="EXTERNAL_OLIST_DELIVERY_V1";
    private static final String USAGE="RESEARCH_ONLY";
    private static final long MAX_SAFE_INTEGER=9007199254740991L;
    private final ExternalResearchArtifactRepository artifacts;
    private final ObjectMapper json;
    private final ExternalDeliveryModelStateRepository modelStates;
    public static final String SCOPE="EXTERNAL_DELIVERY_ASSISTANCE";
    public static final String SERVING_USAGE="PRIORITIZATION_ONLY";

    @Transactional(readOnly=true) public ObjectNode status(){
        var result=artifacts.findFirstByOrderByIdDesc().map(this::view).orElseGet(()->json.createObjectNode().put("available",false).put("activeForCampusRisk",false));
        result.set("active",activeState());return result;
    }
    public ObjectNode importBundle(JsonNode bundle,Long operator){
        check(operator!=null&&operator>0,"请先登录管理员账号");validate(bundle);
        String encoded=canonicalJson(bundle),digest=sha256(encoded);
        var existing=artifacts.findByArtifactSha256(digest);if(existing.isPresent())return view(existing.get());
        var artifact=new ExternalResearchArtifact();artifact.setArtifactSha256(digest);artifact.setSourceType(SOURCE);artifact.setUsage(USAGE);
        artifact.setBundleJson(encoded);artifact.setImportedBy(operator);artifact.setImportedAt(Instant.now());
        try{return view(artifacts.saveAndFlush(artifact));}
        catch(DataIntegrityViolationException conflict){
            // saveAndFlush owns its repository transaction; a concurrent identical import can be read after its rollback.
            return artifacts.findByArtifactSha256(digest).map(this::view).orElseThrow(()->conflict);
        }
    }
    @Transactional(readOnly=true) public JsonNode exportBundle(){return readBundle(latest());}
    @Transactional(readOnly=true) public ObjectNode verify(){
        var artifact=latest();var bundle=readBundle(artifact);validate(bundle);var results=verification(bundle);
        var result=json.createObjectNode().put("passed",allMatched(results)).put("checked",results.size()).put("recordId",artifact.getId())
            .put("artifactSha256",artifact.getArtifactSha256()).put("sourceType",SOURCE).put("activeForCampusRisk",false);
        result.set("results",results);return result;
    }
    public static class StateConflict extends RuntimeException { public StateConflict(){this("模型启用状态已变化，请刷新后重试");} public StateConflict(String reason){super(reason);} }
    private ExternalDeliveryModelState state(){return modelStates.findById(ExternalDeliveryModelState.SLOT).orElse(null);}
    private ObjectNode activeState(){
        var state=state();var result=json.createObjectNode().put("enabled",state!=null&&state.isEnabled()).put("revision",state==null?0:state.getRevision()).put("scope",SCOPE).put("activeForCampusRisk",false);
        result.putNull("recordId");result.putNull("artifactSha256");result.putNull("activatedAt");
        if(state!=null){
            if(state.isEnabled()&&state.getActiveRecordId()!=null){result.put("recordId",state.getActiveRecordId());result.put("artifactSha256",state.getActiveArtifactSha256());}
            if(state.isEnabled()&&state.getActivatedAt()!=null)result.put("activatedAt",state.getActivatedAt().toString());
        }
        return result;
    }
    @Transactional(readOnly=true) public ObjectNode models(){
        var items=json.createArrayNode();var state=state();
        for(var artifact:artifacts.findAll(PageRequest.of(0,20,Sort.by(Sort.Direction.DESC,"id"))).getContent()){
            var bundle=readBundle(artifact);var row=json.createObjectNode().put("recordId",artifact.getId()).put("artifactSha256",artifact.getArtifactSha256()).put("importedAt",artifact.getImportedAt().toString())
                .put("schemaVersion",bundle.path("schemaVersion").asInt()).put("modelType",bundle.path("models").path("student").path("type").asText()).put("active",state!=null&&state.isEnabled()&&Objects.equals(state.getActiveRecordId(),artifact.getId()));
            row.set("eligibility",eligibility(bundle));row.set("metrics",bundle.path("report").path("metrics").path("student"));items.add(row);
        }
        var result=json.createObjectNode().put("scope",SCOPE).put("activeForCampusRisk",false);result.set("items",items);result.set("active",activeState());return result;
    }
    public ObjectNode eligibility(JsonNode bundle){
        boolean eligible=bundle.path("schemaVersion").asInt()==2;
        String reason=eligible?"验证和测试指标未达到辅助服务启用条件":"V1模型仅保留研究用途";
        if(eligible){
            try{
                validate(bundle);
                var report=bundle.path("report");var previous=report.path("previousStudent");
                eligible=previous.path("artifactSha256").asText().matches("[a-f0-9]{64}")&&bundle.path("splits").path("validation").path("samples").asLong()>=1000&&bundle.path("splits").path("test").path("samples").asLong()>=1000;
                for(String partition:List.of("validationMetrics","metrics")){
                    var student=report.path(partition).path("student");var baseline=report.path(partition).path("baseline");var old=previous.path(partition);
                    if(!comparisonMetrics(student)||!comparisonMetrics(baseline)||!comparisonMetrics(old)){eligible=false;continue;}
                    eligible&=student.path("brier").asDouble()<Math.min(baseline.path("brier").asDouble(),old.path("brier").asDouble())
                        &&student.path("rocAuc").asDouble()>=Math.max(baseline.path("rocAuc").asDouble(),old.path("rocAuc").asDouble())
                        &&student.path("prAuc").asDouble()>=Math.max(baseline.path("prAuc").asDouble(),old.path("prAuc").asDouble());
                }
                if(ExternalDeliveryModelSupport.featureNames(bundle.path("models").path("student")).equals(ExternalDeliveryModelSupport.PHYSICAL_FEATURES)){
                    var coverage=report.path("servingCoverage");long total=coverage.path("total").asLong(),inRange=coverage.path("inRange").asLong();
                    boolean covered=integer(coverage.path("total"))&&integer(coverage.path("inRange"))&&inRange>=1000&&inRange<=total&&total==bundle.path("splits").path("test").path("samples").asLong()&&probability(coverage.path("rate"))&&Math.abs(coverage.path("rate").asDouble()-inRange/(double)total)<=1e-9;
                    var subgroup=report.path("inRangeMetrics");var student=subgroup.path("student");var baseline=subgroup.path("baseline");var old=subgroup.path("previousStudent");
                    boolean ranked=rankingMetrics(student)&&rankingMetrics(baseline)&&rankingMetrics(old)
                        &&student.path("rocAuc").asDouble()>=Math.max(baseline.path("rocAuc").asDouble(),old.path("rocAuc").asDouble())
                        &&student.path("prAuc").asDouble()>=Math.max(baseline.path("prAuc").asDouble(),old.path("prAuc").asDouble());
                    eligible&=covered&&ranked;if(!covered||!ranked)reason="实际服务范围的样本覆盖或排序对照尚未满足启用条件";
                }
            }catch(BusinessException ex){eligible=false;reason=ex.getMessage();}
        }
        if(eligible)reason="当前适用范围仅验证排序价值，可用于优先核验排序";
        return json.createObjectNode().put("eligible",eligible).put("reason",reason).put("level",eligible?"ASSISTIVE_EXTERNAL_ONLY":"NOT_ELIGIBLE").put("mode","RANKING_ONLY")
            .put("strictCIPassed",bundle.path("report").path("deploymentEligibility").path("strict").path("passed").asBoolean(false));
    }
    private boolean rankingMetrics(JsonNode metrics){return probability(metrics.path("rocAuc"))&&probability(metrics.path("prAuc"));}
    private boolean comparisonMetrics(JsonNode metrics){return probability(metrics.path("brier"))&&probability(metrics.path("rocAuc"))&&probability(metrics.path("prAuc"));}
    @Transactional public ObjectNode activate(Long recordId,Long expectedRevision,Long operator){
        check(recordId!=null&&recordId>0&&operator!=null&&operator>0,"模型和操作人编号无效");
        var state=mutableState(expectedRevision);var artifact=artifacts.findById(recordId).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"研究模型不存在"));
        var eligible=eligibility(readBundle(artifact));if(!eligible.path("eligible").asBoolean())throw new StateConflict(eligible.path("reason").asText());
        if(!Objects.equals(state.getActiveRecordId(),recordId))state.setPreviousRecordId(state.getActiveRecordId());
        state.setActiveRecordId(recordId);state.setActiveArtifactSha256(artifact.getArtifactSha256());state.setEnabled(true);state.setActivatedAt(Instant.now());state.setUpdatedAt(Instant.now());state.setUpdatedBy(operator);modelStates.saveAndFlush(state);
        return activeState();
    }
    @Transactional public ObjectNode disable(Long expectedRevision,Long operator){
        check(operator!=null&&operator>0,"请先登录管理员账号");var state=mutableState(expectedRevision);state.setEnabled(false);state.setUpdatedAt(Instant.now());state.setUpdatedBy(operator);modelStates.saveAndFlush(state);
        return activeState();
    }
    private ExternalDeliveryModelState mutableState(Long expectedRevision){
        check(expectedRevision!=null&&expectedRevision>=0,"请先读取当前交付模型版本");var state=state();check(state!=null,"外部交付服务状态尚未初始化，请先执行数据库迁移");
        if(!Objects.equals(expectedRevision,state.getRevision()))throw new StateConflict();return state;
    }
    private record Active(ExternalDeliveryModelState state,ExternalResearchArtifact artifact,JsonNode bundle) {}
    private record Resolution(Active active,ObjectNode error) {}
    private Resolution resolveActive(){
        var state=state();if(state==null||!state.isEnabled()||state.getActiveRecordId()==null)return new Resolution(null,unavailable());
        var artifact=artifacts.findById(state.getActiveRecordId()).orElse(null);
        if(artifact==null||!Objects.equals(artifact.getArtifactSha256(),state.getActiveArtifactSha256()))return new Resolution(null,unavailable().put("code","MODEL_UNAVAILABLE").put("reason","当前交付模型已变化，请管理员重新读取并启用"));
        var bundle=readBundle(artifact);var eligibility=eligibility(bundle);
        if(!eligibility.path("eligible").asBoolean())return new Resolution(null,unavailable().put("code","MODEL_NOT_ELIGIBLE").put("reason",eligibility.path("reason").asText()));
        return new Resolution(new Active(state,artifact,bundle),null);
    }
    private ObjectNode modelReference(Active active){return json.createObjectNode().put("recordId",active.artifact().getId()).put("artifactSha256",active.artifact().getArtifactSha256()).put("revision",active.state().getRevision());}
    private ObjectNode unavailable(){return json.createObjectNode().put("available",false).put("code","NOT_ACTIVATED").put("reason","尚未启用外部交付辅助模型").put("scope",SCOPE).put("activeForCampusRisk",false);}
    @Transactional(readOnly=true) public ObjectNode cases(){
        var resolved=resolveActive();if(resolved.error()!=null){resolved.error().set("items",json.createArrayNode());resolved.error().putNull("activeRecordId");return resolved.error();}var active=resolved.active();var items=json.createArrayNode();
        for(var row:active.bundle().path("serving").path("cases")){var item=json.createObjectNode().put("id",row.path("id").asText()).put("observedAt",row.path("observedAt").asText());item.set("features",row.path("features"));items.add(item);}
        var result=json.createObjectNode().put("available",true).put("activeRecordId",active.artifact().getId()).put("scope",SCOPE).put("activeForCampusRisk",false);result.set("items",items);result.set("featureDefinitions",active.bundle().path("serving").path("features"));result.set("model",modelReference(active));return result;
    }
    @Transactional(readOnly=true) public ObjectNode predictRequest(JsonNode request){
        long started=System.nanoTime();var resolved=resolveActive();if(resolved.error()!=null)return resolved.error();var active=resolved.active();check(object(request),"请提供预测输入");
        if(request.hasNonNull("expectedRevision")&&(!integer(request.get("expectedRevision"))||request.get("expectedRevision").asLong()!=active.state().getRevision()))throw new StateConflict();
        boolean hasCase=request.has("caseId"),hasFeatures=request.has("features");check(hasCase!=hasFeatures,"请选择真实订单或提供完整特征，不能同时提交");
        JsonNode features,selected=null;var caseId=request.path("caseId");
        if(hasCase){
            check(caseId.isTextual()&&!request.has("features"),"请选择订单或填写特征，不能同时提供");
            for(var row:active.bundle().path("serving").path("cases"))if(row.path("id").asText().equals(caseId.asText())){selected=row;break;}
            if(selected==null)throw new BusinessException(ErrorCode.NOT_FOUND,"当前模型没有该真实订单，请重新读取");features=selected.path("features");
        }else{check("OLIST_DELIVERY".equals(request.path("domain").asText()),"仅支持OLIST_DELIVERY外部交付数据域");features=request.path("features");}
        var inputError=inputError(features,active.bundle());if(inputError!=null)return inputError;
        var result=json.createObjectNode().put("scope",SCOPE).put("activeForCampusRisk",false);result.set("model",modelReference(active));result.putNull("case");
        var model=active.bundle().path("models").path("student");double probability=predict(model,features),threshold=model.path("threshold").asDouble();
        result.put("available",true).put("probability",probability).put("score",probability).put("scoreKind","UNCALIBRATED_MODEL_SCORE").put("usage",SERVING_USAGE).put("calibrationStatus","NO_IN_RANGE_PROBABILITY_GAIN").put("threshold",threshold).put("alert",threshold<1&&probability>=threshold).put("latencyMs",(System.nanoTime()-started)/1_000_000.0);
        if(selected!=null)result.set("case",json.createObjectNode().put("id",selected.path("id").asText()).put("observedAt",selected.path("observedAt").asText()).set("observedLabel",selected.path("observedLabel")));
        return result;
    }
    private ObjectNode inputError(JsonNode features,JsonNode bundle){
        var names=ExternalDeliveryModelSupport.featureNames(bundle.path("models").path("student"));check(object(features),"请提供完整的交付特征");var missing=json.createArrayNode();for(String name:names)if(!finite(features.path(name)))missing.add(name);
        if(!missing.isEmpty()){var result=unavailable().put("code","MISSING_FEATURES").put("reason","交付特征不完整，未输出评分");result.set("missingFeatures",missing);return result;}
        check(features.size()==names.size(),"特征中包含未定义字段或实际结果标签");
        var out=json.createArrayNode();
        for(var spec:bundle.path("serving").path("features")){String name=spec.path("name").asText();double value=features.path(name).asDouble();if(value<spec.path("min").asDouble()||value>spec.path("max").asDouble()||!Float.isFinite((float)value))out.add(name);}
        if(!out.isEmpty()){var result=unavailable().put("code","OUT_OF_RANGE").put("reason","输入超出模型训练范围，未输出评分");result.set("outOfRange",out);return result;}
        for(String name:List.of("itemCount","purchaseHour","purchaseWeekday","sellerCompletedCount","sellerCompleted30d"))check(Math.rint(features.path(name).asDouble())==features.path(name).asDouble(),"件数、时间和历史计数必须为整数");
        if(names.contains("sameState"))check(features.path("sameState").asDouble()==0||features.path("sameState").asDouble()==1,"同省标记必须为0或1整数");
        return null;
    }
    private record RankedCase(String caseId,double score,String observedAt) {}
    @Transactional(readOnly=true) public ObjectNode rank(Long expectedRevision){
        var resolved=resolveActive();if(resolved.error()!=null)return resolved.error();var active=resolved.active();
        if(expectedRevision!=null&&expectedRevision.longValue()!=active.state().getRevision())throw new StateConflict();
        List<RankedCase> scored=new ArrayList<>();var excluded=json.createArrayNode();var student=active.bundle().path("models").path("student");
        for(var row:active.bundle().path("serving").path("cases")){
            var inputError=inputError(row.path("features"),active.bundle());if(inputError!=null){excluded.addObject().put("caseId",row.path("id").asText()).put("code",inputError.path("code").asText());continue;}
            scored.add(new RankedCase(row.path("id").asText(),predict(student,row.path("features")),row.path("observedAt").asText()));
        }
        scored.sort(Comparator.comparingDouble(RankedCase::score).reversed().thenComparing(RankedCase::caseId));
        var items=json.createArrayNode();for(int i=0;i<scored.size();i++){var row=scored.get(i);items.addObject().put("rank",i+1).put("caseId",row.caseId()).put("score",row.score()).put("observedAt",row.observedAt());}
        var result=json.createObjectNode().put("available",true).put("scope",SCOPE).put("usage",SERVING_USAGE).put("scoreKind","UNCALIBRATED_MODEL_SCORE").put("activeForCampusRisk",false);result.set("items",items);result.set("excluded",excluded);result.set("model",modelReference(active));return result;
    }
    private ExternalResearchArtifact latest(){return artifacts.findFirstByOrderByIdDesc().orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"尚未导入研究结果"));}
    private JsonNode readBundle(ExternalResearchArtifact artifact){
        try{return json.readTree(artifact.getBundleJson());}catch(Exception ex){throw new IllegalStateException("研究工件JSON无法读取",ex);}
    }
    private ObjectNode view(ExternalResearchArtifact artifact){
        var result=json.createObjectNode().put("available",true).put("recordId",artifact.getId()).put("importedAt",artifact.getImportedAt().toString())
            .put("artifactSha256",artifact.getArtifactSha256()).put("activeForCampusRisk",false);
        // Provenance stays in textual JSON nodes. It must never be parsed/reformatted as local date-time values.
        result.set("bundle",readBundle(artifact));return result;
    }
    public void validate(JsonNode bundle){
        check(object(bundle),"请选择训练脚本导出的研究结果JSON");
        check(canonicalJson(bundle).getBytes(StandardCharsets.UTF_8).length<=200000,"研究结果不能超过200KB；不要上传原始订单");
        check(integer(bundle.path("schemaVersion"))&&Set.of(1L,2L).contains(bundle.path("schemaVersion").asLong())&&SOURCE.equals(bundle.path("sourceType").asText()),"不支持的研究数据版本");
        check("source_observed_delivery".equals(bundle.path("labelSource").asText())&&("teacher_probability".equals(bundle.path("distillationTargets").asText())||bundle.path("schemaVersion").asInt()==2&&"teacher_probability_and_observed_train_label".equals(bundle.path("distillationTargets").asText()))&&USAGE.equals(bundle.path("usage").asText()),"必须区分真实交付标签、教师软目标和研究用途");
        var names=ExternalDeliveryModelSupport.featureNames(bundle.path("models").path("student"));boolean physical=bundle.path("schemaVersion").asInt()==2&&names.equals(ExternalDeliveryModelSupport.PHYSICAL_FEATURES);
        var requiredFiles=physical?Set.of("olist_orders_dataset.csv","olist_order_items_dataset.csv","olist_products_dataset.csv","olist_customers_dataset.csv","olist_sellers_dataset.csv","olist_geolocation_dataset.csv"):Set.of("olist_orders_dataset.csv","olist_order_items_dataset.csv");
        var sources=bundle.path("provenance").path("sources");check(sources.isArray()&&sources.size()==requiredFiles.size(),physical?"物理交付模型需要六份完整真实来源":"需要订单表与订单商品表两份真实来源");
        Map<String,JsonNode> files=new HashMap<>();
        for(var source:sources){
            URI url;try{url=URI.create(source.path("url").asText());}catch(Exception ex){throw invalid("数据来源地址无效");}
            String path=url.getPath(),filename=path==null?"":path.substring(path.lastIndexOf('/')+1);
            check("https".equals(url.getScheme())&&"www.kaggle.com".equals(url.getHost())&&url.getUserInfo()==null&&path.equals("/api/v1/datasets/download/olistbr/brazilian-ecommerce/"+filename)&&requiredFiles.contains(filename),"仅接受Olist原发布者规定的数据表");
            check(filename.equals(source.path("name").asText())&&"https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce".equals(source.path("landingUrl").asText()),"来源文件名或原发布页不一致");
            check(files.putIfAbsent(filename,source)==null,"数据来源不能重复");
            check("CC BY-NC-SA 4.0".equals(source.path("license").asText())&&source.path("sha256").asText().matches("[a-f0-9]{64}")&&integer(source.path("rows"))&&source.path("rows").asLong()>0&&integer(source.path("bytes"))&&source.path("bytes").asLong()>0&&date(source.path("fetchedAt"))!=null,"数据来源缺少许可、SHA256、行数或获取时间");
        }
        var dataset=bundle.path("dataset");check(object(dataset),"数据样本统计无效");
        for(String key:List.of("rawOrders","rawItems","eligibleOrders","usableSamples","positiveLabels","negativeLabels"))check(integer(dataset.path(key)),"数据样本统计无效");
        check(number(dataset,"rawOrders")==number(files.get("olist_orders_dataset.csv"),"rows")&&number(dataset,"rawItems")==number(files.get("olist_order_items_dataset.csv"),"rows"),"原始行数与来源记录不一致");
        check(number(dataset,"usableSamples")>=120&&number(dataset,"usableSamples")<=number(dataset,"eligibleOrders")&&number(dataset,"eligibleOrders")<=number(dataset,"rawOrders")&&number(dataset,"positiveLabels")+number(dataset,"negativeLabels")==number(dataset,"usableSamples"),"有效样本与交付标签统计不一致");
        List<JsonNode> splits=new ArrayList<>();long samples=0,positives=0,negatives=0;
        for(String name:List.of("train","validation","test")){
            var split=bundle.path("splits").path(name);var start=date(split.path("start"));var end=date(split.path("end"));
            check(object(split)&&integer(split.path("samples"))&&number(split,"samples")>0&&integer(split.path("positives"))&&integer(split.path("negatives"))&&number(split,"positives")>0&&number(split,"negatives")>0&&number(split,"positives")+number(split,"negatives")==number(split,"samples")&&start!=null&&end!=null&&!start.isAfter(end),"时间分区须包含真实正负标签和明确时间");
            check(name.equals("test")?split.path("labelCutoff").isNull():date(split.path("labelCutoff"))!=null,"训练与验证分区须提供标签可用时点，测试分区的labelCutoff须为空");
            splits.add(split);samples+=number(split,"samples");positives+=number(split,"positives");negatives+=number(split,"negatives");
        }
        check(samples==number(dataset,"usableSamples")&&positives==number(dataset,"positiveLabels")&&negatives==number(dataset,"negativeLabels"),"时间分区样本与正负标签总数不一致");
        check(date(splits.get(0).path("end")).isBefore(date(splits.get(1).path("start")))&&date(splits.get(1).path("end")).isBefore(date(splits.get(2).path("start"))),"训练、验证与测试时间不得重叠");
        check(!date(splits.get(0).path("labelCutoff")).isAfter(date(splits.get(1).path("start")))&&!date(splits.get(1).path("labelCutoff")).isAfter(date(splits.get(2).path("start"))),"训练或验证标签在后续决策时尚不可得");
        var model=bundle.path("models").path("student");
        ExternalDeliveryModelSupport.validate(model,bundle.path("schemaVersion").asInt());
        if(bundle.path("schemaVersion").asInt()==2)ExternalDeliveryModelSupport.validateServing(bundle);
        for(String name:List.of("baseline","teacher","student")){
            var metrics=bundle.path("report").path("metrics").path(name);check(object(metrics),"缺少基线、教师或学生的真实测试指标");
            for(String key:List.of("precision","recall","f1","falsePositiveRate","rocAuc","prAuc","brier","threshold"))check(probability(metrics.path(key)),"缺少基线、教师或学生的真实测试指标");
            check(finite(metrics.path("logLoss"))&&metrics.path("logLoss").asDouble()>=0,"研究测试对数损失无效");
        }
        var examples=bundle.path("verification").path("examples");check(examples.isArray()&&examples.size()>0&&examples.size()<=3,"需要脱敏的跨运行时验证样例");
        for(var example:examples)check(object(example)&&integer(example.path("observedLabel"))&&Set.of(0L,1L).contains(example.path("observedLabel").asLong())&&probability(example.path("studentProbability"))&&probability(example.path("teacherProbability")),"研究验证样例无效");
        check(allMatched(verification(bundle)),"学生模型推理与训练导出结果不一致");
    }
    public double predict(JsonNode model,JsonNode features){return ExternalDeliveryModelSupport.predict(model,features);}
    private ArrayNode verification(JsonNode bundle){
        var results=json.createArrayNode();int i=0;
        for(var example:bundle.path("verification").path("examples")){
            double actual=predict(bundle.path("models").path("student"),example.path("features")),expected=example.path("studentProbability").asDouble();
            results.addObject().put("index",i++).put("actual",actual).put("expected",expected).put("matched",Math.abs(actual-expected)<=1e-7).set("observedLabel",example.path("observedLabel"));
        }
        return results;
    }
    private boolean allMatched(ArrayNode results){for(var result:results)if(!result.path("matched").asBoolean())return false;return true;}
    private static boolean object(JsonNode value){return value!=null&&value.isObject();}
    private static boolean finite(JsonNode value){return value!=null&&value.isNumber()&&Double.isFinite(value.asDouble());}
    private static boolean integer(JsonNode value){return finite(value)&&value.asDouble()>=0&&value.asDouble()<=MAX_SAFE_INTEGER&&Math.rint(value.asDouble())==value.asDouble();}
    private static boolean probability(JsonNode value){return finite(value)&&value.asDouble()>=0&&value.asDouble()<=1;}
    private static long number(JsonNode object,String field){return object.path(field).asLong();}
    private static Instant date(JsonNode value){
        if(value==null||!value.isTextual())return null;String text=value.asText();
        try{return Instant.parse(text);}catch(Exception ignored){}
        try{return OffsetDateTime.parse(text).toInstant();}catch(Exception ignored){}
        try{return LocalDateTime.parse(text).toInstant(ZoneOffset.UTC);}catch(Exception ignored){}
        try{return LocalDate.parse(text).atStartOfDay().toInstant(ZoneOffset.UTC);}catch(Exception ignored){return null;}
    }
    private static BusinessException invalid(String message){return new BusinessException(ErrorCode.PARAM_ERROR,message);}
    private static void check(boolean condition,String message){if(!condition)throw invalid(message);}
    public String artifactSha256(JsonNode bundle){return sha256(canonicalJson(bundle));}
    private static String sha256(String value){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));}
        catch(Exception ex){throw new IllegalStateException("研究工件摘要计算失败",ex);}
    }
    /** Matches JSON.stringify number formatting used by the edge API; text (including provenance times) is unchanged. */
    public String canonicalJson(JsonNode value){
        if(value==null||value.isNull())return "null";
        if(value.isNumber()){
            check(finite(value),"研究结果包含非有限数值");double n=value.asDouble();if(n==0)return "0";
            var decimal=BigDecimal.valueOf(n).stripTrailingZeros();double abs=Math.abs(n);
            if(abs>=1e-6&&abs<1e21)return decimal.toPlainString();
            String s=decimal.toString().toLowerCase(Locale.ROOT);int exponent=s.indexOf('e');
            if(exponent<0)return s;int power=Integer.parseInt(s.substring(exponent+1));return s.substring(0,exponent)+"e"+(power>=0?"+":"")+power;
        }
        if(value.isArray()){List<String> items=new ArrayList<>();for(var item:value)items.add(canonicalJson(item));return "["+String.join(",",items)+"]";}
        if(value.isObject()){
            List<String> keys=new ArrayList<>();value.fieldNames().forEachRemaining(keys::add);
            keys.sort((a,b)->{long ai=arrayIndex(a),bi=arrayIndex(b);return ai>=0&&bi>=0?Long.compare(ai,bi):ai>=0?-1:bi>=0?1:0;});
            List<String> fields=new ArrayList<>();for(String key:keys)fields.add(TextNode.valueOf(key).toString()+":"+canonicalJson(value.get(key)));return "{"+String.join(",",fields)+"}";
        }
        return value.toString();
    }
    private static long arrayIndex(String key){if(!key.matches("0|[1-9][0-9]{0,9}"))return -1;long value=Long.parseLong(key);return value<4294967295L?value:-1;}
}