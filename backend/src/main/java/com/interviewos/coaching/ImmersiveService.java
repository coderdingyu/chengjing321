package com.interviewos.coaching;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.*;
import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import static com.interviewos.coaching.CoachStore.*;

/** FR-IMM-01..05: durable conversation, bounded followups, recoverable turns and independent evidence reviews. */
@Service
public class ImmersiveService {
    private final CoachStore store;private final CoachRepository repo;private final InterviewDialoguePort dialogue;private final CoachAiPort ai;
    private final ModelGateway gateway;private final JdbcTemplate jdbc;private final ObjectMapper mapper;private final TransactionTemplate tx;private final com.interviewos.resume.ResumeService resumes;
    public ImmersiveService(CoachStore store,CoachRepository repo,InterviewDialoguePort dialogue,CoachAiPort ai,ModelGateway gateway,JdbcTemplate jdbc,ObjectMapper mapper,org.springframework.transaction.PlatformTransactionManager tm,com.interviewos.resume.ResumeService resumes){this.store=store;this.repo=repo;this.dialogue=dialogue;this.ai=ai;this.gateway=gateway;this.jdbc=jdbc;this.mapper=mapper;this.tx=new TransactionTemplate(tm);this.resumes=resumes;}
    public record Turn(String questionId,String text,String requestId,String intent,Map<String,Object> deliveryTelemetry,Boolean deliveryExempt){
        public Turn(String questionId,String text,String requestId,String intent){this(questionId,text,requestId,intent,null,null);}
    }
    public Map<String,Object> start(AuthUser u,SimulationService.Setup req){return tx.execute(t->{
        if(!gateway.dialogueConfigured())throw ApiException.badRequest("请先在模型设置中配置面试对话模型");
        var s=ScenarioCatalog.get(req.scenarioId());int minutes=req.minutes()==null?15:req.minutes();if(!Set.of(15,30,45).contains(minutes))throw ApiException.badRequest("请选择15、30或45分钟");
        String level=req.level()==null?"中级":req.level();if(!Set.of("校招 / 初级","中级","高级").contains(level))throw ApiException.badRequest("请选择支持的级别");
        if(req.focus()!=null&&req.focus().length()>500)throw ApiException.badRequest("关注点最多500字");
        var d=new LinkedHashMap<String,Object>();d.put("title",s.get("role")+" · 沉浸面试");d.put("role",s.get("role"));d.put("level",level);d.put("minutes",minutes);d.put("focus",Objects.toString(req.focus(),""));
        d.put("modelAtStart",gateway.status());
        if(req.planId()!=null&&!req.planId().isBlank()){var p=store.read(store.owned(u,req.planId(),"PLAN"));d.put("resume",p.get("resumeText"));d.put("jd",p.get("jd"));d.put("planId",req.planId());}
        if(req.resumeId()!=null&&!req.resumeId().isBlank()){d.put("resume",resumes.confirmedText(req.resumeId(),u.id()));d.put("resumeId",req.resumeId());}
        if(req.jd()!=null&&!req.jd().isBlank()){if(req.jd().length()>6000)throw ApiException.badRequest("岗位要求最多6000字");d.put("jd",req.jd().trim());}
        String resumeForGap=Objects.toString(d.get("resume"),""), jdForGap=Objects.toString(d.get("jd"),"");
        if(!resumeForGap.isBlank()||!jdForGap.isBlank()){d.put("gapAnalysis",com.interviewos.resume.ResumeJdMatcher.analyze(resumeForGap,jdForGap,str(s,"role"),7));}
        var priorWeaknesses=InterviewBlueprint.extractPriorWeaknesses(store.list(u,"IMMERSIVE"));
        if(!priorWeaknesses.isEmpty()){d.put("priorWeaknesses",priorWeaknesses);}
        var deck=new ArrayList<Map<String,Object>>();deck.add(stage("开场","请简单介绍自己，重点说说你与这个岗位最相关的经历。",""));deck.add(stage("项目深挖","请选一个你亲自参与的项目，谈谈你的职责、关键决策，以及如何验证结果。","没有工作经历也可以使用实习、课程或个人项目。"));
        for(var p:rows(s,"phases"))deck.add(stage(str(p,"title"),str(p,"question"),str(p,"material")));
        if(minutes>=30)deck.add(stage("协作","请讲一次意见不一致的经历，你如何处理，结果怎么样？",""));
        if(minutes==45)deck.add(stage("复盘","回看刚才的案例，你的方案在哪些条件下会失效？",""));
        deck.add(stage("反问","面试接近尾声，你有什么希望了解的？你可以提问，也可以说没有问题。","这是模拟面试，没有真实雇主信息；不承诺薪酬或录用。"));
        // FR-ROUND-01: existing rooms retain four-dimensional decks; explicit new mode selects v1 six dimensions.
        if(req.roundMode()!=null){String style=Objects.toString(req.style(),"natural"),persona=Objects.toString(req.interviewerId(),"auto");deck=new ArrayList<>(InterviewBlueprint.deck(s,req.roundMode(),persona,style,Objects.toString(d.get("resume"),"")));d.put("roundMode",req.roundMode());d.put("style",style);d.put("interviewerId",persona);d.put("rubricVersion",SixDimensionRubric.VERSION);d.put("title",s.get("role")+" · "+("ALL".equals(req.roundMode())?"三轮面试":"单轮练习"));}
        if(req.roundConfigs()!=null){
            if(req.roundMode()==null)throw ApiException.badRequest("分轮配置需要选择三轮或单轮模式");
            var configs=InterviewerProfiles.normalize(req.roundMode(),req.roundConfigs());d.put("roundConfigs",configs);
            for(var stage:deck)configs.stream().filter(c->num(c.get("round"))==num(stage.get("round"))).findFirst().ifPresent(c->stage.put("persona",c.get("roleId")));
        }
        d.put("deck",deck);d.put("index",0);d.put("followups",0);d.put("status","ACTIVE");d.put("turns",new ArrayList<>());d.put("answers",new ArrayList<>());d.put("draft","");d.put("elapsedSeconds",0);d.put("activeSince",Instant.now().toString());d.put("prompt",deck.get(0).get("prompt"));
        say(d,"你好，我是你的 AI "+(deck.get(0).containsKey("persona")?InterviewBlueprint.persona(str(deck.get(0),"persona")).get("name"):"面试官")+"。过程中你可以随时澄清问题。"+deck.get(0).get("prompt"),"OPENING");return view(store.create(u,"IMMERSIVE",d));
    });}
    private Map<String,Object> stage(String title,String prompt,String material){return Map.of("title",title,"prompt",prompt,"material",material);}
    private CoachDocument lock(AuthUser u,String id){var d=repo.lockById(id).orElseThrow(()->ApiException.notFound("面试不存在"));if(!u.id().equals(d.getUserId())||!"IMMERSIVE".equals(d.getKind()))throw ApiException.notFound("面试不存在");return d;}
    private void say(Map<String,Object> d,String text,String action){say(d,text,action,null);}
    private void say(Map<String,Object> d,String text,String action,Map<String,Object> rawCue){
        var profile=InterviewerProfiles.effective(d);
        var stage=rows(d,"deck").get(Math.min(num(d.get("index")),Math.max(0,rows(d,"deck").size()-1)));
        boolean hasQuote=!str(stage,"sourceQuote").isBlank();
        var cue=InterviewerCueResolver.resolve(text,action,str(profile,"style").isBlank()?str(d,"style"):str(profile,"style"),hasQuote,rawCue);
        var turn=new LinkedHashMap<String,Object>();turn.put("id",UUID.randomUUID().toString());turn.put("role","interviewer");turn.put("text",text);turn.put("action",action);turn.put("cue",cue);turn.put("at",Instant.now().toString());turn.put("interviewerProfile",profile);rows(d,"turns").add(turn);d.put("question",Map.of("id",turn.get("id"),"text",text,"cue",cue));d.put("interviewerCue",cue);
    }
    public Map<String,Object> get(AuthUser u,String id){return view(store.owned(u,id,"IMMERSIVE"));}
    public List<Map<String,Object>> list(AuthUser u){return store.list(u,"IMMERSIVE").stream().map(this::redact).toList();}
    private Map<String,Object> view(CoachDocument d){return redact(store.view(d));}
    private long elapsed(Map<String,Object> d){return num(d.get("elapsedSeconds"))+("ACTIVE".equals(d.get("status"))?Math.max(0,Duration.between(Instant.parse(str(d,"activeSince")),Instant.now()).toSeconds()):0);}
    private void freeze(Map<String,Object> d){d.put("elapsedSeconds",elapsed(d));d.put("activeSince",Instant.now().toString());}
    private Map<String,Object> redact(Map<String,Object> d){d.put("elapsedSecondsNow",elapsed(d));d.put("totalStages",rows(d,"deck").size());int index=num(d.get("index"));var deck=rows(d,"deck");d.put("stage",deck.get(Math.min(index,deck.size()-1)));d.put("interviewerProfile",InterviewerProfiles.effective(d));d.put("hasRoundConfigs",d.containsKey("roundConfigs"));d.put("report",InterviewReport.build(d));d.put("liveActive",LiveInterviewService.leased(d));d.remove("liveLease");d.remove("liveUntil");d.remove("deck");d.remove("resume");d.remove("jd");return d;}
    public Map<String,Object> updateInterviewer(AuthUser u,String id,int round,Map<String,Object> input){return tx.execute(t->{
        var doc=lock(u,id);var d=store.read(doc);int current=num(InterviewBlueprint.stage(d).get("round"));
        if(!d.containsKey("roundConfigs")||"COMPLETED".equals(d.get("status"))||round<current||!InterviewBlueprint.rounds(str(d,"roundMode")).contains(round))throw ApiException.conflict("只能修改本场当前或后续轮次的面试官");
        if(d.get("pendingJob")!=null||LiveInterviewService.leased(d)||round==current&&!"PAUSED".equals(d.get("status")))throw ApiException.conflict("请先暂停面试，等待当前发言结束后再修改");
        var config=InterviewerProfiles.validate(round,input);var configs=new ArrayList<>(rows(d,"roundConfigs"));configs.replaceAll(c->num(c.get("round"))==round?config:c);d.put("roundConfigs",configs);
        for(var stage:rows(d,"deck"))if(num(stage.get("round"))==round)stage.put("persona",config.get("roleId"));store.save(doc,d);return view(doc);
    });}
    private void valid(Map<String,Object> d,String q){if(!"ACTIVE".equals(d.get("status")))throw ApiException.conflict("请先恢复面试");if(!Objects.equals(q,obj(d.get("question")).get("id")))throw ApiException.conflict("面试官已接话，请刷新页面后继续");}
    public Map<String,Object> submit(AuthUser u,String id,Turn r,Runnable reserve){return tx.execute(t->{
        if(r.text()==null||r.text().trim().isEmpty()||r.text().length()>8000||r.requestId()==null||!r.requestId().matches("[A-Za-z0-9_-]{8,80}")||r.intent()==null||!Set.of("AUTO","ANSWER","CLARIFY","REPEAT","THINK").contains(r.intent()))throw ApiException.badRequest("请提交有效的发言（最多8000字）");
        var doc=lock(u,id);var d=store.read(doc);String payload=write(r);var existing=jdbc.queryForList("SELECT * FROM immersive_jobs WHERE user_id=? AND request_key=?",u.id(),r.requestId());
        if(!existing.isEmpty()){var e=existing.get(0);if(!id.equals(e.get("subject_id"))||!payload.equals(e.get("payload")))throw ApiException.conflict("提交标识已使用");return job(u,(String)e.get("id"));}
        valid(d,r.questionId());if(LiveInterviewService.leased(d))throw ApiException.conflict("请先关闭 Live 再发送文字发言");if(d.get("pendingJob")!=null)throw ApiException.conflict("面试官正在接话，请稍候");if(rows(d,"turns").size()>=120)throw ApiException.badRequest("本场对话已达到上限，请结束并复盘");
        if(d.containsKey("livePrompt")){d.put("prompt",d.remove("livePrompt"));}reserve.run();String job=insert(u,id,"TURN",r.requestId(),payload);d.remove("lastError");d.put("pendingJob",job);d.put("draft",r.text());store.save(doc,d);return job(u,job);
    });}
    private String insert(AuthUser u,String subject,String kind,String key,String payload){String id=UUID.randomUUID().toString();var now=Timestamp.from(Instant.now());jdbc.update("INSERT INTO immersive_jobs(id,user_id,subject_id,kind,request_key,payload,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'QUEUED',?,?)",id,u.id(),subject,kind,key,payload,now,now);return id;}
    public Map<String,Object> job(AuthUser u,String id){var r=jdbc.queryForList("SELECT id,status,error,subject_id AS subjectId,kind FROM immersive_jobs WHERE user_id=? AND id=?",u.id(),id);if(r.isEmpty())throw ApiException.notFound("任务不存在");return r.get(0);}
    public void turn(AuthUser u,String id,String jobId,Turn r){
        var before=store.read(store.owned(u,id,"IMMERSIVE"));
        if(rows(before,"turns").stream().anyMatch(x->r.requestId().equals(x.get("requestId"))))return;
        valid(before,r.questionId());var c=context(before);c.put("text",r.text());c.put("explicitIntent",r.intent());
        Map<String,Object> response;
        if("REPEAT".equals(r.intent()))response=Map.of("intent","REPEAT","decision","RESPOND","reply",str(before,"prompt"));
        else if("THINK".equals(r.intent()))response=Map.of("intent","THINK","decision","RESPOND","reply","当然，你可以再想一会儿。准备好了再继续。");
        else response=dialogue.respond(c);
        final var result=response;
        tx.executeWithoutResult(t->{var doc=lock(u,id);var d=store.read(doc);if(rows(d,"turns").stream().anyMatch(x->r.requestId().equals(x.get("requestId"))))return;valid(d,r.questionId());if(!jobId.equals(d.get("pendingJob")))throw ApiException.conflict("当前发言已取消");
            String intent="AUTO".equals(r.intent())?str(result,"intent"):r.intent();String reply=str(result,"reply");String decision=str(result,"decision");
            var candidate=new LinkedHashMap<String,Object>();candidate.put("id",UUID.randomUUID().toString());candidate.put("requestId",r.requestId());candidate.put("role","candidate");candidate.put("text",r.text().trim());candidate.put("intent",intent);candidate.put("interviewerProfile",InterviewerProfiles.effective(d));candidate.put("at",Instant.now().toString());rows(d,"turns").add(candidate);
            if("ANSWER".equals(intent)){
                var a=new LinkedHashMap<String,Object>();a.put("id",candidate.get("id"));a.put("question",d.get("prompt"));a.put("questionId",r.questionId());a.put("text",r.text().trim());a.put("material",context(d).get("currentMaterial"));a.put("answeredAt",Instant.now().toString());a.put("gradeStatus","QUEUED");a.put("feedback",Map.of());if(r.deliveryTelemetry()!=null&&!r.deliveryTelemetry().isEmpty())a.put("deliveryTelemetry",r.deliveryTelemetry());if(Boolean.TRUE.equals(r.deliveryExempt()))a.put("deliveryExempt",true);a.putAll(InterviewBlueprint.context(d));a.remove("previousRounds");rows(d,"answers").add(a);
                insert(u,id,"GRADE","grade-"+a.get("id"),write(Map.of("answerId",a.get("id"))));
                int maxFollowups="strict".equals(str(InterviewerProfiles.effective(d),"style"))?3:2;
                if(num(d.get("followups"))>=maxFollowups||!"FOLLOW_UP".equals(decision)){next(d);decision="NEXT";reply=(num(d.get("index"))>=rows(d,"deck").size()?"谢谢，今天的面试就到这里。复盘会在后台整理，你可以先回看对话。":reply+" "+d.get("prompt"));}
                else {d.put("followups",num(d.get("followups"))+1);d.put("prompt",reply);}
            }else {decision=intent;if("REPEAT".equals(intent))reply=str(d,"prompt");if("HELP".equals(intent))reply="这轮先按你的判断独立作答吧，我会在结束后给出复盘。";}
            freeze(d);d.remove("pendingJob");d.put("draft","");say(d,reply,decision,result);store.save(doc,d);
        });
    }
    private void next(Map<String,Object> d){d.remove("livePrompt");int next=num(d.get("index"))+1;d.put("index",next);d.put("followups",0);if(next>=rows(d,"deck").size()){freeze(d);d.put("status","COMPLETED");d.put("endedAt",Instant.now().toString());}else {var stage=rows(d,"deck").get(next);String prompt=str(stage,"prompt");int round=num(stage.get("round"));var prior=rows(d,"answers").stream().filter(a->num(a.get("round"))>0&&num(a.get("round"))<round).toList();if(!prior.isEmpty()&&num(rows(d,"deck").get(next-1).get("round"))!=round){String quote=str(prior.get(prior.size()-1),"text");if(quote.length()>100)quote=quote.substring(0,100);prompt="上一轮你提到「"+quote+"」。"+prompt;}d.put("prompt",prompt);}}
    private Map<String,Object> context(Map<String,Object> d){var c=new LinkedHashMap<String,Object>();for(String k:List.of("role","level","focus","resume","jd","followups","rubricVersion"))if(d.containsKey(k))c.put(k,d.get(k));c.put("question",d.get("prompt"));c.put("target",d.get("role"));c.put("currentMaterial",rows(d,"deck").get(Math.min(num(d.get("index")),rows(d,"deck").size()-1)).get("material"));var turns=rows(d,"turns");c.put("history",turns.subList(Math.max(0,turns.size()-12),turns.size()));c.putAll(InterviewBlueprint.context(d));return c;}
    public void grade(AuthUser u,String id,String answerId){var d=store.read(store.owned(u,id,"IMMERSIVE"));var a=rows(d,"answers").stream().filter(x->answerId.equals(x.get("id"))).findFirst().orElseThrow();if("COMPLETED".equals(a.get("gradeStatus")))return;
        var context=new LinkedHashMap<String,Object>();
        context.put("question",Map.of("text",a.get("question")));
        context.put("material",a.get("material"));
        context.put("target",d.get("role"));
        context.put("level",d.get("level"));
        if(d.containsKey("rubricVersion"))context.put("rubricVersion",d.get("rubricVersion"));
        if(a.get("round")!=null)context.put("round",a.get("round"));
        if(a.get("interviewer")!=null)context.put("interviewer",a.get("interviewer"));
        if(a.get("sourceQuote")!=null&&!String.valueOf(a.get("sourceQuote")).isBlank())context.put("sourceQuote",a.get("sourceQuote"));
        String focus=str(d,"focus");if(!focus.isBlank())context.put("focus",focus);
        String style=str(d,"style");if(!style.isBlank())context.put("style",style);
        String jd=str(d,"jd");if(!jd.isBlank())context.put("jd",jd.length()>2500?jd.substring(0,2500):jd);
        String resume=str(d,"resume");if(!resume.isBlank())context.put("resumeBackground",resume.length()>3500?resume.substring(0,3500):resume);
        // Include up to 6 recent dialogue turns leading up to this answer so follow-ups are not graded out of context.
        var allTurns=rows(d,"turns");
        int turnIdx=-1;for(int i=0;i<allTurns.size();i++)if(answerId.equals(allTurns.get(i).get("id"))){turnIdx=i;break;}
        if(turnIdx>0){var prior=allTurns.subList(Math.max(0,turnIdx-6),turnIdx).stream().map(t->Map.<String,Object>of("role",Objects.toString(t.get("role"),""),"text",clip(str(t,"text"),400))).toList();context.put("history",prior);}
        int answerRound=num(a.get("round"));
        if(answerRound>1){var priorRounds=rows(d,"answers").stream().filter(x->num(x.get("round"))>0&&num(x.get("round"))<answerRound).map(x->Map.<String,Object>of("round",x.get("round"),"question",clip(str(x,"question"),160),"answer",clip(str(x,"text"),260))).toList();if(!priorRounds.isEmpty())context.put("previousRounds",priorRounds);}
        context.put("mode","LIVE".equals(a.get("source"))?"IMMERSIVE_LIVE":"IMMERSIVE");
        var telemetry=obj(a.get("deliveryTelemetry"));
        boolean exempt=Boolean.TRUE.equals(a.get("deliveryExempt"));
        var baseline=DeliveryRubric.extractBaseline(rows(d,"answers"),answerId);
        var preDelivery=DeliveryRubric.evaluate(str(a,"text"),telemetry,baseline,null,exempt);
        if("ASSESSED".equals(preDelivery.get("status")))context.put("deliveryContext",Map.of("label",preDelivery.get("label"),"score",preDelivery.get("score"),"evidence",preDelivery.get("evidence")));
        var rawFeedback=ai.review(context,str(a,"text"));
        if(!"MODEL".equals(rawFeedback.get("source")))throw ApiException.badRequest("评分模型未连接，请配置后重试复盘");
        var feedback=new LinkedHashMap<>(rawFeedback);
        Double contentPct=DeliveryRubric.estimateContentPercent(feedback);
        feedback.put("delivery",DeliveryRubric.evaluate(str(a,"text"),telemetry,baseline,contentPct,exempt));
        tx.executeWithoutResult(t->{var doc=lock(u,id);var fresh=store.read(doc);var answer=rows(fresh,"answers").stream().filter(x->answerId.equals(x.get("id"))).findFirst().orElseThrow();answer.put("feedback",feedback);answer.put("gradeStatus","COMPLETED");answer.remove("gradeError");store.save(doc,fresh);});
    }
    private static String clip(String s,int max){return s.length()<=max?s:s.substring(0,max);}
    public void failed(AuthUser u,String id,String kind,String job,String payload,String error){tx.executeWithoutResult(t->{var doc=lock(u,id);var d=store.read(doc);if("TURN".equals(kind)&&job.equals(d.get("pendingJob"))){d.remove("pendingJob");d.put("lastError",error);}if("GRADE".equals(kind)){String aid=Objects.toString(read(payload).get("answerId"),"");rows(d,"answers").stream().filter(a->aid.equals(a.get("id"))).forEach(a->{if(!"COMPLETED".equals(a.get("gradeStatus"))){a.put("gradeStatus","FAILED");a.put("gradeError",error);}});}store.save(doc,d);});}
    public Map<String,Object> control(AuthUser u,String id,String action){return tx.execute(t->{var doc=lock(u,id);var d=store.read(doc);if("COMPLETED".equals(d.get("status")))return view(doc);if(d.get("pendingJob")!=null)throw ApiException.conflict("面试官正在接话，请稍候");
        if("next".equals(action)&&LiveInterviewService.leased(d))throw ApiException.conflict("请先关闭 Live 再进入下一环节");
        // FR-DEF-01: reject before any state mutation; saving a draft never authorizes discarding it.
        if("next".equals(action)&&!str(d,"draft").isBlank())throw ApiException.conflict("还有未提交的草稿，请先提交回答或清空草稿，再进入下一环节");
        d.remove("liveLease");d.remove("liveUntil");freeze(d);switch(action){case "pause" -> d.put("status","PAUSED");case "resume" -> d.put("status","ACTIVE");case "end" -> {d.put("status","COMPLETED");d.put("endedAt",Instant.now().toString());}case "next" -> {if(!"ACTIVE".equals(d.get("status")))throw ApiException.conflict("请先恢复面试");next(d);d.put("draft","");say(d,"COMPLETED".equals(d.get("status"))?"谢谢，今天的面试结束了。":str(d,"prompt"),"NEXT");}default -> throw ApiException.badRequest("操作无效");}store.save(doc,d);return view(doc);});}
    public void draft(AuthUser u,String id,CoachController.DraftReq r){tx.executeWithoutResult(t->{var doc=lock(u,id);var d=store.read(doc);valid(d,r.questionId());if(LiveInterviewService.leased(d))throw ApiException.conflict("请先关闭 Live 再发送文字发言");if(d.get("pendingJob")!=null)return;if(r.text()==null||r.text().length()>8000)throw ApiException.badRequest("草稿最多8000字");d.put("draft",r.text());store.save(doc,d);});}
    public Map<String,Object> retryGrades(AuthUser u,String id,Runnable reserve){return tx.execute(t->{var doc=lock(u,id);var d=store.read(doc);boolean any=false;for(var turn:rows(d,"turns"))if("FAILED".equals(turn.get("classification"))){if(!any){reserve.run();any=true;}turn.put("classification","QUEUED");turn.remove("classificationError");jdbc.update("UPDATE immersive_jobs SET status='QUEUED',error=NULL,updated_at=? WHERE user_id=? AND request_key=? AND status='FAILED'",Timestamp.from(Instant.now()),u.id(),"live-"+turn.get("id"));}for(var a:rows(d,"answers"))if("FAILED".equals(a.get("gradeStatus"))){if(!any){reserve.run();any=true;}a.put("gradeStatus","QUEUED");a.remove("gradeError");jdbc.update("UPDATE immersive_jobs SET status='QUEUED',error=NULL,updated_at=? WHERE user_id=? AND request_key=? AND status='FAILED'",Timestamp.from(Instant.now()),u.id(),"grade-"+a.get("id"));}store.save(doc,d);return view(doc);});}
    private String write(Object o){try{return mapper.writeValueAsString(o);}catch(Exception e){throw new IllegalStateException(e);}}
    private Map<String,Object> read(String s){try{return mapper.readValue(s,new com.fasterxml.jackson.core.type.TypeReference<Map<String,Object>>(){});}catch(Exception e){throw new IllegalStateException(e);}}
}
