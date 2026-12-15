package com.interviewos.coaching;
import com.interviewos.ai.CoachAiPort;
import com.interviewos.ai.ModelGateway;
import com.interviewos.ai.ScoreRubric;
import com.interviewos.common.*;
import com.interviewos.identity.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.time.Instant;
import java.util.*;
import static com.interviewos.coaching.CoachStore.*;

/** FR-CAL-02: retain the original model assessment and the user's evidence-linked disagreement. */
@RestController @RequestMapping("/api/v1/coach/calibration")
public class CalibrationController {
    private final CoachStore store;
    private final CoachAiPort ai;
    private final ModelGateway gateway;
    public CalibrationController(CoachStore store, CoachAiPort ai, ModelGateway gateway){this.store=store;this.ai=ai;this.gateway=gateway;}
    public record Dispute(@NotBlank String subjectId,@NotBlank String kind,@NotBlank String attemptId,@NotBlank @Size(min=5,max=2000) String reason){}
    @GetMapping public Object rubric(){var catalog=new LinkedHashMap<>(ScoreRubric.catalog());catalog.put("six",Map.of("version",com.interviewos.ai.SixDimensionRubric.VERSION,"labels",com.interviewos.ai.SixDimensionRubric.LABELS,"instructions",com.interviewos.ai.SixDimensionRubric.instructions()));catalog.put("delivery",com.interviewos.ai.DeliveryRubric.catalog());return ApiResponse.ok(catalog);}
    @GetMapping("/disputes") public Object list(@CurrentUser AuthUser u){return ApiResponse.ok(store.list(u,"DISPUTE"));}
    @PostMapping("/disputes") @Transactional public Object dispute(@CurrentUser AuthUser u,@Valid @RequestBody Dispute r){
        if(!Set.of("PRACTICE","SIMULATION","IMMERSIVE").contains(r.kind()))throw ApiException.badRequest("未知记录类型");
        var subject=store.read(store.owned(u,r.subjectId(),r.kind()));var attempt=rows(subject,"answers").stream().filter(a->r.attemptId().equals(a.get("id"))).findFirst().orElseThrow(()->ApiException.notFound("回答不存在"));
        var d=new LinkedHashMap<String,Object>();d.put("subjectId",r.subjectId());d.put("attemptId",r.attemptId());d.put("kind",r.kind());d.put("reason",r.reason());d.put("originalFeedback",attempt.get("feedback"));d.put("answer",attempt.get("text"));d.put("question",attempt.get("question"));d.put("status","RECORDED");d.put("message","异议已保留，原评分未覆盖；点击「触发 AI 二次复核」可结合你的说明重新核对原话证据。");return ApiResponse.ok(store.view(store.create(u,"DISPUTE",d)));
    }
    @PostMapping("/disputes/{id}/reevaluate") @Transactional public Object reevaluate(@CurrentUser AuthUser u,@PathVariable String id){
        var doc=store.owned(u,id,"DISPUTE");
        var d=store.read(doc);
        if(!gateway.configured())throw ApiException.conflict("当前处于离线模式，请先在模型设置中配置评分模型后再触发 AI 二次复核");
        var orig=obj(d.get("originalFeedback"));
        var context=new LinkedHashMap<String,Object>();
        context.put("question",Map.of("text",str(d,"question")));
        context.put("mode","DISPUTE_RECHECK");
        String rubric=str(orig,"rubricVersion");
        if(!rubric.isBlank())context.put("rubricVersion",rubric);
        context.put("originalFeedback",orig);
        context.put("candidateDisputeReason",str(d,"reason"));
        context.put("recheckInstruction","候选人对原评分提出了明确异议（candidateDisputeReason）。请重新逐句核对候选人原话（answer），若原评分存在误读原话或漏看证据请如实修正；若异议不成立也请在各维度 reason 中结合原话给出客观解释。不得脱离原话编造证据。");
        var recheck=ai.review(context,str(d,"answer"));
        if(!"MODEL".equals(recheck.get("source")))throw ApiException.conflict("评分模型暂不可用，原评分与异议已完整保留");
        d.put("reevaluation",recheck);
        d.put("status","REEVALUATED");
        d.put("reevaluatedAt",Instant.now().toString());
        d.put("message","已完成带异议说明的 AI 二次证据复核；原评分与复核结论并列保留供对照。");
        store.save(doc,d);
        return ApiResponse.ok(store.view(doc));
    }
}
