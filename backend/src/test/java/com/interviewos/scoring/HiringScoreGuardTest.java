package com.interviewos.scoring;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HiringScoreGuardTest {

    @Test
    void hiringTotalIgnoresUncoveredAndRejectsVisualDimension() {
        double total = HiringScoreGuard.hiringTotal(List.of(
                new HiringScoreGuard.Scored("CONTENT", 80.0, "SCORED", 1),
                new HiringScoreGuard.Scored("CONTENT", null, "UNCOVERED", 1)
        ));
        assertEquals(80.0, total, 0.01);
        assertTrue(HiringScoreGuard.isVisualFeature("gazeOnCamera"));
        assertThrows(IllegalArgumentException.class, () -> HiringScoreGuard.assertHiringDimension("VISUAL"));
        assertThrows(IllegalArgumentException.class, () -> HiringScoreGuard.hiringTotal(List.of(
                new HiringScoreGuard.Scored("VISUAL", 99.0, "SCORED", 1)
        )));
    }

    @Test
    void activeCoachingGuardRejectsVisualFieldsAndDimensionKeys() {
        assertThrows(IllegalArgumentException.class, () -> HiringScoreGuard.assertNoVisualEvidence(
                java.util.Map.of("gazeOnCamera", 0.9, "summary", "test")));
        assertThrows(IllegalArgumentException.class, () -> HiringScoreGuard.assertNoVisualEvidence(
                java.util.Map.of("dimensions", List.of(java.util.Map.of("key", "emotion", "score", 3)))));
        HiringScoreGuard.assertNoVisualEvidence(
                java.util.Map.of("summary", "ok", "dimensions", List.of(java.util.Map.of("key", "knowledge", "score", 3))));
    }
}
