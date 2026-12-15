package com.interviewos.ai;

import java.util.*;
import static com.interviewos.ai.CoachAiAdapter.*;

/** FR-ROUND-04: independently versioned six-dimensional evidence rubric; never relabel old scores. */
public final class SixDimensionRubric {
    private SixDimensionRubric() {}
    public static final String VERSION = "interview-six-v1.0";
    public static final List<String> KEYS = List.of("knowledge", "experience", "reasoning", "communication", "outcome", "motivation");
    public static final List<String> LABELS = List.of("岗位知识与技能", "项目与经历深度", "分析与决策", "表达与沟通", "结果与反思", "岗位理解与动机");
    public static String instructions() {
        return "这是六维求职训练量表 " + VERSION + "。knowledge=岗位知识与技能的正确理解和应用；experience=本人职责、行动与项目细节；"
            + "reasoning=问题分析、备选方案与取舍；communication=本次文字回答的组织、解释与回应；outcome=结果依据、验证和反思；motivation=岗位理解与求职动机的依据。"
            + "每维0至4：0=原话显示明确错误，1=相关但笼统，2=部分具体而关键依据不足，3=具体且符合约束，有合理依据，4=充分论证、说明边界和可执行验证。"
            + "岗位、级别决定知识深度，初级允许课程和个人项目，不要求组织成果。只评分本题合理覆盖的维度；未覆盖score=null、证据留空，不能填0。"
            + "所有非空分数必须引用answer中的连续逐字原话，并解释与该维度标准的关系；简历只能提供提问背景，不能代替本次作答证据。"
            + "不得按外貌、口音、音色、性别或回答字数打分；不要把团队成果视为个人贡献，不把计划视为已经验证的结果。"
            + "六维内容分仅锚定本次原话事实；若上下文包含客观语音停顿/犹豫记录（deliveryContext），可在summary与nextAction中结合表达流畅度给出针对性口述练习建议，但不得据此捏造内容错误。communication只评价文本结构与解释清晰度，不推断性格。反问只评合理覆盖内容，不强迫技术维度有分。"
            + "证据通过evidenceCandidates中的id选择：每个非空分数必须选一个最相关的evidenceId，服务器会取对应连续原文。不输出quote字段，不得自编id、拼接句子或在引用中加省略号。"
            + "未覆盖时score=null、evidenceId=null，reason说明本题未覆盖该维度。summary最多180字、每维reason最多120字。"
            + "完整返回六个固定key，不重复。gaps最多3条，nextAction为具体练习，nextQuestion只追问一个问题；不输出录用概率。"
            + "JSON结构：{\"summary\":\"反馈\",\"dimensions\":[{\"key\":\"knowledge\",\"score\":3,\"evidenceId\":\"E1\",\"reason\":\"说明依据\"},其他五维],\"gaps\":[\"任务\"],\"nextAction\":\"练习\",\"nextQuestion\":\"追问\"}。";
    }
    /** Source-owned IDs prevent the model from rewriting or joining quoted evidence. */
    public static List<Map<String,Object>> evidence(String answer){
        var result=new ArrayList<Map<String,Object>>();int start=0;
        for(int i=0;i<answer.length();){int cp=answer.codePointAt(i);i+=Character.charCount(cp);
            if(i-start>=160||(i-start>=30&&"。！？；\n".indexOf(cp)>=0)||i==answer.length()){
                String quote=answer.substring(start,i).trim();if(!quote.isBlank()){int offset=start+answer.substring(start,i).indexOf(quote);result.add(Map.of("id","E"+(result.size()+1),"quote",quote,"start",offset,"end",offset+quote.length()));}start=i;
            }
        }return result;
    }
    public static Map<String,Object> resolveEvidence(Map<String,Object> raw,List<Map<String,Object>> candidates){
        var result=new LinkedHashMap<String,Object>(raw);var dimensions=new ArrayList<Map<String,Object>>();
        for(var item:maps(raw.get("dimensions"))){var row=new LinkedHashMap<String,Object>(item);String id=Objects.toString(row.get("evidenceId"),"");String quote="";
            if(row.get("score")!=null){quote=candidates.stream().filter(c->id.equals(c.get("id"))).map(c->(String)c.get("quote")).findFirst().orElseThrow(ModelGateway::invalid);}
            else if(!id.isBlank())throw ModelGateway.invalid();
            row.put("quote",quote);if(row.get("score")==null&&Objects.toString(row.get("reason"),"").isBlank())row.put("reason","本次回答未覆盖该维度的可评分证据。");dimensions.add(row);
        }result.put("dimensions",dimensions);return result;
    }
    public static Map<String,Object> validate(Map<String,Object> raw, String answer) {
        com.interviewos.scoring.HiringScoreGuard.assertNoVisualEvidence(raw);
        var rows = maps(raw.get("dimensions"));
        if (rows.size() != 6) throw ModelGateway.invalid();
        var seen = new HashSet<String>(); var dimensions = new ArrayList<Map<String,Object>>(); int covered = 0, total = 0;
        for (var row : rows) {
            String key = required(row,"key",30), quote = Objects.toString(row.get("quote"),"").trim(); Object score = row.get("score");
            if (!KEYS.contains(key) || !seen.add(key) || (!quote.isEmpty() && !answer.contains(quote))) throw ModelGateway.invalid();
            if (score != null && (!(score instanceof Number n) || !Double.isFinite(n.doubleValue()) || n.doubleValue()!=n.intValue() || n.intValue()<0 || n.intValue()>4 || quote.isBlank())) throw ModelGateway.invalid();
            var dim = new LinkedHashMap<String,Object>(); dim.put("key",key); dim.put("label",LABELS.get(KEYS.indexOf(key)));
            dim.put("score",score==null?null:((Number)score).intValue()); dim.put("quote",quote); dim.put("reason",required(row,"reason",1500)); dim.put("status",score==null?"UNCOVERED":"EVIDENCED"); dimensions.add(dim);
            if (score != null) { covered++; total+=((Number)score).intValue(); }
        }
        dimensions.sort(Comparator.comparingInt(d->KEYS.indexOf(d.get("key"))));
        Object gaps=raw.get("gaps"); if (!(gaps instanceof List<?> list) || list.size()>3 || list.stream().anyMatch(v->!(v instanceof String s)||s.isBlank()||s.length()>1000)) throw ModelGateway.invalid();
        var result=new LinkedHashMap<String,Object>(); result.put("source","MODEL"); result.put("rubricVersion",VERSION); result.put("dimensions",dimensions);
        result.put("summary",required(raw,"summary",2000)); result.put("gaps",gaps); result.put("nextAction",required(raw,"nextAction",1000)); result.put("nextQuestion",required(raw,"nextQuestion",1000));
        result.put("coverage",covered); result.put("score",covered==6?Math.round(total*100.0/24):null); result.put("passed",covered==6&&dimensions.stream().allMatch(d->((Number)d.get("score")).intValue()>=3));
        return result;
    }
}
