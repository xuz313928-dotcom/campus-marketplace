package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.MeetupReservation;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface MeetupReservationRepository extends JpaRepository<MeetupReservation, Long> {
    Page<MeetupReservation> findByStatus(String status, Pageable pageable);

    boolean existsByActiveGoodsId(Long activeGoodsId);

    @Query("select count(r) from MeetupReservation r where (r.buyerId=:id or r.sellerId=:id) and r.status='COMPLETED'")
    long countCompletedTrades(@Param("id") Long userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from MeetupReservation r where r.id = :id")
    Optional<MeetupReservation> lockById(@Param("id") Long id);

    List<MeetupReservation> findByBuyerIdOrSellerIdOrderByIdDesc(Long buyerId, Long sellerId);

    @Query("select r.id from MeetupReservation r where r.status = 'PENDING_SELLER' and r.expireAt < :now")
    List<Long> findExpiredIds(@Param("now") LocalDateTime now);
}
