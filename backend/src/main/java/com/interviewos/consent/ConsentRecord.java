package com.interviewos.consent;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Getter
@Setter
@Entity
@Table(name = "consent_records")
public class ConsentRecord {
    @Id
    private String id;
    @Column(name = "user_id")
    private String userId;
    private String mode;
    private String version;
    @Column(name = "mic_ok")
    private boolean micOk;
    @Column(name = "camera_ok")
    private boolean cameraOk;
    @Column(name = "transcript_ok")
    private boolean transcriptOk;
    @Column(name = "metrics_ok")
    private boolean metricsOk;
    @Column(name = "recording_ok")
    private boolean recordingOk;
    @Column(name = "created_at")
    private Instant createdAt;
    @Column(name = "revoked_at")
    private Instant revokedAt;
}
