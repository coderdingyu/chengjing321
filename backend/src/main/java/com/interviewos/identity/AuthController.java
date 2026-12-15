package com.interviewos.identity;

import com.interviewos.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/v1")
public class AuthController {
    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    public record RegisterReq(@NotBlank @Email @Size(max=190) String email, @NotBlank @Size(min = 8, max=64) String password, @NotBlank @Size(max=80) String displayName, Set<String> roles) {}
    public record LoginReq(@NotBlank @Email @Size(max=190) String email, @NotBlank @Size(max=64) String password) {}

    @PostMapping("/auth/register")
    public ApiResponse<Map<String, Object>> register(@Valid @RequestBody RegisterReq req) {
        return ApiResponse.ok(authService.register(req.email(), req.password(), req.displayName(), req.roles()));
    }

    @PostMapping("/auth/login")
    public ApiResponse<Map<String, Object>> login(@Valid @RequestBody LoginReq req) {
        return ApiResponse.ok(authService.login(req.email(), req.password()));
    }

    @PostMapping("/auth/logout")
    public ApiResponse<Void> logout(Authentication authentication) {
        Object cred = authentication == null ? null : authentication.getCredentials();
        authService.logout(cred instanceof String token ? token : null);
        return ApiResponse.ok(null);
    }

    @GetMapping("/me")
    public ApiResponse<Map<String, Object>> me(@CurrentUser AuthUser user) {
        return ApiResponse.ok(authService.me(user));
    }
}
