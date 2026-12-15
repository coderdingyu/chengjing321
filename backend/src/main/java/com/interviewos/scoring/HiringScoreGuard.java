package com.interviewos.scoring;

import java.util.Locale;
import java.util.Set;

/**
 * NFR-ETH-02 / FR-SC-04：评估录用分不得依赖视觉特征。
 */
public final class HiringScoreGuard {
    public static final Set<String> HIRING_DIMENSIONS = Set.of("CONTENT", "JOB_FIT");
    private static final Set<String> VISUAL_KEYS = Set.of(
            "GAZEONCAMERA", "HEADSTABILITY", "ENGAGEMENT", "AFFECTVOLATILITY", "VISUAL", "FACE", "EMOTION"
    );

    private HiringScoreGuard() {
    }

    public static void assertHiringDimension(String dimension) {
        if (dimension == null || !HIRING_DIMENSIONS.contains(dimension)) {
            throw new IllegalArgumentException("HIRING ledger 禁止维度: " + dimension);
        }
    }

    public static boolean isVisualFeature(String name) {
        if (name == null) {
            return false;
        }
        String n = name.replace("_", "").toUpperCase(Locale.ROOT);
        return VISUAL_KEYS.contains(n) || n.contains("FACE") || n.contains("GAZE") || n.contains("EMOTION");
    }

    /** NFR-ETH-02: enforce visual feature exclusion on active C-side coaching/rubric review payloads. */
    public static void assertNoVisualEvidence(java.util.Map<String, Object> payload) {
        if (payload == null) return;
        for (String key : payload.keySet()) {
            if (isVisualFeature(key)) {
                throw new IllegalArgumentException("评分载荷禁止包含视觉特征字段: " + key);
            }
        }
        Object dims = payload.get("dimensions");
        if (dims instanceof Iterable<?> list) {
            for (Object item : list) {
                if (item instanceof java.util.Map<?, ?> row) {
                    Object k = row.get("key");
                    if (k != null && isVisualFeature(String.valueOf(k))) {
                        throw new IllegalArgumentException("评分维度禁止视觉特征: " + k);
                    }
                }
            }
        }
    }

    public static double hiringTotal(Iterable<Scored> items) {
        double weighted = 0;
        double weights = 0;
        for (Scored item : items) {
            assertHiringDimension(item.dimension());
            Double score = item.score();
            if (score == null || "UNCOVERED".equals(item.status())) {
                continue;
            }
            weighted += score * item.weight();
            weights += item.weight();
        }
        return weights == 0 ? 0 : weighted / weights;
    }

    public record Scored(String dimension, Double score, String status, double weight) {
    }
}
