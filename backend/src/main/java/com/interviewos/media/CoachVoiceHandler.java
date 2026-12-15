package com.interviewos.media;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.VoicePort;
import com.interviewos.coaching.*;
import com.interviewos.common.*;
import com.interviewos.identity.*;
import com.interviewos.security.JwtService;
import org.springframework.stereotype.Component;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;

/** FR-VOICE-02/03: consented, authenticated, scoped, bounded and non-recorded audio relay. */
@Component
public class CoachVoiceHandler extends TextWebSocketHandler {
    private final VoicePort voice;private final ObjectMapper mapper;private final JwtService jwt;private final CoachStore store;private final com.interviewos.consent.ConsentService consent;
    private final Map<String,Connection> connections=new ConcurrentHashMap<>();
    private final ExecutorService speech=Executors.newFixedThreadPool(2);private final Semaphore speechSlots=new Semaphore(2);
    public CoachVoiceHandler(VoicePort voice,ObjectMapper mapper,JwtService jwt,CoachStore store,com.interviewos.consent.ConsentService consent){this.voice=voice;this.mapper=mapper;this.jwt=jwt;this.store=store;this.consent=consent;}
    private static class Connection {WebSocketSession socket;AuthUser user;String token,subject,kind;Instant started=Instant.now();VoicePort.Channel asr;AutoCloseable tts;long bytes;int speechCount;volatile int generation;volatile boolean closed;boolean consented;}
    @Override public void afterConnectionEstablished(WebSocketSession session)throws Exception{if(connections.size()>=32){session.close(CloseStatus.POLICY_VIOLATION);return;}session.setTextMessageSizeLimit(65536);Connection c=new Connection();c.socket=session;connections.put(session.getId(),c);}
    private void emit(Connection c,Map<String,Object> event){synchronized(c){if(c.closed||!c.socket.isOpen())return;try{c.socket.sendMessage(new TextMessage(mapper.writeValueAsString(event)));}catch(Exception e){close(c);}}}
    @Override public void handleTextMessage(WebSocketSession session,TextMessage message){Connection c=connections.get(session.getId());if(c==null)return;
        try{var e=mapper.readTree(message.getPayload());String type=e.path("type").asText();
            if(c.user==null){if(!type.equals("start")||!e.path("consent").asBoolean(false))throw ApiException.forbidden("请先同意语音处理");
                c.token=e.path("token").asText();c.user=jwt.parse(c.token);c.subject=e.path("subjectId").asText();c.kind=e.path("kind").asText();
                if(!Set.of("PRACTICE","SIMULATION","IMMERSIVE").contains(c.kind))throw ApiException.badRequest("面试类型错误");
                var state=store.read(store.owned(c.user,c.subject,c.kind));if(!"ACTIVE".equals(state.get("status")))throw ApiException.conflict("请恢复面试后开启语音");
                if(connections.values().stream().filter(x->x.user!=null&&x.user.id().equals(c.user.id())).count()>1)throw ApiException.conflict("请先关闭其他窗口的语音");
                consent.submit(c.user,"VOICE",true,false,true,false,false); c.consented=true;
                c.asr=com.interviewos.ai.ModelContext.as(c.user.id(),()->voice.recognize(event->emit(c,event)));return;
            }
            jwt.parse(c.token);
            if(Instant.now().isAfter(c.started.plusSeconds(2700)))throw ApiException.conflict("语音已达到45分钟，请重新连接");
            if(type.equals("audio")){String audio=e.path("audio").asText();byte[] bytes=Base64.getDecoder().decode(audio);if(bytes.length>16000||bytes.length%2!=0)throw ApiException.badRequest("音频分片不正确");c.bytes+=bytes.length;if(c.bytes>90_000_000)throw ApiException.badRequest("音频超过单次上限");c.asr.audio(audio);}
            else if(type.equals("speak")){
                var state=store.read(store.owned(c.user,c.subject,c.kind));if(!"ACTIVE".equals(state.get("status")))throw ApiException.conflict("面试已暂停或结束");
                String messageId=e.path("messageId").asText("").trim();
                var target=ImmersiveSpeechService.resolveMessage(state,messageId,false);
                String question=target.text();
                if(++c.speechCount>140)throw ApiException.conflict("本次朗读次数已达上限");interrupt(c);int generation=c.generation;
                if(!speechSlots.tryAcquire())throw ApiException.conflict("语音服务繁忙，请稍后重试");
                Map<String,Object> profile=!target.profile().isEmpty()?target.profile():("IMMERSIVE".equals(c.kind)&&state.containsKey("roundConfigs")?InterviewerProfiles.effective(state):Map.of());
                String rawVoice="IMMERSIVE".equals(c.kind)?CoachStore.str(CoachStore.obj(profile.get("voices")),"stepfun"):"";
                String selectedVoice=rawVoice.isBlank()?null:rawVoice;
                java.util.function.Consumer<Map<String,Object>> events=event->{if(c.generation==generation&&!c.closed)emit(c,event);};
                speech.submit(()->{try{var channel=com.interviewos.ai.ModelContext.as(c.user.id(),()->selectedVoice==null?voice.speak(question,events):voice.speak(question,selectedVoice,events));synchronized(c){if(c.closed||c.generation!=generation)channel.close();else c.tts=channel;}}catch(Exception ex){emit(c,Map.of("type","error","message","朗读连接失败，请使用文字或重试"));}finally{speechSlots.release();}});
            }else if(type.equals("interrupt"))interrupt(c);
            else if(type.equals("stop"))close(c);
            else throw ApiException.badRequest("未知语音事件");
        }catch(Exception e){emit(c,Map.of("type","error","message",e instanceof ApiException?e.getMessage():"语音连接失败，请重连或切换文字作答"));close(c);}
    }
    private synchronized void interrupt(Connection c){c.generation++;if(c.tts!=null){try{c.tts.close();}catch(Exception ignored){}c.tts=null;}}
    private void close(Connection c){if(c.closed)return;c.closed=true;interrupt(c);if(c.asr!=null)c.asr.close();connections.remove(c.socket.getId());try{if(c.consented&&c.user!=null)consent.revoke(c.user.id(),"VOICE");}catch(Exception ignored){}try{if(c.socket.isOpen())c.socket.close();}catch(Exception ignored){}}
    @Override public void afterConnectionClosed(WebSocketSession s,CloseStatus status){var c=connections.get(s.getId());if(c!=null)close(c);}
    @Scheduled(fixedDelay=5000) public void expire(){for(var c:connections.values()){if((c.user==null&&Instant.now().isAfter(c.started.plusSeconds(10)))||Instant.now().isAfter(c.started.plusSeconds(2700)))close(c);else if(c.user!=null){try{jwt.parse(c.token);if(consent.current(c.user.id(),"VOICE")==null)close(c);}catch(Exception e){close(c);}}}}
    @jakarta.annotation.PreDestroy public void destroy(){connections.values().forEach(this::close);speech.shutdownNow();}
}
