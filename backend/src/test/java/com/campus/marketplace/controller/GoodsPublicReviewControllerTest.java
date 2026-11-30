package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.response.GoodsPublicReviewsResponse;
import com.campus.marketplace.common.dto.response.GoodsPublicReviewsResponse.*;
import com.campus.marketplace.common.exception.GlobalExceptionHandler;
import com.campus.marketplace.service.GoodsPublicReviewService;
import org.junit.jupiter.api.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.time.LocalDateTime;
import java.util.List;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class GoodsPublicReviewControllerTest {
    GoodsPublicReviewService service; MockMvc mvc;
    @BeforeEach void setup(){service=mock(GoodsPublicReviewService.class);mvc=MockMvcBuilders.standaloneSetup(new GoodsPublicReviewController(service)).setControllerAdvice(new GlobalExceptionHandler()).build();SecurityContextHolder.clearContext();}
    @AfterEach void cleanup(){SecurityContextHolder.clearContext();}
    @Test void publicEndpointReturnsStableSourceIdentifiersAndExplicitPaginationWithoutTradeOrUserIdentifiers() throws Exception {
        Entry row=new Entry("MEETUP:7","MEETUP","BUYER",4,"描述相符",List.of("准时"),List.of(),"同学",null,false,false,LocalDateTime.parse("2026-10-26T12:00:00"));
        when(service.feed(28L,0,10)).thenReturn(new GoodsPublicReviewsResponse(List.of(row),1,1,0,10,true,true,new Summary(1,0,1,4d)));
        mvc.perform(get("/goods/28/public-reviews")).andExpect(status().isOk()).andExpect(jsonPath("$.data.content[0].id").value("MEETUP:7"))
                .andExpect(jsonPath("$.data.content[0].images").isArray()).andExpect(jsonPath("$.data.totalElements").value(1)).andExpect(jsonPath("$.data.number").value(0))
                .andExpect(jsonPath("$.data.summary.meetupCount").value(1)).andExpect(jsonPath("$.data.content[0].reviewerId").doesNotExist())
                .andExpect(jsonPath("$.data.content[0].reservationId").doesNotExist()).andExpect(jsonPath("$.data.content[0].orderId").doesNotExist());
    }
    @Test void anonymousOpportunityRequestIsRejectedBeforeAnyServiceRead() throws Exception {
        // Standalone MVC bypasses method security; the in-method guard still follows the business-error envelope.
        mvc.perform(get("/goods/28/review-opportunities")).andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(401)).andExpect(jsonPath("$.data").isEmpty());
        verifyNoInteractions(service);
    }
    @Test void opportunityIdentityAlwaysComesFromAuthenticationInsteadOfQueryParameters() throws Exception {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(10L,null,List.of()));
        when(service.opportunities(28L,10L)).thenReturn(List.of(new Opportunity("ONLINE","ORD1","COMPLETED","BUYER",true,false,"/pages/orders/detail?orderNo=ORD1",LocalDateTime.parse("2026-11-02T12:00:00"))));
        mvc.perform(get("/goods/28/review-opportunities").param("viewerId","20")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].id").value("ORD1")).andExpect(jsonPath("$.data[0].canReview").value(true));
        verify(service).opportunities(28L,10L);verifyNoMoreInteractions(service);
    }
}