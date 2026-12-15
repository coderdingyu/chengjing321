package com.interviewos.coaching;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.ModelContext;
import com.interviewos.common.ApiException;
import com.interviewos.identity.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import jakarta.annotation.PreDestroy;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;

/** FR-IMM-04: separate bounded lanes keep two-pass grading out of conversation latency. */
@Service
public class ImmersiveJobs {
    private final LiveInterviewService live;private final JdbcTemplate jdbc;private final ImmersiveService service;private final UserRepository users;private final ObjectMapper mapper;
    private final ExecutorService turns=Executors.newFixedThreadPool(4),grades=Executors.newFixedThreadPool(4);
    private final Semaphore turnSlots=new Semaphore(4),gradeSlots=new Semaphore(4);
    public ImmersiveJobs(JdbcTemplate jdbc,ImmersiveService service,UserRepository users,ObjectMapper mapper,LiveInterviewService live){this.live=live;this.jdbc=jdbc;this.service=service;this.users=users;this.mapper=mapper;}
    @Scheduled(fixedDelay=700) public void dispatch(){
        for(var j:jdbc.queryForList("SELECT * FROM immersive_jobs WHERE status='RUNNING' AND updated_at<?",Timestamp.from(Instant.now().minusSeconds(300))))fail(j,"处理被中断，发言已保留，可重新发送或重试复盘。");
        lane("TURN",turnSlots,turns,4);lane("LIVE_CLASSIFY",turnSlots,turns,4);lane("GRADE",gradeSlots,grades,4);
    }
    private void lane(String kind,Semaphore slots,ExecutorService executor,int count){for(var j:jdbc.queryForList("SELECT * FROM immersive_jobs WHERE kind=? AND status='QUEUED' ORDER BY created_at LIMIT "+count,kind)){
        if(!slots.tryAcquire())return;String id=(String)j.get("id");if(jdbc.update("UPDATE immersive_jobs SET status='RUNNING',updated_at=? WHERE id=? AND status='QUEUED'",Timestamp.from(Instant.now()),id)==0){slots.release();continue;}
        executor.submit(()->{try{run(j);}finally{slots.release();}});
    }}
    private AuthUser actor(Map<String,Object> j){var u=users.findById((String)j.get("user_id")).filter(User::isEnabled).orElseThrow(()->ApiException.unauthorized("账号已停用"));return new AuthUser(u.getId(),u.getEmail(),u.getDisplayName(),Set.copyOf(u.getRoles()));}
    private void run(Map<String,Object> j){try{var u=actor(j);ModelContext.as(u.id(),()->{try{
        if("TURN".equals(j.get("kind")))service.turn(u,(String)j.get("subject_id"),(String)j.get("id"),mapper.readValue((String)j.get("payload"),ImmersiveService.Turn.class));
        else if("LIVE_CLASSIFY".equals(j.get("kind")))live.classify(u,(String)j.get("subject_id"),mapper.readValue((String)j.get("payload"),new com.fasterxml.jackson.core.type.TypeReference<Map<String,Object>>(){}));
        else service.grade(u,(String)j.get("subject_id"),mapper.readTree((String)j.get("payload")).path("answerId").asText());return null;
    }catch(RuntimeException e){throw e;}catch(Exception e){throw new IllegalStateException(e);}});
        jdbc.update("UPDATE immersive_jobs SET status='COMPLETED',updated_at=? WHERE id=?",Timestamp.from(Instant.now()),j.get("id"));
    }catch(Exception e){fail(j,e instanceof ApiException?e.getMessage():"暂未完成，原始发言已保留，请重试。");}}
    private void fail(Map<String,Object> j,String error){try{if("LIVE_CLASSIFY".equals(j.get("kind")))live.failed(actor(j),(String)j.get("subject_id"),mapper.readTree((String)j.get("payload")).path("turnId").asText(),error);else service.failed(actor(j),(String)j.get("subject_id"),(String)j.get("kind"),(String)j.get("id"),(String)j.get("payload"),error);}catch(Exception ignored){}jdbc.update("UPDATE immersive_jobs SET status='FAILED',error=?,updated_at=? WHERE id=?",error.substring(0,Math.min(error.length(),490)),Timestamp.from(Instant.now()),j.get("id"));}
    @PreDestroy public void close(){turns.shutdownNow();grades.shutdownNow();}
}
