package com.interviewos.media;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.VoicePort;
import com.interviewos.coaching.*;
import com.interviewos.identity.AuthUser;
import com.interviewos.security.JwtService;
import org.junit.jupiter.api.*;
import org.springframework.web.socket.*;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.junit.jupiter.api.Assertions.*;

class CoachVoiceHandlerTest {
 com.interviewos.consent.ConsentService consent;VoicePort voice;JwtService jwt;CoachStore store;CoachVoiceHandler handler;WebSocketSession session;VoicePort.Channel channel;
 @BeforeEach void setup()throws Exception{voice=mock(VoicePort.class);jwt=mock(JwtService.class);store=mock(CoachStore.class);session=mock(WebSocketSession.class);channel=mock(VoicePort.Channel.class);
  when(session.getId()).thenReturn("socket1");when(session.isOpen()).thenReturn(true);when(jwt.parse("valid")).thenReturn(new AuthUser("user1","test@test.dev","测试",Set.of("CANDIDATE")));
  when(store.owned(any(),eq("owned"),eq("SIMULATION"))).thenReturn(new CoachDocument());when(store.read(any())).thenReturn(Map.of("status","ACTIVE","question",Map.of("text","请介绍你的项目")));
  when(voice.recognize(any())).thenReturn(channel);consent=mock(com.interviewos.consent.ConsentService.class);handler=new CoachVoiceHandler(voice,new ObjectMapper(),jwt,store,consent);handler.afterConnectionEstablished(session);
 }
 @AfterEach void clean(){handler.destroy();}
 void event(String s){handler.handleTextMessage(session,new TextMessage(s));}
 void start(){event("{\"type\":\"start\",\"token\":\"valid\",\"subjectId\":\"owned\",\"kind\":\"SIMULATION\",\"consent\":true}");}
 @Test void FR_IMM_01_voiceUsesAuthenticatedOwnerAndOnlyStoredInterviewerText()throws Exception{when(voice.recognize(any())).thenAnswer(i->{assertEquals("user1",com.interviewos.ai.ModelContext.user());return channel;});when(voice.speak(anyString(),any())).thenAnswer(i->{assertEquals("user1",com.interviewos.ai.ModelContext.user());return (AutoCloseable)()->{};});event("{\"type\":\"start\",\"token\":\"valid\",\"subjectId\":\"owned\",\"kind\":\"IMMERSIVE\",\"consent\":true}");event("{\"type\":\"speak\",\"text\":\"untrusted arbitrary text\"}");verify(voice,timeout(2000)).speak(eq("请介绍你的项目"),any());assertNull(com.interviewos.ai.ModelContext.user());}
 @Test void FR_VOICE_01_noAudioWithoutExplicitConsent()throws Exception{event("{\"type\":\"start\",\"token\":\"valid\",\"consent\":false}");verify(voice,never()).recognize(any());verify(session).close();}
 @Test void FR_PERSONA_02_storedRoundVoiceIsUsedForReadAloud(){
  var config=com.interviewos.coaching.InterviewerProfiles.defaults(1);
  when(store.read(any())).thenReturn(Map.of("status","ACTIVE","roundConfigs",List.of(config),"stageIndex",0,"deck",List.of(Map.of("round",1,"persona","peer")),"question",Map.of("text","请介绍你的项目")));
  event("{\"type\":\"start\",\"token\":\"valid\",\"subjectId\":\"owned\",\"kind\":\"IMMERSIVE\",\"consent\":true}");event("{\"type\":\"speak\"}");
  verify(voice,timeout(2000)).speak(eq("请介绍你的项目"),eq("wenrounansheng"),any());
 }
 @Test void FR_IMM_01_speakWithMessageIdReadsMatchingInterviewerFollowupAndRejectsCandidateMessage()throws Exception{
  when(voice.speak(anyString(),any())).thenReturn((AutoCloseable)()->{});
  when(store.read(any())).thenReturn(Map.of(
   "status","ACTIVE",
   "question",Map.of("id","q-1","text","初始问题"),
   "messages",List.of(
    Map.of("id","m-cand","role","CANDIDATE","text","候选人自己的回答不应被当作面试官朗读"),
    Map.of("id","m-follow","role","INTERVIEWER","text","你刚才提到游标分页，能具体说说联合索引顺序吗？")
   )
  ));
  event("{\"type\":\"start\",\"token\":\"valid\",\"subjectId\":\"owned\",\"kind\":\"IMMERSIVE\",\"consent\":true}");
  event("{\"type\":\"speak\",\"messageId\":\"m-follow\"}");
  verify(voice,timeout(2000)).speak(eq("你刚才提到游标分页，能具体说说联合索引顺序吗？"),any());
  event("{\"type\":\"speak\",\"messageId\":\"m-cand\"}");
  verify(voice,never()).speak(contains("候选人自己"),any());
  verify(session).close();
 }
 @Test void FR_VOICE_02_authenticationAndOwnershipPrecedeProviderConnection(){when(jwt.parse("bad")).thenThrow(new IllegalArgumentException());event("{\"type\":\"start\",\"token\":\"bad\",\"consent\":true}");verify(voice,never()).recognize(any());}
 @Test void FR_VOICE_02_validPcmIsForwardedAndInvalidAudioCloses()throws Exception{start();event("{\"type\":\"audio\",\"audio\":\"AAAAAA==\"}");verify(channel).audio("AAAAAA==");event("{\"type\":\"audio\",\"audio\":\"bad base64\"}");verify(channel).close();verify(session).close();}
 @Test void FR_VOICE_03_logoutInvalidatesOpenConnection()throws Exception{start();when(jwt.parse("valid")).thenThrow(new IllegalArgumentException("revoked"));event("{\"type\":\"audio\",\"audio\":\"AAAAAA==\"}");verify(channel,never()).audio(anyString());verify(channel).close();}
 @Test void FR_VOICE_02_revokingConsentTerminatesAnOpenConnection(){start();handler.expire();verify(channel).close();}
 @Test void FR_VOICE_02_rejectedSecondSocketDoesNotRevokeFirstConsent()throws Exception{start();WebSocketSession other=mock(WebSocketSession.class);when(other.getId()).thenReturn("socket2");when(other.isOpen()).thenReturn(true);handler.afterConnectionEstablished(other);handler.handleTextMessage(other,new TextMessage("{\"type\":\"start\",\"token\":\"valid\",\"subjectId\":\"owned\",\"kind\":\"SIMULATION\",\"consent\":true}"));verify(consent,never()).revoke(anyString(),anyString());verify(channel,never()).close();}
}
