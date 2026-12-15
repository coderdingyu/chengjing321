package com.interviewos.coaching;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.CoachAiAdapter;
import com.interviewos.ai.SixDimensionRubric;
import com.interviewos.identity.AuthUser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

import static com.interviewos.coaching.CoachStore.*;

/**
 * FR-CO-01..08 / FR-IMM-01..05 / FR-REV-01..03 / FR-DEF-03:
 * Idempotent portfolio onboarding demo seed for "后端工程师 · 高并发商品与订单系统".
 * Every scored item is validated against verbatim EvidenceRef quotes; uncovered dimensions stay UNCOVERED with null score.
 */
@Service
public class DemoSeedService {
    private static final String TARGET = "后端工程师 · 高并发商品与订单系统";
    private static final String ROLE = "后端工程师";
    private static final String LEVEL = "中级";
    private static final String JD = "负责核心商品详情与交易下单系统研发；熟悉 Java / Spring Boot、MySQL 索引与事务隔离、"
            + "Redis 多级缓存与分布式锁、消息队列最终一致性；具备高并发链路压测、慢查询治理与线上故障应急止血经验。";
    private static final String RESUME = String.join("\n",
            "主导高并发商品与订单核心服务研发，支撑大促峰值 18,000 QPS 稳定运行。",
            "负责商品列表与详情查询链路优化，定位深度分页回表与缓存穿透瓶颈，通过游标分页、Caffeine 本地缓存与 Redis 多级缓存改造，将接口 P99 延迟从 820ms 降至 115ms。",
            "设计并落地高并发下单幂等防重方案，基于预生成下单令牌、Redis Lua 原子校验与订单表业务唯一索引兜底，消除弱网重试导致的重复创单与超扣问题。",
            "主导大促线上订单列表慢 SQL 应急止血，12 分钟内通过限流降级与联合索引重构恢复核心交易，将数据库 CPU 从 96% 降至 32% 并沉淀 SQL 上线准入门禁。",
            "治理秒杀热点商品缓存击穿与一致性问题，结合热点探测、随机过期抖动与 Canal 异步监听 binlog 淘汰策略，缓存命中率稳定在 98.6%。",
            "参与秒杀预扣库存与 RocketMQ 事务消息最终一致性改造，通过定时对账任务兜底异常半消息，保障高并发削峰下库存零超卖。",
            "推进千万级历史订单分库分表与双写灰度迁移，设计按买家 ID 基因法路由与全量增量双向数据校验工具，实现零停机切换。",
            "建立核心交易全链路压测基线与跨团队故障复盘机制，输出容量水位评估模型与可回滚应急预案。"
    );

    private final CoachRepository repo;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final TrainingHistoryService history;

    public DemoSeedService(CoachRepository repo, JdbcTemplate jdbc, ObjectMapper mapper, TrainingHistoryService history) {
        this.repo = repo;
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.history = history;
    }

    @Transactional
    public Map<String, Object> seed(AuthUser user) {
        jdbc.queryForList("SELECT id FROM users WHERE id=? FOR UPDATE", user.id());
        List<Map<String, Object>> existingRows = jdbc.queryForList(
                "SELECT id, kind, payload FROM coach_documents WHERE user_id=?", user.id());
        List<SeedEntry> existingDemo = new ArrayList<>();
        for (Map<String, Object> row : existingRows) {
            Map<String, Object> payload = parse(Objects.toString(row.get("payload"), "{}"));
            if (Boolean.TRUE.equals(payload.get("demoSample"))) {
                existingDemo.add(new SeedEntry(Objects.toString(row.get("id"), ""), Objects.toString(row.get("kind"), "")));
            }
        }
        if (!existingDemo.isEmpty()) {
            return buildSummary(user, existingDemo, false);
        }

        Instant now = Instant.now();
        Instant tPlan = now.minus(6, ChronoUnit.DAYS).minus(2, ChronoUnit.HOURS);
        Instant t1 = now.minus(6, ChronoUnit.DAYS);
        Instant t2 = now.minus(4, ChronoUnit.DAYS);
        Instant t3 = now.minus(2, ChronoUnit.DAYS);
        Instant t4 = now.minus(1, ChronoUnit.DAYS);
        Instant tImm = now.minus(3, ChronoUnit.HOURS);
        Instant tImmEnd = now.minus(2, ChronoUnit.HOURS).minus(25, ChronoUnit.MINUTES);

        String planId = deterministicId(user.id(), "plan");
        String node1Id = deterministicId(user.id(), "node-1");
        String node2Id = deterministicId(user.id(), "node-2");
        String node3Id = deterministicId(user.id(), "node-3");
        String node4Id = deterministicId(user.id(), "node-4");
        String node5Id = deterministicId(user.id(), "node-5");
        String node6Id = deterministicId(user.id(), "node-6");
        String node7Id = deterministicId(user.id(), "node-7");

        String p1Id = deterministicId(user.id(), "practice-1");
        String p1a1Id = deterministicId(user.id(), "practice-1-a1");
        String p1a2Id = deterministicId(user.id(), "practice-1-a2");
        String p1a3Id = deterministicId(user.id(), "practice-1-a3");

        String p2Id = deterministicId(user.id(), "practice-2");
        String p2a1Id = deterministicId(user.id(), "practice-2-a1");
        String p2a2Id = deterministicId(user.id(), "practice-2-a2");

        String p3Id = deterministicId(user.id(), "practice-3");
        String p3a1Id = deterministicId(user.id(), "practice-3-a1");

        String p4Id = deterministicId(user.id(), "practice-4");
        String p4a1Id = deterministicId(user.id(), "practice-4-a1");
        String p4a2Id = deterministicId(user.id(), "practice-4-a2");

        String immId = deterministicId(user.id(), "immersive-1");
        String immA1Id = deterministicId(user.id(), "immersive-1-a1");
        String immA2Id = deterministicId(user.id(), "immersive-1-a2");
        String immA3Id = deterministicId(user.id(), "immersive-1-a3");
        String immA4Id = deterministicId(user.id(), "immersive-1-a4");
        String immA5Id = deterministicId(user.id(), "immersive-1-a5");
        String immA6Id = deterministicId(user.id(), "immersive-1-a6");

        String review1Id = reviewItemId(user.id(), "IMMERSIVE", immA4Id);
        String review2Id = reviewItemId(user.id(), "PRACTICE", p1a1Id);
        String review3Id = reviewItemId(user.id(), "PRACTICE", p2a1Id);

        String story1Id = deterministicId(user.id(), "story-1");
        String story2Id = deterministicId(user.id(), "story-2");
        String story3Id = deterministicId(user.id(), "story-3");

        // 1. PLAN (7 capability nodes across RECALLED / INDEPENDENT / ASSISTED / NEEDS_WORK / UNPRACTICED)
        Map<String, Object> node1 = planNode(node1Id, "商品列表接口 P99 性能优化",
                "讲清瓶颈定位证据、本人主导的改造动作，以及压测与线上灰度的验证指标",
                "负责商品列表与详情查询链路优化，定位深度分页回表与缓存穿透瓶颈，通过游标分页、Caffeine 本地缓存与 Redis 多级缓存改造，将接口 P99 延迟从 820ms 降至 115ms。",
                "围绕你把商品列表接口 P99 从 820ms 降到 115ms 的经历，当时最核心的性能瓶颈是怎么定位出来的，你本人具体落地了哪几步改造？",
                "RECALLED", 2, p3Id, p3a1Id, t3.plus(5, ChronoUnit.MINUTES),
                "已能独立清晰拆解深度分页回表与多级缓存防击穿动作，并补充同流量影子压测验证数据。");
        Map<String, Object> node2 = planNode(node2Id, "分布式锁与下单幂等防重",
                "说明为什么不能只靠 Redis 锁，解释原子性与数据库兜底的一致性边界",
                "设计并落地高并发下单幂等防重方案，基于预生成下单令牌、Redis Lua 原子校验与订单表业务唯一索引兜底，消除弱网重试导致的重复创单与超扣问题。",
                "在高并发下单幂等设计中，为什么既用了 Redis Lua 原子校验，又保留订单表业务唯一索引兜底？如果 Redis 主从切换丢锁会发生什么？",
                "INDEPENDENT", 1, p4Id, p4a1Id, t4.plus(5, ChronoUnit.MINUTES),
                "完整论证了令牌原子校验与数据库唯一索引兜底的职责边界，覆盖锁过期与主从切换风险。");
        Map<String, Object> node3 = planNode(node3Id, "线上慢 SQL 应急止血与索引重构",
                "区分线上黄金 10 分钟止血动作与后续根因治理，不混淆临时限流和长期索引优化",
                "主导大促线上订单列表慢 SQL 应急止血，12 分钟内通过限流降级与联合索引重构恢复核心交易，将数据库 CPU 从 96% 降至 32% 并沉淀 SQL 上线准入门禁。",
                "数据库 CPU 飙到 96% 的紧急现场，为什么前几分钟先做限流降级而不是直接在线加索引？请复盘你的 12 分钟处置顺序。",
                "INDEPENDENT", 1, null, null, tImm.plus(18, ChronoUnit.MINUTES),
                "止血优先级清晰，区分了现场 12 分钟恢复动作与事后联合索引及准入治理。");
        Map<String, Object> node4 = planNode(node4Id, "多级缓存一致性与热点 Key 治理",
                "权衡本地缓存短时旧值风险与高并发吞吐，说明对价格与库存敏感字段的一致性处理",
                "治理秒杀热点商品缓存击穿与一致性问题，结合热点探测、随机过期抖动与 Canal 异步监听 binlog 淘汰策略，缓存命中率稳定在 98.6%。",
                "引入 Caffeine 本地缓存后，如何控制多实例间的旧值窗口？如果业务要求商品价格强一致，你会怎样取舍？",
                "ASSISTED", 1, p2Id, p2a1Id, t2.plus(6, ChronoUnit.MINUTES),
                "在一级提示下梳理出热点预热与限流止损方案，后续需不依赖提示独立讲清价格强一致兜底。");
        Map<String, Object> node5 = planNode(node5Id, "秒杀库存扣减与消息最终一致性",
                "讲清 Redis 预扣、异步落库与异常回滚的闭环，明确极端宕机下的对账补偿手段",
                "参与秒杀预扣库存与 RocketMQ 事务消息最终一致性改造，通过定时对账任务兜底异常半消息，保障高并发削峰下库存零超卖。",
                "如果 Redis 预扣库存成功但应用在发送事务消息前宕机，库存少卖如何发现并自动恢复？",
                "NEEDS_WORK", 1, p1Id, p1a3Id, t1.plus(14, ChronoUnit.MINUTES),
                "说明了预扣库存与回查思路，但对定时对账补偿的触发阈值与实测恢复耗时还需补充证据。");
        Map<String, Object> node6 = planNode(node6Id, "分库分表迁移与双写灰度验证",
                "阐述基因法解决买家与订单双维度查询的原理，以及双写期间的回滚开关设计",
                "推进千万级历史订单分库分表与双写灰度迁移，设计按买家 ID 基因法路由与全量增量双向数据校验工具，实现零停机切换。",
                "按买家 ID 基因法分片后，商家维度的订单查询和双写不一致告警分别怎么处理？",
                "UNPRACTICED", 0, null, null, null, null);
        Map<String, Object> node7 = planNode(node7Id, "全链路压测基线与跨团队复盘",
                "说明影子库表隔离压测染色的实现细节，以及如何把复盘结论落成工程门禁",
                "建立核心交易全链路压测基线与跨团队故障复盘机制，输出容量水位评估模型与可回滚应急预案。",
                "全链路压测时如何防止压测流量污染线上真实订单、库存和第三方支付回调？",
                "UNPRACTICED", 0, null, null, null, null);

        Map<String, Object> planData = new LinkedHashMap<>();
        planData.put("demoSample", true);
        planData.put("target", TARGET);
        planData.put("jd", JD);
        planData.put("resumeText", RESUME);
        planData.put("source", "MODEL");
        planData.put("nodes", List.of(node1, node2, node3, node4, node5, node6, node7));
        persist(user.id(), planId, "PLAN", planData, tPlan, t4.plus(15, ChronoUnit.MINUTES));

        // 2. PRACTICE 1 (Day -6, DEEP_DIVE, hintLevel 2 -> avg ~60 [56 & 63] + 1 attempt with UNCOVERED outcome)
        String p1q1 = str(node1, "question");
        String p1a1Text = "当时大促压测发现商品列表接口 P99 飙升到 820ms。我查看慢查询日志定位到 offset 超过两万后的深度分页回表耗时占了七成，"
                + "于是把翻页改成了基于商品权重的游标分页并加上本地与 Redis 多级缓存。上线后响应明显变快了，但当时还没有单独拆解每一层改造各自的收益占比。";
        List<Map<String, Object>> p1a1Hints = List.of(
                Map.of("level", 1, "text", "先交代压测暴露的具体瓶颈证据，再区分你亲手改动的分页 SQL 与缓存结构。", "requestId", "demo-h1-1"),
                Map.of("level", 2, "text", "按「压测现象与监控指标 → 本人落地的两项改造 → 为什么这样选 → 灰度与压测验证结果」组织。", "requestId", "demo-h1-2")
        );
        Map<String, Object> p1a1Feedback = fourDimFeedback(p1a1Text,
                3, "大促压测发现商品列表接口 P99 飙升到 820ms", "明确给出了大促压测场景与 P99 820ms 的起始问题基线。",
                2, "把翻页改成了基于商品权重的游标分页并加上本地与 Redis 多级缓存", "指出了本人改造动作，但本地缓存与 Redis 的失效协同细节展开不足。",
                2, "查看慢查询日志定位到 offset 超过两万后的深度分页回表耗时占了七成", "有慢日志归因，但未对比搜索引擎方案或游标跳页受限的业务权衡。",
                2, "上线后响应明显变快了，但当时还没有单独拆解每一层改造各自的收益占比", "坦诚说明了未拆解分层收益，但缺少改造后 P99 与错误率的具体压测对账数据。",
                "已定位深度分页回表主因并说明游标与多级缓存动作，但需补齐方案取舍和量化验证指标。",
                List.of("补充游标分页不支持任意跳页的业务协商依据", "用同流量压测对比游标分页与多级缓存各自的延迟降幅"),
                "在不使用提示的条件下重答，补充压测验证指标与多级缓存过期窗口控制。",
                "如果不用游标分页而改走 Elasticsearch，当时为什么没有选？");
        Map<String, Object> p1a1 = practiceAttempt(p1a1Id, "demo-req-p1a1", "q-p1-1", p1q1, p1a1Text, 2, p1a1Hints,
                p1a1Feedback, p1Id, "", "DEEP_DIVE", t1.plus(4, ChronoUnit.MINUTES), 98);

        String p1q2 = "如果不用游标分页而改走 Elasticsearch，当时为什么没有选？";
        String p1a2Text = "当时距离大促只剩两周，引入 Elasticsearch 需要新建异构索引同步链路并处理秒级库存状态延迟，维护和排障成本太高。"
                + "我主导验证了业务端瀑布流场景只需要向下滑动翻页，因此直接用上页末尾排序权重加商品 ID 做联合游标，并用线上录制流量回放把 P99 压到了 115ms。";
        List<Map<String, Object>> p1a2Hints = List.of(
                Map.of("level", 1, "text", "结合交付排期、异构同步复杂度与前端交互形态说明取舍。", "requestId", "demo-h1-3")
        );
        Map<String, Object> p1a2Feedback = fourDimFeedback(p1a2Text,
                3, "当时距离大促只剩两周，引入 Elasticsearch 需要新建异构索引同步链路", "清楚交代了排期窗口与异构同步成本双重约束。",
                3, "直接用上页末尾排序权重加商品 ID 做联合游标", "说明了本人设计的联合游标字段组合，避免了同权重漏数据。",
                2, "业务端瀑布流场景只需要向下滑动翻页", "结合了产品交互形态做取舍，但对筛选条件动态组合时的索引覆盖度说明较略。",
                2, "用线上录制流量回放把 P99 压到了 115ms", "给出了流量回放后的 P99 结果，但未补充灰度期间缓存命中率与错误率对照。",
                "排期与交互约束下的方案权衡清楚，后续可补充动态筛选索引覆盖与灰度监控指标。",
                List.of("补充多条件筛选下联合索引的最左前缀覆盖策略"),
                "整理游标分页与多级缓存的分步收益，沉淀为 2 分钟项目表达。",
                "如果大促瞬间某个爆款商品本地缓存过期，实例打穿到 Redis 和 DB 怎么防？");
        Map<String, Object> p1a2 = practiceAttempt(p1a2Id, "demo-req-p1a2", "q-p1-2", p1q2, p1a2Text, 1, p1a2Hints,
                p1a2Feedback, p1Id, "", "DEEP_DIVE", t1.plus(9, ChronoUnit.MINUTES), 84);

        String p1q3 = "如果 Redis 预扣库存成功但应用在发送事务消息前宕机，库存少卖如何发现并自动恢复？";
        String p1a3Text = "针对预扣后实例宕机导致半消息未发出的边界，我设计了预扣流水临时键并写入过期时间戳，"
                + "之所以不直接靠 Redis key 过期回补是因为过期事件可能丢失，所以改由独立定时任务扫描超时未落库的预扣记录并核对订单表后执行 Lua 原子回补。";
        Map<String, Object> p1a3Feedback = fourDimFeedback(p1a3Text,
                3, "针对预扣后实例宕机导致半消息未发出的边界", "准确界定了预扣成功与消息发出之间的崩溃窗口。",
                2, "我设计了预扣流水临时键并写入过期时间戳", "说明了流水键设计，但对回补幂等标记细节还未展开。",
                3, "不直接靠 Redis key 过期回补是因为过期事件可能丢失", "清楚解释了放弃过期监听而采用主动扫描对账的技术依据。",
                null, "", "本次回答仅阐述补偿设计方案，尚未提供故障注入演练或线上对账耗时结果，保持未覆盖。",
                "准确抓住了 Redis 过期通知不可靠的边界，但缺少故障演练验证数据支撑结果维度。",
                List.of("补充混沌演练或线上对账任务的回补延迟与零误补验证结果"),
                "针对该补偿链路补充一次压测宕机演练的真实观测指标。",
                "定时对账任务自身如果多实例并发扫描，如何避免重复回补库存？");
        Map<String, Object> p1a3 = practiceAttempt(p1a3Id, "demo-req-p1a3", "q-p1-3", p1q3, p1a3Text, 0, List.of(),
                p1a3Feedback, p1Id, "", "DEEP_DIVE", t1.plus(14, ChronoUnit.MINUTES), 76);

        Map<String, Object> p1Data = new LinkedHashMap<>();
        p1Data.put("demoSample", true);
        p1Data.put("planId", planId);
        p1Data.put("nodeId", node1Id);
        p1Data.put("node", new LinkedHashMap<>(node1));
        p1Data.put("title", TARGET + " · " + str(node1, "label"));
        p1Data.put("role", ROLE);
        p1Data.put("level", LEVEL);
        p1Data.put("rubricVersion", CoachAiAdapter.RUBRIC);
        p1Data.put("mode", "DEEP_DIVE");
        p1Data.put("status", "COMPLETED");
        p1Data.put("answers", List.of(p1a1, p1a2, p1a3));
        p1Data.put("hints", List.of());
        p1Data.put("hintLevel", 0);
        p1Data.put("question", Map.of("id", "q-p1-3", "text", p1q3));
        p1Data.put("draft", "");
        p1Data.put("questionSource", "MODEL");
        persist(user.id(), p1Id, "PRACTICE", p1Data, t1, t1.plus(15, ChronoUnit.MINUTES));

        // 3. PRACTICE 2 (Day -4, SCENARIO backend-incident -> score 69)
        Map<String, Object> scenario = ScenarioCatalog.get("backend-incident");
        Map<String, Object> scPhase0 = ScenarioCatalog.phase("backend-incident", 0);
        Map<String, Object> scPhase1 = ScenarioCatalog.phase("backend-incident", 1);
        String p2a1Text = "看到 QPS 翻了六倍、商品详情读取超时而订单写入和数据库 CPU 都只有三成多，我优先验证缓存层与下游连接池阻塞假设。"
                + "我会先查 Redis 命中率、热 key 分布以及应用到缓存和数据库的连接池等待队列，先排除网络抖动，再确认是不是缓存集中失效引发连接池耗尽。";
        List<Map<String, Object>> p2a1Hints = List.of(
                Map.of("level", 1, "text", "注意题目给出的反差指标：DB CPU 仅 35% 但详情读取超时，优先排查连接池等待与缓存命中率。", "requestId", "demo-h2-1")
        );
        Map<String, Object> p2a1Feedback = fourDimFeedback(p2a1Text,
                3, "看到 QPS 翻了六倍、商品详情读取超时而订单写入和数据库 CPU 都只有三成多", "准确提炼了监控指标中的吞吐与资源利用率反差。",
                3, "我会先查 Redis 命中率、热 key 分布以及应用到缓存和数据库的连接池等待队列", "给出了本人明确的第一步指标核查顺序。",
                3, "先排除网络抖动，再确认是不是缓存集中失效引发连接池耗尽", "排查假设与因果链条清晰合理。",
                2, "优先验证缓存层与下游连接池阻塞假设", "提出了假设方向，但缺少每个监控指标对应的阈值判定与回退预案。",
                "快速抓住了 DB CPU 低而接口超时的关键矛盾，下一步需明确止损触发条件与验证标准。",
                List.of("补充确认假设成立后的预期监控收敛曲线与回滚阈值"),
                "阅读补充监控证据后，给出不依赖完整发版的可回滚配置止损方案。",
                str(scPhase1, "question"));
        Map<String, Object> p2a1 = practiceAttempt(p2a1Id, "demo-req-p2a1", "q-p2-1", str(scPhase0, "question"), p2a1Text,
                1, p2a1Hints, p2a1Feedback, p2Id, str(scPhase0, "material"), "SCENARIO", t2.plus(6, ChronoUnit.MINUTES), 92);

        String p2a2Text = "既然完整发版要 20 分钟且大量热点 key 在整点同时过期，我先通过配置中心开启详情接口非核心推荐模块的降级开关并对单实例回源加令牌桶限流，"
                + "同时执行热点商品预热脚本打散 TTL 随机抖动。若连接池等待在两分钟内未下降，立即切回静态托底缓存页保住下单主链路。";
        Map<String, Object> p2a2Feedback = fourDimFeedback(p2a2Text,
                3, "完整发版要 20 分钟且大量热点 key 在整点同时过期", "紧扣不能立即发版的现场约束定位缓存雪崩问题。",
                3, "通过配置中心开启详情接口非核心推荐模块的降级开关并对单实例回源加令牌桶限流", "止损动作具体可执行且全部基于动态配置生效。",
                3, "同时执行热点商品预热脚本打散 TTL 随机抖动", "兼顾了当下限流保护与防止二次整点雪崩。",
                2, "若连接池等待在两分钟内未下降，立即切回静态托底缓存页保住下单主链路", "给出了两分钟观察窗口与回退动作，但未说明静态页下商品实时价格一致性的校验办法。",
                "动态配置止损与预热方案贴合 20 分钟发版窗口约束，价格敏感字段的一致性校验还需补强。",
                List.of("补充降级托底期间商品价格字段直读或短 TTL 强校验方案"),
                "复盘缓存性能与价格正确性冲突时的分层缓存策略。",
                "采用限流与预热后少数商品价格出现短时旧值，业务要求价格正确性优先，你如何取舍？");
        Map<String, Object> p2a2 = practiceAttempt(p2a2Id, "demo-req-p2a2", "q-p2-2", str(scPhase1, "question"), p2a2Text,
                0, List.of(), p2a2Feedback, p2Id, str(scPhase1, "material"), "SCENARIO", t2.plus(12, ChronoUnit.MINUTES), 105);

        Map<String, Object> p2Data = new LinkedHashMap<>();
        p2Data.put("demoSample", true);
        p2Data.put("scenarioId", "backend-incident");
        p2Data.put("title", scenario.get("title"));
        p2Data.put("stage", 1);
        p2Data.put("role", ROLE);
        p2Data.put("level", LEVEL);
        p2Data.put("caseVersion", "2026.09-v1");
        p2Data.put("rubricVersion", CoachAiAdapter.RUBRIC);
        p2Data.put("material", scPhase1.get("material"));
        p2Data.put("phaseTitle", scPhase1.get("title"));
        p2Data.put("node", Map.of("label", scenario.get("tag"), "focus", scenario.get("description"), "sourceQuote", "虚构工作案例"));
        p2Data.put("mode", "SCENARIO");
        p2Data.put("status", "COMPLETED");
        p2Data.put("answers", List.of(p2a1, p2a2));
        p2Data.put("hints", List.of());
        p2Data.put("hintLevel", 0);
        p2Data.put("question", Map.of("id", "q-p2-2", "text", str(scPhase1, "question")));
        p2Data.put("draft", "");
        p2Data.put("questionSource", "MODEL");
        persist(user.id(), p2Id, "PRACTICE", p2Data, t2, t2.plus(13, ChronoUnit.MINUTES));

        // 4. PRACTICE 3 (Day -2, RECALL on Practice 1 Attempt 1, linked to review2Id -> score 75, unassisted!)
        String p3a1Text = "大促前全链路压测在 18,000 QPS 下暴露商品列表 P99 升至 820ms，我分析慢日志与火焰图确认根因是深分页回表占 72% 耗时且冷门词穿透 DB。"
                + "结合瀑布流无需跳页的交互，我主导将 SQL 改为权重加商品 ID 联合游标，并落地 Caffeine 30 秒本地缓存、Redis 随机 TTL 与布隆过滤器。"
                + "经线上录制流量影子回放和大促实测，P99 稳定降至 115ms，缓存命中率达 98.6% 且价格字段走独立短缓存零差错。";
        Map<String, Object> p3a1Feedback = fourDimFeedback(p3a1Text,
                3, "大促前全链路压测在 18,000 QPS 下暴露商品列表 P99 升至 820ms", "清晰交代压测流量规模与延迟瓶颈指标。",
                3, "我主导将 SQL 改为权重加商品 ID 联合游标，并落地 Caffeine 30 秒本地缓存、Redis 随机 TTL 与布隆过滤器", "完整说明本人主导的分页 SQL 与三级防穿透改造细节。",
                3, "结合瀑布流无需跳页的交互，我主导将 SQL 改为权重加商品 ID 联合游标", "把业务交互约束与技术方案选型紧密对应，且兼顾了价格字段独立短缓存。",
                3, "经线上录制流量影子回放和大促实测，P99 稳定降至 115ms，缓存命中率达 98.6%", "提供了影子流量回放与线上大促实测的双重验证证据。",
                "脱稿回忆完整补齐了前次缺失的交互权衡、分层缓存边界与影子回放实测数据。",
                List.of("可进一步准备布隆过滤器商品下架误判率重建策略以应对深挖"),
                "按 3 天复习节奏巩固，并尝试迁移到陌生高并发读多写少场景验证。",
                "如果商品频繁上下架，布隆过滤器不支持直接删除元素的问题你们是怎么处理的？");
        Map<String, Object> p3Comparison = buildFourDimComparison(p1a1, p3a1Text, p1a1Feedback, p3a1Feedback);
        Map<String, Object> p3a1 = practiceAttempt(p3a1Id, "demo-req-p3a1", "q-p3-1", p1q1, p3a1Text,
                0, List.of(), p3a1Feedback, p3Id, "", "RECALL", t3.plus(5, ChronoUnit.MINUTES), 112);
        p3a1.put("comparison", p3Comparison);

        Map<String, Object> p3Data = new LinkedHashMap<>();
        p3Data.put("demoSample", true);
        p3Data.put("planId", planId);
        p3Data.put("nodeId", node1Id);
        p3Data.put("node", new LinkedHashMap<>(node1));
        p3Data.put("title", TARGET + " · " + str(node1, "label"));
        p3Data.put("role", ROLE);
        p3Data.put("level", LEVEL);
        p3Data.put("rubricVersion", CoachAiAdapter.RUBRIC);
        p3Data.put("sourceKind", "PRACTICE");
        p3Data.put("sourceMode", "DEEP_DIVE");
        p3Data.put("sourcePracticeId", p1Id);
        p3Data.put("sourceAttemptId", p1a1Id);
        p3Data.put("original", p1a1);
        p3Data.put("priorExposureHintLevel", 2);
        p3Data.put("inheritedHintLevel", 0);
        p3Data.put("inheritedHints", List.of());
        p3Data.put("reviewItemId", review2Id);
        p3Data.put("reviewDueAt", t1.plus(10, ChronoUnit.MINUTES).toString());
        p3Data.put("mode", "RECALL");
        p3Data.put("status", "COMPLETED");
        p3Data.put("answers", List.of(p3a1));
        p3Data.put("hints", List.of());
        p3Data.put("hintLevel", 0);
        p3Data.put("question", Map.of("id", "q-p3-1", "text", p1q1));
        p3Data.put("draft", "");
        p3Data.put("questionSource", "MODEL");
        persist(user.id(), p3Id, "PRACTICE", p3Data, t3, t3.plus(6, ChronoUnit.MINUTES));

        // 5. PRACTICE 4 (Day -1, DEEP_DIVE on Distributed Lock & Order Idempotency -> [81, 75], avg 78!)
        String p4q1 = str(node2, "question");
        String p4a1Text = "弱网下客户端超时重试与网关重发曾在压测中造成千分之三的重复创单。我设计了三层防线：进入结算页先发一次性下单令牌，"
                + "提交时我编写 Redis Lua 脚本原子校验并删除令牌以挡住 99% 并发重放，同时在订单表建立买家 ID 加幂等令牌的唯一索引做最终兜底。"
                + "之所以不单靠 Redis 锁，是因为主从异步复制切主或 GC 停顿锁过期仍会放行并发请求，唯一索引异常捕获后幂等返回原单号，经两万并发重放压测验证零重单。";
        Map<String, Object> p4a1Feedback = fourDimFeedback(p4a1Text,
                3, "弱网下客户端超时重试与网关重发曾在压测中造成千分之三的重复创单", "明确了弱网重试与重复创单率的真实问题背景。",
                4, "提交时我编写 Redis Lua 脚本原子校验并删除令牌以挡住 99% 并发重放，同时在订单表建立买家 ID 加幂等令牌的唯一索引做最终兜底", "清晰说明本人落地的三层幂等闭环及唯一索引冲突后的幂等返回逻辑，职责与边界十分扎实。",
                3, "因为主从异步复制切主或 GC 停顿锁过期仍会放行并发请求", "准确阐明了分布式缓存锁在主从切换与停顿场景下无法替代数据库唯一约束的原因。",
                3, "经两万并发重放压测验证零重单", "给出了并发重放压测的量化验证结果。",
                "分层幂等职责清晰，准确讲清了 Redis 高速拦截与 MySQL 唯一约束兜底的互补边界。",
                List.of("可补充 Redis 集群整体不可用时降级直走 DB 唯一索引的限流保护阈值"),
                "继续验证极端故障下令牌服务降级与数据库写入保护策略。",
                "如果大促期间 Redis 集群短暂抖动不可用，下单幂等链路会直接雪崩还是如何降级？");
        Map<String, Object> p4a1 = practiceAttempt(p4a1Id, "demo-req-p4a1", "q-p4-1", p4q1, p4a1Text,
                0, List.of(), p4a1Feedback, p4Id, "", "DEEP_DIVE", t4.plus(5, ChronoUnit.MINUTES), 106);

        String p4q2 = "如果大促期间 Redis 集群短暂抖动不可用，下单幂等链路会直接雪崩还是如何降级？";
        String p4a2Text = "如果 Redis 抖动直接拒绝所有下单会误伤核心交易，但无保护全量打穿又会拖垮订单库。我在令牌校验层接入了 Resilience4j 慢调用熔断，"
                + "当 Redis 失败率超阈值时自动切换为客户端签名令牌加本地短时去重缓存，并把下单入口限流收紧到数据库安全水位的 70%，依靠唯一索引保证数据绝不重单，故障演练中切换耗时小于 2 秒。";
        Map<String, Object> p4a2Feedback = fourDimFeedback(p4a2Text,
                3, "如果 Redis 抖动直接拒绝所有下单会误伤核心交易，但无保护全量打穿又会拖垮订单库", "准确指出了可用性与数据库保护之间的核心矛盾。",
                3, "我在令牌校验层接入了 Resilience4j 慢调用熔断", "明确了本人实现的熔断切换与本地去重限流动作。",
                3, "把下单入口限流收紧到数据库安全水位的 70%，依靠唯一索引保证数据绝不重单", "降级后有明确的水位上限与数据正确性底线。",
                3, "故障演练中切换耗时小于 2 秒", "提供了故障演练的实测恢复指标。",
                "降级与限流水位衔接严密，完整体现了高可用交易系统的底线思维。",
                List.of("可补充 Redis 恢复后半开探测流量放大的平滑策略"),
                "将该幂等与降级方案沉淀入经历素材库，准备架构追问。",
                "熔断半开恢复阶段如何防止瞬间流量打满刚恢复的 Redis 节点？");
        Map<String, Object> p4a2 = practiceAttempt(p4a2Id, "demo-req-p4a2", "q-p4-2", p4q2, p4a2Text,
                0, List.of(), p4a2Feedback, p4Id, "", "DEEP_DIVE", t4.plus(11, ChronoUnit.MINUTES), 95);

        Map<String, Object> p4Data = new LinkedHashMap<>();
        p4Data.put("demoSample", true);
        p4Data.put("planId", planId);
        p4Data.put("nodeId", node2Id);
        p4Data.put("node", new LinkedHashMap<>(node2));
        p4Data.put("title", TARGET + " · " + str(node2, "label"));
        p4Data.put("role", ROLE);
        p4Data.put("level", LEVEL);
        p4Data.put("rubricVersion", CoachAiAdapter.RUBRIC);
        p4Data.put("mode", "DEEP_DIVE");
        p4Data.put("status", "COMPLETED");
        p4Data.put("answers", List.of(p4a1, p4a2));
        p4Data.put("hints", List.of());
        p4Data.put("hintLevel", 0);
        p4Data.put("question", Map.of("id", "q-p4-2", "text", p4q2));
        p4Data.put("draft", "");
        p4Data.put("questionSource", "MODEL");
        persist(user.id(), p4Id, "PRACTICE", p4Data, t4, t4.plus(12, ChronoUnit.MINUTES));

        // 6. IMMERSIVE (Completed 3-round interview: Round 1 林知 lin, Round 2 沈言 shen, Round 3 陆遥 lu)
        List<Map<String, Object>> roundConfigs = InterviewerProfiles.normalize("ALL", List.of(
                Map.of("round", 1, "roleId", "peer", "avatarId", "lin", "style", "gentle", "voices", InterviewerProfiles.defaultVoices("lin")),
                Map.of("round", 2, "roleId", "lead", "avatarId", "shen", "style", "rigorous", "voices", InterviewerProfiles.defaultVoices("shen")),
                Map.of("round", 3, "roleId", "hr", "avatarId", "lu", "style", "strict", "voices", InterviewerProfiles.defaultVoices("lu"))
        ));
        List<Map<String, Object>> deck = new ArrayList<>(InterviewBlueprint.deck(scenario, "ALL", "auto", "rigorous", RESUME));
        for (Map<String, Object> stage : deck) {
            int r = num(stage.get("round"));
            roundConfigs.stream().filter(c -> num(c.get("round")) == r).findFirst()
                    .ifPresent(c -> stage.put("persona", c.get("roleId")));
        }

        Map<String, Object> immData = new LinkedHashMap<>();
        immData.put("demoSample", true);
        immData.put("title", ROLE + " · 三轮面试");
        immData.put("role", ROLE);
        immData.put("level", LEVEL);
        immData.put("minutes", 30);
        immData.put("focus", "高并发商品与订单系统的性能治理、幂等容错与故障复盘");
        immData.put("roundMode", "ALL");
        immData.put("style", "rigorous");
        immData.put("interviewerId", "auto");
        immData.put("rubricVersion", SixDimensionRubric.VERSION);
        immData.put("planId", planId);
        immData.put("resume", RESUME);
        immData.put("jd", JD);
        immData.put("roundConfigs", roundConfigs);
        immData.put("deck", deck);

        Map<String, Object> r1Profile = profileForRound(immData, 0);
        Map<String, Object> r2Profile = profileForRound(immData, 3);
        Map<String, Object> r3Profile = profileForRound(immData, 6);

        List<Map<String, Object>> turns = new ArrayList<>();
        List<Map<String, Object>> immAnswers = new ArrayList<>();

        // Round 1 · 林知 (lin)
        String r1q1 = "你好，我是你的一面面试官林知。请结合高并发商品与订单系统，介绍你最核心的一段项目经历及你本人承担的部分。";
        String r1q1Id = deterministicId(user.id(), "imm-turn-r1q1");
        turns.add(interviewerTurn(r1q1Id, r1q1, "OPENING", r1Profile, tImm));

        String r1a1Text = "过去两年我主要负责商品查询与交易下单核心服务，峰值支撑 18,000 QPS。"
                + "我本人独立主导了商品列表深度分页与多级缓存改造，将接口 P99 从 820ms 降到 115ms；"
                + "同时落地了下单令牌加 Redis Lua 与唯一索引双层幂等方案，经全链路压测与两次大促验证实现零重单。";
        turns.add(candidateTurn(immA1Id, "demo-imm-r1a1", r1a1Text, r1Profile, tImm.plus(3, ChronoUnit.MINUTES)));
        Map<String, Object> r1a1Feedback = sixDimFeedback(r1a1Text,
                3, "落地了下单令牌加 Redis Lua 与唯一索引双层幂等方案", "准确运用多级缓存与原子幂等技术组件。",
                4, "我本人独立主导了商品列表深度分页与多级缓存改造，将接口 P99 从 820ms 降到 115ms", "清晰界定个人主导边界与核心职责。",
                3, "主要负责商品查询与交易下单核心服务，峰值支撑 18,000 QPS", "结合高并发吞吐规模交代了改造侧重点。",
                3, "同时落地了下单令牌加 Redis Lua 与唯一索引双层幂等方案", "开场结构紧凑，职责与成果层次分明。",
                3, "经全链路压测与两次大促验证实现零重单", "给出了压测与线上大促的验证结果。",
                null, "", "本题聚焦自我介绍与项目职责，未涉及求职动机。",
                "开场清楚交代了 18,000 QPS 业务规模、个人主导模块及量化验证结果。",
                List.of("后续深挖可主动提及改造过程中的一次关键边界权衡"),
                "在项目深挖环节展开线上慢 SQL 止血的具体时间线。",
                "简历写到大促订单列表慢 SQL 12 分钟止血，请说说你当时的处置顺序。");
        immAnswers.add(immersiveAnswer(immA1Id, r1q1Id, r1q1, r1a1Text, "", 1, 0, "", "peer", r1Profile,
                r1a1Feedback, tImm.plus(3, ChronoUnit.MINUTES)));

        String r1q2 = "你的简历写到「主导大促线上订单列表慢 SQL 应急止血，12 分钟内通过限流降级与联合索引重构恢复核心交易」。当时为什么前几分钟不直接在线加索引？";
        String r1q2Id = deterministicId(user.id(), "imm-turn-r1q2");
        turns.add(interviewerTurn(r1q2Id, r1q2, "NEXT", r1Profile, tImm.plus(4, ChronoUnit.MINUTES)));

        String r1a2Text = "当时大促峰值数据库 CPU 已经顶到 96% 且活跃连接打满，直接在千万级订单表执行 DDL 极易触发元数据锁等待并彻底拖垮下单主库。"
                + "所以我前 4 分钟先在网关对历史订单筛选接口限流并关闭模糊搜索，把主库 CPU 稳在 55% 保住创单与支付；"
                + "随后在从库验证买家 ID、订单状态与创建时间的联合索引执行计划，用无锁变更工具分批切换并在事后把 EXPLAIN 扫描行数检查接入 CI 门禁，这也是我想持续深耕高可用交易架构的原因。";
        turns.add(candidateTurn(immA2Id, "demo-imm-r1a2", r1a2Text, r1Profile, tImm.plus(9, ChronoUnit.MINUTES)));
        Map<String, Object> r1a2Feedback = sixDimFeedback(r1a2Text,
                4, "直接在千万级订单表执行 DDL 极易触发元数据锁等待并彻底拖垮下单主库", "准确掌握高负载下 MySQL MDL 元数据锁阻塞风险与无锁变更边界。",
                3, "我前 4 分钟先在网关对历史订单筛选接口限流并关闭模糊搜索，把主库 CPU 稳在 55% 保住创单与支付", "分钟级个人应急操作具体且优先级得当。",
                3, "在从库验证买家 ID、订单状态与创建时间的联合索引执行计划", "先止血降载、再从库验证执行计划的决策顺序严谨。",
                3, "用无锁变更工具分批切换并在事后把 EXPLAIN 扫描行数检查接入 CI 门禁", "按现场风险、分步动作与长效治理清晰作答。",
                3, "把 EXPLAIN 扫描行数检查接入 CI 门禁", "不仅恢复了线上指标，还将复盘沉淀为自动化工程门禁。",
                3, "这也是我想持续深耕高可用交易架构的原因", "自然关联了对高可用交易方向的职业投入点。",
                "准确识别高负载 DDL 元数据锁风险，止血与长效治理闭环完整。",
                List.of("可补充无锁变更期间触发限流阈值时的自动暂停条件"),
                "二面可进一步探讨跨服务缓存一致性与极端取舍。",
                "进入二面，围绕复杂架构取舍继续交流。");
        immAnswers.add(immersiveAnswer(immA2Id, r1q2Id, r1q2, r1a2Text, "只使用候选人确认的真实经历，允许坦诚说明未知。", 1, 1,
                "主导大促线上订单列表慢 SQL 应急止血，12 分钟内通过限流降级与联合索引重构恢复核心交易，将数据库 CPU 从 96% 降至 32% 并沉淀 SQL 上线准入门禁。",
                "peer", r1Profile, r1a2Feedback, tImm.plus(9, ChronoUnit.MINUTES)));

        // Round 2 · 沈言 (shen)
        String r2q1 = "你好，我是二面技术负责人沈言。上一轮你提到下单双层幂等与多级缓存，如果业务在大促零点同时遇到热点商品缓存雪崩且要求成交价格绝对不能用旧值，你会如何做架构取舍？";
        String r2q1Id = deterministicId(user.id(), "imm-turn-r2q1");
        turns.add(interviewerTurn(r2q1Id, r2q1, "NEXT", r2Profile, tImm.plus(11, ChronoUnit.MINUTES)));

        String r2a1Text = "我会把商品静态图文与动态价格库存做动静分离：图文详情继续走 Caffeine 本地缓存兜底高吞吐，"
                + "而价格和促销规则绝不读未经校验的本地旧值，展示层读带 binlog 毫秒级淘汰的 Redis，真正创单计价时必须以交易域主库或强一致计价缓存的带版本号价格为准；"
                + "若前端展示价与下单实算价不一致，明确弹窗提示用户确认后再扣款，宁可牺牲极少数过期瞬间重试体验，也绝不产生资损客诉。";
        turns.add(candidateTurn(immA3Id, "demo-imm-r2a1", r2a1Text, r2Profile, tImm.plus(16, ChronoUnit.MINUTES)));
        Map<String, Object> r2a1Feedback = sixDimFeedback(r2a1Text,
                4, "把商品静态图文与动态价格库存做动静分离", "熟练运用读写动静分离与版本号校验解决高并发与强一致冲突。",
                3, "展示层读带 binlog 毫秒级淘汰的 Redis，真正创单计价时必须以交易域主库或强一致计价缓存的带版本号价格为准", "结合实际交易链路区分了展示态与创单态的不同一致性水位。",
                4, "宁可牺牲极少数过期瞬间重试体验，也绝不产生资损客诉", "备选权衡与资损底线判断非常清晰。",
                3, "若前端展示价与下单实算价不一致，明确弹窗提示用户确认后再扣款", "兼顾后端数据契约与用户侧交互闭环，表述严密。",
                3, "明确弹窗提示用户确认后再扣款", "给出了前后端版本比对的闭环校验办法。",
                null, "", "本题为技术架构取舍题，未涉及岗位动机维度。",
                "动静分离与展示态/计价态分级一致性设计成熟，资损红线意识强。",
                List.of("可补充强一致计价缓存在热点单品十万 QPS 下的分片或本地短暂合并读优化"),
                "补充说明计价版本不一致率在线上的监控告警指标。",
                "当推进这类跨商品域和交易域的改造遇到排期分歧时，你如何协调并验证结果？");
        immAnswers.add(immersiveAnswer(immA3Id, r2q1Id, r2q1, r2a1Text, str(scPhase1, "material"), 2, 3, "",
                "lead", r2Profile, r2a1Feedback, tImm.plus(16, ChronoUnit.MINUTES)));

        String r2q2 = "当推进这类跨商品域和交易域的计价版本号改造，商品团队担心改动面大影响大促排期时，你如何沟通、控制风险并验证结果？";
        String r2q2Id = deterministicId(user.id(), "imm-turn-r2q2");
        turns.add(interviewerTurn(r2q2Id, r2q2, "FOLLOW_UP", r2Profile, tImm.plus(17, ChronoUnit.MINUTES)));

        String r2a2Text = "当时商品组确实担心全量接口改协议来不及。我没有硬推一次性重构，而是先拉齐资损边界共识，"
                + "提议只对参与秒杀改价的 5% 活动 SKU 启用价格版本号校验并由我提供兼容老字段的 SDK 适配器，支持按品类开关秒级回退；"
                + "联调与灰度上线虽然顺利挡住了三次运营改价瞬间的旧价下单，但当时对灰度切换后长尾渠道客户端的弹窗放弃率统计还不够及时，这也是我事后复盘重点补齐的埋点。";
        turns.add(candidateTurn(immA4Id, "demo-imm-r2a2", r2a2Text, r2Profile, tImm.plus(22, ChronoUnit.MINUTES)));
        Map<String, Object> r2a2Feedback = sixDimFeedback(r2a2Text,
                3, "提供兼容老字段的 SDK 适配器，支持按品类开关秒级回退", "协议向后兼容与特性开关控制风险的工程手段合理。",
                3, "提议只对参与秒杀改价的 5% 活动 SKU 启用价格版本号校验", "明确了个人提出的范围收敛方案与适配器承担动作。",
                4, "我没有硬推一次性重构，而是先拉齐资损边界共识", "在排期约束与资损风险之间找到了最小可行切入点。",
                3, "先拉齐资损边界共识", "跨团队沟通重事实与兼容减负，逻辑清楚。",
                2, "当时对灰度切换后长尾渠道客户端的弹窗放弃率统计还不够及时", "坦诚复盘了长尾渠道放弃率观测滞后的不足，若补充补齐埋点后的定量对账数据会更完整。",
                3, "这也是我事后复盘重点补齐的埋点", "体现了从交付功能向关注业务端到端转化效果的成长意识。",
                "跨团队渐进式灰度策略务实，坦诚指出了长尾埋点滞后，后续需补齐改进后的定量验证闭环。",
                List.of("补充补齐弹窗埋点后改价冲突率与支付转化率的对比数据"),
                "针对跨团队灰度后的业务指标验证进行一轮 1 天间隔回忆巩固。",
                "接下来进入三面综合交流。");
        immAnswers.add(immersiveAnswer(immA4Id, r2q2Id, r2q2, r2a2Text, "", 2, 5, "",
                "lead", r2Profile, r2a2Feedback, tImm.plus(22, ChronoUnit.MINUTES)));

        // Round 3 · 陆遥 (lu)
        String r3q1 = "你好，我是三面面试官陆遥。结合岗位要求和你过往的高并发交易经历，为什么现阶段选择投递核心交易后端岗位，你觉得自己最需要补齐的一点是什么？";
        String r3q1Id = deterministicId(user.id(), "imm-turn-r3q1");
        turns.add(interviewerTurn(r3q1Id, r3q1, "NEXT", r3Profile, tImm.plus(24, ChronoUnit.MINUTES)));

        String r3a1Text = "我过去两年的核心成长都来自商品与订单链路的高并发稳定性攻坚，既喜欢把复杂并发边界推演清楚，也享受技术改进直接反映在交易成功率与零资损上的确定感，"
                + "这和贵团队高并发交易岗位的职责高度契合。回看前两轮和过往项目，我最需要改进的是在架构设计初期就同步定义业务侧观测指标，像刚才提到的长尾渠道放弃率，"
                + "我现在每次写技术方案都会强制附带监控大盘、告警阈值与回滚验证清单，用上线后一周的真实对账数据检验改进是否有效。";
        turns.add(candidateTurn(immA5Id, "demo-imm-r3a1", r3a1Text, r3Profile, tImm.plus(29, ChronoUnit.MINUTES)));
        Map<String, Object> r3a1Feedback = sixDimFeedback(r3a1Text,
                3, "现在每次写技术方案都会强制附带监控大盘、告警阈值与回滚验证清单", "将可观测性与回滚清单前置进方案评审，方法专业。",
                3, "过去两年的核心成长都来自商品与订单链路的高并发稳定性攻坚", "岗位匹配度建立在真实交易系统攻坚经历之上。",
                3, "最需要改进的是在架构设计初期就同步定义业务侧观测指标", "自我剖析具体，与二面暴露的真实案例前后呼应。",
                4, "既喜欢把复杂并发边界推演清楚，也享受技术改进直接反映在交易成功率与零资损上的确定感", "回应直接坦诚，动机与短板改进措施结构清晰。",
                3, "用上线后一周的真实对账数据检验改进是否有效", "给出了可执行、可检验的改进落地标准。",
                3, "这和贵团队高并发交易岗位的职责高度契合", "求职动机结合了过往积累与目标岗位核心挑战，有据可依。",
                "求职动机与过往交易经历紧密咬合，自我反思与二面案例一致且有具体的工程化改进闭环。",
                List.of("可再准备一个近期践行方案前置埋点后提前发现异常的小例子"),
                "保持用真实案例支撑职业规划与反思的表达习惯。",
                "面试接近尾声，你希望了解岗位、团队或工作方式的哪些信息？");
        immAnswers.add(immersiveAnswer(immA5Id, r3q1Id, r3q1, r3a1Text, "", 3, 6, "",
                "hr", r3Profile, r3a1Feedback, tImm.plus(29, ChronoUnit.MINUTES)));

        String r3q2 = "面试接近尾声，你希望了解岗位、团队或工作方式的哪些信息？请说明为什么关心这些问题。";
        String r3q2Id = deterministicId(user.id(), "imm-turn-r3q2");
        turns.add(interviewerTurn(r3q2Id, r3q2, "NEXT", r3Profile, tImm.plus(30, ChronoUnit.MINUTES)));

        String r3a2Text = "我想请教两个与日常工程实践相关的问题：第一，团队目前在大促压测和线上变更门禁上最看重哪些质量红线？"
                + "因为我之前落地过慢 SQL 与幂等回归门禁，想了解入职后如何更快融入现有的稳定性体系；"
                + "第二，新成员前三个月通常会从哪一类交易子域需求切入，团队内部是如何做故障复盘知识共享的？";
        turns.add(candidateTurn(immA6Id, "demo-imm-r3a2", r3a2Text, r3Profile, tImm.plus(33, ChronoUnit.MINUTES)));
        Map<String, Object> r3a2Feedback = sixDimFeedback(r3a2Text,
                null, "", "候选人反问环节不强求考核具体技术实现细节。",
                null, "", "反问聚焦未来团队工作方式，不计作既往项目深度。",
                3, "团队目前在大促压测和线上变更门禁上最看重哪些质量红线", "问题切入稳定性红线与前三个月融入路径，关注点有明确判断依据。",
                3, "我想请教两个与日常工程实践相关的问题", "分两点提问且说明了提问背景，得体清晰。",
                null, "", "反问环节不涉及已验证的项目结果指标。",
                3, "想了解入职后如何更快融入现有的稳定性体系", "结合自身稳定性经验了解团队工程文化与融入节奏，动机务实。",
                "反问紧扣工程质量红线与新人融入路径，合理未覆盖的技术与结果维度保持留空。",
                List.of(),
                "可根据目标公司的公开技术栈定制一题领域专属反问。",
                "谢谢，今天的面试就到这里。");
        immAnswers.add(immersiveAnswer(immA6Id, r3q2Id, r3q2, r3a2Text,
                "这是模拟岗位，没有真实雇主的薪酬、组织或录用信息。", 3, 8, "",
                "hr", r3Profile, r3a2Feedback, tImm.plus(33, ChronoUnit.MINUTES)));

        String closingText = "谢谢，今天的面试就到这里。复盘会在后台整理，你可以先回看对话。";
        String closingId = deterministicId(user.id(), "imm-turn-closing");
        turns.add(interviewerTurn(closingId, closingText, "NEXT", r3Profile, tImmEnd));

        immData.put("index", deck.size());
        immData.put("followups", 0);
        immData.put("status", "COMPLETED");
        immData.put("turns", turns);
        immData.put("answers", immAnswers);
        immData.put("draft", "");
        immData.put("elapsedSeconds", 1640);
        immData.put("activeSince", tImmEnd.toString());
        immData.put("endedAt", tImmEnd.toString());
        immData.put("prompt", r3q2);
        immData.put("question", Map.of("id", closingId, "text", closingText));
        immData.put("report", InterviewReport.build(immData));
        persist(user.id(), immId, "IMMERSIVE", immData, tImm, tImmEnd);

        // 7. 3 STORIES (P99 optimization, Distributed lock idempotency, Live slow SQL mitigation)
        String s1Content = p3a1Text;
        Map<String, Object> s1Outlines = new LinkedHashMap<>();
        s1Outlines.put("30秒", Map.of(
                "source", "MODEL",
                "length", "30秒",
                "sections", List.of(
                        Map.of("label", "瓶颈与结论", "quote", "大促前全链路压测在 18,000 QPS 下暴露商品列表 P99 升至 820ms，我分析慢日志与火焰图确认根因是深分页回表占 72% 耗时且冷门词穿透 DB。", "note", "开场一句话交代高并发水位、瓶颈指标与本人定位结论。"),
                        Map.of("label", "动作与结果", "quote", "经线上录制流量影子回放和大促实测，P99 稳定降至 115ms，缓存命中率达 98.6% 且价格字段走独立短缓存零差错。", "note", "收尾直接给出游标+多级缓存后的实测延迟与价格正确性保障。")
                )
        ));
        s1Outlines.put("2分钟", Map.of(
                "source", "MODEL",
                "length", "2分钟",
                "sections", List.of(
                        Map.of("label", "压测现象与归因", "quote", "大促前全链路压测在 18,000 QPS 下暴露商品列表 P99 升至 820ms，我分析慢日志与火焰图确认根因是深分页回表占 72% 耗时且冷门词穿透 DB。", "note", "先说明压测 QPS 与火焰图定位依据。"),
                        Map.of("label", "核心改造与权衡", "quote", "结合瀑布流无需跳页的交互，我主导将 SQL 改为权重加商品 ID 联合游标，并落地 Caffeine 30 秒本地缓存、Redis 随机 TTL 与布隆过滤器。", "note", "重点突出结合瀑布流交互放弃重型异构同步的权衡。"),
                        Map.of("label", "影子压测与线上结果", "quote", "经线上录制流量影子回放和大促实测，P99 稳定降至 115ms，缓存命中率达 98.6% 且价格字段走独立短缓存零差错。", "note", "补充影子流量回放与价格字段独立短缓存的一致性闭环。")
                )
        ));
        Map<String, Object> story1 = new LinkedHashMap<>();
        story1.put("demoSample", true);
        story1.put("title", "商品列表接口 P99 从 820ms 降至 115ms 的全链路优化");
        story1.put("content", s1Content);
        story1.put("originalText", s1Content);
        story1.put("sourcePracticeId", p3Id);
        story1.put("sourceAttemptId", p3a1Id);
        story1.put("sourceKind", "PRACTICE");
        story1.put("sourceQuestion", p1q1);
        story1.put("sourceUrl", "/review/" + p3Id);
        story1.put("sourceMode", "RECALL");
        story1.put("fictional", false);
        story1.put("confirmed", true);
        story1.put("outlines", s1Outlines);
        persist(user.id(), story1Id, "STORY", story1, t3.plus(15, ChronoUnit.MINUTES), t3.plus(20, ChronoUnit.MINUTES));

        String s2Content = p4a1Text;
        Map<String, Object> s2Outlines = new LinkedHashMap<>();
        s2Outlines.put("30秒", Map.of(
                "source", "MODEL",
                "length", "30秒",
                "sections", List.of(
                        Map.of("label", "问题与三层防线", "quote", "提交时我编写 Redis Lua 脚本原子校验并删除令牌以挡住 99% 并发重放，同时在订单表建立买家 ID 加幂等令牌的唯一索引做最终兜底。", "note", "快速点明令牌原子删除与数据库唯一索引兜底分工。"),
                        Map.of("label", "一致性边界与验证", "quote", "唯一索引异常捕获后幂等返回原单号，经两万并发重放压测验证零重单。", "note", "说明异常捕获幂等返回与并发重放压测结论。")
                )
        ));
        s2Outlines.put("2分钟", Map.of(
                "source", "MODEL",
                "length", "2分钟",
                "sections", List.of(
                        Map.of("label", "弱网重放痛点", "quote", "弱网下客户端超时重试与网关重发曾在压测中造成千分之三的重复创单。", "note", "交代触发幂等治理的压测数据背景。"),
                        Map.of("label", "Lua 原子校验与唯一索引", "quote", "提交时我编写 Redis Lua 脚本原子校验并删除令牌以挡住 99% 并发重放，同时在订单表建立买家 ID 加幂等令牌的唯一索引做最终兜底。", "note", "展开本人编写的原子脚本与表结构唯一约束。"),
                        Map.of("label", "切主丢锁边界与压测", "quote", "之所以不单靠 Redis 锁，是因为主从异步复制切主或 GC 停顿锁过期仍会放行并发请求，唯一索引异常捕获后幂等返回原单号，经两万并发重放压测验证零重单。", "note", "主动解释为什么 Redis 锁不能替代数据库唯一索引。")
                )
        ));
        Map<String, Object> story2 = new LinkedHashMap<>();
        story2.put("demoSample", true);
        story2.put("title", "高并发下单链路 Redis + Lua 与唯一索引双层幂等防重");
        story2.put("content", s2Content);
        story2.put("originalText", s2Content);
        story2.put("sourcePracticeId", p4Id);
        story2.put("sourceAttemptId", p4a1Id);
        story2.put("sourceKind", "PRACTICE");
        story2.put("sourceQuestion", p4q1);
        story2.put("sourceUrl", "/review/" + p4Id);
        story2.put("sourceMode", "DEEP_DIVE");
        story2.put("fictional", false);
        story2.put("confirmed", true);
        story2.put("outlines", s2Outlines);
        persist(user.id(), story2Id, "STORY", story2, t4.plus(20, ChronoUnit.MINUTES), t4.plus(25, ChronoUnit.MINUTES));

        String s3Content = "大促晚八点峰值期间，订单中心数据库 CPU 在 3 分钟内飙升至 96%，活跃连接池打满并危及下单主链路。"
                + "我通过 performance_schema 与慢日志定位到商家后台导出的多条件订单列表查询未命中索引且触发百万行文件排序。"
                + "为避免高负载直接 DDL 引发元数据锁雪崩，我先在 4 分钟内通过配置中心关闭非核心模糊筛选并对导出接口限流降级，使主库 CPU 回落至 55%；"
                + "随后在从库验证（buyer_id, order_status, created_at）联合覆盖索引并通过 gh-ost 无锁变更上线，12 分钟恢复核心交易，CPU 稳定在 32%，事后将 SQL 执行计划扫描行数门禁接入发布流水线。";
        Map<String, Object> story3 = new LinkedHashMap<>();
        story3.put("demoSample", true);
        story3.put("title", "大促峰值订单慢 SQL 12 分钟止血与联合索引重构");
        story3.put("content", s3Content);
        story3.put("originalText", s3Content);
        story3.put("requestId", "demo-manual-story-3");
        story3.put("sourceMode", "MANUAL");
        story3.put("sourceKind", "MANUAL");
        story3.put("sourceQuestion", "手动记录的经历");
        story3.put("fictional", false);
        story3.put("confirmed", false);
        story3.put("outlines", new LinkedHashMap<>());
        persist(user.id(), story3Id, "STORY", story3, now.minus(4, ChronoUnit.HOURS), now.minus(4, ChronoUnit.HOURS));

        // 8. 3 REVIEW_ITEMS (1 / 3 / 7 day review schedule)
        Map<String, Object> review1 = new LinkedHashMap<>();
        review1.put("demoSample", true);
        review1.put("sourceKind", "IMMERSIVE");
        review1.put("subjectId", immId);
        review1.put("sourceAttemptId", immA4Id);
        review1.put("title", ROLE + " · 三轮面试");
        review1.put("question", r2q2);
        review1.put("rubricVersion", SixDimensionRubric.VERSION);
        review1.put("focusKeys", List.of("outcome"));
        review1.put("focusLabels", List.of("结果与反思"));
        review1.put("reason", "【1 天复习节奏】补充跨团队灰度上线后长尾渠道弹窗放弃率与支付转化率的对账验证证据。");
        review1.put("sourceUrl", "/immersive/" + immId);
        review1.put("status", "ACTIVE");
        review1.put("intervalTargetDays", 1);
        review1.put("addedAt", now.minus(2, ChronoUnit.HOURS).toString());
        persist(user.id(), review1Id, "REVIEW_ITEM", review1, now.minus(2, ChronoUnit.HOURS), now.minus(2, ChronoUnit.HOURS));

        Map<String, Object> review2 = new LinkedHashMap<>();
        review2.put("demoSample", true);
        review2.put("sourceKind", "PRACTICE");
        review2.put("subjectId", p1Id);
        review2.put("sourceAttemptId", p1a1Id);
        review2.put("title", TARGET + " · " + str(node1, "label"));
        review2.put("question", p1q1);
        review2.put("rubricVersion", CoachAiAdapter.RUBRIC);
        review2.put("focusKeys", List.of("ownership", "outcome"));
        review2.put("focusLabels", List.of("个人行动", "验证与反思"));
        review2.put("reason", "【3 天复习节奏】已完成首轮脱稿回忆达标，按 3 天间隔再次巩固游标分页与多级缓存压测指标。");
        review2.put("sourceUrl", "/review/" + p1Id);
        review2.put("status", "ACTIVE");
        review2.put("intervalTargetDays", 3);
        review2.put("addedAt", t1.plus(10, ChronoUnit.MINUTES).toString());
        persist(user.id(), review2Id, "REVIEW_ITEM", review2, t1.plus(10, ChronoUnit.MINUTES), t3.plus(6, ChronoUnit.MINUTES));

        Map<String, Object> review3 = new LinkedHashMap<>();
        review3.put("demoSample", true);
        review3.put("sourceKind", "PRACTICE");
        review3.put("subjectId", p2Id);
        review3.put("sourceAttemptId", p2a1Id);
        review3.put("title", scenario.get("title"));
        review3.put("question", str(scPhase0, "question"));
        review3.put("rubricVersion", CoachAiAdapter.RUBRIC);
        review3.put("focusKeys", List.of("outcome"));
        review3.put("focusLabels", List.of("验证与反思"));
        review3.put("reason", "【7 天复习节奏】长周期巩固大促缓存集中失效故障排查的监控收敛判据与静态页回退阈值。");
        review3.put("sourceUrl", "/review/" + p2Id);
        review3.put("status", "ACTIVE");
        review3.put("intervalTargetDays", 7);
        review3.put("addedAt", t2.plus(15, ChronoUnit.MINUTES).toString());
        persist(user.id(), review3Id, "REVIEW_ITEM", review3, t2.plus(15, ChronoUnit.MINUTES), t2.plus(15, ChronoUnit.MINUTES));

        List<SeedEntry> created = List.of(
                new SeedEntry(planId, "PLAN"),
                new SeedEntry(p1Id, "PRACTICE"),
                new SeedEntry(p2Id, "PRACTICE"),
                new SeedEntry(p3Id, "PRACTICE"),
                new SeedEntry(p4Id, "PRACTICE"),
                new SeedEntry(immId, "IMMERSIVE"),
                new SeedEntry(story1Id, "STORY"),
                new SeedEntry(story2Id, "STORY"),
                new SeedEntry(story3Id, "STORY"),
                new SeedEntry(review1Id, "REVIEW_ITEM"),
                new SeedEntry(review2Id, "REVIEW_ITEM"),
                new SeedEntry(review3Id, "REVIEW_ITEM")
        );
        return buildSummary(user, created, true);
    }

    private record SeedEntry(String id, String kind) {}

    private Map<String, Object> buildSummary(AuthUser user, List<SeedEntry> entries, boolean seeded) {
        long plans = entries.stream().filter(e -> "PLAN".equals(e.kind())).count();
        long stories = entries.stream().filter(e -> "STORY".equals(e.kind())).count();
        long practices = entries.stream().filter(e -> "PRACTICE".equals(e.kind())).count();
        long immersive = entries.stream().filter(e -> "IMMERSIVE".equals(e.kind())).count();
        long reviewItems = entries.stream().filter(e -> "REVIEW_ITEM".equals(e.kind())).count();

        String planId = entries.stream().filter(e -> "PLAN".equals(e.kind())).map(SeedEntry::id).findFirst().orElse("");
        String immersiveId = entries.stream().filter(e -> "IMMERSIVE".equals(e.kind())).map(SeedEntry::id).findFirst().orElse("");

        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("plans", plans);
        counts.put("stories", stories);
        counts.put("practices", practices);
        counts.put("immersive", immersive);
        counts.put("reviewItems", reviewItems);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("seeded", seeded);
        out.put("alreadySeeded", !seeded);
        out.put("demoSample", true);
        out.put("plans", plans);
        out.put("stories", stories);
        out.put("practices", practices);
        out.put("immersive", immersive);
        out.put("reviewItems", reviewItems);
        out.put("counts", counts);
        out.put("planId", planId);
        out.put("immersiveId", immersiveId);
        out.put("statistics", history.statistics(user));
        return out;
    }

    private void persist(String userId, String id, String kind, Map<String, Object> data, Instant createdAt, Instant updatedAt) {
        CoachDocument doc = new CoachDocument();
        doc.setId(id);
        doc.setUserId(userId);
        doc.setKind(kind);
        doc.setPayload(write(data));
        TrainingSummary.from(kind, data).apply(doc);
        doc.setCreatedAt(createdAt);
        doc.setUpdatedAt(updatedAt);
        repo.saveAndFlush(doc);
    }

    private static String deterministicId(String userId, String slot) {
        return UUID.nameUUIDFromBytes((userId + ":demo-seed:" + slot).getBytes(StandardCharsets.UTF_8)).toString();
    }

    private static String reviewItemId(String userId, String sourceKind, String attemptId) {
        return UUID.nameUUIDFromBytes((userId + ":" + sourceKind + ":" + attemptId).getBytes(StandardCharsets.UTF_8)).toString();
    }

    private static Map<String, Object> planNode(
            String id,
            String label,
            String focus,
            String sourceQuote,
            String question,
            String status,
            int practiceCount,
            String lastPracticeId,
            String lastAttemptId,
            Instant lastPracticedAt,
            String lastFeedback
    ) {
        if (!RESUME.contains(sourceQuote)) {
            throw new IllegalStateException("Plan node quote must match RESUME verbatim: " + label);
        }
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("id", id);
        node.put("label", label);
        node.put("focus", focus);
        node.put("sourceQuote", sourceQuote);
        node.put("question", question);
        node.put("status", status);
        node.put("source", "MODEL");
        if (practiceCount > 0) {
            node.put("practiceCount", practiceCount);
            node.put("lastSource", "MODEL");
        }
        if (lastPracticeId != null) {
            node.put("lastPracticeId", lastPracticeId);
        }
        if (lastAttemptId != null) {
            node.put("lastAttemptId", lastAttemptId);
        }
        if (lastPracticedAt != null) {
            node.put("lastPracticedAt", lastPracticedAt.toString());
        }
        if (lastFeedback != null) {
            node.put("lastFeedback", lastFeedback);
        }
        return node;
    }

    private static Map<String, Object> fourDimFeedback(
            String answerText,
            Integer cScore, String cQuote, String cReason,
            Integer oScore, String oQuote, String oReason,
            Integer rScore, String rQuote, String rReason,
            Integer outScore, String outQuote, String outReason,
            String summary,
            List<String> gaps,
            String nextAction,
            String nextQuestion
    ) {
        List<Map<String, Object>> rawDims = List.of(
                dimRow("context", cScore, cQuote, cReason),
                dimRow("ownership", oScore, oQuote, oReason),
                dimRow("reasoning", rScore, rQuote, rReason),
                dimRow("outcome", outScore, outQuote, outReason)
        );
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("summary", summary);
        raw.put("dimensions", rawDims);
        raw.put("gaps", gaps);
        raw.put("nextAction", nextAction);
        raw.put("nextQuestion", nextQuestion);
        Map<String, Object> validated = CoachAiAdapter.validateReview(raw, answerText);
        attachEvidenceRefs(validated, answerText);
        validated.put("calibration", Map.of(
                "method", "AI_SECOND_PASS",
                "changes", List.of(),
                "level", LEVEL,
                "note", "已按中级后端工程师标准完成原话证据校验与二次复核；未覆盖维度保持留空。"
        ));
        return validated;
    }

    private static Map<String, Object> sixDimFeedback(
            String answerText,
            Integer kScore, String kQuote, String kReason,
            Integer eScore, String eQuote, String eReason,
            Integer rScore, String rQuote, String rReason,
            Integer cScore, String cQuote, String cReason,
            Integer oScore, String oQuote, String oReason,
            Integer mScore, String mQuote, String mReason,
            String summary,
            List<String> gaps,
            String nextAction,
            String nextQuestion
    ) {
        List<Map<String, Object>> rawDims = List.of(
                dimRow("knowledge", kScore, kQuote, kReason),
                dimRow("experience", eScore, eQuote, eReason),
                dimRow("reasoning", rScore, rQuote, rReason),
                dimRow("communication", cScore, cQuote, cReason),
                dimRow("outcome", oScore, oQuote, oReason),
                dimRow("motivation", mScore, mQuote, mReason)
        );
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("summary", summary);
        raw.put("dimensions", rawDims);
        raw.put("gaps", gaps);
        raw.put("nextAction", nextAction);
        raw.put("nextQuestion", nextQuestion);
        Map<String, Object> validated = SixDimensionRubric.validate(raw, answerText);
        attachEvidenceRefs(validated, answerText);
        validated.put("calibration", Map.of(
                "method", "AI_SECOND_PASS",
                "changes", List.of(),
                "level", LEVEL,
                "note", "六维逐字证据已校验并经 AI 二次复核；未覆盖维度保持 UNCOVERED 且分数为空。"
        ));
        return validated;
    }

    private static Map<String, Object> dimRow(String key, Integer score, String quote, String reason) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("key", key);
        row.put("score", score);
        row.put("quote", score == null ? "" : quote);
        row.put("reason", reason);
        return row;
    }

    private static void attachEvidenceRefs(Map<String, Object> feedback, String answerText) {
        for (Map<String, Object> dim : rows(feedback, "dimensions")) {
            if (dim.get("score") instanceof Number && !str(dim, "quote").isBlank()) {
                String quote = str(dim, "quote");
                int start = answerText.indexOf(quote);
                Map<String, Object> ref = new LinkedHashMap<>();
                ref.put("source", "TRANSCRIPT");
                ref.put("quote", quote);
                ref.put("startOffset", start);
                ref.put("endOffset", start + quote.length());
                dim.put("evidenceRef", ref);
            } else {
                dim.put("evidenceRef", null);
            }
        }
    }

    private static Map<String, Object> practiceAttempt(
            String id,
            String requestId,
            String questionId,
            String question,
            String text,
            int hintLevel,
            List<Map<String, Object>> hints,
            Map<String, Object> feedback,
            String practiceId,
            String material,
            String practiceMode,
            Instant answeredAt,
            int durationSeconds
    ) {
        Map<String, Object> turn = new LinkedHashMap<>();
        turn.put("id", id);
        turn.put("requestId", requestId);
        turn.put("questionId", questionId);
        turn.put("question", question);
        turn.put("text", text);
        turn.put("hintLevel", hintLevel);
        turn.put("hints", hints);
        turn.put("feedback", feedback);
        turn.put("practiceId", practiceId);
        turn.put("material", material);
        turn.put("answeredAt", answeredAt.toString());
        turn.put("practiceMode", practiceMode);
        turn.put("durationSeconds", durationSeconds);
        return turn;
    }

    private static Map<String, Object> buildFourDimComparison(
            Map<String, Object> originalAttempt,
            String afterText,
            Map<String, Object> beforeFeedback,
            Map<String, Object> afterFeedback
    ) {
        List<Map<String, Object>> dims = new ArrayList<>();
        for (Map<String, Object> next : rows(afterFeedback, "dimensions")) {
            Map<String, Object> prev = rows(beforeFeedback, "dimensions").stream()
                    .filter(d -> Objects.equals(d.get("key"), next.get("key")))
                    .findFirst().orElse(Map.of());
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("key", next.get("key"));
            item.put("label", next.get("label"));
            item.put("before", prev.get("score"));
            item.put("after", next.get("score"));
            item.put("beforeQuote", prev.getOrDefault("quote", ""));
            item.put("afterQuote", next.getOrDefault("quote", ""));
            item.put("delta", null);
            dims.add(item);
        }
        Map<String, Object> cmp = new LinkedHashMap<>();
        cmp.put("before", originalAttempt.get("text"));
        cmp.put("after", afterText);
        cmp.put("sameQuestion", true);
        cmp.put("beforeHintLevel", originalAttempt.get("hintLevel"));
        cmp.put("afterHintLevel", 0);
        cmp.put("scoreDelta", null);
        cmp.put("note", "前次使用了提示而本次独立脱稿作答，提示条件不同不直接宣称总分差值，请重点对照各维原话证据改进。");
        cmp.put("dimensions", dims);
        return cmp;
    }

    private static Map<String, Object> profileForRound(Map<String, Object> immData, int stageIndex) {
        immData.put("index", stageIndex);
        return InterviewerProfiles.effective(immData);
    }

    private static Map<String, Object> interviewerTurn(String id, String text, String action, Map<String, Object> profile, Instant at) {
        Map<String, Object> turn = new LinkedHashMap<>();
        turn.put("id", id);
        turn.put("role", "interviewer");
        turn.put("text", text);
        turn.put("action", action);
        turn.put("interviewerProfile", profile);
        turn.put("at", at.toString());
        return turn;
    }

    private static Map<String, Object> candidateTurn(String id, String requestId, String text, Map<String, Object> profile, Instant at) {
        Map<String, Object> turn = new LinkedHashMap<>();
        turn.put("id", id);
        turn.put("requestId", requestId);
        turn.put("role", "candidate");
        turn.put("text", text);
        turn.put("intent", "ANSWER");
        turn.put("interviewerProfile", profile);
        turn.put("at", at.toString());
        return turn;
    }

    private static Map<String, Object> immersiveAnswer(
            String id,
            String questionId,
            String question,
            String text,
            String material,
            int round,
            int stageIndex,
            String sourceQuote,
            String personaId,
            Map<String, Object> profile,
            Map<String, Object> feedback,
            Instant answeredAt
    ) {
        Map<String, Object> a = new LinkedHashMap<>();
        a.put("id", id);
        a.put("questionId", questionId);
        a.put("question", question);
        a.put("text", text);
        a.put("material", material);
        a.put("answeredAt", answeredAt.toString());
        a.put("gradeStatus", "COMPLETED");
        a.put("feedback", feedback);
        a.put("round", round);
        a.put("stageIndex", stageIndex);
        a.put("sourceQuote", sourceQuote);
        a.put("interviewer", InterviewBlueprint.persona(personaId));
        a.put("interviewerProfile", profile);
        a.put("style", profile.get("style"));
        return a;
    }

    private String write(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException("Cannot serialize demo seed payload", e);
        }
    }

    private Map<String, Object> parse(String json) {
        try {
            return mapper.readValue(json, new TypeReference<LinkedHashMap<String, Object>>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }
}
