package com.campus.marketplace.service.knowledge;

import com.campus.marketplace.common.entity.KnowledgeDocument;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.algorithm.GroundedModelClient;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.util.*;
import java.util.stream.Collectors;

@Service @RequiredArgsConstructor
public class KnowledgeRetrievalService {
    private static final double MIN_SCORE=0.45;
    private final KnowledgeDocumentRepository documents;private final KnowledgeChunkRepository chunks;private final KnowledgeRuntimeClient runtime;
    public record Hit(Long documentId,String generation,int chunkNo,String title,String text,String path,Integer pageNumber,double score){}
    public record SearchResult(String engine,String status,boolean vectorUsed,String message,List<Hit> hits,long elapsedMs){}
    public SearchResult retrieve(String question,int limit){
        String clean=question==null?"":question.trim();if(clean.isBlank()||clean.length()>600||limit<1||limit>10)throw new BusinessException(ErrorCode.INVALID_PARAM,"问题须为1至600字符，检索条数须为1至10");
        long start=System.nanoTime();List<KnowledgeDocument> published=documents.findByEnabledTrueAndStatus("READY");
        if(published.isEmpty())return result("EMPTY",false,"暂无已发布知识文档",List.of(),start);
        List<KnowledgeRuntimeClient.Generation> generations=published.stream().map(row->new KnowledgeRuntimeClient.Generation(row.getId(),row.getGeneration())).toList();
        Map<Long,String> allowed=published.stream().collect(Collectors.toMap(KnowledgeDocument::getId,KnowledgeDocument::getGeneration));
        try{
            var matches=runtime.search(GroundedModelClient.redact(clean),limit,generations);List<Hit> hits=new ArrayList<>();Set<String> seen=new HashSet<>();
            for(var match:matches){
                if(hits.size()>=limit)break;if(!Double.isFinite(match.score())||match.score()<MIN_SCORE||!Objects.equals(allowed.get(match.documentId()),match.generation())||!seen.add(match.documentId()+":"+match.chunkNo()))continue;
                var document=documents.findById(match.documentId()).orElse(null);
                if(!visible(document,match.generation()))continue;
                chunks.findByDocumentIdAndChunkNo(match.documentId(),match.chunkNo()).ifPresent(chunk->hits.add(new Hit(document.getId(),document.getGeneration(),chunk.getChunkNo(),document.getTitle(),chunk.getText(),"/pages/knowledge/detail?id="+document.getId(),chunk.getPageNumber(),match.score())));
            }
            return revalidate(result(hits.isEmpty()?"EMPTY":"READY",true,hits.isEmpty()?"没有匹配的已发布知识片段":"已检索本地向量知识库",List.copyOf(hits),start));
        }catch(Exception ex){return result("UNAVAILABLE",false,"知识检索暂不可用，仍可参考平台规则与实时交易记录",List.of(),start);}
    }
    /** 模型可能等待数秒；答复前再次检查发布状态和索引代次。 */
    public SearchResult revalidate(SearchResult result){
        if(result==null)return new SearchResult("QDRANT","UNAVAILABLE",false,"知识检索暂不可用",List.of(),0);
        if(result.hits().isEmpty())return result;
        Map<Long,KnowledgeDocument> current=documents.findAllById(result.hits().stream().map(Hit::documentId).distinct().toList()).stream().collect(Collectors.toMap(KnowledgeDocument::getId,row->row));
        List<Hit> available=result.hits().stream().filter(hit->visible(current.get(hit.documentId()),hit.generation())).toList();
        return new SearchResult(result.engine(),available.isEmpty()?"EMPTY":result.status(),result.vectorUsed(),available.size()==result.hits().size()?result.message():"知识发布状态已变化，已移除失效引用",available,result.elapsedMs());
    }
    private static boolean visible(KnowledgeDocument row,String generation){return row!=null&&row.isEnabled()&&"READY".equals(row.getStatus())&&Objects.equals(row.getGeneration(),generation);}
    private static SearchResult result(String status,boolean used,String message,List<Hit> hits,long start){return new SearchResult("QDRANT",status,used,message,hits,(System.nanoTime()-start)/1_000_000);}
}
