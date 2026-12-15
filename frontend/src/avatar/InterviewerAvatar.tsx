import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  FeatureExtractor,
  LipSmoother,
  SpeechSimulator,
  emptyVisemes,
} from "./audio";
import { WarmVoiceOrb } from "./warm-orb";
import { PhonemeVisemePlayer } from "./phoneme-viseme";
import type { InterviewerBehaviorCue, VrmAvatar, VrmModelInfo } from "./vrm-avatar";
import type { WebRtcDigitalHuman } from "./webrtc-avatar";
import "./avatar.css";

export type AvatarMode = "orb" | "vrm" | "webrtc";
export type AvatarKind = AvatarMode;
export type PresetAvatarId = "lin" | "shen" | "lu";
export type CoreAvatarState = "idle" | "speaking" | "listening" | "thinking";

export const AVATAR_MODE_STORAGE_KEY = "chengjing.avatarMode";
const AVATAR_MODE_EVENT = "chengjing:avatar-mode-change";

export const INTERVIEWER_VRM_URLS: Record<PresetAvatarId, string> = {
  lin: "/avatars/vrm/lin.vrm",
  shen: "/avatars/vrm/shen.vrm",
  lu: "/avatars/vrm/lu.vrm",
};

// 会话级自定义本地 .vrm ObjectURL（支持在面试大厅上传 VRoid 模型后直接带入面试间）
let sharedCustomVrmUrl: string | null = null;
let sharedCustomVrmName: string | null = null;

function readStoredAvatarMode(): AvatarMode {
  if (typeof window === "undefined") return "orb";
  try {
    const saved = window.localStorage.getItem(AVATAR_MODE_STORAGE_KEY);
    return saved === "vrm" || saved === "webrtc" ? saved : "orb";
  } catch {
    return "orb";
  }
}

function broadcastAvatarModeChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AVATAR_MODE_EVENT));
  }
}

export interface AvatarModeControls {
  mode: AvatarMode;
  setMode: (next: AvatarMode) => void;
  toggleMode: () => void;
  customVrmUrl: string | null;
  customVrmName: string | null;
  loadCustomVrmFile: (file: File) => string | null;
  clearCustomVrm: () => void;
}

export type UseAvatarModeResult = readonly [
  AvatarMode,
  (next: AvatarMode) => void,
] &
  AvatarModeControls;

/**
 * 统一虚拟面试官渲染偏好 Hook：
 * - 持久化 `localStorage["chengjing.avatarMode"]` ("orb" | "vrm")
 * - 支持同页多组件实时同步与本地自定义 `.vrm`（VRoid Studio 导出）ObjectURL 挂载
 */
export function useAvatarMode(): UseAvatarModeResult {
  const [mode, setModeState] = useState<AvatarMode>(readStoredAvatarMode);
  const [customUrl, setCustomUrl] = useState<string | null>(sharedCustomVrmUrl);
  const [customName, setCustomName] = useState<string | null>(sharedCustomVrmName);

  useEffect(() => {
    const sync = () => {
      setModeState(readStoredAvatarMode());
      setCustomUrl(sharedCustomVrmUrl);
      setCustomName(sharedCustomVrmName);
    };
    window.addEventListener(AVATAR_MODE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AVATAR_MODE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setMode = useCallback((next: AvatarMode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(AVATAR_MODE_STORAGE_KEY, next);
    } catch {
      /* ignore quota / privacy mode errors */
    }
    broadcastAvatarModeChange();
  }, []);

  const toggleMode = useCallback(() => {
    setMode(readStoredAvatarMode() === "vrm" ? "orb" : "vrm");
  }, [setMode]);

  const loadCustomVrmFile = useCallback(
    (file: File): string | null => {
      if (!file) return null;
      if (sharedCustomVrmUrl) {
        try {
          URL.revokeObjectURL(sharedCustomVrmUrl);
        } catch {
          /* ignore */
        }
      }
      const url = URL.createObjectURL(file);
      sharedCustomVrmUrl = url;
      sharedCustomVrmName = file.name;
      setCustomUrl(url);
      setCustomName(file.name);
      setMode("vrm");
      return url;
    },
    [setMode],
  );

  const clearCustomVrm = useCallback(() => {
    if (sharedCustomVrmUrl) {
      try {
        URL.revokeObjectURL(sharedCustomVrmUrl);
      } catch {
        /* ignore */
      }
    }
    sharedCustomVrmUrl = null;
    sharedCustomVrmName = null;
    setCustomUrl(null);
    setCustomName(null);
    broadcastAvatarModeChange();
  }, []);

  const tuple = [mode, setMode] as unknown as UseAvatarModeResult;
  return Object.assign(tuple, {
    mode,
    setMode,
    toggleMode,
    customVrmUrl: customUrl,
    customVrmName: customName,
    loadCustomVrmFile,
    clearCustomVrm,
  });
}

/**
 * 将业务细分状态（含 LivePanel / VoicePanel / ImmersiveRoom 全部状态枚举）归一化为四态。
 */
export function normalizeAvatarState(raw = "idle"): CoreAvatarState {
  switch (raw) {
    case "speaking":
    case "interjecting":
      return "speaking";
    case "listening":
    case "answering":
    case "interrupted":
    case "settling":
      return "listening";
    case "thinking":
      return "thinking";
    default:
      return "idle";
  }
}

const STATE_LABELS: Record<string, { label: string; tone: CoreAvatarState }> = {
  idle: { label: "准备就绪", tone: "idle" },
  speaking: { label: "正在提问", tone: "speaking" },
  interjecting: { label: "追问交流中", tone: "speaking" },
  listening: { label: "在听你说", tone: "listening" },
  answering: { label: "认真倾听中", tone: "listening" },
  interrupted: { label: "你继续，我在听", tone: "listening" },
  settling: { label: "马上轮到你", tone: "listening" },
  thinking: { label: "思考中", tone: "thinking" },
};

export interface InterviewerAvatarProps {
  /** 预设面试官 ID（默认 "lin"） */
  avatarId?: PresetAvatarId;
  /** 可选受控模式覆盖（"orb" | "vrm"）；不传则使用 `useAvatarMode()` 持久化偏好 */
  mode?: AvatarMode;
  /** 兼容别名（等同于 `mode`） */
  kind?: AvatarMode;
  /** 模式切换回调 */
  onModeChange?: (mode: AvatarMode) => void;
  /** 自定义或指定 VRM 模型地址；不传则优先取本地上传 `.vrm`，否则取 `avatarId` 对应模型 */
  modelUrl?: string;
  /** 下一轮预设面试官 ID（3D 模式下空闲预热缓存） */
  nextAvatarId?: PresetAvatarId;
  /** 面试间状态枚举 */
  state?: string;
  /** 面试官输出总线 AnalyserNode（驱动 5 元音口型与说话涟漪） */
  speakerAnalyser?: AnalyserNode | null;
  /** 候选人麦克风只读 AnalyserNode（驱动倾听电平环与回应点头） */
  micAnalyser?: AnalyserNode | null;
  /** 无 WebAudio 音频流时（如浏览器 speechSynthesis 兜底或状态预览）启用自然模拟音节口型 */
  simulatedSpeaking?: boolean;
  /** 外部暂停（如面试暂停中） */
  paused?: boolean;
  /** 面试官沟通风格（gentle / rigorous / strict），用于驱动微表情基线 */
  interviewerStyle?: string;
  /** 后端语义行为导演下发的非语言动作标签（神态 / 手势 / 视线） */
  cue?: InterviewerBehaviorCue;
  /** 面试官当前正在朗读或提问的文本（用于音素协同口型与 WebRTC 真人驱动） */
  spokenText?: string;
  /** 左上角可选面试官姓名铭牌 */
  name?: string;
  /** 左上角可选副标题（如 "二面 · 方案取舍 · 严谨"） */
  subtitle?: string;
  /** 底部可选轻提示文案 */
  caption?: string;
  /** 是否显示右上角「声波光球 / 3D 形象」切换胶囊（默认 true） */
  showModeSwitch?: boolean;
  /** 是否显示动效暂停按钮（默认 true） */
  showMotionToggle?: boolean;
  /** 是否显示状态胶囊（默认 true） */
  showStatusPill?: boolean;
  /** 是否允许上传本地 VRoid `.vrm` 文件（默认 true） */
  allowCustomUpload?: boolean;
  /** 紧凑预览尺寸 */
  compact?: boolean;
  className?: string;
  /** 3D 加载失败自动降级回声波光球时的通知回调 */
  onFallback?: (reason: string) => void;
  /** WebRTC 真人视频数字人已连上/断开状态通知（用于避免与本地 TTS 双重出声） */
  onWebRtcActive?: (active: boolean) => void;
  /** 手动重听触发计数器（递增时强制驱动 WebRTC 真人重播当前 spokenText） */
  speakNonce?: number;
}

export function InterviewerAvatar({
  avatarId = "lin",
  mode: controlledMode,
  kind,
  onModeChange,
  modelUrl,
  nextAvatarId,
  state = "idle",
  speakerAnalyser = null,
  micAnalyser = null,
  simulatedSpeaking = false,
  paused = false,
  interviewerStyle,
  cue,
  spokenText,
  name,
  subtitle,
  caption,
  showModeSwitch = true,
  showMotionToggle = true,
  showStatusPill = true,
  allowCustomUpload = true,
  compact = false,
  className = "",
  onFallback,
  onWebRtcActive,
  speakNonce = 0,
}: InterviewerAvatarProps) {
  const pref = useAvatarMode();
  const requestedMode: AvatarMode = controlledMode ?? kind ?? pref.mode;
  const resolvedModelUrl =
    modelUrl || pref.customVrmUrl || INTERVIEWER_VRM_URLS[avatarId] || INTERVIEWER_VRM_URLS.lin;

  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [motionPaused, setMotionPaused] = useState(false);
  const [inView, setInView] = useState(true);
  const [docVisible, setDocVisible] = useState(
    typeof document === "undefined" ? true : !document.hidden,
  );
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [webrtcStatus, setWebrtcStatus] = useState<string | null>(null);
  const [webrtcConnected, setWebrtcConnected] = useState(false);
  const [vrmProgress, setVrmProgress] = useState<number | null>(null);
  const [vrmInfo, setVrmInfo] = useState<VrmModelInfo | null>(null);
  const [backchannelText, setBackchannelText] = useState<string | null>(null);

  const effectiveMode: AvatarMode =
    requestedMode === "webrtc" && !fallbackReason
      ? "webrtc"
      : requestedMode === "vrm" && !fallbackReason
        ? "vrm"
        : requestedMode === "webrtc" && fallbackReason
          ? "vrm"
          : "orb";
  const coreState = normalizeAvatarState(state);
  const effectivePaused = paused || motionPaused;

  const speakerFxRef = useRef(new FeatureExtractor(null));
  const micFxRef = useRef(new FeatureExtractor(null));
  const spkSmootherRef = useRef(new LipSmoother({ attack: 0.04, release: 0.09 }));
  const micSmootherRef = useRef(new LipSmoother({ attack: 0.05, release: 0.12 }));
  const speechSimRef = useRef(new SpeechSimulator());
  const phonemePlayerRef = useRef(new PhonemeVisemePlayer());
  const webrtcRef = useRef<WebRtcDigitalHuman | null>(null);
  const lastWebrtcSpokenRef = useRef("");

  const latestRef = useRef({
    state,
    coreState,
    effectivePaused,
    docVisible,
    inView,
    hasSpeakerAnalyser: !!speakerAnalyser,
    hasMicAnalyser: !!micAnalyser,
    simulatedSpeaking,
    interviewerStyle,
    cue,
    spokenText,
    onFallback,
  });
  latestRef.current = {
    state,
    coreState,
    effectivePaused,
    docVisible,
    inView,
    hasSpeakerAnalyser: !!speakerAnalyser,
    hasMicAnalyser: !!micAnalyser,
    simulatedSpeaking,
    interviewerStyle,
    cue,
    spokenText,
    onFallback,
  };

  useEffect(() => {
    if (spokenText) {
      phonemePlayerRef.current.setText(spokenText);
    }
  }, [spokenText]);

  // WebRTC 真人视频数字人驱动：连接就绪、新提问到达或点击重听时驱动真人开口说话
  useEffect(() => {
    if (effectiveMode !== "webrtc" || !webrtcConnected || !webrtcRef.current) return;
    if (state === "interrupted") {
      void webrtcRef.current.interrupt();
      return;
    }
    const clean = (spokenText || "").trim();
    if (!clean) return;
    const key = `${speakNonce}:${clean}`;
    if (key !== lastWebrtcSpokenRef.current && (coreState === "speaking" || speakNonce > 0 || !compact)) {
      lastWebrtcSpokenRef.current = key;
      void webrtcRef.current.speak(clean, cue);
    }
  }, [effectiveMode, webrtcConnected, coreState, state, spokenText, cue, speakNonce, compact]);

  useEffect(() => {
    speakerFxRef.current.setAnalyser(speakerAnalyser ?? null);
  }, [speakerAnalyser]);

  useEffect(() => {
    micFxRef.current.setAnalyser(micAnalyser ?? null);
  }, [micAnalyser]);

  // 切换模型或用户主动切换模式时清除上次降级状态
  useEffect(() => {
    if (requestedMode === "vrm" || requestedMode === "webrtc") {
      setFallbackReason(null);
    }
  }, [requestedMode, resolvedModelUrl, avatarId]);

  // 视口可见性与后台标签页检测（不可见时零重绘省电）
  useEffect(() => {
    const el = stageRef.current;
    const onVis = () => setDocVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    let io: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          setInView(entries[0]?.isIntersecting ?? true);
        },
        { threshold: 0.02 },
      );
      io.observe(el);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      io?.disconnect();
    };
  }, []);

  // 3D 模式下空闲预热下一轮面试官模型
  useEffect(() => {
    if (
      effectiveMode !== "vrm" ||
      !nextAvatarId ||
      nextAvatarId === avatarId ||
      pref.customVrmUrl
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      import("./vrm-avatar")
        .then(({ prefetchVrmBinary }) =>
          prefetchVrmBinary(INTERVIEWER_VRM_URLS[nextAvatarId]),
        )
        .catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [effectiveMode, nextAvatarId, avatarId, pref.customVrmUrl]);

  // 核心双引擎渲染循环
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let orbInstance: WarmVoiceOrb | null = null;
    let vrmInstance: VrmAvatar | null = null;
    let raf = 0;
    let last = performance.now();
    let initialDrawn = false;
    const vad = { active: false, on: 0, off: 0, continuousSpeech: 0, backchannelCooldown: 0, nodUntil: 0 };
    const backchannelPhrases = ["嗯，在听，请继续", "明白，你可以展开说说", "好，继续讲下去"];
    let backchannelIndex = 0;

    setVrmInfo(null);

    if (effectiveMode === "orb") {
      setVrmProgress(null);
      setWebrtcStatus(null);
      setWebrtcConnected(false);
      onWebRtcActive?.(false);
      orbInstance = new WarmVoiceOrb(host);
    } else if (effectiveMode === "webrtc") {
      setVrmProgress(null);
      setWebrtcConnected(false);
      setWebrtcStatus("正在连接真人视频数字人…");
      import("./webrtc-avatar")
        .then(async ({ WebRtcDigitalHuman }) => {
          if (disposed) return;
          const rtc = new WebRtcDigitalHuman(host, {
            onStatus: (st, msg) => {
              if (disposed) return;
              if (st === "connected") {
                setWebrtcStatus(null);
                setWebrtcConnected(true);
                onWebRtcActive?.(true);
              } else if (st === "connecting") {
                setWebrtcStatus(msg || "正在建立真人视频连接…");
              } else if (st === "error") {
                setWebrtcStatus(null);
                setWebrtcConnected(false);
                onWebRtcActive?.(false);
                setFallbackReason(msg || "真人视频数字人未就绪，已回退至 3D 形象");
                latestRef.current.onFallback?.(msg || "真人视频数字人未就绪");
              }
            },
          });
          webrtcRef.current = rtc;
          await rtc.connect(avatarId);
        })
        .catch((err) => {
          if (!disposed) {
            const msg = (err as Error)?.message || "真人视频模块加载失败";
            setWebrtcStatus(null);
            setWebrtcConnected(false);
            onWebRtcActive?.(false);
            setFallbackReason(msg);
            latestRef.current.onFallback?.(msg);
          }
        });
    } else {
      setWebrtcStatus(null);
      setWebrtcConnected(false);
      onWebRtcActive?.(false);
      setVrmProgress(0);
      import("./vrm-avatar")
        .then(async ({ VrmAvatar }) => {
          if (disposed) return;
          const instance = new VrmAvatar(host, {
            onStatus: (ev) => {
              if (disposed) return;
              if (ev.type === "loading") {
                setVrmProgress(ev.progress);
              } else if (ev.type === "ready") {
                setVrmProgress(null);
                setVrmInfo(ev.info);
                initialDrawn = false;
              } else if (ev.type === "error") {
                setVrmProgress(null);
                setFallbackReason(ev.message);
                latestRef.current.onFallback?.(ev.message);
              }
            },
          });
          vrmInstance = instance;
          await instance.load(resolvedModelUrl);
        })
        .catch((err) => {
          if (!disposed) {
            const msg = (err as Error)?.message || "3D 渲染模块加载失败";
            setVrmProgress(null);
            setFallbackReason(msg);
            latestRef.current.onFallback?.(msg);
          }
        });
    }

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const cur = latestRef.current;
      if (!cur.docVisible || !cur.inView) {
        last = now;
        return;
      }

      if (cur.effectivePaused && initialDrawn) {
        last = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const cState = cur.coreState;

      // 1. 提取面试官语音特征（真实 AnalyserNode 优先；若为无音频 speaking 或 speechSynthesis 兜底，使用模拟音节包络）
      const useSim =
        cState === "speaking" &&
        (!cur.hasSpeakerAnalyser || cur.simulatedSpeaking);
      const spkFrame = useSim
        ? speechSimRef.current.read(dt)
        : speakerFxRef.current.read();
      const rawVisemes = cur.effectivePaused
        ? emptyVisemes()
        : spkSmootherRef.current.update(spkFrame, dt, cState === "speaking");
      const spkLevel = cur.effectivePaused ? 0 : spkSmootherRef.current.level;

      // 音素协同口型 + 双唇闭合 + 节拍同步（有文本时以音素为主，融合真实音频包络）
      const hasSpokenText = Boolean(cur.spokenText && cur.spokenText.trim().length > 0);
      const phonemeFrame =
        !cur.effectivePaused && hasSpokenText
          ? phonemePlayerRef.current.sample(dt, cState === "speaking", rawVisemes, spkLevel, useSim)
          : { visemes: rawVisemes, closure: 0, beat: 0 };
      const visemes = phonemeFrame.visemes;

      // 2. 提取候选人麦克风特征与轻量 VAD
      const micFrame = micFxRef.current.read({ adaptiveFloor: true });
      micSmootherRef.current.update(micFrame, dt, false);
      const userLevel = cur.effectivePaused ? 0 : micSmootherRef.current.level;
      if (userLevel > 0.14) {
        vad.on += dt;
        vad.off = 0;
        if (vad.on > 0.12) vad.active = true;
        if (cState === "listening") vad.continuousSpeech += dt;
      } else {
        vad.off += dt;
        vad.on = 0;
        if (vad.off > 0.45) {
          if (
            cState === "listening" &&
            vad.continuousSpeech >= 8.0 &&
            now > vad.backchannelCooldown
          ) {
            vad.backchannelCooldown = now + 10_000;
            vad.nodUntil = now + 2_200;
            vad.continuousSpeech = 0;
            const phrase = backchannelPhrases[backchannelIndex++ % backchannelPhrases.length];
            setBackchannelText(phrase);
            window.setTimeout(() => {
              if (!disposed) setBackchannelText((prev) => (prev === phrase ? null : prev));
            }, 2200);
          }
          vad.active = false;
        }
      }
      if (cState !== "listening") {
        vad.continuousSpeech = 0;
      }

      const activeCue: InterviewerBehaviorCue | undefined =
        cState === "listening" && now < vad.nodUntil
          ? { stance: "encouraging", gesture: "nod", gaze: "camera" }
          : cur.cue;

      if (vrmInstance) {
        vrmInstance.update(cur.effectivePaused ? 0 : dt, {
          state: cState,
          visemes,
          level: spkLevel,
          userLevel,
          userActive: cState === "listening" && vad.active,
          style: cur.interviewerStyle,
          cue: activeCue,
          beat: phonemeFrame.beat,
          closure: phonemeFrame.closure,
        });
        vrmInstance.render();
        initialDrawn = true;
      }

      if (orbInstance && !orbInstance.failed) {
        orbInstance.update(dt, {
          state: cState,
          speakerLevel: spkLevel,
          hasSpeakerSource: cur.hasSpeakerAnalyser && !cur.simulatedSpeaking,
          userLevel,
          hasMicSource: cur.hasMicAnalyser,
          paused: cur.effectivePaused,
        });
        orbInstance.render();
        initialDrawn = true;
      }
    };

    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      vrmInstance?.dispose();
      orbInstance?.dispose();
      webrtcRef.current?.dispose();
      webrtcRef.current = null;
      lastWebrtcSpokenRef.current = "";
      setWebrtcConnected(false);
      onWebRtcActive?.(false);
    };
  }, [effectiveMode, resolvedModelUrl, avatarId]);

  const switchMode = (next: AvatarMode) => {
    if (next === "vrm" || next === "webrtc") setFallbackReason(null);
    if (controlledMode === undefined && kind === undefined) {
      pref.setMode(next);
    }
    onModeChange?.(next);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFallbackReason(null);
      pref.loadCustomVrmFile(file);
      onModeChange?.("vrm");
    }
    e.target.value = "";
  };

  const statusMeta = paused
    ? { label: "已暂停", tone: "idle" as CoreAvatarState }
    : STATE_LABELS[state] || STATE_LABELS[coreState] || STATE_LABELS.idle;

  return (
    <div
      ref={stageRef}
      className={`cj-avatar-stage ${compact ? "cj-avatar-stage--compact" : ""} ${className}`.trim()}
      data-mode={effectiveMode}
      data-core-state={coreState}
      data-still={effectivePaused}
      aria-label={name ? `AI 面试官 ${name}` : "AI 面试官舞台"}
    >
      <div className="cj-avatar-tint" aria-hidden="true" />
      <div className="cj-avatar-dots" aria-hidden="true" />
      <div ref={hostRef} className="cj-avatar-host" />

      <div className="cj-avatar-header">
        {name && (
          <div className="cj-avatar-identity">
            <span className="cj-avatar-identity__badge" aria-hidden="true">
              {name.slice(0, 1)}
            </span>
            <div className="cj-avatar-identity__meta">
              <div className="cj-avatar-identity__name">{name}</div>
              {subtitle && <div className="cj-avatar-identity__sub">{subtitle}</div>}
            </div>
          </div>
        )}

        <div className="cj-avatar-topbar">
        {showModeSwitch && (
          <div
            className="cj-avatar-mode-seg"
            role="group"
            aria-label="切换面试官呈现模式"
          >
            <button
              type="button"
              className="cj-avatar-mode-btn"
              aria-pressed={effectiveMode === "orb"}
              onClick={() => switchMode("orb")}
              title="温暖教练声波光球（轻量零等待）"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M9 11v2M15 11v2" />
              </svg>
              <span>声波光球</span>
            </button>
            <button
              type="button"
              className="cj-avatar-mode-btn"
              aria-pressed={effectiveMode === "vrm"}
              onClick={() => switchMode("vrm")}
              title="3D 音素口型与对话手势面试官"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
                <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
              </svg>
              <span>3D 形象</span>
            </button>
            <button
              type="button"
              className="cj-avatar-mode-btn"
              aria-pressed={effectiveMode === "webrtc"}
              onClick={() => switchMode("webrtc")}
              title="实时 WebRTC 真人视频数字人（需在设置中配置 LiveTalking 或云端 WHEP 地址）"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="2" y="5" width="14" height="14" rx="2" />
                <path d="M16 10l6-3v10l-6-3z" />
              </svg>
              <span>真人视频</span>
            </button>
          </div>
        )}

        {allowCustomUpload && effectiveMode === "vrm" && !modelUrl && (
          <>
            <input
              ref={fileInputRef}
              id={fileInputId}
              type="file"
              accept=".vrm,.glb"
              hidden
              onChange={handleFileChange}
            />
            <button
              type="button"
              className="cj-avatar-icon-pill"
              onClick={() => fileInputRef.current?.click()}
              title="加载本地 VRoid Studio 导出的 .vrm 模型（仅本机渲染，不上传服务器）"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <span>导入 .vrm</span>
            </button>
          </>
        )}

        {showMotionToggle && (
          <button
            type="button"
            className="cj-avatar-icon-pill cj-avatar-icon-pill--square"
            aria-label={motionPaused ? "恢复形象动效" : "暂停形象动效"}
            aria-pressed={motionPaused}
            title={motionPaused ? "恢复形象动效" : "暂停形象动效"}
            onClick={() => setMotionPaused((v) => !v)}
          >
            <span aria-hidden="true">{motionPaused ? "▷" : "Ⅱ"}</span>
          </button>
        )}

        {showStatusPill && (
          <div
            className="cj-avatar-state-pill"
            data-tone={statusMeta.tone}
            role="status"
            aria-live="polite"
          >
            <span className="cj-avatar-state-dot" aria-hidden="true" />
            <span>{statusMeta.label}</span>
          </div>
        )}
      </div>
      </div>

      <div className="cj-avatar-bottom">
        {effectiveMode === "webrtc" && webrtcStatus && (
          <div className="cj-avatar-loading" role="status">
            <span className="cj-avatar-spinner" aria-hidden="true" />
            <span>{webrtcStatus}</span>
          </div>
        )}

        {effectiveMode === "vrm" && vrmProgress !== null && (
          <div className="cj-avatar-loading" role="status">
            <span className="cj-avatar-spinner" aria-hidden="true" />
            <span>
              正在准备 3D 面试官
              {vrmProgress > 0 ? ` ${Math.round(vrmProgress * 100)}%` : "…"}
            </span>
          </div>
        )}

        {effectiveMode === "vrm" && pref.customVrmName && !modelUrl && (
          <div className="cj-avatar-custom-bar" title={vrmInfo ? `${vrmInfo.title} (${vrmInfo.version})` : pref.customVrmName}>
            <span>本地模型：{pref.customVrmName}</span>
            <button
              type="button"
              className="cj-avatar-custom-reset"
              onClick={pref.clearCustomVrm}
            >
              恢复默认
            </button>
          </div>
        )}

        {fallbackReason && (requestedMode === "vrm" || requestedMode === "webrtc") && (
          <div className="cj-avatar-custom-bar" role="status">
            <span>
              {requestedMode === "webrtc"
                ? `已回退 3D 形象（${fallbackReason}）`
                : `已切回声波光球（${fallbackReason}）`}
            </span>
            <button
              type="button"
              className="cj-avatar-custom-reset"
              onClick={() => setFallbackReason(null)}
            >
              重试
            </button>
          </div>
        )}

        {(backchannelText || caption) && (
          <div className="cj-avatar-caption">
            <span>{backchannelText || caption}</span>
          </div>
        )}
      </div>
    </div>
  );
}
