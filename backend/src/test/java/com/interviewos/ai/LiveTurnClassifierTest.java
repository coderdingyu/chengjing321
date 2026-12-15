package com.interviewos.ai;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.junit.jupiter.api.Assertions.*;

class LiveTurnClassifierTest {
 @Test void FR_LIVE_04_onlyMinimalQuestionAndExactTranscriptAreSent(){var gateway=mock(ModelGateway.class);when(gateway.classify(anyString(),any(),anyMap())).thenAnswer(i->{Map<?,?> c=i.getArgument(1);assertEquals(Set.of("question","stageQuestion","text"),c.keySet());assertEquals("我先核对数据，再灰度。",c.get("text"));return Map.of("intent","ANSWER");});assertEquals("ANSWER",new LiveTurnClassifierAdapter(gateway).classify(Map.of("question","如何迁移？","stageQuestion","项目经历","resume","不需转发的简历","history",List.of()),"我先核对数据，再灰度。"));}
 @Test void FR_LIVE_04_nonAnswersRemainSeparateFromScoring(){var gateway=mock(ModelGateway.class);var classifier=new LiveTurnClassifierAdapter(gateway);for(String intent:List.of("CLARIFY","REPEAT","THINK","HELP")){when(gateway.classify(anyString(),any(),anyMap())).thenReturn(Map.of("intent",intent));assertEquals(intent,classifier.classify(Map.of("question","项目经历","stageQuestion","项目经历"),"这是问题或思考请求"));}}
 @Test void FR_LIVE_04_invalidClassificationDoesNotDefaultToAnswer(){var gateway=mock(ModelGateway.class);when(gateway.classify(anyString(),any(),anyMap())).thenReturn(Map.of("intent","OTHER"));assertThrows(com.interviewos.common.ApiException.class,()->new LiveTurnClassifierAdapter(gateway).classify(Map.of(),"某段发言"));}
}
