package com.interviewos.coaching;

import com.interviewos.ai.*;
import com.interviewos.common.ApiException;
import com.interviewos.identity.AuthUser;
import org.springframework.stereotype.Service;
import java.io.ByteArrayOutputStream;
import java.util.*;
import java.util.concurrent.*;

/** FR-PERSONA-02: bounded, authenticated voice samples; no microphone or personal material. */
@Service
public class VoicePreviewService {
    private final LiveVoicePort live;private final CoachJobs quota;private final Semaphore slots=new Semaphore(2);
    public VoicePreviewService(LiveVoicePort live,CoachJobs quota){this.live=live;this.quota=quota;}
    public record Input(String voice,String avatarId,String style){}
    public Map<String,Object> preview(AuthUser user,Input input){
        var look=InterviewerProfiles.avatar(Objects.toString(input.avatarId(),"lin"));String style=InterviewerProfiles.style(input.style());
        var status=ModelContext.as(user.id(),live::status);
        if(!Boolean.TRUE.equals(status.get("configured")))throw ApiException.conflict("请先配置实时语音服务，再试听音色");
        @SuppressWarnings("unchecked") var voices=(List<Map<String,String>>)status.get("voices");
        if(voices.stream().noneMatch(v->v.get("id").equals(input.voice())))throw ApiException.badRequest("音色与当前供应商不匹配");
        if("qwen-live".equals(status.get("provider")))throw ApiException.conflict("当前供应商需要语音输入才能开场，暂不支持无麦克风试听");
        if(!slots.tryAcquire())throw ApiException.conflict("正在准备其他试听，请稍后再试");
        LiveVoicePort.Channel channel=null;
        try {
            quota.reserve(user);var done=new CompletableFuture<Void>();var audio=new ByteArrayOutputStream();
            String sentence="你好，我是"+look.get("name")+"。我们会围绕你的岗位和经历交流，准备好就开始吧。";
            String instructions=InterviewBlueprint.instructions(Map.of("style",style))+"这是声音试听。只朗读以下句子一次，不要提问或补充内容："+sentence;
            channel=ModelContext.as(user.id(),()->live.connect(instructions,input.voice(),event->{synchronized(audio){
                try {switch(Objects.toString(event.get("type"),"")){
                    case "audio.delta"->{byte[] bytes=Base64.getDecoder().decode((String)event.get("audio"));if(audio.size()+bytes.length>960000)throw ApiException.badRequest("试听声音过长");audio.writeBytes(bytes);}
                    case "response.done"->done.complete(null);
                    case "error"->done.completeExceptionally(ApiException.badRequest(Objects.toString(event.get("message"),"试听失败")));
                    default->{}
                }}catch(Exception e){done.completeExceptionally(e);}
            }}));
            done.get(25,TimeUnit.SECONDS);
            synchronized(audio){if(audio.size()==0)throw ApiException.badRequest("供应商未返回试听声音，请检查音色权限");return Map.of("audio",Base64.getEncoder().encodeToString(audio.toByteArray()),"sampleRate",24000,"voice",input.voice(),"provider",status.get("provider"),"model",status.get("model"));}
        } catch(TimeoutException e){throw ApiException.badRequest("试听超时，请重试或更换语音服务");}
        catch(InterruptedException e){Thread.currentThread().interrupt();throw ApiException.badRequest("试听已取消");}
        catch(ExecutionException e){if(e.getCause() instanceof ApiException a)throw a;throw ApiException.badRequest("试听暂不可用");}
        finally {if(channel!=null)channel.close();slots.release();}
    }
}
