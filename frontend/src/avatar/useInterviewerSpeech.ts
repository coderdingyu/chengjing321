import { useCallback, useEffect, useRef, useState } from "react";
import { api, token } from "../api";
import { createSpeakerBus } from "./audio";

export const SPEECH_PREF_KEY = "chengjing.interviewerSpeech";
const SPEECH_PREF_EVENT = "chengjing:speech-pref-change";

interface SpeakEndpointResponse {
  configured?: boolean;
  audio?: string;
  format?: string;
  sampleRate?: number;
  text?: string;
}

export interface SpeakOptions {
  /** 指定服务端面试官消息 ID；不传则朗读最新一条面试官发言或当前题目 */
  messageId?: string;
  /** 当后端未配置语音服务且未返回 text 时的兜底朗读文本 */
  fallbackText?: string;
}

export interface UseInterviewerSpeechOptions {
  /** 沉浸面试场次 ID */
  sessionId?: string;
  /** 后端返回 configured:false 时是否启用浏览器原生 speechSynthesis + 模拟口型兜底（默认 true） */
  browserTtsFallback?: boolean;
  /** 状态变化回调（speaking 开始传 "speaking"，结束传 "idle"） */
  onStateChange?: (state: "speaking" | "idle") => void;
}

export interface UseInterviewerSpeechResult {
  /** 是否开启自动/手动面试官语音播报（持久化于 localStorage） */
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  toggleEnabled: () => void;
  /** 是否正在请求音频 */
  loading: boolean;
  /** 是否正在播报面试官语音 */
  speaking: boolean;
  /** 当前播报是否由浏览器 speechSynthesis + 模拟包络驱动 */
  simulated: boolean;
  /** 面试官输出总线 AnalyserNode（连接至 InterviewerAvatar 的 speakerAnalyser） */
  analyser: AnalyserNode | null;
  /** 最近一次播报的提示或错误信息 */
  error: string;
  /** 触发朗读（可传 messageId 字符串或 SpeakOptions 对象） */
  speak: (target?: string | SpeakOptions) => Promise<void>;
  /** 立即停止当前播报 */
  stop: () => void;
}

function readSpeechPref(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(SPEECH_PREF_KEY);
    return raw === null ? true : raw !== "false" && raw !== "0";
  } catch {
    return true;
  }
}

function hasContainerHeader(bytes: Uint8Array, format?: string): boolean {
  const fmt = (format || "").toLowerCase();
  if (fmt === "pcm16" || fmt === "pcm" || fmt === "s16le") return false;
  if (fmt === "wav" || fmt === "mp3" || fmt === "ogg" || fmt === "aac") return true;
  if (bytes.length >= 4) {
    // "RIFF" (WAV), "OggS", "fLaC", "ID3"
    if (
      (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) ||
      (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) ||
      (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) ||
      (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    ) {
      return true;
    }
  }
  return false;
}

function decodePcm16Buffer(
  ctx: AudioContext,
  bytes: Uint8Array,
  sampleRate = 24000,
): AudioBuffer {
  const sampleCount = Math.floor(bytes.byteLength / 2);
  if (sampleCount <= 0) {
    throw new Error("语音音频数据为空");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const buffer = ctx.createBuffer(1, sampleCount, sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    channel[i] = view.getInt16(i * 2, true) / 32768;
  }
  return buffer;
}

/**
 * 文字 / 经典模式下的面试官语音朗读与 `AnalyserNode` 口型驱动 Hook。
 * - 调用 `POST /api/v1/immersive/{id}/speak`
 * - 支持 WAV 容器解码与 24kHz PCM16 直解，经 `GainNode -> AnalyserNode -> destination` 驱动口型
 * - 当后端返回 `configured: false` 时无缝降级为浏览器 `speechSynthesis` + 模拟元音包络
 */
export function useInterviewerSpeech({
  sessionId,
  browserTtsFallback = true,
  onStateChange,
}: UseInterviewerSpeechOptions = {}): UseInterviewerSpeechResult {
  const [enabled, setEnabledState] = useState<boolean>(readSpeechPref);
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [simulated, setSimulated] = useState(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [error, setError] = useState("");

  const genRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const ttsTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onStateRef = useRef(onStateChange);
  onStateRef.current = onStateChange;

  useEffect(() => {
    const sync = () => setEnabledState(readSpeechPref());
    window.addEventListener(SPEECH_PREF_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SPEECH_PREF_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const stop = useCallback(() => {
    genRef.current++;
    abortRef.current?.abort();
    abortRef.current = null;

    if (ttsTimerRef.current !== null) {
      window.clearTimeout(ttsTimerRef.current);
      ttsTimerRef.current = null;
    }

    if (sourceRef.current) {
      sourceRef.current.onended = null;
      try {
        sourceRef.current.stop();
      } catch {
        /* already stopped */
      }
      sourceRef.current = null;
    }

    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }

    if (mountedRef.current) {
      setLoading(false);
      setSpeaking(false);
      setSimulated(false);
      setAnalyser(null);
    }
    onStateRef.current?.("idle");
  }, []);

  const setEnabled = useCallback(
    (next: boolean) => {
      setEnabledState(next);
      try {
        window.localStorage.setItem(SPEECH_PREF_KEY, String(next));
      } catch {
        /* ignore */
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(SPEECH_PREF_EVENT));
      }
      if (!next) stop();
    },
    [stop],
  );

  const toggleEnabled = useCallback(() => {
    setEnabled(!readSpeechPref());
  }, [setEnabled]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stop();
    };
  }, [sessionId, stop]);

  const speakWithBrowserTts = useCallback(
    (text: string, gen: number): boolean => {
      const clean = text.trim();
      if (
        !browserTtsFallback ||
        !clean ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        typeof SpeechSynthesisUtterance === "undefined"
      ) {
        return false;
      }

      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = "zh-CN";
        utter.rate = 1.03;
        const voices = window.speechSynthesis.getVoices?.() || [];
        const zhVoice =
          voices.find((v) => v.lang === "zh-CN" && v.localService) ||
          voices.find((v) => v.lang.toLowerCase().startsWith("zh"));
        if (zhVoice) utter.voice = zhVoice;

        const finish = () => {
          if (gen !== genRef.current) return;
          if (ttsTimerRef.current !== null) {
            window.clearTimeout(ttsTimerRef.current);
            ttsTimerRef.current = null;
          }
          if (mountedRef.current) {
            setSpeaking(false);
            setSimulated(false);
          }
          onStateRef.current?.("idle");
        };

        utter.onend = finish;
        utter.onerror = finish;

        if (mountedRef.current) {
          setLoading(false);
          setSimulated(true);
          setSpeaking(true);
        }
        onStateRef.current?.("speaking");
        window.speechSynthesis.speak(utter);

        // 安全兜底超时，防止个别浏览器 speechSynthesis 不触发 onend
        const estMs = Math.min(60000, Math.max(4000, clean.length * 320));
        ttsTimerRef.current = window.setTimeout(finish, estMs);
        return true;
      } catch {
        return false;
      }
    },
    [browserTtsFallback],
  );

  const speak = useCallback(
    async (target?: string | SpeakOptions): Promise<void> => {
      if (!sessionId) return;
      const opts: SpeakOptions =
        typeof target === "string" ? { messageId: target } : target ?? {};

      stop();
      const gen = ++genRef.current;
      setError("");
      setLoading(true);

      const abort = new AbortController();
      abortRef.current = abort;

      try {
        // 在用户手势同步栈内提前初始化 AudioContext，满足浏览器自动播放策略
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new Ctx({ sampleRate: 24000 });
        ctxRef.current = ctx;
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }

        const payload = opts.messageId ? { messageId: opts.messageId } : {};

        // 优先走低延迟 NDJSON 流式播报接口（首句返回即刻开播，避免等待整段合成）
        const authToken = token();
        const streamRes = await fetch(`/api/v1/immersive/${sessionId}/speak-stream`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify(payload),
          signal: abort.signal,
        }).catch(() => null);

        if (
          streamRes &&
          streamRes.ok &&
          streamRes.body &&
          (streamRes.headers.get("content-type") || "").includes("ndjson")
        ) {
          if (ctx.state === "suspended") await ctx.resume();
          const { outBus, speakerAnalyser } = createSpeakerBus(ctx, 1024);
          const reader = streamRes.body.getReader();
          const decoder = new TextDecoder();
          let buf = "";
          let nextAt = 0;
          let activeSources = 0;
          let streamFinished = false;
          let startedPlayback = false;
          let fallbackToLegacy = false;
          let fallbackTextFromStream = "";
          let sampleRate = 24000;
          let format = "wav";

          const finishIfDone = () => {
            if (streamFinished && activeSources === 0 && gen === genRef.current) {
              stop();
            }
          };

          let decodeChain = Promise.resolve();

          while (true) {
            const { value, done } = await reader.read();
            if (!mountedRef.current || gen !== genRef.current) return;
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split("\n");
            buf = lines.pop() ?? "";
            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line) continue;
              let ev: Record<string, unknown>;
              try {
                ev = JSON.parse(line);
              } catch {
                continue;
              }
              if (ev.type === "fallback") {
                fallbackToLegacy = true;
                fallbackTextFromStream = String(ev.text || "");
                break;
              }
              if (ev.type === "meta") {
                sampleRate = Number(ev.sampleRate || 24000);
                format = String(ev.format || "wav");
              } else if (ev.type === "audio.delta" && typeof ev.audio === "string" && ev.audio) {
                const chunkB64 = ev.audio;
                decodeChain = decodeChain.then(async () => {
                  if (!mountedRef.current || gen !== genRef.current) return;
                  const binary = atob(chunkB64);
                  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
                  let buffer: AudioBuffer;
                  if (hasContainerHeader(bytes, format)) {
                    try {
                      buffer = await ctx.decodeAudioData(
                        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
                      );
                    } catch {
                      buffer = decodePcm16Buffer(ctx, bytes, sampleRate);
                    }
                  } else {
                    buffer = decodePcm16Buffer(ctx, bytes, sampleRate);
                  }
                  if (!mountedRef.current || gen !== genRef.current) return;
                  const src = ctx.createBufferSource();
                  src.buffer = buffer;
                  src.connect(outBus);
                  sourceRef.current = src;
                  if (!startedPlayback) {
                    startedPlayback = true;
                    setLoading(false);
                    setSimulated(false);
                    setAnalyser(speakerAnalyser);
                    setSpeaking(true);
                    onStateRef.current?.("speaking");
                  }
                  const startAt = Math.max(ctx.currentTime + 0.02, nextAt);
                  nextAt = startAt + buffer.duration;
                  activeSources += 1;
                  src.onended = () => {
                    activeSources = Math.max(0, activeSources - 1);
                    finishIfDone();
                  };
                  src.start(startAt);
                });
              } else if (ev.type === "error") {
                fallbackToLegacy = true;
                break;
              }
            }
            if (fallbackToLegacy) break;
          }

          await decodeChain;
          if (!mountedRef.current || gen !== genRef.current) return;
          streamFinished = true;
          if (startedPlayback) {
            finishIfDone();
            return;
          }
          // Streaming returned fallback or zero audio chunks: fall through to /speak (e.g. Live-only or offline browser TTS)
          if (fallbackTextFromStream && !opts.fallbackText) {
            opts.fallbackText = fallbackTextFromStream;
          }
        }

        const res = await api<SpeakEndpointResponse>(
          `/immersive/${sessionId}/speak`,
          {
            method: "POST",
            body: JSON.stringify(payload),
            signal: abort.signal,
          },
        );

        if (!mountedRef.current || gen !== genRef.current) return;

        // 离线 / 未配置语音 Key：关闭空 AudioContext 并优雅降级浏览器语音合成 + 模拟口型
        if (res.configured === false || !res.audio) {
          void ctx.close().catch(() => {});
          ctxRef.current = null;
          const fallbackText = res.text || opts.fallbackText || "";
          if (!speakWithBrowserTts(fallbackText, gen) && mountedRef.current) {
            setLoading(false);
          }
          return;
        }

        if (ctx.state === "suspended") {
          await ctx.resume();
        }
        if (!mountedRef.current || gen !== genRef.current) return;

        const binary = atob(res.audio);
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        const sampleRate = res.sampleRate || 24000;

        let buffer: AudioBuffer;
        if (hasContainerHeader(bytes, res.format)) {
          try {
            const copy = bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength,
            );
            buffer = await ctx.decodeAudioData(copy);
          } catch {
            buffer = decodePcm16Buffer(ctx, bytes, sampleRate);
          }
        } else {
          buffer = decodePcm16Buffer(ctx, bytes, sampleRate);
        }

        if (!mountedRef.current || gen !== genRef.current) return;

        const { outBus, speakerAnalyser } = createSpeakerBus(ctx, 1024);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(outBus);
        sourceRef.current = source;

        setLoading(false);
        setSimulated(false);
        setAnalyser(speakerAnalyser);
        setSpeaking(true);
        onStateRef.current?.("speaking");

        source.onended = () => {
          if (gen === genRef.current) {
            stop();
          }
        };
        source.start(ctx.currentTime + 0.02);
      } catch (err) {
        if (abort.signal.aborted || gen !== genRef.current) return;
        stop();
        // 请求异常时若提供了兜底文本，尝试浏览器 TTS 平顺接管
        if (opts.fallbackText && speakWithBrowserTts(opts.fallbackText, genRef.current)) {
          return;
        }
        if (mountedRef.current) {
          setError((err as Error)?.message || "语音播报暂不可用");
        }
      }
    },
    [sessionId, stop, speakWithBrowserTts],
  );

  return {
    enabled,
    setEnabled,
    toggleEnabled,
    loading,
    speaking,
    simulated,
    analyser,
    error,
    speak,
    stop,
  };
}
