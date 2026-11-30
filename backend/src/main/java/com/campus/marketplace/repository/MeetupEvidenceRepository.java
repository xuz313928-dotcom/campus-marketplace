package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.MeetupEvidence;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface MeetupEvidenceRepository extends JpaRepository<MeetupEvidence,Long> {
    List<MeetupEvidence> findByCaseIdOrderByIdAsc(Long caseId);
}
