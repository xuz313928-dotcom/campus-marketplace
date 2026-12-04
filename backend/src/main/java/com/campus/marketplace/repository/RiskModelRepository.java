package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.RiskModel;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;
public interface RiskModelRepository extends JpaRepository<RiskModel,Long> {
    Optional<RiskModel> findFirstByOrderByIdDesc();
    java.util.List<RiskModel> findAllByOrderByIdDesc();
}
