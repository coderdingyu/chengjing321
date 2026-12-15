package com.interviewos.avatar;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.coaching.CoachStore;
import com.interviewos.common.ApiException;
import com.interviewos.common.ApiResponse;
import com.interviewos.identity.AuthUser;
import com.interviewos.identity.CurrentUser;
import org.springframework.web.bind.annotation.*;

import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;

import static com.interviewos.coaching.CoachStore.*;

/**
 * FR-DIGITAL-03: Pluggable real-time WebRTC photorealistic digital human gateway.
 * Supports local GPU LiveTalking (MuseTalk / EchoMimicV2 / LivePortrait) and standard WHEP cloud servers,
 * proxying SDP signaling, speech synthesis push, and barge-in interruption without browser CORS friction.
 */
@RestController
@RequestMapping("/api/v1/avatar")
public class DigitalHumanController {
    private static final String DOC_KIND = "AVATAR_CONFIG";
    private static final Set<String> PROVIDERS = Set.of("livetalking", "whep");

    private final CoachStore store;
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    public DigitalHumanController(CoachStore store, ObjectMapper mapper) {
        this.store = store;
        this.mapper = mapper;
    }

    public record AvatarConfigReq(Boolean enabled, String provider, String endpoint, Map<String, String> avatarMap) {}
    public record OfferReq(String sdp, String type, String avatarId) {}
    public record SpeakReq(Object sessionid, String text, Boolean interrupt, Map<String, Object> cue, Map<String, Object> tts) {}
    public record InterruptReq(Object sessionid) {}

    @GetMapping("/config")
    public ApiResponse<Map<String, Object>> getConfig(@CurrentUser AuthUser user) {
        return ApiResponse.ok(loadConfig(user));
    }

    @PutMapping("/config")
    public ApiResponse<Map<String, Object>> saveConfig(@CurrentUser AuthUser user, @RequestBody AvatarConfigReq req) {
        boolean enabled = Boolean.TRUE.equals(req.enabled());
        String provider = req.provider() == null || req.provider().isBlank() ? "livetalking" : req.provider().trim().toLowerCase(Locale.ROOT);
        if (!PROVIDERS.contains(provider)) throw ApiException.badRequest("不支持的数字人协议，仅支持 livetalking 或 whep");
        String endpoint = req.endpoint() == null ? "" : req.endpoint().trim().replaceAll("/+$", "");
        if (enabled || !endpoint.isBlank()) {
            validateEndpoint(endpoint);
        }

        var payload = new LinkedHashMap<String, Object>();
        payload.put("enabled", enabled);
        payload.put("provider", provider);
        payload.put("endpoint", endpoint);
        payload.put("avatarMap", req.avatarMap() == null ? Map.of() : req.avatarMap());

        var existing = store.list(user, DOC_KIND);
        if (existing.isEmpty()) {
            store.create(user, DOC_KIND, payload);
        } else {
            var doc = store.owned(user, str(existing.get(0), "id"), DOC_KIND);
            store.save(doc, payload);
        }
        return ApiResponse.ok(payload);
    }

    @PostMapping("/check")
    public ApiResponse<Map<String, Object>> check(@CurrentUser AuthUser user, @RequestBody(required = false) AvatarConfigReq req) {
        var cfg = loadConfig(user);
        String endpoint = req != null && req.endpoint() != null && !req.endpoint().isBlank()
                ? req.endpoint().trim().replaceAll("/+$", "")
                : str(cfg, "endpoint");
        if (endpoint.isBlank()) {
            return ApiResponse.ok(Map.of("reachable", false, "message", "尚未填写实时数字人服务地址"));
        }
        validateEndpoint(endpoint);
        long start = System.currentTimeMillis();
        try {
            var probe = HttpRequest.newBuilder(URI.create(endpoint + "/"))
                    .timeout(Duration.ofSeconds(4))
                    .GET()
                    .build();
            var res = http.send(probe, HttpResponse.BodyHandlers.discarding());
            long ms = System.currentTimeMillis() - start;
            boolean ok = res.statusCode() >= 200 && res.statusCode() < 500;
            return ApiResponse.ok(Map.of(
                    "reachable", ok,
                    "status", res.statusCode(),
                    "latencyMs", ms,
                    "message", ok ? "实时数字人服务可达（" + ms + "ms）" : "服务返回 HTTP " + res.statusCode()
            ));
        } catch (Exception e) {
            return ApiResponse.ok(Map.of(
                    "reachable", false,
                    "message", "无法连接数字人服务（请确认本地 GPU LiveTalking 或云端网关已启动）：" + e.getMessage()
            ));
        }
    }

    @PostMapping("/offer")
    public ApiResponse<Map<String, Object>> offer(@CurrentUser AuthUser user, @RequestBody OfferReq req) {
        if (req == null || req.sdp() == null || req.sdp().isBlank()) {
            throw ApiException.badRequest("缺少 WebRTC SDP Offer");
        }
        var cfg = requireEnabled(user);
        String endpoint = str(cfg, "endpoint");
        String provider = str(cfg, "provider");
        try {
            if ("whep".equals(provider)) {
                var httpReq = HttpRequest.newBuilder(URI.create(endpoint))
                        .timeout(Duration.ofSeconds(12))
                        .header("Content-Type", "application/sdp")
                        .POST(HttpRequest.BodyPublishers.ofString(req.sdp()))
                        .build();
                var res = http.send(httpReq, HttpResponse.BodyHandlers.ofString());
                if (res.statusCode() < 200 || res.statusCode() >= 300) {
                    throw ApiException.badRequest("WHEP 数字人握手失败（HTTP " + res.statusCode() + "）");
                }
                return ApiResponse.ok(Map.of("sdp", res.body(), "type", "answer", "sessionid", UUID.randomUUID().toString()));
            }
            // Standard LiveTalking JSON WebRTC /offer handshake
            var body = new LinkedHashMap<String, Object>();
            body.put("sdp", req.sdp());
            body.put("type", req.type() == null || req.type().isBlank() ? "offer" : req.type());
            if (req.avatarId() != null && !req.avatarId().isBlank()) {
                var avatarMap = obj(cfg.get("avatarMap"));
                String mapped = str(avatarMap, req.avatarId());
                String resolved = mapped.isBlank() ? req.avatarId() : mapped;
                body.put("avatar", resolved);
                body.put("avatar_id", resolved);
            }
            var httpReq = HttpRequest.newBuilder(URI.create(endpoint + "/offer"))
                    .timeout(Duration.ofSeconds(12))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            var res = http.send(httpReq, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw ApiException.badRequest("数字人 WebRTC 握手失败（HTTP " + res.statusCode() + "）");
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = mapper.readValue(res.body(), LinkedHashMap.class);
            Object sdpVal = parsed.get("sdp");
            if (sdpVal == null || String.valueOf(sdpVal).isBlank()) {
                String upstreamMsg = String.valueOf(parsed.getOrDefault("msg", "数字人服务未返回有效 WebRTC SDP"));
                throw ApiException.badRequest("数字人 WebRTC 握手被拒绝：" + upstreamMsg);
            }
            return ApiResponse.ok(parsed);
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw ApiException.badRequest("连接数字人服务失败：" + e.getMessage());
        }
    }

    @PostMapping("/speak")
    public ApiResponse<Map<String, Object>> speak(@CurrentUser AuthUser user, @RequestBody SpeakReq req) {
        if (req == null || req.text() == null || req.text().isBlank() || req.text().length() > 2000) {
            throw ApiException.badRequest("播报文本无效");
        }
        var cfg = requireEnabled(user);
        if ("whep".equals(str(cfg, "provider"))) {
            return ApiResponse.ok(Map.of("accepted", true, "mode", "whep_passthrough"));
        }
        String endpoint = str(cfg, "endpoint");
        try {
            var body = new LinkedHashMap<String, Object>();
            body.put("text", req.text().trim());
            body.put("type", "echo");
            body.put("interrupt", req.interrupt() == null || req.interrupt());
            if (req.sessionid() != null) body.put("sessionid", req.sessionid());
            if (req.cue() != null && !req.cue().isEmpty()) body.put("cue", req.cue());
            if (req.tts() != null && !req.tts().isEmpty()) body.put("tts", req.tts());

            var httpReq = HttpRequest.newBuilder(URI.create(endpoint + "/human"))
                    .timeout(Duration.ofSeconds(8))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            var res = http.send(httpReq, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw ApiException.badRequest("数字人驱动播报失败（HTTP " + res.statusCode() + "）");
            }
            return ApiResponse.ok(Map.of("accepted", true));
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw ApiException.badRequest("数字人驱动请求失败：" + e.getMessage());
        }
    }

    @PostMapping("/interrupt")
    public ApiResponse<Map<String, Object>> interrupt(@CurrentUser AuthUser user, @RequestBody(required = false) InterruptReq req) {
        var cfg = loadConfig(user);
        if (!Boolean.TRUE.equals(cfg.get("enabled")) || str(cfg, "endpoint").isBlank() || "whep".equals(str(cfg, "provider"))) {
            return ApiResponse.ok(Map.of("interrupted", false));
        }
        try {
            var body = new LinkedHashMap<String, Object>();
            if (req != null && req.sessionid() != null) body.put("sessionid", req.sessionid());
            var httpReq = HttpRequest.newBuilder(URI.create(str(cfg, "endpoint") + "/interrupt_talk"))
                    .timeout(Duration.ofSeconds(4))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            http.send(httpReq, HttpResponse.BodyHandlers.discarding());
            return ApiResponse.ok(Map.of("interrupted", true));
        } catch (Exception e) {
            return ApiResponse.ok(Map.of("interrupted", false));
        }
    }

    @PostMapping("/close")
    public ApiResponse<Map<String, Object>> close(@CurrentUser AuthUser user, @RequestBody(required = false) InterruptReq req) {
        var cfg = loadConfig(user);
        if (!Boolean.TRUE.equals(cfg.get("enabled")) || str(cfg, "endpoint").isBlank() || "whep".equals(str(cfg, "provider"))) {
            return ApiResponse.ok(Map.of("closed", false));
        }
        try {
            var body = new LinkedHashMap<String, Object>();
            if (req != null && req.sessionid() != null) body.put("sessionid", req.sessionid());
            var httpReq = HttpRequest.newBuilder(URI.create(str(cfg, "endpoint") + "/close"))
                    .timeout(Duration.ofSeconds(3))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            http.send(httpReq, HttpResponse.BodyHandlers.discarding());
            return ApiResponse.ok(Map.of("closed", true));
        } catch (Exception e) {
            return ApiResponse.ok(Map.of("closed", false));
        }
    }

    private Map<String, Object> loadConfig(AuthUser user) {
        var rows = store.list(user, DOC_KIND);
        if (rows.isEmpty()) {
            return Map.of("enabled", false, "provider", "livetalking", "endpoint", "", "avatarMap", Map.of());
        }
        var d = rows.get(0);
        return Map.of(
                "enabled", Boolean.TRUE.equals(d.get("enabled")),
                "provider", str(d, "provider").isBlank() ? "livetalking" : str(d, "provider"),
                "endpoint", str(d, "endpoint"),
                "avatarMap", obj(d.get("avatarMap"))
        );
    }

    private Map<String, Object> requireEnabled(AuthUser user) {
        var cfg = loadConfig(user);
        if (!Boolean.TRUE.equals(cfg.get("enabled")) || str(cfg, "endpoint").isBlank()) {
            throw ApiException.badRequest("尚未启用或配置实时真人数字人服务，请前往模型与数字人设置配置。");
        }
        validateEndpoint(str(cfg, "endpoint"));
        return cfg;
    }

    /** Validate endpoint URL: allow localhost/LAN for local GPU LiveTalking, block metadata IPs and URL credentials. */
    private static void validateEndpoint(String endpoint) {
        try {
            URI uri = URI.create(endpoint);
            String scheme = uri.getScheme();
            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
                throw ApiException.badRequest("数字人服务地址必须以 http:// 或 https:// 开头");
            }
            if (uri.getUserInfo() != null) {
                throw ApiException.badRequest("服务地址不得包含内嵌凭据");
            }
            String host = uri.getHost();
            if (host == null || host.isBlank()) {
                throw ApiException.badRequest("数字人服务地址缺少主机名");
            }
            // Block cloud link-local metadata endpoints (169.254.x.x / fe80::)
            InetAddress addr = InetAddress.getByName(host);
            if (addr.isLinkLocalAddress() || addr.isMulticastAddress()) {
                throw ApiException.badRequest("禁止访问链路本地或元数据地址");
            }
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw ApiException.badRequest("数字人服务地址格式无效");
        }
    }
}
