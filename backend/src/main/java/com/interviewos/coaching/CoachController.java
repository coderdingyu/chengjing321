package com.interviewos.coaching;

import com.interviewos.ai.ModelGateway;
import com.interviewos.common.ApiResponse;
import com.interviewos.identity.AuthUser;
import com.interviewos.identity.CurrentUser;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/coach")
public class CoachController {
    private final CoachService coach;
    private final ModelGateway gateway;
    private final TrainingHistoryService history;
    private final DemoSeedService demoSeed;
    public CoachController(CoachService coach, ModelGateway gateway, TrainingHistoryService history, DemoSeedService demoSeed) { this.coach = coach; this.gateway = gateway; this.history=history; this.demoSeed = demoSeed; }
    public record PlanReq(String resumeId, String resumeText, String target, String jd) {}
    public record GapReq(String resumeId, String resumeText, String target, String jd, Integer daysUntilInterview) {}
    public record StartReq(String mode, String planId, String nodeId, String scenarioId, String sourcePracticeId, String sourceAttemptId, String sourceKind) {
        public StartReq(String mode, String planId, String nodeId, String scenarioId, String sourcePracticeId, String sourceAttemptId) {
            this(mode, planId, nodeId, scenarioId, sourcePracticeId, sourceAttemptId, "PRACTICE");
        }
    }
    public record AnswerReq(String questionId, String text, String requestId, Integer durationSeconds) {}
    public record HintReq(String questionId, String requestId) {}
    public record DraftReq(String questionId, String text) {}
    public record StoryReq(String practiceId, String attemptId, String sourceKind) {
        public StoryReq(String practiceId, String attemptId) { this(practiceId, attemptId, "PRACTICE"); }
    }
    public record ManualStoryReq(String title, String content, String requestId) {}
    public record EditStoryReq(String title, String content, boolean confirmed) {}
    public record OutlineReq(String length) {}
    @GetMapping("/dashboard") public ApiResponse<Map<String, Object>> dashboard(@CurrentUser AuthUser user) { return ApiResponse.ok(coach.dashboard(user)); }
    @PostMapping("/demo-seed") public ApiResponse<Map<String, Object>> demoSeed(@CurrentUser AuthUser user) { return ApiResponse.ok(demoSeed.seed(user)); }
    @GetMapping("/history") public ApiResponse<?> history(@CurrentUser AuthUser user,
            @RequestParam(defaultValue="0") int page, @RequestParam(defaultValue="20") int size,
            @RequestParam(required=false) String kind, @RequestParam(required=false) String status, @RequestParam(required=false) String q) {
        return ApiResponse.ok(history.history(user,page,size,kind,status,q));
    }
    @GetMapping("/statistics") public ApiResponse<?> statistics(@CurrentUser AuthUser user) { return ApiResponse.ok(history.statistics(user)); }
    @GetMapping("/ai/status") public ApiResponse<Map<String, Object>> aiStatus() { return ApiResponse.ok(gateway.status()); }
    @PostMapping("/ai/check") public ApiResponse<Map<String, Object>> aiCheck(@RequestParam(defaultValue="grading") String purpose) { return ApiResponse.ok(gateway.check(purpose)); }
    @PostMapping("/plans") public ApiResponse<Map<String, Object>> plan(@CurrentUser AuthUser user, @RequestBody PlanReq req) { return ApiResponse.ok(coach.plan(user, req.resumeId(), req.resumeText(), req.target(), req.jd())); }
    @PostMapping("/gap-analysis") public ApiResponse<Map<String, Object>> gapAnalysis(@CurrentUser AuthUser user, @RequestBody GapReq req) { return ApiResponse.ok(coach.gapAnalysis(user, req.resumeId(), req.resumeText(), req.target(), req.jd(), req.daysUntilInterview())); }
    @PostMapping("/practices") public ApiResponse<Map<String, Object>> start(@CurrentUser AuthUser user, @RequestBody StartReq req) { return ApiResponse.ok(coach.start(user, req)); }
    @GetMapping("/practices/{id}") public ApiResponse<Map<String, Object>> one(@CurrentUser AuthUser user, @PathVariable String id) { return ApiResponse.ok(coach.practice(user, id)); }
    @PostMapping("/practices/{id}/answers") public ApiResponse<Map<String, Object>> answer(@CurrentUser AuthUser user, @PathVariable String id, @RequestBody AnswerReq req) { return ApiResponse.ok(coach.answer(user, id, req)); }
    @PostMapping("/practices/{id}/hints") public ApiResponse<Map<String, Object>> hint(@CurrentUser AuthUser user, @PathVariable String id, @RequestBody HintReq req) { return ApiResponse.ok(coach.hint(user, id, req)); }
    @PutMapping("/practices/{id}/draft") public ApiResponse<Map<String, Object>> draft(@CurrentUser AuthUser user, @PathVariable String id, @RequestBody DraftReq req) { return ApiResponse.ok(coach.draft(user, id, req)); }
    @PostMapping("/practices/{id}/end") public ApiResponse<Map<String, Object>> end(@CurrentUser AuthUser user, @PathVariable String id) { return ApiResponse.ok(coach.end(user, id)); }
    @PostMapping("/stories") public ApiResponse<Map<String, Object>> story(@CurrentUser AuthUser user, @RequestBody StoryReq req) { return ApiResponse.ok(coach.saveStory(user, req)); }
    @PostMapping("/stories/manual") public ApiResponse<Map<String, Object>> manualStory(@CurrentUser AuthUser user, @RequestBody ManualStoryReq req) { return ApiResponse.ok(coach.manualStory(user, req)); }
    @PutMapping("/stories/{id}") public ApiResponse<Map<String, Object>> edit(@CurrentUser AuthUser user, @PathVariable String id, @RequestBody EditStoryReq req) { return ApiResponse.ok(coach.editStory(user, id, req)); }
    @PostMapping("/stories/{id}/outlines") public ApiResponse<Map<String, Object>> outline(@CurrentUser AuthUser user, @PathVariable String id, @RequestBody OutlineReq req) { return ApiResponse.ok(coach.outline(user, id, req.length())); }
    @DeleteMapping("/stories/{id}") public ApiResponse<Map<String, Object>> delete(@CurrentUser AuthUser user, @PathVariable String id) { coach.deleteStory(user, id); return ApiResponse.ok(Map.of("deleted", true)); }
}
