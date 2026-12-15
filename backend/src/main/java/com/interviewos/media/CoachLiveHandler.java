package com.interviewos.media;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.*;
import com.interviewos.coaching.*;
import com.interviewos.common.ApiException;
import com.interviewos.consent.ConsentService;
import com.interviewos.identity.AuthUser;
import com.interviewos.security.JwtService;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/** FR-LIVE-02/03: opt-in audio relay, owned room leases, bounded sessions and durable transcripts. */
@Component
public class CoachLiveHandler extends TextWebSocketHandler {
    private final LiveVoicePort voice;private final LiveInterviewService live;private final CoachJobs quota;private final ObjectMapper mapper;private final JwtService jwt;private final ConsentService consent;
    private final Map<String,Connection> connections=new ConcurrentHashMap<>();
    public CoachLiveHandler(LiveVoicePort voice,LiveInterviewService live,CoachJobs quota,ObjectMapper mapper,JwtService jwt,ConsentService consent){this.voice=voice;this.live=live;this.quota=quota;this.mapper=mapper;this.jwt=jwt;this.consent=consent;}
    private static class Connection {WebSocketSession socket;AuthUser user;String token,subject,lease=UUID.randomUUID().toString();LiveVoicePort.Channel channel;final Instant started=Instant.now();boolean closed,consented,leased,deliveryExempt;long bytes;Map<String,Object> context,pendingTelemetry;final InterviewerTurnPolicy turnPolicy=new InterviewerTurnPolicy();final Map<String,Map<String,Object>> inputs=new LinkedHashMap<>();final Set<String> interrupted=new HashSet<>();final Map<String,Long> audioBytes=new HashMap<>();}
    @Override public synchronized void afterConnectionEstablished(WebSocketSession socket)throws Exception {if(connections.size()>=16){socket.close(CloseStatus.POLICY_VIOLATION);return;}socket.setTextMessageSizeLimit(40000);var c=new Connection();c.socket=socket;connections.put(socket.getId(),c);}
    private void emit(Connection c,Map<String,Object> event){synchronized(c){if(c.closed||!c.socket.isOpen())return;try{c.socket.sendMessage(new TextMessage(mapper.writeValueAsString(event)));}catch(Exception ex){close(c);}}}
    private void error(Connection c,Exception e){emit(c,Map.of("type","error","message",e instanceof ApiException?e.getMessage():"Live 连接中断，已保存的发言可在对话中查看"));close(c);}
    @Override public void handleTextMessage(WebSocketSession socket,TextMessage message){var c=connections.get(socket.getId());if(c==null)return;try{var e=mapper.readTree(message.getPayload());String type=e.path("type").asText();if(c.user==null){if(!"start".equals(type)||!e.path("consent").asBoolean())throw ApiException.forbidden("请先同意 Live 语音处理");c.token=e.path("token").asText();c.user=jwt.parse(c.token);c.subject=e.path("subjectId").asText();if(e.has("expectedProvider")){var config=ModelContext.as(c.user.id(),voice::status);if(!e.path("expectedProvider").asText().equals(config.get("provider"))||!e.path("expectedModel").asText().equals(config.get("model")))throw ApiException.conflict("语音供应商配置已改变，请刷新页面后重新确认");}synchronized(connections){if(connections.values().stream().filter(x->x.user!=null&&x.user.id().equals(c.user.id())).count()>1)throw ApiException.conflict("请先关闭其他窗口的 Live");}c.context=new LinkedHashMap<>(live.acquire(c.user,c.subject,c.lease));c.leased=true;var config=ModelContext.as(c.user.id(),voice::status);boolean allow=e.path("allowInterviewerInterrupt").asBoolean(false)&&"stepfun".equals(config.get("provider"));c.turnPolicy.enable(allow);c.deliveryExempt=e.path("deliveryExempt").asBoolean(false);c.context.put("allowInterviewerInterrupt",allow);String selectedVoice=InterviewerProfiles.voice(c.context,(String)config.get("provider"),e.path("voice").asText(""));if(e.has("expectedRound")&&e.path("expectedRound").asInt()!=CoachStore.num(c.context.get("round")))throw ApiException.conflict("面试已进入下一轮，请刷新房间后重连");consent.submit(c.user,"VOICE",true,false,true,false,false);c.consented=true;emit(c,Map.of("type","interviewer.profile","profile",c.context.getOrDefault("interviewerProfile",Map.of()),"voice",selectedVoice));var channel=ModelContext.as(c.user.id(),()->voice.connect(live.instructions(c.context),selectedVoice,event->provider(c,event)));synchronized(c){if(c.closed)channel.close();else c.channel=channel;}return;}
            jwt.parse(c.token);if(c.closed)return;
            switch(type){case "audio" -> {String audio=e.path("audio").asText();byte[] b=Base64.getDecoder().decode(audio);if(b.length==0||b.length>12000||b.length%2!=0)throw ApiException.badRequest("Live 音频分片无效");c.bytes+=b.length;if(c.bytes>135_000_000)throw ApiException.badRequest("Live 已达到本次时长上限");if(c.channel!=null)c.channel.audio(audio);}
                case "interrupt" -> {String item=e.path("itemId").asText();int ms=e.path("playedMs").asInt(0);synchronized(c){if(!item.isBlank()&&c.audioBytes.containsKey(item)){c.interrupted.add(item);live.interrupted(c.user,c.subject,c.lease,item);ms=(int)Math.min(Math.max(0,ms),c.audioBytes.get(item)/48);}else{item="";ms=0;}if(c.channel!=null)c.channel.interrupt(item,ms);}}
                case "hold" -> {c.turnPolicy.defer(System.currentTimeMillis());emit(c,Map.of("type","warning","message","已延后主动追问，你可以继续说明。"));}
                case "delivery.telemetry" -> {
                    var node=e.path("telemetry");
                    if(node.isObject()){
                        @SuppressWarnings("unchecked")
                        Map<String,Object> tel=mapper.convertValue(node,LinkedHashMap.class);
                        c.pendingTelemetry=tel;
                    }
                }
                case "mute" -> {if(e.path("muted").asBoolean())c.turnPolicy.speechStopped();if(c.channel!=null)c.channel.mute(e.path("muted").asBoolean());}
                case "stop" -> close(c);
                default -> throw ApiException.badRequest("不支持的 Live 事件");}
        }catch(Exception e){error(c,e);}}
    private void provider(Connection c,Map<String,Object> event){synchronized(c){if(c.closed)return;try{String type=Objects.toString(event.get("type"),""),item=Objects.toString(event.get("itemId"),"");
            switch(type){
                case "speech.stopped" -> c.turnPolicy.speechStopped();
                case "response.started" -> {boolean talking=c.turnPolicy.talking();if(!c.turnPolicy.permit(System.currentTimeMillis())){if(c.channel!=null)c.channel.interrupt("",0);return;}if(talking)emit(c,Map.of("type","interviewer.interjection","message","面试官提出了一个补充问题；你可以打断并继续说明。"));}
                case "speech.started", "input.committed" -> {if("speech.started".equals(type))c.turnPolicy.speechStarted(System.currentTimeMillis());if(!c.inputs.containsKey(item)){if(c.inputs.size()>=120)throw ApiException.badRequest("本场对话已达上限");c.inputs.put(item,live.snapshot(c.user,c.subject,c.lease));}}
                case "candidate.final" -> {var context=c.inputs.remove(item);var tel=c.pendingTelemetry;c.pendingTelemetry=null;var ctx=context==null?c.context:context;if(tel==null&&!c.deliveryExempt)live.candidate(c.user,c.subject,c.lease,item,(String)event.get("text"),ctx,()->quota.reserve(c.user));else live.candidate(c.user,c.subject,c.lease,item,(String)event.get("text"),ctx,()->quota.reserve(c.user),tel,c.deliveryExempt);emit(c,Map.of("type","room.changed"));}
                case "interviewer.final" -> {if(c.interrupted.contains(item))return;live.interviewer(c.user,c.subject,c.lease,item,(String)event.get("text"));c.context=live.snapshot(c.user,c.subject,c.lease);emit(c,Map.of("type","room.changed"));}
                case "audio.delta" -> {if(c.interrupted.contains(item))return;c.audioBytes.merge(item,(long)Base64.getDecoder().decode((String)event.get("audio")).length,Long::sum);}
                case "interviewer.partial" -> {if(c.interrupted.contains(item))return;}
                default -> { }
            }
            emit(c,event);if("error".equals(type))close(c);
        }catch(Exception e){error(c,e);}}}
    private void close(Connection c){synchronized(c){if(c.closed)return;c.closed=true;if(c.channel!=null)c.channel.close();connections.remove(c.socket.getId());try{if(c.leased)live.release(c.user,c.subject,c.lease);}catch(Exception ignored){}try{if(c.consented)consent.revoke(c.user.id(),"VOICE");}catch(Exception ignored){}try{if(c.socket.isOpen())c.socket.close();}catch(Exception ignored){}}}
    @Override public void afterConnectionClosed(WebSocketSession socket,CloseStatus status){var c=connections.get(socket.getId());if(c!=null)close(c);}
    @Scheduled(fixedDelay=5000) public void expire(){for(var c:connections.values())try{if(Instant.now().isAfter(c.started.plusSeconds(c.user==null?10:2700))){emit(c,Map.of("type","error","message","Live 本次连接已到时，请重新连接"));close(c);}else if(c.user!=null&&c.leased){jwt.parse(c.token);if(consent.current(c.user.id(),"VOICE")==null)close(c);else live.heartbeat(c.user,c.subject,c.lease);}}catch(Exception e){error(c,e);}}
    @jakarta.annotation.PreDestroy public void destroy(){connections.values().forEach(this::close);}
}
