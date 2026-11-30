package com.campus.marketplace.controller;

import com.campus.marketplace.common.exception.GlobalExceptionHandler;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.service.knowledge.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.domain.*;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.context.web.WebAppConfiguration;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import java.time.LocalDateTime;
import java.util.List;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(KnowledgeControllerTest.Config.class) @WebAppConfiguration
class KnowledgeControllerTest {
    @Autowired WebApplicationContext context;@Autowired KnowledgeDocumentService documents;@Autowired KnowledgeRetrievalService retrieval;@Autowired AuditLogService audit;MockMvc mvc;
    @BeforeEach void setup(){reset(documents,retrieval,audit);SecurityContextHolder.clearContext();mvc=MockMvcBuilders.webAppContextSetup(context).build();}
    @AfterEach void cleanup(){SecurityContextHolder.clearContext();}
    void login(long id,String role){SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(id,null,List.of(new SimpleGrantedAuthority("ROLE_"+role))));}
    KnowledgeDtos.Doc doc(){return new KnowledgeDtos.Doc("7","平台指南","guide.txt","revision-1","READY",false,1,1,null,LocalDateTime.of(2026,10,27,12,0));}
    @Test void anonymousCannotReadPublishedKnowledgeAndStudentCannotUseAdministration()throws Exception{
        mvc.perform(get("/knowledge/documents/7")).andExpect(status().is4xxClientError());
        login(1,"USER");mvc.perform(get("/admin/knowledge/status")).andExpect(status().isForbidden());mvc.perform(get("/admin/knowledge/documents")).andExpect(status().isForbidden());
        mvc.perform(post("/admin/knowledge/search").contentType(MediaType.APPLICATION_JSON).content("{\"question\":\"规则\",\"limit\":3}")).andExpect(status().isForbidden());
        mvc.perform(put("/admin/knowledge/documents/7/enabled").contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":true,\"expectedRevision\":\"one\"}")).andExpect(status().isForbidden());verifyNoInteractions(documents,retrieval,audit);
    }
    @Test void authenticatedReaderGetsOnlyPublishedPublicFieldsWithAuthenticatedIdentity()throws Exception{
        login(1,"USER");when(documents.published(1L,7L)).thenReturn(new KnowledgeDtos.Published("7","平台指南","revision",LocalDateTime.of(2026,10,27,12,0),List.of(new KnowledgeDtos.Chunk(0,"真实指引",1))));
        mvc.perform(get("/knowledge/documents/7").param("viewerId","9")).andExpect(status().isOk()).andExpect(jsonPath("$.data.filename").doesNotExist()).andExpect(jsonPath("$.data.chunks[0].text").value("真实指引")).andExpect(jsonPath("$.data.revision").value("revision"));verify(documents).published(1L,7L);
    }
    @Test void uploadPassesIdempotencyAndOwnerFromAuthenticationThenAuditsOnlyMetadata()throws Exception{
        login(9,"ADMIN");when(documents.upload(eq(9L),eq("平台指南"),eq("upload-key"),any())).thenReturn(doc());
        mvc.perform(multipart("/admin/knowledge/documents").file(new MockMultipartFile("file","guide.txt","text/plain","private-document-content".getBytes())).param("title","平台指南").param("clientRequestId","upload-key").param("createdBy","99"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value("7")).andExpect(jsonPath("$.data.status").value("READY"));
        verify(documents).upload(eq(9L),eq("平台指南"),eq("upload-key"),any());verify(audit).logAction(eq(9L),any(),any(),eq("KnowledgeDocument"),eq(7L),argThat(text->!text.contains("private-document-content")),eq("SUCCESS"),isNull(),isNull());
    }
    @Test void administrativeListKeepsPageEnvelopeAndMutationUsesExpectedRevision()throws Exception{
        login(9,"SUPER_ADMIN");when(documents.list(9L,0,20)).thenReturn(new PageImpl<>(List.of(doc()),PageRequest.of(0,20),1));when(documents.index(9L,7L,"revision-1")).thenReturn(doc());when(documents.enabled(9L,7L,true,"revision-1")).thenReturn(doc());
        mvc.perform(get("/admin/knowledge/documents")).andExpect(status().isOk()).andExpect(jsonPath("$.data.content[0].id").value("7")).andExpect(jsonPath("$.data.totalElements").value(1));
        mvc.perform(post("/admin/knowledge/documents/7/index").contentType(MediaType.APPLICATION_JSON).content("{\"expectedRevision\":\"revision-1\"}")).andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value("7"));
        mvc.perform(put("/admin/knowledge/documents/7/enabled").contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":true,\"expectedRevision\":\"revision-1\"}")).andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value("7"));verify(documents).index(9L,7L,"revision-1");verify(documents).enabled(9L,7L,true,"revision-1");
    }
    @Test void malformedRevisionFlagsAndSearchLimitsNeverReachServices()throws Exception{
        login(9,"ADMIN");mvc.perform(post("/admin/knowledge/documents/7/index").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isBadRequest());
        mvc.perform(put("/admin/knowledge/documents/7/enabled").contentType(MediaType.APPLICATION_JSON).content("{\"expectedRevision\":\"one\"}")).andExpect(status().isBadRequest());
        for(String body:List.of("{\"question\":\" \",\"limit\":3}","{\"question\":\"q\",\"limit\":11}","{\"question\":\"q\",\"limit\":0}"))mvc.perform(post("/admin/knowledge/search").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());verifyNoInteractions(documents,retrieval,audit);
    }
    @Configuration @EnableWebMvc @EnableMethodSecurity static class Config {
        @Bean KnowledgeDocumentService documents(){return mock(KnowledgeDocumentService.class);}
        @Bean KnowledgeRetrievalService retrieval(){return mock(KnowledgeRetrievalService.class);}
        @Bean AuditLogService audit(){return mock(AuditLogService.class);}
        @Bean KnowledgeAdminController admin(KnowledgeDocumentService documents,KnowledgeRetrievalService retrieval,AuditLogService audit){return new KnowledgeAdminController(documents,retrieval,audit);}
        @Bean KnowledgeController reader(KnowledgeDocumentService documents){return new KnowledgeController(documents);}
        @Bean GlobalExceptionHandler errors(){return new GlobalExceptionHandler();}
    }
}
