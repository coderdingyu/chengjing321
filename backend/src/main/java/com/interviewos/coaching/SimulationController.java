package com.interviewos.coaching;
import com.interviewos.common.ApiResponse;
import com.interviewos.identity.*;
import org.springframework.web.bind.annotation.*;

@RestController @RequestMapping("/api/v1/coach")
public class SimulationController {
    private final SimulationService service;private final CoachJobs jobs;
    public SimulationController(SimulationService service,CoachJobs jobs){this.service=service;this.jobs=jobs;}
    @GetMapping("/simulations") public Object list(@CurrentUser AuthUser u){return ApiResponse.ok(service.list(u));}
    @PostMapping("/simulations") public Object start(@CurrentUser AuthUser u,@RequestBody SimulationService.Setup r){return ApiResponse.ok(service.start(u,r));}
    @GetMapping("/simulations/{id}") public Object get(@CurrentUser AuthUser u,@PathVariable String id){return ApiResponse.ok(service.get(u,id));}
    @PostMapping("/simulations/{id}/{action:pause|resume|end}") public Object control(@CurrentUser AuthUser u,@PathVariable String id,@PathVariable String action){return ApiResponse.ok(service.control(u,id,action));}
    @PutMapping("/simulations/{id}/draft") public Object draft(@CurrentUser AuthUser u,@PathVariable String id,@RequestBody CoachController.DraftReq r){return ApiResponse.ok(service.draft(u,id,r));}
    @PostMapping("/simulations/{id}/answers") public Object answer(@CurrentUser AuthUser u,@PathVariable String id,@RequestBody CoachController.AnswerReq r){return ApiResponse.ok(jobs.submit(u,"SIMULATION",id,r));}
    @PostMapping("/practices/{id}/answer-jobs") public Object practiceAnswer(@CurrentUser AuthUser u,@PathVariable String id,@RequestBody CoachController.AnswerReq r){return ApiResponse.ok(jobs.submit(u,"PRACTICE",id,r));}
    @GetMapping("/jobs") public Object jobs(@CurrentUser AuthUser u,@RequestParam String subjectId){return ApiResponse.ok(jobs.list(u,subjectId));}
    @GetMapping("/jobs/{id}") public Object job(@CurrentUser AuthUser u,@PathVariable String id){return ApiResponse.ok(jobs.get(u,id));}
    @PostMapping("/jobs/{id}/retry") public Object retry(@CurrentUser AuthUser u,@PathVariable String id){return ApiResponse.ok(jobs.retry(u,id));}
    @GetMapping("/usage") public Object usage(@CurrentUser AuthUser u){return ApiResponse.ok(jobs.usage(u));}
}
