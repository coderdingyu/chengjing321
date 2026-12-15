/**
 * FR-DELIVERY-01: Privacy-preserving client-side acoustic delivery telemetry.
 * Extracts objective fluency/pacing facts from 100ms AudioWorklet RMS frames without ever persisting raw audio.
 */

export type DeliveryPause = {
  offsetMs: number;
  durationMs: number;
};

export type DeliveryTelemetry = {
  mode: "VOICE_LIVE" | "VOICE_CLASSIC";
  responseLatencyMs: number | null;
  voicedMs: number;
  totalSpeechMs: number;
  longPauseCount: number;
  severePauseCount: number;
  maxPauseMs: number;
  pauseRatio: number;
  midPauses: DeliveryPause[];
  rmsMean: number;
  rmsCv: number;
  trailingFadeRatio: number;
  energyDropCount: number;
  rawTranscript?: string;
};

const FRAME_MS = 100;
const MIN_VOICE_RMS = 0.018;
const FLOOR_MULTIPLIER = 2.4;
const SPEECH_ONSET_FRAMES = 2; // 200ms sustained voiced signal to count as speech onset
const MIN_PAUSE_RECORD_MS = 1200;
const LONG_PAUSE_MS = 1500;
const SEVERE_PAUSE_MS = 2500;
const MAX_RECORDED_PAUSES = 8;

export class DeliveryTelemetryTracker {
  private readonly mode: "VOICE_LIVE" | "VOICE_CLASSIC";
  private questionEndedAt: number | null = null;
  private speechStartedAt: number | null = null;
  private lastVoicedAt: number | null = null;

  private noiseFloor = 0.008;
  private consecutiveVoiced = 0;
  private currentSilenceStart: number | null = null;
  private voicedFrames = 0;
  private voicedRmsSeries: number[] = [];
  private midPauses: DeliveryPause[] = [];
  private energyDropCount = 0;
  private inDrop = false;
  private rawParts: string[] = [];

  constructor(mode: "VOICE_LIVE" | "VOICE_CLASSIC") {
    this.mode = mode;
  }

  public reset(questionEndedAt: number | null = null): void {
    this.questionEndedAt = questionEndedAt;
    this.speechStartedAt = null;
    this.lastVoicedAt = null;
    this.consecutiveVoiced = 0;
    this.currentSilenceStart = null;
    this.voicedFrames = 0;
    this.voicedRmsSeries = [];
    this.midPauses = [];
    this.energyDropCount = 0;
    this.inDrop = false;
    this.rawParts = [];
  }

  /** Called when the interviewer finishes asking a question and the turn yields to the candidate. */
  public markQuestionEnded(nowMs: number): void {
    if (this.speechStartedAt === null) {
      this.questionEndedAt = nowMs;
    }
  }

  /** Capture pre-edit ASR transcript chunks so fillers/restarts aren't erased before evaluation. */
  public appendRawTranscript(text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.rawParts.push(clean);
  }

  /** Feed one 100ms AudioWorklet RMS sample. Ignored while interviewer speaks or mic is muted. */
  public feed(rms: number, nowMs: number, blocked = false): void {
    if (blocked || !Number.isFinite(rms) || rms < 0) return;

    const threshold = Math.max(MIN_VOICE_RMS, this.noiseFloor * FLOOR_MULTIPLIER);
    const isVoiced = rms >= threshold;

    if (!isVoiced) {
      // Gently adapt background noise floor during quiet frames.
      const clamped = Math.min(rms, 0.04);
      this.noiseFloor = this.noiseFloor * 0.92 + clamped * 0.08;
      this.consecutiveVoiced = 0;
      this.inDrop = false;

      if (this.speechStartedAt !== null && this.currentSilenceStart === null) {
        this.currentSilenceStart = nowMs;
      }
      return;
    }

    this.consecutiveVoiced += 1;

    if (this.speechStartedAt === null) {
      if (this.consecutiveVoiced >= SPEECH_ONSET_FRAMES) {
        this.speechStartedAt = nowMs - (SPEECH_ONSET_FRAMES - 1) * FRAME_MS;
        this.voicedFrames += SPEECH_ONSET_FRAMES;
        for (let i = 0; i < SPEECH_ONSET_FRAMES; i += 1) {
          this.voicedRmsSeries.push(rms);
        }
        this.lastVoicedAt = nowMs;
      }
      return;
    }

    // Close an open mid-utterance silence gap once candidate resumes speaking.
    if (this.currentSilenceStart !== null) {
      const gapMs = Math.max(0, Math.round(nowMs - this.currentSilenceStart));
      if (gapMs >= MIN_PAUSE_RECORD_MS) {
        const offsetMs = Math.max(0, Math.round(this.currentSilenceStart - this.speechStartedAt));
        this.midPauses.push({ offsetMs, durationMs: gapMs });
      }
      this.currentSilenceStart = null;
    }

    this.voicedFrames += 1;
    this.lastVoicedAt = nowMs;

    // Track sudden mid-answer volume drop ("声音发虚/突然变小") against running voiced mean.
    if (this.voicedRmsSeries.length >= 8) {
      const runningMean =
        this.voicedRmsSeries.reduce((sum, v) => sum + v, 0) / this.voicedRmsSeries.length;
      if (runningMean > 0.03 && rms < runningMean * 0.58) {
        if (!this.inDrop) {
          this.energyDropCount += 1;
          this.inDrop = true;
        }
      } else if (rms >= runningMean * 0.72) {
        this.inDrop = false;
      }
    }

    if (this.voicedRmsSeries.length < 2400) {
      this.voicedRmsSeries.push(rms);
    }
  }

  public hasSpeech(): boolean {
    return this.speechStartedAt !== null && this.voicedFrames >= 4;
  }

  /** Lightweight real-time badge hint while candidate is speaking. */
  public liveStatus(nowMs: number): "idle" | "steady" | "pausing" {
    if (this.speechStartedAt === null) return "idle";
    if (this.currentSilenceStart !== null && nowMs - this.currentSilenceStart >= LONG_PAUSE_MS) {
      return "pausing";
    }
    return "steady";
  }

  public snapshot(nowMs: number): DeliveryTelemetry | null {
    if (!this.hasSpeech() || this.speechStartedAt === null || this.lastVoicedAt === null) {
      return null;
    }

    const voicedMs = this.voicedFrames * FRAME_MS;
    const totalSpeechMs = Math.max(voicedMs, Math.round(this.lastVoicedAt - this.speechStartedAt + FRAME_MS));
    const responseLatencyMs =
      this.questionEndedAt !== null
        ? Math.max(0, Math.min(60000, Math.round(this.speechStartedAt - this.questionEndedAt)))
        : null;

    const sortedPauses = [...this.midPauses]
      .sort((a, b) => b.durationMs - a.durationMs)
      .slice(0, MAX_RECORDED_PAUSES)
      .sort((a, b) => a.offsetMs - b.offsetMs);

    const longPauseCount = this.midPauses.filter((p) => p.durationMs >= LONG_PAUSE_MS).length;
    const severePauseCount = this.midPauses.filter((p) => p.durationMs >= SEVERE_PAUSE_MS).length;
    const maxPauseMs = this.midPauses.reduce((m, p) => Math.max(m, p.durationMs), 0);
    const silentMs = Math.max(0, totalSpeechMs - voicedMs);
    const pauseRatio = totalSpeechMs > 0 ? Math.round((silentMs / totalSpeechMs) * 1000) / 1000 : 0;

    const n = this.voicedRmsSeries.length;
    const rmsMean = n > 0 ? this.voicedRmsSeries.reduce((s, v) => s + v, 0) / n : 0;
    const variance =
      n > 1
        ? this.voicedRmsSeries.reduce((s, v) => s + (v - rmsMean) ** 2, 0) / n
        : 0;
    const rmsCv = rmsMean > 0.001 ? Math.round((Math.sqrt(variance) / rmsMean) * 1000) / 1000 : 0;

    let trailingFadeRatio = 1;
    if (n >= 12) {
      const split = Math.floor(n * 0.75);
      const head = this.voicedRmsSeries.slice(0, split);
      const tail = this.voicedRmsSeries.slice(split);
      const headMean = head.reduce((s, v) => s + v, 0) / Math.max(1, head.length);
      const tailMean = tail.reduce((s, v) => s + v, 0) / Math.max(1, tail.length);
      trailingFadeRatio = headMean > 0.001 ? Math.round((tailMean / headMean) * 1000) / 1000 : 1;
    }

    const rawTranscript = this.rawParts.join(" ").trim();
    const result: DeliveryTelemetry = {
      mode: this.mode,
      responseLatencyMs,
      voicedMs,
      totalSpeechMs,
      longPauseCount,
      severePauseCount,
      maxPauseMs,
      pauseRatio,
      midPauses: sortedPauses,
      rmsMean: Math.round(rmsMean * 10000) / 10000,
      rmsCv,
      trailingFadeRatio,
      energyDropCount: this.energyDropCount,
    };
    if (rawTranscript) {
      result.rawTranscript = rawTranscript.slice(0, 8000);
    }
    return result;
  }
}
