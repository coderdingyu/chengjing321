import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookmarkPlus,
  CalendarCheck,
  Check,
  ChevronDown,
  HelpCircle,
  Printer,
  Quote,
  RotateCcw,
  Scale,
  Shuffle,
  Sparkles,
  Target,
} from "lucide-react";
import { api } from "../api";
import { Button, Card, EmptyState, ProgressRing, Skeleton, Tag, cx } from "../ui/core";
import { useToast } from "../ui/overlays";
import { modeNames, type Attempt, type Dimension, type Practice } from "../coach/types";
import { formatDate, post, usePageTitle } from "./shared";

type RehearsalOverview = {
  items?: {
    id: string;
    sourceKind?: string;
    subjectId?: string;
    sourceAttemptId?: string;
    status?: string;
  }[];
};

export function Review() {
  const { id } = useParams();
  usePageTitle("证据复盘");
  const navigate = useNavigate();
  const toast = useToast();

  const [practice, setPractice] = useState<Practice | null>(null);
  const [error, setError] = useState("");
  const [focus, setFocus] = useState<{ id: string; quote: string; dimLabel?: string }>({
    id: "",
    quote: "",
  });
  const [busy, setBusy] = useState("");
  const [savedStories, setSavedStories] = useState<string[]>([]);
  const [addedRehearsals, setAddedRehearsals] = useState<string[]>([]);
  const [openDisputes, setOpenDisputes] = useState<string[]>([]);
  const [submittedDisputes, setSubmittedDisputes] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    api<Practice>(`/coach/practices/${id}`)
      .then((loaded) => {
        if (cancelled) return;
        setPractice(loaded);
        const firstAttempt = loaded.answers[0];
        const firstQuoted = firstAttempt?.feedback.dimensions.find((d) => d.quote?.trim());
        if (firstAttempt && firstQuoted) {
          setFocus({
            id: firstAttempt.id,
            quote: firstQuoted.quote,
            dimLabel: firstQuoted.label,
          });
        }
      })
      .catch((problem) => !cancelled && setError((problem as Error).message));

    api<RehearsalOverview>("/coach/rehearsal")
      .then((overview) => {
        if (cancelled || !overview?.items) return;
        const matched = overview.items
          .filter(
            (item) =>
              item.sourceKind === "PRACTICE" &&
              item.subjectId === id &&
              item.status !== "ARCHIVED" &&
              item.sourceAttemptId,
          )
          .map((item) => item.sourceAttemptId as string);
        if (matched.length) {
          setAddedRehearsals((prev) => Array.from(new Set([...prev, ...matched])));
        }
      })
      .catch(() => {
        /* ignore non-blocking rehearsal status lookup */
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const gaps = useMemo(
    () =>
      practice?.answers
        .flatMap((attempt) => attempt.feedback.gaps.map((text) => ({ text, attempt })))
        .filter((gap, index, all) => all.findIndex((item) => item.text === gap.text) === index)
        .slice(0, 3) || [],
    [practice],
  );

  async function startFollowup(mode: "RETRY" | "TRANSFER", attempt: Attempt) {
    setBusy(`${mode}:${attempt.id}`);
    try {
      const next = await post<Practice>("/coach/practices", {
        mode,
        sourcePracticeId: id,
        sourceAttemptId: attempt.id,
      });
      navigate(`/practice/${next.id}`);
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  async function saveStory(attempt: Attempt) {
    setBusy(`story:${attempt.id}`);
    try {
      await post("/coach/stories", { practiceId: id, attemptId: attempt.id });
      setSavedStories((current) => Array.from(new Set([...current, attempt.id])));
      toast.push("已存为经历素材，可前往素材库核对事实并生成三档提纲。");
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  async function addToRehearsal(attempt: Attempt) {
    if (!practice) return;
    setBusy(`rehearsal:${attempt.id}`);
    try {
      await post("/coach/rehearsal", {
        sourceKind: "PRACTICE",
        subjectId: practice.id,
        attemptId: attempt.id,
      });
      setAddedRehearsals((current) => Array.from(new Set([...current, attempt.id])));
      toast.push("已加入复习清单，将按 1 / 3 / 7 天间隔安排巩固练习。");
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  function toggleDispute(attemptId: string) {
    setOpenDisputes((current) =>
      current.includes(attemptId)
        ? current.filter((item) => item !== attemptId)
        : [...current, attemptId],
    );
  }

  if (!practice) {
    return (
      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {error ? (
          <Card className="border-coral-200 bg-coral-50/50 text-coral-700">{error}</Card>
        ) : (
          <>
            <Skeleton height={160} className="rounded-xl4" />
            <Skeleton height={420} className="rounded-xl4" />
          </>
        )}
      </div>
    );
  }

  const normalizeScore100 = (score: number) =>
    score <= 4.5 ? Math.round((score / 4) * 100) : Math.round(score);
  const scores = practice.answers
    .map((attempt) => attempt.feedback.score)
    .filter((score): score is number => score != null)
    .map(normalizeScore100);
  const averageNum = scores.length
    ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
    : null;
  const averageDisplay = averageNum != null ? String(averageNum) : "—";

  function printAll() {
    const nodes = Array.from(document.querySelectorAll<HTMLDetailsElement>(".cj-review-print details"));
    const prev = nodes.map((el) => el.open);
    nodes.forEach((el) => { el.open = true; });
    const restore = () => {
      nodes.forEach((el, i) => { el.open = prev[i]; });
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    window.print();
  }

  return (
    <div className="cj-review-print max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6">
      {/* Top Hero Summary Card */}
      <div
        className="rounded-xl4 border border-coral-100 p-6 sm:p-8 shadow-lift flex flex-col md:flex-row md:items-center justify-between gap-6"
        style={{ background: "var(--hero-gradient)" }}
      >
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/growth"
              className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-surface/85 border border-line text-[12px] font-medium text-ink-2 hover:text-ink transition-colors"
            >
              <ArrowLeft size={13} />
              成长记录
            </Link>
            <Tag tone="coral">{modeNames[practice.mode] || practice.mode}</Tag>
            <span className="text-[12.5px] text-ink-3 num">
              共 {practice.answers.length} 次作答记录
            </span>
          </div>

          <h1 className="text-[24px] sm:text-[30px] font-semibold tracking-tight text-ink leading-tight">
            {practice.title || "专项练习证据复盘"}
          </h1>
          <p className="text-[14.5px] text-ink-2 max-w-[600px] leading-relaxed">
            每一项能力评价都锚定你回答中的原句证据。点击右侧维度卡片上的引用句，左侧原文会同步高亮定位。
          </p>

          <div className="pt-1 flex flex-wrap items-center gap-2.5">
            {practice.status === "ACTIVE" ? (
              <Button
                variant="primary"
                onClick={() => navigate(`/practice/${id}`)}
                iconRight={<ArrowRight size={15} />}
              >
                继续本轮练习
              </Button>
            ) : (
              <Button variant="outline" onClick={() => navigate("/map")}>
                返回深挖地图
              </Button>
            )}
            <Button variant="outline" onClick={() => navigate("/rehearsal")}>
              查看复习清单
            </Button>
            <Button variant="ghost" icon={<Printer size={15} />} onClick={printAll}>
              导出 / 打印 PDF
            </Button>
          </div>
        </div>

        {/* Score Ring */}
        <div className="rounded-xl3 bg-surface/92 border border-line px-6 py-5 shadow-soft flex items-center gap-4 shrink-0 self-start md:self-center">
          <ProgressRing
            value={averageNum ?? 0}
            size={84}
            stroke={7}
            display={averageDisplay}
            label="/ 100"
          />
          <div className="space-y-1">
            <div className="text-[14px] font-semibold text-ink">内容证据均分</div>
            <div className="text-[12px] text-ink-3 leading-relaxed max-w-[150px]">
              仅评估内容事实与逻辑结构，不含外貌与表情特征
            </div>
          </div>
        </div>
      </div>

      {error && (
        <Card className="border-coral-200 bg-coral-50/50 text-coral-700 text-sm">{error}</Card>
      )}

      {/* Rehearsal Linked Notice */}
      {practice.reviewItemId && (
        <div className="rounded-xl3 bg-sky-50/70 border border-sky-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
          <div className="flex items-center gap-2 text-ink">
            <CalendarCheck size={17} className="text-sky-600 shrink-0" />
            <span>
              本次作答已关联复习清单。当关注维度独立达标且满足间隔周期时，系统会自动推进至下一档（1 → 3 → 7 天）。
            </span>
          </div>
          <Link
            to="/rehearsal"
            className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline shrink-0"
          >
            前往复习清单
            <ArrowUpRight size={14} />
          </Link>
        </div>
      )}

      {practice.answers.length > 0 &&
        practice.answers.every((attempt) => attempt.feedback.source === "OFFLINE") && (
          <div className="rounded-xl3 bg-butter-50/70 border border-butter-200 px-5 py-3.5 text-[13.5px] text-butter-700">
            当前复盘来自离线练习模式，未调用云端模型打分；你的原始回答、提示轨迹、再练一次、存为素材等功能均可正常使用。
          </div>
        )}

      {!practice.answers.length ? (
        <EmptyState
          title="还没有可复盘的作答记录"
          action={
            <Button variant="primary" onClick={() => navigate(`/practice/${id}`)}>
              返回练习间作答
            </Button>
          }
        >
          提交至少一次回答后，这里会展示原句证据高亮对照与多维能力拆解。
        </EmptyState>
      ) : (
        <>
          {/* Priority Gaps Strip */}
          {gaps.length > 0 && (
            <Card className="rounded-xl4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[12px] font-semibold text-coral-600 flex items-center gap-1.5">
                    <Target size={14} />
                    优先补强建议
                  </div>
                  <h2 className="text-[18px] font-semibold text-ink mt-0.5">
                    下一次开口，先把这几处证据补实
                  </h2>
                </div>
                <span className="text-[12px] text-ink-3">支持针对薄弱点一键重练</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {gaps.map(({ text, attempt }, index) => (
                  <article
                    key={index}
                    className="rounded-2xl bg-cream-100/70 border border-line p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <span className="num inline-grid place-items-center w-6 h-6 rounded-lg bg-coral-50 border border-coral-100 text-coral-700 text-[12px] font-semibold">
                        0{index + 1}
                      </span>
                      <p className="text-[13.5px] text-ink leading-relaxed">{text}</p>
                    </div>
                    <div>
                      <Button
                        size="sm"
                        variant="soft"
                        loading={busy === `RETRY:${attempt.id}`}
                        onClick={() => void startFollowup("RETRY", attempt)}
                        iconRight={<ArrowRight size={13} />}
                      >
                        重练这一题
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </Card>
          )}

          {/* Per-Turn Evidence Breakdown */}
          <section className="space-y-4" aria-label="逐题证据复盘">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[19px] font-semibold tracking-tight text-ink">逐题原话证据复盘</h2>
              <span className="text-[12.5px] text-ink-3">点击右侧证据句可定位高亮原话</span>
            </div>

            {practice.answers.map((attempt, index) => {
              const storySaved = savedStories.includes(attempt.id);
              const inRehearsal = addedRehearsals.includes(attempt.id);
              const disputeOpen = openDisputes.includes(attempt.id);
              const disputeDone = submittedDisputes.includes(attempt.id);
              const activeQuote = focus.id === attempt.id ? focus.quote : "";

              return (
                <details
                  key={attempt.id}
                  open={index === 0}
                  className="group rounded-xl4 bg-surface border border-line shadow-soft overflow-hidden"
                >
                  <summary className="cursor-pointer list-none p-5 sm:p-6 flex flex-wrap sm:flex-nowrap items-center gap-3.5 hover:bg-cream-50/60 transition-colors select-none">
                    <span className="num w-9 h-9 rounded-2xl bg-coral-50 border border-coral-100 text-coral-700 text-[13px] font-semibold grid place-items-center shrink-0">
                      {String(index + 1).padStart(2, "0")}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="text-[16px] font-semibold text-ink leading-snug">
                        {attempt.question}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-3">
                        <span>
                          {attempt.hintLevel
                            ? `辅助作答（查看至第 ${attempt.hintLevel} 级提示）`
                            : "独立作答（未使用提示）"}
                        </span>
                        <span>·</span>
                        <span>
                          {attempt.feedback.source === "MODEL" ? "AI 证据锚定评价" : "离线练习记录"}
                        </span>
                        <span>·</span>
                        <span className="num">{formatDate(attempt.answeredAt, true)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 ml-auto shrink-0">
                      <div className="text-right">
                        <div className="num text-[22px] font-semibold text-ink leading-none">
                          {attempt.feedback.score == null
                            ? "—"
                            : normalizeScore100(attempt.feedback.score)}
                          {attempt.feedback.score != null && (
                            <span className="text-[12px] text-ink-3 font-normal ml-0.5">/ 100</span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-3 mt-0.5">
                          {attempt.feedback.score == null ? "未打分" : "内容分"}
                        </div>
                      </div>
                      <ChevronDown
                        size={17}
                        className="text-ink-3 transition-transform group-open:rotate-180"
                      />
                    </div>
                  </summary>

                  <div className="px-5 sm:px-6 pb-6 pt-2 border-t border-line space-y-5">
                    {/* Overall summary */}
                    <div className="rounded-2xl bg-cream-100/65 border border-line p-4 text-[14.5px] text-ink leading-relaxed">
                      <strong className="text-coral-600 font-semibold mr-1.5">综合诊断：</strong>
                      {attempt.feedback.summary}
                    </div>

                    {attempt.material && (
                      <details className="rounded-2xl bg-cream-50/70 border border-line px-4 py-3 text-[13px]">
                        <summary className="cursor-pointer font-medium text-ink-2">
                          查看作答时的现场背景材料
                        </summary>
                        <p className="mt-2 pt-2 border-t border-line text-ink-2 leading-relaxed whitespace-pre-wrap">
                          {attempt.material}
                        </p>
                      </details>
                    )}

                    {/* Side-by-Side Evidence Highlight & Dimension Breakdown */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                      {/* Left: Candidate's Verbatim Answer with Highlight */}
                      <div className="lg:col-span-6 rounded-xl3 bg-cream-50/70 border border-line p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-ink flex items-center gap-1.5">
                            <Quote size={14} className="text-coral-500" />
                            我的原始回答（原句有据可查）
                          </span>
                          {activeQuote && focus.dimLabel && (
                            <Tag tone="coral">当前定位 · {focus.dimLabel}</Tag>
                          )}
                        </div>

                        <QuotedAnswer text={attempt.text} quote={activeQuote} />

                        <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-ink-3 num">
                          <span>提交于 {formatDate(attempt.answeredAt, true)}</span>
                          <span>
                            {attempt.durationSeconds
                              ? `思考与作答约 ${attempt.durationSeconds} 秒`
                              : "未记录用时"}
                          </span>
                        </div>

                        {!!attempt.hints?.length && (
                          <details className="rounded-xl bg-surface border border-line px-3.5 py-2.5 text-[12.5px]">
                            <summary className="cursor-pointer font-medium text-ink-2">
                              展开本题查看过的 {attempt.hints.length} 条提示
                            </summary>
                            <div className="mt-2 space-y-1.5 text-ink-2">
                              {attempt.hints.map((hint) => (
                                <p key={hint.level}>
                                  <strong>第 {hint.level} 级：</strong>
                                  {hint.text}
                                </p>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>

                      {/* Right: Multi-Dimension Breakdown */}
                      <div className="lg:col-span-6 space-y-3">
                        <div className="flex items-center justify-between px-0.5">
                          <span className="text-[13px] font-semibold text-ink">
                            分维度得分与证据拆解
                          </span>
                          <span className="text-[11.5px] text-ink-3 num">
                            量表 {attempt.feedback.rubricVersion || "4 级证据锚定"}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                          {attempt.feedback.dimensions.map((dimension) => (
                            <DimensionCard
                              key={dimension.key}
                              dimension={dimension}
                              active={
                                focus.id === attempt.id &&
                                Boolean(dimension.quote) &&
                                focus.quote === dimension.quote
                              }
                              onSelect={() =>
                                dimension.quote &&
                                setFocus((prev) =>
                                  prev.id === attempt.id && prev.quote === dimension.quote
                                    ? { id: "", quote: "" }
                                    : {
                                        id: attempt.id,
                                        quote: dimension.quote,
                                        dimLabel: dimension.label,
                                      },
                                )
                              }
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Before / After Comparison (for RETRY / TRANSFER / RECALL) */}
                    {attempt.comparison && <ComparisonCard attempt={attempt} />}

                    {/* Next Action + Follow-up Question Suggestions */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div className="rounded-2xl bg-mint-50/65 border border-mint-200 p-4 space-y-1.5">
                        <div className="text-[12px] font-semibold text-mint-700 flex items-center gap-1.5">
                          <Sparkles size={14} />
                          下一步改进建议
                        </div>
                        <p className="text-[13.5px] text-ink leading-relaxed">
                          {attempt.feedback.nextAction}
                        </p>
                      </div>

                      <div className="rounded-2xl bg-sky-50/65 border border-sky-200 p-4 space-y-1.5">
                        <div className="text-[12px] font-semibold text-sky-700 flex items-center gap-1.5">
                          <HelpCircle size={14} />
                          面试官大概率继续追问
                        </div>
                        <p className="text-[13.5px] text-ink leading-relaxed">
                          {attempt.feedback.nextQuestion ||
                            "如果让你重新推进这个方案，哪一项关键指标或边界条件你会提前验证？"}
                        </p>
                      </div>
                    </div>

                    {/* 5 Closed-Loop Actions Bar (RETRY / TRANSFER / STORY / REHEARSAL / DISPUTE) */}
                    <div className="pt-4 border-t border-line space-y-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {/* 1. 再练一次 (RETRY) */}
                        <Button
                          size="sm"
                          variant="primary"
                          loading={busy === `RETRY:${attempt.id}`}
                          onClick={() => void startFollowup("RETRY", attempt)}
                          icon={<RotateCcw size={14} />}
                        >
                          再练一次
                        </Button>

                        {/* 2. 换题验证 (TRANSFER) */}
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busy === `TRANSFER:${attempt.id}`}
                          onClick={() => void startFollowup("TRANSFER", attempt)}
                          icon={<Shuffle size={14} />}
                        >
                          换题验证
                        </Button>

                        {/* 3. 存为经历素材 */}
                        <Button
                          size="sm"
                          variant={storySaved ? "mint" : "outline"}
                          loading={busy === `story:${attempt.id}`}
                          disabled={storySaved}
                          onClick={() => void saveStory(attempt)}
                          icon={storySaved ? <Check size={14} /> : <BookmarkPlus size={14} />}
                        >
                          {storySaved ? "已存为经历素材" : "存为经历素材"}
                        </Button>

                        {/* 4. 加入复习清单 (P0 Regression Fix!) */}
                        <Button
                          size="sm"
                          variant={inRehearsal ? "sky" : "soft"}
                          loading={busy === `rehearsal:${attempt.id}`}
                          disabled={inRehearsal}
                          onClick={() => void addToRehearsal(attempt)}
                          icon={inRehearsal ? <Check size={14} /> : <CalendarCheck size={14} />}
                        >
                          {inRehearsal ? "已加入复习清单" : "加入复习清单"}
                        </Button>

                        {/* 5. 提交评分异议 */}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => toggleDispute(attempt.id)}
                          icon={disputeDone ? <Check size={14} /> : <Scale size={14} />}
                        >
                          {disputeDone
                            ? "已提交评分异议"
                            : disputeOpen
                              ? "收起评分异议"
                              : "提交评分异议"}
                        </Button>

                        {(storySaved || inRehearsal) && (
                          <div className="ml-auto flex items-center gap-3 text-[12px]">
                            {storySaved && (
                              <Link
                                to="/stories"
                                className="font-semibold text-mint-700 hover:underline inline-flex items-center gap-0.5"
                              >
                                去素材库查看
                                <ArrowUpRight size={13} />
                              </Link>
                            )}
                            {inRehearsal && (
                              <Link
                                to="/rehearsal"
                                className="font-semibold text-sky-700 hover:underline inline-flex items-center gap-0.5"
                              >
                                去复习清单查看
                                <ArrowUpRight size={13} />
                              </Link>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Inline Dispute Panel */}
                      {disputeOpen && (
                        <DisputePanel
                          feedback={attempt.feedback}
                          subjectId={practice.id}
                          attemptId={attempt.id}
                          onSubmitted={() =>
                            setSubmittedDisputes((prev) =>
                              Array.from(new Set([...prev, attempt.id])),
                            )
                          }
                        />
                      )}
                    </div>
                  </div>
                </details>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}

function QuotedAnswer({ text, quote }: { text: string; quote: string }) {
  const cleanQuote = quote?.trim() || "";
  const index = cleanQuote ? text.indexOf(cleanQuote) : -1;
  if (index < 0) {
    return (
      <p className="text-[14.5px] text-ink leading-[1.85] whitespace-pre-wrap break-words">
        {text}
      </p>
    );
  }
  return (
    <p className="text-[14.5px] text-ink leading-[1.85] whitespace-pre-wrap break-words">
      {text.slice(0, index)}
      <mark className="rounded-md bg-butter-100 text-ink px-1.5 py-0.5 ring-2 ring-coral-400/50 font-medium transition-colors">
        {cleanQuote}
      </mark>
      {text.slice(index + cleanQuote.length)}
    </p>
  );
}

function DimensionCard({
  dimension,
  active,
  onSelect,
}: {
  dimension: Dimension;
  active: boolean;
  onSelect: () => void;
}) {
  const score = dimension.score;
  const pct = score != null ? Math.max(8, Math.min(100, (score / 4) * 100)) : 0;
  const high = score != null && score >= 3;
  const low = score != null && score < 2.5;

  return (
    <article
      className={cx(
        "rounded-2xl border p-4 transition-all space-y-2",
        active
          ? "bg-coral-50/60 border-coral-400 shadow-soft"
          : "bg-surface border-line hover:border-line-strong",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <strong className="text-[14px] font-semibold text-ink">{dimension.label}</strong>
        <span
          className={cx(
            "num text-[12.5px] font-semibold px-2.5 py-0.5 rounded-full border",
            score == null
              ? "bg-cream-100 border-line text-ink-3"
              : high
                ? "bg-mint-50 border-mint-200 text-mint-700"
                : low
                  ? "bg-coral-50 border-coral-200 text-coral-700"
                  : "bg-sky-50 border-sky-200 text-sky-700",
          )}
        >
          {score == null ? "待补充证据" : `${score} / 4`}
        </span>
      </div>

      {score != null && (
        <div className="h-1.5 rounded-full bg-cream-100 overflow-hidden">
          <div
            className={cx(
              "h-full rounded-full transition-all duration-300",
              high ? "bg-mint-500" : low ? "bg-coral-500" : "bg-sky-500",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      <p className="text-[13px] text-ink-2 leading-relaxed">
        {dimension.reason.replace(/\s*status:\s*$/i, "")}
      </p>

      {dimension.quote && (
        <button
          type="button"
          onClick={onSelect}
          className={cx(
            "w-full text-left rounded-xl border px-3 py-2 text-[12.5px] leading-snug transition-colors flex items-start justify-between gap-2",
            active
              ? "bg-surface border-coral-300 text-coral-700 font-medium"
              : "bg-cream-100/70 border-line text-ink-2 hover:text-ink hover:border-coral-300",
          )}
        >
          <span className="line-clamp-2">“{dimension.quote}”</span>
          <span className="shrink-0 text-[11px] font-semibold text-coral-600 whitespace-nowrap mt-0.5">
            {active ? "已定位" : "高亮原话 ↗"}
          </span>
        </button>
      )}
    </article>
  );
}

function ComparisonCard({ attempt }: { attempt: Attempt }) {
  const comparison = attempt.comparison!;
  return (
    <div className="rounded-xl3 bg-cream-100/60 border border-line p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11.5px] font-semibold text-coral-600">前后证据对照</div>
          <h3 className="text-[16px] font-semibold text-ink mt-0.5">
            {comparison.sameQuestion
              ? "同题重练 · 看见表达细节的进步"
              : "换题迁移 · 验证底层能力是否稳固"}
          </h3>
        </div>
        {comparison.scoreDelta != null && (
          <Tag tone={comparison.scoreDelta > 0 ? "mint" : "butter"}>
            同条件分差 {comparison.scoreDelta > 0 ? "+" : ""}
            {comparison.scoreDelta}
          </Tag>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="rounded-2xl bg-surface border border-line p-4 space-y-1.5">
          <div className="text-[12px] font-semibold text-ink-3">
            上一次 · {comparison.beforeHintLevel ? "辅助作答" : "独立作答"}
          </div>
          <p className="text-[13px] text-ink-2 leading-relaxed line-clamp-5">{comparison.before}</p>
        </div>
        <div className="rounded-2xl bg-surface border border-mint-200 p-4 space-y-1.5">
          <div className="text-[12px] font-semibold text-mint-700">
            这一次 · {comparison.afterHintLevel ? "辅助作答" : "独立作答"}
          </div>
          <p className="text-[13px] text-ink leading-relaxed line-clamp-5">{comparison.after}</p>
        </div>
      </div>

      {!!comparison.dimensions?.length && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {comparison.dimensions.map((dim) => (
            <div
              key={dim.key}
              className="rounded-xl bg-surface/85 border border-line px-3.5 py-2.5 text-[12.5px] space-y-1"
            >
              <div className="font-semibold text-ink num">
                {dim.label}：{dim.before == null ? "未覆盖" : `${dim.before}/4`} →{" "}
                {dim.after == null ? "未覆盖" : `${dim.after}/4`}
              </div>
              {dim.afterQuote && (
                <div className="text-ink-2 truncate">本次证据：「{dim.afterQuote}」</div>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="text-[12px] text-ink-3">
        {comparison.note || "同题重练可能受熟悉度影响，建议再点「换题验证」确认能力真正迁移。"}
      </p>
    </div>
  );
}

function DisputePanel({
  feedback,
  subjectId,
  attemptId,
  onSubmitted,
}: {
  feedback: Attempt["feedback"];
  subjectId: string;
  attemptId: string;
  onSubmitted: () => void;
}) {
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function submitDispute() {
    setBusy(true);
    setMessage("");
    try {
      await api("/coach/calibration/disputes", {
        method: "POST",
        body: JSON.stringify({
          subjectId,
          kind: "PRACTICE",
          attemptId,
          reason,
        }),
      });
      setMessage("异议已归档保存，原始评分与证据快照均已保留。");
      setReason("");
      onSubmitted();
      toast.push("评分异议已提交并记录至校准台。");
    } catch (problem) {
      setMessage((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl bg-butter-50/60 border border-butter-200 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
        <span className="font-semibold text-butter-700 flex items-center gap-1.5">
          <Scale size={14} />
          评分校准与异议申诉 · 量表 {feedback.rubricVersion || "标准版"}
        </span>
        <Link
          to="/calibration"
          className="font-semibold text-ink-2 hover:text-coral-600 inline-flex items-center gap-0.5"
        >
          查看完整评分等级标准
          <ArrowUpRight size={13} />
        </Link>
      </div>

      <p className="text-[12.5px] text-ink-2 leading-relaxed">
        {feedback.calibration?.note ||
          "若你认为模型遗漏了回答中的关键证据或误读了技术细节，请指出原话与理由，记录将进入评分校准库。"}
      </p>

      <textarea
        rows={2}
        maxLength={2000}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="请填写你认为被误读或漏评的原句及理由（至少 5 个字）…"
        className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-ink-3 focus:border-coral-400 focus:outline-none"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12px] text-ink-3">{message || `${reason.trim().length} / 2000`}</span>
        <Button
          size="sm"
          variant="primary"
          loading={busy}
          disabled={reason.trim().length < 5}
          onClick={() => void submitDispute()}
        >
          确认提交评分异议
        </Button>
      </div>
    </div>
  );
}
