package com.interviewos.coaching;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.Instant;

/** FR-CO-01/02/07: owned, versioned and durable coaching aggregates. */
@Entity
@Table(name = "coach_documents")
@Getter @Setter
public class CoachDocument {
    @Id private String id;
    @Column(name = "user_id", nullable = false) private String userId;
    private String kind;
    @Column(columnDefinition = "MEDIUMTEXT", nullable = false) private String payload;
    @Version private Long version;
    @Column(name = "created_at") private Instant createdAt;
    @Column(name = "updated_at") private Instant updatedAt;
    @Column(name = "activity_title", nullable = false, length = 512) private String activityTitle = "";
    @Column(name = "activity_role", nullable = false, length = 160) private String activityRole = "";
    @Column(name = "activity_status", nullable = false, length = 24) private String activityStatus = "";
    @Column(name = "activity_rubric", nullable = false, length = 80) private String activityRubric = "";
    @Column(name = "answer_count", nullable = false) private int answerCount;
    @Column(name = "assessed_count", nullable = false) private int assessedCount;
    @Column(name = "pending_grade_count", nullable = false) private int pendingGradeCount;
    @Column(name = "failed_grade_count", nullable = false) private int failedGradeCount;
}
