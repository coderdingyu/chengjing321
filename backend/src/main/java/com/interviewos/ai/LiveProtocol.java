package com.interviewos.ai;

import com.interviewos.common.ApiException;
import java.net.URI;
import java.util.*;

/** FR-LIVE-07: explicit provider protocols; a text-compatible endpoint is not a voice endpoint. */
public enum LiveProtocol {
    STEP, OPENAI, QWEN;
    public static LiveProtocol resolve(String provider,String base,String model) {
        if ("stepfun".equals(provider) && "https://api.stepfun.com/v1".equals(base) && model.matches("stepaudio-[A-Za-z0-9.-]*realtime[A-Za-z0-9.-]*")) return STEP;
        if ("openai".equals(provider) && "https://api.openai.com/v1".equals(base) && model.matches("gpt-realtime(?:-[A-Za-z0-9.-]+)?")) return OPENAI;
        if ("qwen-live".equals(provider) && base.matches("https://[A-Za-z0-9-]+\\.(cn-beijing|ap-southeast-1)\\.maas\\.aliyuncs\\.com/api-ws/v1") && model.matches("qwen3\\.(5|8)-omni-(plus|flash)-realtime(?:-[0-9-]+)?")) return QWEN;
        throw ApiException.badRequest("请选择支持的官方实时语音模型与地址：阶跃、OpenAI Realtime 或千问 Omni（业务空间地址）");
    }
    public static boolean supports(String provider,String base,String model) {try{resolve(provider,base,model);return true;}catch(ApiException e){return false;}}
    public int inputRate(){return this==QWEN?16000:24000;}
    public String label(){return switch(this){case STEP->"阶跃星辰";case OPENAI->"OpenAI";case QWEN->"阿里云百炼";};}
    public List<Map<String,String>> voices(){return switch(this){
        case STEP->List.of(Map.of("id","linjiajiejie","name","亲和女声"),Map.of("id","wenrounansheng","name","温柔男声"),Map.of("id","zhixingjiejie","name","知性女声"));
        case OPENAI->List.of(Map.of("id","marin","name","Marin · 清晰女声"),Map.of("id","cedar","name","Cedar · 沉稳男声"),Map.of("id","coral","name","Coral · 明亮女声"),Map.of("id","alloy","name","Alloy"),Map.of("id","ash","name","Ash"),Map.of("id","ballad","name","Ballad"),Map.of("id","echo","name","Echo"),Map.of("id","sage","name","Sage"),Map.of("id","shimmer","name","Shimmer"),Map.of("id","verse","name","Verse"));
        case QWEN->List.of(Map.of("id","Tina","name","Tina"));};}
    public URI endpoint(ModelProfiles.Connection c){return URI.create(c.baseUrl.replaceFirst("^https:","wss:")+"/realtime?model="+c.model);}
    public Map<String,Object> session(String instructions,String voice){
        if(this==OPENAI)return Map.of("type","realtime","instructions",instructions,"output_modalities",List.of("audio"),"audio",Map.of(
            "input",Map.of("format",Map.of("type","audio/pcm","rate",24000),"transcription",Map.of("model","gpt-4o-mini-transcribe","language","zh"),"noise_reduction",Map.of("type","near_field"),"turn_detection",Map.of("type","semantic_vad","eagerness","low","create_response",true,"interrupt_response",false)),
            "output",Map.of("format",Map.of("type","audio/pcm","rate",24000),"voice",voice)));
        if(this==QWEN)return Map.of("instructions",instructions,"modalities",List.of("text","audio"),"voice",voice,
            "audio",Map.of("input",Map.of("format",Map.of("type","pcm","sample_rate",16000)),"output",Map.of("format",Map.of("type","pcm","sample_rate",24000))),
            "input_audio_transcription",Map.of("model","qwen3-asr-flash-realtime"),"turn_detection",Map.of("type","semantic_vad","threshold",.5,"silence_duration_ms",1600));
        return Map.of("modalities",List.of("text","audio"),"instructions",instructions,"voice",voice,"input_audio_format","pcm16","output_audio_format","pcm16","turn_detection",Map.of("type","server_vad","silence_duration_ms",1600,"prefix_padding_ms",400));
    }
}
