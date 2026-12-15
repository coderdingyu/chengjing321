package com.interviewos.security;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Instant;

@Component
public class TokenBlacklistStore {
    private final JdbcTemplate jdbc;

    public TokenBlacklistStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void revoke(String jti, Instant expiresAt) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM token_blacklist WHERE jti=?", Integer.class, jti);
        if (n != null && n > 0) {
            jdbc.update("UPDATE token_blacklist SET expires_at=? WHERE jti=?", Timestamp.from(expiresAt), jti);
        } else {
            jdbc.update("INSERT INTO token_blacklist(jti, expires_at) VALUES (?,?)", jti, Timestamp.from(expiresAt));
        }
    }

    public boolean isRevoked(String jti) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM token_blacklist WHERE jti=?", Integer.class, jti);
        return n != null && n > 0;
    }
}
