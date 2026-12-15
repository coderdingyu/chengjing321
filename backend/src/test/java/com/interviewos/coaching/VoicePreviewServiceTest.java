package com.interviewos.coaching;

import com.interviewos.ai.*;
import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.junit.jupiter.api.Test;
import java.util.*;
import java.util.function.Consumer;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class VoicePreviewServiceTest {
    final LiveVoicePort live=mock(LiveVoicePort.class);
    final CoachJobs quota=mock(CoachJobs.class);
    final AuthUser user=new AuthUser("preview-user","preview@example.test","试听",Set.of("CANDIDATE"));
    final VoicePreviewService service=new VoicePreviewService(live,quota);
    void configured(){when(live.status()).thenReturn(Map.of("configured",true,"provider","stepfun","model","stepaudio-3-realtime-preview","voices",LiveProtocol.STEP.voices()));}

    @Test void FR_PERSONA_02_fixedSampleUsesUserVoiceAndClosesConnection(){
        configured();var channel=mock(LiveVoicePort.Channel.class);
        when(live.connect(anyString(),eq("wenrounansheng"),any())).thenAnswer(i->{
            assertEquals(user.id(),ModelContext.user());String instructions=i.getArgument(0);
            assertTrue(instructions.contains("沈言"));assertTrue(instructions.contains("只朗读"));
            Consumer<Map<String,Object>> events=i.getArgument(2);
            events.accept(Map.of("type","audio.delta","audio","AAABAA=="));events.accept(Map.of("type","response.done"));return channel;
        });
        var result=service.preview(user,new VoicePreviewService.Input("wenrounansheng","shen","gentle"));
        assertEquals("AAABAA==",result.get("audio"));assertEquals(24000,result.get("sampleRate"));
        verify(quota).reserve(user);verify(channel).close();assertNull(ModelContext.user());
    }
    @Test void FR_PERSONA_02_invalidVoiceDoesNotConsumeQuotaOrConnect(){
        configured();assertThrows(ApiException.class,()->service.preview(user,new VoicePreviewService.Input("coral","lin","strict")));
        verifyNoInteractions(quota);verify(live,never()).connect(anyString(),anyString(),any());
    }
    @Test void FR_PERSONA_02_providerFailureClosesAndReleasesPreviewSlot(){
        configured();var channel=mock(LiveVoicePort.Channel.class);
        when(live.connect(anyString(),anyString(),any())).thenAnswer(i->{Consumer<Map<String,Object>> e=i.getArgument(2);e.accept(Map.of("type","error","message","声音不可用"));return channel;});
        for(int n=0;n<3;n++)assertThrows(ApiException.class,()->service.preview(user,new VoicePreviewService.Input("linjiajiejie","lin","rigorous")));
        verify(channel,times(3)).close();verify(quota,times(3)).reserve(user);
    }
}
