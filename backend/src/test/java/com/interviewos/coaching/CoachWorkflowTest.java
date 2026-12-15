package com.interviewos.coaching;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {"interviewos.llm.provider=mock", "interviewos.llm.api-key="})
@AutoConfigureMockMvc
class CoachWorkflowTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @MockitoBean CoachAiPort ai;
    private String token;
    private static final String RESUME = "我负责校园交易平台的商品查询，使用慢查询日志定位索引问题，通过同数据压测验证性能，补充了分页回归测试。";
    @BeforeEach void login() throws Exception {
        token = json(post("/api/v1/auth/register"), Map.of("email", UUID.randomUUID()+"@test.dev", "password", "TestPass123!", "displayName", "测试用户", "roles", List.of("CANDIDATE")), 200).path("token").asText();
        ModelGateway offline = new ModelGateway(mapper, "mock", "", "", "test", 2, "medium");
        CoachAiAdapter adapter = new CoachAiAdapter(offline);
        when(ai.plan(anyString(), anyString(), anyString())).thenAnswer(inv -> adapter.plan(inv.getArgument(0), inv.getArgument(1), inv.getArgument(2)));
        when(ai.question(anyMap(), anyString())).thenAnswer(inv -> inv.getArgument(1));
        when(ai.review(anyMap(), anyString())).thenAnswer(inv -> adapter.review(inv.getArgument(0), inv.getArgument(1)));
        when(ai.hint(anyMap(), anyInt())).thenAnswer(inv -> adapter.hint(inv.getArgument(0), inv.getArgument(1)));
        when(ai.outline(anyMap(), anyString())).thenAnswer(inv -> adapter.outline(inv.getArgument(0), inv.getArgument(1)));
    }
    private JsonNode json(MockHttpServletRequestBuilder req, Object body, int expected) throws Exception {
        if (token != null) req.header("Authorization", "Bearer " + token);
        if (body != null) req.contentType("application/json").content(mapper.writeValueAsString(body));
        return mapper.readTree(mvc.perform(req).andExpect(status().is(expected)).andReturn().getResponse().getContentAsString()).path("data");
    }
    private JsonNode plan() throws Exception { return json(post("/api/v1/coach/plans"), Map.of("resumeText", RESUME, "target", "后端工程师", "jd", "性能与问题定位"), 200); }
    private JsonNode start(JsonNode p) throws Exception { return json(post("/api/v1/coach/practices"), Map.of("planId", p.path("id").asText(), "nodeId", p.path("nodes").get(0).path("id").asText()), 200); }
    private JsonNode answer(JsonNode p, String requestId) throws Exception { return json(post("/api/v1/coach/practices/"+p.path("id").asText()+"/answers"), Map.of("questionId", p.path("question").path("id").asText(), "text", RESUME, "requestId", requestId, "durationSeconds", 32), 200); }

    @Test void FR_CO_02_duplicateAnswersAndStaleQuestionsAreSafe() throws Exception {
        JsonNode p = start(plan()); String request = UUID.randomUUID().toString(); JsonNode after = answer(p, request);
        assertEquals(1, after.path("answers").size()); assertEquals(1, answer(p, request).path("answers").size());
        assertTrue(after.path("answers").get(0).path("feedback").path("score").isNull());
        json(post("/api/v1/coach/practices/"+p.path("id").asText()+"/answers"), Map.of("questionId", p.path("question").path("id").asText(), "text", RESUME, "requestId", UUID.randomUUID().toString()), 409);
        verify(ai, times(1)).review(anyMap(), anyString());
    }
    @Test void FR_CO_03_04_retryPreservesOriginalAndHintAttribution() throws Exception {
        JsonNode p = start(plan()); String path = "/api/v1/coach/practices/"+p.path("id").asText();
        JsonNode hinted = json(post(path+"/hints"), Map.of("questionId", p.path("question").path("id").asText(), "requestId", UUID.randomUUID().toString()), 200);
        JsonNode answered = answer(hinted, UUID.randomUUID().toString()); JsonNode original = answered.path("answers").get(0);
        assertEquals(1, original.path("hintLevel").asInt()); assertEquals(1, original.path("hints").size());
        JsonNode retry = json(post("/api/v1/coach/practices"), Map.of("mode", "RETRY", "sourcePracticeId", p.path("id").asText(), "sourceAttemptId", original.path("id").asText()), 200);
        assertEquals(original.path("question").asText(), retry.path("question").path("text").asText()); assertEquals(1, retry.path("hintLevel").asInt());
        JsonNode finalRetry = answer(retry, UUID.randomUUID().toString()); assertEquals("COMPLETED", finalRetry.path("status").asText());
        assertEquals(1, finalRetry.path("answers").get(0).path("hints").size());
        assertEquals(RESUME, finalRetry.path("answers").get(0).path("comparison").path("before").asText());
        assertEquals(1, json(get(path), null, 200).path("answers").size());
    }
    @Test void FR_CO_01_07_userIsolationAlsoAppliesToDerivedRecords() throws Exception {
        JsonNode p = answer(start(plan()), UUID.randomUUID().toString()); String ownerToken = token;
        login();
        json(get("/api/v1/coach/practices/"+p.path("id").asText()), null, 403);
        json(post("/api/v1/coach/practices"), Map.of("mode", "RETRY", "sourcePracticeId", p.path("id").asText(), "sourceAttemptId", p.path("answers").get(0).path("id").asText()), 403);
        json(post("/api/v1/coach/stories"), Map.of("practiceId", p.path("id").asText(), "attemptId", p.path("answers").get(0).path("id").asText()), 403);
        token = ownerToken;
        json(get("/api/v1/coach/practices/"+p.path("id").asText()), null, 200);
    }
    @Test void FR_CO_06_scenarioRevealsMaterialOnlyAtTheCorrectStage() throws Exception {
        JsonNode p = json(post("/api/v1/coach/practices"), Map.of("mode", "SCENARIO", "scenarioId", "backend-incident"), 200);
        assertFalse(p.path("material").asText().contains("92%"));
        p = answer(p, UUID.randomUUID().toString()); assertTrue(p.path("material").asText().contains("92%"));
        p = answer(p, UUID.randomUUID().toString()); assertTrue(p.path("material").asText().contains("450ms"));
        p = answer(p, UUID.randomUUID().toString()); assertEquals("COMPLETED", p.path("status").asText());
        assertEquals(3, p.path("answers").size()); assertTrue(p.path("answers").get(0).path("material").asText().contains("2.8s"));
    }
    @Test void FR_CO_07_storyRequiresConfirmationAndEditsInvalidateOldOutlines() throws Exception {
        JsonNode p = answer(start(plan()), UUID.randomUUID().toString());
        Map<String, String> source = Map.of("practiceId", p.path("id").asText(), "attemptId", p.path("answers").get(0).path("id").asText());
        JsonNode story = json(post("/api/v1/coach/stories"), source, 200);
        assertEquals(story.path("id"), json(post("/api/v1/coach/stories"), source, 200).path("id"));
        String path = "/api/v1/coach/stories/"+story.path("id").asText();
        json(post(path+"/outlines"), Map.of("length", "2分钟"), 409);
        json(put(path), Map.of("title", "我的项目", "content", RESUME, "confirmed", true), 200);
        assertFalse(json(post(path+"/outlines"), Map.of("length", "2分钟"), 200).path("outlines").isEmpty());
        JsonNode edited = json(put(path), Map.of("title", "修改项目", "content", RESUME+"另有待补充细节。", "confirmed", false), 200);
        assertTrue(edited.path("outlines").isEmpty()); assertEquals(RESUME, edited.path("originalText").asText());
    }
    @Test void FR_CO_05_onlyGroundedUnassistedTransferUpdatesMastery() throws Exception {
        when(ai.review(anyMap(), anyString())).thenReturn(Map.of("source", "MODEL", "rubricVersion", "test", "score", 75, "passed", true,
                "summary", "证据完整", "dimensions", List.of(), "gaps", List.of(), "nextAction", "复测", "nextQuestion", "为什么选择这个方案？"));
        JsonNode p = start(plan());
        p = json(post("/api/v1/coach/practices/"+p.path("id").asText()+"/hints"), Map.of("questionId", p.path("question").path("id").asText(), "requestId", UUID.randomUUID().toString()), 200);
        p = answer(p, UUID.randomUUID().toString());
        assertEquals("ASSISTED", json(get("/api/v1/coach/dashboard"), null, 200).path("plans").get(0).path("nodes").get(0).path("status").asText());
        JsonNode transfer = json(post("/api/v1/coach/practices"), Map.of("mode", "TRANSFER", "sourcePracticeId", p.path("id").asText(), "sourceAttemptId", p.path("answers").get(0).path("id").asText()), 200);
        assertEquals(0, transfer.path("hintLevel").asInt()); assertNotEquals(p.path("answers").get(0).path("question").asText(), transfer.path("question").path("text").asText());
        answer(transfer, UUID.randomUUID().toString());
        assertEquals("TRANSFERRED", json(get("/api/v1/coach/dashboard"), null, 200).path("plans").get(0).path("nodes").get(0).path("status").asText());
    }
    @Test void FR_CO_02_draftSurvivesReload() throws Exception {
        JsonNode p = start(plan()); String path = "/api/v1/coach/practices/"+p.path("id").asText();
        json(put(path+"/draft"), Map.of("questionId", p.path("question").path("id").asText(), "text", "草稿中的排查顺序"), 200);
        assertEquals("草稿中的排查顺序", json(get(path), null, 200).path("draft").asText());
    }

    @Test void FR_AI_01_modelFailureDoesNotAdvanceQuestionOrSaveAPartialScore() throws Exception {
        JsonNode p = start(plan());
        when(ai.review(anyMap(), anyString())).thenThrow(ModelGateway.invalid());
        String path = "/api/v1/coach/practices/"+p.path("id").asText();
        json(post(path+"/answers"), Map.of("questionId", p.path("question").path("id").asText(), "text", RESUME, "requestId", UUID.randomUUID().toString()), 502);
        JsonNode restored = json(get(path), null, 200);
        assertEquals(p.path("question"), restored.path("question")); assertEquals(0, restored.path("answers").size());
    }

    @Test void FR_CO_02_reusingSubmissionIdForDifferentTextIsRejected() throws Exception {
        JsonNode p = start(plan()); String request = UUID.randomUUID().toString(); answer(p, request);
        json(post("/api/v1/coach/practices/"+p.path("id").asText()+"/answers"), Map.of("questionId", p.path("question").path("id").asText(), "text", "另一份不同的回答", "requestId", request), 409);
    }
}
