package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.MeetupEvent;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MeetupEventRepository extends JpaRepository<MeetupEvent, Long> {
    List<MeetupEvent> findByReservationIdOrderByIdAsc(Long reservationId);
}
