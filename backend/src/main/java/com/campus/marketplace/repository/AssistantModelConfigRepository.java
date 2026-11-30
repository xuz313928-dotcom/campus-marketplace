package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.AssistantModelConfig;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;
import java.util.Optional;
public interface AssistantModelConfigRepository extends JpaRepository<AssistantModelConfig,String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from AssistantModelConfig c where c.slot=:slot")
    Optional<AssistantModelConfig> lockSlot(@Param("slot") String slot);
}
