package com.interviewos.coaching;

import com.fasterxml.jackson.databind.*;
import com.interviewos.ai.*;
import com.interviewos.identity.AuthUser;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:history;MODE=MYSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","interviewos.llm.provider=mock","interviewos.llm.api-key="})
@AutoConfigureMockMvc
class TrainingHistoryTest {
    @Autowired MockMvc mvc; @Autowired ObjectMapper mapper; @Autowired CoachStore store; @Autowired JdbcTemplate jdbc;
    String token; AuthUser user;

    @BeforeEach void register() throws Exception {
        token=null;String email=UUID.randomUUID()+"@test.dev";
        var result=json(post("/api/v1/auth/register"),Map.of("email",email,"password","TestPass123!","displayName","历史验收"),200);
        token=result.path("token").asText();user=new AuthUser(result.path("user").path("id").asText(),email,"历史验收",Set.of("CANDIDATE"));
    }
    JsonNode json(MockHttpServletRequestBuilder req,Object body,int expected) throws Exception {
        if(token!=null)req.header("Authorization","Bearer "+token);
        if(body!=null)req.contentType("application/json").content(mapper.writeValueAsString(body));
        return mapper.readTree(mvc.perform(req).andExpect(status().is(expected)).andReturn().getResponse().getContentAsString()).path("data");
    }
    Map<String,Object> data(String title,String status,String rubric,List<Map<String,Object>> answers) {
        var data=new LinkedHashMap<String,Object>();data.put("title",title);data.put("role","后端工程师");data.put("status",status);data.put("rubricVersion",rubric);data.put("answers",answers);
        data.put("resume","PRIVATE_RESUME_SENTINEL");data.put("draft","PRIVATE_DRAFT_SENTINEL");data.put("turns",List.of(Map.of("text","PRIVATE_TRANSCRIPT_SENTINEL")));data.put("deck",List.of(Map.of("text","FUTURE_QUESTION_SENTINEL")));return data;
    }
    Map<String,Object> answer(String state,String source,String rubric,String quote) {
        return Map.of("id",UUID.randomUUID().toString(),"text","我核对日志。","answeredAt",Instant.now().toString(),"gradeStatus",state,"feedback",Map.of("source",source,"rubricVersion",rubric,"dimensions",List.of(Map.of("key","reasoning","score",3,"quote",quote))));
    }

    @Test void FR_DEF_03_historyPaginatesBeyondEightWithStableOrderAndNoPayloadLeaks() throws Exception {
        var expected=new ArrayList<String>();
        for(int i=0;i<13;i++)expected.add(store.create(user,"IMMERSIVE",data("面试 "+i,"COMPLETED",SixDimensionRubric.VERSION,List.of())).getId());
        jdbc.update("UPDATE coach_documents SET updated_at=? WHERE user_id=?",java.sql.Timestamp.from(Instant.parse("2026-09-01T08:00:00Z")),user.id());
        expected.sort(Comparator.reverseOrder());
        var ids=new ArrayList<String>();
        for(int page=0;page<3;page++) {
            var result=json(get("/api/v1/coach/history").param("page",""+page).param("size","5"),null,200);
            assertEquals(13,result.path("total").asInt());assertEquals(page<2,result.path("hasMore").asBoolean());
            for(var item:result.path("items")){ids.add(item.path("id").asText());assertEquals("/immersive/"+item.path("id").asText(),item.path("sourceUrl").asText());}
            for(String forbidden:List.of("PRIVATE_RESUME","PRIVATE_DRAFT","PRIVATE_TRANSCRIPT","FUTURE_QUESTION","payload","deck"))assertFalse(result.toString().contains(forbidden));
        }
        assertEquals(expected,ids);
        assertEquals(0,json(get("/api/v1/coach/history").param("page","99"),null,200).path("items").size());
        register();assertEquals(0,json(get("/api/v1/coach/history"),null,200).path("total").asInt());
        assertEquals(0,json(get("/api/v1/coach/statistics"),null,200).path("totals").path("sessions").asInt());
    }

    @Test void FR_DEF_03_filtersAreBoundedAndSearchTreatsWildcardsLiterally() throws Exception {
        var active=store.create(user,"PRACTICE",data("100%_复盘","ACTIVE",CoachAiAdapter.RUBRIC,List.of()));
        store.create(user,"SIMULATION",data("100ab复盘","COMPLETED",CoachAiAdapter.RUBRIC,List.of()));
        store.create(user,"IMMERSIVE",data("三轮面试","PAUSED",SixDimensionRubric.VERSION,List.of()));
        store.create(user,"PLAN",Map.of("title","不是训练记录"));
        var literal=json(get("/api/v1/coach/history").param("q","%_"),null,200);assertEquals(1,literal.path("total").asInt());assertEquals("/practice/"+active.getId(),literal.path("items").get(0).path("sourceUrl").asText());
        var filtered=json(get("/api/v1/coach/history").param("q","后端").param("status","PAUSED").param("kind","IMMERSIVE"),null,200);assertEquals(1,filtered.path("total").asInt());
        assertEquals(3,json(get("/api/v1/coach/history"),null,200).path("total").asInt());
        assertEquals(0,json(get("/api/v1/coach/history").param("q","' OR 1=1 --"),null,200).path("total").asInt());
        for(var bad:List.of(Map.of("page","-1"),Map.of("page","abc"),Map.of("page","2147483648"),Map.of("size","101"),Map.of("size","0"),Map.of("kind","STORY"),Map.of("status","UNKNOWN"),Map.of("q","x".repeat(121)))){
            var request=get("/api/v1/coach/history");bad.forEach(request::param);json(request,null,400);
        }
        token=null;json(get("/api/v1/coach/history"),null,401);
    }

    @Test void FR_DEF_03_statisticsSeparateRubricsAndNeverCountPendingFailedOrOfflineAsAssessed() throws Exception {
        var answers=List.of(answer("COMPLETED","MODEL",SixDimensionRubric.VERSION,"我核对日志"),answer("QUEUED","MODEL",SixDimensionRubric.VERSION,"我核对日志"),answer("FAILED","MODEL",SixDimensionRubric.VERSION,"我核对日志"),answer("COMPLETED","OFFLINE",SixDimensionRubric.VERSION,"我核对日志"),answer("COMPLETED","MODEL",CoachAiAdapter.RUBRIC,"我核对日志"),answer("COMPLETED","MODEL",SixDimensionRubric.VERSION,"凭空编造证据"));
        var room=store.create(user,"IMMERSIVE",data("三轮评价","COMPLETED",SixDimensionRubric.VERSION,answers));
        store.create(user,"PRACTICE",data("专项训练","ACTIVE",CoachAiAdapter.RUBRIC,List.of(answer("COMPLETED","MODEL",CoachAiAdapter.RUBRIC,"我核对日志"))));
        var stats=json(get("/api/v1/coach/statistics"),null,200);assertEquals(2,stats.path("totals").path("sessions").asInt());assertEquals(7,stats.path("totals").path("answers").asInt());assertEquals(2,stats.path("totals").path("assessed").asInt());assertEquals(1,stats.path("totals").path("pending").asInt());assertEquals(1,stats.path("totals").path("failed").asInt());assertEquals(2,stats.path("groups").size());assertFalse(stats.has("score"));
        var update=store.read(room);update.put("answers",List.of(answer("COMPLETED","MODEL",SixDimensionRubric.VERSION,"我核对日志")));store.save(room,update);
        var refreshed=json(get("/api/v1/coach/dashboard"),null,200).path("trainingStatistics");assertEquals(2,refreshed.path("totals").path("answers").asInt());assertEquals(0,refreshed.path("totals").path("failed").asInt());
    }
}
