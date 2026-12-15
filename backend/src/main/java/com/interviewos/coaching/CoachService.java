package com.interviewos.coaching;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.CoachAiPort;
import com.interviewos.ai.ModelGateway;
import com.interviewos.common.ApiException;
import com.interviewos.common.Ids;
import com.interviewos.identity.AuthUser;
import com.interviewos.resume.ResumeService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.*;

/** FR-CO-01..08: workflow owns state; models only propose grounded coaching content. */
@Service
public class CoachService {
    private final CoachRepository repo;
    private final ObjectMapper mapper;
    private final ResumeService resumes;
    private final CoachAiPort ai;
    private final ModelGateway gateway;
    private final SimulationService simulations;
    private final CoachStore store;
    private final TrainingHistoryService history;
    public CoachService(CoachRepository repo, ObjectMapper mapper, ResumeService resumes, CoachAiPort ai, ModelGateway gateway, SimulationService simulations, CoachStore store, TrainingHistoryService history) {
        this.repo = repo; this.mapper = mapper; this.resumes = resumes; this.ai = ai; this.gateway = gateway;
        this.simulations=simulations;
        this.store=store; this.history=history;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> dashboard(AuthUser user) {
        return Map.of("plans", mine(user, "PLAN"), "practices", mine(user, "PRACTICE"), "stories", mine(user, "STORY"),
                "engine", gateway.status(), "scenarios", ScenarioCatalog.publicCatalog(), "simulations",simulations.list(user),
                "trainingStatistics",history.statistics(user));
    }

    @Transactional
    public Map<String, Object> plan(AuthUser user, String resumeId, String text, String target, String jd) {
        if (resumeId != null && !resumeId.isBlank()) {
            var ownedResume = resumes.getOwned(resumeId, user.id());
            if (text == null || text.isBlank()) text = ownedResume.getRawText();
        }
        text = input(text, 20, 20000, "请提供20至20000字的真实经历");
        target = input(target, 2, 120, "请填写目标岗位（2至120字）");
        jd = input(jd == null ? "" : jd, 0, 6000, "岗位要求最多6000字");
        List<Map<String, Object>> nodes = ai.plan(text, target, jd);
        for (Map<String, Object> node : nodes) { node.put("id", Ids.newId()); node.put("status", "UNPRACTICED"); }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("target", target); data.put("jd", jd); data.put("resumeText", text); data.put("resumeId", resumeId);
        data.put("nodes", nodes); data.put("gapAnalysis", com.interviewos.resume.ResumeJdMatcher.analyze(text, jd, target, 7));
        data.put("source", gateway.configured() ? "MODEL" : "OFFLINE");
        return view(create(user, "PLAN", data));
    }

    @Transactional(readOnly = true)
    public Map<String, Object> gapAnalysis(AuthUser user, String resumeId, String text, String target, String jd, Integer days) {
        if (resumeId != null && !resumeId.isBlank() && (text == null || text.isBlank())) {
            text = resumes.getOwned(resumeId, user.id()).getRawText();
        }
        return com.interviewos.resume.ResumeJdMatcher.analyze(text, jd, target, days);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> practice(AuthUser user, String id) { return view(owned(user, id, "PRACTICE")); }

    @Transactional
    public Map<String, Object> start(AuthUser user, CoachController.StartReq req) {
        String mode = req.mode() == null ? "DEEP_DIVE" : req.mode();
        if (!Set.of("DEEP_DIVE", "RETRY", "RECALL", "TRANSFER", "SCENARIO").contains(mode)) throw ApiException.badRequest("未知训练模式");
        Map<String, Object> data = new LinkedHashMap<>();
        Map<String, Object> plan = null, node = null;
        String question;
        if (Set.of("RETRY", "RECALL", "TRANSFER").contains(mode)) {
            String sourceKind = sourceKind(req.sourceKind());
            CoachDocument sourceDoc = owned(user, req.sourcePracticeId(), sourceKind);
            Map<String, Object> source = payload(sourceDoc);
            if (Set.of("SIMULATION","IMMERSIVE").contains(sourceKind) && !"COMPLETED".equals(source.get("status")))
                throw ApiException.conflict("先结束模拟面试，再进行逐题复习");
            Map<String, Object> attempt = attempt(source, req.sourceAttemptId());
            if ("IMMERSIVE".equals(sourceKind) && !"COMPLETED".equals(attempt.get("gradeStatus")))
                throw ApiException.conflict("这条回答尚未完成评价，请等待评价完成或重试后再重练");
            data.put("planId", source.get("planId")); data.put("nodeId", source.get("nodeId"));
            data.put("title", source.get("title"));
            data.put("node", source.getOrDefault("node", Map.of("label", attempt.getOrDefault("stageTitle", "回答表达"), "focus", obj(attempt.get("feedback")).getOrDefault("nextAction", "补充具体事实与判断依据"), "sourceQuote", "来自已完成的面试")));
            for (String key : List.of("role", "level", "jd", "caseVersion", "rubricVersion")) if (source.get(key) != null) data.put(key, source.get(key));
            data.put("sourceKind", sourceKind);
            data.put("sourceMode", "SIMULATION".equals(sourceKind) ? attempt.getOrDefault("kind", "SIMULATION") : source.getOrDefault("sourceMode", source.get("mode")));
            if ("TRANSFER".equals(mode)) data.put("sourceMode","TRANSFER");
            data.put("sourcePracticeId", sourceDoc.getId()); data.put("sourceAttemptId", attempt.get("id"));
            data.put("original", attempt);
            if (source.get("planId") != null) plan = payload(owned(user, str(source, "planId"), "PLAN"));
            if (!"TRANSFER".equals(mode)) {
                question = str(attempt, "question");
                data.put("material", attempt.getOrDefault("material", ""));
                data.put("contextHistory", priorAnswers(source, req.sourceAttemptId()));
                data.put("priorExposureHintLevel", number(attempt.get("hintLevel")));
                data.put("inheritedHintLevel", "RECALL".equals(mode) ? 0 : number(attempt.get("hintLevel")));
                data.put("inheritedHints", "RECALL".equals(mode) ? List.of() : attempt.getOrDefault("hints", List.of()));
            } else {
                data.put("material", "这是一道新情境假设题，请说明你的判断与计划；不要求将情境说成自己的经历。");
                data.put("mode", mode);
                question = ai.question(context(data, plan), "假设你接手一个资料不完整的新项目，需要验证「" + str(obj(source.get("node")), "label")
                        + "」：你会如何明确目标、采取行动并检验自己的判断？请结合约束说明理由。");
            }
        } else if ("SCENARIO".equals(mode)) {
            Map<String, Object> scenario = ScenarioCatalog.get(req.scenarioId());
            Map<String, Object> phase = ScenarioCatalog.phase(req.scenarioId(), 0);
            data.put("scenarioId", req.scenarioId()); data.put("title", scenario.get("title")); data.put("stage", 0);
            data.put("role",scenario.get("role")); data.put("level",scenario.getOrDefault("level","中级"));
            data.put("scenarioSnapshot",scenario); data.put("caseVersion",scenario.getOrDefault("version","2026.09-v1"));
            data.put("material", phase.get("material")); data.put("phaseTitle", phase.get("title"));
            data.put("node", Map.of("label", scenario.get("tag"), "focus", scenario.get("description"), "sourceQuote", "虚构工作案例"));
            question = str(phase, "question");
        } else {
            plan = payload(owned(user, req.planId(), "PLAN"));
            node = node(plan, req.nodeId());
            data.put("planId", req.planId()); data.put("nodeId", req.nodeId()); data.put("node", new LinkedHashMap<>(node));
            data.put("title", str(plan, "target") + " · " + str(node, "label")); data.put("mode", mode);
            data.put("previousPractice", mine(user, "PRACTICE").stream()
                    .filter(p -> Objects.equals(req.planId(), p.get("planId")) && Objects.equals(req.nodeId(), p.get("nodeId")))
                    .limit(2).map(p -> Map.of("mode", p.get("mode"), "answers", p.get("answers"))).toList());
            question = ai.question(context(data, plan), str(node, "question"));
        }
        data.put("mode", mode); data.put("status", "ACTIVE"); data.put("answers", new ArrayList<>());
        data.put("hints", new ArrayList<>()); data.put("hintLevel", number(data.get("inheritedHintLevel")));
        data.put("question", Map.of("id", Ids.newId(), "text", question)); data.put("draft", "");
        data.put("questionSource", gateway.configured() ? "MODEL" : "OFFLINE");
        return view(create(user, "PRACTICE", data));
    }

    @Transactional
    public Map<String, Object> answer(AuthUser user, String id, CoachController.AnswerReq req) {
        CoachDocument doc = owned(user, id, "PRACTICE");
        Map<String, Object> data = payload(doc);
        List<Map<String, Object>> answers = rows(data, "answers");
        String requestId = input(req.requestId(), 8, 80, "请提供提交标识");
        Optional<Map<String, Object>> duplicate = answers.stream().filter(a -> requestId.equals(a.get("requestId"))).findFirst();
        if (duplicate.isPresent()) {
            if (!Objects.equals(duplicate.get().get("text"), req.text() == null ? "" : req.text().trim()) || !Objects.equals(duplicate.get().get("questionId"), req.questionId()))
                throw ApiException.conflict("该提交已保存了另一份回答，请刷新查看后再开启重练");
            return view(doc);
        }
        requireActive(data, req.questionId());
        String answer = input(req.text(), 2, 16000, "回答需为2至16000字");
        Map<String, Object> plan = planFor(user, data);
        Map<String, Object> feedback = ai.review(context(data, plan), answer);
        Map<String, Object> turn = new LinkedHashMap<>();
        turn.put("id", Ids.newId()); turn.put("requestId", requestId); turn.put("questionId", req.questionId());
        turn.put("question", obj(data.get("question")).get("text")); turn.put("text", answer);
        turn.put("hintLevel", number(data.get("hintLevel"))); turn.put("feedback", feedback);
        List<Map<String, Object>> usedHints = new ArrayList<>(rows(data, "inheritedHints"));
        usedHints.addAll(rows(data, "hints"));
        turn.put("hints", usedHints); turn.put("practiceId", id);
        turn.put("material", data.getOrDefault("material", "")); turn.put("answeredAt", Instant.now().toString());
        turn.put("practiceMode", data.get("mode"));
        int seconds = req.durationSeconds() == null ? 0 : Math.max(0, Math.min(7200, req.durationSeconds()));
        turn.put("durationSeconds", seconds);
        if (data.get("original") instanceof Map<?, ?>) {
            Map<String, Object> original = obj(data.get("original"));
            Map<String, Object> before = obj(original.get("feedback"));
            Map<String, Object> comparison = new LinkedHashMap<>();
            comparison.put("before", original.get("text")); comparison.put("after", answer);
            boolean sameQuestion = Set.of("RETRY", "RECALL").contains(str(data, "mode"));
            comparison.put("sameQuestion", sameQuestion);
            comparison.put("beforeHintLevel", original.get("hintLevel")); comparison.put("afterHintLevel", turn.get("hintLevel"));
            boolean comparable = sameQuestion && "MODEL".equals(before.get("source")) && "MODEL".equals(feedback.get("source"))
                    && Objects.equals(before.get("rubricVersion"), feedback.get("rubricVersion"))
                    && number(original.get("hintLevel")) == number(turn.get("hintLevel"))
                    && covered(before).equals(covered(feedback)) && before.get("score") instanceof Number && feedback.get("score") instanceof Number;
            comparison.put("scoreDelta", comparable ? number(feedback.get("score")) - number(before.get("score")) : null);
            comparison.put("note", comparable ? "同题、同量表、同提示等级与覆盖条件下的训练分变化；熟悉度仍可能影响表现。" : "题目、评价来源、量表、提示条件或评分覆盖不满足可比要求，仅对照原话与各维度证据。");
            comparison.put("dimensions", dimensionComparison(before, feedback, sameQuestion && Objects.equals(before.get("rubricVersion"), feedback.get("rubricVersion")) && number(original.get("hintLevel")) == number(turn.get("hintLevel"))));
            turn.put("comparison", comparison);
        }
        answers.add(turn); data.put("answers", answers); data.put("draft", "");
        boolean end = Set.of("RETRY", "RECALL", "TRANSFER").contains(str(data,"mode")) || answers.size() >= 3;
        if (end) data.put("status", "COMPLETED");
        else {
            String next = str(feedback, "nextQuestion");
            if ("SCENARIO".equals(data.get("mode"))) {
                int stage = number(data.get("stage")) + 1;
                Map<String, Object> phase = data.get("scenarioSnapshot") instanceof Map ? rows(obj(data.get("scenarioSnapshot")),"phases").get(stage) : ScenarioCatalog.phase(str(data, "scenarioId"), stage);
                data.put("stage", stage); data.put("material", phase.get("material")); data.put("phaseTitle", phase.get("title"));
                next = str(phase, "question");
            }
            data.put("question", Map.of("id", Ids.newId(), "text", next));
            data.put("hintLevel", 0); data.put("hints", new ArrayList<>());
        }
        if (plan != null && !str(data, "nodeId").isBlank()) updateProgress(user, data, plan, turn);
        save(doc, data);
        return view(doc);
    }

    @Transactional
    public Map<String, Object> hint(AuthUser user, String id, CoachController.HintReq req) {
        CoachDocument doc = owned(user, id, "PRACTICE"); Map<String, Object> data = payload(doc);
        requireActive(data, req.questionId());
        String requestId = input(req.requestId(), 8, 80, "请提供提示请求标识");
        List<Map<String, Object>> hints = rows(data, "hints");
        if (hints.stream().anyMatch(h -> requestId.equals(h.get("requestId")))) return view(doc);
        int level = Math.min(3, number(data.get("hintLevel")) + 1);
        if (number(data.get("hintLevel")) >= 3) return view(doc);
        String hint = ai.hint(context(data, planFor(user, data)), level);
        hints.add(Map.of("level", level, "text", hint, "requestId", requestId));
        data.put("hints", hints); data.put("hintLevel", level); save(doc, data); return view(doc);
    }

    @Transactional
    public Map<String, Object> draft(AuthUser user, String id, CoachController.DraftReq req) {
        CoachDocument doc = owned(user, id, "PRACTICE"); Map<String, Object> data = payload(doc);
        requireActive(data, req.questionId());
        data.put("draft", input(req.text(), 0, 16000, "草稿最多16000字")); save(doc, data); return view(doc);
    }

    @Transactional
    public Map<String, Object> end(AuthUser user, String id) {
        CoachDocument doc = owned(user, id, "PRACTICE"); Map<String, Object> data = payload(doc);
        if (rows(data, "answers").isEmpty()) throw ApiException.conflict("先完成一次回答再进入复盘");
        data.put("status", "COMPLETED"); save(doc, data); return view(doc);
    }

    @Transactional
    public Map<String, Object> saveStory(AuthUser user, CoachController.StoryReq req) {
        String kind = sourceKind(req.sourceKind());
        Map<String, Object> practice = view(owned(user, req.practiceId(), kind));
        if (Set.of("SIMULATION","IMMERSIVE").contains(kind) && !"COMPLETED".equals(practice.get("status"))) throw ApiException.conflict("先结束面试，再整理回答素材");
        Map<String, Object> turn = attempt(practice, req.attemptId());
        Optional<Map<String, Object>> existing = mine(user, "STORY").stream()
                .filter(s -> req.attemptId().equals(s.get("sourceAttemptId"))).findFirst();
        if (existing.isPresent()) return existing.get();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("title", str(practice, "title")); data.put("content", turn.get("text")); data.put("originalText", turn.get("text"));
        data.put("sourcePracticeId", req.practiceId()); data.put("sourceAttemptId", req.attemptId());
        data.put("sourceKind", kind); data.put("sourceQuestion", turn.get("question"));
        data.put("sourceUrl", ("IMMERSIVE".equals(kind) ? "/immersive/" : "SIMULATION".equals(kind) ? "/simulation/" : "/review/") + req.practiceId());
        String origin = "SIMULATION".equals(kind) ? str(turn,"kind") : str(practice,"sourceMode").isBlank() ? str(practice,"mode") : str(practice,"sourceMode");
        data.put("sourceMode", origin);
        data.put("fictional", Set.of("SCENARIO", "CASE", "TRANSFER").contains(origin));
        data.put("confirmed", false); data.put("outlines", new LinkedHashMap<>());
        return view(create(user, "STORY", data));
    }

    /** FR-LIB-01: self-authored facts, never automatically confirmed or AI-expanded. */
    @Transactional
    public Map<String, Object> manualStory(AuthUser user, CoachController.ManualStoryReq req) {
        String request = input(req.requestId(), 8, 80, "请提供保存标识");
        String title = input(req.title(), 1, 160, "素材标题需为1至160字");
        String content = input(req.content(), 2, 16000, "素材需为2至16000字");
        var existing = mine(user,"STORY").stream().filter(s -> request.equals(s.get("requestId"))).findFirst();
        if (existing.isPresent()) {
            if (!Objects.equals(existing.get().get("originalText"),content)) throw ApiException.conflict("这份素材已保存，请在素材库中编辑");
            return existing.get();
        }
        var data = new LinkedHashMap<String,Object>();
        data.put("title",title); data.put("content",content); data.put("originalText",content);
        data.put("requestId",request); data.put("sourceMode","MANUAL"); data.put("sourceKind","MANUAL");
        data.put("sourceQuestion","手动记录的经历"); data.put("confirmed",false); data.put("outlines",Map.of());
        return view(create(user,"STORY",data));
    }

    private String sourceKind(String kind) {
        if (kind == null || kind.isBlank()) return "PRACTICE";
        if (!Set.of("PRACTICE", "SIMULATION", "IMMERSIVE").contains(kind)) throw ApiException.badRequest("未知回答来源");
        return kind;
    }

    /** FR-REV-03: missing dimensions stay missing; comparison never invents a zero. */
    private Set<String> covered(Map<String,Object> feedback) {
        Set<String> keys = new HashSet<>();
        for (var d : rows(feedback,"dimensions")) if(d.get("score") instanceof Number) keys.add(str(d,"key"));
        return keys;
    }
    private List<Map<String,Object>> dimensionComparison(Map<String,Object> before, Map<String,Object> after, boolean comparable) {
        var out = new ArrayList<Map<String,Object>>();
        for (var next : rows(after,"dimensions")) {
            var prev = rows(before,"dimensions").stream().filter(d -> Objects.equals(d.get("key"),next.get("key"))).findFirst().orElse(Map.of());
            var d = new LinkedHashMap<String,Object>(); d.put("key",next.get("key")); d.put("label",next.get("label"));
            d.put("before",prev.get("score")); d.put("after",next.get("score"));
            d.put("beforeQuote",prev.getOrDefault("quote","")); d.put("afterQuote",next.getOrDefault("quote",""));
            d.put("delta", comparable && "MODEL".equals(before.get("source")) && "MODEL".equals(after.get("source")) && prev.get("score") instanceof Number p && next.get("score") instanceof Number n ? n.intValue()-p.intValue() : null);
            out.add(d);
        }
        return out;
    }

    @Transactional
    public Map<String, Object> editStory(AuthUser user, String id, CoachController.EditStoryReq req) {
        CoachDocument doc = owned(user, id, "STORY"); Map<String, Object> data = payload(doc);
        data.put("title", input(req.title(), 1, 160, "素材标题需为1至160字"));
        data.put("content", input(req.content(), 2, 16000, "素材需为2至16000字"));
        data.put("confirmed", req.confirmed()); data.put("outlines", new LinkedHashMap<>());
        save(doc, data); return view(doc);
    }

    @Transactional
    public Map<String, Object> outline(AuthUser user, String id, String length) {
        CoachDocument doc = owned(user, id, "STORY"); Map<String, Object> data = payload(doc);
        if (!Boolean.TRUE.equals(data.get("confirmed"))) throw ApiException.conflict("请先核对并确认素材中的事实");
        if (!Set.of("30秒", "2分钟", "5分钟").contains(length)) throw ApiException.badRequest("请选择支持的表达时长");
        Map<String, Object> outlines = new LinkedHashMap<>(obj(data.get("outlines")));
        outlines.put(length, ai.outline(Map.of("title", data.get("title"), "content", data.get("content")), length));
        data.put("outlines", outlines); save(doc, data); return view(doc);
    }

    @Transactional public void deleteStory(AuthUser user, String id) { repo.delete(owned(user, id, "STORY")); }

    private void updateProgress(AuthUser user, Map<String, Object> practice, Map<String, Object> plan, Map<String, Object> turn) {
        CoachDocument doc = owned(user, str(practice, "planId"), "PLAN");
        Map<String, Object> node = node(plan, str(practice, "nodeId"));
        Map<String, Object> review = obj(turn.get("feedback"));
        String state = "PRACTICED";
        if ("MODEL".equals(review.get("source"))) {
            if (!Boolean.TRUE.equals(review.get("passed"))) state = "NEEDS_WORK";
            else if (number(turn.get("hintLevel")) > 0) state = "ASSISTED";
            else state = "TRANSFER".equals(practice.get("mode")) ? "TRANSFERRED" : "RECALL".equals(practice.get("mode")) ? "RECALLED" : "INDEPENDENT";
        }
        node.put("status", state); node.put("lastAttemptId", turn.get("id")); node.put("lastPracticedAt", turn.get("answeredAt"));
        node.put("lastPracticeId", turn.get("practiceId"));
        node.put("lastFeedback", review.get("summary")); node.put("lastSource", review.get("source"));
        node.put("practiceCount", number(node.get("practiceCount")) + 1);
        save(doc, plan);
    }

    private Map<String, Object> context(Map<String, Object> practice, Map<String, Object> plan) {
        Map<String, Object> context = new LinkedHashMap<>();
        if (plan != null) { context.put("target", plan.get("target")); context.put("jd", plan.get("jd")); }
        for (String key : List.of("mode", "node", "question", "material", "role", "level", "rubricVersion"))
            if (practice.containsKey(key)) context.put(key, practice.get(key));
        if (practice.containsKey("original")) context.put("original", compactTurns(List.of(obj(practice.get("original")))));
        context.put("contextHistory", compactTurns(rows(practice, "contextHistory")));
        context.put("previousPractice", rows(practice, "previousPractice").stream()
                .map(p -> Map.of("mode", p.get("mode"), "answers", compactTurns(rows(p, "answers")))).toList());
        List<Map<String, Object>> history = rows(practice, "answers");
        context.put("history", compactTurns(history));
        context.put("hintLevel", number(practice.get("hintLevel")));
        return context;
    }

    private List<Map<String, Object>> compactTurns(List<Map<String, Object>> turns) {
        return turns.stream().skip(Math.max(0, turns.size() - 3)).map(t -> {
            Map<String, Object> feedback = obj(t.get("feedback"));
            return Map.<String, Object>of("question", clipped(str(t, "question"), 1000), "answer", clipped(str(t, "text"), 4000),
                    "hintLevel", number(t.get("hintLevel")), "summary", clipped(str(feedback, "summary"), 1000),
                    "gaps", feedback.getOrDefault("gaps", List.of()));
        }).toList();
    }
    private String clipped(String value, int max) { return value.length() <= max ? value : value.substring(0, max) + "[历史片段已截断]"; }

    private List<Map<String, Object>> priorAnswers(Map<String, Object> data, String attemptId) {
        List<Map<String, Object>> prior = new ArrayList<>();
        for (Map<String, Object> turn : rows(data, "answers")) { if (attemptId.equals(turn.get("id"))) break; prior.add(turn); }
        return prior;
    }
    private Map<String, Object> planFor(AuthUser user, Map<String, Object> data) {
        return data.get("planId") == null ? null : payload(owned(user, str(data, "planId"), "PLAN"));
    }
    private void requireActive(Map<String, Object> data, String questionId) {
        if (!"ACTIVE".equals(data.get("status"))) throw ApiException.conflict("这次练习已结束，可从复盘开启重练");
        if (!Objects.equals(questionId, obj(data.get("question")).get("id"))) throw ApiException.conflict("题目已更新，请刷新后继续");
    }
    private List<Map<String, Object>> mine(AuthUser user, String kind) { return repo.findByUserIdAndKindOrderByUpdatedAtDesc(user.id(), kind).stream().map(this::view).toList(); }
    private CoachDocument owned(AuthUser user, String id, String kind) {
        if (id == null || id.isBlank()) throw ApiException.badRequest("缺少记录标识");
        CoachDocument doc = repo.findById(id).orElseThrow(() -> ApiException.notFound("记录不存在"));
        if (!doc.getUserId().equals(user.id())) throw ApiException.forbidden("无权访问这条记录");
        if (!doc.getKind().equals(kind)) throw ApiException.notFound("记录类型不匹配");
        return doc;
    }
    private CoachDocument create(AuthUser user, String kind, Map<String, Object> data) {
        CoachDocument doc = new CoachDocument(); doc.setId(Ids.newId()); doc.setUserId(user.id()); doc.setKind(kind);
        doc.setCreatedAt(Instant.now()); save(doc, data); return doc;
    }
    private void save(CoachDocument doc, Map<String, Object> data) {
        store.save(doc,data);
    }
    private Map<String, Object> view(CoachDocument doc) {
        Map<String, Object> data = payload(doc); data.put("id", doc.getId()); data.put("createdAt", doc.getCreatedAt().toString());
        data.put("updatedAt", doc.getUpdatedAt().toString()); data.put("version", doc.getVersion()); data.remove("scenarioSnapshot");
        if ("RECALL".equals(data.get("mode")) && "ACTIVE".equals(data.get("status"))) { data.remove("original"); data.remove("contextHistory"); }
        return data;
    }
    private Map<String, Object> payload(CoachDocument doc) {
        try { return mapper.readValue(doc.getPayload(), new TypeReference<LinkedHashMap<String, Object>>() {}); }
        catch (Exception e) { throw new IllegalStateException("Cannot read coaching state", e); }
    }
    private Map<String, Object> node(Map<String, Object> plan, String id) { return rows(plan, "nodes").stream().filter(n -> Objects.equals(id, n.get("id"))).findFirst().orElseThrow(() -> ApiException.notFound("训练节点不存在")); }
    private Map<String, Object> attempt(Map<String, Object> practice, String id) { return rows(practice, "answers").stream().filter(a -> Objects.equals(id, a.get("id"))).findFirst().orElseThrow(() -> ApiException.notFound("回答不存在")); }
    @SuppressWarnings("unchecked") private static Map<String, Object> obj(Object value) { return value instanceof Map ? (Map<String, Object>) value : Map.of(); }
    @SuppressWarnings("unchecked") private static List<Map<String, Object>> rows(Map<String, Object> data, String key) { return data.get(key) instanceof List ? (List<Map<String, Object>>) data.get(key) : new ArrayList<>(); }
    private static String str(Map<String, Object> map, String key) { return Objects.toString(map.get(key), ""); }
    private static int number(Object value) { return value instanceof Number n ? n.intValue() : 0; }
    private static String input(String value, int min, int max, String message) {
        String trimmed = value == null ? "" : value.trim();
        if (trimmed.length() < min || trimmed.length() > max) throw ApiException.badRequest(message);
        return trimmed;
    }
}
