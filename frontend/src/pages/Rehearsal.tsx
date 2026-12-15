import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Clock3,
  RefreshCcw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api";
import { Button, Card, Chip, EmptyState, Eyebrow, Input, Skeleton, Tag, cx } from "../ui/core";
import { CountUp } from "../ui/motion";
import { useToast } from "../ui/overlays";
import type { Practice } from "../coach/types";
import { formatDate, post, usePageTitle } from "./shared";

type ReviewItem = {
  id: string;
  sourceKind: "PRACTICE" | "SIMULATION" | "IMMERSIVE";
  subjectId: string;
  sourceAttemptId: string;
  title: string;
  question: string;
  focusLabels: string[];
  reason: string;
  sourceUrl: string;
  status: string;
  dueAt: string;
  due: boolean;
  mastered?: boolean;
  stage: number;
  reviewCount: number;
  pendingPracticeId?: string;
  lastOutcome: string;
  history: { practiceId: string; answeredAt: string; outcome: string; advanced: boolean }[];
};

type Overview = { items: ReviewItem[]; suggestions: ReviewItem[]; dueCount: number; rule: string };

const outcomes: Record<string, string> = {
  NOT_STARTED: "尚未复习",
  UNASSESSED: "已作答 · 待 AI 评价",
  ASSISTED: "本次使用了提示",
  MET_FOCUS: "关注维度已达标",
  KEEP_PRACTICING: "继续补充原话证据",
};

const stageBadges: Record<number, { text: string; tone: "coral" | "sky" | "mint" | "butter" }> = {
  0: { text: "首次巩固 · 1 天间隔", tone: "butter" },
  1: { text: "阶段 1 · 1 天间隔", tone: "sky" },
  2: { text: "阶段 2 · 3 天间隔", tone: "coral" },
  3: { text: "阶段 3 · 7 天长效巩固", tone: "mint" },
  4: { text: "已掌握毕业 · 终验通过", tone: "mint" },
};

const sourceLabel = (kind: ReviewItem["sourceKind"]) =>
  kind === "IMMERSIVE" ? "来自沉浸面试" : kind === "SIMULATION" ? "来自完整模拟" : "来自专项练习";

export function RehearsalPage() {
  usePageTitle("复习清单");
  const [data, setData] = useState<Overview>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState<"DUE" | "LATER" | "MASTERED" | "ARCHIVED">("DUE");
  const [search, setSearch] = useState("");
  const toast = useToast();
  const navigate = useNavigate();

  async function reload() {
    setData(await api<Overview>("/coach/rehearsal"));
  }

  useEffect(() => {
    void reload().catch((problem) => setError((problem as Error).message));
  }, []);

  async function action(item: ReviewItem, kind: "start" | "add" | "later" | "archive" | "restore") {
    setBusy(`${item.id || item.sourceAttemptId}:${kind}`);
    setError("");
    try {
      if (kind === "start") {
        const practice = await post<Practice>(`/coach/rehearsal/${item.id}/start`);
        navigate(`/practice/${practice.id}`);
        return;
      }
      if (kind === "add") {
        await post("/coach/rehearsal", {
          sourceKind: item.sourceKind,
          subjectId: item.subjectId,
          attemptId: item.sourceAttemptId,
        });
        setTab("DUE");
        toast.push("已加入间隔复习清单。");
      } else {
        await api(`/coach/rehearsal/${item.id}`, {
          method: "PUT",
          body: JSON.stringify({ action: kind }),
        });
        toast.push(
          kind === "later"
            ? "已顺延至明天复习。"
            : kind === "archive"
              ? "已归档该题，可随时在「已归档」恢复。"
              : "已恢复到待复习清单。",
        );
      }
      await reload();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy("");
    }
  }

  const groups = useMemo(() => {
    const active = data?.items.filter((item) => item.status !== "ARCHIVED" && item.status !== "MASTERED" && !item.mastered) || [];
    return {
      DUE: active.filter((item) => item.due || item.pendingPracticeId),
      LATER: active.filter((item) => !item.due && !item.pendingPracticeId),
      MASTERED: data?.items.filter((item) => item.status === "MASTERED" || item.mastered) || [],
      ARCHIVED: data?.items.filter((item) => item.status === "ARCHIVED") || [],
    };
  }, [data]);

  const visible = useMemo(
    () =>
      (groups[tab] || []).filter((item) =>
        `${item.title} ${item.question} ${item.focusLabels.join(" ")}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
      ),
    [groups, tab, search],
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <Eyebrow>SPACED RETRIEVAL · 1 / 3 / 7 DAYS</Eyebrow>
          <h1 className="mt-2 text-[28px] sm:text-[32px] font-semibold tracking-tight text-ink">
            复习清单
          </h1>
          <p className="mt-1.5 text-[14.5px] text-ink-2 max-w-[600px] leading-relaxed">
            不背标准稿，而是先合上旧答案脱稿说一遍，再对照原话证据看自己是否真正把薄弱点补齐。
          </p>
        </div>

        <Link
          to="/history"
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-surface border border-line shadow-soft text-[13px] font-medium text-ink-2 hover:text-coral-600 transition-colors"
        >
          从历史记录挑选题目 <ArrowUpRight size={14} />
        </Link>
      </header>

      {/* Spaced-Repetition Rhythm Banner */}
      <Card tone="warm" className="!rounded-xl4 !p-6 sm:!p-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 flex items-center gap-4">
            <div className="w-16 h-16 rounded-3xl bg-surface shadow-soft border border-coral-100 grid place-items-center shrink-0">
              <span className="num text-[28px] font-semibold text-coral-600 leading-none">
                <CountUp to={groups.DUE.length} />
              </span>
            </div>
            <div>
              <div className="text-[16px] font-semibold text-ink">今日待脱稿复习</div>
              <p className="mt-1 text-[13px] text-ink-2 leading-relaxed">
                卡壳时仍可打开分级提示，系统会如实记录提示条件；独立达标后自动推进至下一间隔。
              </p>
            </div>
          </div>

          <ol className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { step: "01", title: "脱稿回忆", desc: "隐藏旧稿独立作答" },
              { step: "02", title: "1 天间隔", desc: "首次达标次日复现" },
              { step: "03", title: "3 天间隔", desc: "巩固关键证据链" },
              { step: "04", title: "7 天间隔", desc: "内化为自然表达" },
            ].map((s) => (
              <li
                key={s.step}
                className="rounded-2xl bg-surface/90 border border-line/80 p-3 shadow-soft"
              >
                <span className="num text-[11px] font-semibold text-coral-700 bg-coral-50 px-2 py-0.5 rounded-full">
                  {s.step}
                </span>
                <strong className="block mt-2 text-[13.5px] font-semibold text-ink">
                  {s.title}
                </strong>
                <span className="block mt-0.5 text-[11.5px] text-ink-3">{s.desc}</span>
              </li>
            ))}
          </ol>
        </div>
      </Card>

      {error && <p className="os-inline-error">{error}</p>}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="复习状态分组">
          {(
            [
              ["DUE", "现在可练", groups.DUE.length],
              ["LATER", "计划中", groups.LATER.length],
              ["MASTERED", "已掌握毕业", groups.MASTERED.length],
              ["ARCHIVED", "已归档", groups.ARCHIVED.length],
            ] as const
          ).map(([key, label, count]) => (
            <Chip key={key} active={tab === key} onClick={() => setTab(key)}>
              {label}
              <span className="num text-[11px] opacity-75 ml-0.5">{count}</span>
            </Chip>
          ))}
        </div>

        <div className="relative w-full sm:w-[290px]">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none"
          />
          <Input
            aria-label="搜索复习题目"
            placeholder="搜索岗位、问题或能力点…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="!pl-9 !pr-8 !py-2 !rounded-full"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink"
              aria-label="清除搜索"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Review Cards Grid */}
      {!data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="!rounded-xl3" height={220} />
          <Skeleton className="!rounded-xl3" height={220} />
        </div>
      ) : visible.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visible.map((item) => {
            const isMastered = item.status === "MASTERED" || item.mastered;
            const stageMeta = stageBadges[Math.min(4, Math.max(0, item.stage))] || stageBadges[0];
            return (
              <Card
                key={item.id}
                className="!p-5 sm:!p-6 flex flex-col justify-between gap-4 hover:border-line-strong transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Tag
                        tone={
                          item.pendingPracticeId
                            ? "butter"
                            : isMastered
                              ? "mint"
                              : item.status === "ARCHIVED"
                                ? undefined
                                : item.due
                                  ? "coral"
                                  : "sky"
                        }
                      >
                        {item.pendingPracticeId
                          ? "有未完成草稿"
                          : isMastered
                            ? "已掌握毕业"
                            : item.status === "ARCHIVED"
                              ? "已归档"
                              : item.due
                                ? "今日到期可练"
                                : `下次：${formatDate(item.dueAt, true)}`}
                      </Tag>
                      <Tag tone={stageMeta.tone} plain>
                        {stageMeta.text}
                      </Tag>
                    </div>
                    <span className="text-[11.5px] text-ink-3">{sourceLabel(item.sourceKind)}</span>
                  </div>

                  <div>
                    <p className="text-[12px] font-medium text-ink-3">{item.title}</p>
                    <h3 className="mt-1 text-[16px] font-semibold text-ink leading-snug">
                      {item.question}
                    </h3>
                  </div>

                  {item.focusLabels.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.focusLabels.map((label) => (
                        <span
                          key={label}
                          className="text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700"
                        >
                          关注 · {label}
                        </span>
                      ))}
                    </div>
                  )}

                  {item.reason && (
                    <p className="text-[13px] text-ink-2 leading-relaxed bg-cream/70 rounded-2xl px-3.5 py-2.5 border border-line/60">
                      {item.reason}
                    </p>
                  )}

                  {/* Stage progress bar & footprint */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div
                      className="flex items-center gap-1.5"
                      aria-label={`当前第 ${item.stage} 级间隔`}
                    >
                      {[1, 2, 3].map((s) => (
                        <span
                          key={s}
                          className={cx(
                            "h-2 w-7 rounded-full transition-colors",
                            item.stage >= s ? "bg-mint-500" : "bg-line",
                          )}
                        />
                      ))}
                    </div>
                    <span className="text-[12px] text-ink-3 num">
                      已练 {item.reviewCount} 次 · {outcomes[item.lastOutcome] || item.lastOutcome}
                    </span>
                  </div>

                  {item.history.length > 0 && (
                    <details className="rounded-2xl border border-line/80 bg-cream/40 px-3.5 py-2 text-[12px]">
                      <summary className="cursor-pointer font-medium text-ink-2 select-none">
                        查看过往复习足迹（{item.history.length} 次）
                      </summary>
                      <div className="mt-2 space-y-1.5 pt-2 border-t border-line/60">
                        {item.history
                          .slice(-4)
                          .reverse()
                          .map((h) => (
                            <Link
                              key={h.practiceId}
                              to={`/review/${h.practiceId}`}
                              className="flex items-center justify-between text-ink-2 hover:text-coral-600 py-0.5"
                            >
                              <span>
                                {formatDate(h.answeredAt, true)} ·{" "}
                                {outcomes[h.outcome] || h.outcome}
                                {!h.advanced ? "（保持当前间隔）" : "（推进间隔）"}
                              </span>
                              <span className="font-medium shrink-0">复盘 ↗</span>
                            </Link>
                          ))}
                      </div>
                    </details>
                  )}
                </div>

                {/* Actions Footer */}
                <div className="flex items-center justify-between gap-2 flex-wrap pt-3 border-t border-line/80">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.status === "ARCHIVED" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        icon={<RotateCcw size={13} />}
                        loading={busy === `${item.id}:restore`}
                        onClick={() => void action(item, "restore")}
                      >
                        恢复到清单
                      </Button>
                    ) : (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          loading={busy === `${item.id}:start`}
                          iconRight={<ArrowRight size={14} />}
                          onClick={() => void action(item, "start")}
                        >
                          {item.pendingPracticeId
                            ? "继续本次复习"
                            : item.due
                              ? "脱稿开始复习"
                              : "提前练一次"}
                        </Button>
                        {!item.pendingPracticeId && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={!!busy}
                            icon={<CalendarClock size={14} />}
                            onClick={() => void action(item, "later")}
                          >
                            明天再练
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!!busy}
                          icon={<Archive size={14} />}
                          onClick={() => void action(item, "archive")}
                        >
                          归档
                        </Button>
                      </>
                    )}
                  </div>

                  <Link
                    to={item.sourceUrl}
                    className="text-[12.5px] font-medium text-ink-3 hover:text-coral-600 inline-flex items-center gap-1"
                  >
                    原始记录 <ArrowUpRight size={13} />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <EmptyState
            mark={<CalendarCheck size={22} />}
            title={
              search
                ? "没有找到匹配的复习题目"
                : tab === "DUE"
                  ? "当前没有到期需要复习的题目"
                  : tab === "LATER"
                    ? "暂无排在后续日期的题目"
                    : tab === "MASTERED"
                      ? "暂无已毕业题目，完成 1/3/7 天三轮脱稿达标后自动毕业"
                      : "归档夹还是空的"
            }
            action={
              search ? (
                <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                  清空搜索词
                </Button>
              ) : undefined
            }
          >
            可以从下方智能推荐的待补强回答中一键加入，或在任意复盘报告点击「加入复习清单」。
          </EmptyState>
        </Card>
      )}

      {data?.rule && (
        <p className="text-[12px] text-ink-3 flex items-start gap-1.5 px-1">
          <CheckCircle2 size={14} className="text-mint-600 mt-0.5 shrink-0" />
          <span>
            {data.rule} 关注维度均达到 3 分且本次未使用提示才推进间隔；本题未涉及的维度不要求强行覆盖。
          </span>
        </p>
      )}

      {/* Smart Suggestions from Previous Answers */}
      {!!data?.suggestions.length && (
        <section className="space-y-3.5 pt-2">
          <div>
            <Eyebrow>RECOMMENDED FOR RETRIEVAL</Eyebrow>
            <h2 className="mt-1 text-[20px] font-semibold text-ink">值得再说一遍的过往回答</h2>
            <p className="text-[13px] text-ink-3 mt-0.5">
              系统从你此前使用过提示或仍有补强空间的回答中挑出了这些片段
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.suggestions.map((item) => (
              <Card
                key={`${item.sourceKind}:${item.sourceAttemptId}`}
                className="!p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-ink-3">{item.title}</span>
                    <Tag tone="butter" plain>
                      {sourceLabel(item.sourceKind)}
                    </Tag>
                  </div>
                  <h3 className="mt-1.5 text-[15px] font-semibold text-ink leading-snug">
                    {item.question}
                  </h3>
                  <p className="mt-2 text-[13px] text-ink-2 leading-relaxed">{item.reason}</p>
                  {item.focusLabels.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {item.focusLabels.map((label) => (
                        <span
                          key={label}
                          className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-cream-100 text-ink-2"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-line/70">
                  <Link
                    to={item.sourceUrl}
                    className="text-[12px] text-ink-3 hover:text-ink inline-flex items-center gap-1"
                  >
                    查看原回答 <ArrowUpRight size={12} />
                  </Link>
                  <Button
                    size="sm"
                    variant="soft"
                    icon={<Sparkles size={13} />}
                    loading={busy === `${item.sourceAttemptId}:add`}
                    onClick={() => void action(item, "add")}
                  >
                    加入复习清单
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
