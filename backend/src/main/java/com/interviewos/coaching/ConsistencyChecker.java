package com.interviewos.coaching;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * FR-CONSISTENCY-01: Cross-turn & resume-vs-speech consistency verifier.
 * Detects noticeable numerical discrepancies (e.g. QPS/latency/percentage jumps >= 2x)
 * and ownership reversals across resume text and interview rounds, giving interviewers
 * realistic clarification probes and surfacing transparent self-check alerts in reports.
 */
public final class ConsistencyChecker {
    private static final Pattern METRIC_PATTERN = Pattern.compile(
            "(?:(?<unitPrefix>QPS|RPS|TPS|DAU|MAU|PV|UV|RT|P99|P95|延迟|耗时)"
                    + "(?:\\s*(?:延迟|耗时|峰值|均值|大约|大概|约|达到|高达|稳定在|控制在|保持在|提升至|提升到|降至|降到|为|是|在|从|至|[:：=≈]))*"
                    + "\\s*(?<numA>\\d+(?:\\.\\d+)?)\\s*(?<scaleA>(?:[万亿千百kK]|[mM](?!s))?)(?<unitA>ms|毫秒|秒|s|%|倍)?)"
                    + "|(?:(?<numB>\\d+(?:\\.\\d+)?)\\s*(?<scaleB>(?:[万亿千百kK]|[mM](?!s))?)\\s*(?<unitB>QPS|RPS|TPS|ms|毫秒|%|倍))"
            , Pattern.CASE_INSENSITIVE
    );

    private static final List<String> STRONG_OWNERSHIP = List.of("我独立负责", "我主导设计", "完全由我", "我一个人负责", "我独立完成");
    private static final List<String> WEAK_OWNERSHIP = List.of("主要是同事", "同事主导", "我只是配合", "别人写的", "不是我负责");

    private ConsistencyChecker() {}

    public record MetricFact(String category, double normalizedValue, String rawText, String snippet) {}

    public static List<MetricFact> extractMetrics(String text) {
        if (text == null || text.isBlank()) return List.of();
        var list = new ArrayList<MetricFact>();
        for (String sentence : text.split("[\\r\\n。！？；;]+")) {
            String s = sentence.trim();
            if (s.isEmpty()) continue;
            Matcher m = METRIC_PATTERN.matcher(s);
            while (m.find()) {
                String numStr = m.group("numA") != null ? m.group("numA") : m.group("numB");
                String scale = m.group("scaleA") != null ? m.group("scaleA") : m.group("scaleB");
                String rawUnit = m.group("unitPrefix") != null ? m.group("unitPrefix")
                        : (m.group("unitB") != null ? m.group("unitB") : m.group("unitA"));
                if (numStr == null || rawUnit == null || rawUnit.isBlank()) continue;
                try {
                    double val = Double.parseDouble(numStr) * scaleMultiplier(scale);
                    String category = normalizeCategory(rawUnit, m.group("unitA"));
                    if (category != null && val > 0) {
                        if ("LATENCY_MS".equals(category) && (rawUnit.equalsIgnoreCase("s") || rawUnit.equals("秒") || "秒".equals(m.group("unitA")) || "s".equalsIgnoreCase(m.group("unitA")))) {
                            val *= 1000.0;
                        }
                        list.add(new MetricFact(category, val, m.group().trim(), s.length() > 90 ? s.substring(0, 90) + "…" : s));
                    }
                } catch (NumberFormatException ignored) {}
            }
        }
        return list;
    }

    /** Check all answers in a session against resume text and earlier rounds for notable discrepancies. */
    public static List<Map<String, Object>> checkSession(String resumeText, List<Map<String, Object>> answers) {
        var alerts = new ArrayList<Map<String, Object>>();
        var seenKeys = new HashSet<String>();
        var resumeMetrics = extractMetrics(resumeText);
        boolean resumeStrongOwner = containsAny(resumeText == null ? "" : resumeText, STRONG_OWNERSHIP);

        if (answers == null) return alerts;

        var priorMetrics = new ArrayList<Map.Entry<Map<String, Object>, MetricFact>>();
        boolean priorStrongOwner = resumeStrongOwner;
        String priorOwnerSource = resumeStrongOwner ? "简历原文" : "";

        for (var answer : answers) {
            String text = String.valueOf(answer.getOrDefault("text", ""));
            String attemptId = String.valueOf(answer.getOrDefault("id", ""));
            int round = answer.get("round") instanceof Number n ? n.intValue() : 0;
            var currentMetrics = extractMetrics(text);

            // 1. Compare against resume metrics (only flag if no resume value in the same category matches)
            for (var cur : currentMetrics) {
                var sameCategoryResume = resumeMetrics.stream()
                        .filter(res -> cur.category().equals(res.category()))
                        .toList();
                boolean consistentWithResume = sameCategoryResume.stream()
                        .anyMatch(res -> !isMajorDiscrepancy(res.normalizedValue(), cur.normalizedValue()));
                if (!sameCategoryResume.isEmpty() && !consistentWithResume) {
                    var res = sameCategoryResume.get(0);
                    String dedup = "RESUME:" + cur.category() + ":" + attemptId;
                    if (seenKeys.add(dedup)) {
                        alerts.add(alert(
                                "METRIC_DISCREPANCY",
                                categoryLabel(cur.category()),
                                "简历原文：" + res.rawText() + "（" + res.snippet() + "）",
                                "本次口述：" + cur.rawText() + "（" + cur.snippet() + "）",
                                "简历中提到「" + res.rawText() + "」，而口述为「" + cur.rawText() + "」，建议确认统计口径（峰值/均值/不同阶段）避免面试官质疑真实性。",
                                attemptId,
                                round
                        ));
                    }
                }
                // 2. Compare against prior answers (only flag if no prior value in the same category matches)
                var sameCategoryPrior = priorMetrics.stream()
                        .filter(entry -> cur.category().equals(entry.getValue().category()))
                        .toList();
                boolean consistentWithPrior = sameCategoryPrior.stream()
                        .anyMatch(entry -> !isMajorDiscrepancy(entry.getValue().normalizedValue(), cur.normalizedValue()));
                if (!sameCategoryPrior.isEmpty() && !consistentWithPrior) {
                    var entry = sameCategoryPrior.get(0);
                    var prevAns = entry.getKey();
                    var prev = entry.getValue();
                    String dedup = "ROUND:" + cur.category() + ":" + attemptId;
                    if (seenKeys.add(dedup)) {
                        int prevRound = prevAns.get("round") instanceof Number n ? n.intValue() : 0;
                        alerts.add(alert(
                                "METRIC_DISCREPANCY",
                                categoryLabel(cur.category()),
                                (prevRound > 0 ? "第 " + prevRound + " 轮回答：" : "前序回答：") + prev.rawText(),
                                (round > 0 ? "第 " + round + " 轮回答：" : "本次回答：") + cur.rawText(),
                                "前后两处同一指标数值差异较大（" + prev.rawText() + " vs " + cur.rawText() + "），面试官通常会追问口径是否一致。",
                                attemptId,
                                round
                        ));
                    }
                }
            }

            // 3. Ownership reversal check
            if (priorStrongOwner && containsAny(text, WEAK_OWNERSHIP)) {
                String dedup = "OWNER:" + attemptId;
                if (seenKeys.add(dedup)) {
                    alerts.add(alert(
                            "OWNERSHIP_SHIFT",
                            "个人职责归属",
                            priorOwnerSource + "强调本人独立主导/负责",
                            "本轮表述转为配合/他人主导：" + (text.length() > 80 ? text.substring(0, 80) + "…" : text),
                            "前后关于「个人主导 vs 配合他人」的职责描述存在反差，建议清晰界定你本人亲手负责的模块边界。",
                            attemptId,
                            round
                    ));
                }
            }

            if (containsAny(text, STRONG_OWNERSHIP)) {
                priorStrongOwner = true;
                priorOwnerSource = round > 0 ? "第 " + round + " 轮回答" : "前序回答";
            }
            for (var cur : currentMetrics) {
                priorMetrics.add(Map.entry(answer, cur));
            }
        }
        return alerts;
    }

    private static Map<String, Object> alert(String type, String metric, String prior, String current, String hint, String attemptId, int round) {
        var m = new LinkedHashMap<String, Object>();
        m.put("type", type);
        m.put("metric", metric);
        m.put("priorEvidence", prior);
        m.put("currentEvidence", current);
        m.put("hint", hint);
        m.put("attemptId", attemptId);
        m.put("round", round);
        return m;
    }

    private static boolean isMajorDiscrepancy(double a, double b) {
        double max = Math.max(a, b);
        double min = Math.min(a, b);
        if (min <= 0) return false;
        return (max / min) >= 2.2 && Math.abs(max - min) >= 5.0;
    }

    private static double scaleMultiplier(String scale) {
        if (scale == null || scale.isBlank()) return 1.0;
        return switch (scale.toLowerCase(Locale.ROOT)) {
            case "万" -> 10_000.0;
            case "亿" -> 100_000_000.0;
            case "千", "k" -> 1_000.0;
            case "百" -> 100.0;
            case "m" -> 1_000_000.0;
            default -> 1.0;
        };
    }

    private static String normalizeCategory(String unit, String subUnit) {
        String u = unit.toUpperCase(Locale.ROOT);
        if (Set.of("QPS", "RPS", "TPS").contains(u)) return "THROUGHPUT_QPS";
        if (Set.of("DAU", "MAU", "PV", "UV").contains(u)) return "TRAFFIC_USERS";
        if (Set.of("RT", "P99", "P95", "MS", "毫秒", "延迟", "耗时").contains(u) || "ms".equalsIgnoreCase(subUnit) || "毫秒".equals(subUnit)) return "LATENCY_MS";
        if ("%".equals(u)) return "PERCENTAGE";
        return null;
    }

    private static String categoryLabel(String category) {
        return switch (category) {
            case "THROUGHPUT_QPS" -> "吞吐量 / QPS 指标";
            case "TRAFFIC_USERS" -> "流量 / 用户规模";
            case "LATENCY_MS" -> "响应延迟 / 耗时";
            case "PERCENTAGE" -> "百分比提升幅度";
            default -> "量化指标";
        };
    }

    private static boolean containsAny(String text, List<String> tokens) {
        for (String t : tokens) if (text.contains(t)) return true;
        return false;
    }
}
