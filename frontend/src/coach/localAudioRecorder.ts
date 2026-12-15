export type LocalAudioClip = {
  id: string;
  questionKey: string;
  url: string;
  durationSec: number;
  createdAt: number;
};

function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
}

/**
 * Browser-memory-only opt-in audio recorder for candidate self-review.
 * Clips live strictly in local object URLs and are NEVER uploaded or persisted to storage.
 */
export class LocalAudioClipRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private questionKey = "";
  private startedAt = 0;
  private flushing: Promise<LocalAudioClip | null> | null = null;

  get active(): boolean {
    return this.recorder != null && this.recorder.state === "recording";
  }

  get currentQuestionKey(): string {
    return this.questionKey;
  }

  start(stream: MediaStream, questionKey: string): boolean {
    if (typeof MediaRecorder === "undefined") return false;
    if (!stream || stream.getAudioTracks().every((t) => t.readyState !== "live")) return false;
    if (this.recorder && this.recorder.state === "recording" && this.questionKey === questionKey) {
      return true;
    }
    this.abort();
    try {
      const mimeType = pickMimeType();
      const rec = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      this.chunks = [];
      this.questionKey = questionKey;
      this.startedAt = performance.now();
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
      };
      rec.start(1000);
      this.recorder = rec;
      return true;
    } catch {
      this.recorder = null;
      return false;
    }
  }

  flush(): Promise<LocalAudioClip | null> {
    if (this.flushing) return this.flushing;
    const rec = this.recorder;
    if (!rec || rec.state === "inactive") {
      this.recorder = null;
      return Promise.resolve(null);
    }
    const qKey = this.questionKey;
    const durationSec = Math.max(1, Math.round((performance.now() - this.startedAt) / 1000));
    this.flushing = new Promise<LocalAudioClip | null>((resolve) => {
      rec.onstop = () => {
        const parts = this.chunks.slice();
        this.chunks = [];
        this.recorder = null;
        this.flushing = null;
        if (!parts.length || durationSec < 1) {
          resolve(null);
          return;
        }
        const blob = new Blob(parts, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 800) {
          resolve(null);
          return;
        }
        resolve({
          id: `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          questionKey: qKey,
          url: URL.createObjectURL(blob),
          durationSec,
          createdAt: Date.now(),
        });
      };
      try {
        rec.stop();
      } catch {
        this.recorder = null;
        this.flushing = null;
        resolve(null);
      }
    });
    return this.flushing;
  }

  abort() {
    if (this.recorder && this.recorder.state !== "inactive") {
      try {
        this.recorder.onstop = null;
        this.recorder.stop();
      } catch {
        /* ignore */
      }
    }
    this.recorder = null;
    this.chunks = [];
    this.questionKey = "";
  }
}
