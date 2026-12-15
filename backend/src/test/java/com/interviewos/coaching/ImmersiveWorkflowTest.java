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
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.awaitility.Awaitility.await;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:immersive;MODE=MYSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","interviewos.llm.provider=mock","interviewos.llm.api-key="})
@AutoConfigureMockMvc
class ImmersiveWorkflowTest {
 @Autowired MockMvc mvc;@Autowired ObjectMapper mapper;@Autowired JdbcTemplate jdbc;@Autowired ImmersiveJobs jobs;
 @MockitoBean LiveTurnClassifierPort classifier;@MockitoBean InterviewDialoguePort dialogue;@MockitoBean CoachAiPort ai;@MockitoBean ModelGateway gateway;
 @Autowired LiveInterviewService live;
 String token,userId;
 AuthUser actor(){return new AuthUser(userId,"test@test.dev","测试",Set.of("CANDIDATE"));}
 @Test void FR_AVATAR_01_publicCharacterAssetsDoNotRequireApiAuthentication()throws Exception{
  for(String avatar:List.of("lin","shen","lu")){
   String modelUrl=new org.springframework.core.io.ClassPathResource("static/avatars/vrm/"+avatar+".vrm").exists()?"/avatars/vrm/"+avatar+".vrm":"/avatars/"+avatar+".glb";
   byte[] glb=mvc.perform(get(modelUrl)).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
   assertTrue(glb.length>1000);assertEquals("glTF",new String(glb,0,4,java.nio.charset.StandardCharsets.US_ASCII));
   String imgUrl=new org.springframework.core.io.ClassPathResource("static/avatars/"+avatar+".webp").exists()?"/avatars/"+avatar+".webp":"/avatars/cartoon-v1/"+avatar+".png";
   mvc.perform(get(imgUrl)).andExpect(status().isOk());
  }
  mvc.perform(get("/api/v1/immersive")).andExpect(status().isUnauthorized());
 }
 @Test void FR_LIVE_02_leaseBlocksParallelModesAndSurvivesReload()throws Exception{var r=start();String id=r.path("id").asText();live.acquire(actor(),id,"lease-1");assertTrue(json(get(path(r)),null,200).path("liveActive").asBoolean());assertFalse(json(get(path(r)),null,200).has("liveLease"));assertThrows(com.interviewos.common.ApiException.class,()->live.acquire(actor(),id,"lease-2"));json(post(path(r)+"/turns"),body(r,"ANSWER"),409);json(post(path(r)+"/next"),null,409);live.release(actor(),id,"lease-1");json(post(path(r)+"/next"),null,200);}
 @Test void FR_LIVE_02_providerTranscriptsAreIdempotentAndClarificationNeverScores()throws Exception{when(classifier.classify(anyMap(),anyString())).thenReturn("CLARIFY");var r=start();String id=r.path("id").asText();var c=live.acquire(actor(),id,"lease");live.candidate(actor(),id,"lease","input1","能说实习项目吗？",c,()->{});live.candidate(actor(),id,"lease","input1","能说实习项目吗？",c,()->{fail("duplicate reserved quota");});live.interviewer(actor(),id,"lease","output1","可以，请说说你的项目。 ");live.interviewer(actor(),id,"lease","output1","可以，请说说你的项目。 ");await().atMost(Duration.ofSeconds(12)).until(()->json(get(path(r)),null,200).path("turns").get(1).path("classification").asText().equals("COMPLETED"));var updated=json(get(path(r)),null,200);assertEquals(3,updated.path("turns").size());assertEquals(0,updated.path("answers").size());assertEquals(0,updated.path("index").asInt());live.release(actor(),id,"lease");}
 @Test void FR_LIVE_04_answerUsesInputSnapshotAndGradingDoesNotBlockSpeech()throws Exception{var r=start();String id=r.path("id").asText();var c=live.acquire(actor(),id,"lease");String question=(String)c.get("question");live.interviewer(actor(),id,"lease","out1","你如何验证指标？");live.candidate(actor(),id,"lease","in1","我负责拆分服务，先记录指标，再验证回滚路径。",c,()->{});live.interviewer(actor(),id,"lease","out2","这个结果如何验证？");live.interrupted(actor(),id,"lease","out2");await().atMost(Duration.ofSeconds(12)).until(()->json(get(path(r)),null,200).path("answers").size()==1);var updated=json(get(path(r)),null,200);assertEquals(question,updated.path("answers").get(0).path("question").asText());assertEquals(0,updated.path("index").asInt());assertTrue(updated.path("turns").get(3).path("interrupted").asBoolean());json(post(path(r)+"/pause"),null,200);assertThrows(com.interviewos.common.ApiException.class,()->live.candidate(actor(),id,"lease","late","晚到的声音",c,()->{}));}
 @Test void FR_LIVE_02_lateTranscriptionAppearsBeforeTheReply()throws Exception{var r=start();String id=r.path("id").asText();live.acquire(actor(),id,"lease");var c=live.snapshot(actor(),id,"lease");live.interviewer(actor(),id,"lease","out-late","请继续说明你的职责。");live.candidate(actor(),id,"lease","in-late","我负责数据库迁移，验证了数据完整性。",c,()->{});var updated=json(get(path(r)),null,200);assertEquals("candidate",updated.path("turns").get(1).path("role").asText());assertEquals("interviewer",updated.path("turns").get(2).path("role").asText());live.release(actor(),id,"lease");}
 @Test void FR_LIVE_04_failedClassificationCanRetryWithoutDuplicateAnswer()throws Exception{when(classifier.classify(anyMap(),anyString())).thenThrow(com.interviewos.common.ApiException.badRequest("分类暂时失败"));var r=start();String id=r.path("id").asText();var c=live.acquire(actor(),id,"lease");live.candidate(actor(),id,"lease","in1","我实现了数据库迁移，并验证了回滚。",c,()->{});await().atMost(Duration.ofSeconds(12)).until(()->json(get(path(r)),null,200).path("turns").get(1).path("classification").asText().equals("FAILED"));assertEquals(0,json(get(path(r)),null,200).path("answers").size());doReturn("ANSWER").when(classifier).classify(anyMap(),anyString());live.release(actor(),id,"lease");json(post(path(r)+"/review-retry"),null,200);await().atMost(Duration.ofSeconds(12)).until(()->json(get(path(r)),null,200).path("answers").size()==1);}
 @Test void FR_LIVE_02_draftOwnerAndExpiredLeaseAreProtected()throws Exception{var r=start();String id=r.path("id").asText();json(put(path(r)+"/draft"),Map.of("questionId",r.path("question").path("id").asText(),"text","我的草稿"),200);assertThrows(com.interviewos.common.ApiException.class,()->live.acquire(actor(),id,"lease"));json(put(path(r)+"/draft"),Map.of("questionId",r.path("question").path("id").asText(),"text",""),200);live.acquire(actor(),id,"lease");assertThrows(com.interviewos.common.ApiException.class,()->live.acquire(new AuthUser("other","x@y.dev","其他人",Set.of("CANDIDATE")),id,"wrong"));assertFalse(LiveInterviewService.leased(Map.of("liveLease","lease","liveUntil","2000-01-01T00:00:00Z")));live.release(actor(),id,"lease");}
 @BeforeEach void setup()throws Exception{register();when(classifier.classify(anyMap(),anyString())).thenReturn("ANSWER");when(gateway.dialogueConfigured()).thenReturn(true);when(gateway.status()).thenReturn(Map.of("model","test"));when(dialogue.respond(anyMap())).thenReturn(Map.of("intent","ANSWER","decision","FOLLOW_UP","reply","你刚才提到验证，能举一个具体例子吗？"));when(ai.review(anyMap(),anyString())).thenAnswer(i->feedback(i.getArgument(1)));}
 @AfterEach void drained(){await().atMost(Duration.ofSeconds(15)).until(()->jdbc.queryForObject("SELECT COUNT(*) FROM immersive_jobs WHERE status IN ('RUNNING','QUEUED')",Integer.class)==0);}
 void register()throws Exception{token=null;var a=json(post("/api/v1/auth/register"),Map.of("email",UUID.randomUUID()+"@test.dev","password","TestPass123!","displayName","沉浸验收"),200);token=a.path("token").asText();userId=a.path("user").path("id").asText();}
 JsonNode json(MockHttpServletRequestBuilder r,Object body,int code)throws Exception{if(token!=null)r.header("Authorization","Bearer "+token);if(body!=null)r.contentType("application/json").content(mapper.writeValueAsString(body));return mapper.readTree(mvc.perform(r).andExpect(status().is(code)).andReturn().getResponse().getContentAsString()).path("data");}
 Map<String,Object> feedback(String text){return CoachAiAdapter.validateReview(Map.of("summary","依据清晰。","dimensions",CoachAiAdapter.KEYS.stream().map(k->Map.of("key",k,"score",3,"quote",text,"reason","原文中存在证据。")).toList(),"gaps",List.of("需要更完整的验证"),"nextAction","明确下一步验证。","nextQuestion","如何继续验证？"),text);}
 JsonNode start()throws Exception{return json(post("/api/v1/immersive"),Map.of("scenarioId","backend-incident","minutes",15,"level","中级"),200);}
 String path(JsonNode r){return "/api/v1/immersive/"+r.path("id").asText();}
 Map<String,Object> body(JsonNode r,String intent){return Map.of("questionId",r.path("question").path("id").asText(),"text","我先明确职责，核对指标并验证判断，再根据结果决定是否回退。","requestId",UUID.randomUUID().toString(),"intent",intent);}
 JsonNode waitTurn(JsonNode job,JsonNode room)throws Exception{await().atMost(Duration.ofSeconds(12)).pollInterval(Duration.ofMillis(100)).until(()->{jobs.dispatch();return Set.of("COMPLETED","FAILED").contains(json(get("/api/v1/immersive/jobs/"+job.path("id").asText()),null,200).path("status").asText());});return json(get(path(room)),null,200);}
 JsonNode send(JsonNode r,String intent)throws Exception{return waitTurn(json(post(path(r)+"/turns"),body(r,intent),200),r);}
 @Test void FR_IMM_02_clarificationDoesNotAdvanceOrGrade()throws Exception{when(dialogue.respond(anyMap())).thenReturn(Map.of("intent","CLARIFY","decision","RESPOND","reply","题目没有提供流量规模，你可以声明自己的假设再继续。"));var r=send(start(),"AUTO");assertEquals(0,r.path("index").asInt());assertEquals(0,r.path("answers").size());assertEquals(3,r.path("turns").size());verify(ai,never()).review(anyMap(),anyString());}
 @Test void FR_IMM_02_repeatAndThinkingAreDeterministicWithoutModel()throws Exception{var r=start();r=send(r,"REPEAT");r=send(r,"THINK");assertEquals(5,r.path("turns").size());assertEquals(0,r.path("answers").size());verify(dialogue,never()).respond(anyMap());}
 @Test void FR_IMM_03_hintRequestIsDeclinedAndDoesNotEarnScore()throws Exception{when(dialogue.respond(anyMap())).thenReturn(Map.of("intent","HELP","decision","NEXT","reply","这是不该直接透露的答案"));var r=send(start(),"AUTO");assertEquals(0,r.path("index").asInt());assertEquals(0,r.path("answers").size());assertFalse(r.path("question").path("text").asText().contains("透露"));}
 @Test void FR_IMM_03_followupsAreBoundedAndRequestsIdempotent()throws Exception{var r=start();var b=body(r,"ANSWER");var job=json(post(path(r)+"/turns"),b,200);r=waitTurn(job,r);assertEquals(job.path("id"),json(post(path(r)+"/turns"),b,200).path("id"));r=send(r,"ANSWER");assertEquals(0,r.path("index").asInt());r=send(r,"ANSWER");assertEquals(1,r.path("index").asInt());assertEquals(3,r.path("answers").size());assertEquals(7,r.path("turns").size());}
 @Test void FR_IMM_04_slowGradingDoesNotBlockNextConversation()throws Exception{CountDownLatch release=new CountDownLatch(1),started=new CountDownLatch(1);doAnswer(i->{started.countDown();release.await(15,TimeUnit.SECONDS);return feedback(i.getArgument(1));}).when(ai).review(anyMap(),anyString());try{var r=send(start(),"ANSWER");assertTrue(started.await(5,TimeUnit.SECONDS));assertEquals("QUEUED",r.path("answers").get(0).path("gradeStatus").asText());r=send(r,"CLARIFY");assertEquals(5,r.path("turns").size());assertEquals(1,r.path("answers").size());}finally{release.countDown();}await().atMost(Duration.ofSeconds(5)).until(()->jdbc.queryForObject("SELECT COUNT(*) FROM immersive_jobs WHERE user_id=? AND status IN ('RUNNING','QUEUED')",Integer.class,userId)==0);}
 @Test void FR_DEF_01_pauseOwnerIsolationAndNextNeverDiscardDraft()throws Exception{
  var r=start();var p=path(r);String q=r.path("question").path("id").asText();
  json(put(p+"/draft"),Map.of("questionId",q,"text","本场面试草稿"),200);
  json(post(p+"/pause"),null,200);json(post(p+"/turns"),body(r,"ANSWER"),409);
  var resumed=json(post(p+"/resume"),null,200);
  String before=jdbc.queryForObject("SELECT payload FROM coach_documents WHERE id=?",String.class,r.path("id").asText());
  json(post(p+"/next"),null,409);
  assertEquals(before,jdbc.queryForObject("SELECT payload FROM coach_documents WHERE id=?",String.class,r.path("id").asText()));
  var kept=json(get(p),null,200);assertEquals("本场面试草稿",kept.path("draft").asText());
  assertEquals(resumed.path("version"),kept.path("version"));assertEquals(r.path("question"),kept.path("question"));assertEquals(0,kept.path("answers").size());
  json(put(p+"/draft"),Map.of("questionId",q,"text",""),200);
  var advanced=json(post(p+"/next"),null,200);assertEquals("",advanced.path("draft").asText());assertEquals(1,advanced.path("index").asInt());
  assertNotEquals(q,advanced.path("question").path("id").asText());register();json(get(p),null,403);
 }
 @Test void FR_DEF_01_endingPreservesUnsubmittedTextWithoutInventingAnswer()throws Exception{
  var r=start();String p=path(r);json(put(p+"/draft"),Map.of("questionId",r.path("question").path("id").asText(),"text","尚未完成的思考"),200);
  var ended=json(post(p+"/end"),null,200);assertEquals("尚未完成的思考",ended.path("draft").asText());assertEquals(0,ended.path("answers").size());
  assertEquals(ended.path("draft"),json(get(p),null,200).path("draft"));
 }
 @Test void FR_DEF_02_sixDimensionInterviewEntersRehearsalWithCorrectSourceAndRubric()throws Exception{
  doAnswer(i->{String text=i.getArgument(1);return SixDimensionRubric.validate(Map.of("summary","需要展开依据","dimensions",SixDimensionRubric.KEYS.stream().map(k->Map.of("key",k,"score",2,"quote",text,"reason","原话存在但依据不足")).toList(),"gaps",List.of("补充验证"),"nextAction","验证结果","nextQuestion","如何验证？"),text);}).when(ai).review(anyMap(),anyString());
  var room=send(json(post("/api/v1/immersive"),Map.of("scenarioId","backend-incident","roundMode","ALL"),200),"ANSWER");drained();
  String id=room.path("id").asText(),attempt=room.path("answers").get(0).path("id").asText();
  var add=Map.of("sourceKind","IMMERSIVE","subjectId",id,"attemptId",attempt);
  json(post("/api/v1/coach/rehearsal"),add,409);
  json(post("/api/v1/coach/stories"),Map.of("sourceKind","IMMERSIVE","practiceId",id,"attemptId",attempt),409);
  json(post(path(room)+"/end"),null,200);
  var candidate=json(get("/api/v1/coach/rehearsal"),null,200).path("suggestions").get(0);
  assertEquals("IMMERSIVE",candidate.path("sourceKind").asText());assertEquals(SixDimensionRubric.LABELS,mapper.convertValue(candidate.path("focusLabels"),List.class));
  assertEquals("/immersive/"+id,candidate.path("sourceUrl").asText());assertEquals(SixDimensionRubric.VERSION,candidate.path("rubricVersion").asText());
  var item=json(post("/api/v1/coach/rehearsal"),add,200);assertEquals(item.path("id"),json(post("/api/v1/coach/rehearsal"),add,200).path("id"));
  var recall=json(post("/api/v1/coach/rehearsal/"+item.path("id").asText()+"/start"),null,200);
  assertEquals(SixDimensionRubric.VERSION,recall.path("rubricVersion").asText());assertFalse(recall.has("original"));assertFalse(recall.has("contextHistory"));
  var answer=json(post("/api/v1/coach/practices/"+recall.path("id").asText()+"/answers"),Map.of("questionId",recall.path("question").path("id").asText(),"text","我先检查原始日志，再通过同等负载复测验证判断。","requestId",UUID.randomUUID().toString()),200);
  assertEquals(6,answer.path("answers").get(0).path("feedback").path("dimensions").size());
  var story=json(post("/api/v1/coach/stories"),Map.of("sourceKind","IMMERSIVE","practiceId",id,"attemptId",attempt),200);assertEquals("/immersive/"+id,story.path("sourceUrl").asText());assertFalse(story.path("confirmed").asBoolean());
  register();json(post("/api/v1/coach/rehearsal"),add,403);
 }
 @Test void FR_DEF_02_failedImmersiveGradesCannotEnterDiagnosedReview()throws Exception{
  doThrow(com.interviewos.common.ApiException.badRequest("评分失败")).when(ai).review(anyMap(),anyString());
  var room=send(start(),"ANSWER");drained();room=json(post(path(room)+"/end"),null,200);
  String id=room.path("id").asText(),attempt=room.path("answers").get(0).path("id").asText();assertEquals("FAILED",room.path("answers").get(0).path("gradeStatus").asText());
  assertEquals(0,json(get("/api/v1/coach/rehearsal"),null,200).path("suggestions").size());
  json(post("/api/v1/coach/rehearsal"),Map.of("sourceKind","IMMERSIVE","subjectId",id,"attemptId",attempt),409);
  json(post("/api/v1/coach/practices"),Map.of("mode","RECALL","sourceKind","IMMERSIVE","sourcePracticeId",id,"sourceAttemptId",attempt),409);
 }
 @Test void FR_IMM_05_failureRetainsDraftAndDoesNotInventTurn()throws Exception{when(dialogue.respond(anyMap())).thenThrow(com.interviewos.common.ApiException.badRequest("模型暂时不可用"));var r=send(start(),"AUTO");assertEquals(1,r.path("turns").size());assertEquals(0,r.path("answers").size());assertFalse(r.has("pendingJob"));assertFalse(r.path("draft").asText().isBlank());}
 @Test void FR_IMM_04_failedGradeCanRetryWithoutDuplicateAnswers()throws Exception{doThrow(com.interviewos.common.ApiException.badRequest("评分超时")).when(ai).review(anyMap(),anyString());var r=send(start(),"ANSWER");final String p=path(r);await().atMost(Duration.ofSeconds(10)).until(()->json(get(p),null,200).path("answers").get(0).path("gradeStatus").asText().equals("FAILED"));doAnswer(i->feedback(i.getArgument(1))).when(ai).review(anyMap(),anyString());json(post(p+"/review-retry"),null,200);await().atMost(Duration.ofSeconds(10)).until(()->json(get(p),null,200).path("answers").get(0).path("gradeStatus").asText().equals("COMPLETED"));r=json(post(p+"/end"),null,200);assertEquals(1,r.path("answers").size());assertEquals(3,r.path("report").path("dimensions").get(0).path("score").asInt());var dispute=json(post("/api/v1/coach/calibration/disputes"),Map.of("subjectId",r.path("id").asText(),"kind","IMMERSIVE","attemptId",r.path("answers").get(0).path("id").asText(),"reason","这句话只是计划，尚未验证，应保留不确定性。"),200);assertEquals("MODEL",dispute.path("originalFeedback").path("source").asText());}
 @Test void FR_IMM_01_fullInterviewEndsAndDoesNotExposeFutureDeck()throws Exception{when(dialogue.respond(anyMap())).thenReturn(Map.of("intent","ANSWER","decision","NEXT","reply","好的，我们继续。"));var r=start();assertFalse(r.has("deck"));assertFalse(r.has("resume"));int count=r.path("totalStages").asInt();for(int i=0;i<count;i++)r=send(r,"ANSWER");assertEquals("COMPLETED",r.path("status").asText());assertEquals(count,r.path("answers").size());json(post(path(r)+"/turns"),body(r,"ANSWER"),409);}
 @Test void FR_ROUND_01_threeRoundsRetainIdentityResumeEvidenceAndPreviousAnswers()throws Exception{
  var r=json(post("/api/v1/immersive"),Map.of("scenarioId","backend-incident","roundMode","ALL","style","natural","interviewerId","auto"),200);
  assertEquals(9,r.path("totalStages").asInt());assertEquals(6,r.path("report").path("dimensions").size());assertEquals("peer",r.path("stage").path("persona").asText());
  doAnswer(i->{String text=i.getArgument(1);return SixDimensionRubric.validate(Map.of("summary","六维测试评价","dimensions",SixDimensionRubric.KEYS.stream().map(k->Map.of("key",k,"score",3,"quote",text,"reason","本次原话提供依据")).toList(),"gaps",List.of("补充验证"),"nextAction","验证结果","nextQuestion","如何验证？"),text);}).when(ai).review(anyMap(),anyString());
  r=send(r,"ANSWER");String id=r.path("id").asText();
  for(int i=0;i<3;i++)r=json(post(path(r)+"/next"),null,200);
  assertEquals(2,r.path("stage").path("round").asInt());assertEquals("lead",r.path("stage").path("persona").asText());assertTrue(r.path("question").path("text").asText().contains("上一轮你提到"));
  var snapshot=live.acquire(actor(),id,"round-lease");assertEquals(1,((List<?>)snapshot.get("previousRounds")).size());assertEquals(2,snapshot.get("round"));live.release(actor(),id,"round-lease");
  for(int i=0;i<3;i++)r=json(post(path(r)+"/next"),null,200);
  assertEquals(3,r.path("stage").path("round").asInt());assertEquals("hr",r.path("stage").path("persona").asText());r=json(post(path(r)+"/end"),null,200);
  drained();var report=json(get(path(r)+"/report"),null,200);assertEquals(SixDimensionRubric.VERSION,report.path("rubricVersion").asText());assertEquals(1,report.path("rounds").get(0).path("answered").asInt());
  String attempt=r.path("answers").get(0).path("id").asText();var practice=json(post("/api/v1/coach/practices"),Map.of("mode","RECALL","sourceKind","IMMERSIVE","sourcePracticeId",id,"sourceAttemptId",attempt),200);assertEquals(SixDimensionRubric.VERSION,practice.path("rubricVersion").asText());
  register();json(get("/api/v1/immersive/"+id+"/report"),null,403);
 }
 @Test void FR_PERSONA_01_roundSettingsPersistAndOnlyPausedCurrentOrFutureCanChange()throws Exception{
  var configs=List.of(InterviewerProfiles.defaults(1),InterviewerProfiles.defaults(2),InterviewerProfiles.defaults(3));
  var r=json(post("/api/v1/immersive"),Map.of("scenarioId","backend-incident","roundMode","ALL","roundConfigs",configs),200);String path=path(r);
  assertTrue(r.path("hasRoundConfigs").asBoolean());assertEquals("shen",r.path("interviewerProfile").path("avatarId").asText());assertEquals("rigorous",r.path("interviewerProfile").path("style").asText());
  var changed=new LinkedHashMap<>(InterviewerProfiles.defaults(1));changed.put("style","gentle");changed.put("roleId","hr");
  json(put(path+"/rounds/1/interviewer"),changed,409);r=json(post(path+"/pause"),null,200);r=json(put(path+"/rounds/1/interviewer"),changed,200);
  assertEquals("shen",r.path("interviewerProfile").path("avatarId").asText());assertEquals("gentle",r.path("interviewerProfile").path("style").asText());assertEquals("hr",r.path("stage").path("persona").asText());
  assertEquals("rigorous",r.path("turns").get(0).path("interviewerProfile").path("style").asText());
  r=json(post(path+"/resume"),null,200);for(int i=0;i<3;i++)r=json(post(path+"/next"),null,200);
  assertEquals("lu",r.path("interviewerProfile").path("avatarId").asText());assertEquals("strict",r.path("interviewerProfile").path("style").asText());
  json(post(path+"/pause"),null,200);json(put(path+"/rounds/1/interviewer"),changed,409);register();json(put(path+"/rounds/2/interviewer"),configs.get(1),404);
 }
 @Test void FR_PERSONA_01_partialInvalidConfigurationsAreRejected()throws Exception{
  json(post("/api/v1/immersive"),Map.of("scenarioId","backend-incident","roundMode","ALL","roundConfigs",List.of(InterviewerProfiles.defaults(1))),400);
  var invalid=new HashMap<>(InterviewerProfiles.defaults(1));invalid.put("avatarId","arbitrary-model");json(post("/api/v1/immersive"),Map.of("scenarioId","backend-incident","roundMode","FIRST","roundConfigs",List.of(invalid)),400);
 }
 @Test void FR_RESUME_01_unconfirmedResumeCannotBeUsedAndConfirmedTextDrivesQuestions()throws Exception{
  String text="项目经历\n我负责订单查询服务的 Redis 缓存设计，并用压测验证一致性。";
  var file=new org.springframework.mock.web.MockMultipartFile("file","测试简历.txt","text/plain",text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
  var uploaded=json(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart("/api/v1/resumes").file(file),null,200);String resumeId=uploaded.path("id").asText();
  var request=Map.of("scenarioId","backend-incident","roundMode","FIRST","resumeId",resumeId,"interviewerId","lead");json(post("/api/v1/immersive"),request,400);
  json(post("/api/v1/resumes/"+resumeId+"/confirm"),Map.of("text",text),200);var r=json(post("/api/v1/immersive"),request,200);r=json(post(path(r)+"/next"),null,200);
  assertTrue(text.contains(r.path("stage").path("sourceQuote").asText()));assertTrue(r.path("question").path("text").asText().contains("Redis"));assertEquals("lead",r.path("stage").path("persona").asText());assertEquals(1,r.path("report").path("rounds").size());
 }

}
