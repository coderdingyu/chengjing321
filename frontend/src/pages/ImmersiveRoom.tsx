import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AudioLines,
  Captions,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Code2,
  Coffee,
  FileText,
  Headphones,
  Keyboard,
  Lock,
  Mic,
  Moon,
  NotebookPen,
  PanelRight,
  PanelRightClose,
  Pause,
  Play,
  RotateCcw,
  SendHorizontal,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Target,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { api } from "../api";
import { BrandMark, Button, Card } from "../ui/core";
import { Modal, usePreferences, useToast } from "../ui/overlays";
import {
  DeviceCheckModal,
  InterviewerAvatar,
  useInterviewerSpeech,
  type InterviewerBehaviorCue,
} from "../avatar";
import { AvatarPicker, avatars, useAvatar } from "../coach/Avatar";
import {
  InterviewReportView,
  type CapabilityReport,
  type ReportAnswer,
} from "../coach/InterviewReport";
import { LivePanel, type ResumeLive, type StopLive } from "../coach/LivePanel";
import { RoomInterviewerSettings } from "../coach/RoomInterviewerSettings";
import { VoicePanel } from "../coach/VoicePanel";
import { WorkspaceScratchpad } from "../coach/WorkspaceScratchpad";
import {
  LocalAudioClipRecorder,
  type LocalAudioClip,
} from "../coach/localAudioRecorder";
import type { DeliveryTelemetry } from "../coach/deliveryTelemetry";
import {
  roundFocus,
  roundNames,
  type InterviewerProfile,
  type RoundConfig,
} from "../coach/interviewerProfiles";
import { usePageTitle } from "./shared";

type Message = {
  interviewerProfile?: InterviewerProfile;
  id: string;
  role: string;
  text: string;
  intent?: string;
  action?: string;
  cue?: InterviewerBehaviorCue;
  source?: string;
  interrupted?: boolean;
  classification?: string;
};

type Room = {
  roundConfigs?: RoundConfig[];
  interviewerProfile?: InterviewerProfile;
  hasRoundConfigs?: boolean;
  id: string;
  title: string;
  status: string;
  index: number;
  totalStages: number;
  minutes: number;
  elapsedSecondsNow: number;
  draft: string;
  pendingJob?: string;
  liveActive?: boolean;
  lastError?: string;
  question: { id: string; text: string; cue?: InterviewerBehaviorCue };
  interviewerCue?: InterviewerBehaviorCue;
  stage: {
    title: string;
    material: string;
    round?: number;
    persona?: string;
    sourceQuote?: string;
  };
  roundMode?: string;
  style?: string;
  priorWeaknesses?: {
    key: string;
    label: string;
    avgScore?: number;
    summary: string;
  }[];
  turns: Message[];
  answers: ReportAnswer[];
  createdAt: string;
  report: CapabilityReport;
};

type Job = { id: string; status: string; error?: string };

const post = <T,>(path: string, body: unknown = {}) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });

const formatClock = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

const INTENT_LABELS: Record<string, string> = {
  CLARIFY: "澄清问题",
  REPEAT: "请求重听",
  THINK: "思考片刻",
  HELP: "请求提示",
  PENDING: "复盘整理中",
};

const REVERSE_QA_PROMPTS = [
  "团队未来半年最核心的业务目标或技术瓶颈是什么？",
  "这个岗位入职前 90 天，您最看重我先交付哪项关键结果？",
  "团队目前的研发协作节奏、Code Review 与线上复盘机制是怎样的？",
  "如果我有幸加入，入职前您建议我重点补齐哪块业务或技术上下文？",
];

function recommendedStageSeconds(stageTitle?: string): number {
  const t = stageTitle || "";
  if (/自我介绍|破冰|开场/.test(t)) return 120;
  if (/案例|架构|场景|设计|决策/.test(t)) return 300;
  if (/简历|项目|深挖|技术|编码/.test(t)) return 240;
  if (/协作|冲突|复盘|反思|反问/.test(t)) return 180;
  return 210;
}

export function ImmersiveRoomPage() {
  const { id = "" } = useParams();
  usePageTitle("沉浸面试间");
  const { isDark, toggleTheme } = usePreferences();
  const toast = useToast();

  // 房间核心状态
  const [room, setRoom] = useState<Room>();
  const [fallbackAvatar, setFallbackAvatar] = useAvatar();
  const [voiceMode, setVoiceMode] = useState<"live" | "classic" | "text">("live");
  const [switchingMode, setSwitchingMode] = useState(false);
  const [liveActive, setLiveActive] = useState(false);
  const [liveCaption, setLiveCaption] = useState("");
  const [voiceState, setVoiceState] = useState("idle");

  // 作答与异步任务状态
  const [draft, setDraft] = useState("");
  const [intent, setIntent] = useState("AUTO");
  const [deliveryExempt, setDeliveryExempt] = useState(false);
  const [localReplayEnabled, setLocalReplayEnabled] = useState(false);
  const [localAudioClips, setLocalAudioClips] = useState<
    Record<string, LocalAudioClip[]>
  >({});
  const [activeMicStream, setActiveMicStream] = useState<MediaStream | null>(
    null,
  );
  const localRecorderRef = useRef(new LocalAudioClipRecorder());
  const localAudioUrlsRef = useRef<string[]>([]);
  const classicTelemetryRef = useRef<DeliveryTelemetry | null>(null);
  const [stageElapsed, setStageElapsed] = useState(0);
  const [automatic, setAutomatic] = useState(true);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [jobWaitSec, setJobWaitSec] = useState(0);
  const [lastFailedTurn, setLastFailedTurn] = useState<{
    text: string;
    intent: string;
  } | null>(null);
  const [saveState, setSaveState] = useState("");
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);

  // 舞台外设、抽屉与弹窗
  const [panelSpeakerAnalyser, setPanelSpeakerAnalyser] =
    useState<AnalyserNode | null>(null);
  const [panelMicAnalyser, setPanelMicAnalyser] =
    useState<AnalyserNode | null>(null);
  const [questionExpanded, setQuestionExpanded] = useState(true);
  const [sideOpen, setSideOpen] = useState(true);
  const [mobileSideOpen, setMobileSideOpen] = useState(false);
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [webRtcActive, setWebRtcActive] = useState(false);
  const [avatarSpeakNonce, setAvatarSpeakNonce] = useState(0);
  const [endModalKind, setEndModalKind] = useState<"next" | "end" | null>(null);

  // 本机镜像摄像头与本机笔记
  const [camera, setCamera] = useState(false);
  const [camError, setCamError] = useState("");
  const [notes, setNotes] = useState("");
  const [noteState, setNoteState] = useState("仅保存在本机");

  // 文字 / 经典追问朗读引擎
  const interviewerSpeech = useInterviewerSpeech({
    sessionId: id,
    browserTtsFallback: true,
  });

  // Refs
  const stopLive = useRef<StopLive>();
  const resumeLive = useRef<ResumeLive>();
  const modeLock = useRef(false);
  const activeRef = useRef(false);
  activeRef.current = liveActive;

  const roomRef = useRef(room);
  const draftRef = useRef(draft);
  const busyRef = useRef(false);
  const autoRef = useRef(automatic);
  const intentRef = useRef(intent);
  const mounted = useRef(true);
  const timer = useRef<number>();
  const countdownTick = useRef<number>();
  const noteTimer = useRef<number>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaRef = useRef<MediaStream>();
  const cameraGen = useRef(0);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);
  const lastAutoSpokenKeyRef = useRef<string>("");

  roomRef.current = room;
  draftRef.current = draft;
  autoRef.current = automatic;
  intentRef.current = intent;

  // 读取本机随手笔记
  useEffect(() => {
    if (!id) return;
    try {
      setNotes(localStorage.getItem(`chengjing.roomNotes.${id}`) || "");
    } catch {
      /* ignore */
    }
  }, [id]);

  function handleNotesChange(val: string) {
    setNotes(val);
    setNoteState("保存中…");
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => {
      try {
        localStorage.setItem(`chengjing.roomNotes.${id}`, val);
      } catch {
        /* ignore */
      }
      setNoteState("已保存在本机");
    }, 450);
  }

  function cancelAuto() {
    window.clearTimeout(timer.current);
    window.clearInterval(countdownTick.current);
    setCountdown(null);
  }

  function stopCamera() {
    cameraGen.current++;
    mediaRef.current?.getTracks().forEach((t) => t.stop());
    mediaRef.current = undefined;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamera(false);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(timer.current);
      window.clearInterval(countdownTick.current);
      window.clearTimeout(noteTimer.current);
      cameraGen.current++;
      mediaRef.current?.getTracks().forEach((t) => t.stop());
      localRecorderRef.current.abort();
      localAudioUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      localAudioUrlsRef.current = [];
    };
  }, []);

  function appendLocalClip(clip: LocalAudioClip | null) {
    if (!clip) return;
    if (!mounted.current) {
      URL.revokeObjectURL(clip.url);
      return;
    }
    localAudioUrlsRef.current.push(clip.url);
    setLocalAudioClips((prev) => ({
      ...prev,
      [clip.questionKey]: [...(prev[clip.questionKey] || []), clip],
    }));
  }

  // 本机内存录音回放（严格仅在用户勾选后启用，刷新页面即自动销毁，绝不上传）
  useEffect(() => {
    const qKey = room?.question?.text?.trim() || "";
    if (
      !localReplayEnabled ||
      !activeMicStream ||
      room?.status !== "ACTIVE" ||
      !qKey
    ) {
      if (localRecorderRef.current.active) {
        void localRecorderRef.current.flush().then(appendLocalClip);
      }
      return;
    }
    localRecorderRef.current.start(activeMicStream, qKey);
    return () => {
      if (localRecorderRef.current.active) {
        void localRecorderRef.current.flush().then(appendLocalClip);
      }
    };
  }, [
    localReplayEnabled,
    activeMicStream,
    room?.status,
    room?.question?.id,
    room?.question?.text,
  ]);

  async function refresh(initial = false) {
    const r = await api<Room>(`/immersive/${id}`);
    if (!mounted.current) return r;
    setRoom(r);
    if (initial) {
      setDraft(r.draft || "");
      draftRef.current = r.draft || "";
      if (r.draft) {
        setAutomatic(false);
        setSaveState("草稿已恢复");
      }
      setElapsed(r.elapsedSecondsNow);
    }
    return r;
  }

  useEffect(() => {
    lastAutoSpokenKeyRef.current = "";
    void refresh(true)
      .then((r) => {
        if (r.pendingJob) {
          busyRef.current = true;
          setBusy(true);
          void poll(r.pendingJob);
        }
      })
      .catch((e) => setError((e as Error).message));
  }, [id]);

  // 计时器推进
  useEffect(() => {
    if (!room) return;
    setElapsed(room.elapsedSecondsNow);
    if (room.status !== "ACTIVE") {
      cancelAuto();
      stopCamera();
      interviewerSpeech.stop();
      return;
    }
    const interval = window.setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => window.clearInterval(interval);
  }, [room?.status, room?.elapsedSecondsNow]);

  // 单题建议作答节奏计时
  useEffect(() => {
    setStageElapsed(0);
  }, [room?.index, room?.question?.id]);

  useEffect(() => {
    if (room?.status !== "ACTIVE") return;
    const iv = window.setInterval(() => setStageElapsed((v) => v + 1), 1000);
    return () => window.clearInterval(iv);
  }, [room?.status, room?.index, room?.question?.id]);

  // P1 等待接话秒数计时（驱动多阶段思考反馈）
  useEffect(() => {
    if (!busy) {
      setJobWaitSec(0);
      return;
    }
    const t0 = Date.now();
    const iv = window.setInterval(() => {
      setJobWaitSec(Math.floor((Date.now() - t0) / 1000));
    }, 500);
    return () => window.clearInterval(iv);
  }, [busy]);

  // 自动滚动字幕流到底部
  useEffect(() => {
    const node = transcriptRef.current;
    if (node) {
      node.scrollTop = node.scrollHeight;
    }
  }, [room?.turns.length, busy, liveCaption]);

  // 后台评分轮询
  const hasPendingGrades =
    room?.answers.some((a) => a.gradeStatus === "QUEUED") ||
    room?.turns.some((t) => t.classification === "QUEUED");
  useEffect(() => {
    if (!hasPendingGrades) return;
    const interval = window.setInterval(() => {
      if (!busyRef.current) {
        void refresh().catch((e) => setError((e as Error).message));
      }
    }, 5000);
    return () => window.clearInterval(interval);
  }, [hasPendingGrades, id]);

  // 草稿自动保存
  useEffect(() => {
    if (!room || !dirty.current || busy || liveActive || room.status !== "ACTIVE") {
      return;
    }
    setSaveState("正在保存…");
    const q = room.question.id;
    const value = draft;
    const t = window.setTimeout(() => {
      api(`/immersive/${id}/draft`, {
        method: "PUT",
        body: JSON.stringify({ questionId: q, text: value }),
      })
        .then(() => {
          if (draftRef.current === value) {
            dirty.current = false;
            setSaveState("草稿已保存");
          }
        })
        .catch(() => setSaveState("草稿暂存本页"));
    }, 750);
    return () => window.clearTimeout(t);
  }, [draft, busy, liveActive, room?.question.id, room?.status, id]);

  // P0：文字模式自动朗读面试官提问/追问 + 经典语音模式下自动朗读面试官追问（与 3D 口型/光球联动）
  const latestInterviewerTurn = useMemo(() => {
    if (!room?.turns?.length) return null;
    for (let i = room.turns.length - 1; i >= 0; i--) {
      if (room.turns[i].role !== "candidate" && room.turns[i].text.trim()) {
        return room.turns[i];
      }
    }
    return null;
  }, [room?.turns]);

  useEffect(() => {
    if (!room || room.status !== "ACTIVE" || busy || liveActive) return;
    if (webRtcActive) {
      interviewerSpeech.stop();
      return;
    }
    if (!interviewerSpeech.enabled) return;

    if (voiceMode === "text") {
      const key = latestInterviewerTurn
        ? `turn:${latestInterviewerTurn.id}`
        : `q:${room.question.id}`;
      if (key === lastAutoSpokenKeyRef.current) return;
      lastAutoSpokenKeyRef.current = key;
      void interviewerSpeech.speak(
        latestInterviewerTurn
          ? {
              messageId: latestInterviewerTurn.id,
              fallbackText: latestInterviewerTurn.text,
            }
          : { fallbackText: room.question.text },
      );
    } else if (voiceMode === "classic" && latestInterviewerTurn) {
      // VoicePanel 在 questionId 变化时已播报主问题；此处专门接管同一题下的面试官追问消息
      const isFollowup =
        latestInterviewerTurn.text.trim() !== room.question.text.trim();
      const key = `turn:${latestInterviewerTurn.id}`;
      if (isFollowup && key !== lastAutoSpokenKeyRef.current) {
        lastAutoSpokenKeyRef.current = key;
        void interviewerSpeech.speak({
          messageId: latestInterviewerTurn.id,
          fallbackText: latestInterviewerTurn.text,
        });
      }
    }
  }, [
    voiceMode,
    room?.status,
    room?.question.id,
    latestInterviewerTurn?.id,
    interviewerSpeech.enabled,
    webRtcActive,
    busy,
    liveActive,
  ]);

  async function poll(jobId: string) {
    try {
      while (mounted.current) {
        const j = await api<Job>(`/immersive/jobs/${jobId}`);
        if (j.status === "COMPLETED" || j.status === "FAILED") {
          const r = await refresh();
          if (!mounted.current) return;
          if (j.status === "FAILED") {
            setError(j.error || "面试官接话超时，你的回答已完整保留，可一键重试");
            setAutomatic(false);
            setDraft(r.draft || draftRef.current);
          } else {
            setLastFailedTurn(null);
            setDraft("");
            draftRef.current = "";
            dirty.current = false;
            setSaveState("");
          }
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 900));
      }
    } catch (e) {
      if (mounted.current) {
        setError(`${(e as Error).message}。点击重试或刷新页面可恢复任务。`);
      }
    } finally {
      if (mounted.current) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }

  async function send(text = draftRef.current, mode = intentRef.current) {
    const current = roomRef.current;
    const clean = text.trim();
    if (
      !current ||
      current.status !== "ACTIVE" ||
      busyRef.current ||
      activeRef.current ||
      !clean
    ) {
      return;
    }
    interviewerSpeech.stop();
    cancelAuto();
    busyRef.current = true;
    setBusy(true);
    setError("");
    setLastFailedTurn({ text: clean, intent: mode });
    try {
      const telemetryPayload = classicTelemetryRef.current;
      classicTelemetryRef.current = null;
      const j = await post<Job>(`/immersive/${id}/turns`, {
        questionId: current.question.id,
        text: clean,
        intent: mode,
        requestId: crypto.randomUUID(),
        ...(telemetryPayload ? { deliveryTelemetry: telemetryPayload } : {}),
        ...(deliveryExempt ? { deliveryExempt: true } : {}),
      });
      await poll(j.id);
    } catch (e) {
      setError((e as Error).message);
      setAutomatic(false);
      busyRef.current = false;
      setBusy(false);
    }
  }

  function heard(text: string) {
    if (busyRef.current || roomRef.current?.status !== "ACTIVE" || activeRef.current) {
      return;
    }
    const combined = [draftRef.current.trim(), text.trim()]
      .filter(Boolean)
      .join("\n")
      .slice(0, 8000);
    draftRef.current = combined;
    dirty.current = true;
    setDraft(combined);
    cancelAuto();
    if (autoRef.current) {
      setCountdown(3);
      countdownTick.current = window.setInterval(
        () => setCountdown((n) => (n == null ? null : Math.max(0, n - 1))),
        1000,
      );
      timer.current = window.setTimeout(() => {
        void send(draftRef.current);
      }, 3200);
    }
  }

  async function control(action: "pause" | "resume" | "end" | "next") {
    const resumeLiveAfterNext = action === "next" && activeRef.current;
    if (localRecorderRef.current.active) {
      const clip = await localRecorderRef.current.flush();
      appendLocalClip(clip);
    }
    interviewerSpeech.stop();
    await stopLive.current?.();
    cancelAuto();
    setError("");
    setEndModalKind(null);
    try {
      if (dirty.current && roomRef.current?.status === "ACTIVE") {
        await api(`/immersive/${id}/draft`, {
          method: "PUT",
          body: JSON.stringify({
            questionId: roomRef.current.question.id,
            text: draftRef.current,
          }),
        });
        dirty.current = false;
        setSaveState("草稿已保存");
      }
      const r = await post<Room>(`/immersive/${id}/${action}`);
      setRoom(r);
      if (action === "next") {
        setDraft("");
        draftRef.current = "";
        dirty.current = false;
        setLastFailedTurn(null);
        if (resumeLiveAfterNext && r.status === "ACTIVE") {
          await resumeLive.current?.(r.interviewerProfile, r.stage.round);
        }
      }
      if (action === "pause") {
        toast.push("面试已暂停，计时已停止，可随时调整状态再继续。");
      } else if (action === "resume") {
        toast.push("欢迎回来，继续刚才的对话。");
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggleCamera() {
    if (camera) {
      stopCamera();
      return;
    }
    setCamError("");
    const gen = ++cameraGen.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      if (
        !mounted.current ||
        gen !== cameraGen.current ||
        roomRef.current?.status !== "ACTIVE"
      ) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaRef.current = stream;
      setCamera(true);
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      setCamError("未获得摄像头权限，不影响语音或文字面试");
      toast.push("未能开启本机摄像头预览，你仍可正常继续面试。", "info");
    }
  }

  useEffect(() => {
    if (camera && videoRef.current && mediaRef.current) {
      videoRef.current.srcObject = mediaRef.current;
    }
  }, [camera]);

  async function changeMode(next: "live" | "classic" | "text") {
    if (next === voiceMode || modeLock.current) return;
    modeLock.current = true;
    setSwitchingMode(true);
    try {
      interviewerSpeech.stop();
      await stopLive.current?.();
      setPanelSpeakerAnalyser(null);
      setPanelMicAnalyser(null);
      cancelAuto();
      setVoiceMode(next);
      setVoiceState("idle");
    } catch {
      setError("正在释放语音通道，请稍后再试。");
    } finally {
      modeLock.current = false;
      setSwitchingMode(false);
    }
  }

  async function saveInterviewer(config: RoundConfig) {
    const updated = await api<Room>(
      `/immersive/${id}/rounds/${config.round}/interviewer`,
      {
        method: "PUT",
        body: JSON.stringify(config),
      },
    );
    setRoom(updated);
    toast.push(`已更新${roundNames[config.round - 1]}面试官配置。`);
  }

  function handleScratchpadInsert(formatted: string) {
    const combined = [draftRef.current.trim(), formatted.trim()]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 8000);
    cancelAuto();
    setAutomatic(false);
    draftRef.current = combined;
    dirty.current = true;
    setDraft(combined);
    if (voiceMode === "live") {
      void changeMode("text");
    }
    toast.push("已附入回答草稿，可补充思路说明后发送。");
  }

  if (!room) {
    return (
      <div className="max-w-[960px] mx-auto px-4 py-12">
        <Card className="rounded-xl4 p-8 text-center bg-surface border border-line shadow-soft">
          <p className="text-[15px] text-ink-2">
            {error || "正在为你布置沉浸面试间…"}
          </p>
          {error && (
            <div className="mt-4">
              <Link to="/immersive" className="os-btn os-btn--outline">
                返回沉浸面试大厅
              </Link>
            </div>
          )}
        </Card>
      </div>
    );
  }

  const done = room.status === "COMPLETED";
  const paused = room.status === "PAUSED";
  const isReverseQaStage =
    room.stage.title.includes("反问") ||
    room.question.text.includes("什么问题想问");
  const currentAvatar = room.hasRoundConfigs
    ? room.interviewerProfile?.avatarId || fallbackAvatar
    : fallbackAvatar;
  const actorMeta = avatars.find((a) => a.id === currentAvatar) || avatars[0];
  const nextRoundAvatar = room.roundConfigs?.find(
    (p) => p.round > (room.stage.round || 0),
  )?.avatarId;

  const currentRoundLabel = room.stage.round
    ? roundNames[room.stage.round - 1] || `第 ${room.stage.round} 轮`
    : room.stage.title;
  const interviewerName =
    room.interviewerProfile?.avatarName || actorMeta.name || "AI 面试官";
  const interviewerSubtitle = [
    currentRoundLabel,
    room.interviewerProfile?.roleName || room.stage.persona,
    room.interviewerProfile?.styleName,
  ]
    .filter(Boolean)
    .join(" · ");

  // 综合推导四态神态与口型状态
  const effectiveAvatarState = busy
    ? "thinking"
    : paused || done
      ? "idle"
      : interviewerSpeech.speaking
        ? "speaking"
        : voiceMode === "text"
          ? draft.trim()
            ? "listening"
            : "idle"
          : voiceState === "answering"
            ? "listening"
            : voiceState;

  const gentleStageCaption = paused
    ? "面试已暂停，喝口水整理一下思路吧"
    : busy
      ? `${interviewerName}正在消化你的回答…`
      : effectiveAvatarState === "speaking"
        ? liveCaption || `${interviewerName}正在提问，先听完完整问题`
        : effectiveAvatarState === "listening"
          ? "在认真听你说 · 先给结论，再展开关键细节与数据"
          : "准备好了就可以随时开口，想问清楚约束也没问题";

  const totalTargetSec = Math.max(60, room.minutes * 60);
  const stageBudgetSec = recommendedStageSeconds(room.stage.title);
  const stagePct = Math.min(100, Math.round((stageElapsed / stageBudgetSec) * 100));
  const stageOverBudget = stageElapsed > stageBudgetSec;
  const ringCircumference = 69.115;
  const ringDashOffset =
    ringCircumference * (1 - Math.min(1, elapsed / totalTargetSec));

  const thinkingStageIndex = jobWaitSec < 3 ? 0 : jobWaitSec < 7 ? 1 : 2;
  const thinkingStages = [
    "正在理解你的回答要点与关键动作",
    "正在核对简历经历细节与本轮考察维度",
    "正在组织针对性追问（评分在后台异步整理）",
  ];

  /* ================= 已完成：展示六维证据报告 + 完整对话回看 ================= */
  if (done) {
    const hasFailedGrades =
      room.answers.some((a) => a.gradeStatus === "FAILED") ||
      room.turns.some((t) => t.classification === "FAILED");

    return (
      <div className="min-h-screen bg-cream text-ink pb-14">
        <header className="sticky top-0 z-30 h-16 bg-cream/90 backdrop-blur border-b border-line px-4 sm:px-6 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/immersive"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-surface border border-line text-[13px] font-medium text-ink-2 hover:text-ink transition"
            >
              <ChevronLeft size={16} />
              <span>返回面试大厅</span>
            </Link>
            <span className="text-[14px] font-semibold text-ink truncate hidden sm:inline">
              {room.title} · 复盘报告
            </span>
          </div>

          <div className="flex items-center gap-2">
            {hasFailedGrades && (
              <Button
                size="sm"
                variant="accent"
                icon={<RotateCcw size={14} />}
                onClick={() =>
                  void post<Room>(`/immersive/${id}/review-retry`)
                    .then((updated) => {
                      setRoom(updated);
                      toast.push("已重新触发未完成回答的评价任务。");
                    })
                    .catch((e) => setError((e as Error).message))
                }
              >
                重试未完成的评价
              </Button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              className="w-9 h-9 rounded-full bg-surface border border-line grid place-items-center text-ink-2 hover:text-ink transition"
              aria-label={isDark ? "切换温暖浅色" : "切换温暖夜色"}
              title={isDark ? "切换温暖浅色" : "切换温暖夜色"}
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        <InterviewReportView
          id={id}
          title={room.title}
          report={room.report}
          answers={room.answers}
          localAudioClips={localAudioClips}
        />

        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 mt-4 print:hidden">
          <details className="group rounded-xl3 bg-surface border border-line shadow-soft overflow-hidden">
            <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between text-[14.5px] font-semibold text-ink select-none">
              <span className="inline-flex items-center gap-2">
                <Captions size={17} className="text-coral-500" />
                回看本场完整对话记录
              </span>
              <span className="text-[12.5px] text-ink-3 inline-flex items-center gap-1">
                {room.turns.length} 条发言
                <ChevronDown
                  size={15}
                  className="transition-transform group-open:rotate-180"
                />
              </span>
            </summary>
            <div className="px-5 pb-5 pt-2 border-t border-line space-y-3 max-h-[480px] overflow-y-auto">
              {room.turns.map((t) => {
                const isMe = t.role === "candidate";
                return (
                  <div
                    key={t.id}
                    className={`flex ${isMe ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[13.5px] leading-relaxed ${
                        isMe
                          ? "bg-coral-50 text-ink"
                          : "bg-cream border border-line text-ink"
                      }`}
                    >
                      <div className="text-[11.5px] text-ink-3 mb-1 font-medium">
                        {isMe
                          ? "你"
                          : t.interviewerProfile?.avatarName || interviewerName}
                        {t.intent && t.intent !== "ANSWER"
                          ? ` · ${INTENT_LABELS[t.intent] || t.intent}`
                          : ""}
                      </div>
                      <p className="whitespace-pre-wrap">{t.text}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
        </div>
      </div>
    );
  }

  /* ================= 进行中 / 暂停态：旗舰三栏舞台面试间 ================= */
  const assistantContent = (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-5 h-14 border-b border-line shrink-0">
        <h2 className="text-[15px] font-semibold text-ink">本轮助手</h2>
        <span className="text-[11px] text-ink-3 inline-flex items-center gap-1">
          <Lock size={11} /> 面试官不可见
        </span>
        <button
          type="button"
          onClick={() => {
            setSideOpen(false);
            setMobileSideOpen(false);
          }}
          className="ml-auto w-8 h-8 rounded-full grid place-items-center text-ink-2 hover:bg-cream-100 transition"
          aria-label="收起侧栏"
        >
          <PanelRightClose size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* 本轮考察要点 */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-ink flex items-center gap-1.5">
              <Target size={15} className="text-coral-500" />
              本轮考察视角
            </h3>
            <span className="text-[11px] font-semibold text-coral-700 bg-coral-50 px-2 py-0.5 rounded-full">
              {currentRoundLabel}
            </span>
          </div>
          <p className="text-[12.5px] text-ink-2 leading-relaxed rounded-2xl bg-cream/70 border border-line p-3">
            {room.interviewerProfile?.focus ||
              roundFocus[(room.stage.round || 1) - 1] ||
              "关注问题背景拆解、个人核心贡献与方案取舍依据。"}
          </p>
          <ul className="space-y-2 text-[12.5px] text-ink-2">
            {[
              "先用一句话给出核心结论，再展开排查/推进过程",
              "区分「团队做的」与「我本人主导的关键动作」",
              "主动说明备选方案取舍与可量化的上线结果",
            ].map((tip) => (
              <li key={tip} className="flex items-start gap-2">
                <span className="mt-1 w-4 h-4 rounded-full bg-mint-50 text-mint-700 grid place-items-center text-[10px] font-bold shrink-0">
                  ✓
                </span>
                <span className="leading-snug">{tip}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* 跨场次长期弱项定向核验 */}
        {room.priorWeaknesses && room.priorWeaknesses.length > 0 && (
          <section className="rounded-2xl border border-coral-200 bg-coral-50/45 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12.5px] font-semibold text-coral-800">
                跨场次弱项重点核验
              </h3>
              <span className="text-[11px] font-semibold text-coral-700 bg-surface px-2 py-0.5 rounded-full border border-coral-200">
                长期记忆
              </span>
            </div>
            <ul className="space-y-1.5 text-[12px] text-ink-2 leading-snug">
              {room.priorWeaknesses.map((w) => (
                <li key={w.key} className="rounded-xl bg-surface/85 border border-line/70 px-2.5 py-2">
                  <strong className="text-ink">{w.label}：</strong>
                  {w.summary}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* 简历依据 / 案例资料引用 */}
        {(room.stage.sourceQuote || room.stage.material) && (
          <section className="space-y-2">
            <h3 className="text-[13px] font-semibold text-ink flex items-center gap-1.5">
              <FileText size={15} className="text-sky-500" />
              本题背景与简历摘录
            </h3>
            {room.stage.sourceQuote && (
              <div className="rounded-2xl border border-line bg-sky-50/40 p-3 text-[12px] text-ink-2 leading-relaxed">
                <div className="text-[11px] font-semibold text-sky-700 mb-1">
                  简历对应原句
                </div>
                “{room.stage.sourceQuote}”
              </div>
            )}
            {room.stage.material && (
              <div className="rounded-2xl border border-line bg-cream/60 p-3 text-[12px] text-ink-2 leading-relaxed">
                <div className="text-[11px] font-semibold text-ink-3 mb-1">
                  情境补充资料
                </div>
                {room.stage.material}
              </div>
            )}
          </section>
        )}

        {/* 本机随手笔记 */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-ink flex items-center gap-1.5">
              <NotebookPen size={15} className="text-butter-500" />
              我的随手笔记
            </h3>
            <span className="text-[11px] text-ink-3">{noteState}</span>
          </div>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => handleNotesChange(e.target.value)}
            placeholder="记下待会儿想补充的关键词，例如：监控指标、灰度回滚预案…"
            className="w-full rounded-2xl border border-line bg-butter-50/35 px-3.5 py-2.5 text-[13px] text-ink leading-relaxed placeholder:text-ink-3 outline-none focus:bg-surface focus:border-butter-400 transition resize-none"
          />
        </section>

        {/* 临场语气心理分设置 */}
        <section className="rounded-2xl border border-line bg-cream/50 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-ink">语气流畅度心理校准</span>
            <span className="text-[11px] font-medium text-coral-600">
              {deliveryExempt ? "无障碍豁免" : "实时监测中"}
            </span>
          </div>
          <label className="flex items-start gap-2 text-[12px] text-ink-2 leading-snug cursor-pointer">
            <input
              type="checkbox"
              checked={deliveryExempt}
              onChange={(e) => setDeliveryExempt(e.target.checked)}
              className="mt-0.5 accent-coral-500"
            />
            <span>开启无障碍表达豁免（仅评内容硬实力，不对口吃/停顿做心理扣分）</span>
          </label>
          <label className="flex items-start gap-2 text-[12px] text-ink-2 leading-snug cursor-pointer pt-1 border-t border-line/70">
            <input
              type="checkbox"
              checked={localReplayEnabled}
              onChange={(e) => setLocalReplayEnabled(e.target.checked)}
              className="mt-0.5 accent-coral-500"
            />
            <span>
              开启本机原声复盘回放（仅暂存于当前浏览器内存，刷新即自动销毁，绝不上传服务器）
            </span>
          </label>
        </section>

        {/* 面试官设置快捷入口 */}
        {room.hasRoundConfigs && (
          <section className="pt-1">
            <button
              type="button"
              onClick={async () => {
                if (!paused) {
                  await control("pause");
                }
                setSettingsModalOpen(true);
              }}
              className="w-full h-10 px-4 rounded-full border border-line bg-cream hover:border-coral-300 text-[12.5px] font-semibold text-ink-2 hover:text-ink inline-flex items-center justify-center gap-2 transition"
            >
              <SlidersHorizontal size={14} />
              <span>
                {paused
                  ? "调整本轮及后续面试官"
                  : "暂停并调整面试官 / 音色"}
              </span>
            </button>
          </section>
        )}
      </div>

      <div className="px-5 py-2.5 border-t border-line flex items-center justify-between text-[11.5px] text-ink-3 shrink-0">
        <span className="inline-flex items-center gap-1">
          <Lock size={11} /> 笔记与画面仅存本机
        </span>
        <a
          href="/avatars/credits.html"
          target="_blank"
          rel="noreferrer"
          className="hover:text-coral-600 transition-colors"
        >
          形象说明 ↗
        </a>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cream text-ink flex flex-col overflow-x-clip">
      {/* ================= Top Sticky Header ================= */}
      <header className="sticky top-0 z-30 h-16 lg:h-[70px] bg-cream/88 backdrop-blur border-b border-line">
        <div className="h-full px-3 sm:px-5 flex items-center gap-2 sm:gap-3">
          <Link
            to="/immersive"
            className="flex items-center gap-1.5 h-10 pl-1.5 pr-2.5 rounded-full hover:bg-surface transition shrink-0"
            aria-label="返回面试大厅"
            title="返回面试大厅"
          >
            <ChevronLeft size={19} className="text-ink-2" />
            <BrandMark size={30} />
          </Link>

          <div className="min-w-0 leading-tight">
            <div className="text-[14px] sm:text-[15px] font-semibold text-ink truncate">
              {room.title}
            </div>
            <div className="text-[12px] text-ink-3 truncate">
              {room.stage.title} · 第{" "}
              <span className="num">
                {Math.min(room.index + 1, room.totalStages)}
              </span>
              /{room.totalStages} 环节
            </div>
          </div>

          {/* 桌面端三轮进度胶囊 */}
          {room.report.rounds && room.report.rounds.length > 0 && (
            <ol
              className="hidden lg:flex items-center gap-1 mx-auto p-1 rounded-full bg-surface border border-line shadow-soft"
              aria-label="三轮面试进度"
            >
              {room.report.rounds.map((r, idx) => {
                const isDone = r.status === "COMPLETED";
                const isCurrent = room.stage.round === r.round;
                return (
                  <li key={r.round} className="flex items-center gap-1">
                    {idx > 0 && (
                      <span className="w-2.5 h-px bg-line-strong" aria-hidden="true" />
                    )}
                    <span
                      aria-current={isCurrent ? "step" : undefined}
                      className={`flex items-center gap-1.5 h-8 pl-1.5 pr-3 rounded-full text-[12.5px] transition ${
                        isCurrent
                          ? "bg-coral-50 text-coral-700 font-semibold"
                          : isDone
                            ? "text-ink-2"
                            : "text-ink-3"
                      }`}
                    >
                      <span
                        className={`num w-5 h-5 rounded-full grid place-items-center text-[11px] shrink-0 ${
                          isDone
                            ? "bg-mint-500 text-white"
                            : isCurrent
                              ? "bg-coral-500 text-white"
                              : "border border-ink-4 text-ink-3"
                        }`}
                      >
                        {isDone ? <Check size={11} strokeWidth={3} /> : r.round}
                      </span>
                      <span>{r.label}</span>
                      <span className="hidden xl:inline text-[11.5px] opacity-80">
                        {r.interviewer.name}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          {/* 右侧计时器、连接胶囊与控制键 */}
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              className="flex items-center gap-2 h-10 pl-1.5 pr-3 rounded-full bg-surface border border-line"
              title="已用时长 / 预计目标时长"
            >
              <svg viewBox="0 0 28 28" className="w-7 h-7 -rotate-90" aria-hidden="true">
                <circle
                  cx="14"
                  cy="14"
                  r="11"
                  fill="none"
                  stroke="var(--line)"
                  strokeWidth="3"
                />
                <circle
                  cx="14"
                  cy="14"
                  r="11"
                  fill="none"
                  stroke="var(--coral)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset.toFixed(2)}
                />
              </svg>
              <span className="num text-[13.5px] font-semibold text-ink">
                {formatClock(elapsed)}
              </span>
              <span className="num text-[12px] text-ink-3 hidden sm:inline">
                / {room.minutes}:00
              </span>
            </div>

            <div className="hidden xl:flex items-center gap-1.5 h-10 px-3 rounded-full bg-mint-50 text-mint-700 text-[12px] font-medium">
              <span className="w-2 h-2 rounded-full bg-mint-500" />
              <span>
                {liveActive
                  ? "实时语音已连接"
                  : voiceMode === "classic"
                    ? "语音转写模式"
                    : "文字对话模式"}
              </span>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="w-10 h-10 rounded-full bg-surface border border-line grid place-items-center text-ink-2 hover:text-ink transition"
              aria-label={isDark ? "切换到温暖浅色" : "切换到温暖夜色"}
              title={isDark ? "切换到温暖浅色" : "切换到温暖夜色"}
            >
              {isDark ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <button
              type="button"
              onClick={() => setDeviceModalOpen(true)}
              className="hidden sm:grid w-10 h-10 rounded-full bg-surface border border-line place-items-center text-ink-2 hover:text-ink transition"
              aria-label="设备检测"
              title="麦克风、扬声器与本机镜头检测"
            >
              <Headphones size={17} />
            </button>
          </div>
        </div>
      </header>

      {/* 移动端紧凑三轮进度条 (< lg) */}
      {room.report.rounds && room.report.rounds.length > 0 && (
        <div className="lg:hidden px-3 sm:px-5 pt-2.5">
          <ol
            className="flex items-center gap-1 p-1 rounded-full bg-surface border border-line overflow-x-auto"
            aria-label="面试轮次"
          >
            {room.report.rounds.map((r) => {
              const isDone = r.status === "COMPLETED";
              const isCurrent = room.stage.round === r.round;
              return (
                <li
                  key={r.round}
                  className={`flex-1 flex items-center justify-center gap-1 h-8 px-2.5 rounded-full text-[12px] whitespace-nowrap ${
                    isCurrent
                      ? "bg-coral-50 text-coral-700 font-semibold"
                      : "text-ink-2"
                  }`}
                >
                  <span
                    className={`num w-4 h-4 rounded-full grid place-items-center text-[10px] shrink-0 ${
                      isDone
                        ? "bg-mint-500 text-white"
                        : isCurrent
                          ? "bg-coral-500 text-white"
                          : "border border-ink-4 text-ink-3"
                    }`}
                  >
                    {isDone ? "✓" : r.round}
                  </span>
                  <span>
                    {r.label}
                    {isCurrent ? "·进行中" : ""}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* 全局错误或到时提醒 */}
      {error && (
        <div className="px-3 sm:px-5 pt-3">
          <div
            className="rounded-2xl bg-coral-50 border border-coral-200 px-4 py-2.5 text-[13px] text-coral-700 flex flex-wrap items-center justify-between gap-2"
            role="alert"
          >
            <span>{error}</span>
            {lastFailedTurn && !busy && (
              <Button
                size="sm"
                variant="accent"
                icon={<RotateCcw size={13} />}
                onClick={() =>
                  void send(lastFailedTurn.text, lastFailedTurn.intent)
                }
              >
                一键重试发送
              </Button>
            )}
          </div>
        </div>
      )}

      {elapsed >= room.minutes * 60 && (
        <div className="px-3 sm:px-5 pt-2">
          <p className="rounded-2xl bg-butter-50 border border-butter-200 px-4 py-2 text-[12.5px] text-butter-700">
            已达到预计练习时长，你可以从容答完当前讨论，也可以随时点击底部「结束复盘」。
          </p>
        </div>
      )}

      {/* ================= 三栏核心舞台工作区 ================= */}
      <main
        className={`flex-1 grid gap-4 lg:gap-5 px-3 sm:px-5 pt-3 sm:pt-4 pb-[104px] min-h-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] ${
          sideOpen
            ? "xl:grid-cols-[minmax(0,1fr)_410px_300px]"
            : "xl:grid-cols-[minmax(0,1fr)_430px]"
        }`}
      >
        {/* 左栏：双引擎面试官舞台 + 可折叠当前题目卡 */}
        <section className="flex flex-col gap-4 min-h-0 min-w-0">
          <div className="relative flex-1 min-h-[340px] sm:min-h-[390px]">
            <InterviewerAvatar
              avatarId={currentAvatar}
              nextAvatarId={nextRoundAvatar}
              state={effectiveAvatarState}
              paused={paused}
              interviewerStyle={room.interviewerProfile?.style || room.style}
              cue={room.interviewerCue || room.question.cue}
              spokenText={liveCaption || latestInterviewerTurn?.text || room.question.text}
              onWebRtcActive={setWebRtcActive}
              speakNonce={avatarSpeakNonce}
              speakerAnalyser={panelSpeakerAnalyser || interviewerSpeech.analyser}
              micAnalyser={panelMicAnalyser}
              simulatedSpeaking={
                interviewerSpeech.speaking &&
                interviewerSpeech.simulated &&
                !panelSpeakerAnalyser
              }
              name={interviewerName}
              subtitle={interviewerSubtitle}
              caption={gentleStageCaption}
              className="h-full"
            />

            {/* 无分轮配置时的快捷换人入口 */}
            {!room.hasRoundConfigs && !liveActive && !paused && (
              <details className="absolute bottom-14 left-3 z-10">
                <summary className="cursor-pointer list-none h-8 px-3 rounded-full bg-surface/85 backdrop-blur border border-line text-[12px] font-medium text-ink-2 hover:text-ink inline-flex items-center gap-1 shadow-soft">
                  <span>切换面试官</span>
                  <ChevronDown size={13} />
                </summary>
                <div className="mt-1.5 w-[310px] max-w-[88vw] rounded-2xl bg-surface p-2.5 border border-line shadow-lift">
                  <AvatarPicker value={fallbackAvatar} onChange={setFallbackAvatar} />
                </div>
              </details>
            )}

            {/* 暂停态温暖毛玻璃遮罩（呼应 c-warm/room.html #pausedOverlay） */}
            {paused && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-cream/65 backdrop-blur-[3px] rounded-[28px] p-4">
                <div className="text-center px-6 py-5 rounded-xl3 bg-surface/95 border border-line shadow-lift max-w-[320px] space-y-3">
                  <div className="mx-auto w-11 h-11 rounded-2xl bg-butter-50 text-butter-700 grid place-items-center">
                    <Coffee size={20} />
                  </div>
                  <div>
                    <p className="text-[16px] font-bold text-ink">面试已暂停</p>
                    <p className="mt-1 text-[13px] text-ink-2 leading-relaxed">
                      深呼吸，喝口水。计时已停止，准备好了随时继续。
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 pt-1">
                    <Button
                      variant="accent"
                      icon={<Play size={15} />}
                      onClick={() => void control("resume")}
                    >
                      继续面试
                    </Button>
                    {room.hasRoundConfigs && room.roundConfigs && (
                      <Button
                        variant="outline"
                        size="sm"
                        icon={<SlidersHorizontal size={14} />}
                        onClick={() => setSettingsModalOpen(true)}
                      >
                        调整本轮及后续面试官
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 可折叠当前题目与朗读卡 */}
          <article className="rounded-xl3 bg-surface border border-line shadow-soft overflow-hidden shrink-0">
            <div className="flex items-center gap-2 px-4 sm:px-5 py-3.5 border-b border-line/60">
              <button
                type="button"
                onClick={() => setQuestionExpanded((v) => !v)}
                aria-expanded={questionExpanded}
                className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
              >
                <span className="num text-[12px] font-semibold px-2.5 py-0.5 rounded-full bg-coral-50 text-coral-700 shrink-0">
                  环节 {Math.min(room.index + 1, room.totalStages)}/{room.totalStages}
                </span>
                <span className="text-[14px] font-semibold text-ink truncate">
                  {room.stage.title || "当前焦点问题"}
                </span>
                <span className="ml-auto text-ink-3 shrink-0">
                  {questionExpanded ? (
                    <ChevronUp size={16} />
                  ) : (
                    <ChevronDown size={16} />
                  )}
                </span>
              </button>

              {!liveActive && (
                <button
                  type="button"
                  disabled={paused || interviewerSpeech.loading}
                  onClick={() => {
                    if (webRtcActive) {
                      setAvatarSpeakNonce((n) => n + 1);
                      return;
                    }
                    if (interviewerSpeech.speaking) {
                      interviewerSpeech.stop();
                    } else {
                      void interviewerSpeech.speak(
                        latestInterviewerTurn
                          ? {
                              messageId: latestInterviewerTurn.id,
                              fallbackText: latestInterviewerTurn.text,
                            }
                          : { fallbackText: room.question.text },
                      );
                    }
                  }}
                  className="h-8 px-3 rounded-full bg-coral-50 hover:bg-coral-100 text-coral-700 text-[12px] font-semibold inline-flex items-center gap-1.5 transition shrink-0 disabled:opacity-45"
                  title="朗读当前面试官问题并同步驱动口型"
                >
                  {interviewerSpeech.speaking ? (
                    <>
                      <Square size={11} className="fill-current" />
                      <span>停止朗读</span>
                    </>
                  ) : (
                    <>
                      <Volume2 size={13} />
                      <span>
                        {interviewerSpeech.loading ? "准备语音…" : "朗读问题"}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>

            {questionExpanded && (
              <div className="px-4 sm:px-5 py-4 space-y-3">
                <p className="text-[15px] sm:text-[15.5px] font-medium text-ink leading-relaxed">
                  {room.question.text}
                </p>

                <div className="flex items-center gap-2.5 text-[11.5px]">
                  <span className={stageOverBudget ? "font-semibold text-butter-700" : "text-ink-3"}>
                    {stageOverBudget ? "本题已超时，建议尽快收口结论" : "本题建议节奏"}
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-cream-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        stageOverBudget
                          ? "bg-butter-500"
                          : stagePct >= 75
                            ? "bg-coral-400"
                            : "bg-mint-500"
                      }`}
                      style={{ width: `${stagePct}%` }}
                    />
                  </div>
                  <span className={`num font-medium ${stageOverBudget ? "text-butter-700" : "text-ink-3"}`}>
                    {formatClock(stageElapsed)} / {formatClock(stageBudgetSec)}
                  </span>
                </div>

                {room.stage.sourceQuote && (
                  <div className="rounded-2xl bg-sky-50/55 border border-sky-100 px-3.5 py-2.5 text-[12.5px] text-ink-2">
                    <strong className="text-sky-700">简历依据：</strong>
                    “{room.stage.sourceQuote}”
                  </div>
                )}

                {room.stage.material && (
                  <div className="rounded-2xl bg-cream/70 border border-line px-3.5 py-2.5 text-[12.5px] text-ink-2">
                    <strong className="text-ink">背景资料：</strong>
                    {room.stage.material}
                  </div>
                )}
              </div>
            )}
          </article>
        </section>

        {/* 中栏：实时字幕对话流 + 三模式回应区 */}
        <section
          className="rounded-xl3 bg-surface border border-line shadow-soft flex flex-col min-h-[520px] lg:min-h-0 max-h-[760px] lg:max-h-none overflow-hidden"
          aria-label="实时字幕与回应面板"
        >
          {/* 顶栏：实时标记 + P0 面试官语音播报开关 + 右侧助手开关 */}
          <div className="flex items-center gap-2 px-4 h-14 border-b border-line shrink-0">
            <Captions size={17} className="text-ink-2 shrink-0" />
            <h2 className="text-[14.5px] font-semibold text-ink truncate">
              实时对话记录
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-coral-700 bg-coral-50 px-2 py-0.5 rounded-full shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-coral-500 animate-pulse" />
              {room.turns.length} 条
            </span>

            <div className="ml-auto flex items-center gap-1.5 shrink-0">
              {voiceMode !== "live" && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={interviewerSpeech.enabled}
                  onClick={interviewerSpeech.toggleEnabled}
                  className={`h-8 px-2.5 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1 transition ${
                    interviewerSpeech.enabled
                      ? "bg-mint-50 text-mint-700 border border-mint-200"
                      : "bg-cream-100 text-ink-3 border border-line"
                  }`}
                  title="开启后，文字与转写模式下面试官提问和追问会自动语音播报并驱动口型"
                >
                  {interviewerSpeech.enabled ? (
                    <Volume2 size={13} />
                  ) : (
                    <VolumeX size={13} />
                  )}
                  <span className="hidden sm:inline">
                    {interviewerSpeech.enabled ? "语音播报开" : "静音阅读"}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (window.matchMedia("(min-width: 1280px)").matches) {
                    setSideOpen((v) => !v);
                  } else {
                    setMobileSideOpen((v) => !v);
                  }
                }}
                className="h-8 px-2.5 rounded-full text-[12px] font-medium text-ink-2 hover:bg-cream-100 inline-flex items-center gap-1 transition"
                aria-label="打开或收起本轮助手"
              >
                <PanelRight size={15} />
                <span className="hidden sm:inline">助手</span>
              </button>
            </div>
          </div>

          {/* 字幕消息流 */}
          <div
            ref={transcriptRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5 bg-cream/35"
            role="log"
            aria-live="polite"
            aria-label="面试对话流"
          >
            {room.turns.length === 0 && (
              <div className="flex gap-2.5 items-start">
                <span
                  className="w-8 h-8 rounded-full shrink-0 grid place-items-center text-white text-[12px] font-bold"
                  style={{
                    background:
                      "radial-gradient(circle at 35% 30%, #FFD2B8, #FF8D6E 55%, #F0603D)",
                  }}
                >
                  {interviewerName.slice(0, 1)}
                </span>
                <div className="min-w-0 max-w-[88%]">
                  <div className="text-[12px] text-ink-3 mb-1">
                    <b className="text-ink-2 font-semibold">{interviewerName}</b> · 开场提问
                  </div>
                  <div className="rounded-[6px_20px_20px_20px] bg-surface border border-line px-3.5 py-2.5 text-[14px] leading-relaxed text-ink shadow-soft">
                    {room.question.text}
                  </div>
                </div>
              </div>
            )}

            {room.turns.map((t) => {
              const isMe = t.role === "candidate";
              const speakerLabel = isMe
                ? "你"
                : t.interviewerProfile?.avatarName || interviewerName;

              if (isMe) {
                return (
                  <div key={t.id} className="flex justify-end">
                    <div className="min-w-0 max-w-[86%] flex flex-col items-end">
                      <div className="text-[11.5px] text-ink-3 mb-1">
                        {speakerLabel}
                        {t.intent && t.intent !== "ANSWER"
                          ? ` · ${INTENT_LABELS[t.intent] || t.intent}`
                          : ""}
                      </div>
                      <div className="rounded-[20px_6px_20px_20px] bg-coral-50 border border-coral-100 px-3.5 py-2.5 text-[14px] leading-relaxed text-ink whitespace-pre-wrap break-words">
                        {t.text}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={t.id} className="flex gap-2.5 items-start">
                  <span
                    className="w-8 h-8 rounded-full shrink-0 grid place-items-center text-white text-[12px] font-bold"
                    style={{
                      background:
                        "radial-gradient(circle at 35% 30%, #FFD2B8, #FF8D6E 55%, #F0603D)",
                    }}
                  >
                    {speakerLabel.slice(0, 1)}
                  </span>
                  <div className="min-w-0 max-w-[86%]">
                    <div className="flex items-center gap-2 text-[11.5px] text-ink-3 mb-1">
                      <b className="text-ink-2 font-semibold">{speakerLabel}</b>
                      {!liveActive && (
                        <button
                          type="button"
                          onClick={() =>
                            void interviewerSpeech.speak({
                              messageId: t.id,
                              fallbackText: t.text,
                            })
                          }
                          className="text-coral-600 hover:underline inline-flex items-center gap-0.5"
                          title="朗读这条追问"
                        >
                          <Volume2 size={11} /> 朗读
                        </button>
                      )}
                    </div>
                    <div className="rounded-[6px_20px_20px_20px] bg-surface border border-line px-3.5 py-2.5 text-[14px] leading-relaxed text-ink shadow-soft whitespace-pre-wrap break-words">
                      {t.text}
                      {t.interrupted && (
                        <span className="ml-1.5 text-[11.5px] text-ink-3">
                          （已打断）
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Live 实时流式字幕预览 */}
            {liveActive && liveCaption && (
              <div className="flex gap-2.5 items-start">
                <span
                  className="w-8 h-8 rounded-full shrink-0 grid place-items-center text-white text-[12px] font-bold"
                  style={{
                    background:
                      "radial-gradient(circle at 35% 30%, #FFD2B8, #FF8D6E 55%, #F0603D)",
                  }}
                >
                  {interviewerName.slice(0, 1)}
                </span>
                <div className="min-w-0 max-w-[86%]">
                  <div className="text-[11.5px] text-coral-600 font-medium mb-1">
                    {interviewerName} · 正在说话…
                  </div>
                  <div className="rounded-[6px_20px_20px_20px] bg-surface border border-coral-200 px-3.5 py-2.5 text-[14px] leading-relaxed text-ink shadow-soft">
                    {liveCaption}
                  </div>
                </div>
              </div>
            )}

            {/* P1：多阶段动态 AI 接话进度卡片 */}
            {busy && (
              <div
                className="rounded-2xl bg-sky-50/75 border border-sky-200 p-3.5 space-y-2"
                role="status"
              >
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="font-semibold text-sky-700 inline-flex items-center gap-1.5">
                    <Sparkles size={14} className="animate-pulse" />
                    {thinkingStages[thinkingStageIndex]}
                  </span>
                  <span className="num text-[11.5px] text-ink-3">
                    已等待 {jobWaitSec}s
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0, 1, 2].map((step) => (
                    <span
                      key={step}
                      className={`h-1.5 rounded-full transition-colors ${
                        step <= thinkingStageIndex ? "bg-sky-500" : "bg-sky-200/60"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-[11.5px] text-ink-3">
                  你的发言已安全保存；能力证据核验在后台并行完成，不阻塞对话。
                </p>
              </div>
            )}
          </div>

          {/* 底部回应方式切换与输入面板 */}
          <div className="border-t border-line bg-surface px-3.5 pt-3 pb-3.5 space-y-3 shrink-0">
            <div
              className="grid grid-cols-3 p-1 rounded-full bg-cream-100"
              role="tablist"
              aria-label="选择作答方式"
            >
              {(
                [
                  ["live", "实时语音", AudioLines],
                  ["classic", "语音转写", Mic],
                  ["text", "文字交流", Keyboard],
                ] as const
              ).map(([val, label, IconComp]) => {
                const selected = voiceMode === val;
                return (
                  <button
                    key={val}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    disabled={switchingMode || busy}
                    onClick={() => void changeMode(val)}
                    className={`h-8.5 py-1.5 rounded-full text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition ${
                      selected
                        ? "bg-surface text-ink font-semibold shadow-soft"
                        : "text-ink-2 hover:text-ink"
                    } disabled:opacity-50`}
                  >
                    <IconComp size={14} />
                    <span>{label}</span>
                    {val === "live" && liveActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-mint-500" />
                    )}
                  </button>
                );
              })}
            </div>

            {isReverseQaStage && !paused && (
              <div className="rounded-2xl bg-sky-50/55 border border-sky-200 px-3 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11.5px] font-semibold text-sky-800">
                  <span>候选人反问灵感（面试官将基于模拟团队背景真实作答）</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {REVERSE_QA_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (voiceMode === "live") {
                          toast.push(`可直接口述此问题：「${prompt}」`, "info");
                          return;
                        }
                        cancelAuto();
                        setAutomatic(false);
                        const next = [draftRef.current.trim(), prompt]
                          .filter(Boolean)
                          .join("\n");
                        draftRef.current = next;
                        dirty.current = true;
                        setDraft(next);
                      }}
                      className="text-left text-[11.5px] leading-snug px-2.5 py-1 rounded-xl bg-surface border border-sky-200/80 hover:border-coral-300 text-ink-2 hover:text-ink transition disabled:opacity-45"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {voiceMode === "live" && (
              <div className="space-y-2.5">
                {!!draft.trim() && (
                  <div className="rounded-2xl bg-butter-50 border border-butter-200 px-3.5 py-2 flex items-center justify-between gap-2 text-[12.5px] text-butter-700">
                    <span>有一段尚未发送的文字草稿</span>
                    <button
                      type="button"
                      onClick={() => void changeMode("text")}
                      className="font-semibold underline"
                    >
                      去处理草稿 ↗
                    </button>
                  </div>
                )}
                <LivePanel
                  interviewerProfile={room.interviewerProfile}
                  round={room.stage.round}
                  hasRoundConfigs={room.hasRoundConfigs}
                  interviewStyle={room.interviewerProfile?.style || room.style}
                  subjectId={id}
                  disabled={paused || busy || !!draft.trim()}
                  deliveryExempt={deliveryExempt}
                  onChange={() => {
                    void refresh().catch((e) => setError((e as Error).message));
                  }}
                  onState={setVoiceState}
                  onActive={(v) => {
                    if (v) {
                      cancelAuto();
                      interviewerSpeech.stop();
                    }
                    setLiveActive(v);
                  }}
                  onCaption={setLiveCaption}
                  stopRef={stopLive}
                  resumeRef={resumeLive}
                  onSpeakerAnalyser={setPanelSpeakerAnalyser}
                  onMicAnalyser={setPanelMicAnalyser}
                  onMicStream={setActiveMicStream}
                />
              </div>
            )}

            {voiceMode !== "live" && (
              <div className="space-y-2.5">
                {voiceMode === "classic" && (
                  <VoicePanel
                    subjectId={id}
                    kind="IMMERSIVE"
                    questionId={room.question.id}
                    disabled={paused}
                    capturePaused={busy}
                    onTranscript={heard}
                    onActivity={cancelAuto}
                    onVoiceState={setVoiceState}
                    onSpeakerAnalyser={setPanelSpeakerAnalyser}
                    onMicAnalyser={setPanelMicAnalyser}
                    onMicStream={setActiveMicStream}
                    onDeliveryTelemetry={(snap) => {
                      classicTelemetryRef.current = snap;
                    }}
                  />
                )}

                {(voiceMode === "classic" || saveState) && (
                  <div className="flex items-center justify-end gap-2.5 text-[12px] text-ink-3 px-1">
                    {voiceMode === "classic" && (
                      <label className="inline-flex items-center gap-1 cursor-pointer text-ink-2">
                        <input
                          type="checkbox"
                          checked={automatic}
                          onChange={(e) => {
                            cancelAuto();
                            setAutomatic(e.target.checked);
                          }}
                          className="accent-coral-500"
                        />
                        <span>停顿自动发送</span>
                      </label>
                    )}
                    {saveState && <span>{saveState}</span>}
                  </div>
                )}

                {countdown != null && (
                  <div
                    className="rounded-2xl bg-mint-50 border border-mint-200 px-3.5 py-2 flex items-center justify-between text-[12.5px] text-mint-700"
                    role="status"
                  >
                    <span>转写定稿，{countdown} 秒后自动发送回答…</span>
                    <button
                      type="button"
                      onClick={() => {
                        cancelAuto();
                        setAutomatic(false);
                      }}
                      className="font-semibold underline"
                    >
                      我还没说完
                    </button>
                  </div>
                )}

                <div className="flex items-end gap-2 rounded-2xl border border-line bg-cream/40 p-1.5 focus-within:bg-surface focus-within:border-coral-300 transition">
                  <textarea
                    aria-label="我的发言"
                    rows={2}
                    maxLength={8000}
                    disabled={busy || paused || liveActive}
                    value={draft}
                    onChange={(e) => {
                      cancelAuto();
                      setAutomatic(false);
                      dirty.current = true;
                      setDraft(e.target.value);
                      draftRef.current = e.target.value;
                    }}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        if (draft.trim() && !busy && !paused) {
                          void send();
                        }
                      }
                    }}
                    placeholder={
                      paused
                        ? "继续面试后即可输入回答…"
                        : "写下你的回答，或先澄清约束条件（Enter 发送，Shift+Enter 换行）"
                    }
                    className="flex-1 min-w-0 bg-transparent px-2.5 py-1.5 text-[14px] text-ink leading-relaxed placeholder:text-ink-3 outline-none max-h-32 resize-none"
                  />
                  <button
                    type="button"
                    aria-label="发送回答"
                    disabled={busy || paused || !draft.trim()}
                    onClick={() => void send()}
                    className="w-10 h-10 rounded-full bg-coral-500 hover:bg-coral-600 text-white grid place-items-center shadow-coral disabled:opacity-40 disabled:shadow-none transition shrink-0"
                  >
                    <SendHorizontal size={17} />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy || paused}
                      onClick={() => setScratchpadOpen(true)}
                      className="h-7 px-2.5 rounded-full bg-coral-50 hover:bg-coral-100 border border-coral-200/70 text-coral-700 text-[11.5px] font-medium inline-flex items-center gap-1 disabled:opacity-40 transition"
                    >
                      <Code2 size={12} />
                      <span>代码 / 白板</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy || paused}
                      onClick={() => setIntent((prev) => (prev === "CLARIFY" ? "AUTO" : "CLARIFY"))}
                      className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium disabled:opacity-40 transition ${
                        intent === "CLARIFY"
                          ? "bg-sky-50 border border-sky-200 text-sky-700"
                          : "bg-cream-100 hover:bg-cream-200 text-ink-2"
                      }`}
                    >
                      {intent === "CLARIFY" ? "✓ 澄清提问中" : "先澄清约束"}
                    </button>
                    <button
                      type="button"
                      disabled={busy || paused || !!draft.trim()}
                      onClick={() => void send("请再说一遍当前问题。", "REPEAT")}
                      className="h-7 px-2.5 rounded-full bg-cream-100 hover:bg-cream-200 text-[11.5px] font-medium text-ink-2 disabled:opacity-40 transition"
                    >
                      请再说一遍
                    </button>
                    <button
                      type="button"
                      disabled={busy || paused || !!draft.trim()}
                      onClick={() => {
                        setAutomatic(false);
                        void send("我想先梳理思考一会儿。", "THINK");
                      }}
                      className="h-7 px-2.5 rounded-full bg-cream-100 hover:bg-cream-200 text-[11.5px] font-medium text-ink-2 disabled:opacity-40 transition"
                    >
                      让我思考一下
                    </button>
                  </div>
                  <span className="num text-[11px] text-ink-3">
                    {draft.trim().length} 字
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 右栏（桌面 >= 1280px 常驻可收起） */}
        {sideOpen && (
          <aside
            className="hidden xl:block rounded-xl3 bg-surface border border-line shadow-soft overflow-hidden min-h-0"
            aria-label="本轮助手"
          >
            {assistantContent}
          </aside>
        )}
      </main>

      {/* 中小屏滑出助手抽屉 (< 1280px) */}
      {mobileSideOpen && (
        <div
          className="xl:hidden fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileSideOpen(false);
          }}
        >
          <aside className="w-[min(350px,92vw)] h-full bg-surface border-l border-line shadow-lift">
            {assistantContent}
          </aside>
        </div>
      )}

      {/* ================= 本机摄像头镜像预览小窗 ================= */}
      {camera && (
        <div className="fixed z-40 right-3 sm:right-5 bottom-[92px] w-[184px] sm:w-[232px] rounded-xl2 overflow-hidden bg-surface border-4 border-surface shadow-lift">
          <div className="relative aspect-[4/3] bg-cream rounded-xl overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover -scale-x-100"
            />
            <button
              type="button"
              onClick={stopCamera}
              aria-label="关闭本机预览"
              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-surface/85 grid place-items-center text-ink-2 hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>
          <p className="px-2.5 py-1.5 text-[11px] text-ink-2 flex items-center gap-1 font-medium">
            <Lock size={11} className="text-mint-600 shrink-0" />
            <span>仅本机预览，不上传、不计分</span>
          </p>
        </div>
      )}
      {camError && !camera && <span className="sr-only">{camError}</span>}

      {/* ================= 底部悬浮控制坞 ================= */}
      <div className="fixed bottom-0 inset-x-0 z-30 px-3 sm:px-5 pb-3 pt-2 pointer-events-none">
        <div className="pointer-events-auto max-w-[1160px] mx-auto h-[66px] rounded-xl3 bg-surface/92 backdrop-blur-md border border-line shadow-lift flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-4">
          <button
            type="button"
            disabled={paused}
            aria-pressed={camera}
            onClick={() => void toggleCamera()}
            className={`h-11 px-3 sm:px-4 rounded-full text-[13px] font-medium inline-flex items-center gap-2 transition ${
              camera
                ? "bg-mint-50 text-mint-700 border border-mint-200"
                : "bg-cream-100 hover:bg-cream-200 text-ink-2"
            } disabled:opacity-45`}
            title="本机摄像头仪态自检（不上传、不评分）"
          >
            {camera ? <Video size={17} /> : <VideoOff size={17} />}
            <span className="hidden sm:inline">
              {camera ? "关闭预览" : "本机镜头"}
            </span>
          </button>

          <button
            type="button"
            disabled={paused || busy}
            onClick={() => setScratchpadOpen(true)}
            className="h-11 px-3 sm:px-4 rounded-full bg-cream-100 hover:bg-coral-50 hover:text-coral-700 text-ink-2 text-[13px] font-medium inline-flex items-center gap-2 disabled:opacity-45 transition"
            title="打开代码 / SQL 编辑器与系统架构白板"
          >
            <Code2 size={17} />
            <span className="hidden sm:inline">代码 / 白板</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void control(paused ? "resume" : "pause")}
            className="h-11 px-3 sm:px-4 rounded-full bg-cream-100 hover:bg-cream-200 text-ink-2 text-[13px] font-medium inline-flex items-center gap-2 disabled:opacity-45 transition"
          >
            {paused ? <Play size={17} /> : <Pause size={17} />}
            <span>{paused ? "继续面试" : "暂停"}</span>
          </button>

          {room.hasRoundConfigs && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!paused) await control("pause");
                setSettingsModalOpen(true);
              }}
              className="hidden md:inline-flex h-11 px-3.5 rounded-full bg-cream-100 hover:bg-cream-200 text-ink-2 text-[13px] font-medium items-center gap-1.5 disabled:opacity-45 transition"
            >
              <SlidersHorizontal size={15} />
              <span>人物设置</span>
            </button>
          )}

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              disabled={
                busy ||
                paused ||
                (liveActive && !["listening", "idle"].includes(voiceState))
              }
              onClick={() => {
                if (draft.trim().length > 0) {
                  toast.push("输入框还有未发送的草稿，请先发送回答或清空后再进入下一环节。", "info");
                  return;
                }
                void control("next");
              }}
              className="h-11 px-4 sm:px-5 rounded-full bg-coral-500 hover:bg-coral-600 text-white text-[13.5px] font-semibold shadow-coral inline-flex items-center gap-1.5 disabled:opacity-45 disabled:shadow-none transition whitespace-nowrap"
            >
              <span>
                {room.index + 1 >= room.totalStages
                  ? "完成最后环节 ↗"
                  : liveActive
                    ? "下一环节（续接语音） ↗"
                    : "下一环节 ↗"}
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setEndModalKind("end")}
              className="h-11 px-3.5 sm:px-4 rounded-full bg-ink text-cream text-[13px] font-semibold inline-flex items-center gap-1.5 shadow-ink disabled:opacity-45 transition whitespace-nowrap"
            >
              <Square size={13} className="fill-current" />
              <span className="hidden sm:inline">结束复盘</span>
              <span className="sm:hidden">结束</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================= 暂停态调整面试官弹窗 ================= */}
      <Modal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        title="调整本轮及后续面试官"
        width={640}
      >
        <p className="text-[13px] text-ink-2 mb-4">
          已完成回答会保留当时的面试官记录；修改后点击「保存这一轮设置」立即生效。
        </p>
        {room.roundConfigs ? (
          <RoomInterviewerSettings
            configs={room.roundConfigs}
            currentRound={room.stage.round || 1}
            onSave={saveInterviewer}
            onSpeakerAnalyser={setPanelSpeakerAnalyser}
          />
        ) : (
          <p className="text-[13px] text-ink-3">当前场次未使用多轮独立配置。</p>
        )}
      </Modal>

      {/* ================= 结束面试确认弹窗 ================= */}
      <Modal
        open={endModalKind !== null}
        onClose={() => setEndModalKind(null)}
        title="结束本场面试并生成六维报告？"
        width={440}
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <Button variant="ghost" onClick={() => setEndModalKind(null)}>
              继续聊会儿
            </Button>
            <Button variant="accent" onClick={() => void control("end")}>
              结束并查看报告
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-[13.5px] text-ink-2 leading-relaxed">
          <p>
            你已完成 <strong className="num text-ink">{room.answers.length}</strong>{" "}
            次计分回答，用时 <strong className="num text-ink">{formatClock(elapsed)}</strong>。
          </p>
          <p>
            结束后将立即汇总本场原句证据与六维能力雷达图；未覆盖的维度不会计作零分，未发送的输入框草稿不会参与评分。
          </p>
        </div>
      </Modal>

      {/* ================= 实操代码 / SQL 与架构白板 ================= */}
      <WorkspaceScratchpad
        open={scratchpadOpen}
        onClose={() => setScratchpadOpen(false)}
        onInsert={handleScratchpadInsert}
      />

      {/* ================= 设备检测弹窗 ================= */}
      <DeviceCheckModal
        open={deviceModalOpen}
        onClose={() => setDeviceModalOpen(false)}
        onSpeakerAnalyser={setPanelSpeakerAnalyser}
        onMicAnalyser={setPanelMicAnalyser}
      />
    </div>
  );
}
