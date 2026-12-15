package com.interviewos.resume;

import com.interviewos.common.ApiResponse;
import com.interviewos.identity.AuthUser;
import com.interviewos.identity.CurrentUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/resumes")
public class ResumeController {
    private final ResumeService resumes;

    public ResumeController(ResumeService resumes) {
        this.resumes = resumes;
    }

    @PostMapping
    public ApiResponse<Map<String, Object>> upload(@CurrentUser AuthUser user, @RequestParam("file") MultipartFile file) {
        return ApiResponse.ok(resumes.view(resumes.upload(user, file)));
    }

    @GetMapping
    public ApiResponse<List<Map<String, Object>>> mine(@CurrentUser AuthUser user) {
        return ApiResponse.ok(resumes.mine(user.id()).stream().map(resumes::view).toList());
    }

    @GetMapping("/{id}")
    public ApiResponse<Map<String, Object>> one(@CurrentUser AuthUser user, @PathVariable String id) {
        return ApiResponse.ok(resumes.view(resumes.getOwned(id, user.id())));
    }

    @PutMapping("/{id}")
    public ApiResponse<Map<String, Object>> update(@CurrentUser AuthUser user, @PathVariable String id, @RequestBody Map<String, String> body) {
        return ApiResponse.ok(resumes.view(resumes.updateProfile(id, user.id(), body.getOrDefault("profileJson", "{}"))));
    }

    @PostMapping("/{id}/confirm")
    public ApiResponse<?> confirm(@CurrentUser AuthUser user,@PathVariable String id,@RequestBody Map<String,String> body){return ApiResponse.ok(resumes.view(resumes.confirm(id,user.id(),body.get("text"))));}
}
