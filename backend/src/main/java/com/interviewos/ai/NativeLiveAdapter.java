package com.interviewos.ai;

import com.fasterxml.jackson.databind.*;
import com.interviewos.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;

/** FR-LIVE-01/03: StepAudio native duplex, PCM24k, interruption and server-side credentials. */
@Component
public class NativeLiveAdapter implements LiveVoicePort {
    private final ModelProfiles profiles; private final ObjectMapper mapper; private final String defaultKey,voiceKey,provider,model;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    public NativeLiveAdapter(ModelProfiles profiles,ObjectMapper mapper,@Value("${interviewos.llm.api-key:}")String key,@Value("${interviewos.voice.api-key:}")String voiceKey,@Value("${interviewos.llm.provider:stepfun}")String provider,@Value("${interviewos.live.model:stepaudio-3-realtime-preview}")String model){this.profiles=profiles;this.mapper=mapper;this.defaultKey=key;this.voiceKey=voiceKey;this.provider=provider;this.model=model;}
    private ModelProfiles.Connection connection(){var c=profiles.resolve(ModelContext.user(),"live");if(c!=null){LiveProtocol.resolve(c.provider,c.baseUrl,c.model);return c;}var v=profiles.resolve(ModelContext.user(),"voice");String key=v!=null?v.key:!voiceKey.isBlank()?voiceKey:"stepfun".equals(provider)?defaultKey:"";return new ModelProfiles.Connection("stepfun","https://api.stepfun.com/v1",key,model,"json");}
    public Map<String,Object> status(){var c=connection();var p=LiveProtocol.resolve(c.provider,c.baseUrl,c.model);return Map.of("configured",!c.key.isBlank(),"provider",c.provider,"providerName",p.label(),"model",c.model,"inputSampleRate",p.inputRate(),"sampleRate",24000,"autoOpening",p!=LiveProtocol.QWEN,"voices",p.voices(),"note",p==LiveProtocol.QWEN?"千问接入待你的账号实测；连接后请说“你好，开始面试”。":"独立的原生实时语音模型；评分仍使用训练与评分配置。");}
    public Channel connect(String instructions,String voice,Consumer<Map<String,Object>> events){var c=connection();var p=LiveProtocol.resolve(c.provider,c.baseUrl,c.model);if(c.key.isBlank())throw ApiException.conflict("尚未配置 Live 密钥，请前往模型设置");if(p.voices().stream().noneMatch(v->v.get("id").equals(voice)))throw ApiException.badRequest("声音与当前供应商不匹配，请刷新页面后重试");
        Session s=new Session(p,instructions,voice,events);try{s.ws=http.newWebSocketBuilder().header("Authorization","Bearer "+c.key).buildAsync(p.endpoint(c),s).orTimeout(18,TimeUnit.SECONDS).join();if(s.closed)s.ws.abort();return s;}catch(Exception e){s.close();throw ApiException.badRequest(p.label()+" Live 连接失败，请检查密钥、模型权限和网络");}}
    class Session implements Channel,WebSocket.Listener {
        private final Consumer<Map<String,Object>> events;private final String instructions,voice;private final StringBuilder buffer=new StringBuilder();
        private final LiveProtocol protocol;private final Set<String> cancelled=ConcurrentHashMap.newKeySet();private volatile WebSocket ws;private volatile boolean closed,ready,responding,muted;private volatile String response="",item="";
        private final java.util.concurrent.atomic.AtomicInteger pendingSends=new java.util.concurrent.atomic.AtomicInteger();
        private CompletableFuture<WebSocket> sends=CompletableFuture.completedFuture(null);
        Session(LiveProtocol protocol,String instructions,String voice,Consumer<Map<String,Object>> events){this.protocol=protocol;this.instructions=instructions;this.voice=voice;this.events=events;}
        public void onOpen(WebSocket socket){this.ws=socket;if(closed){socket.abort();return;}socket.request(1);}
        private synchronized void send(Map<String,Object> e){if(closed||ws==null)return;try{var event=new LinkedHashMap<>(e);event.putIfAbsent("event_id","live-"+UUID.randomUUID());String json=mapper.writeValueAsString(event);if(pendingSends.incrementAndGet()>64){pendingSends.decrementAndGet();fail("Live 网络发送积压，请重连");return;}sends=sends.thenCompose(ignored->ws.sendText(json,true)).whenComplete((v,ex)->pendingSends.decrementAndGet());sends.exceptionally(ex->{fail("Live 网络中断，请重新连接");return null;});}catch(Exception ex){fail("Live 事件发送失败");}}
        private void emit(Map<String,Object> e){if(!closed)events.accept(e);}
        private void fail(String message){if(closed)return;emit(Map.of("type","error","message",message));close();}
        public CompletionStage<?> onText(WebSocket socket,CharSequence data,boolean last){if(closed)return null;buffer.append(data);if(buffer.length()>2_000_000){fail("Live 响应超过限制");return null;}if(last){try{handle(mapper.readTree(buffer.toString()));}catch(Exception e){fail("Live 处理异常，已保存的文字可在对话中查看");}finally{buffer.setLength(0);}}socket.request(1);return null;}
        private void handle(JsonNode e){String type=e.path("type").asText(),rid=e.path("response_id").asText(),iid=e.path("item_id").asText();
            switch(type){
                case "session.created" -> send(Map.of("type","session.update","session",protocol.session(instructions,voice)));
                case "session.updated" -> {if(!ready){ready=true;emit(Map.of("type","ready","sampleRate",24000,"inputSampleRate",protocol.inputRate(),"autoOpening",protocol!=LiveProtocol.QWEN));if(protocol!=LiveProtocol.QWEN){send(Map.of("type","conversation.item.create","item",Map.of("type","message","role","user","content",List.of(Map.of("type","input_text","text","请根据当前环节和已有对话，向我提出当前的问题。")))));send(Map.of("type","response.create"));}}}
                case "input_audio_buffer.speech_started" -> {emit(Map.of("type","speech.started","itemId",iid));}
                case "input_audio_buffer.speech_stopped" -> emit(Map.of("type","speech.stopped","itemId",iid));
                case "input_audio_buffer.committed" -> emit(Map.of("type","input.committed","itemId",iid));
                case "conversation.item.input_audio_transcription.completed" -> {String text=e.path("transcript").asText();if(!text.isBlank())emit(Map.of("type","candidate.final","itemId",iid,"text",text));}
                case "response.created" -> {responding=true;response=e.path("response").path("id").asText();item="";emit(Map.of("type","response.started","responseId",response));}
                case "response.audio.delta", "response.output_audio.delta" -> {item=iid;if(!cancelled.contains(rid))emit(Map.of("type","audio.delta","itemId",iid,"responseId",rid,"audio",e.path("delta").asText()));}
                case "response.audio_transcript.delta", "response.output_audio_transcript.delta" -> {if(!cancelled.contains(rid))emit(Map.of("type","interviewer.partial","itemId",iid,"responseId",rid,"delta",e.path("delta").asText()));}
                case "response.audio_transcript.done", "response.output_audio_transcript.done" -> {if(!cancelled.contains(rid)){String text=e.path("transcript").asText();if(!text.isBlank())emit(Map.of("type","interviewer.final","itemId",iid,"responseId",rid,"text",text));}}
                case "response.done", "response.cancelled" -> {String done=e.path("response").path("id").asText(rid);if(done.equals(response)||done.isBlank())responding=false;emit(Map.of("type","response.done","responseId",done));if("failed".equals(e.path("response").path("status").asText()))fail("Live 本轮生成失败，请重新连接");}
                case "conversation.item.input_audio_transcription.failed" -> emit(Map.of("type","warning","message","本段声音未能转写，请重新说一遍；未转写的内容不会计分。"));
                case "error" -> {String code=e.path("error").path("code").asText();String event=e.path("error").path("event_id").asText();if(event.startsWith("cancel-")||event.startsWith("truncate-"))return;fail(protocol.label()+" Live 返回错误，请检查模型权限或重新连接"+(code.matches("[A-Za-z0-9_-]{1,60}")?"（"+code+"）":""));}
                default -> { /* Never forward provider reasoning or arbitrary provider data. */ }
            }
        }
        public void audio(String base64){if(ready&&!muted)send(Map.of("type","input_audio_buffer.append","audio",base64));}
        public synchronized void interrupt(String itemId,int playedMs){if(responding){cancelled.add(response);send(Map.of("type","response.cancel","event_id","cancel-"+UUID.randomUUID()));}if(protocol!=LiveProtocol.QWEN&&!itemId.isBlank())send(Map.of("type","conversation.item.truncate","event_id","truncate-"+UUID.randomUUID(),"item_id",itemId,"content_index",0,"audio_end_ms",Math.max(0,Math.min(playedMs,300000))));}
        public void mute(boolean value){muted=value;if(value)send(Map.of("type","input_audio_buffer.clear"));}
        public CompletionStage<?> onClose(WebSocket socket,int code,String reason){if(!closed){emit(Map.of("type","error","message","Live 连接已结束，可重新连接继续本场面试"));close();}return null;}
        public void onError(WebSocket socket,Throwable e){fail("Live 网络中断，可重新连接继续本场面试");}
        public void close(){closed=true;if(ws!=null)ws.abort();}
    }
}
