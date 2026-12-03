package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.ExternalResearchArtifact;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;
public interface ExternalResearchArtifactRepository extends JpaRepository<ExternalResearchArtifact,Long> {
    Optional<ExternalResearchArtifact> findFirstByOrderByIdDesc();
    Optional<ExternalResearchArtifact> findByArtifactSha256(String artifactSha256);
}