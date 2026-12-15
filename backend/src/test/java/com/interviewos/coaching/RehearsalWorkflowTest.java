package com.interviewos.coaching;

import com.fasterxml.jackson.databind.*;
import com.interviewos.ai.*;
import com.interviewos.identity.AuthUser;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:rehearsal;MODE=MYSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","interviewos.llm.provider=mock","interviewos.llm.api-key="})
@AutoConfigureMockMvc
class RehearsalWorkflowTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired SimulationService simulations;
    @MockitoBean CoachAiPort ai;
    String token;
    AuthUser actor;

    @BeforeEach void setup() throws Exception {
        register();
        doAnswer(i -> review(i.getArgument(1),1)).when(ai).review(anyMap(),anyString());
        when(ai.hint(anyMap(),anyInt())).thenReturn("先说清个人承担的具体行动，不要编造经历。");
        when(ai.question(anyMap(),anyString())).thenReturn("换到新的业务情境，你会如何验证个人的判断？");
    }
    void register() throws Exception {
        token=null;
        String email=UUID.randomUUID()+"@test.dev";
        var auth=json(post("/api/v1/auth/register"),Map.of("email",email,"password","TestPass123!","displayName","复习测试"),200);
        token=auth.path("token").asText(); actor=new AuthUser(auth.path("user").path("id").asText(),email,"复习测试",Set.of("CANDIDATE"));
    }
    JsonNode json(MockHttpServletRequestBuilder req,Object body,int code) throws Exception {
        if(token!=null)req.header("Authorization","Bearer "+token);
        if(body!=null)req.contentType("application/json").content(mapper.writeValueAsString(body));
        return mapper.readTree(mvc.perform(req).andExpect(status().is(code)).andReturn().getResponse().getContentAsString()).path("data");
    }
    Map<String,Object> review(String text,int score) {
        var dimensions=CoachAiAdapter.KEYS.stream().map(k -> Map.of("key",k,"score",score,"quote",text,"reason","原话提供了本维度的证据。")).toList();
        return CoachAiAdapter.validateReview(Map.of("summary","请进一步说明判断依据。","dimensions",dimensions,"gaps",List.of("个人贡献与判断依据需要展开"),"nextAction","补充个人行动、取舍依据与验证办法。","nextQuestion","如何验证这个判断？"),text);
    }
    JsonNode practice() throws Exception {
        return json(post("/api/v1/coach/practices"),Map.of("mode","SCENARIO","scenarioId","backend-incident"),200);
    }
    JsonNode answer(JsonNode practice,String text) throws Exception {
        return json(post("/api/v1/coach/practices/"+practice.path("id").asText()+"/answers"),Map.of("questionId",practice.path("question").path("id").asText(),"text",text,"requestId",UUID.randomUUID().toString()),200);
    }
    Map<String,Object> addBody(JsonNode p,String kind,int index) {
        return Map.of("sourceKind",kind,"subjectId",p.path("id").asText(),"attemptId",p.path("answers").get(index).path("id").asText());
    }
    JsonNode source() throws Exception { return answer(practice(),"我准备排查连接池等待，但还没有实际验证，不能确定问题来源。"); }
    JsonNode add(JsonNode p) throws Exception { return json(post("/api/v1/coach/rehearsal"),addBody(p,"PRACTICE",0),200); }
    JsonNode startReview(JsonNode item) throws Exception { return json(post("/api/v1/coach/rehearsal/"+item.path("id").asText()+"/start"),null,200); }

    @Test void FR_REV_01_addIsIdempotentAndOwnerScoped() throws Exception {
        var p=source(); var item=add(p);
        assertEquals(item.path("id"),add(p).path("id"));
        var page=json(get("/api/v1/coach/rehearsal"),null,200);
        assertEquals(1,page.path("items").size()); assertEquals(1,page.path("dueCount").asInt()); assertEquals(0,page.path("suggestions").size());
        register();
        json(post("/api/v1/coach/rehearsal"),addBody(p,"PRACTICE",0),403);
        json(post("/api/v1/coach/rehearsal/"+item.path("id").asText()+"/start"),null,403);
        json(put("/api/v1/coach/rehearsal/"+item.path("id").asText()),Map.of("action","archive"),403);
        assertEquals(0,json(get("/api/v1/coach/rehearsal"),null,200).path("items").size());
    }

    @Test void FR_REV_02_pendingPracticeResumesAndOriginalIsHiddenUntilSubmission() throws Exception {
        var item=add(source()); var p=startReview(item); String path="/api/v1/coach/practices/"+p.path("id").asText();
        assertEquals("RECALL",p.path("mode").asText()); assertFalse(p.has("original")); assertFalse(p.has("contextHistory"));
        json(put(path+"/draft"),Map.of("questionId",p.path("question").path("id").asText(),"text","账号保存的复习草稿"),200);
        var resumed=startReview(item); assertEquals(p.path("id"),resumed.path("id")); assertEquals("账号保存的复习草稿",resumed.path("draft").asText());
        var dash=json(get("/api/v1/coach/dashboard"),null,200);
        for(var row:dash.path("practices"))if(row.path("id").equals(p.path("id")))assertFalse(row.has("original"));
        doAnswer(i -> review(i.getArgument(1),3)).when(ai).review(anyMap(),anyString());
        var completed=answer(p,"我负责接口排查，先核对慢日志和连接池指标，通过相同负载验证等待耗时，结果仍需持续观察。");
        assertEquals("COMPLETED",completed.path("status").asText()); assertTrue(completed.has("original"));
        assertEquals(50,completed.path("answers").get(0).path("comparison").path("scoreDelta").asInt());
        var next=json(get("/api/v1/coach/rehearsal"),null,200).path("items").get(0);
        assertEquals(1,next.path("reviewCount").asInt()); assertEquals(1,next.path("stage").asInt()); assertFalse(next.path("due").asBoolean());
        assertEquals(next.path("dueAt"),json(get("/api/v1/coach/rehearsal"),null,200).path("items").get(0).path("dueAt"));
    }

    @Test void FR_REV_01_deferArchiveRestorePreserveHistoryAndBlockArchivedStart() throws Exception {
        var item=add(source()); String path="/api/v1/coach/rehearsal/"+item.path("id").asText();
        var later=json(put(path),Map.of("action","later"),200); assertFalse(later.path("due").asBoolean());
        assertEquals("ARCHIVED",json(put(path),Map.of("action","archive"),200).path("status").asText());
        json(post(path+"/start"),null,409);
        assertEquals("ACTIVE",json(put(path),Map.of("action","restore"),200).path("status").asText());
        var p=startReview(item);
        json(put(path),Map.of("action","later"),409);
        doAnswer(i -> review(i.getArgument(1),3)).when(ai).review(anyMap(),anyString());
        answer(p,"我先核对影响范围，再用同等条件的压测验证查询方案，保留回退路径。");
        var after=json(get("/api/v1/coach/rehearsal"),null,200).path("items").get(0);
        assertEquals(1,after.path("reviewCount").asInt()); assertEquals(0,after.path("stage").asInt());
        assertFalse(after.path("history").get(0).path("advanced").asBoolean());
    }

    @Test void FR_REV_03_hintDifferencesPreventScoreGainClaims() throws Exception {
        var p=practice();
        json(post("/api/v1/coach/practices/"+p.path("id").asText()+"/hints"),Map.of("questionId",p.path("question").path("id").asText(),"requestId",UUID.randomUUID().toString()),200);
        p=answer(p,"我先收集指标，然后验证故障假设。");
        var retry=startReview(add(p)); assertEquals(0,retry.path("hintLevel").asInt()); assertEquals(1,retry.path("priorExposureHintLevel").asInt());
        doAnswer(i -> review(i.getArgument(1),3)).when(ai).review(anyMap(),anyString());
        var after=answer(retry,"我核对入口错误率，并对照连接池等待，随后用同负载复测支持判断。");
        var comparison=after.path("answers").get(0).path("comparison"); assertTrue(comparison.path("scoreDelta").isNull());
        for(var dim:comparison.path("dimensions")) assertTrue(dim.path("delta").isNull());
    }

    @Test void FR_REV_03_changedCoverageRetainsNullAndDoesNotInventTotalDelta() throws Exception {
        var p=source(); var retry=startReview(add(p));
        doAnswer(i -> {
            Map<String,Object> value=review(i.getArgument(1),3);
            var dimensions=CoachStore.rows(value,"dimensions"); dimensions.get(3).put("score",null); dimensions.get(3).put("quote",""); dimensions.get(3).put("status","UNCOVERED");
            value.put("score",null); value.put("passed",false); return value;
        }).when(ai).review(anyMap(),anyString());
        var comparison=answer(retry,"我先确认影响范围，再检查慢查询与连接池等待，目前结果尚不确定。").path("answers").get(0).path("comparison");
        assertTrue(comparison.path("scoreDelta").isNull());
        assertTrue(comparison.path("dimensions").get(3).path("after").isNull());
        assertTrue(comparison.path("dimensions").get(3).path("delta").isNull());
        assertEquals(0,json(get("/api/v1/coach/rehearsal"),null,200).path("items").get(0).path("stage").asInt());
    }

    @Test void FR_REV_01_offlineAnswersAreNotPresentedAsDiagnosedWeaknesses() throws Exception {
        var offline=new CoachAiAdapter(new ModelGateway(mapper,"mock","","","test",2,"medium"));
        doAnswer(i -> offline.review(i.getArgument(0),i.getArgument(1))).when(ai).review(anyMap(),anyString());
        var p=source(); assertEquals(0,json(get("/api/v1/coach/rehearsal"),null,200).path("suggestions").size());
        var item=add(p); answer(startReview(item),"我会先确认事实，再做判断。");
        var current=json(get("/api/v1/coach/rehearsal"),null,200).path("items").get(0);
        assertEquals("UNASSESSED",current.path("lastOutcome").asText()); assertEquals(0,current.path("stage").asInt());
    }

    @Test void FR_REV_03_simulationRetryPreservesRoleLevelCaseAndSourceIsolation() throws Exception {
        var sim=simulations.start(actor,new SimulationService.Setup("backend-incident",null,"高级",15,"证据边界"));
        for(int index=0;index<3;index++) sim=simulations.answer(actor,CoachStore.str(sim,"id"),new CoachController.AnswerReq(CoachStore.str(CoachStore.obj(sim.get("question")),"id"),"我会核对问题范围，但目前尚未验证这个判断。",UUID.randomUUID().toString(),20));
        var active=mapper.valueToTree(sim); var body=addBody(active,"SIMULATION",2);
        json(post("/api/v1/coach/rehearsal"),body,409);
        var done=json(post("/api/v1/coach/simulations/"+sim.get("id")+"/end"),null,200);
        var item=json(post("/api/v1/coach/rehearsal"),body,200); var retry=startReview(item);
        assertEquals("高级",retry.path("level").asText()); assertEquals("后端工程师",retry.path("role").asText());
        assertEquals(done.path("answers").get(2).path("material"),retry.path("material"));
        assertEquals(done.path("answers").get(2).path("question"),retry.path("question").path("text"));
        assertFalse(retry.has("deck")); assertFalse(retry.has("scenarioSnapshot"));
        var story=json(post("/api/v1/coach/stories"),Map.of("sourceKind","SIMULATION","practiceId",sim.get("id"),"attemptId",done.path("answers").get(2).path("id").asText()),200);
        assertTrue(story.path("fictional").asBoolean()); assertFalse(story.path("confirmed").asBoolean()); assertEquals("SIMULATION",story.path("sourceKind").asText());
        register(); json(post("/api/v1/coach/practices"),Map.of("mode","RECALL","sourceKind","SIMULATION","sourcePracticeId",sim.get("id"),"sourceAttemptId",done.path("answers").get(2).path("id").asText()),403);
    }

    @Test void FR_LIB_01_manualStoriesAreUnconfirmedIdempotentAndExportedWithReviewItems() throws Exception {
        var request=Map.of("title","课程项目复盘","content","我负责梳理同学反馈，并与组员共同修改了操作说明。","requestId",UUID.randomUUID().toString());
        var story=json(post("/api/v1/coach/stories/manual"),request,200);
        assertEquals(story.path("id"),json(post("/api/v1/coach/stories/manual"),request,200).path("id"));
        assertFalse(story.path("confirmed").asBoolean()); assertEquals("MANUAL",story.path("sourceMode").asText()); assertEquals(story.path("content"),story.path("originalText"));
        json(post("/api/v1/coach/stories/"+story.path("id").asText()+"/outlines"),Map.of("length","2分钟"),409);
        json(post("/api/v1/coach/stories/manual"),Map.of("title"," ","content","有效内容","requestId",UUID.randomUUID().toString()),400);
        var item=add(source()); var exported=json(get("/api/v1/account/export"),null,200);
        assertTrue(exported.path("training").toString().contains(item.path("id").asText()));
        register(); json(put("/api/v1/coach/stories/"+story.path("id").asText()),Map.of("title","篡改","content","不属于我的内容","confirmed",true),403);
    }

    @Test void FR_REV_03_transferKeepsSimulationLevelButNeverClaimsSameQuestionGain() throws Exception {
        var sim=simulations.start(actor,new SimulationService.Setup("backend-incident",null,"高级",15,"判断边界"));
        sim=simulations.answer(actor,CoachStore.str(sim,"id"),new CoachController.AnswerReq(CoachStore.str(CoachStore.obj(sim.get("question")),"id"),"我负责过查询接口的日常维护，并协助团队复核异常日志。",UUID.randomUUID().toString(),10));
        var done=json(post("/api/v1/coach/simulations/"+sim.get("id")+"/end"),null,200);
        var transfer=json(post("/api/v1/coach/practices"),Map.of("mode","TRANSFER","sourceKind","SIMULATION","sourcePracticeId",sim.get("id"),"sourceAttemptId",done.path("answers").get(0).path("id").asText()),200);
        assertEquals("高级",transfer.path("level").asText());
        var result=answer(transfer,"假设我接手这个项目，我会先核对事实与现有约束，再选择验证方法。");
        var attempt=result.path("answers").get(0);
        assertFalse(attempt.path("comparison").path("sameQuestion").asBoolean()); assertTrue(attempt.path("comparison").path("scoreDelta").isNull());
        var story=json(post("/api/v1/coach/stories"),Map.of("practiceId",result.path("id").asText(),"attemptId",attempt.path("id").asText()),200);
        assertEquals("TRANSFER",story.path("sourceMode").asText()); assertTrue(story.path("fictional").asBoolean());
    }
}
