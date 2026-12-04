package com.campus.marketplace.service.algorithm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.util.*;
import java.util.regex.Pattern;

/** Fixed, source-attributed external URL warning model. Never changes credit. */
public final class UrlRiskSupport {
    private UrlRiskSupport() {}
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final JsonNode BUNDLE = load("url-risk-model.json");
    private static final JsonNode PROOF = load("url-risk-source-verification.json");
    private static final boolean ENABLED = valid(BUNDLE);
    private static final Pattern URLS = Pattern.compile("(?:https?://|www\\.)[^\\s<>\"'，。；、！？（）【】]+",Pattern.CASE_INSENSITIVE);
    private static JsonNode load(String name) {
        try(var in=UrlRiskSupport.class.getResourceAsStream("/models/"+name)) {
            if(in==null) throw new IllegalStateException("Missing URL risk artifact: "+name);
            return JSON.readTree(in);
        } catch(Exception ex) { throw new IllegalStateException("Cannot load URL risk artifact",ex); }
    }
    private static boolean measured(JsonNode m) {
        double tp=m.path("tp").asDouble(-1),fp=m.path("fp").asDouble(-1),tn=m.path("tn").asDouble(-1),fn=m.path("fn").asDouble(-1);
        return tp>=0&&fp>=0&&tn>=0&&fn>=0&&Math.abs(m.path("precision").asDouble()-tp/Math.max(1,tp+fp))<1e-10
            &&Math.abs(m.path("recall").asDouble()-tp/Math.max(1,tp+fn))<1e-10
            &&Math.abs(m.path("falsePositiveRate").asDouble()-fp/Math.max(1,fp+tn))<1e-10;
    }
    static boolean valid(JsonNode b) {
        var m=b.path("model");var r=b.path("report");var s=r.path("servingTest");var t=r.path("test");var d=r.path("deepPathBenign");
        if(b.path("schemaVersion").asInt()!=3||!b.path("scope").asText().equals("EXTERNAL_LINK_WARNING_ONLY")
            ||!r.path("release").path("passed").asBoolean()||r.path("registeredDomainOverlap").asInt(-1)!=0||r.path("testEvaluations").asInt()!=1
            ||!measured(s)||!measured(t)||s.path("precision").asDouble()<.98||s.path("recall").asDouble()<.1||s.path("falsePositiveRate").asDouble()>.001
            ||t.path("precision").asDouble()<.9||t.path("recall").asDouble()<.5||t.path("f1").asDouble()<.65||t.path("falsePositiveRate").asDouble()>.05
            ||d.path("testSamples").asInt()<1000||d.path("classificationFalsePositiveRate").asDouble()>.05||d.path("servingFalsePositiveRate").asDouble()>.002
            ||!m.path("type").asText().equals("hashed_char_logistic")||m.path("hashDimensions").asInt()!=8192||m.path("ngramMin").asInt()!=3||m.path("ngramMax").asInt()!=5
            ||!m.path("normalization").asText().equals("l2")||m.path("weights").size()!=8192||!Double.isFinite(m.path("intercept").asDouble(Double.NaN))
            ||m.path("threshold").asDouble()<=0||m.path("threshold").asDouble()>=1||m.path("threshold").asDouble()!=s.path("threshold").asDouble())return false;
        for(var w:m.path("weights"))if(!w.isNumber()||!Double.isFinite(w.asDouble()))return false;
        return true;
    }
    public static Map<String,Object> status() {
        Map<String,Object> result=new LinkedHashMap<>();result.put("enabled",ENABLED);
        for(String name:List.of("scope","license","sourceRevision","trainedAt","calibratedAt"))result.put(name,BUNDLE.path(name).asText());
        result.put("version",BUNDLE.path("sourceType").asText());result.put("source",BUNDLE.path("citation").asText());result.put("sourceUrl",BUNDLE.path("landingUrl").asText());
        result.put("rawRows",BUNDLE.at("/dataset/rawRows").asInt());result.put("trainingRows",BUNDLE.at("/dataset/splits/train/samples").asInt());result.put("testRows",BUNDLE.at("/dataset/splits/test/samples").asInt());
        result.put("sourceVerificationRows",PROOF.path("checks").asInt());result.put("humanCampusReviews",0);result.put("creditImpact",false);
        result.put("metrics",BUNDLE.at("/report/servingTest"));result.put("classificationMetrics",BUNDLE.at("/report/test"));result.put("deepPathBenign",BUNDLE.at("/report/deepPathBenign"));
        result.put("previousTestReusedAsCalibration",true);result.put("temporalForwardValidation",false);result.put("campusDomainValidationAvailable",false);return result;
    }
    public static JsonNode proof(){return PROOF;}
    // ASCII canonical URLs only. Ambiguous/noncanonical forms are marked unscored,
    // instead of silently producing features that differ from WHATWG URL in Workers.
    static String normalized(String input) {
        if(input==null||input.length()>2048||input.chars().anyMatch(c->c<33||c>126)||input.contains("\\"))return null;
        try {
            URI u=new URI(input);String scheme=u.getScheme(),host=u.getHost();
            if(scheme==null||!Set.of("http","https").contains(scheme.toLowerCase(Locale.ROOT))||host==null||host.startsWith("[")
                ||u.getPort()!=-1&&u.getPort()!=80&&u.getPort()!=443)return null;
            String path=u.getRawPath();if(path==null||path.isEmpty())path="/";
            if(!new URI(path).normalize().toString().equals(path)||path.toLowerCase(Locale.ROOT).matches(".*(?:^|/)(?:%2e|\\.)(?:%2e|\\.)?(?:/|$).*"))return null;
            return ((u.getRawUserInfo()==null||u.getRawUserInfo().isEmpty()?"":"userinfo@")+host.replaceFirst("(?i)^www\\.","")+path
                +(u.getRawQuery()==null||u.getRawQuery().isEmpty()?"":"?"+u.getRawQuery())
                +(u.getRawFragment()==null||u.getRawFragment().isEmpty()?"":"#"+u.getRawFragment())).toLowerCase(Locale.ROOT);
        }catch(Exception ex){return null;}
    }
    // MurmurHash3 x86_32, Austin Appleby; parity with sklearn FeatureHasher.
    static int hash(String text) {
        int h=0,i=0,k=0,len=text.length();
        for(;i+4<=len;i+=4){k=text.charAt(i)|(text.charAt(i+1)<<8)|(text.charAt(i+2)<<16)|(text.charAt(i+3)<<24);k*=0xcc9e2d51;k=Integer.rotateLeft(k,15);k*=0x1b873593;h^=k;h=Integer.rotateLeft(h,13);h=h*5+0xe6546b64;}
        k=0;int rest=len-i;if(rest>=3)k^=text.charAt(i+2)<<16;if(rest>=2)k^=text.charAt(i+1)<<8;
        if(rest>=1){k^=text.charAt(i);k*=0xcc9e2d51;k=Integer.rotateLeft(k,15);k*=0x1b873593;h^=k;}
        h^=len;h^=h>>>16;h*=0x85ebca6b;h^=h>>>13;h*=0xc2b2ae35;h^=h>>>16;return h;
    }
    public static Double score(String url) {
        String text=normalized(url);if(!ENABLED||text==null)return null;
        int[] counts=new int[8192];
        for(int n=3;n<=5;n++)for(int i=0;i+n<=text.length();i++)counts[(int)(Math.abs((long)hash(text.substring(i,i+n)))%8192)]++;
        double norm=0;for(int c:counts)norm+=(double)c*c;norm=Math.sqrt(norm);double logit=BUNDLE.at("/model/intercept").asDouble();
        if(norm>0)for(int i=0;i<8192;i++)if(counts[i]>0)logit+=BUNDLE.at("/model/weights").get(i).asDouble()*(float)(counts[i]/norm);
        return 1/(1+Math.exp(-Math.max(-40,Math.min(40,logit))));
    }
    public static Map<String,Object> assess(String title,String description) {
        var matcher=URLS.matcher(Objects.toString(title,"")+"\n"+Objects.toString(description,""));Set<String> urls=new LinkedHashSet<>();
        while(matcher.find()&&urls.size()<5){String u=matcher.group().replaceAll("[).,;!?]+$","");urls.add(u.regionMatches(true,0,"www.",0,4)?"https://"+u:u);}
        List<Map<String,Object>> links=new ArrayList<>();int unsupported=0;boolean flagged=false;
        for(String url:urls){Double value=score(url);if(value==null){unsupported++;continue;}String host=URI.create(url).getHost().toLowerCase(Locale.ROOT);boolean hit=value>=BUNDLE.at("/model/threshold").asDouble();flagged|=hit;links.add(Map.of("host",host,"score",value,"flagged",hit));}
        return Map.of("enabled",ENABLED,"version",BUNDLE.path("sourceType").asText(),"checked",links.size(),"unsupported",unsupported,"internal",0,"flagged",flagged,"links",links,"scope","EXTERNAL_LINK_WARNING_ONLY","creditImpact",false);
    }
}
