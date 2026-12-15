package com.interviewos.media;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.*;
import com.interviewos.coaching.*;
import com.interviewos.consent.ConsentService;
import com.interviewos.identity.AuthUser;
import com.interviewos.security.JwtService;
import org.junit.jupiter.api.*;
import org.springframework.web.socket.*;
import java.util.*;
import java.util.function.Consumer;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.junit.jupiter.api.Assertions.*;

class CoachLiveHandlerTest {
 LiveVoicePort voice;LiveVoicePort.Channel channel;LiveInterviewService live;CoachJobs quota;JwtService jwt;ConsentService consent;CoachLiveHandler handler;WebSocketSession socket;Consumer<Map<String,Object>> events;
 @BeforeEach void setup()throws Exception{voice=mock(LiveVoicePort.class);channel=mock(LiveVoicePort.Channel.class);live=mock(LiveInterviewService.class);quota=mock(CoachJobs.class);jwt=mock(JwtService.class);consent=mock(ConsentService.class);socket=mock(WebSocketSession.class);when(socket.getId()).thenReturn("one");when(socket.isOpen()).thenReturn(true);when(jwt.parse("valid")).thenReturn(new AuthUser("owner","a@b.dev","用户",Set.of("CANDIDATE")));when(live.acquire(any(),eq("room"),anyString())).thenReturn(Map.of("question","测试问题"));when(live.instructions(any())).thenReturn("server-owned-context");when(live.snapshot(any(),anyString(),anyString())).thenReturn(Map.of("question","问题快照"));when(voice.connect(anyString(),anyString(),any())).thenAnswer(i->{assertEquals("owner",ModelContext.user());events=i.getArgument(2);return channel;});handler=new CoachLiveHandler(voice,live,quota,new ObjectMapper(),jwt,consent);handler.afterConnectionEstablished(socket);}
 @AfterEach void close(){handler.destroy();}
 @Test void FR_LIVE_07_changedProviderRequiresFreshConsentBeforeAnyAudioConnection(){when(voice.status()).thenReturn(Map.of("provider","openai","model","gpt-realtime-2.1"));event("{\"type\":\"start\",\"token\":\"valid\",\"subjectId\":\"room\",\"consent\":true,\"expectedProvider\":\"stepfun\",\"expectedModel\":\"stepaudio-3-realtime-preview\"}");verify(voice,never()).connect(any(),any(),any());verify(live,never()).acquire(any(),any(),any());verify(consent,never()).submit(any(),any(),anyBoolean(),anyBoolean(),anyBoolean(),anyBoolean(),anyBoolean());}
 void event(String json){handler.handleTextMessage(socket,new TextMessage(json));}
 void start(){event("{\"type\":\"start\",\"token\":\"valid\",\"subjectId\":\"room\",\"consent\":true,\"voice\":\"linjiajiejie\",\"instructions\":\"untrusted\"}");}
 @Test void FR_LIVE_01_consentPrecedesProviderAndClientCannotSetInstructions(){event("{\"type\":\"start\",\"consent\":false}");verify(voice,never()).connect(any(),any(),any());}
 @Test void FR_LIVE_02_identityAndStoredContextDetermineSession(){start();verify(voice).connect(eq("server-owned-context"),eq("linjiajiejie"),any());assertNull(ModelContext.user());event("{\"type\":\"candidate.final\",\"text\":\"forged answer\"}");verify(live,never()).candidate(any(),any(),any(),any(),any(),any(),any());verify(channel).close();}
 @Test void FR_LIVE_02_onlyProviderTranscriptIsSavedWithSpeechStartSnapshot(){start();events.accept(Map.of("type","speech.started","itemId","input1"));events.accept(Map.of("type","candidate.final","itemId","input1","text","我的实际发言"));verify(live).candidate(any(),eq("room"),anyString(),eq("input1"),eq("我的实际发言"),eq(Map.of("question","问题快照")),any());}
 @Test void FR_LIVE_03_interruptClampsPlaybackToReceivedAudioAndDropsLateChunks(){start();events.accept(Map.of("type","audio.delta","itemId","a1","audio",Base64.getEncoder().encodeToString(new byte[480])));event("{\"type\":\"interrupt\",\"itemId\":\"a1\",\"playedMs\":999999}");verify(channel).interrupt("a1",10);events.accept(Map.of("type","interviewer.final","itemId","a1","text","未听到的后续内容"));verify(live,never()).interviewer(any(),any(),any(),any(),any());}
 @Test void FR_LIVE_02_logoutAndInvalidPcmStopCapture(){start();event("{\"type\":\"audio\",\"audio\":\"AAAAAA==\"}");verify(channel).audio("AAAAAA==");when(jwt.parse("valid")).thenThrow(new IllegalArgumentException("revoked"));event("{\"type\":\"audio\",\"audio\":\"AAAAAA==\"}");verify(channel,times(1)).audio(anyString());verify(channel).close();verify(live).release(any(),eq("room"),anyString());}
 @Test void FR_LIVE_02_cannotConnectToAnotherOwnersRoom(){when(live.acquire(any(),anyString(),anyString())).thenThrow(new IllegalArgumentException());start();verify(voice,never()).connect(any(),any(),any());verify(consent,never()).submit(any(),any(),anyBoolean(),anyBoolean(),anyBoolean(),anyBoolean(),anyBoolean());}
}
