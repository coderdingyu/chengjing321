package com.interviewos.coaching;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.common.ApiException;
import com.interviewos.identity.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Service;
import jakarta.annotation.PreDestroy;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

/** FR-SIM-03 / NFR-AI-05: durable, idempotent AI jobs, bounded workers and recoverable failures. */
@Service @EnableScheduling
public class CoachJobs {
    private final JdbcTemplate jdbc;private final ObjectMapper mapper;private final CoachStore store;
    private final CoachService coach;private final SimulationService simulations;private final UserRepository users;
    private final ExecutorService executor=Executors.newFixedThreadPool(4);private final Semaphore slots=new Semaphore(4);
    private final int dailyLimit;
    public CoachJobs(JdbcTemplate jdbc,ObjectMapper mapper,CoachStore store,CoachService coach,SimulationService simulations,UserRepository users,@Value("${interviewos.daily-ai-limit:100}") int dailyLimit){this.jdbc=jdbc;this.mapper=mapper;this.store=store;this.coach=coach;this.simulations=simulations;this.users=users;this.dailyLimit=dailyLimit;}
    public Map<String,Object> submit(AuthUser u,String kind,String subject,CoachController.AnswerReq req){
        if(req.requestId()==null||!req.requestId().matches("[A-Za-z0-9_-]{8,80}"))throw ApiException.badRequest("缺少有效的提交标识");
        if(req.text()==null||req.text().trim().length()<2||req.text().length()>16000)throw ApiException.badRequest("回答需为2至16000字");
        String payload=write(req);
        var existing=jdbc.queryForList("SELECT * FROM coach_jobs WHERE user_id=? AND request_key=?",u.id(),req.requestId());
        if(!existing.isEmpty()){var row=existing.get(0);if(!payload.equals(row.get("payload"))||!kind.equals(row.get("kind"))||!subject.equals(row.get("subject_id")))throw ApiException.conflict("提交标识已用于另一份回答");return get(u,String.valueOf(row.get("id")));}
        var state=store.read(store.owned(u,subject,kind));
        if(!"ACTIVE".equals(state.get("status"))||!Objects.equals(CoachStore.obj(state.get("question")).get("id"),req.questionId()))throw ApiException.conflict("面试状态或题目已变化，请刷新后继续");
        var active=jdbc.queryForObject("SELECT COUNT(*) FROM coach_jobs WHERE user_id=? AND subject_id=? AND status IN ('QUEUED','RUNNING')",Integer.class,u.id(),subject);
        if(active!=null&&active>0)throw ApiException.conflict("上一份回答正在处理，请等待结果");
        reserve(u);String id=UUID.randomUUID().toString();Timestamp now=Timestamp.from(Instant.now());
        try{jdbc.update("INSERT INTO coach_jobs(id,user_id,subject_id,kind,request_key,payload,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'QUEUED',?,?)",id,u.id(),subject,kind,req.requestId(),payload,now,now);}
        catch(DuplicateKeyException e){return submit(u,kind,subject,req);}
        return get(u,id);
    }
    public void reserve(AuthUser u){String day=LocalDate.now(ZoneOffset.UTC).toString();
        try{jdbc.update("INSERT INTO daily_usage(user_id,usage_day,units) VALUES(?,?,0)",u.id(),day);}catch(DuplicateKeyException ignored){}
        if(jdbc.update("UPDATE daily_usage SET units=units+1 WHERE user_id=? AND usage_day=? AND units<?",u.id(),day,dailyLimit)==0)throw new ApiException("DAILY_LIMIT","今日AI任务额度已用完，请明天继续练习。",HttpStatus.TOO_MANY_REQUESTS);
    }
    public Map<String,Object> usage(AuthUser u){var n=jdbc.queryForList("SELECT units FROM daily_usage WHERE user_id=? AND usage_day=?",u.id(),LocalDate.now(ZoneOffset.UTC).toString());return Map.of("used",n.isEmpty()?0:n.get(0).get("units"),"limit",dailyLimit,"resetZone","UTC");}
    public Map<String,Object> get(AuthUser u,String id){var rows=jdbc.queryForList("SELECT * FROM coach_jobs WHERE id=? AND user_id=?",id,u.id());if(rows.isEmpty())throw ApiException.notFound("任务不存在");return view(rows.get(0));}
    public List<Map<String,Object>> list(AuthUser u,String subject){return jdbc.queryForList("SELECT * FROM coach_jobs WHERE user_id=? AND subject_id=? ORDER BY created_at DESC LIMIT 10",u.id(),subject).stream().map(this::view).toList();}
    private Map<String,Object> view(Map<String,Object> r){var out=new LinkedHashMap<String,Object>();for(String k:List.of("id","status","error","created_at","updated_at"))out.put(k,r.get(k));out.put("subjectId",r.get("subject_id"));if(r.get("result")!=null)out.put("result",read(String.valueOf(r.get("result"))));return out;}
    public Map<String,Object> retry(AuthUser u,String id){var j=get(u,id);if(!"FAILED".equals(j.get("status")))return j;reserve(u);jdbc.update("UPDATE coach_jobs SET status='QUEUED',error=NULL,updated_at=? WHERE id=? AND user_id=? AND status='FAILED'",Timestamp.from(Instant.now()),id,u.id());return get(u,id);}
    @Scheduled(fixedDelay=1200) public void dispatch(){
        jdbc.update("UPDATE coach_jobs SET status='FAILED',error='处理被中断，可安全重试，已保存的回答不会重复计入。',updated_at=? WHERE status='RUNNING' AND updated_at<?",Timestamp.from(Instant.now()),Timestamp.from(Instant.now().minusSeconds(300)));
        for(var job:jdbc.queryForList("SELECT * FROM coach_jobs WHERE status='QUEUED' ORDER BY created_at LIMIT 4")){
            if(!slots.tryAcquire())return;String id=String.valueOf(job.get("id"));
            if(jdbc.update("UPDATE coach_jobs SET status='RUNNING',updated_at=? WHERE id=? AND status='QUEUED'",Timestamp.from(Instant.now()),id)==0){slots.release();continue;}
            executor.submit(()->{try{run(job);}finally{slots.release();}});
        }
    }
    private void run(Map<String,Object> job){String id=String.valueOf(job.get("id"));try{
        var user=users.findById(String.valueOf(job.get("user_id"))).filter(User::isEnabled).orElseThrow(()->ApiException.unauthorized("账号已停用"));
        var actor=new AuthUser(user.getId(),user.getEmail(),user.getDisplayName(),Set.copyOf(user.getRoles()));
        var req=mapper.readValue(String.valueOf(job.get("payload")),CoachController.AnswerReq.class);
        var result=com.interviewos.ai.ModelContext.as(actor.id(),()->"SIMULATION".equals(job.get("kind"))?simulations.answer(actor,String.valueOf(job.get("subject_id")),req):coach.answer(actor,String.valueOf(job.get("subject_id")),req));
        jdbc.update("UPDATE coach_jobs SET status='COMPLETED',result=?,updated_at=? WHERE id=?",write(result),Timestamp.from(Instant.now()),id);
    }catch(Exception e){String error=e instanceof ApiException?e.getMessage():"结果暂未完成，请重试；原始回答已保留。";jdbc.update("UPDATE coach_jobs SET status='FAILED',error=?,updated_at=? WHERE id=?",error.substring(0,Math.min(490,error.length())),Timestamp.from(Instant.now()),id);}}
    private String write(Object o){try{return mapper.writeValueAsString(o);}catch(Exception e){throw new IllegalStateException(e);}}
    private Object read(String s){try{return mapper.readValue(s,Object.class);}catch(Exception e){throw new IllegalStateException(e);}}
    @PreDestroy public void close(){executor.shutdownNow();}
}
