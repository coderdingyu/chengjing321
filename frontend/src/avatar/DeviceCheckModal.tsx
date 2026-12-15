import { useCallback, useEffect, useRef, useState } from "react";
import { FeatureExtractor, createSpeakerBus } from "./audio";
import { VoicePreview } from "../coach/VoicePreview";
import "./avatar.css";

export const PREFERRED_MIC_STORAGE_KEY = "chengjing.preferredMicId";

export interface DeviceCheckResult {
  micDeviceId: string;
  cameraPreviewChecked: boolean;
}

export interface DeviceCheckPanelProps {
  /** 初始麦克风设备 ID */
  initialMicDeviceId?: string;
  /** 切换麦克风回调 */
  onMicDeviceChange?: (deviceId: string) => void;
  /** 可选面试官音色试听参数 */
  voicePreview?: {
    voice: string;
    avatarId: string;
    style: string;
    disabled?: boolean;
  };
  /** 可选：把测试扬声器/试听的 AnalyserNode 传给外部形象预览 */
  onSpeakerAnalyser?: (analyser: AnalyserNode | null) => void;
  /** 可选：把测试麦克风的 AnalyserNode 传给外部形象预览 */
  onMicAnalyser?: (analyser: AnalyserNode | null) => void;
  /** 底部完成确认回调 */
  onConfirm?: (result: DeviceCheckResult) => void;
  /** 取消/关闭回调 */
  onClose?: () => void;
  confirmText?: string;
}

export interface DeviceCheckModalProps extends DeviceCheckPanelProps {
  open: boolean;
  title?: string;
  subtitle?: string;
}

function readPreferredMic(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(PREFERRED_MIC_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function DeviceCheckPanel({
  initialMicDeviceId,
  onMicDeviceChange,
  voicePreview,
  onSpeakerAnalyser,
  onMicAnalyser,
  onConfirm,
  onClose,
  confirmText = "设备正常，准备就绪",
}: DeviceCheckPanelProps) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [micId, setMicId] = useState<string>(
    () => initialMicDeviceId ?? readPreferredMic(),
  );
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micHeardVoice, setMicHeardVoice] = useState(false);
  const [micError, setMicError] = useState("");

  const [chimePlaying, setChimePlaying] = useState(false);

  const [camActive, setCamActive] = useState(false);
  const [camChecked, setCamChecked] = useState(false);
  const [camError, setCamError] = useState("");

  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number>(0);

  const chimeCtxRef = useRef<AudioContext | null>(null);
  const chimeTimerRef = useRef<number | null>(null);

  const camStreamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const stopMicTest = useCallback(() => {
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = 0;
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    setMicActive(false);
    setMicLevel(0);
    onMicAnalyser?.(null);
  }, [onMicAnalyser]);

  const stopChime = useCallback(() => {
    if (chimeTimerRef.current !== null) {
      window.clearTimeout(chimeTimerRef.current);
      chimeTimerRef.current = null;
    }
    if (chimeCtxRef.current) {
      void chimeCtxRef.current.close().catch(() => {});
      chimeCtxRef.current = null;
    }
    setChimePlaying(false);
    onSpeakerAnalyser?.(null);
  }, [onSpeakerAnalyser]);

  const stopCamera = useCallback(() => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCamActive(false);
  }, []);

  useEffect(() => {
    if (navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((list) => setDevices(list.filter((d) => d.kind === "audioinput")))
        .catch(() => {});
    }
    return () => {
      stopMicTest();
      stopChime();
      stopCamera();
    };
  }, [stopMicTest, stopChime, stopCamera]);

  const startMicTest = useCallback(
    async (targetDeviceId = micId) => {
      stopMicTest();
      setMicError("");
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("当前页面环境不支持麦克风访问（请使用 localhost 或 HTTPS）");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: targetDeviceId ? { exact: targetDeviceId } : undefined,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        micStreamRef.current = stream;

        const all = await navigator.mediaDevices.enumerateDevices();
        setDevices(all.filter((d) => d.kind === "audioinput"));

        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new Ctx();
        micCtxRef.current = ctx;
        if (ctx.state === "suspended") await ctx.resume();

        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.22;
        // 绝不连接 destination，防止本机回授啸叫
        source.connect(analyser);
        onMicAnalyser?.(analyser);

        const fx = new FeatureExtractor(analyser);
        setMicActive(true);

        const loop = () => {
          const frame = fx.read({ adaptiveFloor: true });
          setMicLevel(frame.level);
          if (frame.level > 0.16) {
            setMicHeardVoice(true);
          }
          micRafRef.current = requestAnimationFrame(loop);
        };
        micRafRef.current = requestAnimationFrame(loop);
      } catch (err) {
        stopMicTest();
        setMicError((err as Error)?.message || "未能获取麦克风权限，请检查浏览器地址栏设置");
      }
    },
    [micId, stopMicTest, onMicAnalyser],
  );

  const handleSelectMic = (nextId: string) => {
    setMicId(nextId);
    setMicHeardVoice(false);
    try {
      if (nextId) window.localStorage.setItem(PREFERRED_MIC_STORAGE_KEY, nextId);
      else window.localStorage.removeItem(PREFERRED_MIC_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    onMicDeviceChange?.(nextId);
    if (micActive) {
      void startMicTest(nextId);
    }
  };

  const playTestChime = async () => {
    if (chimePlaying) {
      stopChime();
      return;
    }
    stopChime();
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new Ctx();
      chimeCtxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume();

      const { outBus, speakerAnalyser } = createSpeakerBus(ctx, 1024);
      onSpeakerAnalyser?.(speakerAnalyser);
      setChimePlaying(true);

      // 温暖柔和的大九和弦琶音测试音（纯本地合成，离线可用）
      const notes = [523.25, 659.25, 783.99, 987.77];
      const now = ctx.currentTime + 0.03;
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.16);

        env.gain.setValueAtTime(0.0001, now + idx * 0.16);
        env.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.16 + 0.03);
        env.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.16 + 0.65);

        osc.connect(env);
        env.connect(outBus);
        osc.start(now + idx * 0.16);
        osc.stop(now + idx * 0.16 + 0.68);
      });

      chimeTimerRef.current = window.setTimeout(() => {
        stopChime();
      }, 1350);
    } catch {
      stopChime();
    }
  };

  const toggleCamera = async () => {
    if (camActive) {
      stopCamera();
      return;
    }
    setCamError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("当前页面环境不支持摄像头预览");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: "user" },
        audio: false,
      });
      camStreamRef.current = stream;
      setCamActive(true);
      setCamChecked(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      stopCamera();
      setCamError((err as Error)?.message || "未获得摄像头权限，这不会影响语音或文字面试");
    }
  };

  useEffect(() => {
    if (camActive && videoRef.current && camStreamRef.current) {
      videoRef.current.srcObject = camStreamRef.current;
    }
  }, [camActive]);

  const meterSegments = 16;

  return (
    <div className="cj-device-grid">
      {/* 1. 麦克风选择与实时电平测试 */}
      <section className="cj-device-section" aria-label="麦克风检测">
        <div className="cj-device-row">
          <div className="cj-device-title">
            <span aria-hidden="true">🎙</span>
            <span>麦克风与输入电平</span>
          </div>
          <button
            type="button"
            className="cj-device-pill-btn"
            onClick={() => (micActive ? stopMicTest() : void startMicTest())}
          >
            {micActive ? "停止测试 ■" : "测试麦克风"}
          </button>
        </div>

        <select
          aria-label="选择麦克风设备"
          className="cj-device-select"
          value={micId}
          onChange={(e) => handleSelectMic(e.target.value)}
        >
          <option value="">系统默认麦克风</option>
          {devices.map((d, idx) => (
            <option key={d.deviceId || idx} value={d.deviceId}>
              {d.label || `麦克风 ${idx + 1}`}
            </option>
          ))}
        </select>

        <div className="cj-device-meter" aria-hidden="true">
          {Array.from({ length: meterSegments }).map((_, idx) => {
            const threshold = (idx + 1) / meterSegments;
            const lit = micActive && micLevel >= threshold * 0.85;
            const peak = lit && idx >= meterSegments - 3;
            return (
              <i
                key={idx}
                className={peak ? "is-peak" : lit ? "is-lit" : ""}
              />
            );
          })}
        </div>

        <p className="cj-device-hint" role="status">
          {micError
            ? micError
            : micActive
              ? micHeardVoice
                ? "✓ 已检测到清晰人声，音量电平正常"
                : "请自然说一句「你好，能听到我的声音吗」观察绿色电平条…"
              : "点击「测试麦克风」确认收音设备与环境底噪。"}
        </p>
      </section>

      {/* 2. 扬声器测试音与音色试听 */}
      <section className="cj-device-section" aria-label="扬声器检测">
        <div className="cj-device-row">
          <div className="cj-device-title">
            <span aria-hidden="true">🔊</span>
            <span>扬声器与耳机输出</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="cj-device-pill-btn"
              onClick={() => void playTestChime()}
            >
              {chimePlaying ? "播放中 · 停止" : "播放测试音 ▷"}
            </button>
            {voicePreview && (
              <VoicePreview
                voice={voicePreview.voice}
                avatarId={voicePreview.avatarId}
                style={voicePreview.style}
                disabled={voicePreview.disabled}
                onSpeakerAnalyser={onSpeakerAnalyser}
              />
            )}
          </div>
        </div>
        <p className="cj-device-hint">
          建议佩戴耳机进行实时语音面试，可获得更干净的停顿检测与自然插话体验。
        </p>
      </section>

      {/* 3. 本机摄像头镜像确认 */}
      <section className="cj-device-section" aria-label="本机摄像头预览">
        <div className="cj-device-row">
          <div className="cj-device-title">
            <span aria-hidden="true">📷</span>
            <span>本机镜头仪态自检（可选）</span>
          </div>
          <button
            type="button"
            className="cj-device-pill-btn"
            aria-pressed={camActive}
            onClick={() => void toggleCamera()}
          >
            {camActive ? "关闭预览" : "开启本机预览"}
          </button>
        </div>

        {camActive && (
          <div className="cj-device-cam-box">
            <video ref={videoRef} autoPlay playsInline muted />
          </div>
        )}

        <div className="cj-device-privacy">
          <span aria-hidden="true">🔒</span>
          <span>仅本机显示，不上传、不录制、不计分</span>
        </div>

        {camError && (
          <p className="cj-device-hint" role="alert">
            {camError}
          </p>
        )}
      </section>

      {(onConfirm || onClose) && (
        <div className="cj-device-foot">
          {onClose && (
            <button
              type="button"
              className="cj-device-pill-btn"
              onClick={() => {
                stopMicTest();
                stopChime();
                stopCamera();
                onClose();
              }}
            >
              稍后再测
            </button>
          )}
          {onConfirm && (
            <button
              type="button"
              className="cj-device-pill-btn cj-device-pill-btn--primary"
              onClick={() => {
                const res: DeviceCheckResult = {
                  micDeviceId: micId,
                  cameraPreviewChecked: camChecked,
                };
                stopMicTest();
                stopChime();
                stopCamera();
                onConfirm(res);
              }}
            >
              {confirmText}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function DeviceCheckModal({
  open,
  title = "面试前设备自检",
  subtitle = "花 20 秒确认麦克风、耳机与本机画面，面试时更从容。",
  onClose,
  onConfirm,
  ...rest
}: DeviceCheckModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="cj-device-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="cj-device-modal">
        <div className="cj-device-head">
          <div>
            <h3>{title}</h3>
            <p>{subtitle}</p>
          </div>
          {onClose && (
            <button
              type="button"
              className="cj-device-close"
              aria-label="关闭设备检测"
              onClick={onClose}
            >
              ✕
            </button>
          )}
        </div>

        <DeviceCheckPanel
          {...rest}
          onClose={onClose}
          onConfirm={(res) => {
            onConfirm?.(res);
            onClose?.();
          }}
        />
      </div>
    </div>
  );
}
