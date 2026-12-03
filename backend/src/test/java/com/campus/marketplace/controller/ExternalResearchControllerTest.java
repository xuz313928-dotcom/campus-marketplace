package com.campus.marketplace.controller;
import com.campus.marketplace.common.exception.GlobalExceptionHandler;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.service.algorithm.ExternalResearchService;
import com.fasterxml.jackson.databind.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.context.web.WebAppConfiguration;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(ExternalResearchControllerTest.Config.class) @WebAppConfiguration
class ExternalResearchControllerTest {
    static final String BASE="/admin/algorithms/external-research";
    @Autowired WebApplicationContext context;@Autowired ExternalResearchService research;@Autowired AuditLogService audit;
    final ObjectMapper json=new ObjectMapper();MockMvc mvc;
    @BeforeEach void setup(){reset(research,audit);SecurityContextHolder.clearContext();mvc=MockMvcBuilders.webAppContextSetup(context).build();}
    @AfterEach void cleanup(){SecurityContextHolder.clearContext();}
    void login(String role){SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(7L,null,List.of(new SimpleGrantedAuthority("ROLE_"+role))));}
    JsonNode bundle() throws Exception {return json.readTree(getClass().getResourceAsStream("/external-research-fixture.json"));}
    @Test void studentsAndAnonymousCannotReadOrImportExternalResearch() throws Exception {
        mvc.perform(get(BASE)).andExpect(status().is4xxClientError());login("USER");
        for(var request:List.of(get(BASE),get(BASE+"/export"),post(BASE+"/verify"),post(BASE+"/import").contentType(MediaType.APPLICATION_JSON).content("{\"bundle\":{}}")))mvc.perform(request).andExpect(status().isForbidden());
        verifyNoInteractions(research,audit);
    }
    @Test void administratorUsesAuthenticatedOwnerAndPreservesOriginalProvenanceTimestamp() throws Exception {
        login("ADMIN");var bundle=bundle();var result=json.createObjectNode().put("recordId",11).put("available",true).put("activeForCampusRisk",false);result.set("bundle",bundle);
        when(research.importBundle(any(),eq(7L))).thenReturn(result);when(research.status()).thenReturn(result);when(research.exportBundle()).thenReturn(bundle);
        mvc.perform(post(BASE+"/import").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("bundle",bundle,"operator",999))))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.activeForCampusRisk").value(false)).andExpect(jsonPath("$.data.bundle.provenance.sources[0].fetchedAt").value("2026-12-03T18:59:17.871993+00:00"));
        mvc.perform(get(BASE)).andExpect(status().isOk()).andExpect(jsonPath("$.data.recordId").value(11));
        mvc.perform(get(BASE+"/export")).andExpect(status().isOk()).andExpect(jsonPath("$.data.createdAt").value("2026-12-03T19:00:36.533500+00:00"));
        verify(research).importBundle(eq(bundle),eq(7L));verify(audit).logAction(eq(7L),eq("7"),any(),eq("ExternalResearchArtifact"),eq(11L),anyString(),eq("SUCCESS"),isNull(),isNull());
    }
    @Test void superAdminCanVerifyButMissingBundleNeverReachesService() throws Exception {
        login("SUPER_ADMIN");when(research.verify()).thenReturn(json.createObjectNode().put("passed",true).put("checked",1).put("activeForCampusRisk",false));
        mvc.perform(post(BASE+"/verify")).andExpect(status().isOk()).andExpect(jsonPath("$.data.passed").value(true));
        mvc.perform(post(BASE+"/import").contentType(MediaType.APPLICATION_JSON).content("{}" )).andExpect(status().isBadRequest());verify(research,never()).importBundle(any(),any());
    }
    @Configuration @EnableWebMvc @EnableMethodSecurity static class Config {
        @Bean ExternalResearchService research(){return mock(ExternalResearchService.class);}
        @Bean AuditLogService audit(){return mock(AuditLogService.class);}
        @Bean ExternalResearchController controller(ExternalResearchService research,AuditLogService audit){return new ExternalResearchController(research,audit);}
        @Bean GlobalExceptionHandler errors(){return new GlobalExceptionHandler();}
    }
}