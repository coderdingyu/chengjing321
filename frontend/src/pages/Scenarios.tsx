import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BriefcaseBusiness,
  Clock3,
  Compass,
  Layers3,
  Puzzle,
  Search,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Skeleton,
  Tag,
  type TagTone,
  cx,
} from "../ui/core";
import { Reveal, Stagger, StaggerItem } from "../ui/motion";
import { useToast } from "../ui/overlays";
import type { Scenario } from "../coach/types";
import { post, useDashboard, usePageTitle } from "./shared";

const ACCENTS: { tone: TagTone; iconBg: string; ringHover: string }[] = [
  {
    tone: "coral",
    iconBg: "bg-coral-50 text-coral-600 border-coral-100",
    ringHover: "hover:border-coral-300",
  },
  {
    tone: "mint",
    iconBg: "bg-mint-50 text-mint-600 border-mint-100",
    ringHover: "hover:border-mint-300",
  },
  {
    tone: "sky",
    iconBg: "bg-sky-50 text-sky-600 border-sky-100",
    ringHover: "hover:border-sky-300",
  },
  {
    tone: "butter",
    iconBg: "bg-butter-50 text-butter-700 border-butter-100",
    ringHover: "hover:border-butter-300",
  },
];

export function Scenarios() {
  usePageTitle("情境挑战");
  const { data, error } = useDashboard();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [starting, setStarting] = useState("");
  const [expandedId, setExpandedId] = useState("");
  const navigate = useNavigate();
  const toast = useToast();

  const scenarios = data?.scenarios || [];

  const roleStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of scenarios) {
      map.set(item.role, (map.get(item.role) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [scenarios]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scenarios.filter((scenario) => {
      if (role && scenario.role !== role) return false;
      if (!q) return true;
      const hay = `${scenario.title} ${scenario.role} ${scenario.tag} ${scenario.description} ${scenario.phases
        .map((p) => p.title)
        .join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [scenarios, role, search]);

  async function start(scenario: Scenario) {
    if (starting) return;
    setStarting(scenario.id);
    try {
      const practice = await post<{ id: string }>("/coach/practices", {
        mode: "SCENARIO",
        scenarioId: scenario.id,
      });
      navigate(`/practice/${practice.id}`);
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setStarting("");
    }
  }

  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-mint-50 border border-mint-100 text-mint-700 text-xs font-semibold">
            <Puzzle size={14} />
            工作现场情境挑战 · {roleStats.length || 11} 类岗位 · {scenarios.length || 33} 个真实感案例
          </div>
          <h1 className="mt-3 text-[26px] sm:text-[32px] font-semibold tracking-tight text-ink leading-tight">
            把专业能力，放进动态工作现场
          </h1>
          <p className="mt-2 text-[15px] text-ink-2 max-w-[640px] leading-relaxed">
            信息不完整、线上条件随时变化。每个案例分三阶段逐步展开，考察你怎么排查、取舍与验证，而不只是背诵标准答案。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button variant="outline" onClick={() => navigate("/simulation")}>
            完整逐题模拟
          </Button>
          <Button
            variant="primary"
            onClick={() => navigate("/immersive")}
            iconRight={<ArrowRight size={16} />}
          >
            三轮沉浸面试
          </Button>
        </div>
      </header>

      {/* Warm Hero Overview Banner */}
      <Reveal>
        <div
          className="rounded-xl4 border border-coral-100 p-5 sm:p-6 shadow-soft flex flex-col lg:flex-row lg:items-center justify-between gap-5"
          style={{ background: "var(--hero-gradient)" }}
        >
          <div className="space-y-1.5 max-w-[620px]">
            <div className="text-[12px] font-semibold text-coral-700 flex items-center gap-1.5">
              <Compass size={14} />
              三阶段递进演练机制
            </div>
            <h2 className="text-[18px] sm:text-[20px] font-semibold text-ink tracking-tight">
              第一幕定方向 · 第二幕迎突发 · 第三幕做复盘取舍
            </h2>
            <p className="text-[13.5px] text-ink-2 leading-relaxed">
              所有现场材料均为教学虚构案例，重点评估你的拆解路径与决策依据；保存至素材库时会自动标注「假设情境」来源徽章，不混淆真实简历经历。
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
            <div className="rounded-2xl bg-surface/90 border border-line px-3.5 py-2.5 text-center shadow-soft">
              <div className="num text-[20px] sm:text-[22px] font-semibold text-ink">
                {roleStats.length || 11}
              </div>
              <div className="text-[11.5px] text-ink-3">覆盖岗位方向</div>
            </div>
            <div className="rounded-2xl bg-surface/90 border border-line px-3.5 py-2.5 text-center shadow-soft">
              <div className="num text-[20px] sm:text-[22px] font-semibold text-ink">
                {scenarios.length || 33}
              </div>
              <div className="text-[11.5px] text-ink-3">三阶段现场案例</div>
            </div>
            <div className="rounded-2xl bg-surface/90 border border-line px-3.5 py-2.5 text-center shadow-soft">
              <div className="num text-[20px] sm:text-[22px] font-semibold text-coral-600">3 幕</div>
              <div className="text-[11.5px] text-ink-3">动态条件演进</div>
            </div>
          </div>
        </div>
      </Reveal>

      {error && (
        <Card className="border-coral-200 bg-coral-50/50 text-coral-700 text-sm">{error}</Card>
      )}

      {/* Search & Role Filter Bar */}
      <Card className="rounded-xl3 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <div className="relative flex-1 max-w-[440px]">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none"
            />
            <input
              type="search"
              aria-label="搜索案例"
              placeholder="搜索岗位、故障现象、业务冲突或考察重点…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full h-10 pl-10 pr-9 rounded-full bg-cream-100/70 border border-line focus:bg-surface focus:border-coral-400 focus:outline-none text-[13.5px] text-ink placeholder:text-ink-3 transition-colors"
            />
            {search && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full grid place-items-center text-ink-3 hover:text-ink hover:bg-cream-200/70"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 text-[12.5px] text-ink-3">
            <span>
              当前展示 <strong className="num text-ink font-semibold">{visible.length}</strong> /{" "}
              <span className="num">{scenarios.length}</span> 个现场案例
            </span>
            {(role || search) && (
              <button
                type="button"
                onClick={() => {
                  setRole("");
                  setSearch("");
                }}
                className="text-coral-600 hover:text-coral-700 font-medium ml-1"
              >
                重置筛选
              </button>
            )}
          </div>
        </div>

        {/* Role Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="按岗位分类筛选">
          <Chip active={!role} onClick={() => setRole("")}>
            全部岗位 <span className="num opacity-75 ml-0.5">{scenarios.length}</span>
          </Chip>
          {roleStats.map((item) => (
            <Chip
              key={item.name}
              active={role === item.name}
              onClick={() => setRole(role === item.name ? "" : item.name)}
            >
              {item.name}
              <span className="num opacity-70 ml-0.5">{item.count}</span>
            </Chip>
          ))}
        </div>
      </Card>

      {/* Scenario Cards Grid */}
      {!data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} height={290} className="rounded-xl3" />
          ))}
        </div>
      ) : visible.length ? (
        <Stagger className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" gap={0.04}>
          {visible.map((scenario, index) => {
            const accent = ACCENTS[index % ACCENTS.length];
            const previewOpen = expandedId === scenario.id;
            const firstMaterial = scenario.phases[0]?.material;

            return (
              <StaggerItem key={scenario.id} className="h-full">
                <article
                  className={cx(
                    "h-full rounded-xl3 bg-surface border border-line p-5 sm:p-6 shadow-soft hover:shadow-lift hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between",
                    accent.ringHover,
                  )}
                >
                  <div>
                    {/* Card Top Meta */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Tag plain className="font-semibold">
                          {scenario.role}
                        </Tag>
                        <Tag tone={accent.tone}>考察 · {scenario.tag}</Tag>
                      </div>
                      <span
                        className={cx(
                          "w-9 h-9 rounded-2xl border grid place-items-center shrink-0",
                          accent.iconBg,
                        )}
                      >
                        {index % 3 === 0 ? (
                          <Target size={18} />
                        ) : index % 3 === 1 ? (
                          <Layers3 size={18} />
                        ) : (
                          <BriefcaseBusiness size={18} />
                        )}
                      </span>
                    </div>

                    {/* Title & Situation Context */}
                    <h2 className="mt-4 text-[17px] font-semibold tracking-tight text-ink leading-snug">
                      {scenario.title}
                    </h2>
                    <p className="mt-2 text-[13.5px] text-ink-2 leading-relaxed">
                      {scenario.description}
                    </p>

                    {/* 3-Stage Progression */}
                    <div className="mt-4 rounded-2xl bg-cream-100/65 border border-line p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-[11.5px] text-ink-3 font-medium">
                        <span>三阶段现场推进</span>
                        {firstMaterial && (
                          <button
                            type="button"
                            onClick={() => setExpandedId(previewOpen ? "" : scenario.id)}
                            className="text-coral-600 hover:text-coral-700 font-semibold"
                          >
                            {previewOpen ? "收起背景" : "预览第一幕"}
                          </button>
                        )}
                      </div>
                      <ol className="space-y-1.5">
                        {scenario.phases.map((phase, phaseIndex) => (
                          <li
                            key={phase.title}
                            className="flex items-center gap-2 text-[12.5px] text-ink-2"
                          >
                            <span className="num w-5 h-5 rounded-full bg-surface border border-line text-[11px] font-semibold text-ink-3 grid place-items-center shrink-0">
                              {phaseIndex + 1}
                            </span>
                            <span className="truncate font-medium text-ink">{phase.title}</span>
                          </li>
                        ))}
                      </ol>
                      {previewOpen && firstMaterial && (
                        <div className="pt-2 mt-2 border-t border-line text-[12px] text-ink-2 leading-relaxed">
                          <span className="font-semibold text-ink">第一幕材料：</span>
                          {firstMaterial}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="mt-5 pt-3.5 border-t border-line flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-3 num">
                      <Clock3 size={14} />约 {scenario.minutes} 分钟
                    </span>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={starting === scenario.id}
                      onClick={() => void start(scenario)}
                      iconRight={<ArrowRight size={14} />}
                    >
                      一键开练
                    </Button>
                  </div>
                </article>
              </StaggerItem>
            );
          })}
        </Stagger>
      ) : (
        <EmptyState
          title="没有找到匹配的现场案例"
          mark={<Sparkles size={22} />}
          action={
            <Button
              variant="outline"
              onClick={() => {
                setRole("");
                setSearch("");
              }}
            >
              查看全部 {scenarios.length} 个案例
            </Button>
          }
        >
          试试切换其他岗位方向，或精简搜索关键词。
        </EmptyState>
      )}
    </div>
  );
}
