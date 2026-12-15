import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Headphones,
  Mic,
  Sparkles,
  Upload,
} from "lucide-react";
import { api } from "../api";
import {
  Button,
  Card,
  Eyebrow,
  Field,
  Input,
  Segmented,
  Select,
  Tag,
  Textarea,
} from "../ui/core";
import { useToast } from "../ui/overlays";
import { InterviewerAvatar, DeviceCheckModal } from "../avatar";
import { avatars } from "../coach/Avatar";
import { GapAnalysisCard } from "../coach/GapAnalysisCard";
import { RoundInterviewerCard } from "../coach/RoundInterviewerCard";
import {
  roundNames,
  selectedRounds,
  type InterviewCatalog,
  type RoundConfig,
  type VoiceConfig,
} from "../coach/interviewerProfiles";
import type { Dashboard } from "../coach/types";
import { formatDate, usePageTitle } from "./shared";

type Recent = {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  answers: unknown[];
};
type ResumeRecord = {
  id: string;
  filename: string;
  rawText: string;
  profileJson: string;
};

export function ImmersiveLobby() {
  usePageTitle("沉浸面试");
  const [data, setData] = useState<Dashboard>();
  const [catalog, setCatalog] = useState<InterviewCatalog>();
  const [records, setRecords] = useState<Recent[]>([]);
  const [profiles, setProfiles] = useState<RoundConfig[]>([]);
  const [previewRound, setPreviewRound] = useState(1);
  const [voiceConfig, setVoiceConfig] = useState<VoiceConfig>();
  const [scenario, setScenario] = useState("backend-incident");
  const [mode, setMode] = useState<"ALL" | "FIRST" | "SECOND" | "THIRD">("ALL");
  const [minutes, setMinutes] = useState(30);
  const [level, setLevel] = useState("中级");
  const [plan, setPlan] = useState("");
  const [jd, setJd] = useState("");
  const [focus, setFocus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [resumeId, setResumeId] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [resumeOpen, setResumeOpen] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);

  // 舞台实时试听与设备检测联动状态
  const [deviceCheckOpen, setDeviceCheckOpen] = useState(false);
  const [deviceReady, setDeviceReady] = useState(false);
  const [previewSpeakerAnalyser, setPreviewSpeakerAnalyser] =
    useState<AnalyserNode | null>(null);
  const [previewMicAnalyser, setPreviewMicAnalyser] =
    useState<AnalyserNode | null>(null);
  const [auditionPlaying, setAuditionPlaying] = useState(false);

  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    Promise.all([
      api<Dashboard>("/coach/dashboard"),
      api<InterviewCatalog>("/immersive/catalog"),
      api<Recent[]>("/immersive"),
    ])
      .then(([dashboard, interviewCatalog, recent]) => {
        setData(dashboard);
        setCatalog(interviewCatalog);
        setProfiles(interviewCatalog.roundDefaults);
        setRecords(recent);
        if (
          dashboard.scenarios.length > 0 &&
          !dashboard.scenarios.some((s) => s.id === scenario)
        ) {
          setScenario(dashboard.scenarios[0].id);
        }
      })
      .catch((problem) => setError((problem as Error).message));
  }, []);

  useEffect(() => {
    const refresh = () =>
      api<VoiceConfig>("/immersive/live/status")
        .then(setVoiceConfig)
        .catch(() => setVoiceConfig(undefined));
    refresh();
    window.addEventListener("model-settings-changed", refresh);
    return () => window.removeEventListener("model-settings-changed", refresh);
  }, []);

  useEffect(() => {
    setPreviewRound(selectedRounds(mode)[0]);
  }, [mode]);

  useEffect(() => {
    api<ResumeRecord[]>("/resumes").then(setResumes).catch(() => undefined);
  }, []);

  const preview = profiles.find((profile) => profile.round === previewRound);
  const actor = avatars.find((item) => item.id === preview?.avatarId);
  const visibleProfiles = profiles.filter((profile) =>
    selectedRounds(mode).includes(profile.round),
  );
  const previewVoice =
    voiceConfig && preview ? preview.voices[voiceConfig.provider] || "" : "";

  function changeProfile(next: RoundConfig) {
    setPreviewRound(next.round);
    setProfiles((current) =>
      current.map((profile) => (profile.round === next.round ? next : profile)),
    );
  }

  function chooseResume(id: string) {
    setResumeId(id);
    setResumeText(resumes.find((resume) => resume.id === id)?.rawText || "");
    setResumeOpen(!!id);
  }

  async function uploadResume(file?: File) {
    if (!file) return;
    setResumeBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const created = await api<ResumeRecord>("/resumes", {
        method: "POST",
        body: form,
      });
      setResumes((current) => [created, ...current]);
      setResumeId(created.id);
      setResumeText(created.rawText);
      setResumeOpen(true);
      if (plan) setPlan("");
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setResumeBusy(false);
    }
  }

  async function confirmResume() {
    if (!resumeId) return;
    setResumeBusy(true);
    try {
      const confirmed = await api<ResumeRecord>(`/resumes/${resumeId}/confirm`, {
        method: "POST",
        body: JSON.stringify({ text: resumeText }),
      });
      setResumes((current) =>
        current.map((resume) => (resume.id === confirmed.id ? confirmed : resume)),
      );
      setResumeOpen(false);
      toast.push("简历已确认，面试官会依据这份真实材料追问。");
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setResumeBusy(false);
    }
  }

  async function start() {
    setBusy(true);
    setError("");
    try {
      const room = await api<{ id: string }>("/immersive", {
        method: "POST",
        body: JSON.stringify({
          scenarioId: scenario,
          planId: plan || null,
          resumeId: resumeId || null,
          jd,
          level,
          minutes,
          focus,
          roundMode: mode,
          roundConfigs: visibleProfiles,
        }),
      });
      navigate(`/immersive/${room.id}`);
    } catch (problem) {
      const msg = (problem as Error).message;
      setError(msg);
      toast.push(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  const resumeRecord = resumes.find((resume) => resume.id === resumeId);
  const resumeConfirmed = useMemo(() => {
    try {
      return JSON.parse(resumeRecord?.profileJson || "{}").confirmed === true;
    } catch {
      return false;
    }
  }, [resumeRecord]);

  const previewPersona = catalog?.personas.find((p) => p.id === preview?.roleId);
  const previewStyle = catalog?.styles.find((s) => s.id === preview?.style);
  const previewSubtitle = [
    roundNames[previewRound - 1],
    previewPersona?.name,
    previewStyle?.name,
  ]
    .filter(Boolean)
    .join(" · ");

  const previewState = auditionPlaying || previewSpeakerAnalyser
    ? "speaking"
    : previewMicAnalyser
      ? "listening"
      : "idle";

  return (
    <div className="max-w-[1240px] mx-auto space-y-8 pb-10">
      {/* 温暖教练风格顶栏 */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="coral">三轮沉浸面试间</Tag>
            <Tag tone="mint">3D 实时口型 / 声波光球双引擎</Tag>
          </div>
          <h1 className="text-[28px] sm:text-[34px] font-bold tracking-tight text-ink leading-tight">
            和面试官真正<span className="text-coral-500">聊起来</span>。
          </h1>
          <p className="text-[14.5px] text-ink-2 leading-relaxed">
            三位性格与考察视角各异的 AI 面试官，支持双向语音、语音转写与文字带朗读全模式联动。从你的真实经历出发，练稳每一次追问。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant={deviceReady ? "mint" : "soft"}
            icon={deviceReady ? <Check size={15} /> : <Headphones size={15} />}
            onClick={() => setDeviceCheckOpen(true)}
          >
            {deviceReady ? "设备自检已通过" : "面试前设备检测"}
          </Button>
        </div>
      </header>

      {error && (
        <div
          className="rounded-2xl bg-coral-50 border border-coral-200 px-4 py-3 text-[13.5px] text-coral-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* 主设置区 + 右侧双引擎舞台预览 */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_420px] gap-6 items-start">
        <form
          className="space-y-5 min-w-0"
          onSubmit={(event) => {
            event.preventDefault();
            void start();
          }}
        >
          {/* Step 01: 岗位与材料 */}
          <Card className="rounded-xl4 p-5 sm:p-6 bg-surface border border-line shadow-soft space-y-4">
            <div className="flex items-start gap-3">
              <span className="num w-8 h-8 rounded-2xl bg-coral-50 text-coral-700 grid place-items-center text-[13px] font-bold shrink-0">
                01
              </span>
              <div>
                <h2 className="text-[17px] font-bold text-ink">岗位与背景材料</h2>
                <p className="text-[13px] text-ink-2 mt-0.5">
                  简历可选；确认后的项目细节会成为一面与二面的针对性追问依据。
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="目标岗位与案例">
                <Select
                  value={scenario}
                  onChange={(event) => setScenario(event.target.value)}
                >
                  {data?.scenarios.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.role} · {item.title}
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

            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[210px]">
                <Field label="选择已上传简历" hint="选填">
                  <Select
                    value={resumeId}
                    onChange={(event) => chooseResume(event.target.value)}
                  >
                    <option value="">不在场前附带简历（口头介绍）</option>
                    {resumes.map((resume) => (
                      <option key={resume.id} value={resume.id}>
                        {resume.filename}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <label className="h-11 px-4 rounded-full border border-line bg-cream hover:border-coral-300 text-ink text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition">
                <Upload size={15} className="text-coral-500" />
                <span>{resumeBusy ? "解析中…" : "上传新简历"}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt"
                  hidden
                  disabled={resumeBusy}
                  onChange={(event) => void uploadResume(event.target.files?.[0])}
                />
              </label>

              {resumeId && !resumeConfirmed && (
                <Button
                  type="button"
                  size="sm"
                  variant="accent"
                  onClick={() => setResumeOpen(true)}
                >
                  核对并确认简历
                </Button>
              )}
              {resumeConfirmed && (
                <Tag tone="mint" className="h-9 px-3">
                  <Check size={12} /> 简历已核对确认
                </Tag>
              )}
            </div>

            {resumeOpen && resumeRecord && (
              <div className="rounded-2xl bg-cream/70 border border-line p-4 space-y-3">
                <Field label="可脱敏与修正的简历原文" hint={`${resumeText.length} 字`}>
                  <Textarea
                    rows={6}
                    maxLength={20000}
                    value={resumeText}
                    onChange={(event) => setResumeText(event.target.value)}
                  />
                </Field>
                <p className="text-[12px] text-ink-3">
                  建议隐去真实电话、邮箱等敏感隐私，只保留技术栈与项目经历。确认后即可供面试官提问。
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    loading={resumeBusy}
                    disabled={resumeText.trim().length < 20}
                    onClick={() => void confirmResume()}
                  >
                    确认使用这份简历
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setResumeOpen(false)}
                  >
                    收起
                  </Button>
                </div>
              </div>
            )}

            <details className="group rounded-2xl border border-line bg-cream/40 px-4 py-3">
              <summary className="cursor-pointer list-none flex items-center justify-between text-[13px] font-semibold text-ink-2 select-none">
                <span>补充岗位 JD 或关联已有深挖计划（可选）</span>
                <ChevronDown
                  size={15}
                  className="text-ink-3 transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="mt-3 space-y-3">
                <Field label="目标岗位 JD">
                  <Textarea
                    rows={3}
                    maxLength={6000}
                    value={jd}
                    onChange={(event) => setJd(event.target.value)}
                    placeholder="粘贴目标岗位职责与任职要求，面试官将结合 JD 考察匹配度…"
                  />
                </Field>
                <Field label="或关联简历深挖计划">
                  <Select
                    value={plan}
                    onChange={(event) => {
                      setPlan(event.target.value);
                      if (event.target.value) {
                        setResumeId("");
                        setResumeText("");
                      }
                    }}
                  >
                    <option value="">不关联深挖计划</option>
                    {data?.plans.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.target}
                      </option>
                    ))}
                  </Select>
                </Field>
                {(resumeId || resumeText.trim().length >= 20 || jd.trim().length >= 12) && (
                  <GapAnalysisCard
                    compact
                    resumeId={resumeId}
                    resumeText={resumeText}
                    jd={jd}
                    targetRole={
                      data?.scenarios.find((s) => s.id === scenario)?.role || level
                    }
                  />
                )}
              </div>
            </details>
          </Card>

          {/* Step 02: 安排面试官 */}
          <Card className="rounded-xl4 p-5 sm:p-6 bg-surface border border-line shadow-soft space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="num w-8 h-8 rounded-2xl bg-coral-50 text-coral-700 grid place-items-center text-[13px] font-bold shrink-0">
                  02
                </span>
                <div>
                  <h2 className="text-[17px] font-bold text-ink">安排你的面试官</h2>
                  <p className="text-[13px] text-ink-2 mt-0.5">
                    形象、职责、性格与声线均可自由组合，点击「试听声音」可驱动右侧舞台实时口型。
                  </p>
                </div>
              </div>
            </div>

            <Segmented
              ariaLabel="面试轮次"
              value={mode}
              onChange={setMode}
              options={[
                { value: "ALL", label: "三轮全流程" },
                { value: "FIRST", label: "一面" },
                { value: "SECOND", label: "二面" },
                { value: "THIRD", label: "三面" },
              ]}
            />

            {catalog ? (
              <div className="space-y-3.5">
                {visibleProfiles.map((profile) => (
                  <RoundInterviewerCard
                    key={profile.round}
                    value={profile}
                    onChange={changeProfile}
                    catalog={catalog}
                    voiceConfig={voiceConfig}
                    onPreview={() => setPreviewRound(profile.round)}
                    disabled={busy}
                    onSpeakerAnalyser={setPreviewSpeakerAnalyser}
                    onPlayingChange={setAuditionPlaying}
                  />
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-ink-3 py-4">正在加载面试官档案…</p>
            )}

            {voiceConfig && (
              <p className="text-[12.5px] text-ink-3 leading-relaxed">
                {voiceConfig.configured
                  ? `当前语音引擎：${voiceConfig.providerName}（支持 ${voiceConfig.voices.length} 款音色实时对话）。`
                  : "当前未配置云端实时语音密钥，进入面试间后仍可使用文字作答 + 浏览器语音朗读驱动口型。"}{" "}
                <Link
                  to="/settings"
                  className="font-semibold text-coral-600 hover:underline"
                >
                  前往模型与语音设置 ↗
                </Link>
              </p>
            )}
          </Card>

          {/* Step 03: 节奏与目标 */}
          <Card className="rounded-xl4 p-5 sm:p-6 bg-surface border border-line shadow-soft space-y-4">
            <div className="flex items-start gap-3">
              <span className="num w-8 h-8 rounded-2xl bg-coral-50 text-coral-700 grid place-items-center text-[13px] font-bold shrink-0">
                03
              </span>
              <div>
                <h2 className="text-[17px] font-bold text-ink">节奏与练习关注点</h2>
                <p className="text-[13px] text-ink-2 mt-0.5">
                  预计时长仅作温和参考，不会倒计时强制收卷，随时可暂停休息。
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="整场目标时长">
                <Select
                  value={minutes}
                  onChange={(event) => setMinutes(Number(event.target.value))}
                >
                  {[15, 30, 45].map((value) => (
                    <option key={value} value={value}>
                      {value} 分钟
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="本场特别想练稳什么">
                <Input
                  maxLength={500}
                  value={focus}
                  onChange={(event) => setFocus(event.target.value)}
                  placeholder="例如：被追问技术选型时说清数据依据"
                />
              </Field>
            </div>

            {error && (
              <div
                className="rounded-2xl bg-coral-50 border border-coral-200 px-4 py-2.5 text-[13px] text-coral-700"
                role="alert"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <Button
                variant="accent"
                size="lg"
                type="submit"
                loading={busy}
                disabled={!catalog || !data}
                iconRight={<ArrowRight size={17} />}
                className="flex-1"
              >
                {busy
                  ? "正在布置面试间…"
                  : mode === "ALL"
                    ? "开启三轮沉浸面试"
                    : `开启${roundNames[selectedRounds(mode)[0] - 1]}`}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                icon={<Headphones size={16} />}
                onClick={() => setDeviceCheckOpen(true)}
              >
                检测麦克风与镜头
              </Button>
            </div>
            <p className="text-[12px] text-ink-3">
              面试全程不录制原始音视频；摄像头仅作本机仪态自检，不上传、不参与评分。
            </p>
          </Card>
        </form>

        {/* 右侧：双引擎面试官实时预览舞台 */}
        <aside className="lg:sticky lg:top-6 space-y-4">
          <Card className="rounded-xl4 p-4 sm:p-5 bg-surface border border-line shadow-soft space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-coral-700 bg-coral-50 px-3 py-1 rounded-full">
                <Sparkles size={13} />
                {roundNames[previewRound - 1]} · 舞台实时预览
              </span>
              {visibleProfiles.length > 1 && (
                <div className="inline-flex items-center gap-1 p-0.5 rounded-full bg-cream-100">
                  {visibleProfiles.map((p) => (
                    <button
                      key={p.round}
                      type="button"
                      onClick={() => setPreviewRound(p.round)}
                      className={`h-7 px-2.5 rounded-full text-[11.5px] font-semibold transition ${
                        previewRound === p.round
                          ? "bg-surface text-ink shadow-soft"
                          : "text-ink-3 hover:text-ink"
                      }`}
                    >
                      {roundNames[p.round - 1]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="h-[360px]">
              {preview ? (
                <InterviewerAvatar
                  avatarId={preview.avatarId}
                  compact
                  showMotionToggle={false}
                  showStatusPill={false}
                  allowCustomUpload={false}
                  state={previewState}
                  speakerAnalyser={previewSpeakerAnalyser}
                  micAnalyser={previewMicAnalyser}
                  name={actor?.name || "林知"}
                  subtitle={previewSubtitle}
                  caption={
                    auditionPlaying
                      ? `${actor?.name || "面试官"}正在向你问好…`
                      : "可切换「声波光球 / 3D 形象 / 真人视频」预览效果"
                  }
                />
              ) : (
                <div className="h-full rounded-[24px] bg-cream/80 border border-line grid place-items-center text-[13px] text-ink-3">
                  正在准备面试官舞台…
                </div>
              )}
            </div>

            <div className="space-y-2 px-1">
              <div className="flex flex-wrap items-center gap-2">
                {previewPersona && <Tag tone="sky">{previewPersona.name}</Tag>}
                {previewStyle && <Tag tone="butter">{previewStyle.name}</Tag>}
              </div>
              <p className="text-[13px] text-ink-2 leading-relaxed">
                {previewPersona?.focus ||
                  "关注候选人真实参与度、问题拆解结构与复盘反思能力。"}
              </p>
            </div>

            <div className="rounded-2xl bg-cream/80 border border-line p-3.5 space-y-1">
              <span className="text-[11px] font-semibold text-coral-600 uppercase tracking-wider">
                面试结束后自动生成
              </span>
              <strong className="block text-[14px] font-semibold text-ink">
                六维能力雷达 · 逐题原句证据报告
              </strong>
              <p className="text-[12px] text-ink-2">
                支持加入 1/3/7 天复习清单、提炼经历素材与一键打印 PDF。
              </p>
            </div>

            <div className="flex items-center justify-between text-[12px] text-ink-3 px-1">
              <button
                type="button"
                onClick={() => setDeviceCheckOpen(true)}
                className="font-semibold text-mint-700 hover:underline inline-flex items-center gap-1"
              >
                <Headphones size={13} /> 面试前设备自检
              </button>
              <a
                className="font-medium text-ink-2 hover:text-coral-600 transition-colors"
                href="/avatars/credits.html"
                target="_blank"
                rel="noreferrer"
              >
                形象与模型许可说明 ↗
              </a>
            </div>
          </Card>
        </aside>
      </div>

      {/* 最近的沉浸面试记录 */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between px-1">
          <div>
            <Eyebrow>RECENT SESSIONS</Eyebrow>
            <h2 className="text-[19px] font-bold text-ink mt-0.5">最近的沉浸面试</h2>
          </div>
          <span className="num text-[13px] text-ink-3">{records.length} 场记录</span>
        </div>

        {records.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {records.slice(0, 8).map((record) => (
              <Link
                key={record.id}
                to={`/immersive/${record.id}`}
                className="group flex items-center gap-3.5 rounded-xl3 bg-surface border border-line p-4 shadow-soft hover:border-coral-300 transition"
              >
                <span className="w-10 h-10 rounded-2xl bg-coral-50 text-coral-600 grid place-items-center shrink-0 group-hover:bg-coral-500 group-hover:text-white transition">
                  <Mic size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <strong className="block text-[14.5px] font-semibold text-ink truncate">
                    {record.title}
                  </strong>
                  <small className="text-[12px] text-ink-3">
                    {formatDate(record.createdAt, true)} · {record.answers.length} 次回答
                  </small>
                </div>
                <Tag tone={record.status === "COMPLETED" ? "mint" : "coral"}>
                  {record.status === "COMPLETED" ? "查看六维报告" : "继续面试"}
                </Tag>
                <ArrowUpRight
                  size={15}
                  className="text-ink-3 group-hover:text-coral-600 shrink-0"
                />
              </Link>
            ))}
          </div>
        ) : (
          <Card className="rounded-xl3 p-6 text-center text-[13.5px] text-ink-3 bg-surface border border-line">
            你的第一场三轮沉浸面试，将从上方配置开始。
          </Card>
        )}
      </section>

      {/* 面试前设备检测弹窗 */}
      <DeviceCheckModal
        open={deviceCheckOpen}
        onClose={() => setDeviceCheckOpen(false)}
        onConfirm={() => {
          setDeviceReady(true);
          toast.push("麦克风与播放设备状态良好，随时可以开场。");
        }}
        voicePreview={
          voiceConfig?.configured && preview
            ? {
                voice: previewVoice,
                avatarId: preview.avatarId,
                style: preview.style,
                disabled: !previewVoice,
              }
            : undefined
        }
        onSpeakerAnalyser={setPreviewSpeakerAnalyser}
        onMicAnalyser={setPreviewMicAnalyser}
      />
    </div>
  );
}

export { ImmersiveRoomPage } from "./ImmersiveRoom";
