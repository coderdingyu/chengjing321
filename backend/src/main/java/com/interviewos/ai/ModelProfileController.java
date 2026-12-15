package com.interviewos.ai;
import com.interviewos.common.ApiResponse;
import com.interviewos.identity.*;
import org.springframework.web.bind.annotation.*;
import java.util.*;
/** FR-MODEL-01: keys are write-only; tests and discovery stay on the backend. */
@RestController @RequestMapping("/api/v1/models")
public class ModelProfileController {
    private final ModelProfiles profiles;private final ModelGateway gateway;
    public ModelProfileController(ModelProfiles profiles,ModelGateway gateway){this.profiles=profiles;this.gateway=gateway;}
    @GetMapping public ApiResponse<?> list(@CurrentUser AuthUser u){return ApiResponse.ok(profiles.list(u));}
    @PostMapping("/catalog") public ApiResponse<?> discover(@CurrentUser AuthUser u,@RequestBody ModelProfiles.Input r){
        if(r.apiKey()==null||r.apiKey().isBlank()||r.apiKey().length()>4096||r.apiKey().chars().anyMatch(c->c<33||c>126))throw com.interviewos.common.ApiException.badRequest("请填写有效的 API Key");
        return ApiResponse.ok(profiles.discover(new ModelProfiles.Connection(r.provider(),profiles.validateUrl(r.baseUrl()),r.apiKey(),"","json")));
    }
    @PostMapping public ApiResponse<?> create(@CurrentUser AuthUser u,@RequestBody ModelProfiles.Input r){return ApiResponse.ok(profiles.save(u,null,r));}
    @PutMapping("/{id}") public ApiResponse<?> update(@CurrentUser AuthUser u,@PathVariable String id,@RequestBody ModelProfiles.Input r){return ApiResponse.ok(profiles.save(u,id,r));}
    @DeleteMapping("/{id}") public ApiResponse<?> delete(@CurrentUser AuthUser u,@PathVariable String id){profiles.delete(u,id);return ApiResponse.ok(Map.of("deleted",true));}
    @PostMapping("/{id}/check") public ApiResponse<?> check(@CurrentUser AuthUser u,@PathVariable String id){var c=profiles.connection(u.id(),id);if(c.model.contains("realtime")||c.provider.equals("qwen-live"))throw com.interviewos.common.ApiException.badRequest("实时语音模型请分配给 Live 后，在面试页连接验证");return ApiResponse.ok(ModelContext.using(c,gateway::check));}
    @GetMapping("/{id}/catalog") public ApiResponse<?> catalog(@CurrentUser AuthUser u,@PathVariable String id){return ApiResponse.ok(profiles.models(u,id));}
    public record Route(String profileId){}
    @PutMapping("/routes/{purpose}") public ApiResponse<?> route(@CurrentUser AuthUser u,@PathVariable String purpose,@RequestBody Route r){profiles.route(u,purpose,r.profileId());return ApiResponse.ok(profiles.list(u));}
}
