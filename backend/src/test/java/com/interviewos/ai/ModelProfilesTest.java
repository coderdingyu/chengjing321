package com.interviewos.ai;
import com.fasterxml.jackson.databind.*;
import com.interviewos.identity.*;
import com.interviewos.common.ApiException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:models;MODE=MYSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","interviewos.allow-local-models=true","interviewos.llm.provider=mock","interviewos.llm.api-key="})
@AutoConfigureMockMvc
class ModelProfilesTest {
 @MockitoBean ModelHostResolver resolver;
 @Autowired ModelConnectionChecks checks;
 @BeforeEach void deterministicDns()throws Exception{
  when(resolver.resolve(anyString())).thenAnswer(i->{String host=i.getArgument(0);
   if(Set.of("api.openai.com","api.stepfun.com").contains(host))return new java.net.InetAddress[]{java.net.InetAddress.getByAddress(new byte[]{93,(byte)184,(byte)216,34})};
   if(host.matches("[0-9]+(\\.[0-9]+){3}"))return new java.net.InetAddress[]{java.net.InetAddress.getByName(host)};
   throw new java.net.UnknownHostException();
  });
 }
 @Test void FR_DEF_04_configuredIsNotCheckedAndChecksArePurposeScoped()throws Exception{
  String id=create("check-key");for(String purpose:List.of("grading","dialogue"))json(put("/api/v1/models/routes/"+purpose),Map.of("profileId",id),200);
  var before=json(get("/api/v1/coach/ai/status"),null,200);assertTrue(before.path("configured").asBoolean());assertEquals("NOT_CHECKED",before.path("connections").path("grading").path("state").asText());assertNull(auth.get());
  json(post("/api/v1/coach/ai/check"),null,200);
  var checked=json(get("/api/v1/coach/ai/status"),null,200);assertEquals("AVAILABLE",checked.path("connections").path("grading").path("state").asText());assertFalse(checked.path("connections").path("grading").path("checkedAt").isNull());
  assertEquals("NOT_CHECKED",checked.path("connections").path("dialogue").path("state").asText());
  json(post("/api/v1/coach/ai/check").param("purpose","dialogue"),null,200);assertEquals("AVAILABLE",json(get("/api/v1/coach/ai/status"),null,200).path("connections").path("dialogue").path("state").asText());
  jdbc.update("UPDATE model_connection_checks SET checked_at=? WHERE user_id=?",java.sql.Timestamp.from(java.time.Instant.now().minusSeconds(601)),user);
  assertEquals("EXPIRED",json(get("/api/v1/coach/ai/status"),null,200).path("connections").path("grading").path("state").asText());
  json(put("/api/v1/models/"+id),input("changed-check-key"),200);assertEquals("NOT_CHECKED",json(get("/api/v1/coach/ai/status"),null,200).path("connections").path("grading").path("state").asText());
  json(post("/api/v1/coach/ai/check").param("purpose","live"),null,400);
  String owner=user;register();assertEquals("NOT_CONFIGURED",json(get("/api/v1/coach/ai/status"),null,200).path("connections").path("grading").path("state").asText());
  assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM model_connection_checks WHERE user_id=?",Integer.class,owner));
 }
 @Test void FR_DEF_04_failureIsRecordedWithoutCredentialsAndErasedWithAccount()throws Exception{
  String id=create("check-failure-key");json(put("/api/v1/models/routes/grading"),Map.of("profileId",id),200);
  var inFlight=profiles.connection(user,id);
  when(resolver.resolve("127.0.0.1")).thenThrow(new java.net.UnknownHostException("private resolver details"));
  json(post("/api/v1/coach/ai/check"),null,503);
  var failed=json(get("/api/v1/coach/ai/status"),null,200);assertEquals("UNAVAILABLE",failed.path("connections").path("grading").path("state").asText());assertEquals("MODEL_DNS",failed.path("connections").path("grading").path("errorCode").asText());
  assertFalse(failed.toString().contains("check-failure-key"));assertFalse(failed.toString().contains("private resolver details"));
  json(delete("/api/v1/account"),Map.of("currentPassword","TestPass123!"),200);assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM model_connection_checks WHERE user_id=?",Integer.class,user));
  checks.record(user,"grading",inFlight,true,"");assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM model_connection_checks WHERE user_id=?",Integer.class,user));
 }
 @Autowired MockMvc mvc;@Autowired ObjectMapper mapper;@Autowired ModelProfiles profiles;@Autowired ModelGateway gateway;@Autowired JdbcTemplate jdbc;
 HttpServer server;String base,token,user;AtomicReference<String> auth=new AtomicReference<>(),payload=new AtomicReference<>();
 @Test void FR_LIVE_01_liveRouteRejectsTextModelsAndProfileEditsCannotChangeVoiceDestination()throws Exception{String id=create("test-key");json(put("/api/v1/models/routes/live"),Map.of("profileId",id),400);var step=new HashMap<String,Object>(input("step-test"));step.put("provider","stepfun");step.put("baseUrl","https://api.stepfun.com/v1");step.put("model","step-5-preview");String sid=json(post("/api/v1/models"),step,200).path("id").asText();json(put("/api/v1/models/routes/live"),Map.of("profileId",sid),400);step.put("model","stepaudio-3-realtime-preview");json(put("/api/v1/models/"+sid),step,200);json(put("/api/v1/models/routes/live"),Map.of("profileId",sid),200);step.put("baseUrl",base);json(put("/api/v1/models/"+sid),step,400);step.put("baseUrl","https://api.stepfun.com/v1");step.put("model","step-5-preview");json(put("/api/v1/models/"+sid),step,400);assertEquals("stepaudio-3-realtime-preview",profiles.resolve(user,"live").model);}
 @BeforeEach void setup()throws Exception{server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);server.createContext("/v1/models",ex->{auth.set(ex.getRequestHeaders().getFirst("Authorization"));byte[] b="{\"data\":[{\"id\":\"test-text-model\"}]}".getBytes(StandardCharsets.UTF_8);ex.sendResponseHeaders(200,b.length);ex.getResponseBody().write(b);ex.close();});server.createContext("/v1/chat/completions",ex->{auth.set(ex.getRequestHeaders().getFirst("Authorization"));payload.set(new String(ex.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));byte[] b="{\"choices\":[{\"finish_reason\":\"stop\",\"message\":{\"content\":\"{\\\"ok\\\":true}\"}}]}".getBytes(StandardCharsets.UTF_8);ex.sendResponseHeaders(200,b.length);ex.getResponseBody().write(b);ex.close();});server.start();base="http://127.0.0.1:"+server.getAddress().getPort()+"/v1";register();}
 @AfterEach void stop(){server.stop(0);}
 @Test void FR_LIVE_07_openAiProfileIsLiveOnlyAndKeyStaysWriteOnly()throws Exception{var input=new HashMap<String,Object>(input("openai-test-only"));input.put("provider","openai");input.put("baseUrl","https://api.openai.com/v1");input.put("model","gpt-realtime-2.1");String id=json(post("/api/v1/models"),input,200).path("id").asText();json(put("/api/v1/models/routes/live"),Map.of("profileId",id),200);json(put("/api/v1/models/routes/grading"),Map.of("profileId",id),400);json(put("/api/v1/models/routes/dialogue"),Map.of("profileId",id),400);json(post("/api/v1/models/"+id+"/check"),null,400);assertFalse(json(get("/api/v1/models"),null,200).toString().contains("openai-test-only"));input.put("model","text-model");json(put("/api/v1/models/"+id),input,400);assertEquals("gpt-realtime-2.1",profiles.resolve(user,"live").model);}
 void register()throws Exception{token=null;var r=json(post("/api/v1/auth/register"),Map.of("email",UUID.randomUUID()+"@test.dev","password","TestPass123!","displayName","模型验收"),200);token=r.path("token").asText();user=r.path("user").path("id").asText();}
 JsonNode json(MockHttpServletRequestBuilder r,Object body,int code)throws Exception{if(token!=null)r.header("Authorization","Bearer "+token);if(body!=null)r.contentType("application/json").content(mapper.writeValueAsString(body));return mapper.readTree(mvc.perform(r).andExpect(status().is(code)).andReturn().getResponse().getContentAsString()).path("data");}
 Map<String,Object> input(String key){return Map.of("name","私有模型","provider","custom","baseUrl",base,"model","test-text-model","apiKey",key,"format","json");}
 String create(String key)throws Exception{return json(post("/api/v1/models"),input(key),200).path("id").asText();}
 @Test void FR_MODEL_01_keysAreEncryptedWriteOnlyAndOmittedFromExport()throws Exception{String id=create("test-only-secret");String cipher=jdbc.queryForObject("SELECT secret_cipher FROM model_profiles WHERE id=?",String.class,id);assertFalse(cipher.contains("test-only-secret"));var list=json(get("/api/v1/models"),null,200);assertEquals(base,list.path("profiles").get(0).path("baseUrl").asText());assertFalse(list.toString().contains("test-only-secret"));var export=json(get("/api/v1/account/export"),null,200);assertFalse(export.toString().contains(cipher));assertFalse(export.toString().contains("test-only-secret"));}
 @Test void FR_MODEL_02_routingUsesIdentityInBackgroundAndCannotLeakAcrossUsers()throws Exception{String owner=user,id=create("owner-one-key");json(put("/api/v1/models/routes/grading"),Map.of("profileId",id),200);assertEquals("test-text-model",ModelContext.as(owner,()->gateway.check()).get("model"));assertEquals("Bearer owner-one-key",auth.get());register();json(get("/api/v1/models/"+id+"/catalog"),null,404);json(put("/api/v1/models/routes/grading"),Map.of("profileId",id),404);assertNull(profiles.resolve(user,"grading"));assertFalse(ModelContext.as(user,gateway::configured));assertNull(ModelContext.user());}
 @Test void FR_MODEL_03_discoveryAndConnectionUseSavedEndpointAndKey()throws Exception{String id=create("catalog-key");assertEquals("test-text-model",json(get("/api/v1/models/"+id+"/catalog"),null,200).get(0).asText());assertTrue(json(post("/api/v1/models/"+id+"/check"),null,200).path("ok").asBoolean());assertEquals("Bearer catalog-key",auth.get());assertFalse(payload.get().contains("catalog-key"));assertEquals("json_object",mapper.readTree(payload.get()).path("response_format").path("type").asText());}
 @Test void NFR_MODEL_02_endpointChangesRequireNewKeyAndVoiceRejectsNonStep()throws Exception{String id=create("kept-key");json(put("/api/v1/models/"+id),input(""),200);var changed=new HashMap<>(input(""));changed.put("baseUrl",base+"/other");json(put("/api/v1/models/"+id),changed,400);json(put("/api/v1/models/routes/voice"),Map.of("profileId",id),400);assertEquals("kept-key",profiles.connection(user,id).key);}
 @Test void NFR_MODEL_02_blocksMetadataPrivateNetworkAndCredentialUrls(){for(String url:List.of("http://169.254.169.254/latest","https://192.168.1.2/v1","https://user:pass@example.com/v1","https://example.com/v1?api_key=foo","http://example.com/v1","https://127.0.0.1/v1/chat/completions","https://100.100.100.200/v1"))assertThrows(ApiException.class,()->profiles.validateUrl(url),url);}
 @Test void NFR_MODEL_01_ciphertextCannotMoveToAnotherOwnerOrEndpoint(){var s=new ModelSecrets("master");String cipher=s.seal("test-only-key","owner1|id|base1");assertEquals("test-only-key",s.open(cipher,"owner1|id|base1"));assertThrows(ApiException.class,()->s.open(cipher,"owner2|id|base1"));assertThrows(ApiException.class,()->s.open(cipher,"owner1|id|base2"));}
 @Test void FR_MODEL_04_deleteRestoresDefaultAndErasureDeletesCredentials()throws Exception{String id=create("delete-key");json(put("/api/v1/models/routes/dialogue"),Map.of("profileId",id),200);json(delete("/api/v1/models/"+id),null,200);assertNull(profiles.resolve(user,"dialogue"));create("erase-key");json(delete("/api/v1/account"),Map.of("currentPassword","TestPass123!"),200);assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM model_profiles WHERE user_id=?",Integer.class,user));}
}
