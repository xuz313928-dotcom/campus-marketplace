package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.MeetupReview;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface MeetupReviewRepository extends JpaRepository<MeetupReview, Long>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<MeetupReview> {
    Optional<MeetupReview> findByReservationIdAndReviewerId(Long reservationId, Long reviewerId);

    List<MeetupReview> findByReservationId(Long reservationId);

    List<MeetupReview> findByRevieweeIdAndVoidedFalse(Long revieweeId);
    @org.springframework.data.jpa.repository.Query("select r from MeetupReview r join MeetupReservation m on m.id=r.reservationId where r.revieweeId=:id and r.voided=false and ((select count(v) from MeetupReview v where v.reservationId=r.reservationId and v.voided=false)>=2 or m.completedAt<=:cutoff)")
    List<MeetupReview> findPublicReviews(@org.springframework.data.repository.query.Param("id") Long userId,@org.springframework.data.repository.query.Param("cutoff") java.time.LocalDateTime cutoff);
}
