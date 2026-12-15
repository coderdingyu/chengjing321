package com.interviewos.ai;

import java.util.*;

/** FR-AI-01: constrain model output before applying the independent evidence validators. */
public final class AiSchemas {
    private AiSchemas() {}
    private static Map<String, Object> text() { return Map.of("type", "string"); }
    private static Map<String, Object> enumeration(String... values) { return Map.of("type", "string", "enum", List.of(values)); }
    private static Map<String, Object> number(int min, int max) { return Map.of("type", "integer", "minimum", min, "maximum", max); }
    private static Map<String, Object> array(Map<String, Object> item, int min, int max) {
        return Map.of("type", "array", "items", item, "minItems", min, "maxItems", max);
    }
    private static Map<String, Object> object(Object... fields) {
        Map<String, Object> properties = new LinkedHashMap<>();
        for (int i = 0; i < fields.length; i += 2) properties.put((String) fields[i], fields[i + 1]);
        return Map.of("type", "object", "properties", properties, "required", List.copyOf(properties.keySet()), "additionalProperties", false);
    }
    public static final Map<String, Object> CHECK = object("ok", Map.of("type", "boolean"));
    public static final Map<String, Object> PLAN = object("nodes", array(object(
            "label", text(), "focus", text(), "sourceQuote", text(), "question", text()), 4, 8));
    public static final Map<String, Object> QUESTION = object("question", text());
    public static final Map<String, Object> HINT = object("hint", text());
    public static final Map<String, Object> REVIEW = object("summary", text(), "dimensions", array(object(
            "key", enumeration("context", "ownership", "reasoning", "outcome"),
            "score", Map.of("type", List.of("integer", "null"), "minimum", 0, "maximum", 4),
            "quote", text(), "reason", text()), 4, 4),
            "gaps", array(text(), 0, 3), "nextAction", text(), "nextQuestion", text());
    public static final Map<String, Object> OUTLINE = object("sections", array(object(
            "label", text(), "quote", text(), "note", text()), 1, 6));
    public static final Map<String, Object> SIX_REVIEW = object("summary", text(), "dimensions", array(object(
            "key", enumeration("knowledge", "experience", "reasoning", "communication", "outcome", "motivation"),
            "score", Map.of("type", List.of("integer", "null"), "minimum", 0, "maximum", 4),
            "evidenceId", Map.of("type", List.of("string", "null")), "reason", text()), 6, 6), "gaps", array(text(), 0, 3), "nextAction", text(), "nextQuestion", text());
}
