package com.interviewos.coaching;

import java.util.*;

/**
 * FR-DIGITAL-02: Resolves non-verbal interviewer behavior cues (stance, gesture, gaze)
 * from dialogue semantics, persona style, and resume references so the digital human
 * reacts with context-appropriate expressions, posture, and gaze instead of blind timers.
 */
public final class InterviewerCueResolver {
    public static final Set<String> STANCES = Set.of("warm", "neutral", "probing", "skeptical", "encouraging");
    public static final Set<String> GESTURES = Set.of("none", "nod", "open_palm", "enumerate", "lean_in", "check_notes");
    public static final Set<String> GAZES = Set.of("camera", "resume", "thinking");

    private InterviewerCueResolver() {}

    public static Map<String, Object> resolve(
            String text,
            String action,
            String style,
            boolean hasResumeQuote,
            Map<String, Object> rawCue
    ) {
        String body = text == null ? "" : text;
        String normStyle = style == null ? "rigorous" : style.toLowerCase(Locale.ROOT);
        String act = action == null ? "" : action.toUpperCase(Locale.ROOT);

        String stance = valid(rawCue, "stance", STANCES);
        String gesture = valid(rawCue, "gesture", GESTURES);
        String gaze = valid(rawCue, "gaze", GAZES);

        // Deterministic semantic inference whenever LLM cue is omitted (e.g. opening, Live mode, or fallback)
        if (stance == null) {
            if (containsAny(body, List.of("不错", "很好", "清晰", "理解", "没关系", "当然可以", "慢慢想", "谢谢"))) {
                stance = "encouraging";
            } else if ("FOLLOW_UP".equals(act) || containsAny(body, List.of("具体", "为什么", "依据", "边界", "验证", "亲自", "本人", "失败", "风险", "量化", "指标"))) {
                stance = "strict".equals(normStyle) ? "skeptical" : "probing";
            } else if ("gentle".equals(normStyle) || "OPENING".equals(act)) {
                stance = "warm";
            } else {
                stance = "neutral";
            }
        }

        if (gaze == null) {
            if (hasResumeQuote || containsAny(body, List.of("简历", "你写到", "你提到", "上一轮", "项目经历", "看你的经历"))) {
                gaze = "resume";
            } else if ("THINK".equals(act)) {
                gaze = "thinking";
            } else {
                gaze = "camera";
            }
        }

        if (gesture == null) {
            if ("resume".equals(gaze)) {
                gesture = "check_notes";
            } else if (containsAny(body, List.of("第一", "第二", "两点", "三点", "分别", "一方面", "哪些"))) {
                gesture = "enumerate";
            } else if ("probing".equals(stance) || "skeptical".equals(stance)) {
                gesture = "lean_in";
            } else if ("encouraging".equals(stance) || "THINK".equals(act)) {
                gesture = "nod";
            } else if (containsAny(body, List.of("请介绍", "谈谈", "说说", "有什么想了解", "请问", "？", "?"))) {
                gesture = "open_palm";
            } else {
                gesture = "none";
            }
        }

        var cue = new LinkedHashMap<String, Object>();
        cue.put("stance", stance);
        cue.put("gesture", gesture);
        cue.put("gaze", gaze);
        return cue;
    }

    private static String valid(Map<String, Object> raw, String key, Set<String> allowed) {
        if (raw == null) return null;
        Object val = raw.get(key);
        if (val instanceof String s) {
            String clean = s.trim().toLowerCase(Locale.ROOT);
            if (allowed.contains(clean)) return clean;
        }
        return null;
    }

    private static boolean containsAny(String text, List<String> tokens) {
        for (String t : tokens) {
            if (text.contains(t)) return true;
        }
        return false;
    }
}
