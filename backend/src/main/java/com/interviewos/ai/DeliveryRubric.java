package com.interviewos.ai;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * FR-DELIVERY-01/02: Objective, evidence-anchored paralinguistic fluency & confidence rubric.
 * Models realistic interviewer impression adjustments (hesitant/halting vs fluent/confident)
 * using real acoustic timing + disfluency evidence and personal baseline comparison,
 * while strictly excluding accent, timbre, pitch, gender, age, or visual appearance.
 */
public final class DeliveryRubric {
    public static final String VERSION = "delivery-fluency-v1.0";

    private static final List<String> FILLERS = List.of(
            "嗯", "呃", "额", "啊", "那个", "就是说", "怎么说呢", "我想想", "emmm", "emm"
    );
    private static final Pattern ENGLISH_FILLER = Pattern.compile("\\b(um+|uh+|er+|hmm+)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern STUTTER_REPEAT = Pattern.compile("(我|就|这|这个|那个|就是|然后|因为|所以|其实)[\\s,，、…\\.。]{0,4}\\1");
    private static final List<String> SELF_REPAIRS = List.of(
            "不对", "说错了", "重说一下", "重新说", "不是那个", "等等我想一下", "刚才说错了"
    );
    private static final List<String> HEDGING_PHRASES = List.of(
            "大概吧", "可能好像", "好像可能", "不太记得", "记不太清", "记不清了",
            "应该差不多", "不确定是不是", "好像是这样", "也许吧", "我猜大概", "印象不太深"
    );
    private static final List<String> THINK_OPENERS = List.of(
            "我想一下", "让我梳理", "先思考", "分几点", "分三点", "分两点"
    );

    private DeliveryRubric() {}

    public static Map<String, Object> catalog() {
        return Map.of(
                "version", VERSION,
                "title", "临场表达与语气流畅度（面试官心理印象校准）",
                "scale", List.of(
                        Map.of("score", 4, "label", "流畅且笃定", "delta", "+3 ~ +5", "anchor", "起口干脆，结构停顿自然，几乎无连续犹豫与重复起句，核心细节陈述稳健（仅当内容硬实力达标时加分）。"),
                        Map.of("score", 3, "label", "清晰自然", "delta", "0", "anchor", "表达连贯自然，偶有少量口语停顿不影响理解，心理分不做额外加减。"),
                        Map.of("score", 2, "label", "轻度犹豫", "delta", "-3 ~ -5", "anchor", "关键细节处出现明显卡顿（≥1.5秒）或较多口语填充词/模糊推诿，轻微削弱说服力。"),
                        Map.of("score", 1, "label", "明显支支吾吾", "delta", "-6 ~ -11", "anchor", "频繁长停顿、反复改口重启、大量模糊词或句尾明显发虚衰减，面试官直观感受把握不足。"),
                        Map.of("score", 0, "label", "严重卡顿断续", "delta", "-12", "anchor", "长时间沉默卡死或支离破碎难以连贯成句。")
                ),
                "rules", List.of(
                        "严格隔离：语气心理校准绝不篡改六维内容硬实力分，报告并列展示「内容硬实力」「临场语气」「面试官综合心理分」。",
                        "不歧视口音与音色：绝不依据方言口音、声线音色、音高性别或外貌打分，仅采集客观可证的停顿、起口延迟、填充词重启与尾音稳定度。",
                        "个人基线对照：以本场开场/自我介绍为个人日常语速基线，重点识别「追问核心细节时突然露怯卡顿」，不误伤天生语速沉稳者。",
                        "防空话刷分：只有内容硬实力 ≥ 55 分时，流畅自信才给予心理加分；流利但空泛的回答不加分。",
                        "无障碍豁免：纯文字作答自动留空不扣分；有口吃或语言表达障碍的用户可随时开启「无障碍豁免」仅评内容分。"
                )
        );
    }

    /** Extract candidate's own opening/earliest voice baseline from prior answers in the same session. */
    public static Map<String, Object> extractBaseline(List<Map<String, Object>> answers, String currentAnswerId) {
        if (answers == null) return Map.of();
        for (var a : answers) {
            if (Objects.equals(currentAnswerId, a.get("id"))) continue;
            var telemetry = map(a.get("deliveryTelemetry"));
            long voicedMs = longVal(telemetry.get("voicedMs"));
            if (voicedMs < 2000) continue;
            String text = rawOrAnswer(a);
            int chars = nonSpaceLen(text);
            if (chars < 15) continue;
            int fillers = countFillers(text);
            double fillerPer100 = fillers * 100.0 / Math.max(chars, 1);
            double pauseRatio = doubleVal(telemetry.get("pauseRatio"), 0.0);
            int longPauses = intVal(telemetry.get("longPauseCount"));
            double charsPerMin = chars / (voicedMs / 60000.0);
            var out = new LinkedHashMap<String, Object>();
            out.put("sourceAttemptId", a.get("id"));
            out.put("pauseRatio", round3(pauseRatio));
            out.put("longPausesPerMin", round2(longPauses / Math.max(voicedMs / 60000.0, 0.25)));
            out.put("fillerPer100Chars", round2(fillerPer100));
            out.put("voicedCharsPerMin", Math.round(charsPerMin));
            out.put("rmsMean", doubleVal(telemetry.get("rmsMean"), 0.0));
            return out;
        }
        return Map.of();
    }

    /**
     * Evaluate delivery fluency & interviewer psychological impression adjustment for one answer.
     *
     * @param answerText   final submitted answer text
     * @param telemetry    optional real acoustic telemetry captured from AudioWorklet (null for text-only)
     * @param baseline     optional personal baseline from earlier turn in same interview
     * @param contentScore optional 0-100 content score for this answer (guards against rewarding fluent BS)
     * @param exempt       true if user opted into speech-accessibility exemption
     */
    public static Map<String, Object> evaluate(
            String answerText,
            Map<String, Object> telemetry,
            Map<String, Object> baseline,
            Double contentScore,
            boolean exempt
    ) {
        String text = answerText == null ? "" : answerText.trim();
        Map<String, Object> tel = telemetry == null ? Map.of() : telemetry;
        String rawText = str(tel.get("rawTranscript"));
        String analysisText = rawText.isBlank() ? text : rawText;

        int chars = nonSpaceLen(analysisText);
        int fillerCount = countFillers(analysisText);
        int stutterCount = countMatches(STUTTER_REPEAT, analysisText);
        int repairCount = countOccurrences(analysisText, SELF_REPAIRS);
        int hedgingCount = countOccurrences(analysisText, HEDGING_PHRASES);
        boolean hasThinkOpener = containsAny(analysisText.length() > 35 ? analysisText.substring(0, 35) : analysisText, THINK_OPENERS);

        double fillerPer100 = chars > 0 ? (fillerCount * 100.0 / chars) : 0.0;
        double disfluencyPer100 = chars > 0 ? ((fillerCount + stutterCount * 1.5 + repairCount * 2.0) * 100.0 / chars) : 0.0;

        long voicedMs = longVal(tel.get("voicedMs"));
        boolean hasVoice = voicedMs >= 1200;

        // Pure text mode: never fabricate acoustic scores!
        if (!hasVoice) {
            var out = new LinkedHashMap<String, Object>();
            out.put("rubricVersion", VERSION);
            out.put("mode", "TEXT_ONLY");
            out.put("exempt", exempt);
            var evidence = new ArrayList<String>();
            if (hedgingCount >= 2 || stutterCount >= 2) {
                evidence.add("文字回答中出现 " + hedgingCount + " 处明显模糊不确定措辞（如“大概吧/不太记得”），真实口述时易降低面试官信心。");
                out.put("status", "TEXT_HEDGING");
                out.put("score", null);
                out.put("label", "文字作答（检测到模糊措辞）");
                out.put("impressionDelta", exempt ? 0 : -2);
            } else {
                evidence.add("本题为文字作答，未采集语音停顿与语速特征，语气分诚实留空。");
                out.put("status", "TEXT_ONLY");
                out.put("score", null);
                out.put("label", "文字作答 · 未采集语音");
                out.put("impressionDelta", 0);
            }
            out.put("metrics", Map.of(
                    "fillerCount", fillerCount,
                    "stutterCount", stutterCount,
                    "repairCount", repairCount,
                    "hedgingCount", hedgingCount
            ));
            out.put("evidence", evidence);
            return out;
        }

        // Real acoustic + linguistic analysis
        long totalSpeechMs = Math.max(voicedMs, longVal(tel.get("totalSpeechMs")));
        Long latencyMs = tel.get("responseLatencyMs") instanceof Number n ? n.longValue() : null;
        int longPauses = intVal(tel.get("longPauseCount"));
        int severePauses = intVal(tel.get("severePauseCount"));
        long maxPauseMs = longVal(tel.get("maxPauseMs"));
        double pauseRatio = doubleVal(tel.get("pauseRatio"), Math.max(0.0, (totalSpeechMs - voicedMs) / (double) Math.max(totalSpeechMs, 1)));
        double trailingFade = doubleVal(tel.get("trailingFadeRatio"), 1.0);
        int energyDrops = intVal(tel.get("energyDropCount"));
        double voicedMinutes = Math.max(voicedMs / 60000.0, 0.05);
        long voicedCharsPerMin = Math.round(chars / voicedMinutes);

        // Start from a 100-point internal fluency index and deduct strictly on observable disfluency/hesitation facts.
        double fluencyIndex = 100.0;
        var evidence = new ArrayList<String>();

        // 1. Response onset latency
        if (latencyMs != null && latencyMs >= 4200 && !hasThinkOpener) {
            double latSec = round1(latencyMs / 1000.0);
            double pen = latencyMs >= 7000 ? 16 : 9;
            fluencyIndex -= pen;
            evidence.add("听完问题后沉默 " + latSec + " 秒才开口且未先预告思考，起口略显迟疑。");
        } else if (latencyMs != null && latencyMs <= 2600 && longPauses == 0) {
            evidence.add("起口响应干脆（约 " + round1(latencyMs / 1000.0) + " 秒内切入），进入状态迅速。");
        }

        // 2. Mid-utterance pauses (real AudioWorklet silence gaps)
        if (severePauses > 0) {
            fluencyIndex -= Math.min(34, severePauses * 16 + Math.max(0, longPauses - severePauses) * 7);
            evidence.add("句中出现 " + severePauses + " 次明显卡壳（最长停顿 " + round1(maxPauseMs / 1000.0) + " 秒），打断了陈述连贯性。");
        } else if (longPauses >= 2) {
            fluencyIndex -= Math.min(24, longPauses * 8);
            evidence.add("作答过程中出现 " + longPauses + " 次超过 1.5 秒的句中停顿（最长 " + round1(maxPauseMs / 1000.0) + " 秒）。");
        } else if (longPauses == 1) {
            fluencyIndex -= 5;
            evidence.add("句中有 1 次 " + round1(maxPauseMs / 1000.0) + " 秒短暂停顿，整体仍较连贯。");
        }

        if (pauseRatio >= 0.34) {
            fluencyIndex -= Math.min(18, (pauseRatio - 0.25) * 60);
        }

        // 3. Disfluency: fillers, stutter repetitions, self-repairs
        if (fillerCount + stutterCount + repairCount > 0) {
            double pen = Math.min(28, disfluencyPer100 * 2.4 + stutterCount * 4 + repairCount * 5);
            fluencyIndex -= pen;
            if (fillerCount >= 3 || stutterCount >= 1 || repairCount >= 1) {
                var detail = new ArrayList<String>();
                if (fillerCount > 0) detail.add(fillerCount + " 处口语填充词");
                if (stutterCount > 0) detail.add(stutterCount + " 处重复起句");
                if (repairCount > 0) detail.add(repairCount + " 处中途改口");
                evidence.add("口述原稿检测到 " + String.join("、", detail) + "，削弱了表达笃定感。");
            }
        }

        // 4. Low-confidence hedging phrases
        if (hedgingCount > 0) {
            fluencyIndex -= Math.min(18, hedgingCount * 7);
            evidence.add("表述中包含 " + hedgingCount + " 处模糊不确定措辞（如“大概吧/不太记得”），面试官容易感觉把握不足。");
        }

        // 5. Vocal trailing-off & sudden energy drop (within-turn relative, NOT absolute volume!)
        if (trailingFade < 0.65 && voicedMs >= 4000) {
            fluencyIndex -= 10;
            int dropPct = (int) Math.round((1.0 - trailingFade) * 100);
            evidence.add("回答后段音量较前段衰减约 " + dropPct + "%，收尾气势偏弱、略显发虚。");
        } else if (energyDrops >= 3) {
            fluencyIndex -= 6;
            evidence.add("作答中途出现 " + energyDrops + " 次明显音量骤降，表达稳定性有待加强。");
        }

        // 6. Personal baseline relative comparison (FR-VS-06: catch sudden hesitation under probing)
        boolean baselineSurge = false;
        Double pauseRatioVsBaseline = null;
        if (baseline != null && !baseline.isEmpty()) {
            double basePause = Math.max(0.06, doubleVal(baseline.get("pauseRatio"), 0.08));
            double ratio = pauseRatio / basePause;
            pauseRatioVsBaseline = round2(ratio);
            double baseFillers = Math.max(1.0, doubleVal(baseline.get("fillerPer100Chars"), 1.0));
            double fillerRatio = fillerPer100 / baseFillers;
            if ((ratio >= 1.85 && longPauses >= 1) || (fillerRatio >= 2.2 && fillerCount >= 3)) {
                baselineSurge = true;
                fluencyIndex -= 8;
                evidence.add("相对你本场开场的日常表达基线，本题卡顿/犹豫频次明显上升（停顿占比约为开场 " + pauseRatioVsBaseline + " 倍），存在被追问露怯迹象。");
            }
        }

        // Map internal fluencyIndex to transparent 0-4 rubric scale
        int score;
        String label;
        if (fluencyIndex >= 88 && severePauses == 0 && longPauses == 0 && hedgingCount == 0 && stutterCount == 0) {
            score = 4;
            label = "流畅且笃定";
        } else if (fluencyIndex >= 72) {
            score = 3;
            label = "清晰自然";
        } else if (fluencyIndex >= 54) {
            score = 2;
            label = "轻度犹豫";
        } else if (fluencyIndex >= 32) {
            score = 1;
            label = "明显支支吾吾";
        } else {
            score = 0;
            label = "严重卡顿断续";
        }

        if (score == 4 && evidence.isEmpty()) {
            evidence.add("全程零长停顿、零犹豫填充词，有效语速约 " + voicedCharsPerMin + " 字/分钟，尾音扎实笃定。");
        } else if (score == 3 && evidence.isEmpty()) {
            evidence.add("整体语速自然（约 " + voicedCharsPerMin + " 字/分钟），停顿节奏合理，表达清晰。");
        }

        // Compute bounded, content-guarded interviewer psychological impression delta [-12, +5]
        int impressionDelta;
        if (exempt) {
            impressionDelta = 0;
            evidence.add("已开启无障碍表达豁免：以上指标仅供自我参考，不产生心理扣分。");
        } else if (score == 4) {
            boolean contentSolid = contentScore == null || contentScore >= 55.0;
            if (!contentSolid) {
                impressionDelta = 0;
                evidence.add("口述十分流利，但因回答实质内容尚显单薄，遵循“空话流利不加分”原则，心理印象 +0 分。");
            } else {
                impressionDelta = (contentScore != null && contentScore >= 70.0 && fillerCount == 0) ? 5 : 4;
                evidence.add("回答流畅自信且有实质内容支撑，增强了面试官信任感（心理印象 +" + impressionDelta + " 分）。");
            }
        } else if (score == 3) {
            impressionDelta = 0;
        } else if (score == 2) {
            impressionDelta = baselineSurge ? -5 : -4;
        } else if (score == 1) {
            impressionDelta = baselineSurge ? -11 : -8;
        } else {
            impressionDelta = -12;
        }

        var metrics = new LinkedHashMap<String, Object>();
        metrics.put("voicedCharsPerMin", voicedCharsPerMin);
        metrics.put("voicedMs", voicedMs);
        metrics.put("totalSpeechMs", totalSpeechMs);
        if (latencyMs != null) metrics.put("responseLatencyMs", latencyMs);
        metrics.put("longPauseCount", longPauses);
        metrics.put("severePauseCount", severePauses);
        metrics.put("maxPauseMs", maxPauseMs);
        metrics.put("pauseRatio", round3(pauseRatio));
        metrics.put("fillerCount", fillerCount);
        metrics.put("stutterCount", stutterCount);
        metrics.put("repairCount", repairCount);
        metrics.put("hedgingCount", hedgingCount);
        metrics.put("trailingFadeRatio", round3(trailingFade));
        metrics.put("energyDropCount", energyDrops);
        if (pauseRatioVsBaseline != null) metrics.put("pauseRatioVsBaseline", pauseRatioVsBaseline);
        metrics.put("baselineSurge", baselineSurge);
        if (tel.get("midPauses") instanceof List<?> pauses && !pauses.isEmpty()) {
            metrics.put("midPauses", pauses);
        }

        var out = new LinkedHashMap<String, Object>();
        out.put("rubricVersion", VERSION);
        out.put("mode", Objects.toString(tel.get("mode"), "VOICE"));
        out.put("status", "ASSESSED");
        out.put("exempt", exempt);
        out.put("score", score);
        out.put("label", label);
        out.put("fluencyIndex", Math.round(Math.max(0, Math.min(100, fluencyIndex))));
        out.put("impressionDelta", impressionDelta);
        out.put("baselineSurge", baselineSurge);
        out.put("metrics", metrics);
        out.put("evidence", evidence);
        return out;
    }

    /** Compute a quick 0-100 content percentage from a completed feedback map (even if not all dims covered). */
    public static Double estimateContentPercent(Map<String, Object> feedback) {
        if (feedback == null) return null;
        if (feedback.get("score") instanceof Number n) return n.doubleValue();
        Object dims = feedback.get("dimensions");
        if (!(dims instanceof List<?> list)) return null;
        double sum = 0;
        int count = 0;
        for (Object item : list) {
            if (item instanceof Map<?, ?> m && m.get("score") instanceof Number n) {
                sum += n.doubleValue();
                count++;
            }
        }
        return count == 0 ? null : Math.round((sum / count) * 25.0 * 10.0) / 10.0;
    }

    private static String rawOrAnswer(Map<String, Object> a) {
        var tel = map(a.get("deliveryTelemetry"));
        String raw = str(tel.get("rawTranscript"));
        return raw.isBlank() ? str(a.get("text")) : raw;
    }

    private static int countFillers(String text) {
        int count = countOccurrences(text, FILLERS);
        count += countMatches(ENGLISH_FILLER, text);
        return count;
    }

    private static int countOccurrences(String text, List<String> tokens) {
        if (text.isEmpty()) return 0;
        int count = 0;
        for (String token : tokens) {
            int idx = 0;
            while ((idx = text.indexOf(token, idx)) >= 0) {
                count++;
                idx += token.length();
            }
        }
        return count;
    }

    private static int countMatches(Pattern pattern, String text) {
        if (text.isEmpty()) return 0;
        Matcher m = pattern.matcher(text);
        int count = 0;
        while (m.find()) count++;
        return count;
    }

    private static boolean containsAny(String text, List<String> tokens) {
        for (String t : tokens) if (text.contains(t)) return true;
        return false;
    }

    private static int nonSpaceLen(String s) {
        return s.replaceAll("[\\s\\p{Punct}，。！？、；：“”‘’（）()…]+", "").length();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object o) {
        return o instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static int intVal(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }

    private static long longVal(Object o) {
        return o instanceof Number n ? n.longValue() : 0L;
    }

    private static double doubleVal(Object o, double fallback) {
        return o instanceof Number n && Double.isFinite(n.doubleValue()) ? n.doubleValue() : fallback;
    }

    private static double round1(double v) { return Math.round(v * 10.0) / 10.0; }
    private static double round2(double v) { return Math.round(v * 100.0) / 100.0; }
    private static double round3(double v) { return Math.round(v * 1000.0) / 1000.0; }
}
