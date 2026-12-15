package com.interviewos.identity;

import com.interviewos.audit.AuditService;
import com.interviewos.common.ApiException;
import com.interviewos.common.Ids;
import com.interviewos.security.JwtService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Map;
import java.util.Set;

/** FR-ID-01 / FR-ID-02 / FR-ID-03 */
@Service
public class AuthService {
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final JwtService jwtService;
    private final AuditService audit;

    public AuthService(UserRepository users, PasswordEncoder encoder, JwtService jwtService, AuditService audit) {
        this.users = users;
        this.encoder = encoder;
        this.jwtService = jwtService;
        this.audit = audit;
    }

    @Transactional
    public Map<String, Object> register(String email, String password, String displayName, Set<String> roles) {
        PasswordRules.validate(password);
        email = email.trim().toLowerCase(java.util.Locale.ROOT);
        if (users.existsByEmail(email)) {
            throw ApiException.conflict("邮箱已注册");
        }
        // FR-ACC-01: public registration never grants roles supplied by a client.
        roles = Set.of("CANDIDATE");
        User user = new User();
        user.setId(Ids.newId());
        user.setEmail(email.toLowerCase());
        user.setPasswordHash(encoder.encode(password));
        user.setDisplayName(displayName);
        user.setCreatedAt(Instant.now());
        user.setRoles(roles);
        users.save(user);
        audit.record(user.getId(), "USER_REGISTER", "user", user.getId(), Map.of("roles", roles));
        return tokenPayload(user);
    }

    public Map<String, Object> login(String email, String password) {
        User user = users.findByEmail(email.trim().toLowerCase(java.util.Locale.ROOT)).orElseThrow(() -> ApiException.unauthorized("邮箱或密码错误"));
        if (!user.isEnabled() || !encoder.matches(password, user.getPasswordHash())) {
            throw ApiException.unauthorized("邮箱或密码错误");
        }
        return tokenPayload(user);
    }

    public void logout(String token) {
        if (token != null && !token.isBlank()) {
            jwtService.revoke(token);
        }
    }

    public Map<String, Object> me(AuthUser user) {
        return Map.of("id", user.id(), "email", user.email(), "displayName", user.displayName(), "roles", user.roles());
    }

    private Map<String, Object> tokenPayload(User user) {
        return Map.of(
                "token", jwtService.issue(user),
                "user", Map.of("id", user.getId(), "email", user.getEmail(), "displayName", user.getDisplayName(), "roles", user.getRoles())
        );
    }
}
