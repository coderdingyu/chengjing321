package com.interviewos.coaching;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CoachRepository extends JpaRepository<CoachDocument, String> {
    List<CoachDocument> findByUserIdAndKindOrderByUpdatedAtDesc(String userId, String kind);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select d from CoachDocument d where d.id = :id")
    Optional<CoachDocument> lockById(@Param("id") String id);
}
