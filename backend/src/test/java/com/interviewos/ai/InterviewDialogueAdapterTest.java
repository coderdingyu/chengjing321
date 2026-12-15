package com.interviewos.ai;

import com.interviewos.common.ApiException;
import org.junit.jupiter.api.Test;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class InterviewDialogueAdapterTest {
    final ModelGateway gateway=mock(ModelGateway.class);
    final InterviewDialogueAdapter adapter=new InterviewDialogueAdapter(gateway);
    final Map<String,Object> context=Map.of("round",3,"style","gentle","explicitIntent","CLARIFY","text","这个岗位重点考察什么？");
    final Map<String,Object> valid=Map.of("intent","CLARIFY","decision","RESPOND","reply","请根据已提供的岗位要求说明你的理解。");
    @Test void FR_ROUND_03_schemaFailureRetriesOnceWithSameContext(){
        when(gateway.dialogue(anyString(),eq(context),anyMap())).thenThrow(ModelGateway.invalid()).thenReturn(valid);
        assertEquals(valid,adapter.respond(context));verify(gateway,times(2)).dialogue(contains("温柔耐心"),eq(context),anyMap());
    }
    @Test void FR_ROUND_03_repeatedInvalidOutputFailsWithoutInventingAReply(){
        when(gateway.dialogue(anyString(),eq(context),anyMap())).thenReturn(Map.of()).thenReturn(Map.of("intent","SCORE","decision","REJECT","reply",""));
        assertEquals("AI_SCHEMA",assertThrows(ApiException.class,()->adapter.respond(context)).getCode());verify(gateway,times(2)).dialogue(anyString(),eq(context),anyMap());
    }
    @Test void FR_ROUND_03_providerAuthenticationFailureDoesNotRetry(){
        var error=new ApiException("AI_AUTH","认证失败",org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE);
        when(gateway.dialogue(anyString(),eq(context),anyMap())).thenThrow(error);
        assertSame(error,assertThrows(ApiException.class,()->adapter.respond(context)));verify(gateway).dialogue(anyString(),eq(context),anyMap());
    }
}
