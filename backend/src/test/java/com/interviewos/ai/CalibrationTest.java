package com.interviewos.ai;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.junit.jupiter.api.Assertions.*;
class CalibrationTest {
 @Test void FR_LIVE_04_compactReviewStillUsesTwoPassesAndValidatesEveryQuote(){ModelGateway gateway=mock(ModelGateway.class);when(gateway.configured()).thenReturn(true);when(gateway.compactReview(anyString(),any(),eq(AiSchemas.REVIEW))).thenReturn(review(3,"初评"),review(2,"仍需证据"));var r=new CoachAiAdapter(gateway).review(Map.of("mode","IMMERSIVE_LIVE"),"不能认定数据库过载，还需要监控证据。");assertEquals("仍需证据",r.get("summary"));assertEquals("AI_SECOND_PASS",((Map<?,?>)r.get("calibration")).get("method"));verify(gateway,times(2)).compactReview(anyString(),any(),eq(AiSchemas.REVIEW));verify(gateway,never()).json(anyString(),any(),anyMap());}
 Map<String,Object> review(int score,String summary){var dimensions=new ArrayList<Map<String,Object>>();for(String key:CoachAiAdapter.KEYS)dimensions.add(new LinkedHashMap<>(Map.of("key",key,"score",score,"quote","不能认定数据库过载","reason","依据原话区分假设与结论")));return Map.of("summary",summary,"dimensions",dimensions,"gaps",List.of(),"nextAction","补充验证证据","nextQuestion","如何验证这个假设？");}
 @Test void FR_CAL_01_correctedReviewKeepsOriginalAndReportsDisagreement(){
  ModelGateway gateway=mock(ModelGateway.class);when(gateway.configured()).thenReturn(true);when(gateway.json(anyString(),any(),eq(AiSchemas.REVIEW))).thenReturn(review(4,"已排除过载"),review(2,"目前证据不足，不能排除过载"));
  var result=new CoachAiAdapter(gateway).review(Map.of("level","中级"),"不能认定数据库过载，还需要监控证据。");
  assertEquals("目前证据不足，不能排除过载",result.get("summary"));assertEquals(50L,result.get("score"));var cal=(Map<?,?>)result.get("calibration");assertEquals(4,((List<?>)cal.get("changes")).size());assertEquals("已排除过载",((Map<?,?>)cal.get("firstReview")).get("summary"));
 }
 @Test void FR_CAL_01_secondPassCannotIntroduceFabricatedEvidence(){ModelGateway gateway=mock(ModelGateway.class);when(gateway.configured()).thenReturn(true);var bad=new LinkedHashMap<>(review(4,"幻觉"));CoachAiAdapter.maps(bad.get("dimensions")).get(0).put("quote","我已验证数据库正常");when(gateway.json(anyString(),any(),eq(AiSchemas.REVIEW))).thenReturn(review(2,"不足"),bad);assertThrows(com.interviewos.common.ApiException.class,()->new CoachAiAdapter(gateway).review(Map.of(),"不能认定数据库过载，还需要监控证据。"));}
 @Test void FR_CAL_01_transientSchemaErrorRetriesOnceAndRecovers(){
  ModelGateway gateway=mock(ModelGateway.class);when(gateway.configured()).thenReturn(true);
  var bad=new LinkedHashMap<>(review(3,"格式微偏"));CoachAiAdapter.maps(bad.get("dimensions")).get(0).put("quote","不在原话里");
  when(gateway.json(anyString(),any(),eq(AiSchemas.REVIEW))).thenReturn(bad,review(3,"重试恢复初评"),review(3,"复核通过"));
  var result=new CoachAiAdapter(gateway).review(Map.of("level","中级"),"不能认定数据库过载，还需要监控证据。");
  assertEquals("复核通过",result.get("summary"));verify(gateway,times(3)).json(anyString(),any(),eq(AiSchemas.REVIEW));
 }
}
