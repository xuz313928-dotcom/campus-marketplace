package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.SupportDtos;
import com.campus.marketplace.common.dto.SupportDtos.*;
import com.campus.marketplace.common.exception.GlobalExceptionHandler;
import com.campus.marketplace.service.CustomerSupportService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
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
import org.springframework.http.MediaType;
import java.time.LocalDateTime;
import java.util.List;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(SupportControllerTest.Config.class) @WebAppConfiguration
class SupportControllerTest {
    @Autowired WebApplicationContext context;
    @Autowired CustomerSupportService service;
    MockMvc mvc;
    @BeforeEach void setup(){reset(service);SecurityContextHolder.clearContext();mvc=MockMvcBuilders.webAppContextSetup(context).build();}
    @AfterEach void cleanup(){SecurityContextHolder.clearContext();}
    void login(long id,String role){SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(id,null,List.of(new SimpleGrantedAuthority("ROLE_"+role))));}
    Detail detail(){return new Detail("7","咨询","WAITING",LocalDateTime.parse("2026-10-26T12:00:00"),"等待处理",null,null,List.of(new SupportDtos.Message("1","SYSTEM","已进入人工队列",LocalDateTime.parse("2026-10-26T12:00:00"),"STATUS",List.of())),null,null,null,null);}
    @Test void anonymousStatusListAndPrivateConversationAreDeniedByActualMethodSecurity()throws Exception{
        mvc.perform(get("/support/status")).andExpect(status().is4xxClientError());
        mvc.perform(get("/support/conversations")).andExpect(status().is4xxClientError());
        mvc.perform(get("/support/conversations/7")).andExpect(status().is4xxClientError());verifyNoInteractions(service);
    }
    @Test void normalUserCannotCallAnyAdministrativeAction()throws Exception{
        login(1,"USER");mvc.perform(get("/admin/support/config")).andExpect(status().isForbidden());
        mvc.perform(get("/admin/support/conversations")).andExpect(status().isForbidden());
        mvc.perform(post("/admin/support/conversations/7/takeover")).andExpect(status().isForbidden());
        mvc.perform(post("/admin/support/conversations/7/close")).andExpect(status().isForbidden());
        mvc.perform(put("/admin/support/config").contentType(MediaType.APPLICATION_JSON).content("{\"aiEnabled\":true}")).andExpect(status().isForbidden());verifyNoInteractions(service);
    }
    @Test void userIdentityIsBoundToAuthenticationAndDetailRetainsTopLevelContract()throws Exception{
        login(1,"USER");when(service.get(1L,7L)).thenReturn(detail());
        mvc.perform(get("/support/conversations/7").param("viewerId","2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value("7")).andExpect(jsonPath("$.data.status").value("WAITING"))
                .andExpect(jsonPath("$.data.messages[0].role").value("SYSTEM")).andExpect(jsonPath("$.data.assignedStaffId").isEmpty());
        verify(service).get(1L,7L);verifyNoMoreInteractions(service);
    }
    @Test void creationAndMessageIdsArePassedThroughForIdempotency()throws Exception{
        login(1,"USER");when(service.create(eq(1L),any())).thenReturn(detail());when(service.send(eq(1L),eq(7L),any())).thenReturn(detail());
        mvc.perform(post("/support/conversations").contentType(MediaType.APPLICATION_JSON).content("{\"subject\":\"咨询\",\"goodsId\":28,\"clientRequestId\":\"create-1\"}")).andExpect(status().isOk());
        verify(service).create(eq(1L),argThat(r->r.goodsId().equals(28L)&&r.clientRequestId().equals("create-1")));
        mvc.perform(post("/support/conversations/7/messages").contentType(MediaType.APPLICATION_JSON).content("{\"content\":\"如何处理\",\"clientMessageId\":\"send-1\"}")).andExpect(status().isOk());
        verify(service).send(eq(1L),eq(7L),argThat(r->r.content().equals("如何处理")&&r.clientMessageId().equals("send-1")));
    }
    @Test void unifiedChatCreationPassesInitialMessageAndHumanIntentWithAuthenticatedIdentity()throws Exception{
        login(1,"USER");when(service.create(eq(1L),any())).thenReturn(detail());
        mvc.perform(post("/support/conversations").contentType(MediaType.APPLICATION_JSON)
            .content("{\"subject\":\"预约帮助\",\"reservationId\":8,\"clientRequestId\":\"unified-1\",\"initialMessage\":\"请帮我核对预约进度\",\"requestHuman\":true,\"ownerId\":99}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("WAITING"));
        verify(service).create(eq(1L),argThat(request->request.reservationId().equals(8L)&&"unified-1".equals(request.clientRequestId())&&"请帮我核对预约进度".equals(request.initialMessage())&&Boolean.TRUE.equals(request.requestHuman())));
        verifyNoMoreInteractions(service);
    }
    @Test void invalidInitialMessageLengthBlankOrHumanTypeIsRejectedBeforeCreatingConversation()throws Exception{
        login(1,"USER");
        for(String initial:List.of(""," ","字".repeat(601))){
            mvc.perform(post("/support/conversations").contentType(MediaType.APPLICATION_JSON)
                .content("{\"subject\":\"咨询\",\"clientRequestId\":\"bad-initial\",\"initialMessage\":\""+initial+"\",\"requestHuman\":true}"))
                .andExpect(status().isBadRequest());
        }
        mvc.perform(post("/support/conversations").contentType(MediaType.APPLICATION_JSON)
            .content("{\"subject\":\"咨询\",\"requestHuman\":{\"unexpected\":true}}"))
            .andExpect(status().isBadRequest());
        verifyNoInteractions(service);
    }
    @Test void listUsesARealPageEnvelopeAndStatusHasBooleanAvailabilityFields()throws Exception{
        login(1,"USER");when(service.status(1L)).thenReturn(new Availability(false,false,"等待人工客服"));
        when(service.mine(1L,0,20,null)).thenReturn(new PageImpl<>(List.of(new Summary("7","咨询","WAITING",LocalDateTime.now(),"等待",null,null)),PageRequest.of(0,20),1));
        mvc.perform(get("/support/status")).andExpect(jsonPath("$.data.aiEnabled").value(false)).andExpect(jsonPath("$.data.modelReady").value(false));
        mvc.perform(get("/support/conversations")).andExpect(jsonPath("$.data.content[0].id").value("7")).andExpect(jsonPath("$.data.number").value(0)).andExpect(jsonPath("$.data.last").value(true));
    }
    @Test void administratorAndSuperAdministratorCanUseTheAdministrativeContract()throws Exception{
        for(String role:List.of("ADMIN","SUPER_ADMIN")){
            login(9,role);when(service.adminStatus(9L)).thenReturn(new Availability(false,true,"客服尚未启用"));when(service.configure(9L,true)).thenReturn(new Availability(true,true,"已启用"));
            mvc.perform(get("/admin/support/config")).andExpect(status().isOk()).andExpect(jsonPath("$.data.modelReady").value(true));
            mvc.perform(put("/admin/support/config").contentType(MediaType.APPLICATION_JSON).content("{\"aiEnabled\":true}")).andExpect(status().isOk());
        }
    }
    @Test void missingMessageIdOrContentAndMissingConfigFlagAreRejectedBeforeServiceCalls()throws Exception{
        login(1,"USER");mvc.perform(post("/support/conversations/7/messages").contentType(MediaType.APPLICATION_JSON).content("{\"content\":\"内容\"}")).andExpect(status().isBadRequest());
        mvc.perform(post("/support/conversations/7/messages").contentType(MediaType.APPLICATION_JSON).content("{\"content\":\" \",\"clientMessageId\":\"id\"}")).andExpect(status().isBadRequest());
        login(9,"ADMIN");mvc.perform(put("/admin/support/config").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isBadRequest());verifyNoInteractions(service);
    }
    @Configuration @EnableWebMvc @EnableMethodSecurity
    static class Config {
        @Bean CustomerSupportService service(){return mock(CustomerSupportService.class);}
        @Bean SupportController supportController(CustomerSupportService service){return new SupportController(service);}
        @Bean SupportAdminController supportAdminController(CustomerSupportService service){return new SupportAdminController(service);}
        @Bean GlobalExceptionHandler errors(){return new GlobalExceptionHandler();}
    }
}
