package com.interviewos.coaching;

import com.interviewos.ai.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static com.interviewos.coaching.CoachStore.*;

class InterviewReportTest {
    Map<String,Object> room(){var d=new LinkedHashMap<String,Object>();d.put("roundMode","ALL");d.put("rubricVersion",SixDimensionRubric.VERSION);d.put("status","COMPLETED");d.put("index",9);d.put("deck",InterviewBlueprint.deck(ScenarioCatalog.get("backend-incident"),"ALL","auto","natural","我负责订单服务的缓存设计并验证一致性。"));d.put("answers",new ArrayList<Map<String,Object>>());d.put("turns",List.of());return d;}
    @Test void FR_ROUND_02_deckUsesThreeDifferentPersonasAndExactResumeQuote(){var d=room();var deck=rows(d,"deck");assertEquals(9,deck.size());assertEquals("peer",deck.get(0).get("persona"));assertEquals("lead",deck.get(3).get("persona"));assertEquals("hr",deck.get(6).get("persona"));assertTrue(deck.get(1).get("prompt").toString().contains(deck.get(1).get("sourceQuote").toString()));assertThrows(com.interviewos.common.ApiException.class,()->InterviewBlueprint.rounds("FOURTH"));}
    @Test void FR_ROUND_04_legacyFeedbackDoesNotLeakIntoSixAxesAndIncompleteGradesStayOut(){var d=room();var legacy=Map.<String,Object>of("rubricVersion",CoachAiAdapter.RUBRIC,"dimensions",List.of(Map.of("key","reasoning","score",4,"quote","我的回答")));rows(d,"answers").add(new LinkedHashMap<>(Map.of("id","a1","round",1,"text","我的回答","question","测试问题","feedback",legacy,"gradeStatus","COMPLETED")));var report=InterviewReport.build(d);assertEquals(6,rows(report,"dimensions").size());assertTrue(rows(report,"dimensions").stream().allMatch(x->x.get("score")==null));assertEquals(3,rows(report,"rounds").size());}
    @Test void FR_ROUND_04_eachEvidenceBelongsToItsRoundAndUncoveredIsNull(){var d=room();var feedback=Map.of("rubricVersion",SixDimensionRubric.VERSION,"dimensions",List.of(Map.of("key","reasoning","score",3,"quote","我比较了两种方案","reason","明确说明取舍")),"gaps",List.of("补充验证"));rows(d,"answers").add(new LinkedHashMap<>(Map.of("id","a1","round",2,"text","我比较了两种方案并验证结果。","question","为什么这么选择？","feedback",feedback,"gradeStatus","COMPLETED")));var r=InterviewReport.build(d);assertEquals(3.0,rows(r,"dimensions").get(2).get("score"));assertEquals(0,rows(obj(rows(r,"rounds").get(0)),"dimensions").get(2).get("coverage"));assertEquals(1,rows(obj(rows(r,"rounds").get(1)),"dimensions").get(2).get("coverage"));assertEquals(List.of(),rows(r,"rounds").get(0).get("strengths"));assertEquals(List.of(),rows(r,"rounds").get(0).get("nextSteps"));assertEquals(1,((List<?>)rows(r,"rounds").get(1).get("strengths")).size());assertEquals(1,rows(rows(r,"rounds").get(1),"nextSteps").size());}
}
