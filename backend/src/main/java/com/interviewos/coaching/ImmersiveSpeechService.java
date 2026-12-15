package com.interviewos.coaching;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.LiveVoicePort;
import com.interviewos.ai.ModelContext;
import com.interviewos.ai.VoicePort;
import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;

import static com.interviewos.coaching.CoachStore.*;

/**
 * FR-IMM-01 / FR-VOICE-02 / FR-PERSONA-02:
 * Authenticated, owner-scoped interviewer read-aloud for text and classic modes.
 * Never synthesizes client-supplied text and never deducts daily AI grading quota.
 */
@Service
public class ImmersiveSpeechService {
    private static final int MAX_TEXT_LENGTH = 2000;
    private static final int MAX_AUDIO_BYTES = 2_400_000;

    private final CoachStore store;
    private final VoicePort voice;
    private final LiveVoicePort live;
    private final ObjectMapper mapper = new ObjectMapper();
    private final Set<String> activeUsers = ConcurrentHashMap.newKeySet();
    private final Semaphore slots = new Semaphore(4);

    public ImmersiveSpeechService(CoachStore store, VoicePort voice, LiveVoicePort live) {
        this.store = store;
        this.voice = voice;
        this.live = live;
    }

    public record SpeakReq(String messageId) {}

    public record ResolvedMessage(String id, String text, Map<String, Object> profile) {}

    public static ResolvedMessage resolveMessage(Map<String, Object> state, String messageId, boolean preferLatestTurn) {
        List<Map<String, Object>> messages = new ArrayList<>(rows(state, "turns"));
        if (messages.isEmpty()) {
            messages.addAll(rows(state, "messages"));
        }
        Map<String, Object> question = obj(state.get("question"));
        String requestedId = messageId == null ? "" : messageId.trim();

        String resolvedId = "";
        String text = "";
        Map<String, Object> profile = Map.of();

        if (!requestedId.isEmpty()) {
            Optional<Map<String, Object>> matched = messages.stream()
                    .filter(m -> requestedId.equals(str(m, "id")))
                    .findFirst();
            if (matched.isPresent()) {
                Map<String, Object> msg = matched.get();
                if (!isInterviewerRole(str(msg, "role"))) {
                    throw ApiException.badRequest("只能朗读面试官的发言");
                }
                resolvedId = str(msg, "id");
                text = str(msg, "text").trim();
                profile = obj(msg.get("interviewerProfile"));
            } else if (messages.isEmpty() && requestedId.equals(str(question, "id"))) {
                resolvedId = str(question, "id");
                text = str(question, "text").trim();
            } else {
                throw ApiException.badRequest("未找到指定的面试官发言");
            }
        } else if (preferLatestTurn) {
            for (int i = messages.size() - 1; i >= 0; i--) {
                Map<String, Object> msg = messages.get(i);
                if (isInterviewerRole(str(msg, "role")) && !str(msg, "text").isBlank()) {
                    resolvedId = str(msg, "id");
                    text = str(msg, "text").trim();
                    profile = obj(msg.get("interviewerProfile"));
                    break;
                }
            }
            if (text.isEmpty()) {
                resolvedId = str(question, "id");
                text = str(question, "text").trim();
            }
        } else {
            resolvedId = str(question, "id");
            text = str(question, "text").trim();
        }

        if (text.isEmpty()) {
            throw ApiException.badRequest("当前没有可朗读的面试官发言");
        }
        if (text.length() > MAX_TEXT_LENGTH) {
            throw ApiException.badRequest("问题过长");
        }
        return new ResolvedMessage(resolvedId, text, profile);
    }

    private static boolean isInterviewerRole(String role) {
        return "interviewer".equalsIgnoreCase(role);
    }

    public Map<String, Object> speak(AuthUser user, String id, SpeakReq req) {
        CoachDocument doc = store.owned(user, id, "IMMERSIVE");
        Map<String, Object> state = store.read(doc);
        ResolvedMessage target = resolveMessage(state, req == null ? null : req.messageId(), true);
        Map<String, Object> profile = !target.profile().isEmpty() ? target.profile() : safeEffectiveProfile(state);

        boolean ttsConfigured = Boolean.TRUE.equals(ModelContext.as(user.id(), voice::configured));
        Map<String, Object> liveStatus = ttsConfigured ? Map.of() : ModelContext.as(user.id(), live::status);
        boolean liveConfigured = !ttsConfigured
                && liveStatus != null
                && Boolean.TRUE.equals(liveStatus.get("configured"))
                && !"qwen-live".equals(liveStatus.get("provider"));

        if (!ttsConfigured && !liveConfigured) {
            Map<String, Object> offline = new LinkedHashMap<>();
            offline.put("configured", false);
            offline.put("text", target.text());
            if (!target.id().isEmpty()) {
                offline.put("messageId", target.id());
            }
            return offline;
        }

        if (!activeUsers.add(user.id())) {
            throw ApiException.conflict("当前已有朗读正在合成，请稍候重试");
        }
        try {
            if (!slots.tryAcquire()) {
                throw ApiException.conflict("语音服务繁忙，请稍后再试");
            }
            try {
                return ttsConfigured
                        ? speakWithVoicePort(user, state, target, profile)
                        : speakWithLivePort(user, target, profile, liveStatus);
            } finally {
                slots.release();
            }
        } finally {
            activeUsers.remove(user.id());
        }
    }

    /**
     * FR-DIGITAL-03: Low-latency progressive NDJSON TTS streaming.
     * Flushes each sentence audio chunk as soon as StepFun emits audio.delta instead of buffering the full reply.
     */
    public void streamSpeak(AuthUser user, String id, SpeakReq req, OutputStream out) {
        CoachDocument doc = store.owned(user, id, "IMMERSIVE");
        Map<String, Object> state = store.read(doc);
        ResolvedMessage target = resolveMessage(state, req == null ? null : req.messageId(), true);
        Map<String, Object> profile = !target.profile().isEmpty() ? target.profile() : safeEffectiveProfile(state);

        boolean ttsConfigured = Boolean.TRUE.equals(ModelContext.as(user.id(), voice::configured));
        if (!ttsConfigured) {
            writeNdjson(out, Map.of("type", "fallback", "configured", false, "text", target.text(), "messageId", target.id()));
            return;
        }
        if (!activeUsers.add(user.id())) {
            writeNdjson(out, Map.of("type", "error", "message", "当前已有朗读正在合成，请稍候重试"));
            return;
        }
        try {
            if (!slots.tryAcquire()) {
                writeNdjson(out, Map.of("type", "error", "message", "语音服务繁忙，请稍后再试"));
                return;
            }
            AutoCloseable channel = null;
            try {
                String selectedVoice = (!profile.isEmpty() || state.containsKey("roundConfigs"))
                        ? str(obj(profile.get("voices")), "stepfun")
                        : "";
                writeNdjson(out, Map.of(
                        "type", "meta",
                        "configured", true,
                        "format", "wav",
                        "sampleRate", 24000,
                        "voice", selectedVoice.isBlank() ? "default" : selectedVoice,
                        "text", target.text(),
                        "messageId", target.id()
                ));
                AtomicInteger totalBytes = new AtomicInteger();
                CompletableFuture<Void> done = new CompletableFuture<>();
                Consumer<Map<String, Object>> listener = event -> {
                    try {
                        String type = Objects.toString(event.get("type"), "");
                        switch (type) {
                            case "audio.delta" -> {
                                String b64 = Objects.toString(event.get("audio"), "");
                                if (!b64.isBlank()) {
                                    int est = (b64.length() * 3) / 4;
                                    if (totalBytes.addAndGet(est) > MAX_AUDIO_BYTES) {
                                        done.completeExceptionally(ApiException.badRequest("朗读声音过长"));
                                        return;
                                    }
                                    writeNdjson(out, Map.of("type", "audio.delta", "audio", b64));
                                }
                            }
                            case "audio.done", "response.done" -> done.complete(null);
                            case "provider.closed" -> { if (!done.isDone()) done.complete(null); }
                            case "error" -> done.completeExceptionally(
                                    ApiException.badRequest(Objects.toString(event.get("message"), "朗读合成失败")));
                            default -> {}
                        }
                    } catch (Exception ex) {
                        done.completeExceptionally(ex);
                    }
                };
                channel = ModelContext.as(user.id(), () -> selectedVoice.isBlank()
                        ? voice.speak(target.text(), listener)
                        : voice.speak(target.text(), selectedVoice, listener));
                done.get(25, TimeUnit.SECONDS);
                writeNdjson(out, Map.of("type", "audio.done"));
            } catch (Exception ex) {
                writeNdjson(out, Map.of("type", "error", "message", ex instanceof ApiException ? ex.getMessage() : "流式朗读中断"));
            } finally {
                if (channel != null) {
                    try { channel.close(); } catch (Exception ignored) {}
                }
                slots.release();
            }
        } finally {
            activeUsers.remove(user.id());
        }
    }

    private synchronized void writeNdjson(OutputStream out, Map<String, Object> payload) {
        try {
            byte[] line = (mapper.writeValueAsString(payload) + "\n").getBytes(StandardCharsets.UTF_8);
            out.write(line);
            out.flush();
        } catch (Exception ignored) {}
    }

    private Map<String, Object> speakWithVoicePort(
            AuthUser user,
            Map<String, Object> state,
            ResolvedMessage target,
            Map<String, Object> profile
    ) {
        String selectedVoice = (!profile.isEmpty() || state.containsKey("roundConfigs"))
                ? str(obj(profile.get("voices")), "stepfun")
                : "";
        List<byte[]> chunks = Collections.synchronizedList(new ArrayList<>());
        AtomicInteger totalBytes = new AtomicInteger();
        CompletableFuture<Void> done = new CompletableFuture<>();
        AutoCloseable channel = null;

        try {
            Consumer<Map<String, Object>> listener = event -> {
                try {
                    String type = Objects.toString(event.get("type"), "");
                    switch (type) {
                        case "audio.delta" -> {
                            String b64 = Objects.toString(event.get("audio"), "");
                            if (!b64.isBlank()) {
                                byte[] bytes = Base64.getDecoder().decode(b64);
                                if (totalBytes.addAndGet(bytes.length) > MAX_AUDIO_BYTES) {
                                    throw ApiException.badRequest("朗读声音过长");
                                }
                                if (bytes.length > 0) {
                                    chunks.add(bytes);
                                }
                            }
                        }
                        case "audio.done", "response.done" -> done.complete(null);
                        case "provider.closed" -> {
                            if (!done.isDone()) {
                                if (totalBytes.get() > 0) {
                                    done.complete(null);
                                } else {
                                    done.completeExceptionally(ApiException.badRequest("语音服务连接已关闭"));
                                }
                            }
                        }
                        case "error" -> done.completeExceptionally(
                                ApiException.badRequest(Objects.toString(event.get("message"), "朗读合成失败")));
                        default -> {}
                    }
                } catch (Exception ex) {
                    done.completeExceptionally(ex);
                }
            };

            channel = ModelContext.as(user.id(), () -> selectedVoice.isBlank()
                    ? voice.speak(target.text(), listener)
                    : voice.speak(target.text(), selectedVoice, listener));

            done.get(25, TimeUnit.SECONDS);
            if (chunks.isEmpty() || totalBytes.get() == 0) {
                throw ApiException.badRequest("供应商未返回朗读音频");
            }
            MergedAudio merged = mergeAudioChunks(chunks, 24000);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("configured", true);
            out.put("audio", Base64.getEncoder().encodeToString(merged.bytes()));
            out.put("format", merged.format());
            out.put("sampleRate", 24000);
            out.put("voice", selectedVoice.isBlank() ? "default" : selectedVoice);
            out.put("text", target.text());
            if (!target.id().isEmpty()) {
                out.put("messageId", target.id());
            }
            return out;
        } catch (TimeoutException e) {
            throw ApiException.badRequest("朗读合成超时，请稍后重试");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw ApiException.badRequest("朗读已取消");
        } catch (ExecutionException e) {
            if (e.getCause() instanceof ApiException apiEx) {
                throw apiEx;
            }
            throw ApiException.badRequest("朗读暂不可用");
        } finally {
            if (channel != null) {
                try {
                    channel.close();
                } catch (Exception ignored) {}
            }
        }
    }

    private Map<String, Object> speakWithLivePort(
            AuthUser user,
            ResolvedMessage target,
            Map<String, Object> profile,
            Map<String, Object> liveStatus
    ) {
        String provider = str(liveStatus, "provider");
        String chosen = str(obj(profile.get("voices")), provider);
        @SuppressWarnings("unchecked")
        List<Map<String, String>> voices = (List<Map<String, String>>) liveStatus.getOrDefault("voices", List.of());
        if (voices != null && !voices.isEmpty()) {
            String candidateVoice = chosen;
            if (candidateVoice.isBlank() || voices.stream().noneMatch(v -> candidateVoice.equals(v.get("id")))) {
                chosen = Objects.toString(voices.get(0).get("id"), "");
            }
        }
        if (chosen.isBlank()) {
            Map<String, Object> offline = new LinkedHashMap<>();
            offline.put("configured", false);
            offline.put("text", target.text());
            if (!target.id().isEmpty()) {
                offline.put("messageId", target.id());
            }
            return offline;
        }

        String finalVoice = chosen;
        String style = InterviewerProfiles.style(Objects.toString(profile.get("style"), "rigorous"));
        String instructions = InterviewBlueprint.instructions(Map.of("style", style))
                + "这是面试官问题朗读。只逐字朗读以下句子一次，不要补充提问或额外说明："
                + target.text();
        ByteArrayOutputStream audio = new ByteArrayOutputStream();
        CompletableFuture<Void> done = new CompletableFuture<>();
        LiveVoicePort.Channel channel = null;

        try {
            channel = ModelContext.as(user.id(), () -> live.connect(instructions, finalVoice, event -> {
                synchronized (audio) {
                    try {
                        switch (Objects.toString(event.get("type"), "")) {
                            case "audio.delta" -> {
                                byte[] bytes = Base64.getDecoder().decode((String) event.get("audio"));
                                if (audio.size() + bytes.length > MAX_AUDIO_BYTES) {
                                    throw ApiException.badRequest("朗读声音过长");
                                }
                                audio.writeBytes(bytes);
                            }
                            case "response.done" -> done.complete(null);
                            case "error" -> done.completeExceptionally(
                                    ApiException.badRequest(Objects.toString(event.get("message"), "朗读合成失败")));
                            default -> {}
                        }
                    } catch (Exception ex) {
                        done.completeExceptionally(ex);
                    }
                }
            }));
            done.get(25, TimeUnit.SECONDS);
            byte[] pcm;
            synchronized (audio) {
                pcm = audio.toByteArray();
            }
            if (pcm.length == 0) {
                throw ApiException.badRequest("供应商未返回朗读音频");
            }
            int sampleRate = liveStatus.get("sampleRate") instanceof Number n ? n.intValue() : 24000;
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("configured", true);
            out.put("audio", Base64.getEncoder().encodeToString(pcm));
            out.put("format", "pcm16");
            out.put("sampleRate", sampleRate);
            out.put("voice", finalVoice);
            out.put("text", target.text());
            if (!target.id().isEmpty()) {
                out.put("messageId", target.id());
            }
            return out;
        } catch (TimeoutException e) {
            throw ApiException.badRequest("朗读合成超时，请稍后重试");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw ApiException.badRequest("朗读已取消");
        } catch (ExecutionException e) {
            if (e.getCause() instanceof ApiException apiEx) {
                throw apiEx;
            }
            throw ApiException.badRequest("朗读暂不可用");
        } finally {
            if (channel != null) {
                channel.close();
            }
        }
    }

    private static Map<String, Object> safeEffectiveProfile(Map<String, Object> state) {
        if (rows(state, "deck").isEmpty()) {
            return Map.of();
        }
        try {
            return InterviewerProfiles.effective(state);
        } catch (Exception ignored) {
            return Map.of();
        }
    }

    private record MergedAudio(byte[] bytes, String format) {}

    private static MergedAudio mergeAudioChunks(List<byte[]> chunks, int sampleRate) {
        if (chunks.size() == 1) {
            byte[] single = chunks.get(0);
            return new MergedAudio(single, isWav(single) ? "wav" : "pcm16");
        }
        boolean allWav = chunks.stream().allMatch(ImmersiveSpeechService::isWav);
        if (allWav) {
            ByteArrayOutputStream pcm = new ByteArrayOutputStream();
            for (byte[] wav : chunks) {
                byte[] body = extractWavPcm(wav);
                pcm.write(body, 0, body.length);
            }
            return new MergedAudio(wrapWavPcm(pcm.toByteArray(), sampleRate), "wav");
        }
        ByteArrayOutputStream raw = new ByteArrayOutputStream();
        for (byte[] chunk : chunks) {
            raw.write(chunk, 0, chunk.length);
        }
        return new MergedAudio(raw.toByteArray(), "pcm16");
    }

    private static boolean isWav(byte[] data) {
        return data != null
                && data.length >= 44
                && data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F'
                && data[8] == 'W' && data[9] == 'A' && data[10] == 'V' && data[11] == 'E';
    }

    private static byte[] extractWavPcm(byte[] wav) {
        int pos = 12;
        while (pos + 8 <= wav.length) {
            String chunkId = new String(wav, pos, 4, StandardCharsets.US_ASCII);
            int chunkSize = ByteBuffer.wrap(wav, pos + 4, 4).order(ByteOrder.LITTLE_ENDIAN).getInt();
            if (chunkSize < 0) {
                break;
            }
            int dataStart = pos + 8;
            if ("data".equals(chunkId)) {
                int end = Math.min(wav.length, dataStart + chunkSize);
                return dataStart < end ? Arrays.copyOfRange(wav, dataStart, end) : new byte[0];
            }
            pos = dataStart + chunkSize + (chunkSize & 1);
        }
        return wav.length > 44 ? Arrays.copyOfRange(wav, 44, wav.length) : new byte[0];
    }

    private static byte[] wrapWavPcm(byte[] pcm, int sampleRate) {
        ByteBuffer header = ByteBuffer.allocate(44 + pcm.length).order(ByteOrder.LITTLE_ENDIAN);
        header.put("RIFF".getBytes(StandardCharsets.US_ASCII));
        header.putInt(36 + pcm.length);
        header.put("WAVE".getBytes(StandardCharsets.US_ASCII));
        header.put("fmt ".getBytes(StandardCharsets.US_ASCII));
        header.putInt(16);
        header.putShort((short) 1);
        header.putShort((short) 1);
        header.putInt(sampleRate);
        header.putInt(sampleRate * 2);
        header.putShort((short) 2);
        header.putShort((short) 16);
        header.put("data".getBytes(StandardCharsets.US_ASCII));
        header.putInt(pcm.length);
        header.put(pcm);
        return header.array();
    }
}
