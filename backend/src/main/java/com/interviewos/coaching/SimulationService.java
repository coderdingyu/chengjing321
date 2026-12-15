package com.interviewos.coaching;

import com.interviewos.ai.CoachAiPort;
import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;
import static com.interviewos.coaching.CoachStore.*;

/** FR-SIM-01..04: opening, project, scenario, collaboration, candidate questions and evidence report. */
@Service
public class SimulationService {
    private final CoachStore store; private final CoachAiPort ai;
    public SimulationService(CoachStore store,CoachAiPort ai){this.store=store;this.ai=ai;}
    public record Setup(String scenarioId,String planId,String level,Integer minutes,String focus,String roundMode,String interviewerId,String style,String resumeId,String jd,List<Map<String,Object>> roundConfigs){
        public Setup(String scenarioId,String planId,String level,Integer minutes,String focus){this(scenarioId,planId,level,minutes,focus,null,null,null,null,null,null);}
        public Setup(String scenarioId,String planId,String level,Integer minutes,String focus,String roundMode,String interviewerId,String style,String resumeId,String jd){this(scenarioId,planId,level,minutes,focus,roundMode,interviewerId,style,resumeId,jd,null);}
    }
    @Transactional public Map<String,Object> start(AuthUser u,Setup req){
        var scenario=ScenarioCatalog.get(req.scenarioId());
        String level=req.level()==null?"中级":req.level();
        if(!Set.of("校招 / 初级","中级","高级").contains(level))throw ApiException.badRequest("请选择支持的面试级别");
        int minutes=req.minutes()==null?30:req.minutes();if(!Set.of(15,30,45).contains(minutes))throw ApiException.badRequest("请选择15、30或45分钟");
        String focus=req.focus()==null?"":req.focus().trim();if(focus.length()>500)throw ApiException.badRequest("关注点最多500字");
        var data=new LinkedHashMap<String,Object>();data.put("title",scenario.get("role")+" · 完整模拟");data.put("role",scenario.get("role"));data.put("level",level);data.put("minutes",minutes);data.put("focus",focus);data.put("scenarioId",req.scenarioId());
        data.put("caseVersion",scenario.getOrDefault("version","2026.09-v1")); data.put("scenarioSnapshot",scenario);
        if(req.planId()!=null&&!req.planId().isBlank()){var p=store.read(store.owned(u,req.planId(),"PLAN"));data.put("planId",req.planId());data.put("resumeText",p.get("resumeText"));data.put("jd",p.get("jd"));}
        var deck=new ArrayList<Map<String,Object>>();
        deck.add(stage("OPENING","开场","请用一到两分钟介绍自己，以及你与这个岗位最相关的一段经历。",""));
        deck.add(stage("PROJECT","项目深挖","选择一个你亲自参与的项目，讲清当时的目标、你的职责与最关键的一次决策。","以真实经历为准；没有工作经历时可以使用课程、实习或个人项目。"));
        if(minutes>=30)deck.add(stage("FOLLOW_UP","证据追问","你刚才提到的决策，具体依据是什么？有哪些仍然无法确认的地方？",""));
        for(var phase:rows(scenario,"phases"))deck.add(stage("CASE",str(phase,"title"),str(phase,"question"),str(phase,"material")));
        if(minutes>=30)deck.add(stage("COLLABORATION","协作与取舍","讲一次你与他人意见不同的经历。你具体如何沟通，后来如何判断这次处理是否有效？",""));
        if(minutes==45){deck.add(stage("REFLECTION","边界与复盘","回看今天的案例，你的方案在什么条件下会失效？请给出验证与回退办法。",""));deck.add(stage("GROWTH","成长动机","未来三个月你最想补齐哪项岗位能力？请说明行动计划和验证方式。",""));}
        deck.add(stage("REVERSE","候选人提问","现在轮到你提问。你希望向面试官了解岗位、团队或工作方式的哪些信息？","这是模拟练习，不代表真实公司的招聘情况。教练会反馈提问质量，不会编造雇主承诺。"));
        data.put("deck",deck);data.put("index",0);data.put("answers",new ArrayList<>());data.put("draft","");data.put("status","ACTIVE");data.put("activeSince",Instant.now().toString());data.put("elapsedSeconds",0);data.put("question",question(deck.get(0),str(deck.get(0),"prompt")));
        return publicView(store.create(u,"SIMULATION",data));
    }
    private Map<String,Object> stage(String kind,String title,String prompt,String material){return Map.of("kind",kind,"title",title,"prompt",prompt,"material",material);}
    private Map<String,Object> question(Map<String,Object> s,String text){return Map.of("id",UUID.randomUUID().toString(),"text",text,"kind",s.get("kind"),"title",s.get("title"),"material",s.get("material"));}
    @Transactional(readOnly=true) public Map<String,Object> get(AuthUser u,String id){return publicView(store.owned(u,id,"SIMULATION"));}
    @Transactional(readOnly=true) public List<Map<String,Object>> list(AuthUser u){return store.list(u,"SIMULATION").stream().map(this::redact).toList();}
    private Map<String,Object> publicView(CoachDocument d){return redact(store.view(d));}
    private Map<String,Object> redact(Map<String,Object> data){
        data.put("timeline",rows(data,"deck").stream().map(s->Map.of("kind",s.get("kind"),"title",s.get("title"))).toList());
        data.put("totalQuestions",rows(data,"deck").size());data.put("elapsedSecondsNow",elapsed(data));
        data.remove("deck");data.remove("scenarioSnapshot");data.remove("resumeText");return data;
    }
    private long elapsed(Map<String,Object> data){long seconds=num(data.get("elapsedSeconds"));if("ACTIVE".equals(data.get("status")))seconds+=Math.max(0,Duration.between(Instant.parse(str(data,"activeSince")),Instant.now()).getSeconds());return seconds;}
    private void freeze(Map<String,Object> data){data.put("elapsedSeconds",elapsed(data));data.put("activeSince",Instant.now().toString());}
    @Transactional public Map<String,Object> control(AuthUser u,String id,String action){
        var doc=store.owned(u,id,"SIMULATION");var data=store.read(doc);String state=str(data,"status");
        if("COMPLETED".equals(state))return publicView(doc);
        if("pause".equals(action)&&"ACTIVE".equals(state)){freeze(data);data.put("status","PAUSED");}
        else if("resume".equals(action)&&"PAUSED".equals(state)){data.put("activeSince",Instant.now().toString());data.put("status","ACTIVE");}
        else if("end".equals(action)){freeze(data);data.put("status","COMPLETED");data.put("endedAt",Instant.now());data.put("endedEarly",true);data.put("report",report(data));}
        else throw ApiException.conflict("当前状态不支持此操作");
        store.save(doc,data);return publicView(doc);
    }
    @Transactional public Map<String,Object> draft(AuthUser u,String id,CoachController.DraftReq req){
        var doc=store.owned(u,id,"SIMULATION");var d=store.read(doc);checkQuestion(d,req.questionId(),false);
        if(req.text()==null||req.text().length()>16000)throw ApiException.badRequest("草稿最多16000字");d.put("draft",req.text());store.save(doc,d);return publicView(doc);
    }
    public void checkQuestion(Map<String,Object> d,String questionId,boolean active){
        if("COMPLETED".equals(d.get("status"))||(active&&!"ACTIVE".equals(d.get("status"))))throw ApiException.conflict("请先恢复面试，或查看已完成的报告");
        if(!Objects.equals(questionId,obj(d.get("question")).get("id")))throw ApiException.conflict("题目已更新，请刷新后继续");
    }
    @Transactional public Map<String,Object> answer(AuthUser u,String id,CoachController.AnswerReq req){
        var doc=store.owned(u,id,"SIMULATION");var data=store.read(doc);var answers=rows(data,"answers");
        var duplicate=answers.stream().filter(a->Objects.equals(a.get("requestId"),req.requestId())).findFirst();
        if(duplicate.isPresent()){if(!Objects.equals(duplicate.get().get("text"),req.text().trim()))throw ApiException.conflict("重复提交的回答不一致");return publicView(doc);}
        checkQuestion(data,req.questionId(),true);
        if(req.text()==null||req.text().trim().length()<2||req.text().length()>16000)throw ApiException.badRequest("回答需为2至16000字");
        Map<String,Object> current=obj(data.get("question"));var context=context(data);String text=req.text().trim();
        freeze(data);
        var feedback=ai.review(context,text);
        // Model waiting time is not candidate speaking/thinking time.
        data.put("activeSince",Instant.now().toString());
        var turn=new LinkedHashMap<String,Object>();turn.put("id",UUID.randomUUID().toString());turn.put("requestId",req.requestId());turn.put("questionId",req.questionId());turn.put("question",current.get("text"));turn.put("kind",current.get("kind"));turn.put("stageTitle",current.get("title"));turn.put("material",current.get("material"));turn.put("text",text);turn.put("feedback",feedback);turn.put("answeredAt",Instant.now().toString());turn.put("durationSeconds",Math.max(0,Math.min(7200,req.durationSeconds()==null?0:req.durationSeconds())));
        answers.add(turn);data.put("answers",answers);data.put("draft","");int index=num(data.get("index"))+1;var deck=rows(data,"deck");data.put("index",index);
        if(index>=deck.size()){freeze(data);data.put("status","COMPLETED");data.put("endedAt",Instant.now());data.put("report",report(data));}
        else {var stage=deck.get(index);String prompt=str(stage,"prompt");if("FOLLOW_UP".equals(stage.get("kind")))prompt=str(feedback,"nextQuestion");data.put("question",question(stage,prompt));}
        store.save(doc,data);return publicView(doc);
    }
    private Map<String,Object> context(Map<String,Object> d){var c=new LinkedHashMap<String,Object>();for(String key:List.of("role","level","focus","question","jd","resumeText"))if(d.containsKey(key))c.put(key,d.get(key));c.put("mode","SIMULATION");c.put("target",d.get("role"));c.put("material",obj(d.get("question")).get("material"));c.put("history",rows(d,"answers").stream().skip(Math.max(0,rows(d,"answers").size()-3)).map(a->Map.of("question",a.get("question"),"answer",a.get("text"))).toList());return c;}
    public static Map<String,Object> report(Map<String,Object> d){
        var answers=rows(d,"answers");var dimensions=new ArrayList<Map<String,Object>>();
        for(String key:com.interviewos.ai.CoachAiAdapter.KEYS){var evidence=new ArrayList<Map<String,Object>>();double sum=0;int count=0;for(var a:answers)for(var dim:rows(obj(a.get("feedback")),"dimensions"))if(key.equals(dim.get("key"))&&dim.get("score") instanceof Number n){sum+=n.doubleValue();count++;evidence.add(Map.of("attemptId",a.get("id"),"question",a.get("question"),"quote",dim.get("quote"),"score",n));}
            var item=new LinkedHashMap<String,Object>();item.put("key",key);item.put("label",com.interviewos.ai.CoachAiAdapter.LABELS.get(com.interviewos.ai.CoachAiAdapter.KEYS.indexOf(key)));item.put("score",count==0?null:Math.round(sum/count*10)/10.0);item.put("coverage",count);item.put("evidence",evidence);dimensions.add(item);}
        var gaps=answers.stream().flatMap(a->((List<?>)obj(a.get("feedback")).getOrDefault("gaps",List.of())).stream()).map(String::valueOf).distinct().limit(5).toList();
        var result=new LinkedHashMap<String,Object>();result.put("dimensions",dimensions);result.put("answered",answers.size());result.put("planned",rows(d,"deck").size());result.put("gaps",gaps);result.put("rubricVersion",com.interviewos.ai.CoachAiAdapter.RUBRIC);result.put("note","各维度按已覆盖回答汇总；未覆盖不计零分。练习结果不代表录用概率，不与其他岗位或级别横向排名。");
        result.put("nextSteps",gaps.stream().limit(3).map(g->Map.of("task",g,"verify","用一个新情境独立作答，补充行动依据和验证标准")).toList());return result;
    }
}
