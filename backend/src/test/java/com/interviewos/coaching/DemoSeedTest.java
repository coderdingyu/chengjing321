package com.interviewos.coaching;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.CoachAiAdapter;
import com.interviewos.ai.SixDimensionRubric;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:demoseed;MODE=MYSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "interviewos.llm.provider=mock",
        "interviewos.llm.api-key="
})
@AutoConfigureMockMvc
class DemoSeedTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;

    private String token;
    private String userId;

    @BeforeEach
    void register() throws Exception {
        token = null;
        JsonNode auth = call(post("/api/v1/auth/register"), Map.of(
                "email", UUID.randomUUID() + "@test.dev",
                "password", "TestPass123!",
                "displayName", "作品集体验官"
        ), 200);
        token = auth.path("token").asText();
        userId = auth.path("user").path("id").asText();
    }

    private JsonNode call(MockHttpServletRequestBuilder req, Object body, int expectedStatus) throws Exception {
        if (token != null) {
            req.header("Authorization", "Bearer " + token);
        }
        if (body != null) {
            req.contentType("application/json").content(mapper.writeValueAsString(body));
        }
        String raw = mvc.perform(req).andExpect(status().is(expectedStatus)).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return mapper.readTree(raw).path("data");
    }

    @Test
    void FR_CO_01_08_demoSeedIsIdempotentGroundsAllEvidenceAndPopulatesDashboardHistoryStatsAndRehearsal() throws Exception {
        // 1) First demo-seed inserts complete portfolio dataset
        JsonNode first = call(post("/api/v1/coach/demo-seed"), null, 200);
        assertTrue(first.path("seeded").asBoolean());
        assertFalse(first.path("alreadySeeded").asBoolean());
        assertTrue(first.path("demoSample").asBoolean());
        assertEquals(1, first.path("plans").asInt());
        assertEquals(3, first.path("stories").asInt());
        assertEquals(4, first.path("practices").asInt());
        assertEquals(1, first.path("immersive").asInt());
        assertEquals(3, first.path("reviewItems").asInt());

        Integer docCount = jdbc.queryForObject("SELECT COUNT(*) FROM coach_documents WHERE user_id=?", Integer.class, userId);
        assertEquals(12, docCount);

        // 2) Second demo-seed is strictly idempotent
        JsonNode second = call(post("/api/v1/coach/demo-seed"), null, 200);
        assertFalse(second.path("seeded").asBoolean());
        assertTrue(second.path("alreadySeeded").asBoolean());
        assertEquals(first.path("planId").asText(), second.path("planId").asText());
        assertEquals(first.path("immersiveId").asText(), second.path("immersiveId").asText());
        assertEquals(12, jdbc.queryForObject("SELECT COUNT(*) FROM coach_documents WHERE user_id=?", Integer.class, userId));

        // 3) Dashboard verifies PLAN (7 nodes across completed/in-progress/unpracticed), STORIES (3), PRACTICES (4 with ~60 -> ~78 growth curve)
        JsonNode dashboard = call(get("/api/v1/coach/dashboard"), null, 200);
        assertEquals(1, dashboard.path("plans").size());
        JsonNode plan = dashboard.path("plans").get(0);
        assertTrue(plan.path("demoSample").asBoolean());
        assertTrue(plan.path("target").asText().contains("高并发商品与订单系统"));
        assertEquals(7, plan.path("nodes").size());
        Set<String> statuses = new HashSet<>();
        for (JsonNode node : plan.path("nodes")) {
            statuses.add(node.path("status").asText());
            assertTrue(plan.path("resumeText").asText().contains(node.path("sourceQuote").asText()));
        }
        assertTrue(statuses.contains("INDEPENDENT"));
        assertTrue(statuses.contains("NEEDS_WORK"));
        assertTrue(statuses.contains("UNPRACTICED"));

        assertEquals(3, dashboard.path("stories").size());
        assertEquals(4, dashboard.path("practices").size());

        // Verify practice growth curve (~60 -> 69 -> 75 -> 78) and CLAUDE.md EvidenceRef / UNCOVERED hard constraints
        List<JsonNode> chronological = new ArrayList<>();
        dashboard.path("practices").forEach(chronological::add);
        chronological.sort(Comparator.comparing(p -> p.path("createdAt").asText()));

        List<Double> sessionAverages = new ArrayList<>();
        int uncoveredCount = 0;
        int hintedAttempts = 0;
        for (JsonNode p : chronological) {
            assertTrue(p.path("demoSample").asBoolean());
            List<Integer> scores = new ArrayList<>();
            for (JsonNode ans : p.path("answers")) {
                if (ans.path("hintLevel").asInt() > 0) {
                    hintedAttempts++;
                    assertFalse(ans.path("hints").isEmpty());
                }
                String answerText = ans.path("text").asText();
                JsonNode fb = ans.path("feedback");
                if (!fb.path("score").isNull()) {
                    scores.add(fb.path("score").asInt());
                }
                for (JsonNode dim : fb.path("dimensions")) {
                    if (dim.path("score").isNull()) {
                        assertEquals("UNCOVERED", dim.path("status").asText());
                        assertEquals("", dim.path("quote").asText());
                        uncoveredCount++;
                    } else {
                        assertEquals("EVIDENCED", dim.path("status").asText());
                        String quote = dim.path("quote").asText();
                        assertFalse(quote.isBlank());
                        assertTrue(answerText.contains(quote));
                        assertEquals(quote, dim.path("evidenceRef").path("quote").asText());
                    }
                }
            }
            double avg = scores.stream().mapToInt(Integer::intValue).average().orElseThrow();
            sessionAverages.add(avg);
        }
        assertTrue(hintedAttempts >= 2);
        assertTrue(uncoveredCount >= 1);
        assertEquals(59.5, sessionAverages.get(0), 1.0);
        assertEquals(69.0, sessionAverages.get(1), 1.0);
        assertEquals(75.0, sessionAverages.get(2), 1.0);
        assertEquals(78.0, sessionAverages.get(3), 1.0);

        // 4) TrainingHistory & Statistics are synced via training_summaries columns
        JsonNode history = call(get("/api/v1/coach/history"), null, 200);
        assertEquals(5, history.path("total").asInt());
        assertEquals("IMMERSIVE", history.path("items").get(0).path("kind").asText());

        JsonNode stats = call(get("/api/v1/coach/statistics"), null, 200);
        assertEquals(5, stats.path("totals").path("sessions").asInt());
        assertEquals(5, stats.path("totals").path("completed").asInt());
        assertEquals(14, stats.path("totals").path("answers").asInt());
        assertEquals(14, stats.path("totals").path("assessed").asInt());
        assertEquals(0, stats.path("totals").path("pending").asInt());
        assertEquals(0, stats.path("totals").path("failed").asInt());
        Set<String> rubrics = new HashSet<>();
        stats.path("groups").forEach(g -> rubrics.add(g.path("rubricVersion").asText()));
        assertTrue(rubrics.contains(CoachAiAdapter.RUBRIC));
        assertTrue(rubrics.contains(SixDimensionRubric.VERSION));

        // 5) Completed 3-round IMMERSIVE room (一面林知、二面沈言、三面陆遥 + Six-Dimension Report + Speak endpoint)
        String immId = first.path("immersiveId").asText();
        JsonNode room = call(get("/api/v1/immersive/" + immId), null, 200);
        assertEquals("COMPLETED", room.path("status").asText());
        assertEquals(3, room.path("roundConfigs").size());
        assertEquals("lin", room.path("roundConfigs").get(0).path("avatarId").asText());
        assertEquals("shen", room.path("roundConfigs").get(1).path("avatarId").asText());
        assertEquals("lu", room.path("roundConfigs").get(2).path("avatarId").asText());
        assertEquals(6, room.path("answers").size());

        JsonNode report = call(get("/api/v1/immersive/" + immId + "/report"), null, 200);
        assertEquals(SixDimensionRubric.VERSION, report.path("rubricVersion").asText());
        assertEquals(6, report.path("dimensions").size());
        assertEquals(3, report.path("rounds").size());
        for (JsonNode dim : report.path("dimensions")) {
            assertFalse(dim.path("score").isNull());
            assertTrue(dim.path("coverage").asInt() >= 1);
        }

        JsonNode speakOffline = call(post("/api/v1/immersive/" + immId + "/speak"),
                Map.of("messageId", room.path("turns").get(0).path("id").asText()), 200);
        assertFalse(speakOffline.path("configured").asBoolean());
        assertTrue(speakOffline.path("text").asText().contains("林知"));

        // 6) Rehearsal 3 items (1/3/7 day rhythm) and interactive start
        JsonNode rehearsal = call(get("/api/v1/coach/rehearsal"), null, 200);
        assertEquals(3, rehearsal.path("items").size());
        assertEquals(3, rehearsal.path("dueCount").asInt());
        String reviewItemId = rehearsal.path("items").get(0).path("id").asText();
        JsonNode startedRecall = call(post("/api/v1/coach/rehearsal/" + reviewItemId + "/start"), null, 200);
        assertEquals("RECALL", startedRecall.path("mode").asText());
        assertEquals("ACTIVE", startedRecall.path("status").asText());

        // 7) User isolation: a newly registered user starts empty
        register();
        assertEquals(0, call(get("/api/v1/coach/history"), null, 200).path("total").asInt());
    }

    @Test
    void FR_DEP_01_spaHistoryRouteIsPubliclyPermittedAndForwardedToIndex() throws Exception {
        mvc.perform(get("/history"))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl("/index.html"));
    }
}
