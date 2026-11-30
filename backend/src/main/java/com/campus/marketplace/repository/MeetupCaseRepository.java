package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.MeetupCase;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MeetupCaseRepository extends JpaRepository<MeetupCase, Long> {
    boolean existsByReservationIdAndStatus(Long reservationId, String status);
    List<MeetupCase> findByReservationIdOrderByIdAsc(Long reservationId);
    @org.springframework.data.jpa.repository.Query("select c.reservationId from MeetupCase c where c.id=:id")
    java.util.Optional<Long> findReservationId(@org.springframework.data.repository.query.Param("id") Long caseId);
    @org.springframework.data.jpa.repository.Query("select count(c) from MeetupCase c where c.reservationId=:id and (c.status='PENDING' or c.appealStatus='PENDING')")
    long countUnresolved(@org.springframework.data.repository.query.Param("id") Long reservationId);

    List<MeetupCase> findByReporterIdOrAccusedIdOrderByIdDesc(Long reporterId, Long accusedId);

    List<MeetupCase> findByStatusOrderByIdDesc(String status);

    List<MeetupCase> findTop50ByOrderByIdDesc();
}
