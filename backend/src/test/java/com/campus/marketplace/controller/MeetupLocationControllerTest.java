package com.campus.marketplace.controller;

import com.campus.marketplace.common.entity.MeetupReservation;
import com.campus.marketplace.common.exception.GlobalExceptionHandler;
import com.campus.marketplace.repository.MeetupReservationRepository;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.service.CreditService;
import com.campus.marketplace.service.meetup.MeetupService;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class MeetupLocationControllerTest {
    private OrderRepository orders;
    private MeetupService service;
    private MeetupReservationRepository reservations;
    private MockMvc mvc;
    private static final LocalDateTime MEETUP_TIME = LocalDateTime.of(2026, 11, 1, 15, 0);

    @BeforeEach void setup() {
        service = mock(MeetupService.class);
        reservations = mock(MeetupReservationRepository.class);
        orders = mock(OrderRepository.class);
        var admin = new TradeAdminController(orders, reservations, service, mock(CreditService.class));
        mvc = MockMvcBuilders.standaloneSetup(new MeetupController(service), admin)
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test void adminFiltersByStatusBeforePagination() throws Exception {
        var reservation = new MeetupReservation();
        reservation.setStatus("AWAITING_MEETUP");
        reservation.setCancelRequesterId(71L);
        var page = org.springframework.data.domain.PageRequest.of(1, 5);
        when(reservations.findByStatus(eq("AWAITING_MEETUP"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(reservation), page, 6));
        mvc.perform(get("/admin/trades").param("type", "MEETUP").param("status", "AWAITING_MEETUP")
                        .param("page", "1").param("size", "5"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(6))
                .andExpect(jsonPath("$.data.content[0].cancelRequesterId").value(71));
        verify(reservations).findByStatus(eq("AWAITING_MEETUP"), argThat(p -> p.getPageNumber()==1 && p.getPageSize()==5));
        when(orders.findByStatus(eq(com.campus.marketplace.common.enums.OrderStatus.REFUNDED), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(), page, 0));
        mvc.perform(get("/admin/trades").param("status", "REFUNDED"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(0));
        verify(orders, never()).findAll(any(Pageable.class));
    }

    @Test void numericJsonCoordinatesReachTheServiceAsBigDecimals() throws Exception {
        mvc.perform(post("/meetups").contentType(MediaType.APPLICATION_JSON).content("""
                {"goodsId":50,"meetupPlace":"图书馆","meetupTime":"2026-11-01T15:00:00",
                 "meetupAddress":"校园路1号","meetupLatitude":39.1234567,"meetupLongitude":116.7654321,
                 "meetupCoordinateSystem":"GCJ02"}
                """)).andExpect(status().isOk());
        verify(service).create(50L, "图书馆", MEETUP_TIME, "校园路1号",
                new BigDecimal("39.1234567"), new BigDecimal("116.7654321"), "GCJ02");
    }

    @Test void stringCoordinatesRemainSupported() throws Exception {
        mvc.perform(post("/meetups").contentType(MediaType.APPLICATION_JSON).content("""
                {"goodsId":"50","meetupPlace":"Library","meetupTime":"2026-11-01T15:00:00",
                 "meetupLatitude":"0","meetupLongitude":"0","meetupCoordinateSystem":"GCJ02"}
                """)).andExpect(status().isOk());
        verify(service).create(50L, "Library", MEETUP_TIME, null, BigDecimal.ZERO, BigDecimal.ZERO, "GCJ02");
    }

    @Test void oldTextOnlyJsonLeavesAllNewFieldsNull() throws Exception {
        mvc.perform(post("/meetups").contentType(MediaType.APPLICATION_JSON).content("""
                {"goodsId":"50","meetupPlace":"Library","meetupTime":"2026-11-01T15:00:00"}
                """)).andExpect(status().isOk());
        verify(service).create(50L, "Library", MEETUP_TIME, null, null, null, null);
    }

    @ParameterizedTest
    @ValueSource(strings = {"NaN", "Infinity", "not-a-number"})
    void nonNumericCoordinateIsAClientErrorWithoutCallingTheService(String latitude) throws Exception {
        mvc.perform(post("/meetups").contentType(MediaType.APPLICATION_JSON).content("""
                {"goodsId":"50","meetupPlace":"Library","meetupTime":"2026-11-01T15:00:00",
                 "meetupLatitude":"%s","meetupLongitude":116,"meetupCoordinateSystem":"GCJ02"}
                """.formatted(latitude))).andExpect(status().isBadRequest());
        verifyNoInteractions(service);
    }

    @Test void adminListAndDetailExposeTheSavedLocationWithoutInferringOldCoordinates() throws Exception {
        MeetupReservation located = new MeetupReservation();
        located.setId(1L);located.setMeetupPlace("图书馆");located.setMeetupAddress("校园路1号");
        located.setMeetupLatitude(new BigDecimal("39.1234567"));located.setMeetupLongitude(new BigDecimal("116.7654321"));
        located.setMeetupCoordinateSystem("GCJ02");
        MeetupReservation legacy = new MeetupReservation();legacy.setId(2L);legacy.setMeetupPlace("旧预约地点");
        when(reservations.findAll(any(Pageable.class))).thenReturn(new PageImpl<>(List.of(located, legacy), org.springframework.data.domain.PageRequest.of(0, 20), 2));
        mvc.perform(get("/admin/trades").param("type", "MEETUP"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.content[0].meetupAddress").value("校园路1号"))
                .andExpect(jsonPath("$.data.content[0].meetupLatitude").value(39.1234567))
                .andExpect(jsonPath("$.data.content[0].meetupLongitude").value(116.7654321))
                .andExpect(jsonPath("$.data.content[0].meetupCoordinateSystem").value("GCJ02"))
                .andExpect(jsonPath("$.data.content[1].meetupLatitude").isEmpty())
                .andExpect(jsonPath("$.data.content[1].meetupCoordinateSystem").isEmpty());
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("id", "1");detail.put("meetupAddress", located.getMeetupAddress());
        detail.put("meetupLatitude", located.getMeetupLatitude());detail.put("meetupLongitude", located.getMeetupLongitude());
        detail.put("meetupCoordinateSystem", located.getMeetupCoordinateSystem());
        when(service.detail(1L)).thenReturn(detail);
        mvc.perform(get("/admin/trades/MEETUP/1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.meetupAddress").value("校园路1号"))
                .andExpect(jsonPath("$.data.meetupLatitude").value(39.1234567))
                .andExpect(jsonPath("$.data.meetupCoordinateSystem").value("GCJ02"));
    }
}