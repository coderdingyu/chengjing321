package com.interviewos.resume;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Getter
@Setter
@Entity
@Table(name = "resumes")
public class Resume {
    @Id
    private String id;
    @Column(name = "user_id")
    private String userId;
    private String filename;
    @Column(name = "raw_text", columnDefinition = "TEXT")
    private String rawText;
    @Column(name = "profile_json")
    private String profileJson;
    @Column(name = "created_at")
    private Instant createdAt;
}
