import { useEffect, useRef, useState } from "react";
import { api, token } from "../api";
import { Link } from "react-router-dom";
import { LiveTurnGate, audiblePosition, type InterruptionMode, type PlaybackItem } from "./liveTurnGate";
import type { InterviewerProfile } from "./interviewerProfiles";
import { createMicAnalyser, createSpeakerBus } from "../avatar/audio";
import { PREFERRED_MIC_STORAGE_KEY } from "../avatar/DeviceCheckModal";
import { DeliveryTelemetryTracker } from "./deliveryTelemetry";
import "../avatar/voice-panels.css";

type Config = { configured: boolean; provider: string; providerName: string; model: string; inputSampleRate: number; autoOpening: boolean; note: string; voices: { id: string; name: string }[] };
export type StopLive = () => Promise<void>;
export type ResumeLive = (profile?: InterviewerProfile, round?: number) => Promise<void>;

/** FR-LIVE-01..07: native speech, consent, patient turn taking and per-provider capture. */
export function LivePanel({ interviewStyle, interviewerProfile, round, hasRoundConfigs, subjectId, disabled, deliveryExempt = false, onChange, onState, onActive, onCaption, stopRef, resumeRef, onSpeakerAnalyser, onMicAnalyser, onMicStream }: {
  interviewerProfile?: InterviewerProfile; round?: number; hasRoundConfigs?: boolean;
  interviewStyle?: string; subjectId: string; disabled: boolean; deliveryExempt?: boolean; onChange: () => void; onState: (state: string) => void;
  onActive: (active: boolean) => void; onCaption: (text: string) => void; stopRef: React.MutableRefObject<StopLive | undefined>; resumeRef: React.MutableRefObject<ResumeLive | undefined>;
  onSpeakerAnalyser?: (analyser: AnalyserNode | null) => void;
  onMicAnalyser?: (analyser: AnalyserNode | null) => void;
  onMicStream?: (stream: MediaStream | null) => void;
}) {
  const [config, setConfig] = useState<Config>(), [consent, setConsent] = useState(false), [status, setStatus] = useState("未连接"), [error, setError] = useState("");
  const [muted, setMuted] = useState(false), [voice, setVoice] = useState(""), [device, setDevice] = useState(() => { try { return localStorage.getItem(PREFERRED_MIC_STORAGE_KEY) || ""; } catch { return ""; } }), [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [allowInterviewerInterrupt, setAllowInterviewerInterrupt] = useState(false);
  const [mode, setMode] = useState<InterruptionMode>("complete"), [phase, setPhase] = useState("idle");
  const [pttHeld, setPttHeld] = useState(false);
  const gate = useRef(new LiveTurnGate()), telemetry = useRef(new DeliveryTelemetryTracker("VOICE_LIVE")), responding = useRef(false), response = useRef(""), session = useRef(0), socket = useRef<WebSocket>();
  const stream = useRef<MediaStream>(), audio = useRef<AudioContext>(), outBus = useRef<GainNode>(), sources = useRef(new Set<AudioBufferSourceNode>());
  const nextAt = useRef(0), ready = useRef(false), mute = useRef(false), items = useRef(new Map<string, PlaybackItem>());
  const discard = useRef(new Set<string>()), discardedResponses = useRef(new Set<string>()), partial = useRef(""), changeTimer = useRef<number>(), connectTimer = useRef<number>();
  const phaseRef = useRef("idle"), handlers = useRef({ onChange, onState, onActive, onCaption, onSpeakerAnalyser, onMicAnalyser, onMicStream });
  handlers.current = { onChange, onState, onActive, onCaption, onSpeakerAnalyser, onMicAnalyser, onMicStream };
  const active = status === "连接中" || status === "已连接";
  const selectedVoice = hasRoundConfigs && config ? interviewerProfile?.voices[config.provider] || "" : voice;
  function state(value: string) { if (phaseRef.current === value) return; phaseRef.current = value; setPhase(value); handlers.current.onState(value); }
  function send(event: object) { if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(event)); }
  function clearPlayback() {
    sources.current.forEach(s => { s.onended = null; try { s.stop(); } catch {} }); sources.current.clear(); nextAt.current = 0;
  }
  function interrupt() {
    if (!responding.current && !sources.current.size) return;
    const position = audiblePosition(items.current, audio.current?.currentTime || 0);
    if (response.current) discardedResponses.current.add(response.current);
    for (const [id, item] of items.current) if (item.segments.some(s => s.start + s.duration > (audio.current?.currentTime || 0))) discard.current.add(id);
    send({ type: "interrupt", ...position }); clearPlayback(); responding.current = false; gate.current.manual(); telemetry.current.reset(performance.now());
    partial.current = ""; handlers.current.onCaption(""); state("interrupted"); window.setTimeout(() => { if (phaseRef.current === "interrupted") state("listening"); }, 900);
  }
  async function stop() {
    session.current++; ready.current = false; responding.current = false; gate.current = new LiveTurnGate(mode); setPttHeld(false); telemetry.current.reset(null); response.current = "";
    clearTimeout(connectTimer.current); clearTimeout(changeTimer.current); clearPlayback();
    outBus.current = undefined; handlers.current.onSpeakerAnalyser?.(null); handlers.current.onMicAnalyser?.(null); handlers.current.onMicStream?.(null);
    const ws = socket.current; socket.current = undefined; stream.current?.getTracks().forEach(t => t.stop()); stream.current = undefined;
    void audio.current?.close(); audio.current = undefined; setStatus("未连接"); setMuted(false); mute.current = false;
    state("idle"); handlers.current.onActive(false); handlers.current.onCaption("");
    if (ws && ws.readyState < 2) await new Promise<void>(resolve => {
      const timeout = window.setTimeout(() => { ws.close(); resolve(); }, 2500);
      ws.addEventListener("close", () => { clearTimeout(timeout); resolve(); }, { once: true });
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "stop" })); else ws.close();
    });
  }
  stopRef.current = stop; resumeRef.current = connect;
  useEffect(() => {
    let mounted = true;
    const refresh = () => { if (socket.current) return; api<Config>("/immersive/live/status").then(c => { if (!mounted) return; setConfig(c); setVoice(v => c.voices.some(x => x.id === v) ? v : c.voices[0]?.id || ""); setConsent(false); }).catch(e => mounted && setError(e.message)); };
    const syncMics = () => {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      navigator.mediaDevices.enumerateDevices().then(found => {
        if (!mounted) return;
        const inputs = found.filter(d => d.kind === "audioinput");
        setDevices(inputs);
        try {
          const pref = localStorage.getItem(PREFERRED_MIC_STORAGE_KEY) || "";
          if (pref && inputs.some(d => d.deviceId === pref)) setDevice(pref);
        } catch {}
      }).catch(() => {});
    };
    refresh(); syncMics();
    window.addEventListener("model-settings-changed", refresh);
    navigator.mediaDevices?.addEventListener?.("devicechange", syncMics);
    return () => { mounted = false; window.removeEventListener("model-settings-changed", refresh); navigator.mediaDevices?.removeEventListener?.("devicechange", syncMics); void stop(); stopRef.current = undefined; resumeRef.current = undefined; };
  }, []);
  useEffect(() => { if (disabled) void stop(); }, [disabled]);
  function pressPtt() {
    if (!active || !ready.current || mode !== "ptt" || mute.current) return;
    if (gate.current.pttPressed) return;
    if (responding.current || sources.current.size > 0) interrupt();
    gate.current.setPtt(true);
    setPttHeld(true);
    telemetry.current.markQuestionEnded(performance.now());
    state("answering");
  }
  function releasePtt() {
    if (!gate.current.pttPressed) return;
    gate.current.setPtt(false);
    setPttHeld(false);
    if (phaseRef.current === "answering") state("listening");
  }
  useEffect(() => {
    if (!active || mode !== "ptt") {
      if (gate.current.pttPressed) { gate.current.setPtt(false); setPttHeld(false); }
      return;
    }
    const isEditable = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat && !isEditable(e.target)) {
        e.preventDefault();
        pressPtt();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isEditable(e.target)) {
        e.preventDefault();
        releasePtt();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releasePtt);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releasePtt);
    };
  }, [active, mode]);
  function play(base64: string, itemId: string) {
    const ctx = audio.current; if (!ctx || discard.current.has(itemId)) return;
    const binary = atob(base64); if (binary.length % 2) throw new Error("音频格式无效");
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0)), view = new DataView(bytes.buffer), buffer = ctx.createBuffer(1, bytes.length / 2, 24000), samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
    const source = ctx.createBufferSource(); source.buffer = buffer; source.connect(outBus.current || ctx.destination);
    const start = Math.max(ctx.currentTime + .025, nextAt.current); if (start - ctx.currentTime > 25) throw new Error("声音缓冲过长，请重新连接");
    nextAt.current = start + buffer.duration; const previous = items.current.get(itemId);
    items.current.set(itemId, { start: previous?.start ?? start, duration: (previous?.duration || 0) + buffer.duration, segments: [...(previous?.segments || []), { start, duration: buffer.duration }] });
    sources.current.add(source); state("speaking");
    source.onended = () => { sources.current.delete(source); if (!sources.current.size) { const now = performance.now(); gate.current.playbackEnded(now); if (!responding.current) telemetry.current.markQuestionEnded(now); state(responding.current ? "thinking" : "settling"); } };
    source.start(start);
  }
  async function connect(nextProfile = interviewerProfile, nextRound = round) {
    if (!consent || disabled || !config?.configured || socket.current) return;
    const connectingVoice = hasRoundConfigs ? nextProfile?.voices[config.provider] || "" : voice;
    if (!config.voices.some(v=>v.id===connectingVoice)) { setError("本轮音色不适用于当前供应商，请暂停面试并重新选择音色。"); return; }
    await stop(); const gen = session.current; setError(""); setStatus("连接中"); handlers.current.onActive(true);
    items.current.clear(); discard.current.clear(); discardedResponses.current.clear(); partial.current = "";
    gate.current = new LiveTurnGate(mode, config.inputSampleRate); if (config.autoOpening) gate.current.begin();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("请使用本机地址或 HTTPS，并允许麦克风权限");
      const input = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: device ? { exact: device } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (gen !== session.current) { input.getTracks().forEach(t => t.stop()); return; } stream.current = input; handlers.current.onMicStream?.(input);
      const found = await navigator.mediaDevices.enumerateDevices(); if (gen !== session.current) return; setDevices(found.filter(d => d.kind === "audioinput"));
      const ctx = new AudioContext({ sampleRate: 24000 }); audio.current = ctx; await ctx.resume(); await ctx.audioWorklet.addModule("/audio-capture.js"); if (gen !== session.current) return;
      const { outBus: bus, speakerAnalyser } = createSpeakerBus(ctx, 1024); outBus.current = bus;
      const capture = new AudioWorkletNode(ctx, "interview-capture", { processorOptions: { sampleRate: config.inputSampleRate } }), zero = ctx.createGain();
      zero.gain.value = 0; const micSource = ctx.createMediaStreamSource(input); micSource.connect(capture); capture.connect(zero); zero.connect(ctx.destination);
      const micAnalyser = createMicAnalyser(ctx, micSource, 1024);
      handlers.current.onSpeakerAnalyser?.(speakerAnalyser); handlers.current.onMicAnalyser?.(micAnalyser);
      const ws = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws/coach/live`); socket.current = ws;
      connectTimer.current = window.setTimeout(() => { if (gen === session.current && !ready.current) { void stop(); setError("Live 连接超时，请重新连接或使用原语音模式"); } }, 22000);
      ws.onopen = () => ws.send(JSON.stringify({ type: "start", token: token(), subjectId, consent: true, voice: connectingVoice, allowInterviewerInterrupt, deliveryExempt, expectedRound: nextRound, expectedProvider: config.provider, expectedModel: config.model }));
      capture.port.onmessage = e => {
        if (gen !== session.current || !ready.current || mute.current || ws.readyState !== WebSocket.OPEN) return;
        if (ws.bufferedAmount > 192000) { void stop(); setError("网络发送积压，已停止采集。请检查网络后重连。"); return; }
        const now = performance.now();
        const isBlocked = gate.current.blocked(sources.current.size > 0, now);
        if (phaseRef.current === "settling" && !isBlocked) { telemetry.current.markQuestionEnded(now); state("listening"); }
        telemetry.current.feed(e.data.rms, now, isBlocked || mute.current);
        const result = gate.current.frame(new Uint8Array(e.data.pcm), e.data.rms, sources.current.size > 0, now);
        if (result.interrupt) interrupt();
        for (const bytes of result.frames) { let text = ""; bytes.forEach(b => text += String.fromCharCode(b)); ws.send(JSON.stringify({ type: "audio", audio: btoa(text) })); }
      };
      ws.onmessage = e => {
        if (gen !== session.current) return;
        try {
          const event = JSON.parse(e.data);
          if (event.responseId && discardedResponses.current.has(event.responseId) && event.type !== "response.done") return;
          switch (event.type) {
            case "ready":
              if (event.inputSampleRate !== config.inputSampleRate) throw new Error("语音配置已改变，请刷新后重新连接");
              clearTimeout(connectTimer.current); ready.current = true; setStatus("已连接"); telemetry.current.reset(event.autoOpening ? null : performance.now()); state(event.autoOpening ? "thinking" : "listening"); break;
            case "audio.delta": play(event.audio, event.itemId); break;
            // A server VAD notification is evidence of input, NOT permission to cancel output.
            case "speech.started": if (!sources.current.size && !responding.current) state("answering"); break;
            case "speech.stopped": {
              const snap = telemetry.current.snapshot(performance.now());
              if (snap) { send({ type: "delivery.telemetry", telemetry: snap }); telemetry.current.reset(null); }
              if (!sources.current.size) state("thinking");
              break;
            }
            case "interviewer.partial": if (!discard.current.has(event.itemId)) { partial.current += event.delta; handlers.current.onCaption(partial.current); } break;
            case "interviewer.final": if (!discard.current.has(event.itemId)) { partial.current = ""; handlers.current.onCaption(event.text); } break;
            case "response.started": response.current = event.responseId; responding.current = true; partial.current = ""; gate.current.begin(); state("thinking"); break;
            case "response.done": if (!event.responseId || event.responseId === response.current) { responding.current = false; gate.current.done(); if (!sources.current.size) { const now = performance.now(); if (!gate.current.blocked(false, now)) telemetry.current.markQuestionEnded(now); state(gate.current.blocked(false, now) ? "settling" : "listening"); } } break;
            case "interviewer.interjection": state("interjecting"); setError(event.message); break;
            case "room.changed": clearTimeout(changeTimer.current); changeTimer.current = window.setTimeout(() => handlers.current.onChange(), 100); break;
            case "warning": setError(event.message); break;
            case "error": setError(event.message); void stop(); break;
          }
        } catch (ex) { setError((ex as Error).message || "Live 音频播放异常"); void stop(); }
      };
      ws.onclose = () => { if (gen === session.current) { void stop(); handlers.current.onChange(); setError(prev => prev || "Live 已断开。已转写的发言已保存，可重新连接继续。"); } };
      ws.onerror = () => { if (gen === session.current) setError("Live 网络连接失败，请检查网络后重试"); };
    } catch (ex) { if (gen === session.current) { await stop(); setError((ex as Error).message || "无法开启麦克风"); } }
  }
  function toggleMute() { const next = !mute.current; mute.current = next; setMuted(next); gate.current.resetFrames(); stream.current?.getAudioTracks().forEach(t => t.enabled = !next); send({ type: "mute", muted: next }); }
  const turnHint = mode === "ptt"
    ? (pttHeld ? "正在采集发言（松开空格即结束本句）…" : phase === "speaking" ? "面试官正在说话 · 按住空格键即可插话作答" : phase === "thinking" ? "面试官正在组织语言…" : "按住空格键或下方按钮说话，思考停顿绝不误抢话")
    : phase === "speaking" ? (mode === "complete" ? "请先听完 · 要插话请点“我来说”" : "面试官正在说话 · 持续开口约 0.8 秒可插话") : phase === "thinking" ? "面试官正在组织语言…" : phase === "settling" ? "等声音播放完，就轮到你了…" : "轮到你了 · 自然说完后稍作停顿";
  return <section className={`lv-panel ws-live-panel cj-warm-voice-card ${active ? "active" : ""}`} aria-label="Live 双向语音">
    <div className="ws-live-status"><span className={`ws-status-light ${active ? "on" : ""}`}/><strong>{active ? (muted ? "麦克风已静音" : turnHint) : "准备好，就开启对话。"}</strong><span className="lv-status" role="status">{status}</span></div>
    {!active && <label className="co-consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>同意由{config?.providerName || "所选供应商"}实时处理声音，并在本机实时提取停顿与流畅度指标；本系统不保存原始音频。</label>}
    <div className="co-button-row ws-live-actions">{active ? <>{mode === "ptt" && <button type="button" className={`co-btn ${pttHeld ? "primary" : ""}`} disabled={!ready.current || muted} onMouseDown={pressPtt} onMouseUp={releasePtt} onMouseLeave={releasePtt} onTouchStart={e => { e.preventDefault(); pressPtt(); }} onTouchEnd={releasePtt}>{pttHeld ? "正在说话…（松开发送）" : "按住说话（空格键）"}</button>}<button type="button" className="co-btn" disabled={!ready.current} onClick={toggleMute}>{muted ? "取消静音" : "麦克风静音"}</button>{mode !== "ptt" && <button type="button" className="co-btn primary" disabled={!ready.current || phase === "listening"} onClick={interrupt}>打断，我来说</button>}{allowInterviewerInterrupt && <button type="button" className="co-btn" onClick={() => { send({type:"hold"}); interrupt(); }}>我还没说完</button>}<button type="button" className="co-btn" onClick={() => void stop().then(() => handlers.current.onChange())}>关闭语音</button></> : <button type="button" className="co-btn primary" disabled={!consent || disabled || !config?.configured} onClick={() => void connect()}>开启语音对话 <span aria-hidden="true">↗</span></button>}</div>
    <details className="ws-voice-options"><summary>声音与接话设置 <span>{mode === "ptt" ? "按住空格说话 (PTT)" : mode === "complete" ? "完整听题" : "持续开口插话"} · {config?.voices.find(v => v.id === selectedVoice)?.name || "默认声音"}</span></summary>
      <div className="lv-turn-options"><label>对话节奏<select aria-label="对话节奏" value={mode} onChange={e => { const v = e.target.value as InterruptionMode; setMode(v); gate.current.mode = v; gate.current.setPtt(false); setPttHeld(false); gate.current.resetFrames(); }}><option value="complete">完整听题（推荐）</option><option value="ptt">按住空格说话（思考防打断）</option><option value="patient">持续开口插话</option></select></label><small>{mode === "ptt" ? "长按空格键或按钮时才上传语音，中途思考停顿几秒都不会被误判说完。" : mode === "complete" ? "听题时暂停上传你的声音；需要提前开口，点“打断，我来说”。" : "持续开口约 0.8 秒才打断，保留插话开头。外放回声仍可能触发，建议佩戴耳机。"}</small></div>
      {!active && config?.provider === "stepfun" && <label className="co-consent"><input type="checkbox" checked={allowInterviewerInterrupt} onChange={e=>setAllowInterviewerInterrupt(e.target.checked)}/>允许面试官主动插话追问（可选{interviewStyle === "rigorous" || interviewStyle === "strict" ? "，适合严格追问" : ""}）。只有持续作答后的关键追问才允许，每环节最多两次；可点“我还没说完”延后。</label>}
      {!active && <div className="lv-options">{hasRoundConfigs ? <p className="co-fineprint">本轮使用{config?.voices.find(v=>v.id===selectedVoice)?.name || "所选音色"}；暂停后可在人物设置中调整。</p> : <label>面试官的声音<select value={voice} onChange={e => setVoice(e.target.value)}>{config?.voices.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}{devices.length > 0 && <label>麦克风<select value={device} onChange={e => { setDevice(e.target.value); try { localStorage.setItem(PREFERRED_MIC_STORAGE_KEY, e.target.value); } catch {} }}><option value="">系统默认</option>{devices.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || "麦克风"}</option>)}</select></label>}</div>}
      <div className="ws-voice-provider"><small>{config?.model || "正在读取配置"}</small><Link to="/settings" className="co-text-button">更换语音模型 ↗</Link></div>
    </details>
    {error && <p role="alert" className="co-error">{error}</p>}{config && !config.configured && <p className="im-notice">请先在模型设置中配置实时语音服务。</p>}{config?.provider === "qwen-live" && <p className="co-fineprint">{config.note}</p>}
  </section>;
}
