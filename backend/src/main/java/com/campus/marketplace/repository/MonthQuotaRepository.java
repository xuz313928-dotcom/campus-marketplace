package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.MonthQuota;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MonthQuotaRepository extends JpaRepository<MonthQuota, MonthQuota.Key> {
    boolean existsByPairKeyAndMonthKey(String pairKey, String monthKey);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select q from MonthQuota q where q.pairKey=:pair and q.monthKey=:month")
    java.util.Optional<MonthQuota> lockQuota(@org.springframework.data.repository.query.Param("pair") String pair,@org.springframework.data.repository.query.Param("month") String month);
}
