package com.interviewos.ai;

import com.fasterxml.jackson.databind.*;
import com.interviewos.common.ApiException;
import org.junit.jupiter.api.*;
import java.net.http.WebSocket;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class NativeLiveAdapterTest {
    final ObjectMapper mapper=new ObjectMapper();
    ModelProfiles profiles; NativeLiveAdapter adapter; WebSocket ws; NativeLiveAdapter.Session session;
    final List<JsonNode> sent=new ArrayList<>(); final List<Map<String,Object>> received=new ArrayList<>();
    @BeforeEach void setup(){profiles=mock(ModelProfiles.class);adapter=new NativeLiveAdapter(profiles,mapper,"step-key","","stepfun","stepaudio-3-realtime-preview");ws=mock(WebSocket.class);when(ws.sendText(any(),eq(true))).thenAnswer(i->{sent.add(mapper.readTree(i.getArgument(0).toString()));return CompletableFuture.completedFuture(ws);});}
    void start(LiveProtocol p)throws Exception{session=adapter.new Session(p,"server instructions",p.voices().get(0).get("id"),received::add);session.onOpen(ws);event("{\"type\":\"session.created\"}");event("{\"type\":\"session.updated\"}");}
    void event(String json){session.onText(ws,json,true);}
    long count(String type){return sent.stream().filter(e->type.equals(e.path("type").asText())).count();}
    @Test void FR_LIVE_07_openAiUsesGaSchemaSemanticVadAndExplicitCancel()throws Exception{
        start(LiveProtocol.OPENAI);var s=sent.get(0).path("session");assertEquals("realtime",s.path("type").asText());assertEquals("audio",s.path("output_modalities").get(0).asText());var vad=s.path("audio").path("input").path("turn_detection");assertEquals("semantic_vad",vad.path("type").asText());assertEquals("low",vad.path("eagerness").asText());assertFalse(vad.path("interrupt_response").asBoolean());assertEquals(1,count("response.create"));
        event("{\"type\":\"input_audio_buffer.speech_started\",\"item_id\":\"speech\"}");assertEquals(0,count("response.cancel"));
    }
    @Test void FR_LIVE_07_stepOpeningAndMorePatientEndOfTurnRemainCompatible()throws Exception{
        start(LiveProtocol.STEP);assertEquals(1600,sent.get(0).path("session").path("turn_detection").path("silence_duration_ms").asInt());assertEquals(1,count("conversation.item.create"));assertEquals(1,count("response.create"));event("{\"type\":\"session.updated\"}");assertEquals(1,count("response.create"));
    }
    @Test void FR_LIVE_07_qwenUses16kInput24kOutputAndWaitsForGreeting()throws Exception{
        start(LiveProtocol.QWEN);var s=sent.get(0).path("session");assertEquals(16000,s.path("audio").path("input").path("format").path("sample_rate").asInt());assertEquals(24000,s.path("audio").path("output").path("format").path("sample_rate").asInt());assertEquals("semantic_vad",s.path("turn_detection").path("type").asText());assertEquals(0,count("conversation.item.create"));assertEquals(0,count("response.create"));assertEquals(false,received.get(0).get("autoOpening"));session.interrupt("item",100);assertEquals(0,count("conversation.item.truncate"));
    }
    @Test void FR_LIVE_06_cancelBeforeFirstAudioDropsLateAudioAndTranscriptButNextResponseWorks()throws Exception{
        start(LiveProtocol.OPENAI);event("{\"type\":\"response.created\",\"response\":{\"id\":\"r1\"}}");session.interrupt("",0);
        event("{\"type\":\"response.output_audio.delta\",\"response_id\":\"r1\",\"item_id\":\"a1\",\"delta\":\"AAAA\"}");
        event("{\"type\":\"response.output_audio_transcript.done\",\"response_id\":\"r1\",\"item_id\":\"a1\",\"transcript\":\"unheard\"}");assertTrue(received.stream().noneMatch(e->Set.of("audio.delta","interviewer.final").contains(e.get("type"))));
        event("{\"type\":\"response.created\",\"response\":{\"id\":\"r2\"}}");event("{\"type\":\"response.output_audio.delta\",\"response_id\":\"r2\",\"item_id\":\"a2\",\"delta\":\"AAAA\"}");assertTrue(received.stream().anyMatch(e->"audio.delta".equals(e.get("type"))&&"r2".equals(e.get("responseId"))));
        event("{\"type\":\"response.done\",\"response\":{\"id\":\"r1\",\"status\":\"cancelled\"}}");session.interrupt("a2",100);assertEquals(2,count("response.cancel"));
    }
    @Test void FR_LIVE_06_truncatesAudibleOlderItemEvenWhenLaterAudioArrived()throws Exception{
        start(LiveProtocol.STEP);event("{\"type\":\"response.audio.delta\",\"item_id\":\"later\",\"delta\":\"AAAA\"}");session.interrupt("audible",450);var truncate=sent.stream().filter(e->e.path("type").asText().equals("conversation.item.truncate")).findFirst().orElseThrow();assertEquals("audible",truncate.path("item_id").asText());assertEquals(450,truncate.path("audio_end_ms").asInt());
    }
    @Test void FR_LIVE_01_muteClearsInputAndDoesNotForwardAudioUntilResumed()throws Exception{
        start(LiveProtocol.STEP);session.audio("AAAA");session.mute(true);session.audio("AAAA");assertEquals(1,count("input_audio_buffer.append"));assertEquals(1,count("input_audio_buffer.clear"));session.mute(false);session.audio("AAAA");assertEquals(2,count("input_audio_buffer.append"));session.close();session.audio("AAAA");assertEquals(2,count("input_audio_buffer.append"));
    }
    @Test void FR_LIVE_07_failureIsVisibleWithoutForwardingProviderSecrets()throws Exception{
        start(LiveProtocol.OPENAI);event("{\"type\":\"conversation.item.input_audio_transcription.failed\",\"error\":{\"message\":\"secret\"}}");assertEquals("warning",received.get(received.size()-1).get("type"));event("{\"type\":\"error\",\"error\":{\"code\":\"unauthorized\",\"message\":\"secret-key\"}}");assertFalse(received.toString().contains("secret"));verify(ws).abort();
    }
    @Test void FR_LIVE_07_routesOnlyOfficialAudioProtocolsAndNeverExposesKey(){
        assertEquals(LiveProtocol.OPENAI,LiveProtocol.resolve("openai","https://api.openai.com/v1","gpt-realtime-2.1"));assertEquals(LiveProtocol.QWEN,LiveProtocol.resolve("qwen-live","https://workspace.cn-beijing.maas.aliyuncs.com/api-ws/v1","qwen3.8-omni-flash-realtime"));
        for(String url:List.of("https://api.openai.com.evil.test/v1","http://api.openai.com/v1","https://api.openai.com:444/v1"))assertThrows(ApiException.class,()->LiveProtocol.resolve("openai",url,"gpt-realtime-2.1"));
        assertFalse(LiveProtocol.supports("openai","https://api.openai.com/v1","gpt-5"));assertFalse(LiveProtocol.supports("qwen-live","https://workspace.cn-beijing.maas.aliyuncs.com.evil.test/api-ws/v1","qwen3.8-omni-flash-realtime"));
        when(profiles.resolve("owner","live")).thenReturn(new ModelProfiles.Connection("openai","https://api.openai.com/v1","private-key","gpt-realtime-2.1","json"));var status=ModelContext.as("owner",adapter::status);assertEquals("OpenAI",status.get("providerName"));assertFalse(status.toString().contains("private-key"));assertEquals("stepfun",adapter.status().get("provider"));
    }
}
