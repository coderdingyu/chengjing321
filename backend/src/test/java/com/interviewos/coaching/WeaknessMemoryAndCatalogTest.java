package com.interviewos.coaching;

import com.interviewos.ai.SixDimensionRubric;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class WeaknessMemoryAndCatalogTest {

    @Test
    void FR_HR_01_catalogIncludesFourHrPressureScenarios() {
        var ids = ScenarioCatalog.all().stream().map(s -> String.valueOf(s.get("id"))).toList();
        assertTrue(ids.contains("hr-salary-negotiation"));
        assertTrue(ids.contains("hr-career-gap"));
        assertTrue(ids.contains("hr-leaving-reason"));
        assertTrue(ids.contains("hr-competing-offers"));
    }

    @Test
    void FR_MEM_01_extractsRecurringWeakDimensionsAndHesitationAcrossCompletedRooms() {
        var answer = new LinkedHashMap<String, Object>();
        answer.put("id", "a1");
        answer.put("round", 1);
        answer.put("question", "请讲讲缓存一致性");
        answer.put("text", "嗯那个我们大概用 Redis 吧");
        answer.put("gradeStatus", "COMPLETED");
        answer.put("feedback", Map.of(
                "source", "MODEL",
                "rubricVersion", SixDimensionRubric.VERSION,
                "score", 48,
                "dimensions", List.of(
                        Map.of("key", "knowledge", "label", "专业知识", "score", 2, "quote", "Redis", "reason", "缺少原理"),
                        Map.of("key", "outcome", "label", "结果与反思", "score", 1, "quote", "大概", "reason", "缺少量化结果")
                ),
                "delivery", Map.of(
                        "status", "ASSESSED",
                        "score", 1,
                        "label", "明显支支吾吾",
                        "impressionDelta", -8,
                        "evidence", List.of("出现 3 次长停顿")
                )
        ));

        var room = new LinkedHashMap<String, Object>();
        room.put("status", "COMPLETED");
        room.put("rubricVersion", SixDimensionRubric.VERSION);
        room.put("roundMode", "ALL");
        room.put("deck", InterviewBlueprint.deck(ScenarioCatalog.get("backend-incident"), "ALL", "auto", "natural", ""));
        room.put("answers", List.of(answer));
        room.put("turns", List.of());

        var weaknesses = InterviewBlueprint.extractPriorWeaknesses(List.of(room));
        assertFalse(weaknesses.isEmpty());
        assertTrue(weaknesses.stream().anyMatch(w -> "outcome".equals(w.get("key"))));
        assertTrue(weaknesses.stream().anyMatch(w -> "delivery".equals(w.get("key"))));
    }
}
