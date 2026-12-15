import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock3,
  Download,
  Mic,
  Moon,
  Pause,
  Play,
  Printer,
  RotateCcw,
  Scale,
  Shuffle,
  Sparkles,
  Sun,
  Target,
} from "lucide-react";
import { api } from "../api";
import {
  BrandMark,
  Button,
  Card,
  Eyebrow,
  Field,
  Select,
  Tag,
  Textarea,
} from "../ui/core";
import { RadarChart } from "../ui/charts";
import { usePreferences, useToast } from "../ui/overlays";
import { InterviewerAvatar } from "../avatar";
import { useAnswerJob } from "../coach/useAnswerJob";
import { VoicePanel } from "../coach/VoicePanel";
import type { Feedback } from "../coach/types";
import { post, useDashboard, usePageTitle } from "./shared";

type Turn = {
  id: string;
  question: string;
  text: string;
  stageTitle: string;
  feedback: Feedback;
};

type Simulation = {
  id: string;
  title: string;
  role: string;
  level: string;
  minutes: number;
  focus: string;
  status: string;
  index: number;
  totalQuestions: number;
  elapsedSecondsNow: number;
  question: { id: string; text: string; title: string; material: string };
  timeline: { title: string; kind: string }[];
  draft: string;
  answers: Turn[];
  report?: {
    answered: number;
    planned: number;
    note: string;
    dimensions: {
      key: string;
      label: string;
      score: number | null;
      coverage: number;
      evidence: { attemptId: string; quote: string; score: number }[];
    }[];
    gaps: string[];
    nextSteps: { task: string; verify: string }[];
  };
};

const formatClock = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  return hours > 0
    ? `${hours}:${minutes.toString().padStart(2, "0")}:${rest.toString().padStart(2, "0")}`
    : `${minutes.toString().padStart(2, "0")}:${rest.toString().padStart(2, "0")}`;
};

/* ================================================================== */
/* 完整模拟大厅                                                        */
/* ================================================================== */
export function SimulationLobby() {
  usePageTitle("完整模拟");
  const { data } = useDashboard();
  const [records, setRecords] = useState<Simulation[]>([]);
  const [scenarioId, setScenario] = useState("backend-incident");
  const [planId, setPlan] = useState("");
  const [level, setLevel] = useState("中级");
  const [minutes, setMinutes] = useState(30);
  const [focus, setFocus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    api<Simulation[]>("/coach/simulations")
      .then(setRecords)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (
      data?.scenarios?.length &&
      !data.scenarios.some((s) => s.id === scenarioId)
    ) {
      setScenario(data.scenarios[0].id);
    }
  }, [data, scenarioId]);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const result = await post<Simulation>("/coach/simulations", {
        scenarioId,
        planId,
        level,
        minutes,
        focus,
      });
      navigate(`/simulation/${result.id}`);
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[1200px] mx-auto space-y-8 pb-10">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="sky">结构化全流程模拟</Tag>
            <Tag tone="butter">15 / 30 / 45 分钟三档</Tag>
          </div>
          <h1 className="text-[28px] sm:text-[34px] font-bold tracking-tight text-ink leading-tight">
            先完整经历一次，再<span className="text-coral-500">从容上场</span>。
          </h1>
          <p className="text-[14.5px] text-ink-2 leading-relaxed">
            从开场破冰、项目深挖、现场案例取舍到协作与反问，按真实面试六大环节推进；过程不打断思路，交卷后统一生成四维证据复盘。
          </p>
        </div>

        <Link
          to="/immersive"
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-coral-50 hover:bg-coral-100 text-coral-700 text-[13px] font-semibold transition shrink-0"
        >
          <span>想多轮语音追问？前往三轮沉浸面试</span>
          <ArrowRight size={14} />
        </Link>
      </header>

      {error && (
        <div
          className="rounded-2xl bg-coral-50 border border-coral-200 px-4 py-3 text-[13.5px] text-coral-700"
          role="alert"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        <Card className="rounded-xl4 p-5 sm:p-6 bg-surface border border-line shadow-soft space-y-5">
          <div className="flex items-start gap-3">
            <span className="num w-8 h-8 rounded-2xl bg-coral-50 text-coral-700 grid place-items-center text-[13px] font-bold shrink-0">
              01
            </span>
            <div>
              <h2 className="text-[17px] font-bold text-ink">定制本场模拟结构</h2>
              <p className="text-[13px] text-ink-2 mt-0.5">
                岗位、级别与目标时长共同决定题目梯度与复核基准。
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="目标岗位与案例">
              <Select
                value={scenarioId}
                onChange={(event) => setScenario(event.target.value)}
              >
                {data?.scenarios.map((scenario) => (
                  <option key={scenario.id} value={scenario.id}>
                    {scenario.role} · {scenario.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="目标级别">
              <Select
                value={level}
                onChange={(event) => setLevel(event.target.value)}
              >
                {["校招 / 初级", "中级", "高级"].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="关联简历深挖计划" hint="选填">
            <Select
              value={planId}
              onChange={(event) => setPlan(event.target.value)}
            >
              <option value="">不关联深挖计划 · 面试中自行展开经历</option>
              {data?.plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.target}
                </option>
              ))}
            </Select>
          </Field>

          <div className="space-y-2">
            <span className="block text-[13px] font-semibold text-ink">
              预计时长与题量
            </span>
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  [15, "轻量热身", "6 题"],
                  [30, "标准模拟", "8 题"],
                  [45, "深入挑战", "10 题"],
                ] as const
              ).map(([value, title, count]) => {
                const selected = minutes === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setMinutes(value)}
                    className={`rounded-2xl p-3.5 text-left border transition ${
                      selected
                        ? "bg-coral-50 border-coral-400 shadow-soft"
                        : "bg-cream/50 border-line hover:border-coral-200"
                    }`}
                  >
                    <strong className="num block text-[20px] font-bold text-ink">
                      {value}
                      <small className="text-[12px] font-normal text-ink-3 ml-1">
                        分钟
                      </small>
                    </strong>
                    <span className="block mt-1 text-[12px] text-ink-2 font-medium">
                      {title} · {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <Field label="本场最想练好什么" hint="选填">
            <Textarea
              rows={3}
              maxLength={500}
              value={focus}
              onChange={(event) => setFocus(event.target.value)}
              placeholder="例如：突出本人关键动作、减少空泛结论、用量化指标支撑技术取舍"
            />
          </Field>

          <Button
            variant="accent"
            size="lg"
            block
            loading={busy}
            disabled={!data}
            onClick={() => void start()}
            iconRight={<ArrowRight size={17} />}
          >
            {busy ? "正在生成模拟试卷…" : "进入完整模拟面试"}
          </Button>
          <p className="text-[12px] text-ink-3">
            时长仅作节奏提示，不会强制自动交卷。全程支持语音转写与文字编辑，随时可暂停。
          </p>
        </Card>

        <Card className="rounded-xl4 p-5 sm:p-6 bg-surface border border-line shadow-soft space-y-4">
          <div>
            <Eyebrow>SIX-STAGE FLOW</Eyebrow>
            <h2 className="text-[18px] font-bold text-ink mt-1">
              一场完整的六环节能力对话
            </h2>
          </div>

          <ol className="space-y-3">
            {[
              ["开场破冰", "建立清晰的岗位定位与代表作锚点"],
              ["项目深挖", "核实真实业务约束与你本人的核心贡献"],
              ["现场案例", "考察未知故障或复杂需求下的拆解与取舍"],
              ["团队协作", "观察跨角色沟通、分歧处理与推进方式"],
              ["候选人反问", "评估对业务目标、技术挑战与团队的思考深度"],
              ["证据复盘", "逐题对照原话证据，一键衔接重练与复习"],
            ].map(([title, desc], index) => (
              <li key={title} className="flex items-start gap-3">
                <span className="num w-6 h-6 rounded-full bg-cream-100 text-coral-700 grid place-items-center text-[11.5px] font-bold shrink-0 mt-0.5">
                  0{index + 1}
                </span>
                <div className="min-w-0">
                  <strong className="block text-[13.5px] font-semibold text-ink">
                    {title}
                  </strong>
                  <small className="block text-[12px] text-ink-3 leading-relaxed">
                    {desc}
                  </small>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <section className="space-y-3.5">
        <div className="flex items-center justify-between px-1">
          <div>
            <Eyebrow>SIMULATION HISTORY</Eyebrow>
            <h2 className="text-[19px] font-bold text-ink mt-0.5">我的完整模拟记录</h2>
          </div>
          <span className="num text-[13px] text-ink-3">{records.length} 场</span>
        </div>

        {records.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {records.map((record) => (
              <Link
                key={record.id}
                to={`/simulation/${record.id}`}
                className="group flex items-center gap-3.5 rounded-xl3 bg-surface border border-line p-4 shadow-soft hover:border-coral-300 transition"
              >
                <span className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-600 grid place-items-center shrink-0 group-hover:bg-coral-500 group-hover:text-white transition">
                  <Mic size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <strong className="block text-[14.5px] font-semibold text-ink truncate">
                    {record.title}
                  </strong>
                  <small className="text-[12px] text-ink-3">
                    {record.level} · 已答 {record.answers.length}/{record.totalQuestions} 题 ·{" "}
                    {record.minutes} 分钟目标
                  </small>
                </div>
                <Tag tone={record.status === "COMPLETED" ? "mint" : "coral"}>
                  {record.status === "COMPLETED"
                    ? "查看报告"
                    : record.status === "PAUSED"
                      ? "恢复模拟"
                      : "继续作答"}
                </Tag>
                <ArrowRight
                  size={15}
                  className="text-ink-3 group-hover:text-coral-600 shrink-0"
                />
              </Link>
            ))}
          </div>
        ) : (
          <Card className="rounded-xl3 p-6 text-center text-[13.5px] text-ink-3 bg-surface border border-line">
            完成第一场完整模拟，建立属于你的六维能力基线。
          </Card>
        )}
      </section>
    </div>
  );
}

/* ================================================================== */
/* 完整模拟作答室                                                      */
/* ================================================================== */
export function SimulationRoom() {
  const { id = "" } = useParams();
  usePageTitle("模拟面试间");
  const { isDark, toggleTheme } = usePreferences();
  const [data, setData] = useState<Simulation | null>(null);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busyControl, setBusyControl] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [endConfirm, setEndConfirm] = useState(false);
  const [voiceState, setVoiceState] = useState("idle");
  const [simSpeakerAnalyser, setSimSpeakerAnalyser] =
    useState<AnalyserNode | null>(null);
  const [simMicAnalyser, setSimMicAnalyser] =
    useState<AnalyserNode | null>(null);

  const loadedAt = useRef(Date.now());
  const startAt = useRef(Date.now());
  const request = useRef(crypto.randomUUID());
  const toast = useToast();

  const draftKey = (value: Simulation) =>
    `simulation.draft.${value.id}.${value.question.id}`;

  function accept(next: Simulation) {
    if (data) sessionStorage.removeItem(draftKey(data));
    loadedAt.current = Date.now();
    startAt.current = Date.now();
    request.current = crypto.randomUUID();
    setData(next);
    setAnswer(next.draft || "");
    setSaved("");
    toast.push("本题回答已保存并完成证据核验。");
  }

  const job = useAnswerJob<Simulation>(id, accept);

  useEffect(() => {
    let gone = false;
    api<Simulation>(`/coach/simulations/${id}`)
      .then((value) => {
        if (gone) return;
        setData(value);
        loadedAt.current = Date.now();
        setAnswer(sessionStorage.getItem(draftKey(value)) ?? value.draft ?? "");
      })
      .catch((problem) => !gone && setError((problem as Error).message));
    return () => {
      gone = true;
    };
  }, [id]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  function change(value: string) {
    setAnswer(value);
    if (data) sessionStorage.setItem(draftKey(data), value);
    setSaved("草稿已在浏览器实时暂存");
  }

  async function save() {
    if (!data) return;
    await api(`/coach/simulations/${id}/draft`, {
      method: "PUT",
      body: JSON.stringify({ questionId: data.question.id, text: answer }),
    });
    setSaved("草稿已同步保存到账号");
  }

  async function control(action: "pause" | "resume" | "end") {
    setBusyControl(true);
    setError("");
    try {
      if (action === "pause") await save();
      const next = await post<Simulation>(`/coach/simulations/${id}/${action}`);
      setData(next);
      loadedAt.current = Date.now();
      setEndConfirm(false);
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusyControl(false);
    }
  }

  if (!data) {
    return (
      <div className="max-w-[920px] mx-auto px-4 py-12">
        <Card className="rounded-xl4 p-8 text-center bg-surface border border-line">
          {error || "正在恢复模拟面试间…"}
        </Card>
      </div>
    );
  }

  if (data.status === "COMPLETED") {
    return <SimulationReport data={data} />;
  }

  const elapsed =
    data.elapsedSecondsNow +
    (data.status === "ACTIVE"
      ? Math.max(0, Math.floor((now - loadedAt.current) / 1000))
      : 0);
  const busy = job.busy || busyControl;
  const companionState = job.busy
    ? "thinking"
    : data.status === "PAUSED"
      ? "idle"
      : voiceState;

  return (
    <div className="min-h-screen bg-cream text-ink pb-12">
      {/* 顶栏 */}
      <header className="sticky top-0 z-30 h-16 bg-cream/90 backdrop-blur border-b border-line px-4 sm:px-6 flex items-center gap-3">
        <Link
          to="/simulation"
          className="inline-flex items-center gap-1.5 h-9 pl-2 pr-3 rounded-full bg-surface border border-line text-[13px] font-medium text-ink-2 hover:text-ink transition shrink-0"
        >
          <ArrowLeft size={15} />
          <BrandMark size={24} />
          <span className="hidden sm:inline">模拟大厅</span>
        </Link>

        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-ink truncate">
            {data.title}
          </div>
          <div className="text-[11.5px] text-ink-3 truncate">
            {data.level} · 第 <span className="num">{data.index + 1}</span> /{" "}
            {data.totalQuestions} 题
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-surface border border-line text-[13px] font-semibold num">
            <Clock3 size={14} className="text-coral-500" />
            {formatClock(elapsed)}
            <small className="text-ink-3 font-normal hidden sm:inline">
              / {data.minutes}:00
            </small>
          </span>

          <button
            type="button"
            onClick={toggleTheme}
            className="w-9 h-9 rounded-full bg-surface border border-line grid place-items-center text-ink-2 hover:text-ink transition"
            aria-label={isDark ? "切换浅色主题" : "切换夜色主题"}
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* 阶段时间轴 */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {data.timeline.map((stage, index) => {
            const isDone = index < data.index;
            const isCurrent = index === data.index;
            return (
              <div
                key={index}
                className={`flex items-center gap-1.5 h-8 px-3 rounded-full text-[12px] whitespace-nowrap border transition ${
                  isCurrent
                    ? "bg-coral-50 border-coral-300 text-coral-700 font-semibold"
                    : isDone
                      ? "bg-surface border-line text-ink-2"
                      : "bg-cream-100/60 border-transparent text-ink-3"
                }`}
              >
                <span
                  className={`num w-4.5 h-4.5 rounded-full grid place-items-center text-[10.5px] ${
                    isDone
                      ? "bg-mint-500 text-white"
                      : isCurrent
                        ? "bg-coral-500 text-white"
                        : "text-ink-3"
                  }`}
                >
                  {isDone ? "✓" : index + 1}
                </span>
                <span>{stage.title}</span>
              </div>
            );
          })}
        </div>

        {(error || job.error) && (
          <div
            className="rounded-2xl bg-coral-50 border border-coral-200 px-4 py-3 text-[13px] text-coral-700 flex flex-wrap items-center justify-between gap-2"
            role="alert"
          >
            <span>{error || job.error}</span>
            {job.job?.status === "FAILED" && (
              <Button size="sm" variant="accent" onClick={() => void job.retry()}>
                重试已提交的回答
              </Button>
            )}
          </div>
        )}

        {data.status === "PAUSED" ? (
          <Card className="rounded-xl4 p-8 text-center max-w-lg mx-auto bg-surface border border-line shadow-soft space-y-4">
            <Eyebrow>PAUSED</Eyebrow>
            <h2 className="text-[22px] font-bold text-ink">停一下，整理好节奏再继续</h2>
            <p className="text-[13.5px] text-ink-2 leading-relaxed">
              当前题目、已答记录与草稿均已安全保存，计时已暂停。
            </p>
            <div>
              <Button
                variant="accent"
                loading={busyControl}
                onClick={() => void control("resume")}
                icon={<Play size={15} />}
              >
                继续这场模拟面试
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
            {/* 左侧：题目与作答区 */}
            <div className="space-y-4 min-w-0">
              <Card className="rounded-xl3 p-5 sm:p-6 bg-surface border border-line shadow-soft space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Tag tone="coral">{data.question.title}</Tag>
                    <Tag tone="sky">{data.role}</Tag>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-mint-700">
                    <span className="w-2 h-2 rounded-full bg-mint-500 animate-pulse" />
                    第 {data.index + 1} / {data.totalQuestions} 题
                  </span>
                </div>

                {data.question.material && (
                  <div className="rounded-2xl bg-cream/80 border border-line p-3.5 text-[13px] text-ink-2 leading-relaxed">
                    <strong className="text-ink">情境背景：</strong>
                    {data.question.material}
                  </div>
                )}

                <h1 className="text-[18px] sm:text-[20px] font-bold text-ink leading-relaxed">
                  {data.question.text}
                </h1>

                <div className="pt-1 flex items-center gap-1.5 text-[12.5px] text-ink-3">
                  <Target size={14} className="text-coral-500 shrink-0" />
                  <span>本场关注：{data.focus || "说清客观事实，展开方案判断与验证方式。"}</span>
                </div>
              </Card>

              <Card className="rounded-xl3 p-5 sm:p-6 bg-surface border border-line shadow-soft space-y-4">
                <div className="flex items-center justify-between text-[13px]">
                  <label htmlFor="sim-answer" className="font-semibold text-ink">
                    你的回答{" "}
                    <span className="font-normal text-ink-3 ml-1">
                      语音转写文字可自由增删修改后再提交
                    </span>
                  </label>
                  <span className="num text-[12px] text-ink-3">
                    {answer.length} / 16000 字
                  </span>
                </div>

                <Textarea
                  id="sim-answer"
                  value={answer}
                  onChange={(event) => change(event.target.value)}
                  maxLength={16000}
                  rows={7}
                  disabled={busy}
                  placeholder="先给出你的核心结论，再补充背景约束、你本人执行的关键动作与量化结果…"
                />

                <div className="flex items-center justify-between text-[12px] text-ink-3">
                  <span>
                    {saved || "作答过程中不打断展示分数，整场完成后统一生成六维证据复盘"}
                  </span>
                </div>

                <VoicePanel
                  subjectId={data.id}
                  kind="SIMULATION"
                  questionId={data.question.id}
                  disabled={busy}
                  onVoiceState={setVoiceState}
                  onSpeakerAnalyser={setSimSpeakerAnalyser}
                  onMicAnalyser={setSimMicAnalyser}
                  onTranscript={(text) =>
                    setAnswer((current) => {
                      const value = `${current}${current ? "\n" : ""}${text}`;
                      sessionStorage.setItem(draftKey(data), value);
                      return value;
                    })
                  }
                />

                {job.busy && (
                  <div
                    className="rounded-2xl bg-sky-50/75 border border-sky-200 px-4 py-3 flex items-center justify-between text-[13px] text-sky-700"
                    role="status"
                  >
                    <span className="inline-flex items-center gap-2 font-medium">
                      <Sparkles size={15} className="animate-pulse" />
                      正在提取原话证据并准备下一环节题目…
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void save().catch((problem) =>
                        setError((problem as Error).message),
                      )
                    }
                  >
                    保存草稿
                  </Button>
                  <Button
                    variant="accent"
                    size="lg"
                    disabled={busy || answer.trim().length < 2}
                    loading={job.busy}
                    onClick={() => {
                      const key = request.current;
                      request.current = crypto.randomUUID();
                      void job.submit("SIMULATION", {
                        questionId: data.question.id,
                        text: answer,
                        requestId: key,
                        durationSeconds: Math.round(
                          (Date.now() - startAt.current) / 1000,
                        ),
                      });
                    }}
                    iconRight={<ArrowRight size={16} />}
                  >
                    {job.busy ? "评价与复核中…" : "提交并进入下一题"}
                  </Button>
                </div>
              </Card>
            </div>

            {/* 右侧：陪伴舞台 + 暂停/提前交卷 */}
            <aside className="space-y-4">
              <div className="h-[260px]">
                <InterviewerAvatar
                  compact
                  avatarId="shen"
                  state={companionState}
                  speakerAnalyser={simSpeakerAnalyser}
                  micAnalyser={simMicAnalyser}
                  allowCustomUpload={false}
                  caption="开启语音后将同步朗读题目与倾听转写"
                />
              </div>

              <Card className="rounded-xl3 p-4 sm:p-5 bg-surface border border-line shadow-soft space-y-3">
                <Eyebrow>PACE & CONTROLS</Eyebrow>
                <p className="text-[13px] text-ink-2 leading-relaxed">
                  不用急着填满每一秒沉默。说清已知事实，也坦诚说明哪些假设需要上线验证。
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  block
                  disabled={busy}
                  onClick={() => void control("pause")}
                  icon={<Pause size={14} />}
                >
                  暂停模拟面试
                </Button>

                <div className="pt-2 border-t border-line space-y-2">
                  <p className="text-[12px] text-ink-3">
                    需要提前交卷？已答题目仍会生成完整证据复盘，未答题目保留为「未覆盖」。
                  </p>
                  {endConfirm ? (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busyControl}
                        onClick={() => void control("end")}
                      >
                        确认提前结束
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEndConfirm(false)}
                      >
                        继续作答
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEndConfirm(true)}
                      className="text-[12.5px] font-semibold text-coral-600 hover:underline"
                    >
                      提前结束并生成复盘 →
                    </button>
                  )}
                </div>
              </Card>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}

/* ================================================================== */
/* 完整模拟六维报告（P0 补齐逐题五大闭环动作 + 打印导出 PDF）             */
/* ================================================================== */
function SimulationDisputeBox({
  subjectId,
  attemptId,
  feedback,
}: {
  subjectId: string;
  attemptId: string;
  feedback: Feedback;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const toast = useToast();

  async function submit() {
    if (reason.trim().length < 5) return;
    setBusy(true);
    try {
      await api("/coach/calibration/disputes", {
        method: "POST",
        body: JSON.stringify({
          subjectId,
          kind: "SIMULATION",
          attemptId,
          reason: reason.trim(),
        }),
      });
      const msg = "评分异议已归档，原评分与你的补充说明并列保留。";
      setSavedMsg(msg);
      setReason("");
      toast.push(msg);
    } catch (err) {
      toast.push((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mt-3 rounded-2xl border border-line bg-cream/60 px-4 py-3 text-[13px] print:hidden">
      <summary className="cursor-pointer list-none font-medium text-ink-2 flex items-center justify-between gap-2 select-none">
        <span className="inline-flex items-center gap-1.5">
          <Scale size={14} className="text-sky-600" />
          评分依据与异议存档 · {feedback.rubricVersion || "标准量表"}
        </span>
        <ChevronDown size={14} className="text-ink-3" />
      </summary>
      <div className="mt-3 space-y-2.5 text-ink-2">
        <p className="text-[12.5px] leading-relaxed">
          {feedback.calibration?.note || "每项得分均锚定原话引用；如认为某句表达被误判，可在下方记录异议。"}
        </p>
        <Textarea
          rows={2}
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="请指出原话句子与你认为合理的解读（至少 5 个字）…"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] text-ink-3">
            {savedMsg || "异议将归档至校准记录中，原评分不会被直接覆盖"}
          </span>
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
    </details>
  );
}

function SimulationReport({ data }: { data: Simulation }) {
  const report = data.report;
  const [selected, setSelected] = useState("");
  const [highlight, setHighlight] = useState<{ attemptId: string; quote: string } | null>(null);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [addedReviews, setAddedReviews] = useState<Record<string, boolean>>({});
  const [savedStories, setSavedStories] = useState<Record<string, boolean>>({});

  const navigate = useNavigate();
  const toast = useToast();

  const selectedDimension = report?.dimensions.find(
    (dimension) => dimension.label === selected,
  );

  async function startPracticeFromAnswer(
    answerId: string,
    mode: "RETRY" | "TRANSFER",
  ) {
    const key = `${mode}:${answerId}`;
    setBusyKey(key);
    setError("");
    try {
      const created = await api<{ id: string }>("/coach/practices", {
        method: "POST",
        body: JSON.stringify({
          mode,
          sourceKind: "SIMULATION",
          sourcePracticeId: data.id,
          sourceAttemptId: answerId,
        }),
      });
      navigate(`/practice/${created.id}`);
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      toast.push(msg, "error");
    } finally {
      setBusyKey("");
    }
  }

  async function addToRehearsal(answerId: string) {
    const key = `rehearsal:${answerId}`;
    setBusyKey(key);
    setError("");
    try {
      await api("/coach/rehearsal", {
        method: "POST",
        body: JSON.stringify({
          sourceKind: "SIMULATION",
          subjectId: data.id,
          attemptId: answerId,
        }),
      });
      setAddedReviews((prev) => ({ ...prev, [answerId]: true }));
      toast.push("已加入 1 / 3 / 7 天间隔复习清单。");
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      toast.push(msg, "error");
    } finally {
      setBusyKey("");
    }
  }

  async function saveAsStory(answerId: string) {
    const key = `story:${answerId}`;
    setBusyKey(key);
    setError("");
    try {
      await api("/coach/stories", {
        method: "POST",
        body: JSON.stringify({
          practiceId: data.id,
          attemptId: answerId,
          sourceKind: "SIMULATION",
        }),
      });
      setSavedStories((prev) => ({ ...prev, [answerId]: true }));
      toast.push("已存入经历素材库，核对事实后可生成三档时长提纲。");
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      toast.push(msg, "error");
    } finally {
      setBusyKey("");
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `澄镜模拟报告-${data.id.slice(0, 8)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function jumpToEvidence(attemptId: string, quote: string) {
    setHighlight({ attemptId, quote });
    const el = document.getElementById(`sim-answer-${attemptId}`) as HTMLDetailsElement | null;
    if (el) {
      el.open = true;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function printReport() {
    const nodes = Array.from(document.querySelectorAll<HTMLDetailsElement>(".cj-sim-report details"));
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

  return (
    <div className="cj-sim-report max-w-[1160px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <style>{`
        @media print {
          body { background: #ffffff !important; color: #1f1916 !important; }
          .cj-sim-report { max-width: 100% !important; padding: 0 !important; }
          .cj-sim-print-card { break-inside: avoid; box-shadow: none !important; border-color: #e5d8ca !important; background: #ffffff !important; }
        }
      `}</style>

      {/* 顶部返回栏 */}
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Link
          to="/history"
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-surface border border-line text-[13px] font-medium text-ink-2 hover:text-ink transition"
        >
          <ArrowLeft size={14} />
          返回练习记录
        </Link>
        <Link
          to="/immersive"
          className="inline-flex items-center gap-1 text-[13px] font-medium text-coral-600 hover:underline"
        >
          前往三轮沉浸面试 <ArrowRight size={14} />
        </Link>
      </div>

      {/* 顶部报告头 */}
      <Card className="cj-sim-print-card rounded-xl4 p-6 sm:p-8 bg-surface border border-line shadow-soft">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Tag tone="sky">完整模拟复盘报告（四维）</Tag>
              <Tag tone="butter">{data.level}</Tag>
              <Tag tone="mint">
                已完成 {data.answers.length} / {data.totalQuestions} 题
              </Tag>
            </div>
            <h1 className="text-[24px] sm:text-[30px] font-bold tracking-tight text-ink leading-tight">
              {data.title}
            </h1>
            <p className="text-[14px] text-ink-2 leading-relaxed">
              每一次表达都有据可查。点击雷达图维度可追溯原话引用，每道题均可一键发起重练、迁移验证、沉淀素材或加入复习清单。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 print:hidden shrink-0">
            <Button
              variant="outline"
              onClick={printReport}
              icon={<Printer size={15} />}
            >
              打印 / 导出 PDF
            </Button>
            <Button
              variant="ghost"
              onClick={exportJson}
              icon={<Download size={15} />}
            >
              导出 JSON
            </Button>
            <Link to="/calibration" className="os-btn os-btn--outline">
              评分标准
            </Link>
            <Link to="/simulation" className="os-btn os-btn--accent">
              再练一场 <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </Card>

      {/* 六维雷达图与维度详情 */}
      <div className="grid grid-cols-1 lg:grid-cols-[420px_minmax(0,1fr)] gap-5 items-stretch">
        <Card className="cj-sim-print-card rounded-xl3 p-5 flex flex-col items-center justify-center bg-surface border border-line shadow-soft">
          <RadarChart
            dimensions={(report?.dimensions || []).map((dimension) => ({
              label: dimension.label,
              score: dimension.score,
            }))}
            size={380}
            onSelect={setSelected}
          />
          <p className="mt-2 text-[12px] text-ink-3 text-center">
            未覆盖维度留空不画 0 分 · 点击维度查看对应原话证据
          </p>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 content-start">
          {report?.dimensions.map((dimension) => {
            const isSelected = selected === dimension.label;
            const covered = dimension.score != null;
            return (
              <button
                key={dimension.key}
                type="button"
                onClick={() =>
                  setSelected(isSelected ? "" : dimension.label)
                }
                className={`cj-sim-print-card text-left rounded-xl3 p-4 border transition ${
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
                      covered
                        ? "text-coral-600"
                        : "text-ink-3 text-[14px] font-medium"
                    }`}
                  >
                    {covered ? (
                      <>
                        {dimension.score}
                        <small className="text-[12px] font-normal text-ink-3">
                          {" "}
                          / 4
                        </small>
                      </>
                    ) : (
                      "未覆盖"
                    )}
                  </span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-cream-200 overflow-hidden">
                  {covered && (
                    <div
                      className="h-full rounded-full bg-coral-500"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(8, ((dimension.score || 0) / 4) * 100),
                        )}%`,
                      }}
                    />
                  )}
                </div>
                <p className="mt-2 text-[12px] text-ink-3">
                  {dimension.coverage > 0
                    ? `${dimension.coverage} 次回答提供原话依据`
                    : "本场未覆盖该维度"}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {selectedDimension && (
        <Card className="cj-sim-print-card rounded-xl3 p-5 border border-coral-200 bg-coral-50/40 space-y-3">
          <div className="flex items-center justify-between">
            <Eyebrow>{selectedDimension.label} · 原句证据</Eyebrow>
            <button
              type="button"
              onClick={() => setSelected("")}
              className="text-[12px] text-ink-3 hover:text-ink print:hidden"
            >
              收起 ✕
            </button>
          </div>
          {selectedDimension.evidence?.length ? (
            <div className="space-y-2.5">
              {selectedDimension.evidence.map((item, idx) => (
                <article
                  key={`${item.attemptId}-${idx}`}
                  className="rounded-2xl bg-surface border border-line p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <blockquote className="pl-3 border-l-3 border-coral-400 text-[13.5px] text-ink italic">
                    “{item.quote}”
                  </blockquote>
                  <button
                    type="button"
                    onClick={() => jumpToEvidence(item.attemptId, item.quote)}
                    className="num text-[12.5px] font-semibold text-coral-600 hover:underline shrink-0"
                  >
                    {item.score} / 4 · 定位并高亮原话 ↘
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-ink-2">
              本场尚未采集到该维度的评分证据，可结合专项挑战补充练习。
            </p>
          )}
        </Card>
      )}

      {report?.note && (
        <p className="text-[12.5px] text-ink-3 px-1">{report.note}</p>
      )}

      {/* 下一步行动优先级 */}
      {report?.nextSteps && report.nextSteps.length > 0 && (
        <section className="space-y-3">
          <div className="px-1">
            <Eyebrow>NEXT STEPS</Eyebrow>
            <h2 className="text-[19px] font-bold text-ink mt-0.5">
              把复盘转化为下一次行动
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {report.nextSteps.map((step, index) => (
              <Card
                key={index}
                className="cj-sim-print-card rounded-xl3 p-5 bg-surface border border-line shadow-soft space-y-2"
              >
                <span className="num inline-grid place-items-center w-7 h-7 rounded-full bg-coral-50 text-coral-700 text-[12px] font-bold">
                  0{index + 1}
                </span>
                <h3 className="text-[15px] font-bold text-ink leading-snug">
                  {step.task}
                </h3>
                <p className="text-[13px] text-ink-2 leading-relaxed">
                  {step.verify}
                </p>
                <Link
                  to="/scenarios"
                  className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-coral-600 hover:underline pt-1 print:hidden"
                >
                  前往情境挑战巩固 <ArrowRight size={13} />
                </Link>
              </Card>
            ))}
          </div>
        </section>
      )}

      {error && (
        <div
          className="rounded-2xl bg-coral-50 border border-coral-200 px-4 py-3 text-[13px] text-coral-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* 逐题证据拆解与五大闭环动作 */}
      <section className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <div>
            <Eyebrow>QUESTION BY QUESTION</Eyebrow>
            <h2 className="text-[20px] font-bold text-ink mt-0.5">
              逐题证据复盘与训练闭环
            </h2>
          </div>
          <span className="text-[13px] text-ink-3 num">
            {data.answers.length} 道已答题目
          </span>
        </div>

        <div className="space-y-4">
          {data.answers.map((answer, index) => {
            const reviewAdded = !!addedReviews[answer.id];
            const storySaved = !!savedStories[answer.id];

            return (
              <details
                id={`sim-answer-${answer.id}`}
                key={answer.id}
                open={index === 0}
                className="cj-sim-print-card group rounded-xl3 bg-surface border border-line shadow-soft overflow-hidden"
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
                      {answer.stageTitle}
                    </small>
                  </div>
                  <Tag
                    tone={answer.feedback.score != null ? "mint" : "butter"}
                    className="num shrink-0"
                  >
                    {answer.feedback.score == null
                      ? "未覆盖"
                      : `${answer.feedback.score} 分`}
                  </Tag>
                  <ChevronDown
                    size={17}
                    className="text-ink-3 transition-transform group-open:rotate-180 shrink-0 print:hidden"
                  />
                </summary>

                <div className="px-5 pb-5 pt-2 border-t border-line space-y-4">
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
                  </div>

                  <p className="text-[14px] font-medium text-ink leading-relaxed">
                    {answer.feedback.summary}
                  </p>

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
                        <strong>下一步改进建议：</strong>
                        {answer.feedback.nextAction}
                      </span>
                    </div>
                  )}

                  {/* P0 逐题五大闭环动作 */}
                  <div className="pt-1 flex flex-wrap items-center gap-2.5 print:hidden">
                    <Button
                      size="sm"
                      variant="accent"
                      loading={busyKey === `RETRY:${answer.id}`}
                      disabled={!!busyKey}
                      icon={<RotateCcw size={13} />}
                      onClick={() =>
                        void startPracticeFromAnswer(answer.id, "RETRY")
                      }
                    >
                      同题重练
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      loading={busyKey === `TRANSFER:${answer.id}`}
                      disabled={!!busyKey}
                      icon={<Shuffle size={13} />}
                      onClick={() =>
                        void startPracticeFromAnswer(answer.id, "TRANSFER")
                      }
                    >
                      换题验证
                    </Button>

                    <Button
                      size="sm"
                      variant={storySaved ? "mint" : "soft"}
                      loading={busyKey === `story:${answer.id}`}
                      disabled={!!busyKey || storySaved}
                      icon={
                        storySaved ? <Check size={13} /> : <BookmarkPlus size={13} />
                      }
                      onClick={() => void saveAsStory(answer.id)}
                    >
                      {storySaved ? "已存入经历素材" : "存为经历素材"}
                    </Button>

                    <Button
                      size="sm"
                      variant={reviewAdded ? "mint" : "soft"}
                      loading={busyKey === `rehearsal:${answer.id}`}
                      disabled={!!busyKey || reviewAdded}
                      icon={
                        reviewAdded ? (
                          <Check size={13} />
                        ) : (
                          <CalendarPlus size={13} />
                        )
                      }
                      onClick={() => void addToRehearsal(answer.id)}
                    >
                      {reviewAdded ? "已加入复习清单" : "加入复习清单"}
                    </Button>

                    {storySaved && (
                      <Link
                        to="/stories"
                        className="text-[12px] font-semibold text-coral-600 hover:underline ml-1"
                      >
                        去素材库整理 ↗
                      </Link>
                    )}
                    {reviewAdded && (
                      <Link
                        to="/rehearsal"
                        className="text-[12px] font-semibold text-mint-700 hover:underline ml-1"
                      >
                        查看复习计划 ↗
                      </Link>
                    )}
                  </div>

                  <SimulationDisputeBox
                    subjectId={data.id}
                    attemptId={answer.id}
                    feedback={answer.feedback}
                  />
                </div>
              </details>
            );
          })}
        </div>
      </section>
    </div>
  );
}
