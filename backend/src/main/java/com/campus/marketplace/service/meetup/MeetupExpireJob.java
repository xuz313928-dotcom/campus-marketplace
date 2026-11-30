package com.campus.marketplace.service.meetup;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

@Component
@RequiredArgsConstructor
public class MeetupExpireJob {
    private final MeetupReservationRepositoryBridge bridge;

    @Scheduled(fixedDelay = 60000)
    public void releaseExpired() {
        bridge.expireDue(LocalDateTime.now());
    }
}
