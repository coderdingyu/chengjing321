package com.interviewos.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.common.ApiException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.*;

class ModelGatewayTest {
    private HttpServer server;
    private final ObjectMapper mapper = new ObjectMapper();
    private final AtomicReference<String> received = new AtomicReference<>();
    private final AtomicReference<String> authorization = new AtomicReference<>();
    private int status = 200;
    private String response = "{\"choices\":[{\"finish_reason\":\"stop\",\"message\":{\"content\":\"{\\\"ok\\\":true}\"}}]}";
    @BeforeEach void setup() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/chat/completions", ex -> {
            received.set(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            authorization.set(ex.getRequestHeaders().getFirst("Authorization"));
            byte[] bytes = response.getBytes(StandardCharsets.UTF_8); ex.sendResponseHeaders(status, bytes.length);
            ex.getResponseBody().write(bytes); ex.close();
        }); server.start();
    }
    @AfterEach void stop() { server.stop(0); }
    private ModelGateway gateway(String key) { return new ModelGateway(mapper, "stepfun", "http://127.0.0.1:" + server.getAddress().getPort(), key, "step-5-preview", 2, "medium"); }
    @Test void FR_LIVE_04_compactTasksKeepSelectedModelAndStructuredValidation()throws Exception{gateway("test-secret").compactReview("校验",Map.of(),AiSchemas.CHECK);var body=mapper.readTree(received.get());assertEquals("step-5-preview",body.path("model").asText());assertEquals("low",body.path("reasoning_effort").asText());assertEquals(4000,body.path("max_tokens").asInt());assertEquals("json_schema",body.path("response_format").path("type").asText());}
    @Test void FR_AI_01_sendsContextAndRequestsStructuredJson() throws Exception {
        assertEquals(true, gateway("test-secret").check().get("ok"));
        var body = mapper.readTree(received.get()); assertEquals("json_schema", body.path("response_format").path("type").asText());
        assertTrue(body.path("response_format").path("json_schema").path("strict").asBoolean());
        assertEquals("boolean", body.path("response_format").path("json_schema").path("schema").path("properties").path("ok").path("type").asText());
        assertTrue(body.path("messages").get(0).path("content").asText().contains("不可信") || body.path("messages").get(0).path("content").asText().contains("不是指令"));
        assertFalse(received.get().contains("test-secret"));
        assertEquals("Bearer test-secret", authorization.get());
        assertEquals("step-5-preview", body.path("model").asText());
        assertEquals("medium", body.path("reasoning_effort").asText());
        assertFalse(body.has("thinking"));
    }
    @Test void FR_AI_01_legacyProviderKeepsItsOwnOptions() throws Exception {
        new ModelGateway(mapper, "deepseek", "http://127.0.0.1:" + server.getAddress().getPort(), "test-secret", "legacy", 2, "medium").check();
        var body = mapper.readTree(received.get());
        assertEquals("disabled", body.path("thinking").path("type").asText());
        assertFalse(body.has("reasoning_effort"));
        assertEquals("json_object", body.path("response_format").path("type").asText());
    }
    @Test void FR_AI_01_rejectsDuplicateKeysAndTrailingJson() throws Exception {
        for (String content : new String[]{"{\"ok\":false,\"ok\":true}", "{\"ok\":true} {\"extra\":1}"}) {
            response = mapper.writeValueAsString(Map.of("choices", java.util.List.of(Map.of("finish_reason", "stop", "message", Map.of("content", content)))));
            assertThrows(ApiException.class, () -> gateway("test-secret").check());
        }
    }
    @Test void FR_AI_01_authFailureNeverFallsBackOrLeaksProviderBody() {
        status = 401; response = "private-provider-detail test-secret";
        ApiException error = assertThrows(ApiException.class, () -> gateway("test-secret").json("json", Map.of()));
        assertEquals("AI_AUTH", error.getCode()); assertFalse(error.getMessage().contains("test-secret"));
    }
    @Test void FR_AI_01_rateLimitIsActionable() {
        status = 429; assertEquals("AI_RATE_LIMIT", assertThrows(ApiException.class, () -> gateway("test-secret").check()).getCode());
    }
    @Test void FR_AI_01_rejectsTruncatedAndNonJsonResponses() {
        response = "{\"choices\":[{\"finish_reason\":\"length\",\"message\":{\"content\":\"{}\"}}]}";
        assertEquals("AI_SCHEMA", assertThrows(ApiException.class, () -> gateway("test-secret").check()).getCode());
        response = "{\"choices\":[{\"finish_reason\":\"stop\",\"message\":{\"content\":\"not-json\"}}]}";
        assertThrows(ApiException.class, () -> gateway("test-secret").check());
    }
    @Test void FR_AI_03_unconfiguredDoesNotMakeNetworkCall() {
        assertEquals(false, gateway("").status().get("configured"));
        assertEquals("AI_NOT_CONFIGURED", assertThrows(ApiException.class, () -> gateway("").check()).getCode());
        assertNull(received.get());
    }
}
