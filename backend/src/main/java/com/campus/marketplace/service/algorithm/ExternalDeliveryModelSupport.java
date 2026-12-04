package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.exception.*;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.*;
import java.util.*;

/** 外部交付模型的两种固定JSON结构，不承担其他算法或通用模型注册。 */
final class ExternalDeliveryModelSupport {
    static final List<String> FEATURES=List.of("itemCount","estimatedDays","purchaseHour","purchaseWeekday","sellerCompletedCount","sellerLateRate","sellerMeanDeliveryDays","sellerMeanDelayDays","sellerCompleted30d","sellerLateRate30d");
    static final List<String> PHYSICAL_FEATURES=java.util.stream.Stream.concat(FEATURES.stream(),List.of("totalWeightKg","totalVolumeLiters","maxDimensionCm","sameState","distanceKm").stream()).toList();
    static List<String> featureNames(JsonNode model){List<String> names=new ArrayList<>();model.path("featureNames").forEach(n->names.add(n.asText()));return names;}
    private ExternalDeliveryModelSupport(){}
    static void validate(JsonNode model,int version){
        check(object(model)&&"float32".equals(model.path("inputPrecision").asText())&&probability(model.path("threshold")),"学生模型定义无效");
        var names=model.path("featureNames");check(names.isArray()&&names.size()>0&&names.size()<=24,"研究特征定义无效");Set<String> unique=new HashSet<>();
        for(var name:names)check(name.isTextual()&&name.asText().matches("[a-zA-Z][a-zA-Z0-9_]{0,63}")&&unique.add(name.asText()),"研究特征定义无效");
        boolean ensemble=version==2;
        if(ensemble){
            List<String> actual=new ArrayList<>();names.forEach(n->actual.add(n.asText()));
            check("additive_regression_trees".equals(model.path("type").asText())&&(FEATURES.equals(actual)||PHYSICAL_FEATURES.equals(actual)),"V2须使用规定的不含金额的十项或十五项交付特征");
            check(finite(model.path("baseValue"))&&Math.abs(model.path("baseValue").asDouble())<=1e6&&finite(model.path("learningRate"))&&model.path("learningRate").asDouble()>0&&model.path("learningRate").asDouble()<=1&&model.path("clip").isArray()&&model.path("clip").size()==2&&finite(model.path("clip").get(0))&&finite(model.path("clip").get(1))&&model.path("clip").get(0).asDouble()==0&&model.path("clip").get(1).asDouble()==1,"加性学生模型参数无效");
            check(model.path("trees").isArray()&&model.path("trees").size()>0&&model.path("trees").size()<=128,"学生集成树数量无效");
        }else check("regression_tree".equals(model.path("type").asText()),"不支持的学生模型");
        int total=0;
        for(var tree:ensemble?model.path("trees"):List.of(model)){
            var nodes=tree.path("nodes");check(object(tree)&&nodes.isArray()&&nodes.size()>0&&nodes.size()<=(ensemble?63:511)&&integer(tree.path("root"))&&tree.path("root").asLong()<nodes.size(),"研究模型树规模无效");
            total+=nodes.size();check(total<=(ensemble?4000:511),"学生模型总节点数过多");Set<Integer> seen=new HashSet<>();
            visit(nodes,tree.path("root"),names.size(),seen,0,ensemble);check(seen.size()==nodes.size(),"研究模型含不可达节点");
        }
    }
    private static void visit(JsonNode nodes,JsonNode index,int width,Set<Integer> seen,int depth,boolean ensemble){
        check(integer(index)&&index.asLong()<nodes.size()&&depth<=(ensemble?8:32),"研究模型树重复、循环或深度过大");int id=index.asInt();check(seen.add(id),"研究模型树重复、循环或深度过大");
        var node=nodes.get(id);check(object(node),"研究模型节点无效");
        if(node.has("value"))check(ensemble?finite(node.get("value"))&&Math.abs(node.get("value").asDouble())<=1e6:probability(node.get("value")),"研究叶节点无效");
        else{check(integer(node.path("featureIndex"))&&node.path("featureIndex").asLong()<width&&finite(node.path("threshold")),"研究分裂节点无效");visit(nodes,node.path("left"),width,seen,depth+1,ensemble);visit(nodes,node.path("right"),width,seen,depth+1,ensemble);}
    }
    static double predict(JsonNode model,JsonNode features){
        check(object(features),"请提供模型特征");var names=model.path("featureNames");double[] values=new double[names.size()];
        for(int i=0;i<values.length;i++){var value=features.path(names.get(i).asText());check(finite(value)&&Float.isFinite((float)value.asDouble()),"交付特征缺失或不是有限数值："+names.get(i).asText());values[i]=(float)value.asDouble();}
        if("regression_tree".equals(model.path("type").asText()))return evaluate(model,values);
        check("additive_regression_trees".equals(model.path("type").asText()),"不支持的学生模型");double sum=0;
        for(var tree:model.path("trees"))sum+=evaluate(tree,values);
        double result=model.path("baseValue").asDouble()+model.path("learningRate").asDouble()*sum;check(Double.isFinite(result),"学生模型输出无效");return Math.max(0,Math.min(1,result));
    }
    private static double evaluate(JsonNode tree,double[] values){
        var nodes=tree.path("nodes");int index=tree.path("root").asInt();
        for(int steps=0;steps<=nodes.size();steps++){var node=nodes.get(index);check(object(node),"学生模型节点不存在");if(node.has("value"))return node.get("value").asDouble();index=node.path(values[node.path("featureIndex").asInt()]<=node.path("threshold").asDouble()?"left":"right").asInt();}
        throw invalid("研究模型树存在循环");
    }
    static void validateServing(JsonNode bundle){
        var serving=bundle.path("serving");var specs=serving.path("features");var names=featureNames(bundle.path("models").path("student"));check(object(serving)&&"OLIST_DELIVERY".equals(serving.path("domain").asText()),"缺少外部交付预测数据域");
        check(specs.isArray()&&specs.size()==names.size(),"交付特征范围定义无效");Set<String> seen=new HashSet<>();
        for(var spec:specs)check(names.contains(spec.path("name").asText())&&seen.add(spec.path("name").asText())&&finite(spec.path("min"))&&finite(spec.path("max"))&&spec.path("min").asDouble()<=spec.path("max").asDouble()&&spec.path("unit").isTextual()&&spec.path("unit").asText().length()<=40,"交付特征范围定义无效");
        var cases=serving.path("cases");check(cases.isArray()&&cases.size()>0&&cases.size()<=50,"需要1至50条真实脱敏交付订单");seen.clear();
        for(var row:cases){
            check(object(row)&&row.path("id").isTextual()&&row.path("id").asText().matches("[a-zA-Z0-9_-]{1,80}")&&seen.add(row.path("id").asText()),"交付订单标识无效或重复");
            var observed=date(row.path("observedAt"));check(observed!=null&&!observed.isBefore(date(bundle.path("splits").path("test").path("start")))&&!observed.isAfter(date(bundle.path("splits").path("test").path("end")))&&integer(row.path("observedLabel"))&&row.path("observedLabel").asLong()<=1,"交付订单观察时间或实际标签无效");
            var features=row.path("features");check(object(features)&&features.size()==names.size(),"交付订单必须使用完整的决策时特征");for(String name:names)check(finite(features.path(name)),"交付订单必须使用完整的决策时特征");predict(bundle.path("models").path("student"),features);
        }
    }
    static boolean object(JsonNode node){return node!=null&&node.isObject();}
    static boolean finite(JsonNode node){return node!=null&&node.isNumber()&&Double.isFinite(node.asDouble());}
    static boolean integer(JsonNode node){return finite(node)&&node.asDouble()>=0&&node.asDouble()<=9007199254740991L&&Math.rint(node.asDouble())==node.asDouble();}
    static boolean probability(JsonNode node){return finite(node)&&node.asDouble()>=0&&node.asDouble()<=1;}
    static Instant date(JsonNode node){
        if(node==null||!node.isTextual())return null;String value=node.asText();
        try{return Instant.parse(value);}catch(Exception ignored){}
        try{return OffsetDateTime.parse(value).toInstant();}catch(Exception ignored){}
        try{return LocalDateTime.parse(value).toInstant(ZoneOffset.UTC);}catch(Exception ignored){}
        try{return LocalDate.parse(value).atStartOfDay().toInstant(ZoneOffset.UTC);}catch(Exception ignored){return null;}
    }
    static BusinessException invalid(String message){return new BusinessException(ErrorCode.PARAM_ERROR,message);}
    static void check(boolean ok,String message){if(!ok)throw invalid(message);}
}