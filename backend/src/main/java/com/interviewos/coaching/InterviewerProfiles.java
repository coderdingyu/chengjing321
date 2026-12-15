package com.interviewos.coaching;

import com.interviewos.common.ApiException;
import com.interviewos.ai.LiveProtocol;
import java.util.*;
import static com.interviewos.coaching.CoachStore.*;

/** FR-PERSONA-01: appearance, role, style and voice are independent, durable round settings. */
public final class InterviewerProfiles {
    private InterviewerProfiles() {}
    public static final List<Map<String,String>> AVATARS=List.of(
        Map.of("id","lin","name","林知","gender","female","description","短发 · 浅色职业装"),
        Map.of("id","shen","name","沈言","gender","male","description","短发 · 深蓝衬衫"),
        Map.of("id","lu","name","陆遥","gender","female","description","长发 · 利落西装"));
    public static final List<Map<String,String>> STYLES=List.of(
        Map.of("id","gentle","name","温柔","description","耐心沟通，留出思考时间"),
        Map.of("id","strict","name","严格","description","直切重点，核对职责与结果"),
        Map.of("id","rigorous","name","严谨","description","澄清条件，逐项核实依据"));
    public static String style(String id) {
        String value=switch(Objects.toString(id,"rigorous")){case "natural"->"rigorous";case "pressure"->"strict";default->Objects.toString(id,"rigorous");};
        if(STYLES.stream().noneMatch(x->value.equals(x.get("id"))))throw ApiException.badRequest("请选择温柔、严格或严谨");return value;
    }
    public static Map<String,String> avatar(String id){return AVATARS.stream().filter(x->id.equals(x.get("id"))).findFirst().orElseThrow(()->ApiException.badRequest("请选择支持的面试官形象"));}
    public static Map<String,Object> defaults(int round){
        return Map.of("round",round,"roleId",round==1?"peer":round==2?"lead":"hr","avatarId",round==1?"shen":round==2?"lu":"lin","style",round==1?"rigorous":round==2?"strict":"gentle","voices",defaultVoices(round==1?"shen":round==2?"lu":"lin"));
    }
    public static Map<String,String> defaultVoices(String avatar){
        return Map.of("stepfun","shen".equals(avatar)?"wenrounansheng":"lu".equals(avatar)?"zhixingjiejie":"linjiajiejie","openai","shen".equals(avatar)?"cedar":"lu".equals(avatar)?"coral":"marin","qwen-live","Tina");
    }
    public static Map<String,Object> validate(int round,Map<String,Object> input){
        if(input==null||!(input.get("round") instanceof Number n)||!Double.isFinite(n.doubleValue())||n.doubleValue()!=round)throw ApiException.badRequest("面试轮次与配置不一致");
        String role=str(input,"roleId"),look=str(input,"avatarId"),style=style(str(input,"style"));InterviewBlueprint.persona(role);avatar(look);
        var voices=new LinkedHashMap<String,String>(defaultVoices(look));Object raw=input.get("voices");
        if(raw!=null){if(!(raw instanceof Map<?,?> map)||map.size()>3)throw ApiException.badRequest("音色配置无效");
            for(var e:map.entrySet()){String provider=Objects.toString(e.getKey(),""),voice=Objects.toString(e.getValue(),"");
                LiveProtocol p=switch(provider){case "stepfun"->LiveProtocol.STEP;case "openai"->LiveProtocol.OPENAI;case "qwen-live"->LiveProtocol.QWEN;default->throw ApiException.badRequest("音色供应商不受支持");};
                if(p.voices().stream().noneMatch(v->voice.equals(v.get("id"))))throw ApiException.badRequest("音色与供应商不匹配");voices.put(provider,voice);
            }
        }
        return Map.of("round",round,"roleId",role,"avatarId",look,"style",style,"voices",voices);
    }
    public static List<Map<String,Object>> normalize(String mode,List<Map<String,Object>> inputs){
        if(inputs==null||inputs.size()!=InterviewBlueprint.rounds(mode).size())throw ApiException.badRequest("请配置所选的每一轮面试");
        var result=new ArrayList<Map<String,Object>>();for(int round:InterviewBlueprint.rounds(mode)){
            var found=inputs.stream().filter(x->x!=null&&num(x.get("round"))==round).toList();if(found.size()!=1)throw ApiException.badRequest("面试轮次缺失或重复");result.add(validate(round,found.get(0)));
        }return result;
    }
    public static Map<String,Object> effective(Map<String,Object> data){
        var stage=InterviewBlueprint.stage(data);int round=num(stage.get("round"));var base=new LinkedHashMap<String,Object>(defaults(Math.max(1,round)));
        var found=rows(data,"roundConfigs").stream().filter(r->num(r.get("round"))==round).findFirst();
        if(found.isPresent())base.putAll(found.get());else {base.put("style",style(Objects.toString(data.get("style"),"natural")));if(stage.containsKey("persona"))base.put("roleId",stage.get("persona"));}
        var role=InterviewBlueprint.persona(str(base,"roleId"));var look=avatar(str(base,"avatarId"));
        base.put("avatarName",look.get("name"));base.put("gender",look.get("gender"));base.put("roleName",role.get("name"));base.put("focus",role.get("focus"));
        base.put("styleName",STYLES.stream().filter(s->str(base,"style").equals(s.get("id"))).findFirst().orElseThrow().get("name"));return base;
    }
    public static String voice(Map<String,Object> context,String provider,String requested){
        var profile=obj(context.get("interviewerProfile"));var voices=obj(profile.get("voices"));String expected=str(voices,provider);
        if(Boolean.TRUE.equals(context.get("hasRoundConfigs"))&&!expected.isBlank()){
            if(requested!=null&&!requested.isBlank()&&!expected.equals(requested))throw ApiException.conflict("本轮面试官音色已改变，请刷新房间后重连");return expected;
        }
        return requested==null||requested.isBlank()?expected:requested;
    }
}
