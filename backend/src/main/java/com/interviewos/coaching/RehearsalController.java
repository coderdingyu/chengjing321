package com.interviewos.coaching;

import com.interviewos.common.ApiResponse;
import com.interviewos.identity.AuthUser;
import com.interviewos.identity.CurrentUser;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

/** FR-REV-01/02: all review records belong to the signed-in candidate. */
@RestController
@RequestMapping("/api/v1/coach/rehearsal")
public class RehearsalController {
    private final RehearsalService service;
    public RehearsalController(RehearsalService service) { this.service=service; }
    public record AddReq(String sourceKind,String subjectId,String attemptId) {}
    public record ActionReq(String action) {}
    @GetMapping public ApiResponse<Map<String,Object>> list(@CurrentUser AuthUser user) { return ApiResponse.ok(service.overview(user)); }
    @PostMapping public ApiResponse<Map<String,Object>> add(@CurrentUser AuthUser user,@RequestBody AddReq req) { return ApiResponse.ok(service.add(user,req)); }
    @PostMapping("/{id}/start") public ApiResponse<Map<String,Object>> start(@CurrentUser AuthUser user,@PathVariable String id) { return ApiResponse.ok(service.start(user,id)); }
    @PutMapping("/{id}") public ApiResponse<Map<String,Object>> control(@CurrentUser AuthUser user,@PathVariable String id,@RequestBody ActionReq req) { return ApiResponse.ok(service.control(user,id,req.action())); }
}
