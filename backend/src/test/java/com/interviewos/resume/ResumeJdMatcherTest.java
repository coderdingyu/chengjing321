package com.interviewos.resume;

import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class ResumeJdMatcherTest {

    @Test
    void FR_GAP_01_identifiesMatchedSkillsMissingBlindSpotsAndUnquantifiedClaims() {
        String resume = "负责电商交易系统后端开发，使用 Java、Spring Boot 与 Redis 实现库存扣减。主导重构了订单查询模块，显著优化了系统性能。";
        String jd = "招聘中级后端工程师：精通 Java、Spring Boot、MySQL、Redis、Kafka 和 Kubernetes，熟悉分布式事务与高并发治理。";

        Map<String, Object> result = ResumeJdMatcher.analyze(resume, jd, "后端工程师", 7);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> matched = (List<Map<String, Object>>) result.get("matchedSkills");
        @SuppressWarnings("unchecked")
        List<String> missing = (List<String>) result.get("missingFromResume");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> unquantified = (List<Map<String, String>>) result.get("unquantifiedClaims");

        assertTrue(matched.stream().anyMatch(m -> "Java".equals(m.get("skill"))));
        assertTrue(matched.stream().anyMatch(m -> "Redis".equals(m.get("skill"))));
        assertTrue(missing.contains("Kafka"));
        assertTrue(missing.contains("Kubernetes"));
        assertFalse(unquantified.isEmpty(), "Should flag unquantified claim '显著优化了系统性能'");
        assertNotNull(result.get("matchScore"));
        assertFalse(((List<?>) result.get("countdownPlan")).isEmpty());
    }
}
