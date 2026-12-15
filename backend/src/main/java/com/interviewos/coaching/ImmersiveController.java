package com.interviewos.coaching;
import com.interviewos.common.ApiResponse;
import com.interviewos.identity.*;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import java.util.Map;

/** FR-IMM-01: owned rooms, explicit controls and durable asynchronous turns. */
@RestController @RequestMapping("/api/v1/immersive")
public class ImmersiveController {
    private final com.interviewos.ai.LiveVoicePort live;private final ImmersiveService service;private final CoachJobs quota;private final VoicePreviewService preview;private final ImmersiveSpeechService speech;
    public ImmersiveController(ImmersiveService service,CoachJobs quota,com.interviewos.ai.LiveVoicePort live,VoicePreviewService preview,ImmersiveSpeechService speech){this.live=live;this.service=service;this.quota=quota;this.preview=preview;this.speech=speech;}
    @GetMapping("/live/status") public ApiResponse<?> liveStatus(){return ApiResponse.ok(live.status());}
    @PostMapping("/live/preview") public ApiResponse<?> preview(@CurrentUser AuthUser u,@RequestBody VoicePreviewService.Input r){return ApiResponse.ok(preview.preview(u,r));}
    @PostMapping("/{id}/speak") public ApiResponse<?> speak(@CurrentUser AuthUser u,@PathVariable String id,@RequestBody(required=false) ImmersiveSpeechService.SpeakReq r){return ApiResponse.ok(speech.speak(u,id,r));}
    @PostMapping(value="/{id}/speak-stream",produces="application/x-ndjson")
    public ResponseEntity<StreamingResponseBody> speakStream(@CurrentUser AuthUser u,@PathVariable String id,@RequestBody(required=false) ImmersiveSpeechService.SpeakReq r){
        StreamingResponseBody body=out->speech.streamSpeak(u,id,r,out);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/x-ndjson;charset=UTF-8")).body(body);
    }
    @GetMapping public ApiResponse<?> list(@CurrentUser AuthUser u){return ApiResponse.ok(service.list(u));}
    @GetMapping("/catalog") public ApiResponse<?> catalog(){return ApiResponse.ok(InterviewBlueprint.catalog());}
    @GetMapping("/{id}/report") public ApiResponse<?> report(@CurrentUser AuthUser u,@PathVariable String id){return ApiResponse.ok(service.get(u,id).get("report"));}
    @PostMapping public ApiResponse<?> start(@CurrentUser AuthUser u,@RequestBody SimulationService.Setup r){return ApiResponse.ok(service.start(u,r));}
    @GetMapping("/{id}") public ApiResponse<?> get(@CurrentUser AuthUser u,@PathVariable String id){return ApiResponse.ok(service.get(u,id));}
    @PostMapping("/{id}/turns") public ApiResponse<?> turn(@CurrentUser AuthUser u,@PathVariable String id,@RequestBody ImmersiveService.Turn r){return ApiResponse.ok(service.submit(u,id,r,()->quota.reserve(u)));}
    @GetMapping("/jobs/{id}") public ApiResponse<?> job(@CurrentUser AuthUser u,@PathVariable String id){return ApiResponse.ok(service.job(u,id));}
    @PutMapping("/{id}/draft") public ApiResponse<?> draft(@CurrentUser AuthUser u,@PathVariable String id,@RequestBody CoachController.DraftReq r){service.draft(u,id,r);return ApiResponse.ok(Map.of("saved",true));}
    @PutMapping("/{id}/rounds/{round}/interviewer") public ApiResponse<?> interviewer(@CurrentUser AuthUser u,@PathVariable String id,@PathVariable int round,@RequestBody Map<String,Object> r){return ApiResponse.ok(service.updateInterviewer(u,id,round,r));}
    @PostMapping("/{id}/review-retry") public ApiResponse<?> review(@CurrentUser AuthUser u,@PathVariable String id){return ApiResponse.ok(service.retryGrades(u,id,()->quota.reserve(u)));}
    @PostMapping("/{id}/{action:pause|resume|end|next}") public ApiResponse<?> control(@CurrentUser AuthUser u,@PathVariable String id,@PathVariable String action){return ApiResponse.ok(service.control(u,id,action));}
}
