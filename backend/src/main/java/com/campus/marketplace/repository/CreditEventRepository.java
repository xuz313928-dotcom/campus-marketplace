package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.CreditEvent;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CreditEventRepository extends JpaRepository<CreditEvent, Long> {
    Optional<CreditEvent> findByIdempotencyKey(String idempotencyKey);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select e from CreditEvent e where e.idempotencyKey=:key")
    Optional<CreditEvent> lockByKey(@org.springframework.data.repository.query.Param("key") String key);
    @org.springframework.data.jpa.repository.Query("select e.userId from CreditEvent e where e.id=:id")
    Optional<Long> findUserId(@org.springframework.data.repository.query.Param("id") Long id);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select e from CreditEvent e where e.id=:id")
    Optional<CreditEvent> lockById(@org.springframework.data.repository.query.Param("id") Long id);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select e from CreditEvent e where e.userId=:id order by e.id")
    List<CreditEvent> lockUserEvents(@org.springframework.data.repository.query.Param("id") Long id);

    @org.springframework.data.jpa.repository.Query("select e from CreditEvent e where e.orderId=:sourceId and (e.sourceType=:sourceType or (e.sourceType is null and :sourceType='MEETUP')) and e.eventType='FULFILLMENT'")
    List<CreditEvent> findRewardEvents(@org.springframework.data.repository.query.Param("sourceType") String sourceType, @org.springframework.data.repository.query.Param("sourceId") Long sourceId);

    Optional<CreditEvent> findByReversesEventId(Long reversesEventId);

    List<CreditEvent> findByUserIdOrderByIdAsc(Long userId);

    Page<CreditEvent> findByUserIdOrderByIdDesc(Long userId, Pageable pageable);
}
