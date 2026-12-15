package com.interviewos.coaching;

import com.interviewos.common.ApiException;
import java.util.List;
import java.util.Map;

/** FR-CO-06: authored fictional material, never presented as candidate experience. */
public final class ScenarioCatalog {
    private ScenarioCatalog() {}
    private static Map<String, Object> phase(String title, String material, String question) {
        return Map.of("title", title, "material", material, "question", question);
    }
    public static List<Map<String, Object>> all() {
        var cases = new java.util.ArrayList<Map<String,Object>>(List.of(
            Map.of("id", "backend-incident", "title", "活动开始后，接口突然变慢", "role", "后端工程师", "tag", "故障排查", "minutes", 15,
                "description", "阅读监控与日志，在不断变化的约束下排查故障。", "phases", List.of(
                    phase("01 / 收到告警", "模拟环境，非真实事故。20:00活动上线：QPS 2,000→12,000；P99 180ms→2.8s；错误率0.2%→6%。应用CPU 48%，数据库CPU 35%。订单写入正常，商品详情读取超时。", "你会先验证哪个假设？请给出排查顺序、依据和预期观察。"),
                    phase("02 / 新证据", "补充监控：缓存命中率92%→41%；大量热点key在20:00同时过期。数据库平均负载正常，但连接池等待队列上升。当前允许调整配置，完整发布至少需要20分钟。", "根据这些新证据，你如何调整判断，并提出可回滚的止损方案？"),
                    phase("03 / 验证与复盘", "采用限流与热点预热后，P99降到450ms，错误率降到0.8%；少数商品价格出现短时旧值。业务要求价格正确性优先于可用性。", "你将如何验证修复效果，并处理缓存性能与价格正确性的取舍？"))),
            Map.of("id", "product-launch", "title", "上线前两天，需求发生变化", "role", "产品经理", "tag", "决策与协作", "minutes", 15,
                "description", "在资源、体验和业务目标之间作出有依据的取舍。", "phases", List.of(
                    phase("01 / 决策背景", "虚构案例：团队有2名前端、2名后端，距上线2天。首版目标是改善新用户首单转化。待办：注册简化需2人日、优惠券展示需3人日、推荐模块需6人日。当前漏斗：到达10,000人、注册3,000人、下单600人。", "你会怎样确定首版范围？请说明还需要哪些信息以及决策依据。"),
                    phase("02 / 条件变化", "客服反馈：部分用户担心授权手机号；法务要求授权说明保留。销售希望增加推荐模块以服务重点客户。工程评估：推荐模块至少延期4天，注册简化可采用分步填写。", "你如何调整方案，并向销售和研发解释这次取舍？"),
                    phase("03 / 结果检验", "小流量试验中注册率从30%升到36%，但新注册用户下单率从20%降到16%；样本量和渠道结构不同，尚未完成显著性检验。", "这些结果足以支持全面上线吗？请设计进一步验证与回滚条件。"))),
            Map.of("id", "operations-campaign", "title", "活动很热闹，转化却下降了", "role", "运营", "tag", "数据分析", "minutes", 15,
                "description", "拆解渠道与转化变化，设计可以验证的下一步行动。", "phases", List.of(
                    phase("01 / 数据现场", "虚构案例：上周曝光100,000、点击5,000、付费500、支出10,000元；本周曝光200,000、点击8,000、付费480、支出18,000元。产品售价与活动规则未变。", "你如何拆解问题，并确定最先调查的环节？"),
                    phase("02 / 渠道细分", "新增渠道B贡献本周60%的点击，但只贡献20%的付费；渠道A原有用户复购稳定。两渠道的落地页相同，新渠道用户对产品的认知更少。", "你会提出什么假设，并用什么小规模实验区分流量质量与页面解释不足？"),
                    phase("03 / 实验取舍", "渠道B新版页面试验显示转化率略升，但退款率也升高；预算只够继续一个实验。管理者要求同时说明短期收益与后续风险。", "你将如何决定下一轮投入，并定义停止或扩大实验的标准？")))
        ));
        cases.addAll(EXTRA); return cases;
    }
    private static final List<Map<String,Object>> EXTRA = load();
    private static List<Map<String,Object>> load() {
        try(var in=ScenarioCatalog.class.getResourceAsStream("/cases/additional.json")) {
            return new com.fasterxml.jackson.databind.ObjectMapper().readValue(in,new com.fasterxml.jackson.core.type.TypeReference<List<Map<String,Object>>>(){});
        } catch(Exception e) { throw new IllegalStateException("Case catalog cannot be loaded",e); }
    }
    public static List<Map<String,Object>> publicCatalog() {
        return all().stream().map(s -> { var copy=new java.util.LinkedHashMap<>(s); copy.putIfAbsent("level","中级");copy.putIfAbsent("version","2026.09-v1");
            copy.put("phases",((List<?>)s.get("phases")).stream().map(p->Map.of("title",((Map<?,?>)p).get("title"))).toList()); return (Map<String,Object>)copy; }).toList();
    }
    public static Map<String, Object> get(String id) { return all().stream().filter(x -> java.util.Objects.equals(id,x.get("id"))).findFirst().orElseThrow(() -> ApiException.notFound("场景不存在")); }
    @SuppressWarnings("unchecked")
    public static Map<String, Object> phase(String id, int index) { return ((List<Map<String, Object>>) get(id).get("phases")).get(index); }
}
