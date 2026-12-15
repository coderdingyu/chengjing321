import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookmarkPlus,
  CalendarPlus,
  Check,
  ChevronDown,
  Download,
  Printer,
  RotateCcw,
  Shuffle,
  Sparkles,
  Scale,
} from "lucide-react";
import { api } from "../api";
import { Button, Card, EmptyState, Eyebrow, Tag, Textarea } from "../ui/core";
import { RadarChart } from "../ui/charts";
import { useToast } from "../ui/overlays";
import type { Feedback } from "./types";
import type { LocalAudioClip } from "./localAudioRecorder";

export type ReportDimension = {
  key: string;
  label: string;
  score: number | null;
  coverage: number;
  evidence?: {
    attemptId: string;
    quote: string;
    question: string;
    score: number;
    reason?: string;
    round?: number;
  }[];
};

export type DeliverySummary = {
  rubricVersion?: string;
  assessedCount: number;
  exempt?: boolean;
  averageScore: number | null;
  avgImpressionDelta: number;
  totalLongPauses: number;
  totalDisfluencies: number;
  avgCharsPerMin: number | null;
  baselineSurgeDetected?: boolean;
  verdictLabel: string;
  hesitantMoments?: {
    attemptId: string;
    question: string;
    round?: number;
    score: number;
    label: string;
    impressionDelta: number;
    baselineSurge?: boolean;
    evidence?: string[];
  }[];
};

export type RoundReport = {
  round: number;
  label: string;
  answered: number;
  planned: number;
  status: string;
  interviewer: { name: string };
  dimensions: ReportDimension[];
  contentScore?: number | null;
  impressionScore?: number | null;
  deliverySummary?: DeliverySummary;
  strengths?: string[];
  nextSteps?: { task: string; verify: string }[];
};

export type ConsistencyAlert = {
  type: string;
  metric: string;
  priorEvidence: string;
  currentEvidence: string;
  hint: string;
  attemptId?: string;
  round?: number;
};

export type CapabilityReport = {
  rubricVersion?: string;
  note: string;
  dimensions: ReportDimension[];
  contentScore?: number | null;
  impressionScore?: number | null;
  deliverySummary?: DeliverySummary;
  consistencyAlerts?: ConsistencyAlert[];
  rounds?: RoundReport[];
  strengths?: string[];
  gaps?: string[];
  nextSteps?: { task: string; verify: string }[];
  pending?: number;
};

export type ReportAnswer = {
  id: string;
  question: string;
  text: string;
  feedback: Feedback;
  gradeStatus: string;
  gradeError?: string;
  round?: number;
  sourceQuote?: string;
};

/** FR-ROUND-04: absent evidence is an absent point, never a plotted zero. */
export function CapabilityRadar({
  dimensions,
  onSelect,
}: {
  dimensions: ReportDimension[];
  onSelect: (key: string) => void;
}) {
  return (
    <RadarChart
      dimensions={dimensions.map((dimension) => ({
        label: dimension.label,
        score: dimension.score,
      }))}
      size={380}
      onSelect={(label) => {
        const found = dimensions.find((dimension) => dimension.label === label);
        if (found) onSelect(found.key);
      }}
    />
  );
}

function DisputeInlineBox({
  feedback,
  subjectId,
  kind,
  attemptId,
}: {
  feedback: Feedback;
  subjectId: string;
  kind: "IMMERSIVE" | "SIMULATION" | "PRACTICE";
  attemptId: string;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [recheckBusy, setRecheckBusy] = useState(false);
  const [disputeId, setDisputeId] = useState("");
  const [recheckResult, setRecheckResult] = useState<{ score?: number | null; summary?: string } | null>(null);
  const [submitted, setSubmitted] = useState("");
  const toast = useToast();

  async function submit() {
    if (reason.trim().length < 5) return;
    setBusy(true);
    try {
      const created = await api<{ id: string }>("/coach/calibration/disputes", {
        method: "POST",
        body: JSON.stringify({
          subjectId,
          kind,
          attemptId,
          reason: reason.trim(),
        }),
      });
      setDisputeId(created.id);
      setRecheckResult(null);
      const msg = "异议已记录，原评分与原句证据同时保留；可立即触发 AI 二次复核。";
      setSubmitted(msg);
      setReason("");
      toast.push(msg);
    } catch (err) {
      toast.push((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function runRecheck() {
    if (!disputeId) return;
    setRecheckBusy(true);
    try {
      const updated = await api<{ reevaluation?: { score?: number | null; summary?: string } }>(
        `/coach/calibration/disputes/${disputeId}/reevaluate`,
        { method: "POST" },
      );
      if (updated.reevaluation) setRecheckResult(updated.reevaluation);
      toast.push("AI 二次证据复核已完成，原评分与复核结论并列保留。");
    } catch (err) {
      toast.push((err as Error).message, "error");
    } finally {
      setRecheckBusy(false);
    }
  }

  return (
    <details className="mt-3 rounded-2xl border border-line bg-cream/60 px-4 py-3 text-[13px] print:hidden">
      <summary className="cursor-pointer font-medium text-ink-2 flex items-center justify-between gap-2 select-none">
        <span className="inline-flex items-center gap-1.5">
          <Scale size={14} className="text-sky-600" />
          评分依据与异议存档 · {feedback.rubricVersion || "标准量表"}
        </span>
        <ChevronDown size={14} className="text-ink-3" />
      </summary>
      <div className="mt-3 space-y-2.5 text-ink-2">
        <p className="text-[12.5px] leading-relaxed">
          {feedback.calibration?.note || "当前评价均锚定你的原话证据生成，未覆盖项不计零分。"}
        </p>
        {feedback.calibration?.changes?.length ? (
          <p className="text-[12px] text-sky-700">
            二次校准复核调整了 {feedback.calibration.changes.length} 个维度的分值，原始记录一并保留。
          </p>
        ) : null}
        <Link
          to="/calibration"
          className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-coral-600 hover:underline"
        >
          查看完整六维 / 四维评分标准 ↗
        </Link>
        <div className="pt-1 space-y-2">
          <label className="block text-[12.5px] font-medium text-ink">
            认为某一句原话被误读？提交异议说明（5–2000 字）
          </label>
          <Textarea
            rows={2}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="请指出被误读的原话片段与你的补充说明，系统将永久归档对比…"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] text-ink-3">
              {submitted || "异议不会直接抹除原结果，而是并列保留供你对照复盘"}
            </span>
            <div className="flex items-center gap-2">
              {disputeId && (
                <Button
                  size="sm"
                  variant="soft"
                  loading={recheckBusy}
                  icon={<Sparkles size={13} />}
                  onClick={() => void runRecheck()}
                >
                  立即 AI 二次复核
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                loading={busy}
                disabled={reason.trim().length < 5}
                onClick={() => void submit()}
              >
                提交评分异议
              </Button>
            </div>
          </div>
          {recheckResult && (
            <div className="rounded-xl bg-mint-50/75 border border-mint-200 px-3.5 py-2.5 text-[12.5px] text-ink-2 space-y-1">
              <div className="font-semibold text-mint-700">
                AI 二次复核结论（复核分：{recheckResult.score ?? "—"}）
              </div>
              {recheckResult.summary && <p>{recheckResult.summary}</p>}
            </div>
          )}
        </div>
      </div>
    </details>
  );
}

/** FR-ROUND-05: report, original evidence, printable PDF and same-rubric rehearsal. */
export function InterviewReportView({
  id,
  title,
  report,
  answers,
  localAudioClips,
}: {
  id: string;
  title: string;
  report: CapabilityReport;
  answers: ReportAnswer[];
  localAudioClips?: Record<string, LocalAudioClip[]>;
}) {
  const [round, setRound] = useState(0);
  const [selected, setSelected] = useState("");
  const [highlight, setHighlight] = useState<{ attemptId: string; quote: string } | null>(null);
  const [error, setError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [addedReviews, setAddedReviews] = useState<Record<string, boolean>>({});
  const [savedStories, setSavedStories] = useState<Record<string, boolean>>({});

  const navigate = useNavigate();
  const toast = useToast();

  const active = report.rounds?.find((item) => item.round === round);
  const dimensions = active?.dimensions || report.dimensions || [];
  const selectedDimension = dimensions.find((dimension) => dimension.key === selected);
  const visible = round ? answers.filter((answer) => answer.round === round) : answers;
  const strengths = active?.strengths ?? report.strengths;
  const nextSteps = active?.nextSteps ?? report.nextSteps;

  async function startFollowupPractice(
    answer: ReportAnswer,
    mode: "RETRY" | "TRANSFER",
  ) {
    const key = `${mode}:${answer.id}`;
    setBusyKey(key);
    setError("");
    try {
      const practice = await api<{ id: string }>("/coach/practices", {
        method: "POST",
        body: JSON.stringify({
          mode,
          sourceKind: "IMMERSIVE",
          sourcePracticeId: id,
          sourceAttemptId: answer.id,
        }),
      });
      navigate(`/practice/${practice.id}`);
    } catch (problem) {
      const msg = (problem as Error).message;
      setError(msg);
      toast.push(msg, "error");
    } finally {
      setBusyKey("");
    }
  }

  async function addToRehearsal(answer: ReportAnswer) {
    const key = `rehearsal:${answer.id}`;
    setBusyKey(key);
    setError("");
    try {
      await api("/coach/rehearsal", {
        method: "POST",
        body: JSON.stringify({
          sourceKind: "IMMERSIVE",
          subjectId: id,
          attemptId: answer.id,
        }),
      });
      setAddedReviews((prev) => ({ ...prev, [answer.id]: true }));
      toast.push("已加入复习清单，将按 1 / 3 / 7 天间隔安排巩固练习。");
    } catch (problem) {
      const msg = (problem as Error).message;
      setError(msg);
      toast.push(msg, "error");
    } finally {
      setBusyKey("");
    }
  }

  async function saveAsStory(answer: ReportAnswer) {
    const key = `story:${answer.id}`;
    setBusyKey(key);
    setError("");
    try {
      await api("/coach/stories", {
        method: "POST",
        body: JSON.stringify({
          practiceId: id,
          attemptId: answer.id,
          sourceKind: "IMMERSIVE",
        }),
      });
      setSavedStories((prev) => ({ ...prev, [answer.id]: true }));
      toast.push("已存入经历素材库，核对事实后可生成 30 秒 / 2 分钟 / 5 分钟提纲。");
    } catch (problem) {
      const msg = (problem as Error).message;
      setError(msg);
      toast.push(msg, "error");
    } finally {
      setBusyKey("");
    }
  }

  function jumpToEvidence(attemptId: string, quote: string) {
    setHighlight({ attemptId, quote });
    const el = document.getElementById(`answer-${attemptId}`) as HTMLDetailsElement | null;
    if (el) {
      el.open = true;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function printReport() {
    const nodes = Array.from(document.querySelectorAll<HTMLDetailsElement>(".cj-printable-report details"));
    const prev = nodes.map((el) => el.open);
    nodes.forEach((el) => { el.open = true; });
    const restore = () => {
      nodes.forEach((el, i) => { el.open = prev[i]; });
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    window.print();
  }

  function renderHighlightedText(text: string, quote?: string) {
    if (!quote) return text;
    const idx = text.indexOf(quote);
    if (idx < 0) return text;
    return (
      <>
        {text.slice(0, idx)}
        <mark className="rounded px-1 py-0.5 bg-butter-200/80 text-ink font-medium">
          {text.slice(idx, idx + quote.length)}
        </mark>
        {text.slice(idx + quote.length)}
      </>
    );
  }

  function downloadJson() {
    const blob = new Blob([JSON.stringify({ title, report, answers }, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `澄镜面试报告-${id.slice(0, 8)}${report.pending ? "-整理中" : ""}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="cj-printable-report max-w-[1160px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <style>{`
        @media print {
          body { background: #ffffff !important; color: #1f1916 !important; }
          .cj-printable-report { max-width: 100% !important; padding: 0 !important; }
          .cj-print-card { break-inside: avoid; box-shadow: none !important; border-color: #e5d8ca !important; background: #ffffff !important; }
        }
      `}</style>

      {/* 顶部标题与导出操作栏 */}
      <Card className="cj-print-card rounded-xl4 p-6 sm:p-8 bg-surface border border-line shadow-soft">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Tag tone="coral">六维能力证据报告</Tag>
              {report.rubricVersion && <Tag tone="butter">{report.rubricVersion}</Tag>}
              <Tag tone="mint">{answers.length} 次作答记录</Tag>
            </div>
            <h1 className="text-[24px] sm:text-[30px] font-bold tracking-tight text-ink leading-tight">
              {title}
            </h1>
            <p className="text-[14px] text-ink-2 leading-relaxed">
              每一个维度得分都锚定你亲口说出的原句证据；未在对话中覆盖的维度保持「未覆盖」，绝不记作 0 分。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 print:hidden shrink-0">
            <Button
              variant="outline"
              onClick={printReport}
              icon={<Printer size={15} />}
            >
              打印 / 导出 PDF 报告
            </Button>
            <Button
              variant="ghost"
              onClick={downloadJson}
              icon={<Download size={15} />}
            >
              导出 JSON
            </Button>
            <Link to="/immersive" className="os-btn os-btn--accent">
              再练一场 <ArrowRight size={15} />
            </Link>
          </div>
        </div>

        {!!report.pending && (
          <div className="mt-4 rounded-2xl bg-butter-50 border border-butter-200 px-4 py-3 text-[13px] text-butter-700">
            还有 {report.pending} 项评价正在后台复核证据，当前展示阶段结果，完成后将自动刷新。
          </div>
        )}
      </Card>

      {/* 整场 / 分轮次切换胶囊 */}
      {(() => {
        const activeContentScore = active ? active.contentScore : report.contentScore;
        const activeImpressionScore = active ? active.impressionScore : report.impressionScore;
        const activeDelivery = active ? active.deliverySummary : report.deliverySummary;
        const delta = activeDelivery?.avgImpressionDelta ?? 0;
        const hasAnyScore = activeContentScore != null || (activeDelivery && activeDelivery.assessedCount > 0);
        if (!hasAnyScore) return null;
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="cj-print-card rounded-xl3 p-5 bg-surface border border-line shadow-soft space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-ink-3">内容硬实力均分</span>
                  <Tag tone="sky">纯事实原话</Tag>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <strong className="num text-[30px] font-bold text-ink leading-none">
                    {activeContentScore ?? "—"}
                  </strong>
                  <span className="text-[12px] text-ink-3">/ 100</span>
                </div>
                <p className="text-[12px] text-ink-2 leading-relaxed">
                  严格锚定六维原话证据，不受口音、音色或外貌影响。
                </p>
              </Card>

              <Card className="cj-print-card rounded-xl3 p-5 bg-surface border border-line shadow-soft space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-ink-3">临场语气与流畅度</span>
                  <Tag
                    tone={
                      activeDelivery?.averageScore == null
                        ? "butter"
                        : activeDelivery.averageScore >= 3.5
                          ? "mint"
                          : activeDelivery.averageScore >= 2.5
                            ? "sky"
                            : "coral"
                    }
                  >
                    {activeDelivery?.verdictLabel || "未采集语音"}
                  </Tag>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <strong className="num text-[30px] font-bold text-ink leading-none">
                    {activeDelivery?.averageScore != null ? activeDelivery.averageScore.toFixed(1) : "—"}
                  </strong>
                  <span className="text-[12px] text-ink-3">/ 4.0</span>
                </div>
                <p className="text-[12px] text-ink-2 leading-relaxed">
                  {activeDelivery && activeDelivery.assessedCount > 0 ? (
                    <>
                      长停顿 <strong className="num">{activeDelivery.totalLongPauses}</strong> 次 · 犹豫填充词{" "}
                      <strong className="num">{activeDelivery.totalDisfluencies}</strong> 处
                      {activeDelivery.avgCharsPerMin ? ` · 有效语速 ${activeDelivery.avgCharsPerMin} 字/分` : ""}
                    </>
                  ) : (
                    "开启实时语音或语音转写后自动分析停顿、填充词与尾音气势。"
                  )}
                </p>
              </Card>

              <Card
                className={`cj-print-card rounded-xl3 p-5 border shadow-soft space-y-1.5 ${
                  delta > 0
                    ? "bg-mint-50/55 border-mint-200"
                    : delta < 0
                      ? "bg-coral-50/55 border-coral-200"
                      : "bg-surface border-line"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-ink-3">面试官综合心理分</span>
                  <Tag tone={delta > 0 ? "mint" : delta < 0 ? "coral" : "butter"}>
                    {delta > 0
                      ? `流畅笃定 +${delta}`
                      : delta < 0
                        ? `犹豫露怯 ${delta}`
                        : activeDelivery?.exempt
                          ? "无障碍豁免"
                          : "语气校准 ±0"}
                  </Tag>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <strong className="num text-[30px] font-bold text-ink leading-none">
                    {activeImpressionScore ?? "—"}
                  </strong>
                  <span className="text-[12px] text-ink-3">/ 100</span>
                </div>
                <p className="text-[12px] text-ink-2 leading-relaxed">
                  模拟真实面试官结合「内容硬实力 + 表达自信流畅度」形成的综合心理印象分。
                </p>
              </Card>
            </div>

            {report.consistencyAlerts && report.consistencyAlerts.length > 0 && (
              <Card className="cj-print-card rounded-xl3 p-5 border border-butter-200 bg-butter-50/45 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Eyebrow>FACT & CONSISTENCY CHECK</Eyebrow>
                    <h2 className="text-[15.5px] font-bold text-ink mt-0.5">
                      简历与跨轮口径一致性核查（发现 {report.consistencyAlerts.length} 处待确认差异）
                    </h2>
                  </div>
                  <Tag tone="butter">防穿帮提醒</Tag>
                </div>
                <div className="space-y-2.5">
                  {report.consistencyAlerts.map((al, idx) => (
                    <div
                      key={`${al.metric}-${idx}`}
                      className="rounded-2xl bg-surface border border-line p-3.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Tag tone="butter">{al.metric}</Tag>
                          {al.round ? (
                            <span className="text-[12px] text-ink-3">第 {al.round} 轮</span>
                          ) : null}
                        </div>
                        {al.attemptId && (
                          <button
                            type="button"
                            onClick={() => jumpToEvidence(al.attemptId!, "")}
                            className="text-[12px] font-semibold text-coral-600 hover:underline"
                          >
                            定位原题 ↘
                          </button>
                        )}
                      </div>
                      <p className="text-[12.5px] text-ink-2">
                        <strong className="text-ink">先前口径：</strong>
                        {al.priorEvidence}
                      </p>
                      <p className="text-[12.5px] text-ink-2">
                        <strong className="text-ink">后续口述：</strong>
                        {al.currentEvidence}
                      </p>
                      <p className="text-[12px] text-butter-700 leading-relaxed">{al.hint}</p>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {activeDelivery?.hesitantMoments && activeDelivery.hesitantMoments.length > 0 && (
              <Card className="cj-print-card rounded-xl3 p-5 border border-coral-200 bg-coral-50/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Eyebrow>DELIVERY HESITATION ALERTS</Eyebrow>
                    <h2 className="text-[15.5px] font-bold text-ink mt-0.5">
                      被追问时出现明显犹豫 / 支支吾吾的题目（{activeDelivery.hesitantMoments.length}）
                    </h2>
                  </div>
                  {activeDelivery.baselineSurgeDetected && (
                    <Tag tone="coral">相对本人开场基线卡顿飙升</Tag>
                  )}
                </div>
                <div className="space-y-2.5">
                  {activeDelivery.hesitantMoments.map((m) => (
                    <div
                      key={m.attemptId}
                      className="rounded-2xl bg-surface border border-line p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Tag tone="coral">
                            {m.label} ({m.score}/4)
                          </Tag>
                          {m.impressionDelta < 0 && (
                            <span className="num text-[12px] font-semibold text-coral-700">
                              心理分 {m.impressionDelta}
                            </span>
                          )}
                          <strong className="text-[13.5px] text-ink truncate">{m.question}</strong>
                        </div>
                        {m.evidence?.[0] && (
                          <p className="text-[12.5px] text-ink-2 leading-relaxed">{m.evidence[0]}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpToEvidence(m.attemptId, "")}
                        className="text-[12.5px] font-semibold text-coral-600 hover:underline shrink-0 self-start sm:self-center"
                      >
                        查看该题详情 ↘
                      </button>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        );
      })()}

      {/* 整场 / 分轮次切换胶囊 */}
      <div className="flex flex-wrap items-center gap-2 print:hidden" role="tablist" aria-label="报告轮次切换">
        <button
          type="button"
          role="tab"
          aria-selected={round === 0}
          onClick={() => {
            setRound(0);
            setSelected("");
          }}
          className={`h-10 px-4 rounded-full text-[13.5px] font-semibold transition ${
            round === 0
              ? "bg-coral-500 text-white shadow-coral"
              : "bg-surface border border-line text-ink-2 hover:text-ink"
          }`}
        >
          整场综合报告
        </button>
        {report.rounds?.map((item) => {
          const isCurrent = round === item.round;
          return (
            <button
              key={item.round}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              onClick={() => {
                setRound(item.round);
                setSelected("");
              }}
              className={`h-10 px-4 rounded-full text-[13.5px] font-semibold inline-flex items-center gap-2 transition ${
                isCurrent
                  ? "bg-coral-500 text-white shadow-coral"
                  : "bg-surface border border-line text-ink-2 hover:text-ink"
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`text-[11.5px] px-2 py-0.5 rounded-full ${
                  isCurrent ? "bg-white/20 text-white" : "bg-cream-100 text-ink-3"
                }`}
              >
                {item.interviewer.name} · {item.answered} 题
              </span>
            </button>
          );
        })}
      </div>

      {active && (
        <div className="text-[13px] text-ink-2 px-1">
          当前查看：<strong>{active.label}</strong>（面试官：{active.interviewer.name}）· 共完成{" "}
          <strong className="num">{active.answered}</strong> 次回答 ·{" "}
          {{
            COMPLETED: "本轮已完成",
            ACTIVE: "进行中",
            WAITING: "待开始",
            UNATTEMPTED: "未作答",
          }[active.status] || active.status}
        </div>
      )}

      {/* 六维能力雷达图 + 维度卡片矩阵 */}
      <div className="grid grid-cols-1 lg:grid-cols-[420px_minmax(0,1fr)] gap-5 items-stretch">
        <Card className="cj-print-card rounded-xl3 p-5 flex flex-col items-center justify-center bg-surface border border-line shadow-soft">
          <CapabilityRadar dimensions={dimensions} onSelect={setSelected} />
          <p className="mt-2 text-[12px] text-ink-3 text-center">
            点击任一维度查看原话证据引用 · 未覆盖维度留空不画零分
          </p>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 content-start">
          {dimensions.map((dimension) => {
            const isSelected = selected === dimension.key;
            const covered = dimension.score != null;
            return (
              <button
                key={dimension.key}
                type="button"
                onClick={() => setSelected(isSelected ? "" : dimension.key)}
                className={`cj-print-card text-left rounded-xl3 p-4 border transition ${
                  isSelected
                    ? "bg-coral-50/70 border-coral-400 shadow-soft"
                    : "bg-surface border-line hover:border-coral-200 shadow-soft"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[14.5px] font-semibold text-ink">
                    {dimension.label}
                  </span>
                  <span
                    className={`num text-[20px] font-bold ${
                      covered ? "text-coral-600" : "text-ink-3 text-[14px] font-medium"
                    }`}
                  >
                    {covered ? (
                      <>
                        {dimension.score}
                        <small className="text-[12px] font-normal text-ink-3"> / 4</small>
                      </>
                    ) : (
                      "未覆盖"
                    )}
                  </span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-cream-200 overflow-hidden">
                  {covered && (
                    <div
                      className="h-full rounded-full bg-coral-500 transition-all"
                      style={{ width: `${Math.min(100, Math.max(8, ((dimension.score || 0) / 4) * 100))}%` }}
                    />
                  )}
                </div>
                <p className="mt-2 text-[12px] text-ink-3">
                  {dimension.coverage > 0
                    ? `${dimension.coverage} 处原话提供评分依据 · 点击查看`
                    : "本场暂未涉及该维度考察"}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {report.note && (
        <p className="text-[12.5px] text-ink-3 px-1 leading-relaxed">{report.note}</p>
      )}

      {/* 选中维度的原话证据抽屉卡 */}
      {selectedDimension && (
        <Card className="cj-print-card rounded-xl3 p-5 border border-coral-200 bg-coral-50/40 space-y-3">
          <div className="flex items-center justify-between">
            <Eyebrow>{selectedDimension.label} · 原句证据链</Eyebrow>
            <button
              type="button"
              onClick={() => setSelected("")}
              className="text-[12px] text-ink-3 hover:text-ink print:hidden"
            >
              收起 ✕
            </button>
          </div>
          {selectedDimension.evidence?.length ? (
            <div className="space-y-3">
              {selectedDimension.evidence.map((ev) => (
                <article
                  key={`${ev.attemptId}-${ev.quote.slice(0, 12)}`}
                  className="rounded-2xl bg-surface border border-line p-4 space-y-2"
                >
                  <button
                    type="button"
                    onClick={() => jumpToEvidence(ev.attemptId, ev.quote)}
                    className="text-[13px] font-semibold text-coral-600 hover:underline inline-flex items-center gap-1 text-left"
                  >
                    定位题目并高亮原话：{ev.question} ↘
                  </button>
                  <blockquote className="pl-3 border-l-3 border-coral-400 text-[13.5px] text-ink italic leading-relaxed">
                    “{ev.quote}”
                  </blockquote>
                  <p className="text-[12.5px] text-ink-2">
                    <strong className="num text-coral-700">{ev.score} / 4</strong>
                    {ev.reason ? ` · ${ev.reason}` : ""}
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-ink-2">
              本场尚未采集到该维度的有效证据，建议在专项练习中针对性补充。
            </p>
          )}
        </Card>
      )}

      {/* 优势总结与下一步优先行动 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card className="cj-print-card rounded-xl3 p-5 sm:p-6 bg-surface border border-line shadow-soft space-y-3">
          <div className="flex items-center gap-2">
            <Tag tone="mint">STRENGTHS</Tag>
            <h2 className="text-[16px] font-bold text-ink">已展现的表达亮点</h2>
          </div>
          {strengths?.length ? (
            <ul className="space-y-2.5">
              {strengths.map((s) => (
                <li key={s} className="flex items-start gap-2.5 text-[13.5px] text-ink-2 leading-relaxed">
                  <span className="mt-1 w-5 h-5 rounded-full bg-mint-50 text-mint-700 grid place-items-center text-[11px] font-bold shrink-0">
                    ✓
                  </span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-ink-3">
              完成更多完整作答后，系统将自动提炼你的高频高分亮点。
            </p>
          )}
        </Card>

        <Card className="cj-print-card rounded-xl3 p-5 sm:p-6 bg-surface border border-line shadow-soft space-y-3">
          <div className="flex items-center gap-2">
            <Tag tone="coral">NEXT STEPS</Tag>
            <h2 className="text-[16px] font-bold text-ink">接下来优先练这三件事</h2>
          </div>
          {nextSteps?.length ? (
            <ol className="space-y-3">
              {nextSteps.slice(0, 3).map((step, index) => (
                <li key={step.task} className="flex items-start gap-3">
                  <span className="num mt-0.5 w-6 h-6 rounded-full bg-coral-50 text-coral-700 grid place-items-center text-[12px] font-bold shrink-0">
                    0{index + 1}
                  </span>
                  <div className="min-w-0">
                    <strong className="block text-[13.5px] font-semibold text-ink">
                      {step.task}
                    </strong>
                    <small className="block text-[12.5px] text-ink-2 mt-0.5 leading-relaxed">
                      验证标准：{step.verify}
                    </small>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-ink-3">
              等待回答评分完成后，这里会生成针对性的改进动作清单。
            </p>
          )}
        </Card>
      </div>

      {error && (
        <div
          className="rounded-2xl bg-coral-50 border border-coral-200 px-4 py-3 text-[13px] text-coral-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* 逐题证据拆解与闭环动作 */}
      <section className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <div>
            <Eyebrow>QUESTION BY QUESTION</Eyebrow>
            <h2 className="text-[20px] font-bold text-ink mt-0.5">逐题回答证据与训练闭环</h2>
          </div>
          <span className="text-[13px] text-ink-3 num">{visible.length} 题记录</span>
        </div>

        {!visible.length ? (
          <EmptyState title="这一轮暂时没有计分回答" mark={<Sparkles size={22} />}>
            澄清问题、请求重听和思考停顿不会计入能力扣分。
          </EmptyState>
        ) : (
          <div className="space-y-4">
            {visible.map((answer, index) => {
              const isGraded = answer.gradeStatus === "COMPLETED";
              const reviewAdded = !!addedReviews[answer.id];
              const storySaved = !!savedStories[answer.id];

              return (
                <details
                  id={`answer-${answer.id}`}
                  key={answer.id}
                  open={index === 0}
                  className="cj-print-card group rounded-xl3 bg-surface border border-line shadow-soft overflow-hidden"
                >
                  <summary className="cursor-pointer list-none px-5 py-4 flex items-center gap-3.5 hover:bg-cream/50 transition select-none">
                    <span className="num w-8 h-8 rounded-2xl bg-coral-50 text-coral-700 grid place-items-center text-[13px] font-bold shrink-0">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <strong className="block text-[15px] font-semibold text-ink leading-snug">
                        {answer.question}
                      </strong>
                      <small className="text-[12px] text-ink-3">
                        {answer.round ? `第 ${answer.round} 轮 · ` : ""}
                        {isGraded
                          ? "已完成证据核验"
                          : answer.gradeStatus === "FAILED"
                            ? "评价失败 · 可重试"
                            : "后台核验中…"}
                      </small>
                    </div>
                    {isGraded && answer.feedback?.score != null && (
                      <Tag tone="mint" className="shrink-0 num">
                        {answer.feedback.score} 分
                      </Tag>
                    )}
                    <ChevronDown
                      size={17}
                      className="text-ink-3 transition-transform group-open:rotate-180 shrink-0 print:hidden"
                    />
                  </summary>

                  <div className="px-5 pb-5 pt-2 border-t border-line space-y-4">
                    {answer.sourceQuote && (
                      <div className="rounded-2xl bg-sky-50/60 border border-sky-100 px-4 py-2.5 text-[12.5px] text-ink-2">
                        <strong className="text-sky-700">简历提问依据：</strong>
                        {answer.sourceQuote}
                      </div>
                    )}

                    <div className="rounded-2xl bg-cream/70 border border-line p-4">
                      <div className="text-[11.5px] font-semibold text-ink-3 mb-1.5">
                        你的原话记录
                      </div>
                      <p className="text-[14px] text-ink leading-relaxed whitespace-pre-wrap">
                        {renderHighlightedText(
                          answer.text,
                          highlight?.attemptId === answer.id ? highlight.quote : undefined,
                        )}
                      </p>
                      {localAudioClips &&
                        localAudioClips[answer.question.trim()]?.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-line/70 space-y-2 print:hidden">
                            <div className="text-[11.5px] font-semibold text-ink-3">
                              本机原声自听回放（仅暂存当前浏览器内存，刷新即清除，绝不上传）
                            </div>
                            <div className="space-y-1.5">
                              {localAudioClips[answer.question.trim()].map((clip, ci) => (
                                <div key={clip.id} className="flex flex-wrap items-center gap-2">
                                  <span className="text-[11.5px] text-ink-3 num">
                                    片段 {ci + 1}（约 {clip.durationSec}s）
                                  </span>
                                  <audio
                                    controls
                                    preload="metadata"
                                    src={clip.url}
                                    className="h-8 max-w-full flex-1"
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>

                    {!isGraded ? (
                      <p className="rounded-2xl bg-butter-50 px-4 py-3 text-[13px] text-butter-700">
                        {answer.gradeStatus === "FAILED"
                          ? answer.gradeError || "本题评价暂未完成，可点击下方重试复盘按钮。"
                          : "正在核对原话证据与评分维度，请稍候…"}
                      </p>
                    ) : (
                      <>
                        <p className="text-[14px] font-medium text-ink leading-relaxed">
                          {answer.feedback.summary}
                        </p>

                        {answer.feedback.delivery && (
                          <div
                            className={`rounded-2xl border p-4 space-y-2 ${
                              answer.feedback.delivery.impressionDelta > 0
                                ? "bg-mint-50/50 border-mint-200"
                                : answer.feedback.delivery.impressionDelta < 0
                                  ? "bg-coral-50/45 border-coral-200"
                                  : "bg-cream/60 border-line"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <strong className="text-[13px] font-semibold text-ink">
                                  临场表达与语气诊断
                                </strong>
                                <Tag
                                  tone={
                                    answer.feedback.delivery.score == null
                                      ? "butter"
                                      : answer.feedback.delivery.score >= 4
                                        ? "mint"
                                        : answer.feedback.delivery.score >= 3
                                          ? "sky"
                                          : "coral"
                                  }
                                >
                                  {answer.feedback.delivery.label}
                                  {answer.feedback.delivery.score != null
                                    ? ` · ${answer.feedback.delivery.score} / 4`
                                    : ""}
                                </Tag>
                                {answer.feedback.delivery.baselineSurge && (
                                  <Tag tone="coral">相对开场基线卡顿上升</Tag>
                                )}
                              </div>
                              <span
                                className={`num text-[12.5px] font-semibold ${
                                  answer.feedback.delivery.impressionDelta > 0
                                    ? "text-mint-700"
                                    : answer.feedback.delivery.impressionDelta < 0
                                      ? "text-coral-700"
                                      : "text-ink-3"
                                }`}
                              >
                                {answer.feedback.delivery.impressionDelta > 0
                                  ? `面试官心理分 +${answer.feedback.delivery.impressionDelta}`
                                  : answer.feedback.delivery.impressionDelta < 0
                                    ? `面试官心理分 ${answer.feedback.delivery.impressionDelta}`
                                    : "心理分 ±0"}
                              </span>
                            </div>

                            {answer.feedback.delivery.metrics &&
                              answer.feedback.delivery.status === "ASSESSED" && (
                                <div className="flex flex-wrap gap-2 text-[11.5px] text-ink-2 num">
                                  {answer.feedback.delivery.metrics.responseLatencyMs != null && (
                                    <span className="px-2.5 py-0.5 rounded-full bg-surface border border-line">
                                      起口延迟 {(answer.feedback.delivery.metrics.responseLatencyMs / 1000).toFixed(1)}s
                                    </span>
                                  )}
                                  {answer.feedback.delivery.metrics.voicedCharsPerMin != null && (
                                    <span className="px-2.5 py-0.5 rounded-full bg-surface border border-line">
                                      有效语速 {answer.feedback.delivery.metrics.voicedCharsPerMin} 字/分
                                    </span>
                                  )}
                                  <span className="px-2.5 py-0.5 rounded-full bg-surface border border-line">
                                    长停顿 {answer.feedback.delivery.metrics.longPauseCount ?? 0} 次
                                  </span>
                                  <span className="px-2.5 py-0.5 rounded-full bg-surface border border-line">
                                    填充词/重启{" "}
                                    {(answer.feedback.delivery.metrics.fillerCount ?? 0) +
                                      (answer.feedback.delivery.metrics.stutterCount ?? 0) +
                                      (answer.feedback.delivery.metrics.repairCount ?? 0)}{" "}
                                    处
                                  </span>
                                </div>
                              )}

                            {answer.feedback.delivery.evidence &&
                              answer.feedback.delivery.evidence.length > 0 && (
                                <ul className="space-y-1 text-[12.5px] text-ink-2 leading-relaxed">
                                  {answer.feedback.delivery.evidence.map((line, i) => (
                                    <li key={i}>· {line}</li>
                                  ))}
                                </ul>
                              )}
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {answer.feedback.dimensions.map((dimension) => (
                            <article
                              key={dimension.key}
                              className="rounded-2xl border border-line bg-surface p-3.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <strong className="text-[13.5px] text-ink">
                                  {dimension.label}
                                </strong>
                                <span
                                  className={`num text-[12.5px] font-semibold px-2 py-0.5 rounded-full ${
                                    dimension.score == null
                                      ? "bg-cream-100 text-ink-3"
                                      : dimension.score >= 3
                                        ? "bg-mint-50 text-mint-700"
                                        : "bg-coral-50 text-coral-700"
                                  }`}
                                >
                                  {dimension.score == null
                                    ? "未覆盖"
                                    : `${dimension.score} / 4`}
                                </span>
                              </div>
                              {dimension.quote && (
                                <blockquote className="text-[12.5px] text-ink-2 italic pl-2.5 border-l-2 border-coral-300">
                                  “{dimension.quote}”
                                </blockquote>
                              )}
                              <p className="text-[12.5px] text-ink-2 leading-relaxed">
                                {dimension.reason.replace(/\s*status:\s*$/i, "")}
                              </p>
                            </article>
                          ))}
                        </div>

                        {answer.feedback.nextAction && (
                          <div className="rounded-2xl bg-mint-50/70 border border-mint-200 px-4 py-3 flex items-start gap-2.5 text-[13px] text-mint-700">
                            <Sparkles size={16} className="shrink-0 mt-0.5" />
                            <span>
                              <strong>改进建议：</strong>
                              {answer.feedback.nextAction}
                            </span>
                          </div>
                        )}

                        {/* P0 完整训练闭环动作栏 */}
                        <div className="pt-1 flex flex-wrap items-center gap-2.5 print:hidden">
                          <Button
                            size="sm"
                            variant="accent"
                            loading={busyKey === `RETRY:${answer.id}`}
                            disabled={!!busyKey}
                            icon={<RotateCcw size={13} />}
                            onClick={() => void startFollowupPractice(answer, "RETRY")}
                          >
                            单题重练
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyKey === `TRANSFER:${answer.id}`}
                            disabled={!!busyKey}
                            icon={<Shuffle size={13} />}
                            onClick={() => void startFollowupPractice(answer, "TRANSFER")}
                          >
                            换题验证
                          </Button>

                          <Button
                            size="sm"
                            variant={reviewAdded ? "mint" : "soft"}
                            loading={busyKey === `rehearsal:${answer.id}`}
                            disabled={!!busyKey || reviewAdded}
                            icon={reviewAdded ? <Check size={13} /> : <CalendarPlus size={13} />}
                            onClick={() => void addToRehearsal(answer)}
                          >
                            {reviewAdded ? "已加入复习清单" : "加入复习清单"}
                          </Button>

                          <Button
                            size="sm"
                            variant={storySaved ? "mint" : "soft"}
                            loading={busyKey === `story:${answer.id}`}
                            disabled={!!busyKey || storySaved}
                            icon={storySaved ? <Check size={13} /> : <BookmarkPlus size={13} />}
                            onClick={() => void saveAsStory(answer)}
                          >
                            {storySaved ? "已存入经历素材" : "存为经历素材"}
                          </Button>

                          {reviewAdded && (
                            <Link
                              to="/rehearsal"
                              className="text-[12px] font-semibold text-mint-700 hover:underline ml-1"
                            >
                              查看复习计划 ↗
                            </Link>
                          )}
                          {storySaved && (
                            <Link
                              to="/stories"
                              className="text-[12px] font-semibold text-coral-600 hover:underline ml-1"
                            >
                              去素材库核对 ↗
                            </Link>
                          )}
                        </div>

                        <DisputeInlineBox
                          feedback={answer.feedback}
                          subjectId={id}
                          kind="IMMERSIVE"
                          attemptId={answer.id}
                        />
                      </>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
