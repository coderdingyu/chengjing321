package com.interviewos.identity;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.common.ApiException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

/** FR-ACC-01..04: profile, credential revocation, one-time links, owned data export/erasure. */
@Service
public class AccountService {
    private final UserRepository users; private final PasswordEncoder encoder; private final JdbcTemplate jdbc;
    private final AccountMail mail; private final ObjectMapper mapper;
    public AccountService(UserRepository users, PasswordEncoder encoder, JdbcTemplate jdbc, AccountMail mail,
                          ObjectMapper mapper) {
        this.users=users; this.encoder=encoder; this.jdbc=jdbc; this.mail=mail; this.mapper=mapper;
    }
    public User owned(AuthUser actor) { return users.findById(actor.id()).filter(User::isEnabled).orElseThrow(() -> ApiException.unauthorized("账号已停用")); }
    public Map<String,Object> profile(AuthUser actor) {
        User u=owned(actor); return Map.of("id",u.getId(),"email",u.getEmail(),"displayName",u.getDisplayName(),"emailVerified",u.isEmailVerified(),"mailConfigured",mail.configured(),"createdAt",u.getCreatedAt());
    }
    @Transactional public Map<String,Object> rename(AuthUser actor, String name) {
        User u=owned(actor); u.setDisplayName(name.trim()); users.save(u); return profile(actor);
    }
    private void password(User u,String password) { if (!encoder.matches(password,u.getPasswordHash())) throw ApiException.badRequest("当前密码不正确"); }
    @Transactional public void changePassword(AuthUser actor,String current,String next) {
        PasswordRules.validate(next);
        User u=owned(actor); password(u,current); u.setPasswordHash(encoder.encode(next)); revoke(u);
    }
    @Transactional public void logoutAll(AuthUser actor) { revoke(owned(actor)); }
    private void revoke(User u) { u.setAuthVersion(u.getAuthVersion()+1); users.save(u); jdbc.update("DELETE FROM account_tokens WHERE user_id=?",u.getId()); }
    @Transactional public void requestReset(String email) {
        mail.requireConfigured();
        users.findByEmail(email.trim().toLowerCase(Locale.ROOT)).filter(User::isEnabled).ifPresent(u -> issue(u,"RESET"));
    }
    @Transactional public void requestVerification(AuthUser actor) { User u=owned(actor); if(!u.isEmailVerified()) issue(u,"VERIFY"); }
    private void issue(User u,String purpose) {
        mail.requireConfigured();
        Integer count=jdbc.queryForObject("SELECT COUNT(*) FROM account_tokens WHERE user_id=? AND purpose=? AND created_at>?",Integer.class,u.getId(),purpose,Timestamp.from(Instant.now().minusSeconds(60)));
        if(count!=null&&count>0) return;
        byte[] random=new byte[32]; new SecureRandom().nextBytes(random); String token=Base64.getUrlEncoder().withoutPadding().encodeToString(random);
        jdbc.update("DELETE FROM account_tokens WHERE user_id=? AND purpose=?",u.getId(),purpose);
        jdbc.update("INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at,created_at) VALUES(?,?,?,?,?)",hash(token),u.getId(),purpose,Timestamp.from(Instant.now().plusSeconds(1800)),Timestamp.from(Instant.now()));
        mail.send(u.getEmail(),purpose,token);
    }
    @Transactional public void consume(String token,String purpose,String nextPassword) {
        if(!Set.of("RESET","VERIFY").contains(purpose)) throw ApiException.badRequest("链接类型错误");
        var matches=jdbc.queryForList("SELECT user_id FROM account_tokens WHERE token_hash=? AND purpose=? AND expires_at>? FOR UPDATE",hash(token),purpose,Timestamp.from(Instant.now()));
        if(matches.isEmpty()) throw ApiException.badRequest("链接已失效或已使用，请重新申请");
        User u=users.findById(String.valueOf(matches.get(0).get("user_id"))).filter(User::isEnabled).orElseThrow(()->ApiException.badRequest("链接已失效"));
        if(purpose.equals("RESET")) {
            PasswordRules.validate(nextPassword);
            u.setPasswordHash(encoder.encode(nextPassword)); revoke(u);
        } else {u.setEmailVerified(true); users.save(u); jdbc.update("DELETE FROM account_tokens WHERE token_hash=?",hash(token));}
    }
    public static String hash(String text) {
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}catch(Exception e){throw new IllegalStateException(e);}
    }
    @Transactional(readOnly=true) public Map<String,Object> export(AuthUser actor) {
        var result=new LinkedHashMap<String,Object>(); result.put("profile",profile(actor)); result.put("exportedAt",Instant.now());
        result.put("training",jdbc.queryForList("SELECT id,kind,payload,created_at,updated_at FROM coach_documents WHERE user_id=?",actor.id()));
        result.put("resumes",jdbc.queryForList("SELECT id,filename,raw_text,created_at FROM resumes WHERE user_id=?",actor.id()));
        result.put("consents",jdbc.queryForList("SELECT * FROM consent_records WHERE user_id=?",actor.id())); return result;
    }
    @Transactional public void erase(AuthUser actor,String current) {
        User u=owned(actor); password(u,current);
        var ids=jdbc.queryForList("SELECT id FROM interviews WHERE candidate_id=?",String.class,u.getId());
        for(String id:ids) {
            jdbc.update("DELETE FROM evidence_refs WHERE score_item_id IN (SELECT id FROM score_items WHERE ledger_id IN (SELECT id FROM score_ledgers WHERE interview_id=?))",id);
            jdbc.update("DELETE FROM score_items WHERE ledger_id IN (SELECT id FROM score_ledgers WHERE interview_id=?)",id);
            for(String table:List.of("score_ledgers","share_links","shortlist_items","session_events","answer_turns","questions")) jdbc.update("DELETE FROM "+table+" WHERE interview_id=?",id);
            jdbc.update("DELETE FROM interviews WHERE id=?",id);
        }
        jdbc.update("DELETE FROM model_routes WHERE user_id=?",u.getId());
        jdbc.update("DELETE FROM model_connection_checks WHERE user_id=?",u.getId());
        jdbc.update("DELETE FROM model_profiles WHERE user_id=?",u.getId());
        jdbc.update("DELETE FROM immersive_jobs WHERE user_id=?",u.getId());
        jdbc.update("DELETE FROM coach_jobs WHERE user_id=?",u.getId());
        jdbc.update("DELETE FROM coach_documents WHERE user_id=?",u.getId());
        jdbc.update("DELETE FROM resumes WHERE user_id=?",u.getId()); jdbc.update("DELETE FROM consent_records WHERE user_id=?",u.getId());
        jdbc.update("DELETE FROM daily_usage WHERE user_id=?",u.getId());
        jdbc.update("UPDATE audit_logs SET actor_id=NULL,detail_json=NULL WHERE actor_id=?",u.getId());
        u.setEnabled(false); u.setEmail("deleted-"+u.getId()+"@invalid.local");u.setDisplayName("已注销");u.setPasswordHash(encoder.encode(UUID.randomUUID().toString()));u.setEmailVerified(false); revoke(u);
    }
}
