package com.interviewos.coaching;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.InterviewDialoguePort;
import com.interviewos.ai.LiveProtocol;
import com.interviewos.ai.LiveVoicePort;
import com.interviewos.ai.ModelContext;
import com.interviewos.ai.ModelGateway;
import com.interviewos.ai.VoicePort;
import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;

import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:immersivespeak;MODE=MYSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "interviewos.llm.provider=mock",
        "interviewos.llm.api-key="
})
@AutoConfigureMockMvc
class ImmersiveSpeechTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired CoachStore store;
    @Autowired ImmersiveJobs jobs;

    @MockitoBean ModelGateway gateway;
    @MockitoBean InterviewDialoguePort dialogue;
    @MockitoBean VoicePort voice;
    @MockitoBean LiveVoicePort live;

    private String token;
    private String userId;

    @BeforeEach
    void setup() throws Exception {
        token = null;
        JsonNode auth = call(post("/api/v1/auth/register"), Map.of(
                "email", UUID.randomUUID() + "@test.dev",
                "password", "TestPass123!",
                "displayName", "朗读测试"
        ), 200);
        token = auth.path("token").asText();
        userId = auth.path("user").path("id").asText();

        when(gateway.dialogueConfigured()).thenReturn(true);
        when(gateway.status()).thenReturn(Map.of("configured", true, "model", "test"));
        when(dialogue.respond(anyMap())).thenReturn(Map.of(
                "intent", "ANSWER",
                "decision", "FOLLOW_UP",
                "reply", "追问一句：你的本地缓存过期窗口怎么避免旧价格？"
        ));
        when(voice.configured()).thenReturn(false);
        when(live.status()).thenReturn(Map.of("configured", false, "provider", "stepfun", "voices", LiveProtocol.STEP.voices()));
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
    void FR_IMM_01_speakEnforcesOwnershipServerInterviewerLookupAndOfflineFallback() throws Exception {
        var configs = List.of(InterviewerProfiles.defaults(1), InterviewerProfiles.defaults(2), InterviewerProfiles.defaults(3));
        JsonNode room = call(post("/api/v1/immersive"), Map.of(
                "scenarioId", "backend-incident",
                "roundMode", "ALL",
                "roundConfigs", configs
        ), 200);
        String roomId = room.path("id").asText();
        String openingId = room.path("turns").get(0).path("id").asText();
        String openingText = room.path("turns").get(0).path("text").asText();

        // Advance one turn so we have opening + candidate turn + interviewer follow-up
        JsonNode job = call(post("/api/v1/immersive/" + roomId + "/turns"), Map.of(
                "questionId", room.path("question").path("id").asText(),
                "text", "我先用慢日志定位深度分页，再引入多级缓存把 P99 降下来。",
                "requestId", UUID.randomUUID().toString(),
                "intent", "ANSWER"
        ), 200);
        await().atMost(Duration.ofSeconds(10)).pollInterval(Duration.ofMillis(80)).until(() -> {
            jobs.dispatch();
            String s = call(get("/api/v1/immersive/jobs/" + job.path("id").asText()), null, 200).path("status").asText();
            return "COMPLETED".equals(s) || "FAILED".equals(s);
        });
        JsonNode updated = call(get("/api/v1/immersive/" + roomId), null, 200);
        String candidateMsgId = updated.path("turns").get(1).path("id").asText();
        String followupMsgId = updated.path("turns").get(2).path("id").asText();
        String followupText = updated.path("turns").get(2).path("text").asText();

        // 1) Offline without messageId reads latest interviewer follow-up and ignores untrusted client text
        JsonNode latestSpeak = call(post("/api/v1/immersive/" + roomId + "/speak"),
                Map.of("text", "客户端注入任意文本绝不能被合成"), 200);
        assertFalse(latestSpeak.path("configured").asBoolean());
        assertEquals(followupText, latestSpeak.path("text").asText());
        assertEquals(followupMsgId, latestSpeak.path("messageId").asText());

        // 2) Offline with specific interviewer messageId reads opening turn
        JsonNode openingSpeak = call(post("/api/v1/immersive/" + roomId + "/speak"),
                Map.of("messageId", openingId), 200);
        assertFalse(openingSpeak.path("configured").asBoolean());
        assertEquals(openingText, openingSpeak.path("text").asText());

        // 3) Candidate messageId and unknown messageId are rejected (400)
        call(post("/api/v1/immersive/" + roomId + "/speak"), Map.of("messageId", candidateMsgId), 400);
        call(post("/api/v1/immersive/" + roomId + "/speak"), Map.of("messageId", "non-existent-id"), 400);

        // 4) Non-existent room -> 404; unauthenticated -> 401; another user -> 403
        call(post("/api/v1/immersive/missing-room/speak"), Map.of(), 404);
        String ownerToken = token;
        token = null;
        mvc.perform(post("/api/v1/immersive/" + roomId + "/speak")).andExpect(status().isUnauthorized());

        JsonNode otherUser = call(post("/api/v1/auth/register"), Map.of(
                "email", UUID.randomUUID() + "@test.dev",
                "password", "TestPass123!",
                "displayName", "其他用户"
        ), 200);
        token = otherUser.path("token").asText();
        call(post("/api/v1/immersive/" + roomId + "/speak"), Map.of(), 403);
        token = ownerToken;
    }

    @Test
    void FR_PERSONA_02_configuredVoiceSynthesizesMergedWavWithoutQuotaAndProtectsUserConcurrency() throws Exception {
        var configs = List.of(InterviewerProfiles.defaults(1), InterviewerProfiles.defaults(2), InterviewerProfiles.defaults(3));
        JsonNode room = call(post("/api/v1/immersive"), Map.of(
                "scenarioId", "backend-incident",
                "roundMode", "ALL",
                "roundConfigs", configs
        ), 200);
        String roomId = room.path("id").asText();

        when(voice.configured()).thenReturn(true);
        byte[] wav1 = sampleWav(new byte[]{1, 0, 2, 0});
        byte[] wav2 = sampleWav(new byte[]{3, 0, 4, 0});
        AutoCloseable ttsHandle = mock(AutoCloseable.class);
        when(voice.speak(anyString(), eq("wenrounansheng"), any())).thenAnswer(inv -> {
            assertEquals(userId, ModelContext.user());
            Consumer<Map<String, Object>> cb = inv.getArgument(2);
            cb.accept(Map.of("type", "audio.delta", "audio", Base64.getEncoder().encodeToString(wav1)));
            cb.accept(Map.of("type", "audio.delta", "audio", Base64.getEncoder().encodeToString(wav2)));
            cb.accept(Map.of("type", "audio.done"));
            return ttsHandle;
        });

        Integer beforeUnits = jdbc.queryForList("SELECT units FROM daily_usage WHERE user_id=?", userId)
                .stream().map(r -> ((Number) r.get("units")).intValue()).findFirst().orElse(0);

        JsonNode res = call(post("/api/v1/immersive/" + roomId + "/speak"), null, 200);
        assertTrue(res.path("configured").asBoolean());
        assertEquals("wav", res.path("format").asText());
        assertEquals(24000, res.path("sampleRate").asInt());
        assertEquals("wenrounansheng", res.path("voice").asText());
        byte[] merged = Base64.getDecoder().decode(res.path("audio").asText());
        assertEquals("RIFF", new String(merged, 0, 4, StandardCharsets.US_ASCII));
        assertEquals(44 + 8, merged.length);
        verify(ttsHandle).close();

        // Must NOT deduct daily AI grading quota
        Integer afterUnits = jdbc.queryForList("SELECT units FROM daily_usage WHERE user_id=?", userId)
                .stream().map(r -> ((Number) r.get("units")).intValue()).findFirst().orElse(0);
        assertEquals(beforeUnits, afterUnits);

        // Single-user concurrency guard
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ImmersiveSpeechService directService = new ImmersiveSpeechService(store, voice, live);
        AuthUser actor = new AuthUser(userId, "test@test.dev", "朗读测试", Set.of("CANDIDATE"));
        when(voice.speak(anyString(), eq("wenrounansheng"), any())).thenAnswer(inv -> {
            Consumer<Map<String, Object>> cb = inv.getArgument(2);
            CompletableFuture.runAsync(() -> {
                entered.countDown();
                try {
                    release.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException ignored) {}
                cb.accept(Map.of("type", "audio.delta", "audio", Base64.getEncoder().encodeToString(wav1)));
                cb.accept(Map.of("type", "audio.done"));
            });
            return ttsHandle;
        });

        ExecutorService pool = Executors.newSingleThreadExecutor();
        try {
            Future<Map<String, Object>> first = pool.submit(() -> directService.speak(actor, roomId, null));
            assertTrue(entered.await(3, TimeUnit.SECONDS));
            ApiException conflict = assertThrows(ApiException.class, () -> directService.speak(actor, roomId, null));
            assertEquals(409, conflict.getStatus().value());
            release.countDown();
            assertTrue((Boolean) first.get(5, TimeUnit.SECONDS).get("configured"));
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    @Test
    void FR_PERSONA_02_liveFallbackAndTextLengthBoundsAreEnforced() {
        AuthUser actor = new AuthUser(userId, "test@test.dev", "朗读测试", Set.of("CANDIDATE"));
        CoachDocument overlong = store.create(actor, "IMMERSIVE", Map.of(
                "status", "ACTIVE",
                "question", Map.of("id", "q-long", "text", "长".repeat(2001))
        ));
        ImmersiveSpeechService directService = new ImmersiveSpeechService(store, voice, live);
        assertThrows(ApiException.class, () -> directService.speak(actor, overlong.getId(), null));

        CoachDocument fallbackDoc = store.create(actor, "IMMERSIVE", Map.of(
                "status", "ACTIVE",
                "question", Map.of("id", "q-ok", "text", "请说明你的缓存预热策略。")
        ));
        when(voice.configured()).thenReturn(false);
        when(live.status()).thenReturn(Map.of(
                "configured", true,
                "provider", "openai",
                "sampleRate", 24000,
                "voices", LiveProtocol.OPENAI.voices()
        ));
        LiveVoicePort.Channel liveChannel = mock(LiveVoicePort.Channel.class);
        when(live.connect(anyString(), anyString(), any())).thenAnswer(inv -> {
            Consumer<Map<String, Object>> cb = inv.getArgument(2);
            cb.accept(Map.of("type", "audio.delta", "audio", "AAABAA=="));
            cb.accept(Map.of("type", "response.done"));
            return liveChannel;
        });

        Map<String, Object> result = directService.speak(actor, fallbackDoc.getId(), null);
        assertEquals(true, result.get("configured"));
        assertEquals("pcm16", result.get("format"));
        assertEquals(24000, result.get("sampleRate"));
        assertEquals("AAABAA==", result.get("audio"));
        verify(liveChannel).close();
    }

    private static byte[] sampleWav(byte[] pcm) {
        ByteBuffer buf = ByteBuffer.allocate(44 + pcm.length).order(ByteOrder.LITTLE_ENDIAN);
        buf.put("RIFF".getBytes(StandardCharsets.US_ASCII));
        buf.putInt(36 + pcm.length);
        buf.put("WAVE".getBytes(StandardCharsets.US_ASCII));
        buf.put("fmt ".getBytes(StandardCharsets.US_ASCII));
        buf.putInt(16);
        buf.putShort((short) 1);
        buf.putShort((short) 1);
        buf.putInt(24000);
        buf.putInt(48000);
        buf.putShort((short) 2);
        buf.putShort((short) 16);
        buf.put("data".getBytes(StandardCharsets.US_ASCII));
        buf.putInt(pcm.length);
        buf.put(pcm);
        return buf.array();
    }
}
