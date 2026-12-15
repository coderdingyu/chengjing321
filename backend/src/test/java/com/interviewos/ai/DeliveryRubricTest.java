package com.interviewos.ai;

import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class DeliveryRubricTest {

    @Test
    void FR_DELIVERY_01_fluentConfidentAnswerWithSolidContentEarnsImpressionBonus() {
        Map<String, Object> telemetry = Map.of(
                "mode", "VOICE_LIVE",
                "responseLatencyMs", 1400,
                "voicedMs", 15000,
                "totalSpeechMs", 16000,
                "longPauseCount", 0,
                "severePauseCount", 0,
                "maxPauseMs", 400,
                "pauseRatio", 0.06,
                "trailingFadeRatio", 0.98,
                "energyDropCount", 0
        );
        String answer = "我先通过慢查询日志定位到联合索引失效，然后重构查询并补充复合索引，压测后接口延迟从820毫秒降到115毫秒。";
        Map<String, Object> result = DeliveryRubric.evaluate(answer, telemetry, Map.of(), 78.0, false);

        assertEquals(4, result.get("score"));
        assertEquals("流畅且笃定", result.get("label"));
        assertEquals(5, result.get("impressionDelta"));
        assertFalse(((List<?>) result.get("evidence")).isEmpty());
    }

    @Test
    void FR_DELIVERY_01_fluentEmptyTalkDoesNotEarnBonus() {
        Map<String, Object> telemetry = Map.of(
                "mode", "VOICE_LIVE",
                "responseLatencyMs", 1200,
                "voicedMs", 8000,
                "totalSpeechMs", 8400,
                "longPauseCount", 0,
                "severePauseCount", 0,
                "pauseRatio", 0.05,
                "trailingFadeRatio", 0.95
        );
        Map<String, Object> result = DeliveryRubric.evaluate("我觉得这个方案挺好的我们团队配合也很默契。", telemetry, Map.of(), 40.0, false);

        assertEquals(4, result.get("score"));
        assertEquals(0, result.get("impressionDelta"));
    }

    @Test
    void FR_DELIVERY_02_hesitantStammeringAnswerLowersPsychologicalImpressionAndDetectsBaselineSurge() {
        Map<String, Object> baseline = Map.of(
                "pauseRatio", 0.08,
                "fillerPer100Chars", 1.0,
                "voicedCharsPerMin", 190
        );
        Map<String, Object> telemetry = Map.ofEntries(
                Map.entry("mode", "VOICE_LIVE"),
                Map.entry("responseLatencyMs", 5600),
                Map.entry("voicedMs", 12000),
                Map.entry("totalSpeechMs", 19500),
                Map.entry("longPauseCount", 3),
                Map.entry("severePauseCount", 2),
                Map.entry("maxPauseMs", 3200),
                Map.entry("pauseRatio", 0.38),
                Map.entry("trailingFadeRatio", 0.52),
                Map.entry("energyDropCount", 2),
                Map.entry("rawTranscript", "嗯，那个，我…我当时就是说，大概吧，好像是用Redis锁，不对，不是那个，我记不太清具体超时时间了")
        );
        Map<String, Object> result = DeliveryRubric.evaluate("我当时用Redis锁处理了并发问题。", telemetry, baseline, 65.0, false);

        int score = ((Number) result.get("score")).intValue();
        int delta = ((Number) result.get("impressionDelta")).intValue();
        assertTrue(score <= 1, "Expected score <= 1 for noticeably hesitant answer, got " + score);
        assertTrue(delta <= -8, "Expected strong negative impression delta, got " + delta);
        assertEquals(true, result.get("baselineSurge"));
    }

    @Test
    void FR_DELIVERY_02_accessibilityExemptionAndTextOnlyNeverPenalizeUnfairly() {
        Map<String, Object> hesitantTelemetry = Map.of(
                "mode", "VOICE_CLASSIC",
                "responseLatencyMs", 6000,
                "voicedMs", 10000,
                "totalSpeechMs", 17000,
                "longPauseCount", 3,
                "severePauseCount", 1,
                "maxPauseMs", 2800,
                "pauseRatio", 0.41,
                "trailingFadeRatio", 0.55
        );
        Map<String, Object> exemptResult = DeliveryRubric.evaluate("嗯，那个，我做了缓存优化", hesitantTelemetry, Map.of(), 70.0, true);
        assertEquals(0, exemptResult.get("impressionDelta"));
        assertEquals(true, exemptResult.get("exempt"));

        Map<String, Object> textOnly = DeliveryRubric.evaluate("我使用复合索引和限流方案完成了性能优化。", null, Map.of(), 80.0, false);
        assertEquals("TEXT_ONLY", textOnly.get("mode"));
        assertNull(textOnly.get("score"));
        assertEquals(0, textOnly.get("impressionDelta"));
    }
}
