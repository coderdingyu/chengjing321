export type InterruptionMode = "complete" | "patient" | "ptt";

/** FR-LIVE-06: gate BEFORE uplink, so provider VAD cannot cancel on an echo/backchannel.
 * The optional acoustic mode detects sustained sound, not semantic intent. */
export class LiveTurnGate {
  waiting = false;
  pttPressed = false;
  private tailUntil = 0;
  private voicedMs = 0;
  private gapMs = 0;
  private frames: Uint8Array[] = [];
  private override = false;
  constructor(public mode: InterruptionMode = "complete", public sampleRate = 24000) {}
  begin() { this.waiting = true; this.override = false; this.resetFrames(); }
  done() { this.waiting = false; }
  playbackEnded(now: number) { if (!this.override) this.tailUntil = now + 350; }
  manual() { this.override = true; this.waiting = false; this.tailUntil = 0; this.resetFrames(); }
  setPtt(pressed: boolean) {
    this.pttPressed = pressed;
    if (pressed) { this.override = true; this.tailUntil = 0; this.resetFrames(); }
  }
  resetFrames() { this.frames = []; this.voicedMs = 0; this.gapMs = 0; }
  blocked(playing: boolean, now: number) {
    if (this.mode === "ptt") return !this.pttPressed;
    return !this.override && (this.waiting || playing || now < this.tailUntil);
  }
  frame(pcm: Uint8Array, rms: number, playing: boolean, now: number): { interrupt: boolean; frames: Uint8Array[] } {
    if (!this.blocked(playing, now)) { this.resetFrames(); return { interrupt: false, frames: [pcm] }; }
    if (this.mode === "patient" && (this.waiting || playing)) {
      const ms = pcm.byteLength / (this.sampleRate * 2) * 1000;
      this.frames.push(pcm); if (this.frames.length > 10) this.frames.shift();
      if (rms >= .06) { this.voicedMs += ms; this.gapMs = 0; }
      else { this.gapMs += ms; if (this.gapMs > 100) { this.voicedMs = 0; this.frames = this.frames.slice(-2); } }
      if (this.voicedMs >= 800) { const frames = this.frames; this.manual(); return { interrupt: true, frames }; }
    }
    return { interrupt: false, frames: [new Uint8Array(pcm.byteLength)] };
  }
}

/** Audio may be generated ahead of playback: truncate the audible item, not the last chunk received. */
export type PlaybackItem = { start: number; duration: number; segments: { start: number; duration: number }[] };
export function audiblePosition(items: Map<string, PlaybackItem>, now: number) {
  const entries = [...items].filter(([, item]) => item.segments.some(s => s.start + s.duration > now));
  const [itemId, item] = entries.find(([, item]) => item.start <= now) || entries[0] || ["", undefined];
  return { itemId, playedMs: item ? Math.round(item.segments.reduce((sum, s) => sum + Math.min(s.duration, Math.max(0, now - s.start)), 0) * 1000) : 0 };
}
