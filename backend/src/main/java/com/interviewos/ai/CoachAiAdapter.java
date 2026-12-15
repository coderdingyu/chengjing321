package com.interviewos.ai;

import org.springframework.stereotype.Component;
import java.util.*;

/** FR-AI-02/03: semantic assessment with exact-source evidence; offline is never scored. */
@Component
public class CoachAiAdapter implements CoachAiPort {
    public static final String RUBRIC = "coach-content-v3.0";
    public static final List<String> KEYS = List.of("context", "ownership", "reasoning", "outcome");
    public static final List<String> LABELS = List.of("问题与目标", "个人行动", "分析与取舍", "验证与反思");
    private final ModelGateway gateway;
    public CoachAiAdapter(ModelGateway gateway) { this.gateway = gateway; }

    @Override
    public List<Map<String, Object>> plan(String resume, String target, String jd) {
        if (!gateway.configured()) return offlinePlan(resume, target);
        Map<String, Object> result = gateway.json("根据经历和岗位生成4至8个具体训练节点，覆盖项目背景、本人贡献、专业深度、方案权衡、结果证据和反思。"
                + "每个节点必须结合经历里的实际细节。sourceQuote必须逐字摘自resume；不判定经历真伪。"
                + "JSON: {\"nodes\":[{\"label\":\"简短能力名称\",\"focus\":\"具体要练什么\",\"sourceQuote\":\"经历原文\",\"question\":\"只问一个具体问题\"}]}。", Map.of("resume", resume, "target", target, "jd", jd), AiSchemas.PLAN);
        List<Map<String, Object>> rows = maps(result.get("nodes"));
        if (rows.size() < 4 || rows.size() > 8) throw ModelGateway.invalid();
        List<Map<String, Object>> nodes = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            String quote = required(row, "sourceQuote", 2000);
            if (!resume.contains(quote)) throw ModelGateway.invalid();
            nodes.add(new LinkedHashMap<>(Map.of("label", required(row, "label", 60), "focus", required(row, "focus", 500),
                    "sourceQuote", quote, "question", required(row, "question", 600), "source", "MODEL")));
        }
        return nodes;
    }

    private List<Map<String, Object>> offlinePlan(String resume, String target) {
        List<String> fragments = Arrays.stream(resume.split("[。；\\n]+"))
                .map(String::trim).filter(s -> s.length() >= 8).limit(8).toList();
        if (fragments.isEmpty()) fragments = List.of(resume);
        String[] labels = {"项目背景", "个人贡献", "专业深度", "方案取舍", "结果验证", "失败与反思"};
        String[] focuses = {"解释为什么要做，以及成功的标准", "区分本人行动与团队成果", "讲清原理、边界与具体实现", "比较备选方案及约束", "用真实证据说明效果，不补造数字", "复盘一次局限，以及下一次怎样改进"};
        String[] questions = {"这段经历要解决的具体问题是什么？", "你本人承担了哪一项关键行动？", "请挑一个关键细节，解释它的原理和适用边界。", "你考虑过哪些替代方案，为什么选择了最终方案？", "你如何验证结果确实达到了目标？", "如果再做一次，你会改变哪一个决策，为什么？"};
        List<Map<String, Object>> nodes = new ArrayList<>();
        for (int i = 0; i < labels.length; i++) {
            String quote = fragments.get(i % fragments.size());
            if (quote.length() > 400) quote = quote.substring(0, 400);
            nodes.add(new LinkedHashMap<>(Map.of("label", labels[i], "focus", focuses[i], "sourceQuote", quote,
                    "question", "围绕你写的「" + quote + "」，" + questions[i], "source", "OFFLINE")));
        }
        return nodes;
    }

    @Override
    public String question(Map<String, Object> context, String fallback) {
        if (!gateway.configured()) return fallback;
        return required(gateway.json("根据训练上下文生成一个简短、具体的面试问题，最多180字。"
                + "TRANSFER模式必须更换业务情境，但继续检验node中的能力，难度保持相近，不复用旧题，不假称新情境是用户经历。"
                + "其他模式围绕经历原文深挖。不要一次堆砌多个问题。JSON:{\"question\":\"问题\"}。", context, AiSchemas.QUESTION), "question", 800);
    }

    @Override
    public Map<String, Object> review(Map<String, Object> context, String answer) {
        if (SixDimensionRubric.VERSION.equals(context.get("rubricVersion"))) return sixReview(context, answer);
        if (!gateway.configured()) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("source", "OFFLINE"); out.put("rubricVersion", RUBRIC); out.put("score", null); out.put("passed", false);
            out.put("summary", "回答已保存。当前为离线练习，尚未进行语义评价。");
            out.put("dimensions", KEYS.stream().map(k -> Map.of("key", k, "label", LABELS.get(KEYS.indexOf(k)),
                    "reason", "待真实AI评价", "quote", "", "status", "UNASSESSED")).toList());
            out.put("gaps", List.of("自查：是否说明了具体背景、本人行动、选择依据与验证方法？"));
            out.put("nextAction", "可以重答这道题，或继续补充细节。接入模型后可重新提交评价。");
            out.put("nextQuestion", "针对刚才的回答，你能补充一个支持你结论的具体事实或验证方法吗？");
            return out;
        }
        var reviewInput = new LinkedHashMap<>(context);
        reviewInput.put("answer", answer);
        var first = validatedPass(() -> validateReview(reviewJson(ScoreRubric.instructions()+"你负责面试训练的内容评估，不是录用判断。依据当前question、岗位、节点、已展示材料和历史对话理解回答。"
                + "固定四维：context问题目标、ownership本人行动、reasoning分析取舍、outcome验证反思。每维0至4分：0=原话显示明显错误，1=笼统，2=部分具体但关键依据不足，3=具体且逻辑成立，4=充分论证并说明边界。"
                + "缺乏依据时score=null，quote为空，不能凭关键词、长短或STAR词语数量打分。每个非null分必须用本次answer中的连续逐字原话quote支撑。"
                + "只评价本题合理覆盖的维度；假设题的ownership可评价计划采取的行动，outcome可评价验证计划。不要强求过去业绩或数字。"
                + "gaps最多3条，给出具体可执行改进。nextQuestion沿着用户本次回答中最需要补充的地方只追问一点。不要泄露内部思维过程。"
                + "JSON:{\"summary\":\"简要反馈\",\"dimensions\":[{\"key\":\"context\",\"score\":3,\"quote\":\"逐字原话\",\"reason\":\"对照标准的简洁说明\"},"
                + "{\"key\":\"ownership\",\"score\":null,\"quote\":\"\",\"reason\":\"未覆盖\"},{\"key\":\"reasoning\",\"score\":null,\"quote\":\"\",\"reason\":\"未覆盖\"},"
                + "{\"key\":\"outcome\",\"score\":null,\"quote\":\"\",\"reason\":\"未覆盖\"}],\"gaps\":[\"改进项\"],\"nextAction\":\"下一步任务\",\"nextQuestion\":\"追问\"}。",
                reviewInput, AiSchemas.REVIEW), answer));
        var auditContext = new LinkedHashMap<String,Object>(context);
        auditContext.put("answer",answer);auditContext.put("draftReview",first);
        var finalReview = validatedPass(() -> validateReview(reviewJson(ScoreRubric.instructions()+"你是独立的评分复核员。逐项检查draftReview的分数、证据和解释是否确实由本次answer支持。"
                +"特别核对否定词、假设语气、待验证结论、个人与团队边界。摘要不得比原话更确定。纠正误读与失配；不为追求一致而保持错误。"
                +"返回完整的四维评价（与初评相同JSON结构），所有非null分必须引用本次answer的连续原文；未覆盖score=null。最多3条gaps，附nextAction和一个nextQuestion。",
                auditContext,AiSchemas.REVIEW), answer));
        var changes = new ArrayList<Map<String,Object>>();
        for(var dim:maps(finalReview.get("dimensions")))for(var prior:maps(first.get("dimensions")))if(Objects.equals(dim.get("key"),prior.get("key"))&&!Objects.equals(dim.get("score"),prior.get("score"))){
            var change = new LinkedHashMap<String,Object>();change.put("dimension",dim.get("key"));change.put("before",prior.get("score"));change.put("after",dim.get("score"));changes.add(change);
        }
        finalReview.put("calibration",Map.of("method","AI_SECOND_PASS","changes",changes,"firstReview",first,"level",context.getOrDefault("level","未指定"),"note","已按等级标准进行AI复核，仍可能存在偏差；可以提交异议。"));
        return finalReview;
    }

    /** FR-LIVE-04: keep both evidence passes, with concise feedback for frequent live turns. */
    private Map<String,Object> sixReview(Map<String,Object> context,String answer) {
        if (!gateway.configured()) throw com.interviewos.common.ApiException.badRequest("请先配置评分模型；六维报告不会用离线占位分数代替评价");
        var input=new LinkedHashMap<String,Object>(context); input.put("answer",answer);
        var evidence=SixDimensionRubric.evidence(answer);input.put("evidenceCandidates",evidence);
        var first=validatedPass(()->SixDimensionRubric.validate(SixDimensionRubric.resolveEvidence(reviewJson(SixDimensionRubric.instructions()+"请对本次回答进行初评，输出JSON。",input,AiSchemas.SIX_REVIEW),evidence),answer));
        var auditInput=new LinkedHashMap<String,Object>(input);auditInput.put("draftReview",first);
        var checked=validatedPass(()->SixDimensionRubric.validate(SixDimensionRubric.resolveEvidence(reviewJson(SixDimensionRubric.instructions()+"你是独立复核员。检查draftReview中的原话、否定词、假设和个人贡献边界；纠正误读，返回完整JSON评价；evidenceId仍从evidenceCandidates中选择。",auditInput,AiSchemas.SIX_REVIEW),evidence),answer));
        var changes=new ArrayList<Map<String,Object>>();
        for(var dim:maps(checked.get("dimensions")))for(var prior:maps(first.get("dimensions")))if(Objects.equals(dim.get("key"),prior.get("key"))&&!Objects.equals(dim.get("score"),prior.get("score"))){var change=new LinkedHashMap<String,Object>();change.put("dimension",dim.get("key"));change.put("before",prior.get("score"));change.put("after",dim.get("score"));changes.add(change);}
        checked.put("calibration",Map.of("method","AI_SECOND_PASS","changes",changes,"firstReview",first,"level",context.getOrDefault("level","未指定"),"note","六维逐字证据已校验并经AI二次复核；仍可提交评分异议。"));
        return checked;
    }

    /** FR-LIVE-04: bounded feedback budgets retain both evidence passes. */
    private Map<String,Object> reviewJson(String instruction,Map<String,Object> context,Map<String,Object> schema){
        if("IMMERSIVE_LIVE".equals(context.get("mode")))return gateway.compactReview(instruction+"本次是实时面试中的一小段发言。反馈简洁：summary最多100字，每维reason最多80字，quote只截取必要的连续原文，nextAction和nextQuestion各最多80字；不要为了填满维度重复同一句话。",context,schema);
        return gateway.json(instruction,context,schema);
    }

    /** Retry once when model output fails schema/quote verification (never silently falls back). */
    private Map<String,Object> validatedPass(java.util.function.Supplier<Map<String,Object>> supplier){
        try{return supplier.get();}
        catch(com.interviewos.common.ApiException e){
            if(!"AI_SCHEMA".equals(e.getCode()))throw e;
            return supplier.get();
        }
    }

    public static Map<String, Object> validateReview(Map<String, Object> raw, String answer) {
        com.interviewos.scoring.HiringScoreGuard.assertNoVisualEvidence(raw);
        List<Map<String, Object>> rows = maps(raw.get("dimensions"));
        if (rows.size() != 4) throw ModelGateway.invalid();
        List<Map<String, Object>> dimensions = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int total = 0, covered = 0;
        boolean passed = true;
        for (Map<String, Object> row : rows) {
            String key = required(row, "key", 30);
            if (!KEYS.contains(key) || !seen.add(key)) throw ModelGateway.invalid();
            Object score = row.get("score");
            String quote = Objects.toString(row.get("quote"), "").trim();
            if (!quote.isEmpty() && !answer.contains(quote)) throw ModelGateway.invalid();
            if (score != null && (!(score instanceof Number n) || !Double.isFinite(n.doubleValue())
                    || n.doubleValue() != n.intValue() || n.intValue() < 0 || n.intValue() > 4 || quote.isBlank())) throw ModelGateway.invalid();
            Integer points = score == null ? null : ((Number) score).intValue();
            if (points != null) { total += points; covered++; }
            if (points == null || points < 3) passed = false;
            Map<String, Object> dimension = new LinkedHashMap<>();
            dimension.put("key", key); dimension.put("label", LABELS.get(KEYS.indexOf(key))); dimension.put("score", points);
            dimension.put("quote", quote); dimension.put("reason", required(row, "reason", 1500));
            dimension.put("status", points == null ? "UNCOVERED" : "EVIDENCED"); dimensions.add(dimension);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("source", "MODEL"); result.put("rubricVersion", RUBRIC);
        result.put("summary", required(raw, "summary", 2000)); result.put("dimensions", dimensions);
        result.put("score", covered == 4 ? Math.round(total * 100.0 / 16) : null);
        result.put("coverage", covered); result.put("passed", passed);
        Object gaps = raw.get("gaps");
        if (!(gaps instanceof List<?> list) || list.size() > 3 || list.stream().anyMatch(v -> !(v instanceof String s) || s.isBlank() || s.length() > 1000)) throw ModelGateway.invalid();
        result.put("gaps", gaps); result.put("nextAction", required(raw, "nextAction", 1000));
        result.put("nextQuestion", required(raw, "nextQuestion", 1000));
        return result;
    }

    @Override
    public String hint(Map<String, Object> context, int level) {
        if (!gateway.configured()) return switch (level) {
            case 1 -> "先明确本题要验证的能力。想起一个你能确认的具体情境，区分事实、假设和仍不清楚的地方。";
            case 2 -> "按四步组织：当时的目标与约束 → 我采取的行动 → 为什么这么选 → 如何验证。缺失的信息可以坦诚说明。";
            default -> "讲解模板（方括号由你填写）：面对[具体问题]，我的责任是[个人边界]。我比较了[方案]，因[依据]选择[行动]。通过[验证方式]观察到[真实结果或待验证结论]。不要编造数字。";
        };
        return required(gateway.json("为当前问题提供第" + level + "级提示。1=一个思考方向，不给答案；2=结合问题的回答结构；3=带[待补充]占位的讲解模板，不编造用户经历或数据。"
                + "不要提前展示更高级提示。最多350字。JSON:{\"hint\":\"提示\"}。", context, AiSchemas.HINT), "hint", 2000);
    }

    @Override
    public Map<String, Object> outline(Map<String, Object> story, String length) {
        String content = Objects.toString(story.get("content"), "");
        if (!gateway.configured()) return Map.of("source", "OFFLINE", "length", length,
                "sections", List.of(Map.of("label", "事实素材", "quote", content, "note", "按目标时长选择重点，补充背景、本人行动与验证。未提供的事实保持待补充。")));
        Map<String, Object> raw = gateway.json("根据用户已确认的素材整理" + length + "表达提纲。每段quote必须是content中的连续原文，不增添或改写事实；note只写如何组织表达的建议，缺少内容标记[待补充]。"
                + "30秒取1至2段、2分钟取3至4段、5分钟取4至6段。JSON:{\"sections\":[{\"label\":\"段落作用\",\"quote\":\"原文\",\"note\":\"组织建议\"}]}。", story, AiSchemas.OUTLINE);
        List<Map<String, Object>> sections = maps(raw.get("sections"));
        if (sections.isEmpty() || sections.size() > 6) throw ModelGateway.invalid();
        List<Map<String, Object>> clean = new ArrayList<>();
        for (Map<String, Object> section : sections) {
            String quote = required(section, "quote", 16000);
            if (!content.contains(quote)) throw ModelGateway.invalid();
            clean.add(Map.of("label", required(section, "label", 120), "quote", quote, "note", required(section, "note", 1500)));
        }
        return Map.of("source", "MODEL", "length", length, "sections", clean);
    }

    public static String required(Map<String, Object> map, String key, int max) {
        Object value = map.get(key);
        if (!(value instanceof String s) || s.isBlank() || s.length() > max) throw ModelGateway.invalid();
        return s.trim();
    }

    @SuppressWarnings("unchecked")
    public static List<Map<String, Object>> maps(Object value) {
        if (!(value instanceof List<?> list) || list.stream().anyMatch(x -> !(x instanceof Map))) throw ModelGateway.invalid();
        return (List<Map<String, Object>>) value;
    }
}
