package com.interviewos.ai;
import java.util.*;

/** FR-CAL-01: published, versioned, criterion-referenced anchors; no hiring probability. */
public final class ScoreRubric {
    private ScoreRubric(){}
    public static Map<String,Object> catalog(){return Map.of("version",CoachAiAdapter.RUBRIC,"scale",List.of(
            Map.of("score",0,"anchor","原话中存在可以指出的明确错误；缺少信息不是0分"),
            Map.of("score",1,"anchor","与题目相关但笼统，无法确认实际行动或依据"),
            Map.of("score",2,"anchor","有具体步骤或事实，但关键推理、边界或验证仍缺失"),
            Map.of("score",3,"anchor","行动具体，依据与题目约束一致，有可执行验证"),
            Map.of("score",4,"anchor","在3分基础上比较替代方案、说明失效边界并验证")),
            "levels",Map.of("校招 / 初级","允许课程、实习、个人项目。看基础理解和本人行动，不要求组织级成果。","中级","看独立解决问题、方案取舍、验证与协作。","高级","看复杂约束、系统影响、风险控制与可迁移的方法。"),
            "rules",List.of("没有本次回答原话支撑的维度留空","否定、假设、计划和已验证事实必须区分","不按字数、口音、外貌、语速或术语数量给分","整场报告展示覆盖数，不跨岗位级别排名","AI二次复核不等于人工校准，也不能保证评分完全正确"));}
    public static String instructions(){return "校准标准："+catalog()+"。校准反例：‘不能认定数据库过载’只表示证据不足，不等于‘排除数据库过载’；‘我会压测’是验证计划，不等于‘压测证明有效’；‘团队提升30%’不证明本人贡献。问题若只问一个维度，不强迫补齐四维；其余维度留空。先判原话与任务的关系，再对照该岗位、级别的标准。反问环节评价提问的岗位相关性与判断依据，不能把没有作答的技术能力计为零。";}
}
