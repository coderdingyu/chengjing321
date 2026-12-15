import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock3,
  FileText,
  Keyboard,
  Lightbulb,
  Mic,
  RefreshCw,
  Save,
  Sparkles,
  Target,
} from "lucide-react";
import { api } from "../api";
import { Button, Card, Skeleton, Tag, cx } from "../ui/core";
import { useToast } from "../ui/overlays";
import { VoicePanel } from "../coach/VoicePanel";
import { useAnswerJob } from "../coach/useAnswerJob";
import { modeNames, type Practice } from "../coach/types";
import { post, usePageTitle } from "./shared";

const HINT_META = [
  { level: 1, short: "方向", label: "思考方向", desc: "先理清切入点与排查路径" },
  { level: 2, short: "结构", label: "回答结构", desc: "按结论—证据—取舍组织层次" },
  { level: 3, short: "骨架", label: "表达骨架", desc: "参考句式框架填入你的真实细节" },
];

const MODE_INTENT: Record<string, string> = {
  DEEP_DIVE: "围绕你简历中的真实经历逐层追问，重点核查个人具体动作、判断依据与可验证结果。",
  SCENARIO: "模拟信息不完整的真实工作现场，重点考察问题拆解、风险权衡与验证闭环。",
  RETRY: "回到同一道题重新组织表达，对比前后原话证据的变化。",
  TRANSFER: "在新情境中检验同一项底层能力是否真正迁移掌握。",
  RECALL: "间隔重复主动回忆练习，尽量在不借助提示的情况下独立讲清关注维度。",
};

export function PracticeRoom() {
  const { id } = useParams();
  usePageTitle("专项练习");
  const navigate = useNavigate();
  const toast = useToast();

  const [practice, setPractice] = useState<Practice | null>(null);
  const [answer, setAnswer] = useState("");
  const [inputMode, setInputMode] = useState<"text" | "voice">("text");
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState("输入后将自动暂存草稿");
  const [actionBusy, setBusy] = useState("");
  const [hintOpen, setHintOpen] = useState(true);
  const [activeHintTab, setActiveHintTab] = useState<number>(1);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [waitSec, setWaitSec] = useState(0);

  const started = useRef(Date.now());
  const autoSaveTimer = useRef<number | null>(null);
  const lastSavedText = useRef("");

  const draftKey = (value: Practice) => `coach.draft.${value.id}.${value.question.id}`;

  const jobs = useAnswerJob<Practice>(id, (next) => {
    if (practice) sessionStorage.removeItem(draftKey(practice));
    setPractice(next);
    const nextDraft = next.draft || "";
    setAnswer(nextDraft);
    lastSavedText.current = nextDraft;
    setSaveState("本轮作答已完成评估");
    started.current = Date.now();
    setElapsedSec(0);
    toast.push("回答已完成证据评估，可查看下方上一轮反馈或继续追问。");
  });

  const busy = jobs.busy ? "answer" : actionBusy;

  // Load practice
  useEffect(() => {
    let cancelled = false;
    api<Practice>(`/coach/practices/${id}`)
      .then((value) => {
        if (cancelled) return;
        setPractice(value);
        const restored = sessionStorage.getItem(draftKey(value)) ?? value.draft ?? "";
        setAnswer(restored);
        lastSavedText.current = value.draft ?? "";
        if (value.hints?.length) {
          setActiveHintTab(value.hints[value.hints.length - 1].level);
        }
      })
      .catch((problem) => !cancelled && setError((problem as Error).message));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Redirect when practice session is completed
  useEffect(() => {
    if (practice?.status === "COMPLETED") {
      navigate(`/review/${practice.id}`, { replace: true });
    }
  }, [practice?.status, practice?.id, navigate]);

  // Question elapsed timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.round((Date.now() - started.current) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [practice?.question.id]);

  // Grading wait seconds timer for dynamic stage progress
  useEffect(() => {
    if (!jobs.busy) {
      setWaitSec(0);
      return;
    }
    setWaitSec(1);
    const timer = window.setInterval(() => {
      setWaitSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [jobs.busy]);

  // Debounced auto-save to server + immediate sessionStorage persistence
  useEffect(() => {
    if (!practice || jobs.busy) return;
    if (answer === lastSavedText.current) return;

    if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current);
    setSaveState("本地已实时暂存 · 即将同步草稿…");

    autoSaveTimer.current = window.setTimeout(() => {
      const qid = practice.question.id;
      const pid = practice.id;
      const snapshot = answer;
      api<Practice>(`/coach/practices/${pid}/draft`, {
        method: "PUT",
        body: JSON.stringify({ questionId: qid, text: snapshot }),
      })
        .then(() => {
          lastSavedText.current = snapshot;
          const now = new Date().toLocaleTimeString("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
          });
          setSaveState(`草稿已自动保存 · ${now}`);
        })
        .catch(() => {
          setSaveState("已在浏览器会话中暂存草稿");
        });
    }, 1400);

    return () => {
      if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current);
    };
  }, [answer, practice, jobs.busy]);

  function updateAnswer(value: string) {
    setAnswer(value);
    if (practice) sessionStorage.setItem(draftKey(practice), value);
  }

  async function act(kind: "answer" | "hint" | "save" | "end") {
    if (!practice || busy) return;
    setBusy(kind);
    setError("");
    try {
      if (kind === "answer") {
        if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current);
        await jobs.submit("PRACTICE", {
          questionId: practice.question.id,
          text: answer,
          requestId: crypto.randomUUID(),
          durationSeconds: Math.max(1, Math.round((Date.now() - started.current) / 1000)),
        });
        return;
      }

      let next: Practice;
      if (kind === "hint") {
        next = await post<Practice>(`/coach/practices/${id}/hints`, {
          questionId: practice.question.id,
          requestId: crypto.randomUUID(),
        });
        setPractice(next);
        setActiveHintTab(next.hintLevel);
        toast.push(`已展开第 ${next.hintLevel} 级提示：${HINT_META[next.hintLevel - 1]?.label || ""}`);
      } else if (kind === "end") {
        next = await post<Practice>(`/coach/practices/${id}/end`);
        setPractice(next);
      } else {
        next = await api<Practice>(`/coach/practices/${id}/draft`, {
          method: "PUT",
          body: JSON.stringify({ questionId: practice.question.id, text: answer }),
        });
        lastSavedText.current = answer;
        setPractice(next);
        setSaveState("草稿已保存到账号，随时可回来继续");
        toast.push("草稿已保存");
      }
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy("");
    }
  }

  const gradingStage = useMemo(() => {
    if (jobs.job?.status === "QUEUED" || waitSec <= 4) {
      return {
        step: 1,
        pct: Math.min(36, 14 + waitSec * 5),
        title: "阶段 1 / 3 · 已安全接收回答，正在对齐题目与简历上下文…",
        detail: "回答原文已持久化保存，即使刷新页面也会自动恢复评估进度。",
      };
    }
    if (waitSec <= 13) {
      return {
        step: 2,
        pct: Math.min(76, 38 + (waitSec - 4) * 4),
        title: "阶段 2 / 3 · 正在逐句提取原话证据，核查各维度得分…",
        detail: "教练只依据你写下的事实与逻辑评分，不看辞藻华丽度。",
      };
    }
    return {
      step: 3,
      pct: Math.min(94, 78 + (waitSec - 13) * 1.5),
      title: "阶段 3 / 3 · 正在生成下一步追问与可执行的改进建议…",
      detail: "深度证据校准通常需要十余秒，马上就好。",
    };
  }, [jobs.job?.status, waitSec]);

  if (!practice) {
    return (
      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {error ? (
          <Card className="border-coral-200 bg-coral-50/50 text-coral-700">{error}</Card>
        ) : (
          <>
            <Skeleton height={56} className="rounded-full" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <Skeleton height={480} className="lg:col-span-8 rounded-xl4" />
              <Skeleton height={420} className="lg:col-span-4 rounded-xl4" />
            </div>
          </>
        )}
      </div>
    );
  }

  const previous = practice.answers.at(-1);
  const round = Math.min(3, practice.answers.length + 1);
  const isSingle = ["RETRY", "RECALL", "TRANSFER"].includes(practice.mode);
  const backPath = practice.reviewItemId
    ? "/rehearsal"
    : practice.mode === "SCENARIO"
      ? "/scenarios"
      : "/map";
  const backLabel = practice.reviewItemId
    ? "返回复习清单"
    : practice.mode === "SCENARIO"
      ? "返回情境挑战"
      : "返回深挖地图";

  const currentHint = practice.hints.find((h) => h.level === activeHintTab) || practice.hints.at(-1);
  const fmtSec = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-7 space-y-5">
      {/* Top Focus Bar */}
      <header className="rounded-full bg-surface border border-line shadow-soft px-3.5 sm:px-5 h-14 flex items-center justify-between gap-2">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-2 hover:text-ink transition-colors min-w-0"
        >
          <ArrowLeft size={16} className="shrink-0" />
          <span className="truncate">{backLabel}</span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <Tag tone="coral">{modeNames[practice.mode] || practice.mode}</Tag>
          <span className="text-[13px] font-semibold text-ink num whitespace-nowrap">
            {isSingle ? "单题专项训练" : `第 ${round} / 3 轮追问`}
          </span>
          {!isSingle && (
            <span className="hidden sm:inline-flex items-center gap-1.5" aria-hidden="true">
              {[0, 1, 2].map((idx) => (
                <i
                  key={idx}
                  className={cx(
                    "block h-2 rounded-full transition-all",
                    idx < practice.answers.length
                      ? "w-2 bg-mint-500"
                      : idx === practice.answers.length
                        ? "w-5 bg-coral-500"
                        : "w-2 bg-cream-200",
                  )}
                />
              ))}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <span
            className="hidden md:inline-flex items-center gap-1.5 text-[12.5px] text-ink-3 num"
            title="本题思考与作答用时"
          >
            <Clock3 size={14} />
            {fmtSec(elapsedSec)}
          </span>
          <Link
            to={`/review/${practice.id}`}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-cream-100 hover:bg-cream-200 text-[12.5px] font-semibold text-ink-2 hover:text-ink transition-colors"
          >
            证据复盘
            <ArrowRight size={13} />
          </Link>
        </div>
      </header>

      {/* Main Two-Column Focused Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Question & Dual-Mode Answer Composer */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Question & Assessment Intent Card */}
          <Card
            className="rounded-xl4 border-coral-100 space-y-4"
            style={{ background: "var(--hero-gradient)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-coral-500 text-white font-semibold text-[14px] grid place-items-center shadow-coral shrink-0">
                  澄
                </span>
                <div className="leading-tight">
                  <div className="text-[14px] font-semibold text-ink">澄镜专项教练</div>
                  <div className="text-[12px] text-ink-3">
                    {practice.questionSource === "MODEL"
                      ? "结合上下文追问 · 仅以回答内容证据评分"
                      : "结构化专项题 · 离线可完整记录与复盘"}
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface/85 border border-line text-[12px] font-medium text-mint-700">
                <span className="w-2 h-2 rounded-full bg-mint-500 animate-pulse" />
                专注练习中
              </span>
            </div>

            {/* Scenario Material (if present) */}
            {practice.material && (
              <details
                open
                className="rounded-2xl bg-surface/90 border border-line p-4 text-[13.5px] shadow-soft"
              >
                <summary className="cursor-pointer font-semibold text-ink flex items-center justify-between select-none">
                  <span>{practice.phaseTitle || "当前阶段现场背景材料"}</span>
                  <ChevronDown size={15} className="text-ink-3" />
                </summary>
                <p className="mt-2.5 pt-2.5 border-t border-line text-ink-2 leading-relaxed whitespace-pre-wrap">
                  {practice.material}
                </p>
              </details>
            )}

            {/* Main Question */}
            <div className="rounded-2xl bg-surface/92 border border-line p-5 shadow-soft space-y-3">
              <div className="text-[12px] font-semibold text-coral-600">当前题目</div>
              <h1 className="text-[18px] sm:text-[21px] font-semibold text-ink leading-relaxed tracking-tight">
                {practice.question.text}
              </h1>

              {/* Assessment Intent Strip */}
              <div className="pt-3 border-t border-line flex items-start gap-2 text-[12.5px] text-ink-2 leading-relaxed">
                <Target size={15} className="text-sky-500 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-ink font-semibold">考察意图：</strong>
                  {practice.node?.focus ||
                    MODE_INTENT[practice.mode] ||
                    "考察问题拆解、个人关键动作与可验证的判断依据。"}
                </div>
              </div>
            </div>
          </Card>

          {/* Dual-Mode Answer Composer Card */}
          <Card className="rounded-xl4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label htmlFor="practice-answer" className="text-[15px] font-semibold text-ink">
                  你的回答
                </label>
                <p className="text-[12.5px] text-ink-3 mt-0.5">
                  先亮出结论，再讲清你本人做的动作、取舍理由与验证结果
                </p>
              </div>

              {/* Dual Input Mode Switcher */}
              <div
                className="inline-grid grid-cols-2 p-1 rounded-full bg-cream-100 border border-line self-start sm:self-auto"
                role="tablist"
                aria-label="切换作答输入方式"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "text"}
                  onClick={() => setInputMode("text")}
                  className={cx(
                    "h-8 px-3.5 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-all",
                    inputMode === "text"
                      ? "bg-surface text-ink shadow-soft"
                      : "text-ink-2 hover:text-ink",
                  )}
                >
                  <Keyboard size={14} />
                  文字输入
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "voice"}
                  onClick={() => setInputMode("voice")}
                  className={cx(
                    "h-8 px-3.5 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-all",
                    inputMode === "voice"
                      ? "bg-surface text-coral-600 shadow-soft"
                      : "text-ink-2 hover:text-ink",
                  )}
                >
                  <Mic size={14} />
                  语音转写
                </button>
              </div>
            </div>

            {inputMode === "voice" && (
              <div className="rounded-2xl bg-cream-100/60 border border-line p-3">
                <VoicePanel
                  subjectId={practice.id}
                  kind="PRACTICE"
                  questionId={practice.question.id}
                  disabled={!!busy}
                  onTranscript={(chunk) =>
                    setAnswer((current) => {
                      const nextVal = `${current}${current ? "\n" : ""}${chunk}`;
                      sessionStorage.setItem(draftKey(practice), nextVal);
                      return nextVal;
                    })
                  }
                />
              </div>
            )}

            <div className="rounded-2xl border border-line bg-cream-50/50 focus-within:bg-surface focus-within:border-coral-400 transition-colors p-1">
              <textarea
                id="practice-answer"
                value={answer}
                maxLength={16000}
                rows={inputMode === "voice" ? 7 : 9}
                onChange={(event) => updateAnswer(event.target.value)}
                placeholder="在这里写下或核对语音转写后的回答：1）问题背景与约束；2）我亲手执行的排查/方案动作；3）对比过哪些备选方案、为何这样取舍；4）量化结果与复盘反思…"
                disabled={!!busy}
                className="w-full bg-transparent px-3.5 py-3 text-[14.5px] text-ink leading-relaxed placeholder:text-ink-3 focus:outline-none resize-y rounded-xl"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-3 px-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-mint-500" />
                {saveState}
              </span>
              <span className="num">
                {answer.trim().length} 字 · 已完成 {practice.answers.length} 次提交
              </span>
            </div>

            {/* Dynamic AnswerJob Progress Feedback */}
            {jobs.busy && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl bg-sky-50/75 border border-sky-200 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13.5px] font-semibold text-sky-700">
                    <Sparkles size={16} className="animate-pulse shrink-0" />
                    <span>{gradingStage.title}</span>
                  </div>
                  <span className="num text-[12px] font-semibold px-2.5 py-0.5 rounded-full bg-surface border border-sky-200 text-sky-700 shrink-0">
                    已等待 {waitSec}s
                  </span>
                </div>
                <div className="h-2 rounded-full bg-surface/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all duration-500"
                    style={{ width: `${gradingStage.pct}%` }}
                  />
                </div>
                <p className="text-[12px] text-ink-2 leading-relaxed">{gradingStage.detail}</p>
              </div>
            )}

            {/* Error & Retry Feedback */}
            {(error || jobs.error) && (
              <div
                role="alert"
                className="rounded-2xl bg-coral-50 border border-coral-200 p-4 flex items-start gap-2.5 text-[13px] text-coral-700"
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <span className="font-medium">{error || jobs.error}</span>
              </div>
            )}

            {jobs.job?.status === "FAILED" && (
              <div
                role="alert"
                className="rounded-2xl bg-butter-50 border border-butter-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-[13px] text-butter-700 leading-relaxed">
                  <strong className="font-semibold block">后台评估暂未完成（你的回答已安全保留）</strong>
                  <span>{jobs.job.error || "模型服务响应超时，可直接点击右侧按钮重新评估该回答。"}</span>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<RefreshCw size={14} />}
                  onClick={() => void jobs.retry()}
                >
                  重试评估
                </Button>
              </div>
            )}

            {/* Submit & Save Bar */}
            <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="ghost"
                size="sm"
                disabled={!!busy}
                loading={busy === "save"}
                icon={<Save size={15} />}
                onClick={() => void act("save")}
              >
                立即保存草稿
              </Button>

              <div className="flex items-center gap-2.5 ml-auto">
                {practice.answers.length > 0 && (
                  <Button
                    variant="outline"
                    disabled={!!busy}
                    loading={busy === "end"}
                    onClick={() => {
                      if (
                        answer.trim().length > 0 &&
                        !window.confirm("输入框中还有未提交的回答草稿，确定直接结束练习并进入复盘吗？")
                      ) {
                        return;
                      }
                      void act("end");
                    }}
                  >
                    结束练习并复盘
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="lg"
                  disabled={!!busy || answer.trim().length < 2}
                  loading={busy === "answer"}
                  onClick={() => void act("answer")}
                  iconRight={<ArrowRight size={16} />}
                >
                  {busy === "answer" ? `评估中 (${waitSec}s)…` : "提交回答并获取反馈"}
                </Button>
              </div>
            </div>
          </Card>

          {/* Previous Round Feedback Summary (for multi-turn practice) */}
          {previous && (
            <Card className="rounded-xl3 border-mint-200 bg-mint-50/40 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Tag tone="mint">上一轮作答反馈</Tag>
                <span className="num text-[14px] font-semibold text-ink">
                  {previous.feedback.score == null
                    ? "离线记录"
                    : `内容训练分 ${
                        previous.feedback.score <= 4.5
                          ? Math.round((previous.feedback.score / 4) * 100)
                          : Math.round(previous.feedback.score)
                      } / 100`}
                </span>
              </div>
              <h3 className="text-[15.5px] font-semibold text-ink leading-snug">
                {previous.feedback.summary}
              </h3>
              <p className="text-[13.5px] text-ink-2 leading-relaxed">
                {previous.feedback.nextAction}
              </p>
              <Link
                to={`/review/${practice.id}`}
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-mint-700 hover:underline pt-1"
              >
                查看逐句证据高亮与完整复盘
                <ArrowRight size={14} />
              </Link>
            </Card>
          )}
        </div>

        {/* Right Column: 3-Stage Progressive Hints & Source Anchor */}
        <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-6">
          {/* 3-Stage Progressive Hints Card */}
          <Card className="rounded-xl4 space-y-4">
            <button
              type="button"
              onClick={() => setHintOpen((value) => !value)}
              aria-expanded={hintOpen}
              className="w-full flex items-center justify-between gap-2 text-left"
            >
              <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink">
                <span className="w-8 h-8 rounded-xl bg-butter-50 border border-butter-100 text-butter-700 grid place-items-center">
                  <Lightbulb size={16} />
                </span>
                三级渐进提示
              </span>
              <span className="inline-flex items-center gap-2 text-[12px] text-ink-3 num">
                {practice.hintLevel} / 3 已展开
                <ChevronDown
                  size={15}
                  className={cx("transition-transform", hintOpen && "rotate-180")}
                />
              </span>
            </button>

            {hintOpen && (
              <div className="space-y-3.5 pt-1 border-t border-line">
                <p className="text-[12.5px] text-ink-2 leading-relaxed">
                  卡壳时按「方向 → 结构 → 表达骨架」逐级解锁，尽量把最后组织语言的空间留给自己。
                </p>

                {/* 3-Level Stepper Pills */}
                <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="提示等级">
                  {HINT_META.map((meta) => {
                    const unlocked = practice.hintLevel >= meta.level;
                    const selected = unlocked && activeHintTab === meta.level;
                    return (
                      <button
                        key={meta.level}
                        type="button"
                        role="tab"
                        disabled={!unlocked}
                        aria-selected={selected}
                        onClick={() => unlocked && setActiveHintTab(meta.level)}
                        className={cx(
                          "rounded-2xl border px-2.5 py-2 text-center transition-all",
                          selected
                            ? "bg-butter-50 border-butter-400 text-butter-700 shadow-soft"
                            : unlocked
                              ? "bg-surface border-line text-ink-2 hover:text-ink"
                              : "bg-cream-100/50 border-line text-ink-4 cursor-not-allowed",
                        )}
                      >
                        <div className="flex items-center justify-center gap-1 text-[12px] font-semibold">
                          {unlocked ? <Check size={12} className="text-mint-600" /> : meta.level}
                          <span>{meta.short}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Prior Exposure Gentle Notice */}
                {!!practice.inheritedHints?.length && (
                  <div className="rounded-2xl bg-cream-100/70 border border-line px-3.5 py-2.5 text-[12px] text-ink-3 space-y-1">
                    <div className="font-semibold text-ink-2">
                      上次练习曾查看过 {practice.inheritedHints.length} 级提示
                    </div>
                    <p className="leading-relaxed">
                      本轮建议先尝试不翻看提示独立作答；如需回顾可展开下方历史提示。
                    </p>
                    <details className="pt-1">
                      <summary className="cursor-pointer text-coral-600 font-medium">
                        查看上次看过的提示
                      </summary>
                      <div className="mt-2 space-y-1.5 text-ink-2">
                        {practice.inheritedHints.map((h, i) => (
                          <p key={i}>
                            <strong>第 {h.level} 级：</strong>
                            {h.text}
                          </p>
                        ))}
                      </div>
                    </details>
                  </div>
                )}

                {/* Unlocked Hint Content */}
                {currentHint ? (
                  <div className="rounded-2xl bg-butter-50/75 border border-butter-200 p-4 space-y-1.5">
                    <div className="text-[11.5px] font-semibold text-butter-700">
                      第 {currentHint.level} 级 ·{" "}
                      {HINT_META[currentHint.level - 1]?.label || "教练提示"}
                    </div>
                    <p className="text-[13.5px] text-ink leading-relaxed whitespace-pre-wrap">
                      {currentHint.text}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-line-strong bg-cream-100/45 px-4 py-5 text-center text-[12.5px] text-ink-3">
                    当前尚未展开提示。先试着用自己的话梳理 30 秒，需要支点时随时点下方按钮。
                  </div>
                )}

                {practice.hintLevel < 3 ? (
                  <Button
                    variant="soft"
                    size="sm"
                    block
                    disabled={!!busy}
                    loading={busy === "hint"}
                    icon={<Lightbulb size={14} />}
                    onClick={() => void act("hint")}
                  >
                    {busy === "hint"
                      ? "正在生成提示…"
                      : `展开第 ${practice.hintLevel + 1} 级：${HINT_META[practice.hintLevel]?.label}`}
                  </Button>
                ) : (
                  <div className="text-center text-[12px] text-ink-3 font-medium py-1">
                    已解锁全部三级提示
                  </div>
                )}

                <p className="text-[11.5px] text-ink-3 leading-relaxed">
                  温和说明：使用提示会在复盘页如实标注「辅助作答」，用于区分「提示下完成」与「独立掌握」，不会扣减单题得分。
                </p>
              </div>
            )}
          </Card>

          {/* Resume Original Quote Card (for Deep Dive) */}
          {practice.node?.sourceQuote && (
            <Card className="rounded-xl3 space-y-2">
              <div className="text-[12px] font-semibold text-sky-600 flex items-center gap-1.5">
                <FileText size={14} />
                你简历中的原始表述
              </div>
              <blockquote className="rounded-2xl bg-cream-100/75 border border-line p-3.5 text-[13px] text-ink leading-relaxed">
                “{practice.node.sourceQuote}”
              </blockquote>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
