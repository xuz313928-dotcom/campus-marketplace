package com.campus.marketplace.service.algorithm;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import java.util.*;
@Service
public class PlatformKnowledge {
    public record Rule(String id,String title,String text,String path) {}
    private final List<Rule> rules;
    private final String version;
    public PlatformKnowledge(ObjectMapper json) {
        try(var in=new ClassPathResource("knowledge/platform-rules.json").getInputStream()){
            var tree=json.readTree(in);version=tree.path("version").asText();rules=Arrays.asList(json.treeToValue(tree.get("rules"),Rule[].class));
        }catch(Exception e){throw new IllegalStateException("平台规则知识库无法读取",e);}
    }
    public String version(){return version;}
    public List<Rule> all(){return List.copyOf(rules);}
    /** 本地中文二元词袋 TF-IDF 余弦检索，无远程嵌入或第三方数据上传。 */
    public List<Rule> retrieve(String question,int limit){
        Map<String,Integer> q=tokens(question);if(q.isEmpty())return List.of();
        Map<String,Integer> df=new HashMap<>();List<Map<String,Integer>> docs=new ArrayList<>();
        for(Rule r:rules){var terms=tokens(r.title()+" "+r.text());docs.add(terms);terms.keySet().forEach(t->df.merge(t,1,Integer::sum));}
        record Scored(Rule rule,double score){}
        List<Scored> scores=new ArrayList<>();
        for(int i=0;i<rules.size();i++){
            double dot=0,nq=0,nd=0;Set<String> terms=new HashSet<>(q.keySet());terms.addAll(docs.get(i).keySet());
            for(String t:terms){double idf=1+Math.log((rules.size()+1.0)/(df.getOrDefault(t,0)+1.0));
                double a=q.getOrDefault(t,0)*idf,b=docs.get(i).getOrDefault(t,0)*idf;dot+=a*b;nq+=a*a;nd+=b*b;}
            double similarity=nq==0||nd==0?0:dot/Math.sqrt(nq*nd);
            if(similarity>0)scores.add(new Scored(rules.get(i),similarity));
        }
        return scores.stream().sorted(Comparator.comparingDouble(Scored::score).reversed().thenComparing(s->s.rule().id()))
            .limit(Math.max(1,Math.min(limit,5))).map(Scored::rule).toList();
    }
    private static Map<String,Integer> tokens(String s){
        String clean=s==null?"":s.toLowerCase(Locale.ROOT).replaceAll("[\\p{P}\\s]+"," ");
        Map<String,Integer> out=new HashMap<>();
        for(String part:clean.split(" ")){
            if(part.length()==1)out.merge(part,1,Integer::sum);
            else for(int i=0;i<part.length()-1;i++)out.merge(part.substring(i,i+2),1,Integer::sum);
        }
        return out;
    }
}
