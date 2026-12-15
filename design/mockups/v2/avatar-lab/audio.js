// 澄镜 Avatar Lab — audio bus + feature extraction + viseme estimation.
// Framework-free; designed to be ported 1:1 into frontend/src (see README).

export const VISEMES = ['aa', 'ih', 'ou', 'ee', 'oh'];

// Frequency bands (Hz) used for crude formant estimation.
const BANDS = [
  [120, 400],   // b0: F0 / low F1  -> u / o (rounded, closed)
  [400, 900],   // b1: F1 high      -> a / o (open jaw)
  [900, 1700],  // b2: F2 low-mid   -> a / o (back vowels)
  [1700, 3200], // b3: F2 high      -> i / e (front vowels)
  [3200, 7000], // b4: sibilants / brightness
];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Turns an AnalyserNode snapshot into a feature frame:
 * { level 0..1, rmsDb, bands[5] (0..1 share), visemesRaw {aa..oh} (0..1, pre-smoothing), voiced }
 */
export class FeatureExtractor {
  constructor(analyser) {
    this.setAnalyser(analyser);
    this.noiseFloorDb = -58; // adaptive floor (helps with mic noise)
  }
  setAnalyser(analyser) {
    this.analyser = analyser;
    if (!analyser) return;
    this.time = new Float32Array(analyser.fftSize);
    this.freq = new Float32Array(analyser.frequencyBinCount);
    const hzPerBin = analyser.context.sampleRate / analyser.fftSize;
    this.bandBins = BANDS.map(([lo, hi]) => [Math.max(1, Math.floor(lo / hzPerBin)), Math.min(this.freq.length - 1, Math.ceil(hi / hzPerBin))]);
  }
  read(opts = {}) {
    const a = this.analyser;
    if (!a) return silentFrame();
    a.getFloatTimeDomainData(this.time);
    let sum = 0;
    for (let i = 0; i < this.time.length; i++) sum += this.time[i] * this.time[i];
    const rms = Math.sqrt(sum / this.time.length);
    const rmsDb = 20 * Math.log10(rms + 1e-9);
    // Adaptive noise floor: falls quickly, rises very slowly (only matters for mic input).
    if (opts.adaptiveFloor) {
      if (rmsDb < this.noiseFloorDb) this.noiseFloorDb = rmsDb * 0.2 + this.noiseFloorDb * 0.8;
      else this.noiseFloorDb += 0.01;
      this.noiseFloorDb = Math.min(-38, Math.max(-75, this.noiseFloorDb));
    }
    const floor = opts.adaptiveFloor ? this.noiseFloorDb + 6 : -56;
    const level = clamp01((rmsDb - floor) / 38);

    a.getFloatFrequencyData(this.freq);
    const e = this.bandBins.map(([lo, hi]) => {
      let s = 0;
      for (let i = lo; i <= hi; i++) s += Math.pow(10, this.freq[i] / 10);
      return s / (hi - lo + 1);
    });
    return frameFromBands(level, rmsDb, e);
  }
}

function silentFrame() {
  return { level: 0, rmsDb: -120, bands: [0, 0, 0, 0, 0], visemesRaw: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }, voiced: false };
}

/** Heuristic band-energy -> viseme mapping. Works language-agnostically (incl. Mandarin finals a/o/e/i/u/ü). */
export function frameFromBands(level, rmsDb, e) {
  const total = e.reduce((s, v) => s + v, 0) + 1e-12;
  const b = e.map((v) => v / total);
  const voiced = level > 0.06;
  const visemesRaw = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
  if (voiced) {
    // Perceptual compression so one dominant band doesn't swamp everything.
    const c = b.map((v) => Math.sqrt(v));
    const score = {
      aa: c[1] * 1.15 + c[2] * 0.55 - c[0] * 0.25,
      oh: c[1] * 0.55 + c[0] * 0.55 + c[2] * 0.25 - c[3] * 0.45,
      ou: c[0] * 1.05 - c[2] * 0.25 - c[3] * 0.55 - c[1] * 0.2,
      ee: c[3] * 1.05 + c[4] * 0.35 - c[1] * 0.35 - c[0] * 0.15,
      ih: c[3] * 0.65 + c[2] * 0.55 - c[0] * 0.35,
    };
    let s2 = 0;
    for (const k of VISEMES) { score[k] = Math.max(0, score[k]) ** 2.2; s2 += score[k]; }
    // Mouth opening amount follows loudness; sibilant-heavy frames (b4) open less.
    const open = clamp01(Math.pow(level, 0.75) * 1.25) * (1 - clamp01(b[4] * 1.4) * 0.5);
    for (const k of VISEMES) visemesRaw[k] = s2 > 0 ? (score[k] / s2) * open : 0;
  }
  return { level, rmsDb, bands: b, visemesRaw, voiced };
}

/** Asymmetric one-pole smoothing (attack ~40ms, release ~90ms) applied to visemes + level. */
export class LipSmoother {
  constructor({ attack = 0.04, release = 0.09 } = {}) {
    this.attack = attack; this.release = release;
    this.v = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    this.level = 0;
  }
  update(frame, dt, enabled = true) {
    const ka = 1 - Math.exp(-dt / this.attack), kr = 1 - Math.exp(-dt / this.release);
    let sum = 0;
    for (const k of VISEMES) {
      const target = enabled ? frame.visemesRaw[k] : 0;
      this.v[k] += (target - this.v[k]) * (target > this.v[k] ? ka : kr);
      if (this.v[k] < 1e-3) this.v[k] = 0;
      sum += this.v[k];
    }
    // Keep combined mouth shapes from over-driving the blendshapes.
    if (sum > 1) for (const k of VISEMES) this.v[k] /= sum;
    const lt = frame.level;
    this.level += (lt - this.level) * (lt > this.level ? ka : kr);
    return this.v;
  }
}

/** Procedural speech-like envelope (no audio): ~4.5 syllables/s with phrase pauses. */
export class SpeechSimulator {
  constructor() { this.t = 0; this.nextSyl = 0; this.sylDur = 0.2; this.vowel = 'aa'; this.phraseEnd = 2.5; this.pauseUntil = 0; this.amp = 0.8; }
  read(dt) {
    this.t += dt;
    const t = this.t;
    if (t > this.phraseEnd) { this.pauseUntil = t + 0.35 + Math.random() * 0.6; this.phraseEnd = this.pauseUntil + 1.4 + Math.random() * 2.6; }
    if (t >= this.nextSyl) {
      this.sylStart = t; this.sylDur = 0.13 + Math.random() * 0.16; this.nextSyl = t + this.sylDur + Math.random() * 0.05;
      this.vowel = VISEMES[(Math.random() * 5) | 0]; this.amp = 0.45 + Math.random() * 0.55;
    }
    let env = 0;
    if (t >= this.pauseUntil) {
      const p = (t - this.sylStart) / this.sylDur;
      env = p < 0 || p > 1 ? 0 : Math.sin(Math.PI * Math.min(1, p * 1.25)) ** 0.8 * this.amp;
    }
    // Synthesize band shares consistent with the chosen vowel so meters look plausible.
    const shape = { aa: [0.15, 0.4, 0.3, 0.1, 0.05], oh: [0.35, 0.35, 0.2, 0.06, 0.04], ou: [0.6, 0.2, 0.1, 0.06, 0.04], ee: [0.2, 0.1, 0.15, 0.45, 0.1], ih: [0.15, 0.15, 0.3, 0.32, 0.08] }[this.vowel];
    const level = env;
    const visemesRaw = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    if (level > 0.06) visemesRaw[this.vowel] = clamp01(level * 1.1);
    return { level, rmsDb: 20 * Math.log10(level * 0.2 + 1e-9), bands: shape.map((v) => (level > 0.06 ? v : 0)), visemesRaw, voiced: level > 0.06 };
  }
}

/**
 * AudioBus: one AudioContext; every interviewer source goes through
 *   source -> gain(bus) -> analyser -> destination
 * Mic goes source -> micAnalyser (never to destination, avoids feedback).
 */
export class AudioBus {
  constructor() { this.ctx = null; this.demoBuffer = null; this.demoSource = null; this.micStream = null; this.onDemoEnded = null; }
  ensure() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      this.bus = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048; this.analyser.smoothingTimeConstant = 0.2;
      this.bus.connect(this.analyser); this.analyser.connect(this.ctx.destination);
      this.micAnalyser = this.ctx.createAnalyser();
      this.micAnalyser.fftSize = 2048; this.micAnalyser.smoothingTimeConstant = 0.2;
      this.speakerFx = new FeatureExtractor(this.analyser);
      this.micFx = new FeatureExtractor(this.micAnalyser);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  async loadDemo(url) {
    this.ensure();
    if (this.demoBuffer) return this.demoBuffer;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`示例语音加载失败（HTTP ${res.status}）`);
    this.demoBuffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
    return this.demoBuffer;
  }
  async playDemo(url) {
    const buf = await this.loadDemo(url);
    this.stopDemo();
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.connect(this.bus);
    src.onended = () => { if (this.demoSource === src) { this.demoSource = null; this.onDemoEnded?.(); } };
    src.start(this.ctx.currentTime + 0.03);
    this.demoSource = src;
  }
  stopDemo() { const s = this.demoSource; this.demoSource = null; if (s) { s.onended = null; try { s.stop(); } catch { /* already stopped */ } } }
  get demoPlaying() { return !!this.demoSource; }
  async startMic() {
    this.ensure();
    if (this.micStream) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前页面无法使用麦克风（需 localhost 或 HTTPS）');
    this.micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    this.micNode = this.ctx.createMediaStreamSource(this.micStream);
    this.micNode.connect(this.micAnalyser);
  }
  stopMic() {
    this.micNode?.disconnect(); this.micNode = null;
    this.micStream?.getTracks().forEach((t) => t.stop()); this.micStream = null;
  }
}
