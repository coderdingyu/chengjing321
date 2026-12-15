package com.interviewos.identity;
import com.interviewos.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController @RequestMapping("/api/v1")
public class AccountController {
    private final AccountService service; public AccountController(AccountService service){this.service=service;}
    public record Name(@NotBlank @Size(max=80) String displayName){}
    public record Password(@NotBlank @Size(max=64) String currentPassword,@NotBlank @Size(min=8,max=64) String newPassword){}
    public record Email(@NotBlank @jakarta.validation.constraints.Email @Size(max=190) String email){}
    public record Link(@NotBlank @Size(max=100) String token,@NotBlank String purpose,@Size(max=64) String newPassword){}
    public record Erase(@NotBlank @Size(max=64) String currentPassword){}
    @GetMapping("/account") public Object profile(@CurrentUser AuthUser u){return ApiResponse.ok(service.profile(u));}
    @PutMapping("/account") public Object rename(@CurrentUser AuthUser u,@Valid @RequestBody Name r){return ApiResponse.ok(service.rename(u,r.displayName()));}
    @PostMapping("/account/password") public Object password(@CurrentUser AuthUser u,@Valid @RequestBody Password r){service.changePassword(u,r.currentPassword(),r.newPassword());return ApiResponse.ok(null);}
    @PostMapping("/account/logout-all") public Object logout(@CurrentUser AuthUser u){service.logoutAll(u);return ApiResponse.ok(null);}
    @PostMapping("/auth/forgot-password") public Object forgot(@Valid @RequestBody Email r){service.requestReset(r.email());return ApiResponse.ok(Map.of("message","如果邮箱已注册，将收到重设链接，请检查收件箱。"));}
    @PostMapping("/auth/account-action") public Object consume(@Valid @RequestBody Link r){service.consume(r.token(),r.purpose(),r.newPassword());return ApiResponse.ok(null);}
    @PostMapping("/account/verification") public Object verify(@CurrentUser AuthUser u){service.requestVerification(u);return ApiResponse.ok(null);}
    @GetMapping("/account/export") public Object export(@CurrentUser AuthUser u){return ApiResponse.ok(service.export(u));}
    @DeleteMapping("/account") public Object erase(@CurrentUser AuthUser u,@Valid @RequestBody Erase r){service.erase(u,r.currentPassword());return ApiResponse.ok(null);}
}
