package com.interviewos.coaching;
import com.fasterxml.jackson.databind.*;
import com.interviewos.ai.*;
import com.interviewos.identity.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.awaitility.Awaitility.await;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:completion;MODE=MYSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","interviewos.llm.provider=mock","interviewos.llm.api-key="})
@AutoConfigureMockMvc
class CompletionWorkflowTest {
 @Autowired MockMvc mvc;@Autowired ObjectMapper mapper;@Autowired JdbcTemplate jdbc;@Autowired CoachJobs jobs;
 @MockitoBean CoachAiPort ai;@MockitoBean AccountMail mail;
 String token,email,userId;
 @BeforeEach void setup()throws Exception{
  token=null;email=UUID.randomUUID()+"@test.dev";var auth=json(post("/api/v1/auth/register"),Map.of("email",email,"password","TestPass123!","displayName","验收用户","roles",List.of("ADMIN","RECRUITER")),200);token=auth.path("token").asText();userId=auth.path("user").path("id").asText();
  var adapter=new CoachAiAdapter(new ModelGateway(mapper,"mock","","","offline",2,"medium"));
  when(ai.review(anyMap(),anyString())).thenAnswer(i->adapter.review(i.getArgument(0),i.getArgument(1)));
  when(mail.configured()).thenReturn(true);
 }
 JsonNode json(MockHttpServletRequestBuilder req,Object body,int code)throws Exception{if(token!=null)req.header("Authorization","Bearer "+token);if(body!=null)req.contentType("application/json").content(mapper.writeValueAsString(body));return mapper.readTree(mvc.perform(req).andExpect(status().is(code)).andReturn().getResponse().getContentAsString()).path("data");}
 JsonNode start(int minutes)throws Exception{return json(post("/api/v1/coach/simulations"),Map.of("scenarioId","backend-incident","level","中级","minutes",minutes,"focus","判断证据边界"),200);}
 Map<String,Object> answer(JsonNode p,String request){return Map.of("questionId",p.path("question").path("id").asText(),"requestId",request,"text","我先明确影响范围，再验证缓存和连接池等待，保留证据不足的可能性。","durationSeconds",20);}
 JsonNode waitJob(JsonNode job)throws Exception{AtomicReference<JsonNode> out=new AtomicReference<>();await().atMost(Duration.ofSeconds(10)).pollInterval(Duration.ofMillis(150)).until(()->{jobs.dispatch();var value=json(get("/api/v1/coach/jobs/"+job.path("id").asText()),null,200);out.set(value);return List.of("COMPLETED","FAILED").contains(value.path("status").asText());});assertEquals("COMPLETED",out.get().path("status").asText(),out.get().toString());return out.get().path("result");}
 @Test void FR_ACC_01_registrationCannotEscalateAndPasswordRevokesAllSessions()throws Exception{
  var me=json(get("/api/v1/me"),null,200);assertEquals(List.of("CANDIDATE"),mapper.convertValue(me.path("roles"),List.class));
  json(post("/api/v1/account/password"),Map.of("currentPassword","wrong","newPassword","NewPass123!"),400);
  json(post("/api/v1/account/password"),Map.of("currentPassword","TestPass123!","newPassword","NewPass123!"),200);
  json(get("/api/v1/me"),null,401);token=null;json(post("/api/v1/auth/login"),Map.of("email",email,"password","TestPass123!"),401);
  assertFalse(json(post("/api/v1/auth/login"),Map.of("email",email,"password","NewPass123!"),200).path("token").asText().isBlank());
 }
 @Test void FR_ACC_02_resetTokenIsHashedSingleUseAndRevokesExistingSession()throws Exception{
  json(post("/api/v1/auth/forgot-password"),Map.of("email",email),200);
  var cap=org.mockito.ArgumentCaptor.forClass(String.class);verify(mail).send(eq(email),eq("RESET"),cap.capture());String oneTime=cap.getValue();
  assertNotEquals(oneTime,jdbc.queryForObject("SELECT token_hash FROM account_tokens WHERE user_id=?",String.class,userId));
  json(post("/api/v1/auth/account-action"),Map.of("token",oneTime,"purpose","RESET","newPassword","ResetPass123!"),200);
  json(get("/api/v1/me"),null,401);token=null;
  json(post("/api/v1/auth/account-action"),Map.of("token",oneTime,"purpose","RESET","newPassword","ResetPass123!"),400);
 }
 @Test void FR_ACC_02_verificationCannotBeUsedAsPasswordReset()throws Exception{
  json(post("/api/v1/account/verification"),null,200);var cap=org.mockito.ArgumentCaptor.forClass(String.class);verify(mail).send(eq(email),eq("VERIFY"),cap.capture());String link=cap.getValue();
  json(post("/api/v1/auth/account-action"),Map.of("token",link,"purpose","RESET","newPassword","ResetPass123!"),400);
  json(post("/api/v1/auth/account-action"),Map.of("token",link,"purpose","VERIFY"),200);assertTrue(json(get("/api/v1/account"),null,200).path("emailVerified").asBoolean());
 }
 @Test void FR_ACC_04_exportAndEraseAreOwnedAndDisableAccess()throws Exception{
  start(15);var export=json(get("/api/v1/account/export"),null,200);assertEquals(1,export.path("training").size());assertFalse(export.toString().contains("passwordHash"));
  json(delete("/api/v1/account"),Map.of("currentPassword","TestPass123!"),200);json(get("/api/v1/account"),null,401);
  assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM coach_documents WHERE user_id=?",Integer.class,userId));token=null;json(post("/api/v1/auth/login"),Map.of("email",email,"password","TestPass123!"),401);
 }
 @Test void FR_SIM_01_pauseDraftResumeAndHiddenFutureMaterial()throws Exception{
  var p=start(30);assertEquals(8,p.path("totalQuestions").asInt());assertFalse(p.has("deck"));assertFalse(p.has("scenarioSnapshot"));assertFalse(p.toString().contains("92%"));String path="/api/v1/coach/simulations/"+p.path("id").asText();
  json(put(path+"/draft"),Map.of("questionId",p.path("question").path("id").asText(),"text","这是我的草稿"),200);
  json(post(path+"/pause"),null,200);assertEquals("这是我的草稿",json(get(path),null,200).path("draft").asText());json(post(path+"/answers"),answer(p,UUID.randomUUID().toString()),409);json(post(path+"/resume"),null,200);
 }
 @Test void FR_SIM_02_completeSixQuestionFlowAndEvidenceCoverage()throws Exception{
  var p=start(15);String path="/api/v1/coach/simulations/"+p.path("id").asText();
  for(int i=0;i<6;i++){var body=answer(p,UUID.randomUUID().toString());var job=json(post(path+"/answers"),body,200);p=waitJob(job);assertEquals(i+1,p.path("answers").size());assertEquals(job.path("id"),json(post(path+"/answers"),body,200).path("id"));}
  assertEquals("COMPLETED",p.path("status").asText());assertEquals(6,p.path("report").path("answered").asInt());assertTrue(p.path("report").path("dimensions").get(0).path("score").isNull());verify(ai,times(6)).review(anyMap(),anyString());
 }
 @Test void FR_SIM_03_failedJobsRetainAnswerAndRetryWithoutDuplicateTurns()throws Exception{
  when(ai.review(anyMap(),anyString())).thenThrow(com.interviewos.common.ApiException.conflict("暂时失败"));var p=start(15);String path="/api/v1/coach/simulations/"+p.path("id").asText();var j=json(post(path+"/answers"),answer(p,UUID.randomUUID().toString()),200);String jobPath="/api/v1/coach/jobs/"+j.path("id").asText();
  await().atMost(Duration.ofSeconds(10)).until(()->{jobs.dispatch();return "FAILED".equals(json(get(jobPath),null,200).path("status").asText());});
  var adapter=new CoachAiAdapter(new ModelGateway(mapper,"mock","","","offline",2,"medium"));doAnswer(i->adapter.review(i.getArgument(0),i.getArgument(1))).when(ai).review(anyMap(),anyString());
  var retry=json(post(jobPath+"/retry"),null,200);assertEquals(1,waitJob(retry).path("answers").size());
 }
 @Test void FR_SIM_04_earlyEndReportsPartialCoverageAndCrossUserIsDenied()throws Exception{
  var p=start(45);String path="/api/v1/coach/simulations/"+p.path("id").asText();var completed=json(post(path+"/end"),null,200);assertEquals(0,completed.path("report").path("answered").asInt());assertEquals(10,completed.path("totalQuestions").asInt());String owner=token;setup();json(get(path),null,403);token=owner;json(get(path),null,200);
 }
 @Test void FR_CASE_01_catalogHasElevenRolesAndNoFutureCaseEvidence()throws Exception{
  var cases=json(get("/api/v1/coach/dashboard"),null,200).path("scenarios");assertEquals(15,cases.size());for(var c:cases)for(var phase:c.path("phases")){assertFalse(phase.has("question"));assertFalse(phase.has("material"));}
 }
 @Test void FR_CAL_02_disputePreservesOriginalAndCannotReferenceOtherUsers()throws Exception{
  var p=start(15);p=waitJob(json(post("/api/v1/coach/simulations/"+p.path("id").asText()+"/answers"),answer(p,UUID.randomUUID().toString()),200));
  var body=Map.of("subjectId",p.path("id").asText(),"kind","SIMULATION","attemptId",p.path("answers").get(0).path("id").asText(),"reason","原话是尚未验证，不能理解为已经排除问题。");
  var d=json(post("/api/v1/coach/calibration/disputes"),body,200);assertEquals("RECORDED",d.path("status").asText());assertTrue(d.has("originalFeedback"));setup();json(post("/api/v1/coach/calibration/disputes"),body,403);
 }
}
