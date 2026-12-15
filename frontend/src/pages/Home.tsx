import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Crosshair,
  Database,
  Lightbulb,
  Library,
  Mic,
  Play,
  Puzzle,
  Quote,
  RotateCcw,
  Sparkles,
  Sun,
  Target,
  Timer,
  TrendingUp,
} from "lucide-react";
import { api } from "../api";
import { Button, Card, EmptyState, Skeleton, Tag, cx } from "../ui/core";
import { RadarChart, TrendChart, type RadarPoint, type TrendPoint } from "../ui/charts";
import { CountUp, Reveal } from "../ui/motion";
import { useToast } from "../ui/overlays";
import { modeNames, type Dashboard, type Practice } from "../coach/types";
import { formatDate, greeting, post, usePageTitle } from "./shared";

type ImmersiveSummary = {
  id: string;
  title: string;
  role?: string;
  level?: string;
  status: string;
  index?: number;
  totalStages?: number;
  createdAt: string;
  updatedAt?: string;
  endedAt?: string;
  answers: {
    id: string;
    answeredAt?: string;
    gradeStatus?: string;
    feedback?: {
      score?: number | null;
      source?: string;
      dimensions?: { key: string; label: string; score?: number | null }[];
    };
  }[];
  report?: {
    dimensions?: { key: string; label: string; score: number | null; coverage?: number }[];
  };
};

type RehearsalItem = {
  id: string;
  title: string;
  question: string;
  focusLabels: string[];
  stage: number;
  reviewCount: number;
  due: boolean;
  status: string;
  pendingPracticeId?: string;
};

type RehearsalOverview = {
  items: RehearsalItem[];
  suggestions: RehearsalItem[];
  dueCount: number;
};

type StatsResponse = {
  totals: {
    sessions: number;
    completed: number;
    answers: number;
    assessed: number;
    pending: number;
    failed: number;
  };
};

function computeAttemptPercent(
  feedback?: {
    score?: number | null;
    source?: string;
    dimensions?: { score?: number | null }[];
  } | null,
): number | null {
  if (!feedback) return null;
  if (typeof feedback.score === "number" && Number.isFinite(feedback.score)) {
    return feedback.score <= 4.5 ? Math.round((feedback.score / 4) * 100) : Math.round(feedback.score);
  }
  const scored = (feedback.dimensions || [])
    .map((d) => d.score)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!scored.length) return null;
  const avg = scored.reduce((a, b) => a + b, 0) / scored.length;
  return avg <= 4.5 ? Math.round((avg / 4) * 100) : Math.round(avg);
}

const stageIntervals: Record<number, string> = {
  0: "首次巩固 · 1 天间隔",
  1: "第 1 级 · 1 天间隔",
  2: "第 2 级 · 3 天间隔",
  3: "第 3 级 · 7 天间隔",
};

export function Home({ name }: { name: string }) {
  usePageTitle("今日工作台");
  const navigate = useNavigate();
  const toast = useToast();

  const [data, setData] = useState<Dashboard | null>(null);
  const [rooms, setRooms] = useState<ImmersiveSummary[]>([]);
  const [rehearsal, setRehearsal] = useState<RehearsalOverview | null>(null);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [nodeCursor, setNodeCursor] = useState(0);

  const loadAll = useCallback(async () => {
    try {
      const [dashboardRes, roomsRes, rehearsalRes, statsRes] = await Promise.all([
        api<Dashboard>("/coach/dashboard"),
        api<ImmersiveSummary[]>("/immersive").catch(() => []),
        api<RehearsalOverview>("/coach/rehearsal").catch(() => null),
        api<StatsResponse>("/coach/statistics").catch(() => null),
      ]);
      setData(dashboardRes);
      setRooms(roomsRes);
      setRehearsal(rehearsalRes);
      setStats(statsRes);
      setError("");
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleDemoSeed = async () => {
    setBusyKey("seed");
    try {
      const res = await post<{ seeded?: boolean; alreadySeeded?: boolean }>("/coach/demo-seed");
      await loadAll();
      toast.push(
        res.alreadySeeded
          ? "示例数据已在你的空间中，已为你刷新最新视图。"
          : "已加载「后端工程师 · 高并发商品与订单系统」作品集示例数据！",
      );
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setBusyKey("");
    }
  };

  const nodes = useMemo(
    () =>
      data?.plans.flatMap((plan) =>
        plan.nodes.map((node) => ({ ...node, planId: plan.id, target: plan.target })),
      ) || [],
    [data],
  );

  const candidateNodes = useMemo(() => {
    const priority = ["NEEDS_WORK", "ASSISTED", "UNPRACTICED", "PRACTICED"];
    const sorted = [...nodes].sort((a, b) => {
      const ia = priority.indexOf(a.status);
      const ib = priority.indexOf(b.status);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    return sorted;
  }, [nodes]);

  const recommendedNode = candidateNodes.length
    ? candidateNodes[nodeCursor % candidateNodes.length]
    : null;

  const activeRoom = useMemo(
    () => rooms.find((r) => r.status === "ACTIVE" || r.status === "PAUSED") || null,
    [rooms],
  );

  const activeSim = useMemo(
    () =>
      data?.simulations?.find((s) => s.status === "ACTIVE" || s.status === "PAUSED") || null,
    [data],
  );

  const answerCount = useMemo(() => {
    if (stats?.totals?.answers != null) return stats.totals.answers;
    if (!data) return 0;
    return (
      data.practices.reduce((sum, p) => sum + p.answers.length, 0) +
      (data.simulations || []).reduce((sum, s) => sum + s.answers.length, 0) +
      rooms.reduce((sum, r) => sum + r.answers.length, 0)
    );
  }, [stats, data, rooms]);

  const independentCount = useMemo(
    () =>
      nodes.filter((n) => ["INDEPENDENT", "TRANSFERRED", "RECALLED"].includes(n.status)).length,
    [nodes],
  );

  const dueItems = useMemo(() => {
    const active = rehearsal?.items.filter((i) => i.status !== "ARCHIVED") || [];
    return active.filter((i) => i.due || i.pendingPracticeId);
  }, [rehearsal]);

  const practicedDaysThisWeek = useMemo(() => {
    if (!data) return 0;
    const now = Date.now();
    const weekAgo = now - 7 * 24 * 3600 * 1000;
    const dayKeys = new Set<string>();
    const collect = (iso?: string) => {
      if (!iso) return;
      const t = Date.parse(iso);
      if (!Number.isNaN(t) && t >= weekAgo) {
        dayKeys.add(new Date(t).toDateString());
      }
    };
    data.practices.forEach((p) => p.answers.forEach((a) => collect(a.answeredAt)));
    (data.simulations || []).forEach((s) => s.answers.forEach((a) => collect(a.answeredAt)));
    rooms.forEach((r) => r.answers.forEach((a) => collect(a.answeredAt || r.createdAt)));
    return dayKeys.size;
  }, [data, rooms]);

  // Radar dimensions: prefer latest completed/scored immersive 6-dim report, with earliest scored room as baseline overlay
  const radarInfo = useMemo<{
    title: string;
    subtitle: string;
    dimensions: RadarPoint[];
    baselineDimensions?: RadarPoint[];
    best: { label: string; score: number } | null;
    weakest: { label: string; score: number } | null;
    targetUrl: string;
  }>(() => {
    const scoredRooms = rooms.filter((r) =>
      r.report?.dimensions?.some((d) => typeof d.score === "number"),
    );
    const scoredRoom = scoredRooms[0];
    if (scoredRoom?.report?.dimensions?.length) {
      const dims: RadarPoint[] = scoredRoom.report.dimensions.map((d) => ({
        label: d.label,
        score: d.score != null ? Math.round((d.score / 4) * 100) : null,
      }));
      const earliestRoom =
        scoredRooms.length >= 2 ? scoredRooms[scoredRooms.length - 1] : null;
      const baselineDims = earliestRoom?.report?.dimensions?.length
        ? earliestRoom.report.dimensions.map((d) => ({
            label: d.label,
            score: d.score != null ? Math.round((d.score / 4) * 100) : null,
          }))
        : undefined;
      const valid = dims.filter((d): d is { label: string; score: number } => d.score != null);
      const sorted = [...valid].sort((a, b) => b.score - a.score);
      return {
        title: "六维能力雷达",
        subtitle: baselineDims
          ? `最新「${scoredRoom.title}」对比首场基线（满分 100）`
          : `基于「${scoredRoom.title}」证据评估（满分 100）`,
        dimensions: dims,
        baselineDimensions: baselineDims,
        best: sorted[0] || null,
        weakest: sorted.length >= 2 ? sorted[sorted.length - 1] : null,
        targetUrl: `/immersive/${scoredRoom.id}`,
      };
    }

    const dimMap = new Map<string, { label: string; sum: number; count: number }>();
    data?.practices.forEach((p) =>
      p.answers.forEach((a) =>
        a.feedback?.dimensions?.forEach((d) => {
          const entry = dimMap.get(d.key) || { label: d.label, sum: 0, count: 0 };
          if (typeof d.score === "number") {
            entry.sum += (d.score / 4) * 100;
            entry.count += 1;
          }
          dimMap.set(d.key, entry);
        }),
      ),
    );
    if (dimMap.size >= 3) {
      const dims: RadarPoint[] = Array.from(dimMap.values()).map((d) => ({
        label: d.label,
        score: d.count > 0 ? Math.round(d.sum / d.count) : null,
      }));
      const valid = dims.filter((d): d is { label: string; score: number } => d.score != null);
      const sorted = [...valid].sort((a, b) => b.score - a.score);
      return {
        title: "核心能力分布",
        subtitle: "基于近期专项练习原话证据汇总",
        dimensions: dims,
        best: sorted[0] || null,
        weakest: sorted.length >= 2 ? sorted[sorted.length - 1] : null,
        targetUrl: "/history",
      };
    }

    return {
      title: "六维能力",
      subtitle: "完成面试或导入示例后自动生成证据雷达",
      dimensions: [],
      best: null,
      weakest: null,
      targetUrl: "/immersive",
    };
  }, [rooms, data]);

  // Multi-session TrendChart data across practices & immersive rooms
  const trendPoints = useMemo<TrendPoint[]>(() => {
    if (!data) return [];
    const sessions: { id: string; at: number; label: string; score: number; subtitle: string }[] = [];

    data.practices.forEach((p: Practice) => {
      const scores = p.answers
        .map((a) => computeAttemptPercent(a.feedback))
        .filter((v): v is number => v != null);
      if (!scores.length) return;
      const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
      const ts = Date.parse(p.answers.at(-1)?.answeredAt || p.updatedAt || p.createdAt) || 0;
      const dt = ts ? new Date(ts) : null;
      sessions.push({
        id: `p-${p.id}`,
        at: ts,
        label: dt ? `${dt.getMonth() + 1}/${String(dt.getDate()).padStart(2, "0")}` : "练习",
        score: avg,
        subtitle: modeNames[p.mode] || "专项练习",
      });
    });

    rooms.forEach((r) => {
      const scores = r.answers
        .map((a) => computeAttemptPercent(a.feedback))
        .filter((v): v is number => v != null);
      if (!scores.length) return;
      const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
      const ts = Date.parse(r.endedAt || r.updatedAt || r.createdAt) || 0;
      const dt = ts ? new Date(ts) : null;
      sessions.push({
        id: `i-${r.id}`,
        at: ts,
        label: dt ? `${dt.getMonth() + 1}/${String(dt.getDate()).padStart(2, "0")}` : "面试",
        score: avg,
        subtitle: "三轮沉浸面试",
      });
    });

    return sessions
      .sort((a, b) => a.at - b.at)
      .slice(-8)
      .map(({ id, label, score, subtitle }) => ({ id, label, score, subtitle }));
  }, [data, rooms]);

  const recentSessions = useMemo(() => {
    if (!data) return [];
    const merged = [
      ...rooms.map((r) => {
        const scores = r.answers
          .map((a) => computeAttemptPercent(a.feedback))
          .filter((v): v is number => v != null);
        const avg = scores.length
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : null;
        return {
          id: r.id,
          kind: "IMMERSIVE" as const,
          badge: "沉浸面试",
          title: r.title,
          date: r.updatedAt || r.createdAt,
          active: r.status !== "COMPLETED",
          progress: `${r.answers.length}/${r.totalStages || Math.max(r.answers.length, 6)}`,
          score: avg,
          to: `/immersive/${r.id}`,
        };
      }),
      ...data.practices.map((p) => {
        const scores = p.answers
          .map((a) => computeAttemptPercent(a.feedback))
          .filter((v): v is number => v != null);
        const avg = scores.length
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : null;
        return {
          id: p.id,
          kind: (p.mode === "SCENARIO" ? "SCENARIO" : "PRACTICE") as "SCENARIO" | "PRACTICE",
          badge: modeNames[p.mode] || "专项练习",
          title: p.title,
          date: p.updatedAt || p.createdAt,
          active: p.status === "ACTIVE",
          progress: `${p.answers.length} 次作答`,
          score: avg,
          to: p.status === "ACTIVE" ? `/practice/${p.id}` : `/review/${p.id}`,
        };
      }),
      ...(data.simulations || []).map((s) => ({
        id: s.id,
        kind: "SIMULATION" as const,
        badge: "完整模拟",
        title: s.title,
        date: s.answers.at(-1)?.answeredAt || "",
        active: s.status !== "COMPLETED",
        progress: `${s.answers.length}/${s.totalQuestions}`,
        score: null as number | null,
        to: `/simulation/${s.id}`,
      })),
    ];
    return merged.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0)).slice(0, 4);
  }, [data, rooms]);

  const isEmptyWorkspace =
    !loading &&
    data != null &&
    data.plans.length === 0 &&
    data.practices.length === 0 &&
    rooms.length === 0 &&
    (data.simulations?.length || 0) === 0;

  async function startRecommendedNode() {
    if (!recommendedNode) {
      navigate("/map");
      return;
    }
    setBusyKey("node");
    try {
      const practice = await post<{ id: string }>("/coach/practices", {
        planId: recommendedNode.planId,
        nodeId: recommendedNode.id,
      });
      navigate(`/practice/${practice.id}`);
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setBusyKey("");
    }
  }

  async function startRehearsalItem(item: RehearsalItem) {
    setBusyKey(`rev-${item.id}`);
    try {
      const practice = await post<{ id: string }>(`/coach/rehearsal/${item.id}/start`);
      navigate(`/practice/${practice.id}`);
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setBusyKey("");
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="space-y-2.5">
          <Skeleton width={160} height={14} />
          <Skeleton width={280} height={36} />
          <Skeleton width="60%" height={18} />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-8 !rounded-xl4" height={280} />
          <Skeleton className="lg:col-span-4 !rounded-xl3" height={280} />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="!rounded-xl3" height={120} />
          <Skeleton className="!rounded-xl3" height={120} />
          <Skeleton className="!rounded-xl3" height={120} />
          <Skeleton className="!rounded-xl3" height={120} />
        </div>
      </div>
    );
  }

  const latestScore = trendPoints.at(-1)?.score ?? null;
  const prevScore = trendPoints.length >= 2 ? trendPoints[trendPoints.length - 2].score : null;
  const firstScore = trendPoints.length >= 2 ? trendPoints[0].score : null;
  const scoreDelta = latestScore != null && prevScore != null ? latestScore - prevScore : null;
  const totalGain = latestScore != null && firstScore != null ? latestScore - firstScore : null;
  const targetLabel = data?.plans[0]?.target || "后端工程师 · 中级";
  const unconfirmedStories = (data?.stories || []).filter((s) => !s.confirmed).length;
  const nodeCoveragePct = nodes.length ? Math.round((independentCount / nodes.length) * 100) : 0;

  return (
    <div className="space-y-5">
      {error && <p className="os-inline-error">{error}</p>}

      {/* Greeting & Daily Coach Tip */}
      <section className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] text-ink-3 font-medium flex items-center gap-1.5">
            <Sun size={15} className="text-butter-500" />
            {new Date().toLocaleDateString("zh-CN", {
              month: "long",
              day: "numeric",
              weekday: "long",
            })}
          </p>
          <h1 className="mt-1.5 text-[28px] sm:text-[32px] leading-tight font-semibold tracking-tight text-ink">
            {greeting()}，{name}
          </h1>
          <p className="mt-2 text-[15px] text-ink-2 max-w-[640px] leading-relaxed">
            <span className="font-semibold text-ink">今日教练建议：</span>
            {recommendedNode
              ? "回答追问前先用一句话亮出结论，再展开 2–3 个你亲手落地的动作与验证指标。"
              : "先建立一份简历深挖地图或导入示例数据，让每一次开口都锚定真实经历。"}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-2 h-10 px-4 rounded-full bg-surface border border-line shadow-soft text-[13px] text-ink-2">
            <span className="flex gap-1" aria-hidden="true">
              {Array.from({ length: 7 }, (_, idx) => (
                <span
                  key={idx}
                  className={cx(
                    "w-1.5 h-4 rounded-full",
                    idx < practicedDaysThisWeek ? "bg-coral-500" : "bg-coral-100",
                  )}
                />
              ))}
            </span>
            本周已练 <b className="num text-ink font-semibold">{practicedDaysThisWeek}</b> 天
          </span>

          <Link
            to="/settings"
            className={cx(
              "inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full border text-[13px] font-medium transition-colors",
              data?.engine.configured
                ? "bg-mint-50 border-mint-100 text-mint-700"
                : "bg-butter-50 border-butter-100 text-butter-700",
            )}
          >
            <span
              className={cx(
                "w-2 h-2 rounded-full",
                data?.engine.configured ? "bg-mint-500 pulse-dot" : "bg-butter-500",
              )}
            />
            {data?.engine.configured ? "AI 评分已就绪" : "离线练习模式"}
          </Link>

          {!isEmptyWorkspace && (
            <button
              type="button"
              disabled={busyKey === "seed"}
              onClick={() => void handleDemoSeed()}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-surface border border-line shadow-soft text-[13px] font-medium text-ink-2 hover:text-coral-600 hover:border-coral-200 transition-colors"
              title="幂等写入示例训练数据（若已存在则不重复创建）"
            >
              <Database size={14} />
              {busyKey === "seed" ? "加载中…" : "示例数据"}
            </button>
          )}
        </div>
      </section>

      {/* Onboarding 3-Step Guide + One-Click Demo Seed */}
      {isEmptyWorkspace && (
        <Reveal>
          <Card
            tone="warm"
            className="!rounded-xl4 border border-coral-200/70 p-6 sm:p-7"
          >
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
              <div className="space-y-2 max-w-[640px]">
                <Tag tone="coral">快速上手 · 3 步体验</Tag>
                <h2 className="text-[21px] sm:text-[23px] font-semibold tracking-tight text-ink">
                  第一次进入澄镜？一键加载完整示例，或从真实简历开始
                </h2>
                <p className="text-[14px] text-ink-2 leading-relaxed">
                  无需配置 API Key 即可预览完整的「后端工程师 · 高并发商品与订单系统」训练闭环：包含 7 节点深挖地图、4 场带逐字证据引用的成长曲线、已完成的三轮沉浸面试六维报告与 3 篇高分经历素材。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Button
                  variant="primary"
                  size="lg"
                  loading={busyKey === "seed"}
                  icon={<Sparkles size={17} />}
                  onClick={() => void handleDemoSeed()}
                >
                  一键加载体验示例
                </Button>
                <Button variant="outline" size="lg" onClick={() => navigate("/map")}>
                  上传我的简历
                </Button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                {
                  step: "01",
                  title: "连接模型或离线体验",
                  desc: "支持阶跃 Step / DeepSeek / 通义千问 / OpenAI；未配密钥也可完整浏览与离线练习。",
                  to: "/settings",
                  cta: "模型与语音设置",
                },
                {
                  step: "02",
                  title: "生成简历深挖地图",
                  desc: "上传 PDF/Docx 简历并粘贴目标岗位 JD，拆解出面试官最可能连环追问的能力节点。",
                  to: "/map",
                  cta: "建立深挖地图",
                },
                {
                  step: "03",
                  title: "开启三轮沉浸面试",
                  desc: "3D VRM 面试官与表情化声波光球双引擎驱动，一面基础、二面取舍、三面动机全覆盖。",
                  to: "/immersive",
                  cta: "进入面试大厅",
                },
              ].map((item) => (
                <Link
                  key={item.step}
                  to={item.to}
                  className="group rounded-2xl bg-surface/90 hover:bg-surface border border-line p-4 transition-all hover:-translate-y-0.5 shadow-soft flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="num text-[12px] font-semibold px-2.5 py-0.5 rounded-full bg-coral-50 text-coral-700">
                        STEP {item.step}
                      </span>
                      <ArrowUpRight
                        size={15}
                        className="text-ink-3 group-hover:text-coral-600 transition-colors"
                      />
                    </div>
                    <h3 className="mt-2.5 text-[15px] font-semibold text-ink">{item.title}</h3>
                    <p className="mt-1 text-[12.5px] text-ink-2 leading-relaxed">{item.desc}</p>
                  </div>
                  <span className="text-[12.5px] font-semibold text-coral-700 inline-flex items-center gap-1">
                    {item.cta} <ChevronRight size={14} />
                  </span>
                </Link>
              ))}
            </div>
          </Card>
        </Reveal>
      )}

      {/* Row 1: Hero Card (8 cols) + Recommended Next Step (4 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <article
          className="lg:col-span-8 relative overflow-hidden rounded-xl4 border border-coral-100 shadow-lift"
          style={{ background: "var(--hero-gradient)" }}
        >
          {/* Warm Coach Floating Orb Illustration */}
          <svg
            className="absolute right-[-26px] top-[-14px] w-[290px] h-[250px] hidden md:block pointer-events-none"
            viewBox="0 0 300 260"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="home-hero-orb" cx="35%" cy="30%" r="75%">
                <stop offset="0%" stopColor="#FFD2B8" />
                <stop offset="55%" stopColor="#FF8D6E" />
                <stop offset="100%" stopColor="#F0603D" />
              </radialGradient>
            </defs>
            <circle cx="196" cy="112" r="88" fill="#FFD98A" opacity="0.38" />
            <path d="M122 236a62 62 0 0 1 124 0z" fill="#82DABB" opacity="0.52" />
            <rect
              x="236"
              y="34"
              width="42"
              height="42"
              rx="14"
              fill="#8EC8F2"
              opacity="0.55"
              transform="rotate(14 257 55)"
            />
            <path d="M94 72l4.5 12 12 4.5-12 4.5-4.5 12-4.5-12-12-4.5 12-4.5z" fill="#FF8D6E" />
            <g>
              <circle cx="182" cy="122" r="48" fill="url(#home-hero-orb)" />
              <ellipse
                cx="166"
                cy="104"
                rx="15"
                ry="8.5"
                fill="#ffffff"
                opacity="0.34"
                transform="rotate(-25 166 104)"
              />
              <rect x="168" y="114" width="6" height="13" rx="3" fill="#ffffff" />
              <rect x="188" y="114" width="6" height="13" rx="3" fill="#ffffff" />
              <path
                d="M242 105c8 10 8 25 0 35M254 95c13 15 13 39 0 55"
                fill="none"
                stroke="#FF8D6E"
                strokeWidth="3.8"
                strokeLinecap="round"
                opacity="0.68"
              />
            </g>
          </svg>

          <div className="relative p-6 sm:p-8">
            <span className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-surface/85 text-coral-700 text-[12px] font-semibold border border-coral-100">
              <AudioLines size={14} />
              沉浸面试 · 三轮 AI 面试官 + 实时语音 / 3D 形象
            </span>

            <h2 className="mt-4 text-[26px] sm:text-[30px] font-semibold tracking-tight leading-tight text-ink">
              开始一场沉浸面试
            </h2>
            <p className="mt-2 text-[15px] text-ink-2 max-w-[460px] leading-relaxed">
              像真实面试一样开口说。每一轮结束，你都会拿到一份逐字有据可查的六维复盘报告。
            </p>

            <div className="mt-5 inline-flex flex-wrap items-center gap-2 p-1.5 pl-4 rounded-full bg-surface/90 border border-line shadow-soft max-w-full">
              <span className="text-[12px] text-ink-3">目标方向</span>
              <span className="text-[13.5px] font-semibold text-ink truncate max-w-[240px]">
                {targetLabel}
              </span>
              <Link
                to="/immersive"
                className="h-7 px-3 rounded-full text-[12px] font-medium text-ink-2 hover:bg-cream-100 transition inline-flex items-center gap-1"
              >
                定制轮次 <ChevronRight size={13} />
              </Link>
            </div>

            {/* Three rounds strip */}
            <ol className="mt-5 grid grid-cols-3 gap-2 sm:gap-3 max-w-[620px]">
              {[
                { no: "1", round: "一面", focus: "技术基础", badgeCls: "bg-coral-50 text-coral-700" },
                { no: "2", round: "二面", focus: "方案取舍", badgeCls: "bg-sky-50 text-sky-700" },
                { no: "3", round: "三面", focus: "动机成长", badgeCls: "bg-mint-50 text-mint-700" },
              ].map((r) => (
                <li
                  key={r.no}
                  className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 p-3 rounded-2xl bg-surface/90 border border-line/80 shadow-soft min-w-0"
                >
                  <span
                    className={cx(
                      "num w-8 h-8 rounded-xl grid place-items-center text-[13px] font-semibold shrink-0",
                      r.badgeCls,
                    )}
                  >
                    {r.no}
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className="block text-[11.5px] text-ink-3">{r.round}</span>
                    <span className="block text-[13.5px] font-semibold text-ink truncate">
                      {r.focus}
                    </span>
                  </span>
                </li>
              ))}
            </ol>

            <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-3">
              <Button
                variant="primary"
                size="lg"
                icon={<Mic size={17} />}
                iconRight={<ArrowRight size={16} />}
                onClick={() => navigate("/immersive")}
              >
                开始面试
              </Button>

              {activeRoom ? (
                <Link
                  to={`/immersive/${activeRoom.id}`}
                  className="group flex items-center gap-3 h-12 pl-4 pr-3.5 rounded-full bg-surface/85 hover:bg-surface border border-coral-200 transition-colors min-w-0"
                >
                  <RotateCcw size={16} className="text-coral-600 shrink-0" />
                  <span className="min-w-0 leading-tight">
                    <span className="block text-[13.5px] font-semibold text-ink">继续上次面试</span>
                    <span className="block text-[11.5px] text-ink-3 truncate">
                      {activeRoom.title} · 已答 {activeRoom.answers.length}/
                      {activeRoom.totalStages || 6}
                    </span>
                  </span>
                  <ChevronRight
                    size={16}
                    className="text-ink-3 group-hover:translate-x-0.5 transition-transform shrink-0"
                  />
                </Link>
              ) : activeSim ? (
                <Link
                  to={`/simulation/${activeSim.id}`}
                  className="group flex items-center gap-3 h-12 pl-4 pr-3.5 rounded-full bg-surface/85 hover:bg-surface border border-coral-200 transition-colors min-w-0"
                >
                  <RotateCcw size={16} className="text-coral-600 shrink-0" />
                  <span className="min-w-0 leading-tight">
                    <span className="block text-[13.5px] font-semibold text-ink">继续完整模拟</span>
                    <span className="block text-[11.5px] text-ink-3 truncate">
                      {activeSim.title} · 已答 {activeSim.answers.length}/{activeSim.totalQuestions}
                    </span>
                  </span>
                  <ChevronRight size={16} className="text-ink-3 shrink-0" />
                </Link>
              ) : rooms[0] ? (
                <Link
                  to={`/immersive/${rooms[0].id}`}
                  className="group flex items-center gap-2.5 h-12 px-4 rounded-full bg-surface/80 hover:bg-surface border border-line transition-colors min-w-0 text-[13.5px] font-medium text-ink-2 hover:text-ink"
                >
                  <CheckCircle2 size={16} className="text-mint-500 shrink-0" />
                  <span className="truncate">查看最近三轮复盘报告</span>
                  <ChevronRight size={15} className="text-ink-3 shrink-0" />
                </Link>
              ) : null}
            </div>
          </div>
        </article>

        {/* Next Recommended Node Card */}
        <Card className="lg:col-span-4 flex flex-col !p-6">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-mint-700">
              <span className="w-7 h-7 rounded-xl bg-mint-50 grid place-items-center">
                <Sparkles size={15} />
              </span>
              推荐下一步
            </span>
            <span className="text-[11.5px] text-ink-3">
              {recommendedNode ? "来自深挖地图" : "准备起点"}
            </span>
          </div>

          <h3 className="mt-4 text-[19px] font-semibold tracking-tight text-ink">
            {recommendedNode ? recommendedNode.label : "拆解你的第一份深挖地图"}
          </h3>

          <div className="mt-3 relative rounded-2xl bg-mint-50/70 border border-mint-100 p-4 text-[13.5px] leading-relaxed text-ink-2">
            <Quote
              size={18}
              className="absolute -top-2.5 left-3 text-mint-600 bg-surface rounded-full p-0.5"
            />
            <span className="line-clamp-3">
              {recommendedNode
                ? recommendedNode.question || recommendedNode.focus
                : "粘贴一段核心项目经历或上传简历，自动生成面试官最常深挖的能力节点。"}
            </span>
          </div>

          {recommendedNode && (
            <>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="text-[12px] px-2.5 py-1 rounded-full bg-cream-100 text-ink-2 truncate max-w-[200px]">
                  {recommendedNode.target}
                </span>
                <span className="text-[12px] px-2.5 py-1 rounded-full bg-cream-100 text-ink-2">
                  约 5 分钟
                </span>
              </div>
              {recommendedNode.lastFeedback && (
                <p className="mt-3 text-[12.5px] text-ink-3 leading-relaxed line-clamp-2">
                  上次记录：{recommendedNode.lastFeedback}
                </p>
              )}
            </>
          )}

          <div className="mt-auto pt-5 space-y-2">
            <Button
              variant="ink"
              block
              loading={busyKey === "node"}
              iconRight={<ArrowRight size={15} />}
              onClick={() => void startRecommendedNode()}
            >
              {recommendedNode ? "练习这个节点" : "建立深挖地图"}
            </Button>
            {candidateNodes.length > 1 && (
              <button
                type="button"
                onClick={() => setNodeCursor((c) => c + 1)}
                className="w-full h-8 text-[12.5px] text-ink-3 hover:text-ink-2 transition-colors rounded-full"
              >
                换一个建议（{((nodeCursor % candidateNodes.length) + 1)}/{candidateNodes.length}）
              </button>
            )}
          </div>
        </Card>
      </section>

      {/* Row 2: 4 Core Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5" aria-label="核心训练指标">
        <Link
          to="/history"
          className="os-card os-card--interactive p-4 sm:p-5 block"
        >
          <div className="flex items-center justify-between">
            <span className="w-9 h-9 rounded-xl bg-coral-50 text-coral-600 grid place-items-center">
              <Mic size={18} />
            </span>
            <span className="text-[11px] font-semibold text-mint-700 bg-mint-50 px-2.5 py-0.5 rounded-full">
              {stats?.totals?.completed ?? 0} 场已完成
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1">
            <span className="num text-[30px] sm:text-[32px] font-semibold leading-none text-ink">
              <CountUp to={answerCount} />
            </span>
            <span className="text-[13px] text-ink-3">次</span>
          </div>
          <div className="mt-1.5 text-[13px] text-ink-2">累计真实作答</div>
        </Link>

        <Link
          to="/stories"
          className="os-card os-card--interactive p-4 sm:p-5 block"
        >
          <div className="flex items-center justify-between">
            <span className="w-9 h-9 rounded-xl bg-butter-50 text-butter-700 grid place-items-center">
              <Library size={18} />
            </span>
            <span className="text-[11px] font-semibold text-butter-700 bg-butter-50 px-2.5 py-0.5 rounded-full">
              {unconfirmedStories > 0 ? `${unconfirmedStories} 条待确认` : "随时提纲化"}
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1">
            <span className="num text-[30px] sm:text-[32px] font-semibold leading-none text-ink">
              <CountUp to={data?.stories.length || 0} />
            </span>
            <span className="text-[13px] text-ink-3">条</span>
          </div>
          <div className="mt-1.5 text-[13px] text-ink-2">经历素材库</div>
        </Link>

        <Link
          to="/map"
          className="os-card os-card--interactive p-4 sm:p-5 block"
        >
          <div className="flex items-center justify-between">
            <span className="w-9 h-9 rounded-xl bg-mint-50 text-mint-600 grid place-items-center">
              <Target size={18} />
            </span>
            <span className="num text-[11.5px] font-semibold text-ink-3">{nodeCoveragePct}%</span>
          </div>
          <div className="mt-4 flex items-baseline gap-1">
            <span className="num text-[30px] sm:text-[32px] font-semibold leading-none text-ink">
              <CountUp to={independentCount} />
            </span>
            <span className="num text-[15px] text-ink-3 font-medium">/{nodes.length || 0}</span>
          </div>
          <div className="mt-1.5 text-[13px] text-ink-2">已独立讲清能力节点</div>
          <div className="mt-2.5 h-1.5 rounded-full bg-mint-50 overflow-hidden">
            <div
              className="h-full rounded-full bg-mint-500 transition-all duration-500"
              style={{ width: `${nodeCoveragePct}%` }}
            />
          </div>
        </Link>

        <Link
          to="/rehearsal"
          className="os-card os-card--interactive p-4 sm:p-5 block"
        >
          <div className="flex items-center justify-between">
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 grid place-items-center">
              <CalendarCheck size={18} />
            </span>
            <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full">
              1 / 3 / 7 天节奏
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1">
            <span className="num text-[30px] sm:text-[32px] font-semibold leading-none text-ink">
              <CountUp to={dueItems.length} />
            </span>
            <span className="text-[13px] text-ink-3">题</span>
          </div>
          <div className="mt-1.5 text-[13px] text-ink-2">今日待复习</div>
        </Link>
      </section>

      {/* Row 3: Capability Radar + Multi-Session Score Trend */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5 !p-6 flex flex-col">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-semibold text-ink">{radarInfo.title}</h3>
              <p className="text-[12px] text-ink-3 mt-0.5">{radarInfo.subtitle}</p>
            </div>
            <Link
              to="/calibration"
              className="text-[12px] font-medium text-ink-2 hover:text-coral-600 inline-flex items-center gap-1 transition-colors shrink-0"
            >
              评分标准 <ArrowUpRight size={14} />
            </Link>
          </div>

          <div className="my-auto py-2">
            {radarInfo.dimensions.length >= 3 ? (
              <RadarChart
                dimensions={radarInfo.dimensions}
                baselineDimensions={radarInfo.baselineDimensions}
                max={100}
                onSelect={() => navigate(radarInfo.targetUrl)}
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-line bg-cream/60 px-5 py-10 my-2">
                <Sparkles size={22} className="text-coral-500" />
                <p className="mt-2 text-[13.5px] font-medium text-ink">尚无已评估的能力维度</p>
                <p className="mt-1 text-[12px] text-ink-3 max-w-[26ch]">
                  完成一场沉浸面试或点击一键加载示例数据即可点亮六维雷达图。
                </p>
              </div>
            )}
          </div>

          {radarInfo.best && (
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-mint-50/80 px-3.5 py-2.5">
                <div className="text-[11px] text-mint-700 font-medium">最稳定优势</div>
                <div className="text-[14px] font-semibold text-ink mt-0.5 truncate">
                  {radarInfo.best.label} <span className="num">{radarInfo.best.score}</span>
                </div>
              </div>
              {radarInfo.weakest && (
                <div className="rounded-2xl bg-coral-50 px-3.5 py-2.5">
                  <div className="text-[11px] text-coral-700 font-medium">下一个突破口</div>
                  <div className="text-[14px] font-semibold text-ink mt-0.5 truncate">
                    {radarInfo.weakest.label} <span className="num">{radarInfo.weakest.score}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-7 !p-6 flex flex-col">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-semibold text-ink">综合分成长趋势</h3>
              <p className="text-[12px] text-ink-3 mt-0.5">
                {trendPoints.length
                  ? `近 ${trendPoints.length} 场已验证证据表现 · 百分制映射`
                  : "按场次追踪原话证据得分走势"}
              </p>
            </div>
            {latestScore != null && (
              <div className="text-right">
                <div className="flex items-center justify-end gap-2">
                  <span className="num text-[30px] font-semibold leading-none text-ink">
                    {latestScore}
                  </span>
                  {scoreDelta != null && (
                    <span
                      className={cx(
                        "inline-flex items-center gap-0.5 text-[12px] font-semibold px-2 py-0.5 rounded-full num",
                        scoreDelta >= 0
                          ? "text-mint-700 bg-mint-50"
                          : "text-coral-700 bg-coral-50",
                      )}
                    >
                      <TrendingUp size={13} />
                      {scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta}
                    </span>
                  )}
                </div>
                {totalGain != null && (
                  <div className="text-[12px] text-ink-3 mt-1">
                    较首场记录{totalGain >= 0 ? "提升" : "变化"}{" "}
                    <b className="num text-ink font-semibold">
                      {totalGain >= 0 ? `+${totalGain}` : totalGain}
                    </b>{" "}
                    分
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 flex-1 flex flex-col justify-center">
            <TrendChart
              points={trendPoints}
              height={216}
              onSelect={(pt) => {
                if (pt.id?.startsWith("i-")) navigate(`/immersive/${pt.id.slice(2)}`);
                else if (pt.id?.startsWith("p-")) navigate(`/review/${pt.id.slice(2)}`);
              }}
            />
          </div>

          <p className="mt-3 text-[13px] text-ink-2 flex items-start gap-2 rounded-2xl bg-cream px-3.5 py-2.5">
            <Lightbulb size={16} className="text-butter-500 mt-0.5 shrink-0" />
            <span>
              {trendPoints.length >= 2
                ? "所有分数均严格校验你回答中的原句引用；未涉及的维度保持留空，绝不按 0 分拉低均值。"
                : "每完成一场带评分证据的练习或三轮面试，曲线都会自动追加新节点。"}
            </span>
          </p>
        </Card>
      </section>

      {/* Row 4: Recent Practice List + Today's Rehearsal List */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card pad={false} className="lg:col-span-7 overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-6 pt-6 pb-3">
            <h3 className="text-[16px] font-semibold text-ink">最近练习</h3>
            <Link
              to="/history"
              className="text-[12.5px] font-medium text-ink-2 hover:text-coral-600 inline-flex items-center gap-1 transition-colors"
            >
              全部记录 <ChevronRight size={15} />
            </Link>
          </div>

          {recentSessions.length ? (
            <ul className="px-3 pb-4 space-y-1">
              {recentSessions.map((item) => {
                const iconTone =
                  item.kind === "IMMERSIVE"
                    ? "bg-coral-50 text-coral-600"
                    : item.kind === "SCENARIO"
                      ? "bg-mint-50 text-mint-600"
                      : item.kind === "SIMULATION"
                        ? "bg-sky-50 text-sky-600"
                        : "bg-butter-50 text-butter-700";
                const badgeTone =
                  item.kind === "IMMERSIVE"
                    ? "bg-coral-50 text-coral-700"
                    : item.kind === "SCENARIO"
                      ? "bg-mint-50 text-mint-700"
                      : item.kind === "SIMULATION"
                        ? "bg-sky-50 text-sky-700"
                        : "bg-butter-50 text-butter-700";
                return (
                  <li key={`${item.kind}-${item.id}`}>
                    <Link
                      to={item.to}
                      className="flex items-center gap-3 sm:gap-4 px-3 py-3 rounded-2xl hover:bg-cream-100/70 transition-colors"
                    >
                      <span
                        className={cx(
                          "w-11 h-11 rounded-2xl grid place-items-center shrink-0",
                          iconTone,
                        )}
                      >
                        {item.kind === "IMMERSIVE" ? (
                          <AudioLines size={20} />
                        ) : item.kind === "SCENARIO" ? (
                          <Puzzle size={20} />
                        ) : item.kind === "SIMULATION" ? (
                          <Timer size={20} />
                        ) : (
                          <Crosshair size={20} />
                        )}
                      </span>

                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-2 flex-wrap">
                          <span
                            className={cx(
                              "text-[11px] font-semibold px-2 py-0.5 rounded-full",
                              badgeTone,
                            )}
                          >
                            {item.badge}
                          </span>
                          <span className="text-[12px] text-ink-3">
                            {formatDate(item.date, true)}
                          </span>
                        </span>
                        <span className="block mt-1 text-[14px] font-medium text-ink truncate">
                          {item.title}
                        </span>
                      </span>

                      <span className="text-right shrink-0">
                        {item.score != null && !item.active ? (
                          <span className="block num text-[18px] font-semibold leading-none text-ink">
                            {item.score}
                            <span className="text-[11px] text-ink-3 font-normal ml-0.5">分</span>
                          </span>
                        ) : (
                          <span className="block text-[12px] text-ink-3 num">{item.progress}</span>
                        )}
                        <span
                          className={cx(
                            "mt-1.5 inline-flex items-center gap-1 h-7 px-3 rounded-full text-[12px] font-semibold",
                            item.active
                              ? "bg-coral-500 text-white shadow-coral"
                              : "border border-line text-ink-2 bg-surface",
                          )}
                        >
                          {item.active ? (
                            <>
                              继续 <Play size={11} className="fill-current" />
                            </>
                          ) : (
                            "复盘"
                          )}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-6 pb-6">
              <EmptyState
                title="这里会留下你的每一次开口"
                action={
                  <Button variant="primary" size="sm" onClick={() => navigate("/immersive")}>
                    开启第一场面试
                  </Button>
                }
              >
                完成任意一场面试或专项练习后，可随时回到这里查看原话与复盘报告。
              </EmptyState>
            </div>
          )}
        </Card>

        {/* Today's Spaced-Repetition Rehearsal Card */}
        <Card id="home-review" className="lg:col-span-5 !p-6 flex flex-col scroll-mt-24">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-semibold text-ink">今日复习清单</h3>
              <p className="text-[12px] text-ink-3 mt-0.5">
                按 1 / 3 / 7 天间隔安排，不看旧稿先脱稿说一遍
              </p>
            </div>
            <Link
              to="/rehearsal"
              className="num text-[12px] font-semibold text-sky-700 bg-sky-50 px-2.5 py-1 rounded-full whitespace-nowrap hover:opacity-90"
            >
              待练 {dueItems.length} 题
            </Link>
          </div>

          {dueItems.length > 0 ? (
            <>
              <ul className="mt-4 space-y-2 flex-1">
                {dueItems.slice(0, 3).map((item) => (
                  <li
                    key={item.id}
                    className="rounded-2xl border border-line bg-cream/50 hover:bg-cream-100/70 transition-colors p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-ink leading-snug line-clamp-2">
                        {item.question}
                      </p>
                      <p className="mt-1.5 text-[11.5px] text-ink-3 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>{stageIntervals[item.stage] || "间隔巩固"}</span>
                        {item.focusLabels.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-sky-700 font-medium">
                              {item.focusLabels.slice(0, 2).join(" / ")}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="sky"
                      loading={busyKey === `rev-${item.id}`}
                      onClick={() => void startRehearsalItem(item)}
                    >
                      开练
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="mt-4 pt-2">
                <Button
                  variant="sky"
                  block
                  icon={<Play size={15} />}
                  onClick={() =>
                    dueItems[0] ? void startRehearsalItem(dueItems[0]) : navigate("/rehearsal")
                  }
                >
                  开始今日复习 · 共 {dueItems.length} 题
                </Button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <div className="w-14 h-14 rounded-2xl bg-sky-50 text-sky-600 grid place-items-center">
                <CalendarCheck size={24} />
              </div>
              <p className="mt-3 text-[15px] font-semibold text-ink">今日待复习全部清零</p>
              <p className="mt-1 text-[12.5px] text-ink-3 max-w-[26ch]">
                可以在复盘报告中把值得二次打磨的问题加入复习清单。
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => navigate("/rehearsal")}
              >
                打开复习清单
              </Button>
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}
