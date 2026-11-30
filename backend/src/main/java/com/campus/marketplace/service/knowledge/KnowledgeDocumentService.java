package com.campus.marketplace.service.knowledge;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import jakarta.annotation.PreDestroy;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.*;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Supplier;
import static com.campus.marketplace.service.knowledge.KnowledgeDtos.*;

@Service
public class KnowledgeDocumentService {
    private final KnowledgeDocumentRepository documents;private final KnowledgeChunkRepository chunks;
    private final KnowledgeDocumentParser parser;private final KnowledgeRuntimeClient runtime;private final CreditPolicy clock;private final PlatformTransactionManager transactions;
    private final ThreadPoolExecutor executor=new ThreadPoolExecutor(1,1,30,TimeUnit.SECONDS,new ArrayBlockingQueue<>(16),r->{Thread thread=new Thread(r,"knowledge-indexer");thread.setDaemon(true);return thread;},new ThreadPoolExecutor.AbortPolicy());
    private final Set<String> scheduled=ConcurrentHashMap.newKeySet();
    public KnowledgeDocumentService(KnowledgeDocumentRepository documents,KnowledgeChunkRepository chunks,KnowledgeDocumentParser parser,KnowledgeRuntimeClient runtime,CreditPolicy clock,PlatformTransactionManager transactions){
        this.documents=documents;this.chunks=chunks;this.parser=parser;this.runtime=runtime;this.clock=clock;this.transactions=transactions;
    }
    private <T>T tx(Supplier<T> work){var template=new TransactionTemplate(transactions);template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);return template.execute(status->work.get());}
    public Status status(Long admin){
        requireAdmin(admin);var health=runtime.health();return tx(()->new Status(health.ready(),health.engine(),health.model(),health.dimensions(),documents.count(),documents.countByEnabledTrueAndStatus("READY"),chunks.count(),documents.countByStatus("INDEXING"),health.message(),KnowledgeDocumentParser.MAX_UPLOAD_BYTES,KnowledgeDocumentParser.TYPES));
    }
    public Page<Doc> list(Long admin,int page,int size){requireAdmin(admin);if(page<0||size<1||size>50)throw invalid("分页参数无效");return tx(()->documents.findAll(PageRequest.of(page,size,Sort.by(Sort.Direction.DESC,"updatedAt","id"))).map(KnowledgeDocumentService::doc));}
    public Doc upload(Long admin,String title,String requestId,MultipartFile file){
        requireAdmin(admin);String cleanTitle=title==null?"":title.trim();if(cleanTitle.isBlank()||cleanTitle.length()>200||cleanTitle.chars().anyMatch(Character::isISOControl))throw invalid("标题须为1至200个字符且不能换行");
        if(requestId==null||!requestId.matches("[A-Za-z0-9:_-]{1,64}"))throw invalid("上传请求编号无效");
        var parsed=parser.parse(file);KnowledgeDocument row;
        try{row=tx(()->{
            var existing=documents.findByCreatedByAndClientRequestId(admin,requestId);if(existing.isPresent())return sameUpload(existing.get(),cleanTitle,parsed.sha256());
            KnowledgeDocument created=new KnowledgeDocument();created.setTitle(cleanTitle);created.setFilename(parsed.filename());created.setSha256(parsed.sha256());
            created.setRevision(UUID.randomUUID().toString());created.setGeneration(UUID.randomUUID().toString());created.setStatus("INDEXING");created.setEnabled(false);created.setChunkCount(parsed.chunks().size());created.setIndexedChunkCount(0);created.setCreatedBy(admin);created.setClientRequestId(requestId);created.setCreatedAt(clock.now());created.setUpdatedAt(clock.now());documents.saveAndFlush(created);
            for(Chunk part:parsed.chunks()){KnowledgeChunk chunk=new KnowledgeChunk();chunk.setDocumentId(created.getId());chunk.setChunkNo(part.chunkNo());chunk.setText(part.text());chunk.setPageNumber(part.pageNumber());chunks.save(chunk);}return created;
        });}catch(DataIntegrityViolationException race){row=tx(()->documents.findByCreatedByAndClientRequestId(admin,requestId).map(existing->sameUpload(existing,cleanTitle,parsed.sha256())).orElseThrow(()->race));}
        Long id=row.getId();if("INDEXING".equals(row.getStatus()))enqueue(id,row.getGeneration());return tx(()->doc(find(id)));
    }
    private static KnowledgeDocument sameUpload(KnowledgeDocument row,String title,String hash){if(!row.getTitle().equals(title)||!row.getSha256().equals(hash))throw invalid("上传请求编号已使用，请勿修改文件或标题后重试");return row;}
    public Detail detail(Long admin,Long id){requireAdmin(admin);return tx(()->new Detail(doc(find(id)),parts(id)));}
    public Published published(Long viewer,Long id){
        if(viewer==null||viewer<=0)throw new BusinessException(ErrorCode.UNAUTHORIZED,"请先登录");
        return tx(()->{KnowledgeDocument row=find(id);if(!row.isEnabled()||!"READY".equals(row.getStatus()))throw missing();return new Published(String.valueOf(row.getId()),row.getTitle(),row.getRevision(),row.getUpdatedAt(),parts(id));});
    }
    public Doc index(Long admin,Long id,String expectedRevision){
        requireAdmin(admin);KnowledgeDocument row=tx(()->{KnowledgeDocument current=locked(id);revision(current,expectedRevision);
            if("INDEXING".equals(current.getStatus()))return current;
            current.setEnabled(false);current.setStatus("INDEXING");current.setError(null);current.setIndexedChunkCount(0);current.setGeneration(UUID.randomUUID().toString());touch(current);documents.save(current);return current;});
        enqueue(row.getId(),row.getGeneration());return tx(()->doc(find(id)));
    }
    public Doc enabled(Long admin,Long id,Boolean enabled,String expectedRevision){
        requireAdmin(admin);if(enabled==null)throw invalid("请选择启用状态");return tx(()->{KnowledgeDocument row=locked(id);revision(row,expectedRevision);
            if(enabled&&(!"READY".equals(row.getStatus())||row.getIndexedChunkCount()!=row.getChunkCount()))throw invalid("只有当前版本完整索引成功后才能发布");
            if(row.isEnabled()!=enabled){row.setEnabled(enabled);touch(row);documents.save(row);}return doc(row);});
    }
    @EventListener(ApplicationReadyEvent.class)
    public void recoverInterrupted(){for(KnowledgeDocument row:tx(()->documents.findByStatus("INDEXING")))enqueue(row.getId(),row.getGeneration());}
    private void enqueue(Long id,String generation){
        String key=id+":"+generation;if(!scheduled.add(key))return;
        try{executor.execute(()->{try{build(id,generation);}finally{scheduled.remove(key);}});}
        catch(RejectedExecutionException full){scheduled.remove(key);finish(id,generation,0,"索引队列已满，请稍后点击重新索引");}
    }
    void build(Long id,String generation){
        try{
            List<Chunk> input=tx(()->{KnowledgeDocument row=find(id);if(!generation.equals(row.getGeneration())||!"INDEXING".equals(row.getStatus()))return List.of();
                String title=row.getTitle();int end=Math.min(title.length(),80);if(end<title.length()&&Character.isHighSurrogate(title.charAt(end-1)))end--;String prefix=title.substring(0,end)+"\n";
                return parts(id).stream().map(part->new Chunk(part.chunkNo(),prefix+part.text(),part.pageNumber())).toList();});
            if(input.isEmpty())return;var indexed=runtime.index(id,generation,input);finish(id,generation,indexed.indexedChunks(),null);
        }catch(Exception ex){finish(id,generation,0,"索引未完成，请检查本地知识服务后重试");}
    }
    private void finish(Long id,String generation,int count,String error){
        tx(()->{KnowledgeDocument row=locked(id);if(!generation.equals(row.getGeneration())||!"INDEXING".equals(row.getStatus()))return null;
            boolean complete=error==null&&count==row.getChunkCount();row.setStatus(complete?"READY":"FAILED");row.setError(complete?null:Objects.requireNonNullElse(error,"索引数量与文档分块不一致，请重试"));row.setIndexedChunkCount(complete?count:0);row.setEnabled(false);touch(row);documents.save(row);return null;});
    }
    @PreDestroy public void shutdown(){executor.shutdownNow();try{executor.awaitTermination(5,TimeUnit.SECONDS);}catch(InterruptedException ex){Thread.currentThread().interrupt();}}
    private List<Chunk> parts(Long id){return chunks.findByDocumentIdOrderByChunkNoAsc(id).stream().map(row->new Chunk(row.getChunkNo(),row.getText(),row.getPageNumber())).toList();}
    private KnowledgeDocument find(Long id){if(id==null||id<=0)throw missing();return documents.findById(id).orElseThrow(KnowledgeDocumentService::missing);}
    private KnowledgeDocument locked(Long id){if(id==null||id<=0)throw missing();return documents.lockById(id).orElseThrow(KnowledgeDocumentService::missing);}
    private void touch(KnowledgeDocument row){row.setRevision(UUID.randomUUID().toString());row.setUpdatedAt(clock.now());}
    private static void revision(KnowledgeDocument row,String expected){if(!Objects.equals(row.getRevision(),expected))throw invalid("文档已变化，请刷新后重新操作");}
    private static Doc doc(KnowledgeDocument row){return new Doc(String.valueOf(row.getId()),row.getTitle(),row.getFilename(),row.getRevision(),row.getStatus(),row.isEnabled(),row.getChunkCount(),row.getIndexedChunkCount(),row.getError(),row.getUpdatedAt());}
    private static void requireAdmin(Long admin){if(admin==null||admin<=0)throw new BusinessException(ErrorCode.UNAUTHORIZED,"请先登录");if(!SecurityUtil.hasRole("ADMIN")&&!SecurityUtil.hasRole("SUPER_ADMIN"))throw new BusinessException(ErrorCode.FORBIDDEN,"需要管理员权限");}
    private static BusinessException invalid(String message){return new BusinessException(ErrorCode.INVALID_PARAM,message);}
    private static BusinessException missing(){return new BusinessException(ErrorCode.NOT_FOUND,"知识文档不存在或尚未发布");}
}
