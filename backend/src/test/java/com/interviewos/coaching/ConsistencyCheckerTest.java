package com.interviewos.coaching;

import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class ConsistencyCheckerTest {

    @Test
    void FR_CONSISTENCY_01_detectsQpsDiscrepancyAndOwnershipReversal() {
        String resume = "我独立负责秒杀系统重构，峰值 QPS 达到 1.8万，接口 P99 延迟从 820ms 降至 115ms。";
        List<Map<String, Object>> answers = List.of(
                Map.of("id", "a1", "round", 1, "text", "这个秒杀系统上线后实际峰值大概 QPS 2000 左右，主要是同事主导设计，我只是配合做联调。")
        );

        var alerts = ConsistencyChecker.checkSession(resume, answers);
        assertTrue(alerts.stream().anyMatch(a -> "METRIC_DISCREPANCY".equals(a.get("type"))),
                "Should detect 18,000 vs 2,000 QPS discrepancy");
        assertTrue(alerts.stream().anyMatch(a -> "OWNERSHIP_SHIFT".equals(a.get("type"))),
                "Should detect ownership shift from independent lead to assistant");
    }

    @Test
    void FR_CONSISTENCY_01_consistentMetricsProduceNoFalseAlerts() {
        String resume = "使用 Redis 缓存优化，峰值 QPS 5000，P99 延迟 120ms。";
        List<Map<String, Object>> answers = List.of(
                Map.of("id", "a1", "round", 1, "text", "我们压测峰值在 QPS 4800 左右，P99 延迟稳定在 115ms。")
        );
        var alerts = ConsistencyChecker.checkSession(resume, answers);
        assertTrue(alerts.isEmpty(), "Consistent metrics should not trigger false alerts");
    }

    @Test
    void FR_CONSISTENCY_02_beforeAfterLatencyRangeMatchesTargetWithoutFalseAlert() {
        String resume = "接口 P99 延迟从 820ms 降至 115ms，峰值 QPS 达到 1.8万。";
        List<Map<String, Object>> answers = List.of(
                Map.of("id", "a1", "round", 1, "text", "优化上线后接口 P99 延迟稳定在 120ms，大促压测 QPS 约 1.6万。")
        );
        var alerts = ConsistencyChecker.checkSession(resume, answers);
        assertTrue(alerts.isEmpty(), "Answer matching post-optimization value should not false-alert");
    }
}
