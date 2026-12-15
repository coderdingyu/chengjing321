package com.interviewos.security;

import com.interviewos.identity.AuthUser;
import com.interviewos.identity.User;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** FR-ID-01 / FR-ID-03 */
@Service
public class JwtService {
    private final SecretKey key;
    private final long expireHours;
    private final TokenBlacklistStore blacklist;
    private final com.interviewos.identity.UserRepository users;

    public JwtService(
            @Value("${interviewos.jwt.secret}") String secret,
            @Value("${interviewos.jwt.expire-hours}") long expireHours,
            TokenBlacklistStore blacklist, com.interviewos.identity.UserRepository users
    ) {
        this.key = Keys.hmacShaKeyFor(ensureLength(secret).getBytes(StandardCharsets.UTF_8));
        this.expireHours = expireHours;
        this.blacklist = blacklist;
        this.users = users;
    }

    public String issue(User user) {
        Instant now = Instant.now();
        Instant exp = now.plus(expireHours, ChronoUnit.HOURS);
        return Jwts.builder()
                .id(UUID.randomUUID().toString())
                .subject(user.getId())
                .claim("email", user.getEmail())
                .claim("name", user.getDisplayName())
                .claim("roles", user.getRoles())
                .claim("version", user.getAuthVersion())
                .issuedAt(Date.from(now))
                .expiration(Date.from(exp))
                .signWith(key)
                .compact();
    }

    public AuthUser parse(String token) {
        Claims claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
        if (blacklist.isRevoked(claims.getId())) {
            throw new IllegalArgumentException("revoked");
        }
        User current = users.findById(claims.getSubject()).orElseThrow(() -> new IllegalArgumentException("deleted"));
        Number version = claims.get("version", Number.class);
        if (!current.isEnabled() || current.getAuthVersion() != (version == null ? 0 : version.intValue())) throw new IllegalArgumentException("revoked");
        return new AuthUser(
                current.getId(), current.getEmail(), current.getDisplayName(), Set.copyOf(current.getRoles())
        );
    }

    public void revoke(String token) {
        Claims claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
        blacklist.revoke(claims.getId(), claims.getExpiration().toInstant());
    }

    private static String ensureLength(String secret) {
        if (secret.length() >= 32) {
            return secret;
        }
        return (secret + "0".repeat(32)).substring(0, 32);
    }
}
