package com.interviewos.ai;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;

/** FR-DEF-04: recent check evidence, isolated by owner, purpose and complete configuration. */
@Component
public class ModelConnectionChecks {
    private static final Duration VALID_FOR = Duration.ofMinutes(10);
    private final JdbcTemplate jdbc;
    public ModelConnectionChecks(JdbcTemplate jdbc) { this.jdbc=jdbc; }

    public Map<String,Object> status(String user, String purpose, ModelProfiles.Connection c, boolean configured) {
        var result = new LinkedHashMap<String,Object>();
        result.put("state",configured ? "NOT_CHECKED" : "NOT_CONFIGURED");
        result.put("checkedAt",null); result.put("expiresAt",null); result.put("errorCode",null);
        result.put("scope","TEXT_JSON_CONNECTION");
        if (!configured || user == null) return result;
        var rows = jdbc.queryForList("SELECT state,error_code,checked_at FROM model_connection_checks WHERE user_id=? AND purpose=? AND fingerprint=?",user,purpose,fingerprint(c));
        if (!rows.isEmpty()) {
            var row=rows.get(0); Instant checked=((Timestamp)row.get("checked_at")).toInstant(), expires=checked.plus(VALID_FOR);
            result.put("state",expires.isAfter(Instant.now()) ? row.get("state") : "EXPIRED");
            result.put("checkedAt",checked); result.put("expiresAt",expires); result.put("errorCode",row.get("error_code"));
        }
        return result;
    }

    @Transactional
    public void record(String user, String purpose, ModelProfiles.Connection c, boolean ok, String code) {
        if (user == null) return;
        // Serializes concurrent checks for one account; portable across H2 and MySQL.
        Boolean enabled=jdbc.queryForObject("SELECT enabled FROM users WHERE id=? FOR UPDATE",Boolean.class,user);
        if (!Boolean.TRUE.equals(enabled)) return; // A late network response must not recreate erased account data.
        String fingerprint=fingerprint(c);
        jdbc.update("DELETE FROM model_connection_checks WHERE user_id=? AND purpose=? AND fingerprint=?",user,purpose,fingerprint);
        jdbc.update("INSERT INTO model_connection_checks(user_id,purpose,fingerprint,state,error_code,checked_at) VALUES(?,?,?,?,?,?)",user,purpose,fingerprint,ok?"AVAILABLE":"UNAVAILABLE",Objects.toString(code,""),Timestamp.from(Instant.now()));
        jdbc.update("DELETE FROM model_connection_checks WHERE user_id=? AND checked_at<?",user,Timestamp.from(Instant.now().minus(Duration.ofDays(7))));
    }

    private static String fingerprint(ModelProfiles.Connection c) {
        try {
            var digest=MessageDigest.getInstance("SHA-256");
            for (String value : List.of(c.provider,c.baseUrl,c.key,c.model,c.format)) {
                byte[] bytes=value.getBytes(StandardCharsets.UTF_8);
                digest.update(java.nio.ByteBuffer.allocate(4).putInt(bytes.length).array()); digest.update(bytes);
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
}
