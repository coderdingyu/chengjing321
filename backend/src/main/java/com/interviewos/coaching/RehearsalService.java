package com.interviewos.coaching;

import com.interviewos.ai.CoachAiAdapter;
import com.interviewos.ai.SixDimensionRubric;
import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import static com.interviewos.coaching.CoachStore.*;

/** FR-REV-01/02: persisted review intentions with progress derived only from actual answers. */
@Service
public class RehearsalService {
    private final CoachStore store;
    private final CoachRepository repo;
    private final CoachService coach;
    public RehearsalService(CoachStore store, CoachRepository repo, CoachService coach) {
        this.store = store; this.repo = repo; this.coach = coach;
    }

    @Transactional(readOnly = true)
    public Map<String,Object> overview(AuthUser user) {
        var practices = store.list(user,"PRACTICE");
        var items = store.list(user,"REVIEW_ITEM").stream().map(d -> progress(d,practices,Instant.now()))
                .sorted(Comparator.comparing(d -> str(d,"dueAt"))).toList();
        Set<String> existing = new HashSet<>();
        for (var item : items) existing.add(str(item,"sourceKind")+":"+str(item,"sourceAttemptId"));
        var suggestions = new ArrayList<Map<String,Object>>();
        for (String kind : List.of("PRACTICE","SIMULATION","IMMERSIVE")) {
            var subjects = "PRACTICE".equals(kind) ? practices : store.list(user,kind);
            for (var subject : subjects) {
                if (!"PRACTICE".equals(kind) && !"COMPLETED".equals(subject.get("status"))) continue;
                if (Set.of("RECALL","RETRY","TRANSFER").contains(str(subject,"mode"))) continue;
                for (var answer : rows(subject,"answers")) {
                    if ("IMMERSIVE".equals(kind) && !"COMPLETED".equals(answer.get("gradeStatus"))) continue;
                    var feedback = obj(answer.get("feedback"));
                    if (existing.contains(kind+":"+str(answer,"id")) || !"MODEL".equals(feedback.get("source"))) continue;
                    boolean weak = rows(feedback,"dimensions").stream().anyMatch(d -> d.get("score") instanceof Number n && n.doubleValue()<3);
                    if (!weak && (!(feedback.get("gaps") instanceof List<?> gaps) || gaps.isEmpty())) continue;
                    var candidate = details(subject,answer,kind);
                    candidate.put("answeredAt",answer.get("answeredAt"));
                    suggestions.add(candidate);
                }
            }
        }
        suggestions.sort(Comparator.comparing((Map<String,Object> s) -> str(s,"answeredAt")).reversed());
        long due = items.stream().filter(i -> (Boolean.TRUE.equals(i.get("due")) || i.get("pendingPracticeId") != null) && !Set.of("ARCHIVED","MASTERED").contains(str(i,"status"))).count();
        return Map.of("items",items,"suggestions",suggestions.stream().limit(12).toList(),"dueCount",due,
                "rule","复习达标后按1、3、7天建议间隔安排；通过 7 天终验后自动标记「已掌握毕业」不再重复推送。提前重练不推进间隔；未评价或使用提示会保留继续练习的机会。");
    }

    @Transactional
    public Map<String,Object> add(AuthUser user, RehearsalController.AddReq req) {
        if (!Set.of("PRACTICE","SIMULATION","IMMERSIVE").contains(Objects.toString(req.sourceKind(),""))) throw ApiException.badRequest("请选择有效的回答来源");
        var subject = store.view(store.owned(user,req.subjectId(),req.sourceKind()));
        if (!"PRACTICE".equals(req.sourceKind()) && !"COMPLETED".equals(subject.get("status"))) throw ApiException.conflict("先结束面试，再安排复习");
        var answer = rows(subject,"answers").stream().filter(a -> Objects.equals(a.get("id"),req.attemptId())).findFirst().orElseThrow(() -> ApiException.notFound("回答不存在"));
        // FR-DEF-02: a queued/failed grade is not a diagnosed weakness or a stable comparison source.
        if ("IMMERSIVE".equals(req.sourceKind()) && !"COMPLETED".equals(answer.get("gradeStatus"))) throw ApiException.conflict("这条回答尚未完成评价，请等待评价完成或重试后再安排复习");
        String id = UUID.nameUUIDFromBytes((user.id()+":"+req.sourceKind()+":"+req.attemptId()).getBytes(StandardCharsets.UTF_8)).toString();
        var existing = repo.findById(id);
        if (existing.isPresent()) return progress(store.view(store.owned(user,id,"REVIEW_ITEM")),store.list(user,"PRACTICE"),Instant.now());
        var data = details(subject,answer,req.sourceKind());
        data.put("status","ACTIVE"); data.put("addedAt",Instant.now().toString());
        var doc = new CoachDocument(); doc.setId(id); doc.setUserId(user.id()); doc.setKind("REVIEW_ITEM"); doc.setCreatedAt(Instant.now());
        store.save(doc,data);
        return progress(store.view(doc),store.list(user,"PRACTICE"),Instant.now());
    }

    private Map<String,Object> details(Map<String,Object> subject, Map<String,Object> answer, String kind) {
        var feedback = obj(answer.get("feedback"));
        String rubric = str(feedback,"rubricVersion");
        if (rubric.isBlank()) rubric = str(subject,"rubricVersion");
        boolean six = SixDimensionRubric.VERSION.equals(rubric);
        var rubricKeys = six ? SixDimensionRubric.KEYS : CoachAiAdapter.KEYS;
        var rubricLabels = six ? SixDimensionRubric.LABELS : CoachAiAdapter.LABELS;
        List<String> keys = rows(feedback,"dimensions").stream().filter(d -> d.get("score") instanceof Number n && n.doubleValue()<3).map(d -> str(d,"key")).toList();
        if (keys.isEmpty()) keys = rows(feedback,"dimensions").stream().filter(d -> d.get("score") instanceof Number).map(d -> str(d,"key")).toList();
        if (keys.isEmpty()) keys = rubricKeys;
        var data = new LinkedHashMap<String,Object>();
        data.put("sourceKind",kind); data.put("subjectId",subject.get("id")); data.put("sourceAttemptId",answer.get("id"));
        data.put("title",subject.get("title")); data.put("question",answer.get("question"));
        data.put("rubricVersion",rubric);
        data.put("focusKeys",keys); data.put("focusLabels",keys.stream().map(k -> rubricKeys.contains(k) ? rubricLabels.get(rubricKeys.indexOf(k)) : k).toList());
        data.put("reason",feedback.getOrDefault("nextAction","补充具体事实、个人行动与判断依据。"));
        data.put("sourceUrl",("IMMERSIVE".equals(kind) ? "/immersive/" : "SIMULATION".equals(kind) ? "/simulation/" : "/review/")+subject.get("id"));
        return data;
    }

    @Transactional
    public Map<String,Object> control(AuthUser user, String id, String action) {
        var doc = locked(user,id); var data = store.read(doc);
        switch (Objects.toString(action,"")) {
            case "archive" -> data.put("status","ARCHIVED");
            case "restore" -> data.put("status","ACTIVE");
            case "later" -> {
                if ("ARCHIVED".equals(data.get("status"))) throw ApiException.conflict("请先恢复这条复习");
                var current = progress(store.view(doc),store.list(user,"PRACTICE"),Instant.now());
                if (current.get("pendingPracticeId") != null) throw ApiException.conflict("已有复习草稿，请先完成这次练习");
                data.put("deferredUntil",Instant.now().plus(1,ChronoUnit.DAYS).toString());
            }
            default -> throw ApiException.badRequest("不支持的复习操作");
        }
        store.save(doc,data); return progress(store.view(doc),store.list(user,"PRACTICE"),Instant.now());
    }

    @Transactional
    public Map<String,Object> start(AuthUser user,String id) {
        var doc = locked(user,id); var item = store.view(doc);
        if ("ARCHIVED".equals(item.get("status"))) throw ApiException.conflict("请先恢复这条复习");
        var state = progress(item,store.list(user,"PRACTICE"),Instant.now());
        if (state.get("pendingPracticeId") != null) return coach.practice(user,str(state,"pendingPracticeId"));
        var p = coach.start(user,new CoachController.StartReq("RECALL",null,null,null,str(item,"subjectId"),str(item,"sourceAttemptId"),str(item,"sourceKind")));
        var practice = store.owned(user,str(p,"id"),"PRACTICE"); var payload = store.read(practice);
        payload.put("reviewItemId",id); payload.put("reviewDueAt",state.get("dueAt")); store.save(practice,payload);
        return coach.practice(user,practice.getId());
    }

    private CoachDocument locked(AuthUser user,String id) {
        var doc = repo.lockById(id).orElseThrow(() -> ApiException.notFound("复习项不存在"));
        if (!user.id().equals(doc.getUserId())) throw ApiException.forbidden("无权访问这条复习");
        if (!"REVIEW_ITEM".equals(doc.getKind())) throw ApiException.notFound("复习项不存在");
        return doc;
    }

    /** FR-REV-02: derive schedule without mutating data on GET; duplicate HTTP reads cannot advance it. */
    static Map<String,Object> progress(Map<String,Object> item,List<Map<String,Object>> practices,Instant now) {
        var out = new LinkedHashMap<>(item);
        Instant due = Instant.parse(str(item,"addedAt")); int stage=0, count=0; String outcome="NOT_STARTED";
        var history = new ArrayList<Map<String,Object>>();
        var linked = practices.stream().filter(p -> Objects.equals(item.get("id"),p.get("reviewItemId")))
                .sorted(Comparator.comparing(p -> str(p,"createdAt"))).toList();
        for (var practice : linked) {
            if (rows(practice,"answers").isEmpty()) {
                if ("ACTIVE".equals(practice.get("status"))) out.put("pendingPracticeId",practice.get("id"));
                continue;
            }
            var answer=rows(practice,"answers").get(0); var feedback=obj(answer.get("feedback"));
            Instant answered=Instant.parse(str(answer,"answeredAt"));
            // FR-DEF-02: incomparable rubric versions never advance a review schedule.
            boolean model="MODEL".equals(feedback.get("source")) &&
                    (str(item,"rubricVersion").isBlank() || Objects.equals(item.get("rubricVersion"),feedback.get("rubricVersion")));
            boolean successful=model && num(answer.get("hintLevel"))==0;
            for(Object key:(List<?>)item.get("focusKeys")) {
                var dim=rows(feedback,"dimensions").stream().filter(d -> Objects.equals(key,d.get("key"))).findFirst().orElse(Map.of());
                successful &= dim.get("score") instanceof Number n && n.doubleValue()>=3 && !str(dim,"quote").isBlank() && str(answer,"text").contains(str(dim,"quote"));
            }
            Instant requiredAt=due;
            if (!str(practice,"reviewDueAt").isBlank() && Instant.parse(str(practice,"reviewDueAt")).isAfter(requiredAt)) requiredAt=Instant.parse(str(practice,"reviewDueAt"));
            boolean eligible=!Instant.parse(str(practice,"createdAt")).isBefore(requiredAt);
            outcome=!model ? "UNASSESSED" : num(answer.get("hintLevel"))>0 ? "ASSISTED" : successful ? "MET_FOCUS" : "KEEP_PRACTICING";
            if (eligible) {
                stage=successful ? Math.min(4,stage+1) : 0;
                due=answered.plus(stage==2?3:stage>=3?7:1,ChronoUnit.DAYS);
            }
            count++;
            history.add(Map.of("practiceId",practice.get("id"),"answeredAt",answered.toString(),"outcome",outcome,"advanced",eligible&&successful));
        }
        if (!str(item,"deferredUntil").isBlank()) {
            Instant deferred=Instant.parse(str(item,"deferredUntil")); if(deferred.isAfter(due)) due=deferred;
        }
        boolean mastered = stage >= 4;
        if (mastered && "ACTIVE".equals(out.get("status"))) {
            out.put("status", "MASTERED");
        }
        out.put("mastered", mastered);
        out.put("dueAt",due.toString()); out.put("due",!mastered && !due.isAfter(now)); out.put("stage",stage);
        out.put("reviewCount",count); out.put("lastOutcome",outcome); out.put("history",history);
        return out;
    }
}
