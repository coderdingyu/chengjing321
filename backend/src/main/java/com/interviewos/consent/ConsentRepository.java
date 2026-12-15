package com.interviewos.consent;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ConsentRepository extends JpaRepository<ConsentRecord, String> {
    Optional<ConsentRecord> findFirstByUserIdAndModeAndRevokedAtIsNullOrderByCreatedAtDesc(String userId, String mode);
}
