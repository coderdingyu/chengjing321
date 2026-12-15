package com.interviewos.coaching;

import com.interviewos.ai.DeliveryRubric;
import com.interviewos.ai.SixDimensionRubric;
import java.util.*;
import static com.interviewos.coaching.CoachStore.*;

/** FR-ROUND-04/05 & FR-DELIVERY-02: source-linked six-dimensional, per-round, and paralinguistic impression reports. */
public final class InterviewReport {
    private InterviewReport() {}

    public static Map<String, Object> build(Map<String, Object> d) {
        if (!SixDimensionRubric.VERSION.equals(d.get("rubricVersion"))) return SimulationService.report(d);
        var answers = rows(d, "answers");
        var dimensions = aggregate(answers);
        var deliverySummary = aggregateDelivery(answers);
        Integer contentScore = contentScore100(dimensions);
        Integer impressionScore = computeImpressionScore(contentScore, deliverySummary);

        var rounds = new ArrayList<Map<String, Object>>();
        for (int r : InterviewBlueprint.rounds(str(d, "roundMode"))) {
            final int round = r;
            var relevant = answers.stream().filter(a -> num(a.get("round")) == round).toList();
            var stages = rows(d, "deck").stream().filter(s -> num(s.get("round")) == round).toList();
            var roundDimensions = aggregate(relevant);
            var roundDelivery = aggregateDelivery(relevant);
            Integer roundContent = contentScore100(roundDimensions);
            Integer roundImpression = computeImpressionScore(roundContent, roundDelivery);

            var item = new LinkedHashMap<String, Object>();
            item.put("round", r);
            item.put("label", r == 1 ? "一面" : r == 2 ? "二面" : "三面");
            item.put("answered", relevant.size());
            item.put("planned", stages.size());
            item.put("dimensions", roundDimensions);
            item.put("contentScore", roundContent);
            item.put("impressionScore", roundImpression);
            item.put("deliverySummary", roundDelivery);
            item.put("strengths", strengths(roundDimensions));
            item.put("nextSteps", nextSteps(suggestions(relevant)));
            item.put("interviewer", InterviewBlueprint.persona(str(stages.get(0), "persona")));
            item.put("status", !"ACTIVE".equals(d.get("status")) && !"PAUSED".equals(d.get("status"))
                    ? relevant.isEmpty() ? "UNATTEMPTED" : "COMPLETED"
                    : num(d.get("index")) > rows(d, "deck").indexOf(stages.get(stages.size() - 1)) ? "COMPLETED"
                    : num(InterviewBlueprint.stage(d).get("round")) == r ? "ACTIVE" : "WAITING");
            rounds.add(item);
        }

        long pending = answers.stream().filter(a -> !"COMPLETED".equals(a.get("gradeStatus"))).count()
                + rows(d, "turns").stream().filter(t -> Set.of("QUEUED", "RUNNING", "FAILED").contains(Objects.toString(t.get("classification"), ""))).count();
        var suggestions = suggestions(answers);
        var report = new LinkedHashMap<String, Object>();
        report.put("rubricVersion", SixDimensionRubric.VERSION);
        report.put("dimensions", dimensions);
        report.put("contentScore", contentScore);
        report.put("impressionScore", impressionScore);
        report.put("deliverySummary", deliverySummary);
        report.put("consistencyAlerts", ConsistencyChecker.checkSession(str(d, "resume"), answers));
        report.put("rounds", rounds);
        report.put("answered", answers.size());
        report.put("planned", rows(d, "deck").size());
        report.put("pending", pending);
        report.put("strengths", strengths(dimensions));
        report.put("gaps", suggestions);
        report.put("nextSteps", nextSteps(suggestions));
        report.put("note", "六维内容采用0—4分原话证据量表，未覆盖保持留空；语音模式下另行展示基于真实停顿、填充词与个人基线对照的「临场语气分」与「面试官综合心理分」，内容硬实力与语气校准严格分轨透明展示。");
        return report;
    }

    private static Integer contentScore100(List<Map<String, Object>> dimensions) {
        double sum = 0;
        int count = 0;
        for (var dim : dimensions) {
            if (dim.get("score") instanceof Number n) {
                sum += n.doubleValue();
                count++;
            }
        }
        return count == 0 ? null : (int) Math.round((sum / count) * 25.0);
    }

    private static Integer computeImpressionScore(Integer contentScore, Map<String, Object> deliverySummary) {
        if (contentScore == null) return null;
        int delta = deliverySummary.get("avgImpressionDelta") instanceof Number n ? n.intValue() : 0;
        return Math.max(0, Math.min(100, contentScore + delta));
    }

    private static Map<String, Object> aggregateDelivery(List<Map<String, Object>> answers) {
        var assessed = new ArrayList<Map<String, Object>>();
        var hesitantMoments = new ArrayList<Map<String, Object>>();
        int totalLongPauses = 0;
        int totalFillers = 0;
        double speedSum = 0;
        int speedCount = 0;
        double scoreSum = 0;
        double deltaSum = 0;
        int deltaCount = 0;
        boolean anySurge = false;
        boolean anyExempt = false;

        for (var a : answers) {
            if (!"COMPLETED".equals(a.get("gradeStatus"))) continue;
            var f = obj(a.get("feedback"));
            var delivery = obj(f.get("delivery"));
            if (delivery.isEmpty()) continue;
            if (Boolean.TRUE.equals(delivery.get("exempt"))) anyExempt = true;
            if (delivery.get("impressionDelta") instanceof Number d && ("ASSESSED".equals(delivery.get("status")) || "TEXT_HEDGING".equals(delivery.get("status")))) {
                deltaSum += d.doubleValue();
                deltaCount++;
            }
            if (!"ASSESSED".equals(delivery.get("status")) || !(delivery.get("score") instanceof Number scoreNum)) continue;
            assessed.add(delivery);
            scoreSum += scoreNum.doubleValue();
            var m = obj(delivery.get("metrics"));
            totalLongPauses += num(m.get("longPauseCount"));
            totalFillers += num(m.get("fillerCount")) + num(m.get("stutterCount")) + num(m.get("repairCount"));
            if (m.get("voicedCharsPerMin") instanceof Number cpm && cpm.doubleValue() > 0) {
                speedSum += cpm.doubleValue();
                speedCount++;
            }
            if (Boolean.TRUE.equals(delivery.get("baselineSurge"))) anySurge = true;
            if (scoreNum.intValue() <= 2) {
                var moment = new LinkedHashMap<String, Object>();
                moment.put("attemptId", a.get("id"));
                moment.put("question", str(a, "question"));
                moment.put("round", num(a.get("round")));
                moment.put("score", scoreNum.intValue());
                moment.put("label", str(delivery, "label"));
                moment.put("impressionDelta", num(delivery.get("impressionDelta")));
                moment.put("baselineSurge", Boolean.TRUE.equals(delivery.get("baselineSurge")));
                moment.put("evidence", delivery.getOrDefault("evidence", List.of()));
                hesitantMoments.add(moment);
            }
        }

        var summary = new LinkedHashMap<String, Object>();
        summary.put("rubricVersion", DeliveryRubric.VERSION);
        summary.put("assessedCount", assessed.size());
        summary.put("exempt", anyExempt);
        Double avgScore = assessed.isEmpty() ? null : Math.round((scoreSum / assessed.size()) * 10.0) / 10.0;
        int avgDelta = deltaCount == 0 ? 0 : (int) Math.round(deltaSum / deltaCount);
        summary.put("averageScore", avgScore);
        summary.put("avgImpressionDelta", avgDelta);
        summary.put("totalLongPauses", totalLongPauses);
        summary.put("totalDisfluencies", totalFillers);
        summary.put("avgCharsPerMin", speedCount == 0 ? null : Math.round(speedSum / speedCount));
        summary.put("baselineSurgeDetected", anySurge);
        summary.put("hesitantMoments", hesitantMoments);
        if (avgScore == null) {
            summary.put("verdictLabel", deltaCount > 0 ? "文字作答（检测到模糊措辞）" : "文字模式 · 未采集语音语气");
        } else if (avgScore >= 3.6) {
            summary.put("verdictLabel", "流畅自信 · 临场加分");
        } else if (avgScore >= 2.8) {
            summary.put("verdictLabel", "清晰自然 · 发挥稳定");
        } else if (avgScore >= 1.8) {
            summary.put("verdictLabel", "部分追问略显犹豫");
        } else {
            summary.put("verdictLabel", "多处明显支支吾吾 · 削弱说服力");
        }
        return summary;
    }

    private static List<Object> strengths(List<Map<String, Object>> dimensions) {
        return dimensions.stream()
                .filter(x -> x.get("score") instanceof Number n && n.doubleValue() >= 3)
                .sorted(Comparator.comparingDouble((Map<String, Object> x) -> ((Number) x.get("score")).doubleValue()).reversed())
                .limit(3)
                .map(x -> x.get("label"))
                .toList();
    }

    private static List<String> suggestions(List<Map<String, Object>> answers) {
        return answers.stream()
                .filter(a -> "COMPLETED".equals(a.get("gradeStatus")) && SixDimensionRubric.VERSION.equals(obj(a.get("feedback")).get("rubricVersion")))
                .flatMap(a -> ((List<?>) obj(a.get("feedback")).getOrDefault("gaps", List.of())).stream())
                .map(String::valueOf)
                .distinct()
                .limit(3)
                .toList();
    }

    private static List<Map<String, String>> nextSteps(List<String> suggestions) {
        return suggestions.stream()
                .map(s -> Map.of("task", s, "verify", "围绕同岗位的新情境独立重答，用实际证据验证改进"))
                .toList();
    }

    private static List<Map<String, Object>> aggregate(List<Map<String, Object>> answers) {
        var result = new ArrayList<Map<String, Object>>();
        for (String key : SixDimensionRubric.KEYS) {
            var evidence = new ArrayList<Map<String, Object>>();
            double sum = 0;
            for (var a : answers) {
                var f = obj(a.get("feedback"));
                if (!SixDimensionRubric.VERSION.equals(f.get("rubricVersion")) || !"COMPLETED".equals(a.get("gradeStatus"))) continue;
                for (var dim : rows(f, "dimensions")) {
                    if (key.equals(dim.get("key")) && dim.get("score") instanceof Number n) {
                        String quote = str(dim, "quote");
                        if (quote.isBlank() || !str(a, "text").contains(quote)) continue;
                        sum += n.doubleValue();
                        evidence.add(Map.of("attemptId", a.get("id"), "question", a.get("question"), "quote", quote, "score", n, "reason", str(dim, "reason"), "round", num(a.get("round"))));
                    }
                }
            }
            var dim = new LinkedHashMap<String, Object>();
            dim.put("key", key);
            dim.put("label", SixDimensionRubric.LABELS.get(SixDimensionRubric.KEYS.indexOf(key)));
            dim.put("coverage", evidence.size());
            dim.put("score", evidence.isEmpty() ? null : Math.round(sum / evidence.size() * 10) / 10.0);
            dim.put("evidence", evidence);
            result.add(dim);
        }
        return result;
    }
}
