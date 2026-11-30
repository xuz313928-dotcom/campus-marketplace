package com.campus.marketplace.service.meetup;

import com.campus.marketplace.repository.MeetupReservationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

@Component
@RequiredArgsConstructor
public class MeetupReservationRepositoryBridge {
    private final MeetupReservationRepository reservationRepository;
    private final MeetupService meetupService;

    public void expireDue(LocalDateTime now) {
        for (Long id : reservationRepository.findExpiredIds(now)) {
            meetupService.expireOne(id);
        }
    }
}
