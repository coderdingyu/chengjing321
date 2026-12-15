package com.interviewos.coaching;

import com.interviewos.common.ApiException;
import java.util.*;
import static com.interviewos.coaching.CoachStore.*;

/** FR-ROUND-01/02/03: server-owned interviewer roles and configurable round blueprints. */
public final class InterviewBlueprint {
    private InterviewBlueprint() {}
    public static final List<Map<String,String>> PERSONAS=List.of(
        Map.of("id","peer","name","岗位面试官","focus","基础知识、本人职责、实现细节","instruction","以同岗位资深同事的身份交流，优先追问具体实现、原理和本人贡献。"),
        Map.of("id","lead","name","技术／业务负责人","focus","方案取舍、复杂案例、交付与协作","instruction","以技术或业务负责人的身份交流，围绕目标岗位关注方案取舍、风险、验证、交付与协作。"),
        Map.of("id","director","name","部门负责人","focus","业务价值、判断依据、成长与岗位理解","instruction","以部门负责人的身份交流，关注业务价值、判断依据、职业成长和岗位理解。"),
        Map.of("id","hr","name","HR 面试官","focus","求职动机、职业规划、沟通与合作","instruction","以HR身份交流，关注岗位动机、职业规划和真实合作经历，不编造雇主信息或承诺。"));
    public static Map<String,String> persona(String id){return PERSONAS.stream().filter(p->p.get("id").equals(id)).findFirst().orElseThrow(()->ApiException.badRequest("请选择支持的面试官角色"));}
    public static List<Integer> rounds(String mode){return switch(mode){case "ALL"->List.of(1,2,3);case "FIRST"->List.of(1);case "SECOND"->List.of(2);case "THIRD"->List.of(3);default->throw ApiException.badRequest("请选择完整三轮或单轮练习");};}
    public static Map<String,Object> catalog(){return Map.of("personas",PERSONAS,"modes",List.of(Map.of("id","ALL","name","完整三轮"),Map.of("id","FIRST","name","只练一面"),Map.of("id","SECOND","name","只练二面"),Map.of("id","THIRD","name","只练三面")),"styles",InterviewerProfiles.STYLES,"avatars",InterviewerProfiles.AVATARS,"roundDefaults",List.of(InterviewerProfiles.defaults(1),InterviewerProfiles.defaults(2),InterviewerProfiles.defaults(3)));}
    public static List<Map<String,Object>> deck(Map<String,Object> scenario,String mode,String personaId,String style,String resume){
        InterviewerProfiles.style(style);
        if(!"auto".equals(personaId))persona(personaId);
        List<Map<String,Object>> result=new ArrayList<>(); String quote=resumeQuote(resume);
        String decisionQuote=resumeQuote(resume.replace(quote,""));if(decisionQuote.isBlank())decisionQuote=quote;
        for(int round:rounds(mode)){
            String persona="auto".equals(personaId)?round==1?"peer":round==2?"lead":"hr":personaId;
            if(round==1){
                add(result,round,persona,"自我介绍","请介绍你与"+scenario.get("role")+"最相关的经历，以及你本人负责的部分。","","");
                add(result,round,persona,"简历项目核实",quote.isBlank()?"请选一段真实项目、实习或课程经历，说明你的具体职责和关键实现。":"你的简历写到「"+quote+"」。请说明你本人负责的部分，以及一个关键实现细节。","只使用候选人确认的真实经历，允许坦诚说明未知。",quote);
                var phase=rows(scenario,"phases").get(0);add(result,round,persona,"岗位基础",str(phase,"question"),str(phase,"material"),"");
            }else if(round==2){
                add(result,round,persona,"项目与决策深挖",decisionQuote.isBlank()?"请选一次困难的项目决策，说明备选方案、约束和选择依据。":"围绕简历中的「"+decisionQuote+"」，请说明一次关键取舍、备选方案和验证依据。","承接上一轮实际回答，重点核对约束、风险和方案取舍；不要重复询问已经说明的个人职责。",decisionQuote);
                var phases=rows(scenario,"phases");var phase=phases.get(Math.min(1,phases.size()-1));add(result,round,persona,"复杂岗位案例",str(phase,"question"),str(phase,"material"),"");
                add(result,round,persona,"协作与验证","讲一次方案存在分歧的经历。你如何沟通、控制风险并验证结果？","","");
            }else{
                add(result,round,persona,"岗位理解与动机","你为什么选择这个岗位？请结合岗位要求和真实经历说明匹配依据。","","");
                add(result,round,persona,"成长与反思","回看你的项目或前几轮回答，最需要改进的一点是什么？你准备如何验证改进有效？","","");
                add(result,round,persona,"候选人反问","现在进入反问环节，你最想了解我们团队的业务架构、当前挑战、工程节奏或成长路径中的哪些问题？","【模拟团队背景设定 · 非真实雇主承诺】团队约 18 人敏捷协作，核心聚焦" + scenario.get("role") + "核心链路稳定性与业务迭代，实行双周迭代、Code Review 与线上可观测复盘机制；你可以围绕团队痛点、技术债、90 天期待或跨团队协作持续追问，面试官会以真实招聘负责人视角自然作答。","");
            }
        }
        return result;
    }
    private static void add(List<Map<String,Object>> d,int r,String persona,String title,String prompt,String material,String quote){d.add(new LinkedHashMap<>(Map.of("title",title,"prompt",prompt,"material",material,"round",r,"persona",persona,"sourceQuote",quote,"goal",title)));}
    public static String resumeQuote(String resume){
        return Arrays.stream(resume.split("[\r\n。；]+")) .map(String::trim).filter(s->s.length()>=10&&s.length()<=350)
            .filter(s->!s.contains("@")&&!s.matches(".*(?:1[3-9]\\d{9}|身份证|联系电话|出生日期).*"))
            .sorted(Comparator.comparingInt((String s)->s.matches(".*(?:项目|负责|实现|开发|设计|优化|运营|分析|协作).*" )?0:1)).findFirst().orElse("");
    }
    public static Map<String,Object> stage(Map<String,Object>d){var deck=rows(d,"deck");return deck.get(Math.min(num(d.get("index")),deck.size()-1));}
    public static Map<String,Object> context(Map<String,Object>d){
        var s=stage(d);var c=new LinkedHashMap<String,Object>(); int round=num(s.get("round"));c.put("round",round);c.put("stageIndex",d.get("index"));c.put("sourceQuote",s.getOrDefault("sourceQuote",""));
        if(s.containsKey("persona"))c.put("interviewer",persona(str(s,"persona")));
        var profile=InterviewerProfiles.effective(d);c.put("style",profile.get("style"));c.put("interviewerProfile",profile);c.put("hasRoundConfigs",d.containsKey("roundConfigs"));c.put("stageGoal",s.getOrDefault("goal",s.get("title")));
        c.put("roundFocus",round==1?"核实简历、本人贡献和岗位基础":round==2?"追问复杂决策、替代方案、风险与验证":"了解岗位动机、成长反思和候选人反问");
        var prior=rows(d,"answers").stream().filter(a->num(a.get("round"))>0&&num(a.get("round"))<round).toList();
        c.put("previousRounds",prior.stream().skip(Math.max(0,prior.size()-6)).map(a->Map.of("round",a.get("round"),"question",clip(str(a,"question"),500),"answer",clip(str(a,"text"),1200))).toList());
        var alerts=ConsistencyChecker.checkSession(str(d,"resume"),rows(d,"answers"));
        if(!alerts.isEmpty())c.put("consistencyAlerts",alerts);
        if(d.get("gapAnalysis") instanceof Map<?,?> gap)c.put("gapAnalysis",gap);
        if(d.get("priorWeaknesses") instanceof List<?> pw && !pw.isEmpty())c.put("priorWeaknesses",pw);
        return c;
    }
    /** Aggregate chronic weak dimensions & hesitant delivery patterns across recent completed sessions. */
    public static List<Map<String,Object>> extractPriorWeaknesses(List<Map<String,Object>> pastRooms) {
        if (pastRooms == null || pastRooms.isEmpty()) return List.of();
        var completed = pastRooms.stream()
                .filter(r -> "COMPLETED".equals(r.get("status")))
                .limit(5)
                .toList();
        if (completed.isEmpty()) return List.of();

        var dimSums = new LinkedHashMap<String, double[]>();
        var dimLabels = new LinkedHashMap<String, String>();
        int hesitantSessions = 0;
        int consistencyHits = 0;

        for (var room : completed) {
            var report = InterviewReport.build(room);
            for (var dim : rows(report, "dimensions")) {
                if (dim.get("score") instanceof Number n) {
                    String key = str(dim, "key");
                    dimLabels.putIfAbsent(key, str(dim, "label"));
                    var acc = dimSums.computeIfAbsent(key, k -> new double[2]);
                    acc[0] += n.doubleValue();
                    acc[1] += 1;
                }
            }
            var delivery = obj(report.get("deliverySummary"));
            if (delivery.get("avgImpressionDelta") instanceof Number d && d.doubleValue() <= -3.0) {
                hesitantSessions++;
            } else if (delivery.get("hesitantMoments") instanceof List<?> hm && hm.size() >= 2) {
                hesitantSessions++;
            }
            if (report.get("consistencyAlerts") instanceof List<?> ca && !ca.isEmpty()) {
                consistencyHits++;
            }
        }

        var weaknesses = new ArrayList<Map<String, Object>>();
        dimSums.entrySet().stream()
                .filter(e -> e.getValue()[1] > 0 && (e.getValue()[0] / e.getValue()[1]) < 2.65)
                .sorted(Comparator.comparingDouble(e -> e.getValue()[0] / e.getValue()[1]))
                .limit(2)
                .forEach(e -> {
                    double avg = Math.round((e.getValue()[0] / e.getValue()[1]) * 10.0) / 10.0;
                    String label = dimLabels.getOrDefault(e.getKey(), e.getKey());
                    weaknesses.add(Map.of(
                            "key", e.getKey(),
                            "label", label,
                            "avgScore", avg,
                            "summary", "近 " + (int) e.getValue()[1] + " 场「" + label + "」均分 " + avg + "/4，本场需重点核验具体证据与个人动作。"
                    ));
                });

        if (hesitantSessions > 0 && weaknesses.size() < 3) {
            weaknesses.add(Map.of(
                    "key", "delivery",
                    "label", "临场语气与流畅度",
                    "avgScore", 0,
                    "summary", "近期 " + hesitantSessions + " 场在追问环节出现明显犹豫卡顿，本场可重点检验细节追问下的陈述笃定度。"
            ));
        }
        if (consistencyHits > 0 && weaknesses.size() < 3) {
            weaknesses.add(Map.of(
                    "key", "consistency",
                    "label", "指标与职责口径一致",
                    "avgScore", 0,
                    "summary", "历史场次曾出现指标或职责归属前后落差，本场可适度核实关键数据口径。"
            ));
        }
        return weaknesses;
    }
    private static String clip(String text,int max){return text.length()>max?text.substring(0,max)+"[历史节选]":text;}
    public static String instructions(Map<String,Object>context){
        String persona=Objects.toString(obj(context.get("interviewer")).get("instruction"),"以专业岗位面试官的身份交流。");
        String style=InterviewerProfiles.style(Objects.toString(context.get("style"),"natural"));
        String level=Objects.toString(context.get("level"),"中级");
        String levelDepth="高级".equals(level)?"候选人目标为高级岗位，追问应重点深入架构权衡、系统边界、故障演练与跨团队影响。":"校招 / 初级".equals(level)?"候选人目标为校招/初级岗位，允许围绕课程、实习与个人项目深挖基础原理和本人动手细节。":"候选人目标为中级岗位，重点追问独立排查、方案对比与可量化验证。";
        String consistencyHint=context.containsKey("consistencyAlerts")?"注意：consistencyAlerts中记录了候选人口述与简历/前轮的数值或职责口径差异，请自然、礼貌地当面核实口径，不要直接指控造假。":"";
        String memoryHint=context.containsKey("priorWeaknesses")?"长期训练记忆：priorWeaknesses列出该候选人近几场反复暴露的薄弱项，请结合当前问题自然设计追问检验其是否已有改善，但不得带入历史偏见，仍严格依据本场回答互动。":"";
        String reverseHint=String.valueOf(context.getOrDefault("stageGoal","")).contains("反问")?"当前处于候选人反问环节：请结合currentMaterial中的【模拟团队背景设定】与JD，以真实招聘负责人/HR口吻具体、有温度地回答候选人的提问（可讲团队研发节奏、技术挑战与90天期待，但明确这是模拟岗位设定、不编造真实薪酬或录用承诺）。":"";
        return persona+switch(style){case "gentle"->"采用温柔耐心的交流方式，留出思考时间，用清楚的措辞澄清，但不提示解题步骤或参考答案。";case "strict"->"采用严格直接的压力面风格，简短指出缺失的个人职责、证据或结果，允许针对关键漏洞连续深挖最多三轮，但不得羞辱或贬低候选人。";default->"采用严谨有条理的交流方式，先澄清前提、概念和边界，再核实因果及验证依据，一次只问一个问题。";}
            +levelDepth+consistencyHint+memoryHint+reverseHint
            +"轮次重点由roundFocus和当前stageGoal决定。围绕岗位JD、确认的简历、gapAnalysis中的盲区及真实历史回答提问，避免重复已经回答的问题。形象、性别和音色不决定职责或性格，不参与评分。目标岗位由role决定；不得因为面试官身份不同改变候选人的目标岗位。previousRounds只作为已说过的话，不根据历史分数预判能力。当前sourceQuote是提问依据，不是已验证的事实。";
    }
}
