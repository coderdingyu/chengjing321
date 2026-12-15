package com.interviewos.coaching;

import java.util.*;
import static com.interviewos.coaching.CoachStore.*;

/** FR-DEF-03: derived metadata, never a second copy of answers or an aggregate ability score. */
public record TrainingSummary(String title, String role, String status, String rubric,
                              int answers, int assessed, int pending, int failed) {
    public static final Set<String> KINDS = Set.of("PRACTICE", "SIMULATION", "IMMERSIVE");

    public static TrainingSummary from(String kind, Map<String,Object> data) {
        if (!KINDS.contains(kind)) return new TrainingSummary("", "", "", "", 0, 0, 0, 0);
        String rubric = str(data,"rubricVersion");
        // Historical four-dimensional sessions did not always store the rubric on the session itself.
        if (rubric.isBlank()) rubric = rows(data,"answers").stream().map(a -> str(obj(a.get("feedback")),"rubricVersion"))
                .filter(v -> !v.isBlank()).findFirst().orElse("coach-content-v3.0");
        int assessed = 0, pending = 0, failed = 0;
        for (var answer : rows(data,"answers")) {
            String grade = str(answer,"gradeStatus");
            if (Set.of("QUEUED","RUNNING").contains(grade)) pending++;
            if ("FAILED".equals(grade)) failed++;
            var feedback = obj(answer.get("feedback"));
            if ((!"IMMERSIVE".equals(kind) || "COMPLETED".equals(grade)) && "MODEL".equals(feedback.get("source")) &&
                    rubric.equals(str(feedback,"rubricVersion")) && rows(feedback,"dimensions").stream().anyMatch(d ->
                    d.get("score") instanceof Number && !str(d,"quote").isBlank() && str(answer,"text").contains(str(d,"quote")))) assessed++;
        }
        return new TrainingSummary(limit(str(data,"title"),512),limit(str(data,"role"),160),limit(str(data,"status"),24),
                limit(rubric,80),rows(data,"answers").size(),assessed,pending,failed);
    }

    public void apply(CoachDocument doc) {
        doc.setActivityTitle(title); doc.setActivityRole(role); doc.setActivityStatus(status); doc.setActivityRubric(rubric);
        doc.setAnswerCount(answers); doc.setAssessedCount(assessed); doc.setPendingGradeCount(pending); doc.setFailedGradeCount(failed);
    }

    private static String limit(String value, int max) { return value.length() <= max ? value : value.substring(0,max); }
}
