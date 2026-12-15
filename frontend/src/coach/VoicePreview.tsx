import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { createSpeakerBus } from "../avatar/audio";
import "../avatar/voice-panels.css";

let stopPrevious: (() => void) | undefined;

export function VoicePreview({
  voice,
  avatarId,
  style,
  disabled,
  onSpeakerAnalyser,
  onMicAnalyser,
  onPlayingChange,
}: {
  voice: string;
  avatarId: string;
  style: string;
  disabled?: boolean;
  onSpeakerAnalyser?: (analyser: AnalyserNode | null) => void;
  onMicAnalyser?: (analyser: AnalyserNode | null) => void;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const [status, setStatus] = useState("idle"),
    [error, setError] = useState("");
  const controller = useRef<AbortController>(),
    context = useRef<AudioContext>(),
    mounted = useRef(true),
    generation = useRef(0);
  const callbacksRef = useRef({ onSpeakerAnalyser, onMicAnalyser, onPlayingChange });
  callbacksRef.current = { onSpeakerAnalyser, onMicAnalyser, onPlayingChange };

  function stop() {
    generation.current++;
    controller.current?.abort();
    controller.current = undefined;
    callbacksRef.current.onSpeakerAnalyser?.(null);
    callbacksRef.current.onPlayingChange?.(false);
    void context.current?.close();
    context.current = undefined;
    if (mounted.current) setStatus("idle");
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop();
    };
  }, []);

  useEffect(() => {
    stop();
  }, [voice, avatarId, style]);

  async function play() {
    if (status !== "idle") {
      stop();
      return;
    }
    stopPrevious?.();
    stopPrevious = stop;
    const gen = ++generation.current;
    setError("");
    setStatus("loading");
    const abort = new AbortController();
    controller.current = abort;
    try {
      // Open from the user gesture before awaiting the network, for browser autoplay rules.
      const ctx = new AudioContext({ sampleRate: 24000 });
      context.current = ctx;
      await ctx.resume();
      const sample = await api<{ audio: string; sampleRate: number }>(
        "/immersive/live/preview",
        {
          method: "POST",
          body: JSON.stringify({ voice, avatarId, style }),
          signal: abort.signal,
        },
      );
      if (!mounted.current || gen !== generation.current) return;
      const binary = atob(sample.audio),
        bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      if (bytes.length % 2) throw new Error("试听音频格式无效");
      const view = new DataView(bytes.buffer),
        buffer = ctx.createBuffer(1, bytes.length / 2, sample.sampleRate);
      for (let i = 0; i < buffer.length; i++)
        buffer.getChannelData(0)[i] = view.getInt16(i * 2, true) / 32768;
      const { outBus, speakerAnalyser } = createSpeakerBus(ctx, 1024);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(outBus);
      source.onended = () => {
        if (gen === generation.current) stop();
      };
      callbacksRef.current.onSpeakerAnalyser?.(speakerAnalyser);
      callbacksRef.current.onPlayingChange?.(true);
      setStatus("playing");
      source.start();
    } catch (e) {
      if (gen === generation.current && mounted.current) {
        stop();
        setError((e as Error).message || "试听暂不可用");
      }
    }
  }

  return (
    <div className="ip-audition cj-warm-audition">
      <button
        type="button"
        className="co-text-button"
        disabled={disabled || !voice}
        onClick={() => void play()}
        aria-label={`试听${avatarId}的声音`}
      >
        {status === "loading"
          ? "正在准备 · 取消"
          : status === "playing"
            ? "停止试听 ■"
            : "试听声音 ▷"}
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
