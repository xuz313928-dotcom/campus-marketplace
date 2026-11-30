package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.SupportSettings;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.Optional;
public interface SupportSettingsRepository extends JpaRepository<SupportSettings,String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE) @Query("select s from SupportSettings s where s.id=:id")
    Optional<SupportSettings> lockById(@Param("id") String id);
}