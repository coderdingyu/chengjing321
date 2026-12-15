package com.interviewos.resume;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * FR-GAP-01: Deterministic Resume x JD gap analysis, unquantified claim detection,
 * and countdown interview preparation planner across technical, product, data, design, and operations roles.
 */
public final class ResumeJdMatcher {
    private static final List<String> SKILL_CATALOG = List.of(
            // Backend & Systems
            "Java", "Spring Boot", "Spring Cloud", "Spring", "MyBatis", "JVM", "Netty", "Go", "Golang",
            "Python", "FastAPI", "Django", "C++", "Rust", "Node.js", "MySQL", "PostgreSQL", "Oracle",
            "MongoDB", "Redis", "Elasticsearch", "Kafka", "RocketMQ", "RabbitMQ", "gRPC", "Dubbo",
            "GraphQL", "REST", "WebSocket", "WebRTC", "Nginx", "Linux", "Docker", "Kubernetes", "K8s",
            "CI/CD", "Jenkins", "GitLab", "Prometheus", "Grafana", "OpenTelemetry", "分布式事务", "微服务",
            "高并发", "分库分表", "消息队列", "缓存一致性", "限流降级", "熔断", "幂等", "读写分离", "索引优化",
            // Frontend & Mobile
            "React", "Vue", "Angular", "Next.js", "TypeScript", "JavaScript", "HTML", "CSS", "Tailwind",
            "Webpack", "Vite", "Three.js", "WebGL", "Canvas", "SSR", "微前端", "性能优化", "跨端", "小程序",
            "Flutter", "Swift", "Kotlin", "Android", "iOS",
            // Data & AI
            "SQL", "Hive", "Spark", "Flink", "ClickHouse", "Airflow", "Hadoop", "ETL", "数据仓库",
            "A/B测试", "AB实验", "指标体系", "归因分析", "漏斗分析", "Tableau", "PowerBI", "Excel",
            "PyTorch", "TensorFlow", "LLM", "RAG", "Agent", "Prompt", "微调", "LoRA", "Transformer",
            "评测集", "向量检索", "多模态", "机器学习", "深度学习",
            // QA / Security
            "自动化测试", "性能压测", "JMeter", "Playwright", "Selenium", "Cypress", "灰度发布", "混沌工程",
            "OAuth2", "JWT", "RBAC", "加密", "防刷", "风控",
            // Product / Ops / Design / PM
            "PRD", "需求分析", "用户增长", "留存", "转化率", "商业化", "竞品分析", "路线图", "Figma",
            "设计系统", "可用性测试", "无障碍", "项目管理", "敏捷", "Scrum", "跨部门协作", "风险管理", "复盘"
    );

    private static final Pattern CLAIM_VERB = Pattern.compile("(?:优化|提升|降低|减少|重构|主导|负责|设计|搭建|实现|推动|增长|高并发|核心)");
    private static final Pattern HAS_NUMBER = Pattern.compile("\\d+(?:\\.\\d+)?\\s*(?:%|倍|万|亿|千|百|ms|毫秒|秒|s|QPS|RPS|TPS|人|次|个|天|小时|分钟|GB|MB|KB|TB|元)");

    private ResumeJdMatcher() {}

    public static List<String> extractSkills(String text) {
        if (text == null || text.isBlank()) return List.of();
        String lower = text.toLowerCase(Locale.ROOT);
        var found = new LinkedHashSet<String>();
        for (String skill : SKILL_CATALOG) {
            String needle = skill.toLowerCase(Locale.ROOT);
            if (isAsciiWord(needle)) {
                Pattern p = Pattern.compile("(?<![a-z0-9])" + Pattern.quote(needle) + "(?![a-z0-9])");
                if (p.matcher(lower).find()) found.add(skill);
            } else if (lower.contains(needle)) {
                found.add(skill);
            }
        }
        return List.copyOf(found);
    }

    public static Map<String, Object> analyze(String resumeText, String jdText, String targetRole, Integer daysUntilInterview) {
        String resume = resumeText == null ? "" : resumeText.trim();
        String jd = jdText == null ? "" : jdText.trim();
        String role = targetRole == null ? "" : targetRole.trim();

        List<String> resumeSkills = extractSkills(resume);
        List<String> jdSkills = extractSkills(jd);
        Set<String> resumeSet = new LinkedHashSet<>(resumeSkills);

        List<Map<String, Object>> matched = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        for (String skill : jdSkills) {
            if (resumeSet.contains(skill)) {
                matched.add(Map.of("skill", skill, "evidence", findSnippet(resume, skill)));
            } else {
                missing.add(skill);
            }
        }

        // Detect resume sentences claiming impact/optimization without concrete numbers or metrics
        List<Map<String, String>> unquantified = new ArrayList<>();
        for (String sentence : resume.split("[\\r\\n。；;]+")) {
            String s = sentence.trim();
            if (s.length() < 12 || s.length() > 260) continue;
            if (s.contains("@") || s.matches(".*(?:1[3-9]\\d{9}|身份证|出生日期).*")) continue;
            if (CLAIM_VERB.matcher(s).find() && !HAS_NUMBER.matcher(s).find()) {
                unquantified.add(Map.of(
                        "quote", s,
                        "hint", "这句话提到了优化/主导/核心动作，但缺少量化前后对比或验证指标，面试官极易连续追问效果口径。"
                ));
                if (unquantified.size() >= 4) break;
            }
        }

        Integer matchScore = null;
        if (!jdSkills.isEmpty()) {
            matchScore = (int) Math.round(matched.size() * 100.0 / jdSkills.size());
        }

        int days = daysUntilInterview == null ? 7 : Math.max(1, Math.min(90, daysUntilInterview));
        List<Map<String, Object>> countdownPlan = buildCountdownPlan(days, role, missing, unquantified, matched);

        var out = new LinkedHashMap<String, Object>();
        out.put("targetRole", role);
        out.put("resumeSkills", resumeSkills);
        out.put("jdSkills", jdSkills);
        out.put("matchedSkills", matched);
        out.put("missingFromResume", missing);
        out.put("unquantifiedClaims", unquantified);
        out.put("matchScore", matchScore);
        out.put("daysUntilInterview", days);
        out.put("countdownPlan", countdownPlan);
        out.put("summary", buildSummary(matchScore, matched.size(), missing.size(), unquantified.size()));
        return out;
    }

    private static List<Map<String, Object>> buildCountdownPlan(
            int days,
            String role,
            List<String> missing,
            List<Map<String, String>> unquantified,
            List<Map<String, Object>> matched
    ) {
        var plan = new ArrayList<Map<String, Object>>();
        int d1 = Math.max(1, days >= 7 ? 2 : 1);
        int d2 = Math.max(d1, days >= 7 ? 4 : Math.min(days, 2));

        plan.add(Map.of(
                "window", "第 1–" + d1 + " 天 · 补齐量化证据",
                "focus", unquantified.isEmpty()
                        ? "梳理代表作的架构取舍与个人贡献边界，准备 2 分钟与 5 分钟双版本讲述。"
                        : "优先补齐 " + unquantified.size() + " 条未量化简历陈述的压测/线上指标与验证闭环，防止一面深挖露怯。",
                "action", "前往「简历深挖地图」逐一脱稿演练核心项目节点"
        ));

        if (!missing.isEmpty()) {
            String topMissing = String.join("、", missing.stream().limit(4).toList());
            plan.add(Map.of(
                    "window", "第 " + Math.min(days, d1 + 1) + "–" + d2 + " 天 · 攻克 JD 高危盲区",
                    "focus", "目标 JD 重点要求「" + topMissing + "」，但简历中尚未体现相关证据；准备可迁移项目原理或诚实的学习落地路径。",
                    "action", "在沉浸面试中开启「严格追问」专项核查这些盲区"
            ));
        }

        plan.add(Map.of(
                "window", "最后 " + Math.max(1, days - d2) + " 天 · 全真语音三轮演练",
                "focus", "围绕" + (role.isBlank() ? "目标岗位" : role)
                        + (matched.isEmpty() ? "" : "核心匹配项（" + String.join("、", matched.stream().limit(3).map(m -> String.valueOf(m.get("skill"))).toList()) + "）")
                        + "完成至少 1 场完整三轮实时语音面试，重点消除长停顿与支支吾吾，把心理印象分稳定在内容分之上。",
                "action", "开启「三轮沉浸面试」实时语音并复盘三轨心理分报告"
        ));
        return plan;
    }

    private static String buildSummary(Integer matchScore, int matchedCount, int missingCount, int unquantifiedCount) {
        if (matchScore == null) {
            return unquantifiedCount > 0
                    ? "已从简历识别出 " + unquantifiedCount + " 处缺少量化指标的关键陈述；补充目标岗位 JD 后可生成精准盲区诊断。"
                    : "已提取简历核心技能画像；补充目标岗位 JD 后可生成精准匹配度与必考盲区诊断。";
        }
        return "简历与目标 JD 核心技能命中率约 " + matchScore + "%（命中 " + matchedCount + " 项，缺口 " + missingCount
                + " 项）；同时发现 " + unquantifiedCount + " 处易被面试官追问量化依据的经历陈述。";
    }

    private static String findSnippet(String resume, String skill) {
        String lowerSkill = skill.toLowerCase(Locale.ROOT);
        for (String line : resume.split("[\\r\\n。；;]+")) {
            if (line.toLowerCase(Locale.ROOT).contains(lowerSkill)) {
                String clean = line.trim();
                return clean.length() > 110 ? clean.substring(0, 110) + "…" : clean;
            }
        }
        return "";
    }

    private static boolean isAsciiWord(String s) {
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c > 127) return false;
        }
        return true;
    }
}
