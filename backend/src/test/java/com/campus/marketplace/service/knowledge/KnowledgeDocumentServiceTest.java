package com.campus.marketplace.service.knowledge;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.*;
import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.BooleanSupplier;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static com.campus.marketplace.service.knowledge.KnowledgeDtos.*;

@SpringJUnitConfig(KnowledgeDocumentServiceTest.Config.class)
class KnowledgeDocumentServiceTest {
    @Autowired KnowledgeDocumentRepository documents;@Autowired KnowledgeChunkRepository chunks;@Autowired PlatformTransactionManager transactions;
    KnowledgeRuntimeClient runtime;KnowledgeDocumentService service;KnowledgeRetrievalService retrieval;
    final CreditPolicy clock=new CreditPolicy(Clock.fixed(Instant.parse("2026-10-27T04:00:00Z"),ZoneId.of("Asia/Shanghai")));
    @BeforeEach void setup(){
        tx(()->{chunks.deleteAllInBatch();documents.deleteAllInBatch();});admin();runtime=mock(KnowledgeRuntimeClient.class);
        when(runtime.index(anyLong(),anyString(),anyList())).thenAnswer(call->{assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();return new KnowledgeRuntimeClient.Indexed(((List<?>)call.getArgument(2)).size(),"local-test-model",512);});
        when(runtime.health()).thenReturn(new KnowledgeRuntimeClient.Health(true,"QDRANT","local-test-model",512,"test-collection",0,"ready"));
        service=new KnowledgeDocumentService(documents,chunks,new KnowledgeDocumentParser(),runtime,clock,transactions);retrieval=new KnowledgeRetrievalService(documents,chunks,runtime);
    }
    @AfterEach void cleanup(){service.shutdown();SecurityContextHolder.clearContext();}
    void tx(Runnable action){new TransactionTemplate(transactions).execute(status->{action.run();return null;});}
    void admin(){SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(9L,null,List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));}
    MockMultipartFile file(String text){return new MockMultipartFile("file","rules.txt","text/plain",text.getBytes(StandardCharsets.UTF_8));}
    Doc upload(String key){return service.upload(9L,"校园交易规则",key,file("真实知识：双方应核对实物后分别确认交付。"));}
    Doc complete(Doc doc)throws Exception{Long id=Long.valueOf(doc.id());await(()->!documents.findById(id).orElseThrow().getStatus().equals("INDEXING"));return service.detail(9L,id).document();}
    void await(BooleanSupplier condition)throws Exception{long end=System.nanoTime()+TimeUnit.SECONDS.toNanos(5);while(!condition.getAsBoolean()&&System.nanoTime()<end)Thread.sleep(10);assertThat(condition.getAsBoolean()).isTrue();}
    @Test void realChunksCommitBeforeIndexingAndPublishControlsStudentVisibility()throws Exception{
        when(runtime.index(anyLong(),anyString(),anyList())).thenAnswer(call->{
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            Long id=call.getArgument(0);List<Chunk> input=call.getArgument(2);
            assertThat(documents.findById(id)).isPresent();assertThat(chunks.findByDocumentIdOrderByChunkNoAsc(id)).hasSize(1);
            assertThat(input.getFirst().text()).startsWith("校园交易规则\n");return new KnowledgeRuntimeClient.Indexed(input.size(),"test-model",512);
        });
        Doc ready=complete(upload("atomic-upload"));assertThat(ready.status()).isEqualTo("READY");assertThat(ready.enabled()).isFalse();assertThat(ready.indexedChunkCount()).isEqualTo(ready.chunkCount());
        Long id=Long.valueOf(ready.id());assertThatThrownBy(()->service.published(1L,id)).isInstanceOf(BusinessException.class);
        Doc published=service.enabled(9L,id,true,ready.revision());var reader=service.published(1L,id);
        assertThat(reader.title()).isEqualTo(published.title());assertThat(reader.chunks().getFirst().text()).startsWith("真实知识");
        assertThat(reader.revision()).isEqualTo(published.revision());assertThat(reader.updatedAt()).isNotNull();
        assertThat(service.status(9L).publishedCount()).isEqualTo(1);assertThat(service.status(9L).maxUploadBytes()).isEqualTo(10*1024*1024);
        service.enabled(9L,id,false,published.revision());assertThatThrownBy(()->service.published(1L,id)).isInstanceOf(BusinessException.class);
    }
    @Test void uploadRetriesReuseSameDatabaseRowsAndCannotReplaceTheDocument()throws Exception{
        Doc first=complete(upload("retry-upload"));Doc retry=upload("retry-upload");assertThat(retry.id()).isEqualTo(first.id());assertThat(documents.count()).isEqualTo(1);assertThat(chunks.count()).isEqualTo(1);
        verify(runtime,times(1)).index(anyLong(),anyString(),anyList());
        assertThatThrownBy(()->service.upload(9L,"校园交易规则","retry-upload",file("changed"))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.upload(9L,"changed-title","retry-upload",file("真实知识：双方应核对实物后分别确认交付。"))).isInstanceOf(BusinessException.class);
    }
    @Test void failureIsSanitizedAndRetryUsesANewGeneration()throws Exception{
        when(runtime.index(anyLong(),anyString(),anyList())).thenThrow(new IllegalStateException("private-provider-body"));Doc failed=complete(upload("failure"));Long id=Long.valueOf(failed.id());
        assertThat(failed.status()).isEqualTo("FAILED");assertThat(failed.error()).doesNotContain("private-provider-body");
        assertThatThrownBy(()->service.enabled(9L,id,true,failed.revision())).isInstanceOf(BusinessException.class);
        String oldGeneration=documents.findById(id).orElseThrow().getGeneration();doReturn(new KnowledgeRuntimeClient.Indexed(1,"test-model",512)).when(runtime).index(anyLong(),anyString(),anyList());
        Doc ready=complete(service.index(9L,id,failed.revision()));assertThat(ready.status()).isEqualTo("READY");assertThat(documents.findById(id).orElseThrow().getGeneration()).isNotEqualTo(oldGeneration);
        assertThatThrownBy(()->service.enabled(9L,id,true,failed.revision())).isInstanceOf(BusinessException.class);
    }
    @Test void awaitingIndexCannotBePublishedAndRepeatedIndexRequestIsIdempotent()throws Exception{
        CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);
        when(runtime.index(anyLong(),anyString(),anyList())).thenAnswer(call->{entered.countDown();assertThat(release.await(5,TimeUnit.SECONDS)).isTrue();return new KnowledgeRuntimeClient.Indexed(1,"test-model",512);});
        try{Doc working=upload("pending");assertThat(entered.await(5,TimeUnit.SECONDS)).isTrue();Long id=Long.valueOf(working.id());
            assertThatThrownBy(()->service.enabled(9L,id,true,working.revision())).isInstanceOf(BusinessException.class);
            assertThat(service.index(9L,id,working.revision()).revision()).isEqualTo(working.revision());verify(runtime,times(1)).index(anyLong(),anyString(),anyList());
            release.countDown();assertThat(complete(working).enabled()).isFalse();
        }finally{release.countDown();}
    }
    @Test void restartRecoveryResumesAnIndexingGeneration()throws Exception{
        Doc ready=complete(upload("restart"));Long id=Long.valueOf(ready.id());String generation=documents.findById(id).orElseThrow().getGeneration();
        service.shutdown();service=new KnowledgeDocumentService(documents,chunks,new KnowledgeDocumentParser(),runtime,clock,transactions);
        tx(()->{var row=documents.findById(id).orElseThrow();row.setStatus("INDEXING");row.setIndexedChunkCount(0);documents.save(row);});
        service.recoverInterrupted();await(()->documents.findById(id).orElseThrow().getStatus().equals("READY"));
        verify(runtime,times(2)).index(eq(id),eq(generation),anyList());
    }
    @Test void oldIndexCompletionCannotOverwriteANewerGeneration()throws Exception{
        CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);
        when(runtime.index(anyLong(),anyString(),anyList())).thenAnswer(call->{entered.countDown();assertThat(release.await(5,TimeUnit.SECONDS)).isTrue();return new KnowledgeRuntimeClient.Indexed(1,"test-model",512);});
        try{Doc working=upload("stale-generation");Long id=Long.valueOf(working.id());assertThat(entered.await(5,TimeUnit.SECONDS)).isTrue();
            tx(()->{var row=documents.findById(id).orElseThrow();row.setGeneration(UUID.randomUUID().toString());row.setStatus("FAILED");row.setError("new-generation-error");documents.save(row);});
            release.countDown();service.shutdown();assertThat(documents.findById(id).orElseThrow().getStatus()).isEqualTo("FAILED");assertThat(documents.findById(id).orElseThrow().getError()).isEqualTo("new-generation-error");
        }finally{release.countDown();}
    }
    @Test void boundedQueueMarksOverflowAsRetryableFailure()throws Exception{
        CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);
        when(runtime.index(anyLong(),anyString(),anyList())).thenAnswer(call->{entered.countDown();release.await(5,TimeUnit.SECONDS);return new KnowledgeRuntimeClient.Indexed(1,"test-model",512);});
        try{upload("queue-first");assertThat(entered.await(5,TimeUnit.SECONDS)).isTrue();boolean rejected=false;
            for(int i=0;i<18;i++)if(upload("queue-"+i).status().equals("FAILED"))rejected=true;
            assertThat(rejected).isTrue();assertThat(documents.countByStatus("FAILED")).isGreaterThan(0);
        }finally{release.countDown();}
    }
    @Test void retrievalUsesPublishedGenerationsAndFiltersLowScoreUnknownAndDisabledHits()throws Exception{
        Doc ready=complete(upload("search"));Long id=Long.valueOf(ready.id());Doc published=service.enabled(9L,id,true,ready.revision());String generation=documents.findById(id).orElseThrow().getGeneration();
        when(runtime.search(anyString(),eq(5),anyList())).thenReturn(List.of(new KnowledgeRuntimeClient.Match(id,generation,0,0.2),new KnowledgeRuntimeClient.Match(id,"old",0,0.9),new KnowledgeRuntimeClient.Match(999L,generation,0,0.9),new KnowledgeRuntimeClient.Match(id,generation,0,0.9)));
        var result=retrieval.retrieve("双方如何确认",5);assertThat(result.vectorUsed()).isTrue();assertThat(result.hits()).hasSize(1);
        assertThat(result.hits().getFirst().path()).isEqualTo("/pages/knowledge/detail?id="+id);assertThat(result.hits().getFirst().text()).startsWith("真实知识");
        verify(runtime).search(eq("双方如何确认"),eq(5),argThat(rows->rows.size()==1&&rows.getFirst().generation().equals(generation)));
        service.enabled(9L,id,false,published.revision());assertThat(retrieval.revalidate(result).hits()).isEmpty();assertThat(retrieval.retrieve("双方如何确认",5).hits()).isEmpty();
    }
    @ParameterizedTest @ValueSource(doubles={0.449,0.45,0.46})
    void retrievalThresholdFiltersActualScoresWithoutRewritingThem(double score)throws Exception{
        Doc ready=complete(upload("threshold"));Long id=Long.valueOf(ready.id());service.enabled(9L,id,true,ready.revision());String generation=documents.findById(id).orElseThrow().getGeneration();
        when(runtime.search(anyString(),eq(3),anyList())).thenReturn(List.of(new KnowledgeRuntimeClient.Match(id,generation,0,score)));
        var result=retrieval.retrieve("当面交付后还要做什么",3);assertThat(result.vectorUsed()).isTrue();
        if(score<0.45){assertThat(result.status()).isEqualTo("EMPTY");assertThat(result.hits()).isEmpty();}
        else{assertThat(result.status()).isEqualTo("READY");assertThat(result.hits()).hasSize(1);assertThat(result.hits().getFirst().score()).isEqualTo(score);}
    }
    @Test void disablingWhileVectorSearchRunsSuppressesTheOldHit()throws Exception{
        Doc ready=complete(upload("search-disable"));Long id=Long.valueOf(ready.id());Doc published=service.enabled(9L,id,true,ready.revision());String generation=documents.findById(id).orElseThrow().getGeneration();
        when(runtime.search(anyString(),anyInt(),anyList())).thenAnswer(call->{service.enabled(9L,id,false,published.revision());return List.of(new KnowledgeRuntimeClient.Match(id,generation,0,0.9));});
        assertThat(retrieval.retrieve("查询",3).hits()).isEmpty();
    }
    @Test void unavailableRuntimeNeverFabricatesVectorsOrKnowledgeHits()throws Exception{
        Doc ready=complete(upload("unavailable"));service.enabled(9L,Long.valueOf(ready.id()),true,ready.revision());when(runtime.search(anyString(),anyInt(),anyList())).thenThrow(new IllegalStateException("private-error-body"));
        var result=retrieval.retrieve("查询",3);assertThat(result.status()).isEqualTo("UNAVAILABLE");assertThat(result.vectorUsed()).isFalse();assertThat(result.hits()).isEmpty();assertThat(result.message()).doesNotContain("private-error-body");
    }
    @Test void permissionsInputAndRevisionValidationPrecedeMutation()throws Exception{
        assertThatThrownBy(()->service.upload(9L," ","id",file("content"))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.upload(9L,"title","bad key",file("content"))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.list(9L,-1,20)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->retrieval.retrieve(" ",3)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->retrieval.retrieve("query",11)).isInstanceOf(BusinessException.class);
        Doc ready=complete(upload("scope"));assertThatThrownBy(()->service.enabled(9L,Long.valueOf(ready.id()),true,"stale")).isInstanceOf(BusinessException.class);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(1L,null,List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        assertThatThrownBy(()->service.upload(1L,"title","user-upload",file("content"))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.detail(1L,Long.valueOf(ready.id()))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.published(null,Long.valueOf(ready.id()))).isInstanceOf(BusinessException.class);
    }
    @Configuration @EnableJpaRepositories(basePackageClasses=KnowledgeDocumentRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes={KnowledgeDocumentRepository.class,KnowledgeChunkRepository.class}))
    static class Config {
        @Bean DataSource source(){return new DriverManagerDataSource("jdbc:h2:mem:knowledge-document-test;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(source);factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());factory.setManagedTypes(PersistenceManagedTypes.of(KnowledgeDocument.class.getName(),KnowledgeChunk.class.getName()));factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return factory;}
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
    }
}
