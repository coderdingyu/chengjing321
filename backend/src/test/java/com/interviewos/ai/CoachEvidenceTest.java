package com.interviewos.ai;

import com.interviewos.common.ApiException;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class CoachEvidenceTest {
    private static final String ANSWER = "我先检查日志，再用对照测试验证修改，并记录了方案边界。";
    private Map<String, Object> review() {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (String key : CoachAiAdapter.KEYS) rows.add(new LinkedHashMap<>(Map.of("key", key, "score", 3, "quote", "我先检查日志", "reason", "有具体行动证据")));
        return new LinkedHashMap<>(Map.of("summary", "有证据", "dimensions", rows, "gaps", List.of("补充对照条件"), "nextAction", "讲清对照组", "nextQuestion", "如何排除其他因素？"));
    }
    @Test void FR_AI_02_rejectsFabricatedQuotesEvenWithHighScores() {
        Map<String, Object> raw = review(); CoachAiAdapter.maps(raw.get("dimensions")).get(0).put("quote", "我将性能提升100倍");
        assertThrows(ApiException.class, () -> CoachAiAdapter.validateReview(raw, ANSWER));
    }
    @Test void FR_AI_02_missingEvidenceCannotBecomeMastered() {
        Map<String, Object> raw = review(); Map<String, Object> row = CoachAiAdapter.maps(raw.get("dimensions")).get(0);
        row.put("score", null); row.put("quote", "");
        Map<String, Object> result = CoachAiAdapter.validateReview(raw, ANSWER);
        assertNull(result.get("score")); assertEquals(false, result.get("passed")); assertEquals(3, result.get("coverage"));
    }
    @Test void FR_AI_02_rejectsDuplicateDimensionsAndScoresWithoutQuotes() {
        Map<String, Object> raw = review(); CoachAiAdapter.maps(raw.get("dimensions")).get(1).put("key", "context");
        assertThrows(ApiException.class, () -> CoachAiAdapter.validateReview(raw, ANSWER));
        Map<String, Object> noEvidence = review(); CoachAiAdapter.maps(noEvidence.get("dimensions")).get(0).put("quote", "");
        assertThrows(ApiException.class, () -> CoachAiAdapter.validateReview(noEvidence, ANSWER));
    }
    @Test void FR_AI_02_rejectsOutOfRangeAndNonFiniteScores() {
        for (Object score : List.of(99, -1, 2.5, Double.NaN, "4")) {
            Map<String, Object> raw = review(); CoachAiAdapter.maps(raw.get("dimensions")).get(0).put("score", score);
            assertThrows(ApiException.class, () -> CoachAiAdapter.validateReview(raw, ANSWER));
        }
    }
    @Test void FR_AI_02_groundedAssessmentUsesStableRubric() {
        Map<String, Object> result = CoachAiAdapter.validateReview(review(), ANSWER);
        assertEquals(75L, result.get("score")); assertEquals(true, result.get("passed"));
        assertEquals(CoachAiAdapter.RUBRIC, result.get("rubricVersion"));
    }
}
