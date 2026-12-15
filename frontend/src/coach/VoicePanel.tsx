import { useEffect, useRef, useState } from "react";
import { token } from "../api";
import { createMicAnalyser, createSpeakerBus } from "../avatar/audio";
import { PREFERRED_MIC_STORAGE_KEY } from "../avatar/DeviceCheckModal";
import { DeliveryTelemetryTracker, type DeliveryTelemetry } from "./deliveryTelemetry";
import { correctInterviewJargon } from "./jargonCorrector";
import "../avatar/voice-panels.css";

/** FR-VOICE-01..03: streaming captions, editable final text, mic choice/mute, barge-in, reconnect. */
export function VoicePanel({
  subjectId,
  kind,
  questionId,
  onTranscript,
  disabled = false,
  capturePaused = false,
  onActivity,
  onVoiceState,
  onSpeakerAnalyser,
  onMicAnalyser,
  onDeliveryTelemetry,
  onMicStream,
}: {
  subjectId: string;
  kind: "PRACTICE" | "SIMULATION" | "IMMERSIVE";
  questionId: string;
  onTranscript: (text: string) => void;
  disabled?: boolean;
  capturePaused?: boolean;
  onActivity?: () => void;
  onVoiceState?: (state: string) => void;
  onSpeakerAnalyser?: (analyser: AnalyserNode | null) => void;
  onMicAnalyser?: (analyser: AnalyserNode | null) => void;
  onDeliveryTelemetry?: (telemetry: DeliveryTelemetry | null) => void;
  onMicStream?: (stream: MediaStream | null) => void;
}) {
  const [consent, setConsent] = useState(false),
    [status, setStatus] = useState("未连接"),
    [partial, setPartial] = useState(""),
    [error, setError] = useState(""),
    [jargonHint, setJargonHint] = useState(""),
    [muted, setMuted] = useState(false),
    [devices, setDevices] = useState<MediaDeviceInfo[]>([]),
    [device, setDevice] = useState(() => {
      try {
        return localStorage.getItem(PREFERRED_MIC_STORAGE_KEY) || "";
      } catch {
        return "";
      }
    });
  const socket = useRef<WebSocket | null>(null),
    stream = useRef<MediaStream | null>(null),
    ctx = useRef<AudioContext | null>(null),
    outBus = useRef<GainNode | null>(null),
    sources = useRef<AudioBufferSourceNode[]>([]),
    nextAt = useRef(0),
    playChain = useRef(Promise.resolve()),
    generation = useRef(0),
    ready = useRef(false),
    mutedRef = useRef(false),
    session = useRef(0),
    callback = useRef(onTranscript),
    received = useRef(new Set<string>()),
    activeItem = useRef(""),
    rawPartialByItem = useRef(new Map<string, string>()),
    echoUntil = useRef(0),
    decoding = useRef(0);
  callback.current = onTranscript;
  const activityRef = useRef(onActivity),
    stateRef = useRef(onVoiceState),
    pausedRef = useRef(capturePaused),
    speakerAnalyserRef = useRef(onSpeakerAnalyser),
    micAnalyserRef = useRef(onMicAnalyser),
    deliveryRef = useRef(onDeliveryTelemetry),
    micStreamRef = useRef(onMicStream),
    telemetry = useRef(new DeliveryTelemetryTracker("VOICE_CLASSIC"));
  activityRef.current = onActivity;
  stateRef.current = onVoiceState;
  pausedRef.current = capturePaused;
  speakerAnalyserRef.current = onSpeakerAnalyser;
  micAnalyserRef.current = onMicAnalyser;
  deliveryRef.current = onDeliveryTelemetry;
  micStreamRef.current = onMicStream;
  useEffect(() => {
    telemetry.current.reset(performance.now());
    deliveryRef.current?.(null);
  }, [questionId]);
  useEffect(() => {
    onVoiceState?.(status === "正在听" ? "listening" : "idle");
  }, [status]);
  useEffect(() => {
    let mounted = true;
    const syncMics = () => {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      navigator.mediaDevices
        .enumerateDevices()
        .then((found) => {
          if (!mounted) return;
          const inputs = found.filter((d) => d.kind === "audioinput");
          setDevices(inputs);
          try {
            const pref = localStorage.getItem(PREFERRED_MIC_STORAGE_KEY) || "";
            if (pref && inputs.some((d) => d.deviceId === pref)) setDevice(pref);
          } catch {}
        })
        .catch(() => {});
    };
    syncMics();
    navigator.mediaDevices?.addEventListener?.("devicechange", syncMics);
    return () => {
      mounted = false;
      navigator.mediaDevices?.removeEventListener?.("devicechange", syncMics);
    };
  }, []);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const active = ["正在连接", "正在听", "已静音"].includes(status);
  function interrupt() {
    generation.current++;
    echoUntil.current = 0;
    sources.current.forEach((s) => {
      try {
        s.stop();
      } catch {}
    });
    sources.current = [];
    nextAt.current = 0;
    stateRef.current?.(ready.current ? "listening" : "idle");
    playChain.current = Promise.resolve();
    if (socket.current?.readyState === WebSocket.OPEN)
      socket.current.send(JSON.stringify({ type: "interrupt" }));
  }
  function stop() {
    session.current++;
    ready.current = false;
    interrupt();
    outBus.current = null;
    speakerAnalyserRef.current?.(null);
    micAnalyserRef.current?.(null);
    micStreamRef.current?.(null);
    socket.current?.close();
    socket.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    void ctx.current?.close();
    ctx.current = null;
    setStatus("未连接");
    setPartial("");
    setMuted(false);
    mutedRef.current = false;
  }
  useEffect(() => () => stop(), []);
  useEffect(() => {
    if (capturePaused) {
      if (activeItem.current) received.current.add(activeItem.current);
      setPartial("");
    }
  }, [capturePaused]);
  useEffect(() => {
    if (disabled) stop();
  }, [disabled]);
  useEffect(() => {
    interrupt();
    if (ready.current && socket.current?.readyState === WebSocket.OPEN)
      socket.current.send(JSON.stringify({ type: "speak" }));
  }, [questionId]);
  async function play(audio: string) {
    const gen = generation.current;
    const audioCtx = ctx.current;
    if (!audioCtx) return;
    const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
    const decoded = await audioCtx.decodeAudioData(bytes.buffer);
    if (gen !== generation.current || audioCtx.state === "closed") return;
    const source = audioCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(outBus.current || audioCtx.destination);
    const at = Math.max(audioCtx.currentTime + 0.03, nextAt.current);
    nextAt.current = at + decoded.duration;
    sources.current.push(source);
    stateRef.current?.("speaking");
    source.onended = () => {
      sources.current = sources.current.filter((x) => x !== source);
      if (!sources.current.length) {
        echoUntil.current = performance.now() + 350;
        stateRef.current?.("listening");
      }
    };
    source.start(at);
  }
  async function connect() {
    if (!consent || disabled) return;
    stop();
    const current = session.current;
    setStatus("正在连接");
    setError("");
    received.current.clear();
    rawPartialByItem.current.clear();
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error("当前页面无法使用麦克风，请通过本机地址或HTTPS打开");
      const input = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: device ? { exact: device } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
        },
      });
      if (current !== session.current) {
        input.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = input;
      micStreamRef.current?.(input);
      setDevices(
        (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === "audioinput",
        ),
      );
      const audioCtx = new AudioContext({ sampleRate: 16000 });
      ctx.current = audioCtx;
      await audioCtx.resume();
      await audioCtx.audioWorklet.addModule("/audio-capture.js");
      if (current !== session.current) return;
      const { outBus: bus, speakerAnalyser } = createSpeakerBus(audioCtx, 1024);
      outBus.current = bus;
      const source = audioCtx.createMediaStreamSource(input),
        worklet = new AudioWorkletNode(audioCtx, "interview-capture"),
        zero = audioCtx.createGain();
      zero.gain.value = 0;
      source.connect(worklet);
      worklet.connect(zero);
      zero.connect(audioCtx.destination);
      const micAnalyser = createMicAnalyser(audioCtx, source, 1024);
      speakerAnalyserRef.current?.(speakerAnalyser);
      micAnalyserRef.current?.(micAnalyser);
      const ws = new WebSocket(
        `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws/coach/voice`,
      );
      socket.current = ws;
      const timeout = window.setTimeout(() => {
        if (!ready.current && current === session.current) {
          stop();
          setError("语音连接超时，可重新连接或文字作答");
        }
      }, 20000);
      ws.onopen = () =>
        ws.send(
          JSON.stringify({
            type: "start",
            token: token(),
            subjectId,
            kind,
            consent: true,
          }),
        );
      worklet.port.onmessage = (e) => {
        if (
          disabledRef.current ||
          !ready.current ||
          ws.readyState !== WebSocket.OPEN ||
          mutedRef.current ||
          ws.bufferedAmount > 128000
        )
          return;
        // FR-IMM-03: keep the ASR clock moving while waiting, so a manual submit
        // cannot leave an unfinished audio segment to reappear in the next turn.
        const blocked =
          pausedRef.current ||
          sources.current.length > 0 ||
          decoding.current > 0 ||
          performance.now() < echoUntil.current;
        if (!blocked) {
          telemetry.current.markQuestionEnded(performance.now());
        }
        telemetry.current.feed(e.data.rms, performance.now(), blocked);
        const bytes = blocked
          ? new Uint8Array(e.data.pcm.byteLength)
          : new Uint8Array(e.data.pcm);
        let binary = "";
        bytes.forEach((b) => (binary += String.fromCharCode(b)));
        ws.send(JSON.stringify({ type: "audio", audio: btoa(binary) }));
      };
      ws.onmessage = (e) => {
        if (current !== session.current) return;
        const event = JSON.parse(e.data);
        if (event.type === "ready") {
          clearTimeout(timeout);
          ready.current = true;
          setStatus("正在听");
          ws.send(JSON.stringify({ type: "speak" }));
        } else if (event.type === "transcript.partial") {
          activeItem.current = event.itemId || "";
          if (pausedRef.current && activeItem.current)
            received.current.add(activeItem.current);
          if (!pausedRef.current && !received.current.has(activeItem.current)) {
            setPartial(event.text);
            if (activeItem.current && typeof event.text === "string") {
              const prevRaw = rawPartialByItem.current.get(activeItem.current) || "";
              if (event.text.length >= prevRaw.length) {
                rawPartialByItem.current.set(activeItem.current, event.text);
              }
            }
            activityRef.current?.();
          }
        } else if (event.type === "transcript.final") {
          setPartial("");
          const item = event.itemId || event.text;
          const seen = received.current.has(item);
          received.current.add(item);
          const preCommitRaw = event.itemId ? rawPartialByItem.current.get(event.itemId) || "" : "";
          if (event.itemId) rawPartialByItem.current.delete(event.itemId);
          if (!pausedRef.current && event.text && !seen) {
            const fillerRe = /(?:嗯+|呃+|啊+|那个|就是说|怎么说呢|然后的话)/g;
            const rawFillers = (preCommitRaw.match(fillerRe) || []).length;
            const finalFillers = (String(event.text).match(fillerRe) || []).length;
            telemetry.current.appendRawTranscript(rawFillers > finalFillers ? preCommitRaw : event.text);
            deliveryRef.current?.(telemetry.current.snapshot(performance.now()));
            const { corrected, replacements } = correctInterviewJargon(event.text);
            if (replacements.length > 0) {
              setJargonHint(
                `已自动校对术语：${replacements
                  .slice(0, 3)
                  .map((r) => `${r.from}→${r.to}`)
                  .join("、")}`,
              );
            }
            callback.current(corrected);
          }
        } else if (event.type === "speech.started") {
          if (!sources.current.length) activityRef.current?.();
        } else if (event.type === "audio.delta") {
          const gen = generation.current;
          decoding.current++;
          playChain.current = playChain.current
            .then(() =>
              gen === generation.current ? play(event.audio) : undefined,
            )
            .catch(() => setError("朗读播放失败，可以继续阅读问题"))
            .finally(() => {
              decoding.current--;
            });
        } else if (event.type === "error") setError(event.message);
        else if (event.type === "provider.closed" && ready.current) {
          /* TTS sockets close normally after each question. */
        }
      };
      ws.onclose = () => {
        clearTimeout(timeout);
        if (current !== session.current) return;
        stop();
        setStatus("连接已断开");
        setError(
          (prev) => prev || "语音已断开，已转写文字保留。可以重新连接。",
        );
      };
      ws.onerror = () => setError("语音连接失败，请重连或使用文字");
    } catch (e) {
      if (current === session.current) {
        stop();
        setError((e as Error).message || "无法开启麦克风");
      }
    }
  }
  function toggleMute() {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    stream.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setStatus(next ? "已静音" : "正在听");
  }
  return (
    <section
      className={`co-voice-panel cj-warm-voice-card ${active ? "active" : ""}`}
      aria-label="实时语音面试"
    >
      <div className="co-voice-title">
        <span className="co-wave" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} style={{ animationDelay: `${i * 0.12}s` }} />
          ))}
        </span>
        <div>
          <strong>语音转写与朗读</strong>
          <small role="status">{status} · 完整听题，点击按钮可打断</small>
        </div>
      </div>
      {!active && (
        <>
          <label className="co-consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            同意将麦克风声音发送给语音服务进行实时转写，并在本机提取停顿与流畅度指标；本系统不保存原始音频。
          </label>
          {devices.length > 0 && (
            <label>
              麦克风
              <select
                value={device}
                onChange={(e) => {
                  setDevice(e.target.value);
                  try {
                    localStorage.setItem(PREFERRED_MIC_STORAGE_KEY, e.target.value);
                  } catch {}
                }}
              >
                <option value="">系统默认</option>
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || "麦克风"}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      <div className="co-button-row">
        {active ? (
          <>
            <button
              type="button"
              className="co-btn"
              disabled={!ready.current}
              onClick={toggleMute}
            >
              {muted ? "取消静音" : "麦克风静音"}
            </button>
            <button
              type="button"
              className="co-btn"
              onClick={() => {
                interrupt();
                socket.current?.send(JSON.stringify({ type: "speak" }));
              }}
            >
              重听问题
            </button>
            <button type="button" className="co-btn" onClick={interrupt}>
              打断朗读
            </button>
            <button type="button" className="co-btn" onClick={stop}>
              关闭语音
            </button>
          </>
        ) : (
          <button
            type="button"
            className="co-btn primary"
            disabled={!consent || disabled}
            onClick={() => void connect()}
          >
            {status === "连接已断开" ? "重新连接" : "开启语音面试"}
          </button>
        )}
      </div>
      {partial && (
        <p className="co-live" aria-live="polite">
          {partial}
          <span className="co-caption-cursor">▍</span>
        </p>
      )}
      {jargonHint && (
        <p className="co-fineprint" aria-live="polite">
          {jargonHint}
        </p>
      )}
      {error && (
        <p className="co-error" role="alert">
          {error}
        </p>
      )}
      <p className="co-fineprint">
        {kind === "IMMERSIVE"
          ? "自动接话开启后，字幕定稿并停顿片刻即发送；需要更多时间时可选择暂停自动接话。"
          : "说完后稍候字幕定稿。文字会加入回答框，可修改后提交；关闭语音前请确认最后一句已出现。"}
      </p>
    </section>
  );
}
