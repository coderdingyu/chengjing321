import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Award,
  CalendarCheck,
  CheckCircle2,
  Clock3,
  Crosshair,
  Printer,
  Sparkles,
  Target,
  Timer,
} from "lucide-react";
import { api } from "../api";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Eyebrow,
  Meter,
  ProgressRing,
  Skeleton,
  Stat,
  Tag,
  cx,
} from "../ui/core";
import { TrendChart, type TrendPoint } from "../ui/charts";
import { CountUp } from "../ui/motion";
import { useToast } from "../ui/overlays";
import { modeNames, statusNames, type Practice } from "../coach/types";
import { post, useDashboard, usePageTitle } from "./shared";

type StatGroup = {
  kind: "PRACTICE" | "SIMULATION" | "IMMERSIVE";
  rubricVersion: string;
  sessions: number;
  completed: number;
  answers: number;
  assessed: number;
  pending: number;
  failed: number;
};

type StatisticsPayload = {
  totals: {
    sessions: number;
    completed: number;
    answers: number;
    assessed: number;
    pending: number;
    failed: number;
  };
  groups: StatGroup[];
  scorePolicy: string;
};

type ImmersiveItem = {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  updatedAt?: string;
  endedAt?: string;
  answers: {
    id: string;
    feedback?: {
      score?: number | null;
      dimensions?: { score?: number | null }[];
    };
  }[];
};

function computeScorePct(feedback?: {
  score?: number | null;
  dimensions?: { score?: number | null }[];
}): number | null {
  if (!feedback) return null;
  if (typeof feedback.score === "number" && Number.isFinite(feedback.score)) {
    return feedback.score <= 4.5 ? Math.round((feedback.score / 4) * 100) : Math.round(feedback.score);
  }
  const vals = (feedback.dimensions || [])
    .map((d) => d.score)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!vals.length) return null;
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return avg <= 4.5 ? Math.round((avg / 4) * 100) : Math.round(avg);
}

export function Growth() {
  usePageTitle("成长记录");
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error } = useDashboard();
  const [stats, setStats] = useState<StatisticsPayload | null>(null);
  const [rooms, setRooms] = useState<ImmersiveItem[]>([]);
  const [nodeFilter, setNodeFilter] = useState<"ALL" | "DONE" | "WORKING" | "UNPRACTICED">("ALL");
  const [startingNode, setStartingNode] = useState("");

  useEffect(() => {
    api<StatisticsPayload>("/coach/statistics")
      .then(setStats)
      .catch(() => undefined);
    api<ImmersiveItem[]>("/immersive")
      .then(setRooms)
      .catch(() => undefined);
  }, []);

  const nodes = useMemo(
    () =>
      data?.plans.flatMap((plan) =>
        plan.nodes.map((node) => ({ ...node, planId: plan.id, target: plan.target })),
      ) || [],
    [data],
  );

  const practiceAttempts = useMemo(
    () =>
      data?.practices.flatMap((practice) =>
        practice.answers.map((answer) => ({ ...answer, mode: practice.mode })),
      ) || [],
    [data],
  );

  const mixCounts = useMemo(
    () => [
      practiceAttempts.filter((a) => a.hintLevel === 0 && !["TRANSFER", "RECALL"].includes(a.mode))
        .length,
      practiceAttempts.filter((a) => a.hintLevel > 0).length,
      practiceAttempts.filter((a) => a.mode === "TRANSFER" && a.hintLevel === 0).length,
      practiceAttempts.filter((a) => a.mode === "RECALL" && a.hintLevel === 0).length,
    ],
    [practiceAttempts],
  );

  const trendPoints = useMemo<TrendPoint[]>(() => {
    if (!data) return [];
    const list: { id: string; at: number; label: string; score: number; subtitle: string }[] = [];

    data.practices.forEach((p: Practice) => {
      const scores = p.answers
        .map((a) => computeScorePct(a.feedback))
        .filter((v): v is number => v != null);
      if (!scores.length) return;
      const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
      const ts = Date.parse(p.answers.at(-1)?.answeredAt || p.updatedAt || p.createdAt) || 0;
      const d = ts ? new Date(ts) : null;
      list.push({
        id: `p-${p.id}`,
        at: ts,
        label: d ? `${d.getMonth() + 1}/${String(d.getDate()).padStart(2, "0")}` : "练习",
        score: avg,
        subtitle: modeNames[p.mode] || "专项练习",
      });
    });

    rooms.forEach((r) => {
      const scores = r.answers
        .map((a) => computeScorePct(a.feedback))
        .filter((v): v is number => v != null);
      if (!scores.length) return;
      const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
      const ts = Date.parse(r.endedAt || r.updatedAt || r.createdAt) || 0;
      const d = ts ? new Date(ts) : null;
      list.push({
        id: `i-${r.id}`,
        at: ts,
        label: d ? `${d.getMonth() + 1}/${String(d.getDate()).padStart(2, "0")}` : "面试",
        score: avg,
        subtitle: "沉浸面试",
      });
    });

    return list
      .sort((a, b) => a.at - b.at)
      .slice(-10)
      .map(({ id, label, score, subtitle }) => ({ id, label, score, subtitle }));
  }, [data, rooms]);

  const byKindSummary = useMemo(() => {
    const map: Record<
      "IMMERSIVE" | "SIMULATION" | "PRACTICE",
      { sessions: number; completed: number; answers: number; assessed: number }
    > = {
      IMMERSIVE: { sessions: 0, completed: 0, answers: 0, assessed: 0 },
      SIMULATION: { sessions: 0, completed: 0, answers: 0, assessed: 0 },
      PRACTICE: { sessions: 0, completed: 0, answers: 0, assessed: 0 },
    };
    stats?.groups.forEach((g) => {
      if (map[g.kind]) {
        map[g.kind].sessions += g.sessions;
        map[g.kind].completed += g.completed;
        map[g.kind].answers += g.answers;
        map[g.kind].assessed += g.assessed;
      }
    });
    return map;
  }, [stats]);

  const doneNodes = nodes.filter((n) =>
    ["INDEPENDENT", "TRANSFERRED", "RECALLED"].includes(n.status),
  ).length;
  const coveredNodes = nodes.filter((n) => n.status !== "UNPRACTICED").length;

  const filteredNodes = useMemo(() => {
    return nodes.filter((n) => {
      if (nodeFilter === "DONE")
        return ["INDEPENDENT", "TRANSFERRED", "RECALLED"].includes(n.status);
      if (nodeFilter === "WORKING")
        return ["NEEDS_WORK", "ASSISTED", "PRACTICED"].includes(n.status);
      if (nodeFilter === "UNPRACTICED") return n.status === "UNPRACTICED";
      return true;
    });
  }, [nodes, nodeFilter]);

  async function practiceNode(planId: string, nodeId: string) {
    setStartingNode(nodeId);
    try {
      const p = await post<{ id: string }>("/coach/practices", { planId, nodeId });
      navigate(`/practice/${p.id}`);
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setStartingNode("");
    }
  }

  if (!data) {
    return (
      <div className="space-y-5">
        <Skeleton width={240} height={34} />
        <Skeleton className="!rounded-xl4" height={220} />
        <Skeleton className="!rounded-xl3" height={240} />
        {error && <p className="os-inline-error">{error}</p>}
      </div>
    );
  }

  const totalAnswers =
    stats?.totals?.answers ??
    practiceAttempts.length +
      (data.simulations || []).reduce((s, x) => s + x.answers.length, 0) +
      rooms.reduce((s, x) => s + x.answers.length, 0);
  const independentPct = nodes.length ? (doneNodes / nodes.length) * 100 : 0;
  const coveredPct = nodes.length ? (coveredNodes / nodes.length) * 100 : 0;
  const mixTotal = Math.max(practiceAttempts.length, 1);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <Eyebrow>EVIDENCE OF PROGRESS</Eyebrow>
          <h1 className="mt-2 text-[28px] sm:text-[32px] font-semibold tracking-tight text-ink">
            成长记录
          </h1>
          <p className="mt-1.5 text-[14.5px] text-ink-2 max-w-[620px] leading-relaxed">
            每一次独立作答、提示辅助、新情境验证与间隔复习分开统计，所有能力判断均回溯你的原话证据。
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            variant="outline"
            icon={<Clock3 size={15} />}
            onClick={() => navigate("/history")}
          >
            全部练习记录
          </Button>
          <Button
            variant="outline"
            icon={<Printer size={15} />}
            onClick={() => window.print()}
          >
            打印成长档案
          </Button>
        </div>
      </header>

      {/* Hero Summary + Mastery Rings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card tone="warm" className="lg:col-span-8 !rounded-xl4 !p-6 sm:!p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-4 max-w-[440px]">
            <Tag tone="coral">真实作答星座</Tag>
            <h2 className="text-[22px] sm:text-[25px] font-semibold tracking-tight text-ink leading-snug">
              真正的底气，来自一次次把细节讲清楚。
            </h2>
            <div className="grid grid-cols-3 gap-4 pt-1">
              <Stat value={<CountUp to={totalAnswers} />} label="真实作答" suffix="次" />
              <Stat value={<CountUp to={doneNodes} />} label="独立掌握节点" suffix="个" />
              <Stat value={<CountUp to={data.stories.length} />} label="经历素材" suffix="篇" />
            </div>
          </div>

          <div className="flex items-center gap-5 justify-around md:justify-end shrink-0">
            <div className="text-center space-y-1.5">
              <ProgressRing
                value={independentPct}
                size={112}
                stroke={7}
                display={`${doneNodes}`}
                label="独立完成"
              />
              <div className="text-[12px] text-ink-2 font-medium num">
                {Math.round(independentPct)}% 达标
              </div>
            </div>
            <div className="text-center space-y-1.5">
              <ProgressRing
                value={coveredPct}
                size={112}
                stroke={7}
                display={`${coveredNodes}`}
                label="已练覆盖"
              />
              <div className="text-[12px] text-ink-2 font-medium num">
                {Math.round(coveredPct)}% 覆盖
              </div>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-4 !p-6 flex flex-col justify-between">
          <div>
            <span className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-600 grid place-items-center">
              <CalendarCheck size={20} />
            </span>
            <h3 className="mt-4 text-[18px] font-semibold text-ink">会回答，更要能迁移</h3>
            <p className="mt-2 text-[13.5px] text-ink-2 leading-relaxed">
              重答熟悉的问题后，再用陌生工作现场验证同一能力。只有证据达标且未使用提示，才记作独立掌握。
            </p>
          </div>
          <div className="pt-5 flex flex-col gap-2">
            <Button
              variant="sky"
              block
              iconRight={<ArrowRight size={15} />}
              onClick={() => navigate("/rehearsal")}
            >
              进入间隔复习清单
            </Button>
            <Button variant="ghost" size="sm" block onClick={() => navigate("/scenarios")}>
              去情境挑战验证迁移能力 ↗
            </Button>
          </div>
        </Card>
      </div>

      {/* Multi-Session TrendChart + Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7 !p-6 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-[17px] font-semibold text-ink">多场综合分趋势</h2>
              <p className="text-[12.5px] text-ink-3 mt-0.5">
                点击曲线上任一圆点可直接回看当场原话与证据复盘
              </p>
            </div>
            <Link
              to="/history"
              className="text-[12.5px] font-medium text-coral-600 hover:underline inline-flex items-center gap-1"
            >
              历史归档 <ArrowUpRight size={14} />
            </Link>
          </div>

          <div className="flex-1 flex flex-col justify-center">
            <TrendChart
              points={trendPoints}
              height={224}
              onSelect={(pt) => {
                if (pt.id?.startsWith("i-")) navigate(`/immersive/${pt.id.slice(2)}`);
                else if (pt.id?.startsWith("p-")) navigate(`/review/${pt.id.slice(2)}`);
              }}
            />
          </div>
        </Card>

        <Card className="lg:col-span-5 !p-6 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-[17px] font-semibold text-ink">训练构成与分级统计</h2>
            <p className="text-[12.5px] text-ink-3 mt-0.5">
              按练习形态与提示条件分列，不把不同量表混算成单一黑盒分
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                ["IMMERSIVE", "沉浸面试", AudioLines, "bg-coral-50 text-coral-700"],
                ["SIMULATION", "完整模拟", Timer, "bg-sky-50 text-sky-700"],
                ["PRACTICE", "专项练习", Crosshair, "bg-butter-50 text-butter-700"],
              ] as const
            ).map(([k, label, Icon, cls]) => (
              <Link
                key={k}
                to="/history"
                className="rounded-2xl border border-line bg-cream/50 hover:bg-cream-100/70 transition-colors p-3"
              >
                <span className={cx("w-7 h-7 rounded-xl grid place-items-center", cls)}>
                  <Icon size={15} />
                </span>
                <div className="mt-2 num text-[20px] font-semibold text-ink leading-none">
                  {byKindSummary[k].sessions}
                  <span className="text-[11px] font-normal text-ink-3 ml-0.5">场</span>
                </div>
                <div className="mt-1 text-[12px] text-ink-2">{label}</div>
                <div className="mt-0.5 text-[11px] text-ink-3 num">
                  {byKindSummary[k].assessed} 条证据
                </div>
              </Link>
            ))}
          </div>

          <div className="space-y-2.5 pt-1">
            <Meter
              label="独立无提示作答"
              right={`${mixCounts[0]} 次`}
              value={(mixCounts[0] / mixTotal) * 100}
              tone="mint"
            />
            <Meter
              label="提示辅助练习"
              right={`${mixCounts[1]} 次`}
              value={(mixCounts[1] / mixTotal) * 100}
              tone="butter"
            />
            <Meter
              label="间隔回忆与换题验证"
              right={`${mixCounts[2] + mixCounts[3]} 次`}
              value={((mixCounts[2] + mixCounts[3]) / mixTotal) * 100}
              tone="sky"
            />
          </div>
        </Card>
      </div>

      {/* Competency Nodes Mastery Matrix */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <Eyebrow>COMPETENCY MATRIX</Eyebrow>
            <h2 className="mt-1 text-[20px] font-semibold text-ink">能力节点掌握进度</h2>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ["ALL", `全部 (${nodes.length})`],
                ["DONE", `已独立掌握 (${doneNodes})`],
                ["WORKING", `打磨中 (${coveredNodes - doneNodes})`],
                ["UNPRACTICED", `待练习 (${nodes.length - coveredNodes})`],
              ] as const
            ).map(([key, label]) => (
              <Chip
                key={key}
                active={nodeFilter === key}
                onClick={() => setNodeFilter(key)}
              >
                {label}
              </Chip>
            ))}
          </div>
        </div>

        {nodes.length === 0 ? (
          <Card>
            <EmptyState
              mark={<Sparkles size={22} />}
              title="尚未建立简历深挖地图"
              action={
                <Button variant="primary" onClick={() => navigate("/map")}>
                  建立第一份深挖地图
                </Button>
              }
            >
              上传简历或粘贴项目经历后，系统会拆解核心能力节点并追踪每一次练习证据。
            </EmptyState>
          </Card>
        ) : filteredNodes.length === 0 ? (
          <Card className="text-center !py-10 text-ink-3 text-[13.5px]">
            当前筛选下暂无能力节点。
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredNodes.map((node) => {
              const isDone = ["INDEPENDENT", "TRANSFERRED", "RECALLED"].includes(node.status);
              const isWorking = ["NEEDS_WORK", "ASSISTED", "PRACTICED"].includes(node.status);
              const badgeTone = isDone ? "mint" : node.status === "NEEDS_WORK" ? "coral" : isWorking ? "butter" : undefined;

              return (
                <Card
                  key={node.id}
                  className="!p-5 flex flex-col justify-between gap-4 hover:border-line-strong transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={cx(
                            "w-8 h-8 rounded-xl grid place-items-center shrink-0",
                            isDone
                              ? "bg-mint-50 text-mint-600"
                              : isWorking
                                ? "bg-coral-50 text-coral-600"
                                : "bg-cream-100 text-ink-3",
                          )}
                        >
                          {isDone ? <Award size={16} /> : <Target size={16} />}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-[15px] font-semibold text-ink truncate">
                            {node.label}
                          </h3>
                          <p className="text-[11.5px] text-ink-3 truncate">{node.target}</p>
                        </div>
                      </div>

                      <Tag tone={badgeTone} plain>
                        {statusNames[node.status] || node.status}
                      </Tag>
                    </div>

                    <p className="mt-3 text-[13px] text-ink-2 leading-relaxed line-clamp-2">
                      {node.lastFeedback || node.focus}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-line/70">
                    <span className="text-[12px] text-ink-3 num">
                      {node.practiceCount ? `已练 ${node.practiceCount} 次` : "尚未作答"}
                    </span>
                    <div className="flex items-center gap-2">
                      {node.lastPracticeId && (
                        <Link
                          to={`/review/${node.lastPracticeId}`}
                          className="text-[12.5px] font-medium text-ink-2 hover:text-coral-600 inline-flex items-center gap-1 px-2 py-1"
                        >
                          查看依据 <ArrowUpRight size={13} />
                        </Link>
                      )}
                      <Button
                        size="sm"
                        variant={isDone ? "outline" : "soft"}
                        loading={startingNode === node.id}
                        onClick={() => void practiceNode(node.planId, node.id)}
                      >
                        {isDone ? "巩固" : "去练习"}
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {stats?.scorePolicy && (
        <p className="text-[12px] text-ink-3 flex items-center gap-1.5 px-1">
          <CheckCircle2 size={13} className="text-mint-600 shrink-0" />
          <span>{stats.scorePolicy}</span>
        </p>
      )}
    </div>
  );
}
