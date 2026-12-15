import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AudioLines,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Crosshair,
  Database,
  Loader2,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import { api } from "../api";
import { Button, Card, Chip, EmptyState, Eyebrow, Input, Skeleton, Tag, cx } from "../ui/core";
import { useToast } from "../ui/overlays";
import { formatDate, post, usePageTitle } from "./shared";

type HistoryItem = {
  id: string;
  kind: "PRACTICE" | "SIMULATION" | "IMMERSIVE";
  title: string;
  role: string;
  status: "ACTIVE" | "PAUSED" | "COMPLETED";
  rubricVersion: string;
  answerCount: number;
  assessedCount: number;
  pendingGradeCount: number;
  failedGradeCount: number;
  createdAt: string;
  updatedAt: string;
  sourceUrl: string;
};

type HistoryResponse = {
  items: HistoryItem[];
  page: number;
  size: number;
  total: number;
  hasMore: boolean;
};

type StatisticsResponse = {
  totals: {
    sessions: number;
    completed: number;
    answers: number;
    assessed: number;
    pending: number;
    failed: number;
  };
  scorePolicy: string;
};

const PAGE_SIZE = 12;

const kindMeta: Record<
  HistoryItem["kind"],
  { label: string; icon: typeof AudioLines; iconCls: string; tagTone: "coral" | "sky" | "butter" }
> = {
  IMMERSIVE: {
    label: "沉浸面试",
    icon: AudioLines,
    iconCls: "bg-coral-50 text-coral-600",
    tagTone: "coral",
  },
  SIMULATION: {
    label: "完整模拟",
    icon: Timer,
    iconCls: "bg-sky-50 text-sky-600",
    tagTone: "sky",
  },
  PRACTICE: {
    label: "专项练习",
    icon: Crosshair,
    iconCls: "bg-butter-50 text-butter-700",
    tagTone: "butter",
  },
};

export function History() {
  usePageTitle("练习记录");
  const navigate = useNavigate();
  const toast = useToast();

  const [kind, setKind] = useState<"" | "IMMERSIVE" | "SIMULATION" | "PRACTICE">("");
  const [status, setStatus] = useState<"" | "ACTIVE" | "PAUSED" | "COMPLETED">("");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const [data, setData] = useState<HistoryResponse | null>(null);
  const [stats, setStats] = useState<StatisticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(queryInput.trim());
      setPage(0);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        size: String(PAGE_SIZE),
      });
      if (kind) params.set("kind", kind);
      if (status) params.set("status", status);
      if (query) params.set("q", query);

      const res = await api<HistoryResponse>(`/coach/history?${params.toString()}`);
      setData(res);
      setError("");
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setLoading(false);
    }
  }, [page, kind, status, query]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    api<StatisticsResponse>("/coach/statistics")
      .then(setStats)
      .catch(() => undefined);
  }, []);

  async function seedDemo() {
    setSeeding(true);
    try {
      await post("/coach/demo-seed");
      setPage(0);
      await loadHistory();
      api<StatisticsResponse>("/coach/statistics")
        .then(setStats)
        .catch(() => undefined);
      toast.push("已加载作品集示例记录！");
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setSeeding(false);
    }
  }

  const hasFilters = Boolean(kind || status || query);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <Eyebrow>PRACTICE ARCHIVE</Eyebrow>
          <h1 className="mt-2 text-[28px] sm:text-[32px] font-semibold tracking-tight text-ink">
            练习记录
          </h1>
          <p className="mt-1.5 text-[14.5px] text-ink-2 max-w-[600px] leading-relaxed">
            按类型、状态与岗位关键词检索你的每一次开口，随时继续未完成的对话或回看证据复盘。
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {stats && (
            <span className="inline-flex items-center gap-2 h-10 px-4 rounded-full bg-surface border border-line shadow-soft text-[13px] text-ink-2">
              共 <b className="num text-ink font-semibold">{stats.totals.sessions}</b> 场 ·{" "}
              <b className="num text-mint-700 font-semibold">{stats.totals.assessed}</b> 条证据评价
            </span>
          )}
          <Button
            variant="primary"
            icon={<AudioLines size={16} />}
            onClick={() => navigate("/immersive")}
          >
            开始沉浸面试
          </Button>
        </div>
      </header>

      {error && <p className="os-inline-error">{error}</p>}

      {/* Filter & Search Toolbar */}
      <Card className="!p-4 sm:!p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="按训练类型筛选">
            {(
              [
                ["", "全部类型"],
                ["IMMERSIVE", "沉浸面试"],
                ["SIMULATION", "完整模拟"],
                ["PRACTICE", "专项练习"],
              ] as const
            ).map(([val, label]) => (
              <Chip
                key={val || "ALL"}
                active={kind === val}
                onClick={() => {
                  setKind(val);
                  setPage(0);
                }}
              >
                {label}
              </Chip>
            ))}
          </div>

          <div className="relative w-full lg:w-[320px]">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none"
            />
            <Input
              aria-label="搜索标题或岗位"
              maxLength={120}
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="搜索题目标题或目标岗位…"
              className="!pl-10 !pr-9 !py-2 !rounded-full"
            />
            {queryInput && (
              <button
                type="button"
                onClick={() => setQueryInput("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink"
                aria-label="清空搜索词"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t border-line/70">
          <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="按状态筛选">
            {(
              [
                ["", "全部状态"],
                ["ACTIVE", "进行中"],
                ["PAUSED", "已暂停"],
                ["COMPLETED", "已完成"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val || "ALL_STATUS"}
                type="button"
                aria-pressed={status === val}
                onClick={() => {
                  setStatus(val);
                  setPage(0);
                }}
                className={cx(
                  "h-7 px-3 rounded-full text-[12px] font-medium transition-colors",
                  status === val
                    ? "bg-ink text-cream font-semibold"
                    : "text-ink-2 hover:bg-cream-100",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-[12px] text-ink-3">
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setKind("");
                  setStatus("");
                  setQueryInput("");
                  setQuery("");
                  setPage(0);
                }}
                className="text-coral-600 hover:underline font-medium"
              >
                重置筛选
              </button>
            )}
            <span className="num">匹配 {data?.total ?? 0} 条记录</span>
          </div>
        </div>
      </Card>

      {/* Records List */}
      {loading && !data ? (
        <div className="space-y-3">
          <Skeleton className="!rounded-xl3" height={88} />
          <Skeleton className="!rounded-xl3" height={88} />
          <Skeleton className="!rounded-xl3" height={88} />
        </div>
      ) : data && data.items.length > 0 ? (
        <Card pad={false} className="overflow-hidden">
          <ul className="divide-y divide-line/80">
            {data.items.map((item) => {
              const meta = kindMeta[item.kind] || kindMeta.PRACTICE;
              const Icon = meta.icon;
              const isCompleted = item.status === "COMPLETED";
              const isPaused = item.status === "PAUSED";
              const isSixDim = item.rubricVersion?.includes("six") || item.kind === "IMMERSIVE";

              return (
                <li key={item.id}>
                  <Link
                    to={item.sourceUrl}
                    className="flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-4 px-5 py-4 hover:bg-cream-100/60 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <span
                        className={cx(
                          "w-11 h-11 rounded-2xl grid place-items-center shrink-0",
                          meta.iconCls,
                        )}
                      >
                        <Icon size={20} />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Tag tone={meta.tagTone} plain>
                            {meta.label}
                          </Tag>
                          {item.role && (
                            <span className="text-[12px] font-medium text-ink-2">{item.role}</span>
                          )}
                          <span className="text-[11.5px] text-ink-3">
                            {isSixDim ? "六维量表" : "四维量表"}
                          </span>
                          <span className="text-[12px] text-ink-3">
                            · 更新于 {formatDate(item.updatedAt, true)}
                          </span>
                        </div>

                        <h2 className="mt-1 text-[15px] font-semibold text-ink truncate">
                          {item.title || `${meta.label}记录`}
                        </h2>

                        <div className="mt-1 flex items-center gap-3 flex-wrap text-[12px] text-ink-3">
                          <span className="num">已作答 {item.answerCount} 题</span>
                          {item.assessedCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-mint-700 font-medium num">
                              <CheckCircle2 size={13} />
                              {item.assessedCount} 题含原话证据
                            </span>
                          )}
                          {item.pendingGradeCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-sky-700 font-medium num">
                              <Loader2 size={13} className="animate-spin" />
                              {item.pendingGradeCount} 题后台评分中
                            </span>
                          )}
                          {item.failedGradeCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-coral-700 font-medium num">
                              <AlertCircle size={13} />
                              {item.failedGradeCount} 题待重试评分
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-line/60">
                      <span
                        className={cx(
                          "text-[12px] font-medium px-2.5 py-0.5 rounded-full",
                          isCompleted
                            ? "bg-mint-50 text-mint-700"
                            : isPaused
                              ? "bg-butter-50 text-butter-700"
                              : "bg-coral-50 text-coral-700",
                        )}
                      >
                        {isCompleted ? "已完成" : isPaused ? "已暂停" : "进行中"}
                      </span>

                      <span
                        className={cx(
                          "inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-[13px] font-semibold transition-transform",
                          isCompleted
                            ? "border border-line bg-surface text-ink hover:border-line-strong"
                            : "bg-coral-500 text-white shadow-coral",
                        )}
                      >
                        {isCompleted ? (
                          <>
                            查看复盘 <ChevronRight size={15} />
                          </>
                        ) : isPaused ? (
                          <>
                            恢复 <RotateCcw size={13} />
                          </>
                        ) : (
                          <>
                            继续 <Play size={12} className="fill-current" />
                          </>
                        )}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Pagination */}
          {data.total > PAGE_SIZE && (
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-line bg-cream/40">
              <span className="text-[12.5px] text-ink-3 num">
                第 {page + 1} / {totalPages} 页 · 共 {data.total} 条
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page === 0 || loading}
                  icon={<ChevronLeft size={14} />}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  上一页
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!data.hasMore || loading}
                  iconRight={<ChevronRight size={14} />}
                  onClick={() => setPage((p) => p + 1)}
                >
                  下一页
                </Button>
              </div>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <EmptyState
            mark={<Sparkles size={22} />}
            title={hasFilters ? "没有符合当前筛选条件的练习记录" : "还没有任何练习记录"}
            action={
              hasFilters ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setKind("");
                    setStatus("");
                    setQueryInput("");
                    setQuery("");
                    setPage(0);
                  }}
                >
                  清除全部筛选条件
                </Button>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                  <Button
                    variant="primary"
                    loading={seeding}
                    icon={<Database size={15} />}
                    onClick={() => void seedDemo()}
                  >
                    一键加载体验示例
                  </Button>
                  <Button variant="outline" onClick={() => navigate("/immersive")}>
                    开启第一场面试
                  </Button>
                </div>
              )
            }
          >
            {hasFilters
              ? "可以尝试放宽类型/状态筛选，或换一个岗位关键词搜索。"
              : "完成沉浸面试、完整模拟或专项练习后，记录会自动归档在此。"}
          </EmptyState>
        </Card>
      )}

      {stats?.scorePolicy && (
        <p className="text-[12px] text-ink-3 flex items-center gap-1.5 px-1">
          <Clock3 size={13} className="shrink-0" />
          <span>{stats.scorePolicy}</span>
        </p>
      )}
    </div>
  );
}

export default History;
