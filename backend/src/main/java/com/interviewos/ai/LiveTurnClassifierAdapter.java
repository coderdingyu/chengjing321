package com.interviewos.ai;
import org.springframework.stereotype.Component;
import java.util.*;

@Component
public class LiveTurnClassifierAdapter implements LiveTurnClassifierPort {
    private final ModelGateway gateway;
    public LiveTurnClassifierAdapter(ModelGateway gateway){this.gateway=gateway;}
    public String classify(Map<String,Object> context,String transcript){
        var input=new LinkedHashMap<String,Object>();input.put("question",context.get("question"));input.put("stageQuestion",context.get("stageQuestion"));input.put("text",transcript);
        var schema=Map.<String,Object>of("type","object","additionalProperties",false,"required",List.of("intent"),"properties",Map.of("intent",Map.of("type","string","enum",List.of("ANSWER","CLARIFY","REPEAT","THINK","HELP"))));
        var result=gateway.classify("仅分类用户当前发言，禁止生成接话、追问或评分。返回一个intent字段。ANSWER=就题目陈述自身经历、分析、决策或方案；CLARIFY=询问题意/边界/资料，或反问岗位；REPEAT=请求重复；THINK=表示需要思考或还没说完；HELP=索要解法、标准答案、提示、评价。只有出现实质作答内容才是ANSWER；仅问候、收到、可以开始等也归THINK，不评分。回答中自问自答、引用他人问题仍可为ANSWER。",input,schema);
        Object intent=result.get("intent");if(!(intent instanceof String value)||!Set.of("ANSWER","CLARIFY","REPEAT","THINK","HELP").contains(value))throw ModelGateway.invalid();return value;
    }
}
