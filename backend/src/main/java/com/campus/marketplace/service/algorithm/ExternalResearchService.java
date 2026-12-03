package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.ExternalResearchArtifact;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.ExternalResearchArtifactRepository;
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

    @Transactional(readOnly=true) public ObjectNode status(){
        return artifacts.findFirstByOrderByIdDesc().map(this::view).orElseGet(()->json.createObjectNode().put("available",false).put("activeForCampusRisk",false));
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
        check(integer(bundle.path("schemaVersion"))&&bundle.path("schemaVersion").asLong()==1&&SOURCE.equals(bundle.path("sourceType").asText()),"不支持的研究数据版本");
        check("source_observed_delivery".equals(bundle.path("labelSource").asText())&&"teacher_probability".equals(bundle.path("distillationTargets").asText())&&USAGE.equals(bundle.path("usage").asText()),"必须区分真实交付标签、教师软目标和研究用途");
        var sources=bundle.path("provenance").path("sources");check(sources.isArray()&&sources.size()==2,"需要订单表与订单商品表两份真实来源");
        Map<String,JsonNode> files=new HashMap<>();
        for(var source:sources){
            URI url;try{url=URI.create(source.path("url").asText());}catch(Exception ex){throw invalid("数据来源地址无效");}
            String path=url.getPath(),filename=path==null?"":path.substring(path.lastIndexOf('/')+1);
            check("https".equals(url.getScheme())&&"www.kaggle.com".equals(url.getHost())&&url.getUserInfo()==null&&path.equals("/api/v1/datasets/download/olistbr/brazilian-ecommerce/"+filename)&&Set.of("olist_orders_dataset.csv","olist_order_items_dataset.csv").contains(filename),"仅接受Olist原发布者的订单与商品表");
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
        check(object(model)&&"regression_tree".equals(model.path("type").asText())&&"float32".equals(model.path("inputPrecision").asText())&&probability(model.path("threshold")),"不支持的蒸馏学生模型");
        var names=model.path("featureNames");check(names.isArray()&&names.size()>0&&names.size()<=24,"研究特征定义无效");Set<String> unique=new HashSet<>();
        for(var name:names)check(name.isTextual()&&name.asText().matches("[a-zA-Z][a-zA-Z0-9_]{0,63}")&&unique.add(name.asText()),"研究特征定义无效");
        var nodes=model.path("nodes");check(nodes.isArray()&&nodes.size()>0&&nodes.size()<=511&&integer(model.path("root"))&&model.path("root").asLong()<nodes.size(),"研究模型树规模无效");
        Set<Integer> seen=new HashSet<>();visit(nodes,model.path("root"),names.size(),seen,0);check(seen.size()==nodes.size(),"研究模型含不可达节点");
        for(String name:List.of("baseline","teacher","student")){
            var metrics=bundle.path("report").path("metrics").path(name);check(object(metrics),"缺少基线、教师或学生的真实测试指标");
            for(String key:List.of("precision","recall","f1","falsePositiveRate","rocAuc","prAuc","brier","threshold"))check(probability(metrics.path(key)),"缺少基线、教师或学生的真实测试指标");
            check(finite(metrics.path("logLoss"))&&metrics.path("logLoss").asDouble()>=0,"研究测试对数损失无效");
        }
        var examples=bundle.path("verification").path("examples");check(examples.isArray()&&examples.size()>0&&examples.size()<=3,"需要脱敏的跨运行时验证样例");
        for(var example:examples)check(object(example)&&integer(example.path("observedLabel"))&&Set.of(0L,1L).contains(example.path("observedLabel").asLong())&&probability(example.path("studentProbability"))&&probability(example.path("teacherProbability")),"研究验证样例无效");
        check(allMatched(verification(bundle)),"学生模型推理与训练导出结果不一致");
    }
    private void visit(JsonNode nodes,JsonNode index,int width,Set<Integer> seen,int depth){
        check(integer(index)&&index.asLong()<nodes.size()&&depth<=32,"研究模型树重复、循环或深度过大");
        int id=index.asInt();check(seen.add(id),"研究模型树重复、循环或深度过大");var node=nodes.get(id);check(object(node),"研究模型节点无效");
        if(node.has("value"))check(probability(node.get("value")),"研究叶节点不是有效概率");
        else{check(integer(node.path("featureIndex"))&&node.path("featureIndex").asLong()<width&&finite(node.path("threshold")),"研究分裂节点无效");visit(nodes,node.path("left"),width,seen,depth+1);visit(nodes,node.path("right"),width,seen,depth+1);}
    }
    public double predict(JsonNode model,JsonNode features){
        check(object(features),"请提供研究模型特征");var names=model.path("featureNames");double[] values=new double[names.size()];
        for(int i=0;i<values.length;i++){var value=features.path(names.get(i).asText());check(finite(value),"研究特征缺失或不是有限数值："+names.get(i).asText());values[i]=(float)value.asDouble();}
        var nodes=model.path("nodes");int index=model.path("root").asInt();
        for(int steps=0;steps<=nodes.size();steps++){
            var node=nodes.get(index);check(node!=null,"研究模型节点无效");if(node.has("value"))return node.get("value").asDouble();
            index=node.path(values[node.path("featureIndex").asInt()]<=node.path("threshold").asDouble()?"left":"right").asInt();
        }
        throw invalid("研究模型树存在循环");
    }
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