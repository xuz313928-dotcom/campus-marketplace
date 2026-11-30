package com.campus.marketplace.service.knowledge;

import com.fasterxml.jackson.databind.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.net.URI;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;

/** 固定本机边车：模型与向量均在本地，不接受浏览器提交的目标地址。 */
@Component
public class KnowledgeRuntimeClient {
    private final URI base;private final String token;private final ObjectMapper json;private final HttpClient http;
    public record Health(boolean ready,String engine,String model,Integer dimensions,String collection,long pointCount,String message){}
    public record Generation(Long documentId,String generation){}
    public record Match(Long documentId,String generation,int chunkNo,double score){}
    public record Indexed(int indexedChunks,String model,int dimensions){}
    public KnowledgeRuntimeClient(@Value("${knowledge.runtime-url:${KNOWLEDGE_RUNTIME_URL:http://127.0.0.1:8230}}") String url,
                                  @Value("${knowledge.runtime-token:${KNOWLEDGE_RUNTIME_TOKEN:}}") String token,ObjectMapper json){
        URI candidate=URI.create(url);String host=candidate.getHost();
        if(!"http".equals(candidate.getScheme())||host==null||!Set.of("127.0.0.1","localhost","[::1]","::1").contains(host)||candidate.getUserInfo()!=null||candidate.getQuery()!=null||candidate.getFragment()!=null||!(candidate.getPath().isEmpty()||candidate.getPath().equals("/")))
            throw new IllegalArgumentException("知识运行服务必须为固定本机HTTP地址");
        this.base=URI.create(url.endsWith("/")?url.substring(0,url.length()-1):url);this.token=token==null?"":token.trim();this.json=json;
        http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build();
    }
    public Health health(){
        try{JsonNode data=call("/health",null,Duration.ofSeconds(4));boolean ready=data.path("ready").asBoolean(false)&&"QDRANT".equals(data.path("engine").asText());
            return new Health(ready,"QDRANT",data.path("model").asText(""),data.path("dimensions").isInt()?data.path("dimensions").asInt():null,data.path("collection").asText(""),Math.max(0,data.path("pointCount").asLong()),ready?"本地向量知识库已就绪":"本地向量知识库尚未就绪，请检查模型加载与向量服务");
        }catch(Exception ex){return new Health(false,"QDRANT","",null,"",0,token.isBlank()?"知识服务认证尚未配置":"知识服务暂不可用，请检查本地运行服务");}
    }
    public Indexed index(Long documentId,String generation,List<KnowledgeDtos.Chunk> chunks){
        var data=call("/index",Map.of("documentId",documentId,"generation",generation,"chunks",chunks.stream().map(c->Map.of("chunkNo",c.chunkNo(),"text",c.text())).toList()),Duration.ofMinutes(5));
        int count=data.path("indexedChunks").asInt(-1),dimensions=data.path("dimensions").asInt(0);
        if(count!=chunks.size()||dimensions<1||dimensions>8192||data.path("model").asText().isBlank())throw unavailable();
        return new Indexed(count,data.path("model").asText(),dimensions);
    }
    public List<Match> search(String question,int limit,List<Generation> generations){
        JsonNode data=call("/search",Map.of("question",question,"limit",limit,"generations",generations),Duration.ofSeconds(5));
        if(!data.path("hits").isArray()||data.path("hits").size()>100)throw unavailable();
        List<Match> hits=new ArrayList<>();
        for(JsonNode item:data.path("hits")){
            if(!item.path("documentId").canConvertToLong()||!item.path("chunkNo").isInt()||!item.path("score").isNumber())throw unavailable();
            long id=item.path("documentId").asLong();int number=item.path("chunkNo").asInt();double score=item.path("score").asDouble();String generation=item.path("generation").asText();
            if(id<=0||number<0||!Double.isFinite(score)||generation.length()>64||generation.isBlank())throw unavailable();
            hits.add(new Match(id,generation,number,score));
        }
        return hits;
    }
    public JsonNode searchImages(byte[] image,List<Map<String,Object>> candidates){
        return call("/images/search",Map.of("image",Base64.getEncoder().encodeToString(image),"candidates",candidates),Duration.ofSeconds(110));
    }
    private JsonNode call(String path,Object body,Duration timeout){
        if(token.isBlank())throw unavailable();
        try{
            var request=HttpRequest.newBuilder(base.resolve(path)).timeout(timeout).header("X-Knowledge-Token",token).header("Content-Type","application/json");
            if(body==null)request.GET();else request.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
            var response=http.send(request.build(),info->new BoundedBody());
            if(response.statusCode()!=200)throw unavailable();JsonNode node=json.readTree(response.body());if(node==null||!node.isObject())throw unavailable();return node;
        }catch(InterruptedException ex){Thread.currentThread().interrupt();throw unavailable();}
        catch(Exception ex){throw unavailable();}
    }
    /** 完整响应受请求超时限制，同时在读取过程中限制大小，而非先无限读入内存。 */
    private static final class BoundedBody implements HttpResponse.BodySubscriber<byte[]> {
        private final HttpResponse.BodySubscriber<byte[]> delegate=HttpResponse.BodySubscribers.ofByteArray();
        private Flow.Subscription subscription;private int size;
        @Override public CompletionStage<byte[]> getBody(){return delegate.getBody();}
        @Override public void onSubscribe(Flow.Subscription subscription){this.subscription=subscription;delegate.onSubscribe(subscription);}
        @Override public void onNext(List<ByteBuffer> items){
            for(ByteBuffer item:items){size+=item.remaining();if(size>2*1024*1024){subscription.cancel();delegate.onError(unavailable());return;}}
            delegate.onNext(items);
        }
        @Override public void onError(Throwable error){delegate.onError(error);}
        @Override public void onComplete(){delegate.onComplete();}
    }
    private static IllegalStateException unavailable(){return new IllegalStateException("知识运行服务未完成请求，请稍后重试");}
}
