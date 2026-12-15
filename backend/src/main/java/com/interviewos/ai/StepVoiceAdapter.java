package com.interviewos.ai;
import com.fasterxml.jackson.databind.*;
import com.interviewos.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.*;

/** FR-VOICE-01/02: StepFun streaming ASR + streaming TTS, while interview reasoning remains Step 5. */
@Component
public class StepVoiceAdapter implements VoicePort {
    private final ObjectMapper mapper;private final String key,asrModel,ttsModel,voice;
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    public StepVoiceAdapter(ObjectMapper mapper,@Value("${interviewos.llm.api-key:}") String key,
            @Value("${interviewos.voice.asr-model:stepaudio-2.5-asr-stream}") String asrModel,
            @Value("${interviewos.voice.tts-model:stepaudio-3-tts}") String ttsModel,
            @Value("${interviewos.voice.voice:cixingnansheng}") String voice){this.mapper=mapper;this.key=key;this.asrModel=asrModel;this.ttsModel=ttsModel;this.voice=voice;}
    @org.springframework.beans.factory.annotation.Autowired(required=false) private ModelProfiles profiles;
    @Value("${interviewos.llm.provider:stepfun}") private String llmProvider="stepfun";
    @Value("${interviewos.voice.api-key:}") private String voiceKey="";
    private String selectedKey(){var c=profiles==null?null:profiles.resolve(ModelContext.user(),"voice");if(c!=null)return c.key;return !voiceKey.isBlank()?voiceKey:("stepfun".equals(llmProvider)?key:"");}
    public boolean configured(){String selected=selectedKey();return selected!=null&&!selected.isBlank();}
    private void require(){if(!configured())throw ApiException.conflict("尚未配置阶跃语音服务，请使用文字作答");}
    private void send(WebSocket ws,Map<String,Object> event){try{ws.sendText(mapper.writeValueAsString(event),true).join();}catch(Exception e){throw new IllegalStateException("Voice transport unavailable");}}
    private abstract class Listener implements WebSocket.Listener {
        private final StringBuilder buffer=new StringBuilder();private final Consumer<Map<String,Object>> events;
        Listener(Consumer<Map<String,Object>> events){this.events=events;}
        public void onOpen(WebSocket ws){ws.request(1);}
        public CompletionStage<?> onText(WebSocket ws,CharSequence data,boolean last){
            buffer.append(data);if(buffer.length()>8_000_000){ws.abort();error("语音数据超过限制，请重连");return null;}
            if(last){try{handle(ws,mapper.readTree(buffer.toString()));}catch(Exception e){error("语音服务返回异常，请重连或使用文字");}finally{buffer.setLength(0);}}
            ws.request(1);return null;
        }
        protected abstract void handle(WebSocket ws,JsonNode e);
        void error(String message){events.accept(Map.of("type","error","message",message));}
        public void onError(WebSocket ws,Throwable error){error("语音连接中断，请重连或使用文字");}
        public CompletionStage<?> onClose(WebSocket ws,int code,String reason){events.accept(Map.of("type","provider.closed"));return null;}
    }
    public Channel recognize(Consumer<Map<String,Object>> events){require();String key=selectedKey();
        var ws=client.newWebSocketBuilder().header("Authorization","Bearer "+key).connectTimeout(Duration.ofSeconds(12))
                .buildAsync(URI.create("wss://api.stepfun.com/v1/realtime/asr/stream"),new Listener(events){
                    protected void handle(WebSocket socket,JsonNode e){String type=e.path("type").asText();
                        if(type.equals("session.created"))send(socket,Map.of("event_id",UUID.randomUUID().toString(),"type","session.update","session",Map.of("audio",Map.of("input",Map.of(
                                "format",Map.of("type","pcm","codec","pcm_s16le","rate",16000,"bits",16,"channel",1),
                                "transcription",Map.of("model",asrModel,"language","zh","full_rerun_on_commit",true,"enable_itn",true),
                                "turn_detection",Map.of("type","server_vad","silence_duration_ms",900,"threshold",0.6))))));
                        else if(type.equals("session.updated"))events.accept(Map.of("type","ready","sampleRate",16000));
                        else if(type.endsWith("transcription.delta"))events.accept(Map.of("type","transcript.partial","itemId",e.path("item_id").asText(),"text",e.path("text").asText()+e.path("stash").asText()));
                        else if(type.endsWith("transcription.completed"))events.accept(Map.of("type","transcript.final","itemId",e.path("item_id").asText(),"text",e.path("transcript").asText()));
                        else if(type.equals("input_audio_buffer.speech_started"))events.accept(Map.of("type","speech.started"));
                        else if(type.equals("error"))error("语音识别暂不可用，请检查阶跃语音权限、额度或网络后重连");
                    }
                }).orTimeout(15,TimeUnit.SECONDS).join();
        return new Channel(){public void audio(String audio){send(ws,Map.of("event_id",UUID.randomUUID().toString(),"type","input_audio_buffer.append","audio",audio));}public void commit(){/* server VAD commits at silence; no duplicate commit. */}public void close(){ws.abort();}};
    }
    public AutoCloseable speak(String text,Consumer<Map<String,Object>> events){return speak(text,null,events);}
    public AutoCloseable speak(String text,String selectedVoice,Consumer<Map<String,Object>> events){require();String key=selectedKey();String outputVoice=selectedVoice==null||selectedVoice.isBlank()?voice:selectedVoice;
        var ws=client.newWebSocketBuilder().header("Authorization","Bearer "+key).connectTimeout(Duration.ofSeconds(12))
                .buildAsync(URI.create("wss://api.stepfun.com/v1/realtime/audio?model="+URLEncoder.encode(ttsModel,java.nio.charset.StandardCharsets.UTF_8)),new Listener(events){
                    protected void handle(WebSocket socket,JsonNode e){String type=e.path("type").asText();String sid=e.path("data").path("session_id").asText();
                        if(type.equals("tts.connection.done"))send(socket,Map.of("type","tts.create","data",Map.of("session_id",sid,"voice_id",outputVoice,"response_format","wav","sample_rate",24000,"mode","sentence")));
                        else if(type.equals("tts.response.created")){for(int start=0;start<text.length();start+=900)send(socket,Map.of("type","tts.text.delta","data",Map.of("session_id",sid,"text",text.substring(start,Math.min(start+900,text.length())))));send(socket,Map.of("type","tts.text.done","data",Map.of("session_id",sid)));}
                        else if(type.equals("tts.response.audio.delta"))events.accept(Map.of("type","audio.delta","audio",e.path("data").path("audio").asText()));
                        else if(type.equals("tts.response.audio.done"))events.accept(Map.of("type","audio.done"));
                        else if(type.contains("error"))error("朗读暂不可用，可以继续阅读屏幕上的问题");
                    }
                }).orTimeout(15,TimeUnit.SECONDS).join();
        return ws::abort;
    }
}
