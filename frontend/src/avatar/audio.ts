// 澄镜 v2 · 虚拟面试官实时音频特征提取、非对称口型平滑与输出总线辅助工具

export const VISEMES = ["aa", "ih", "ou", "ee", "oh"] as const;
export type VisemeKey = (typeof VISEMES)[number];
export type VisemeWeights = Record<VisemeKey, number>;

export interface AudioFeatureFrame {
  /** 归一化音量电平 (0..1) */
  level: number;
  /** 原始均方根分贝值 */
  rmsDb: number;
  /** 5 个共振峰频段能量占比 (0..1) */
  bands: [number, number, number, number, number];
  /** 平滑前 5 元音权重 (0..1) */
  visemesRaw: VisemeWeights;
  /** 当前帧是否处于有声门限之上 */
  voiced: boolean;
}

// 120–7000Hz 5 共振峰频段定义（兼容中文韵母 a/o/e/i/u/ü 与英文元音）
const BANDS: readonly [number, number][] = [
  [120, 400],   // b0: F0 / 低 F1  -> u / o（圆唇闭合）
  [400, 900],   // b1: 高 F1       -> a / o（张口下颌）
  [900, 1700],  // b2: 中低 F2     -> a / o（后元音）
  [1700, 3200], // b3: 高 F2       -> i / e（前元音）
  [3200, 7000], // b4: 齿擦音 / 高频明亮度
];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export function emptyVisemes(): VisemeWeights {
  return { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
}

export function silentFrame(): AudioFeatureFrame {
  return {
    level: 0,
    rmsDb: -120,
    bands: [0, 0, 0, 0, 0],
    visemesRaw: emptyVisemes(),
    voiced: false,
  };
}

/**
 * 将 5 频段能量映射为 5 元音权重，对语言无关（兼容普通话与英语问答）。
 */
export function frameFromBands(
  level: number,
  rmsDb: number,
  e: readonly number[],
): AudioFeatureFrame {
  const total = e.reduce((s, v) => s + v, 0) + 1e-12;
  const b: [number, number, number, number, number] = [
    (e[0] ?? 0) / total,
    (e[1] ?? 0) / total,
    (e[2] ?? 0) / total,
    (e[3] ?? 0) / total,
    (e[4] ?? 0) / total,
  ];
  const voiced = level > 0.06;
  const visemesRaw = emptyVisemes();

  if (voiced) {
    // 感知平方根压缩，防止单一频段完全吞没其余口型分量
    const c = b.map((v) => Math.sqrt(Math.max(0, v)));
    const score: VisemeWeights = {
      aa: c[1] * 1.15 + c[2] * 0.55 - c[0] * 0.25,
      oh: c[1] * 0.55 + c[0] * 0.55 + c[2] * 0.25 - c[3] * 0.45,
      ou: c[0] * 1.05 - c[2] * 0.25 - c[3] * 0.55 - c[1] * 0.2,
      ee: c[3] * 1.05 + c[4] * 0.35 - c[1] * 0.35 - c[0] * 0.15,
      ih: c[3] * 0.65 + c[2] * 0.55 - c[0] * 0.35,
    };
    let s2 = 0;
    for (const k of VISEMES) {
      score[k] = Math.max(0, score[k]) ** 2.2;
      s2 += score[k];
    }
    // 张口幅度跟随响度；齿擦音（b4）占主导时适度收敛张口
    const open =
      clamp01(Math.pow(level, 0.75) * 1.25) * (1 - clamp01(b[4] * 1.4) * 0.5);
    for (const k of VISEMES) {
      visemesRaw[k] = s2 > 0 ? (score[k] / s2) * open : 0;
    }
  }

  return { level, rmsDb, bands: b, visemesRaw, voiced };
}

export interface FeatureReadOptions {
  /** 是否启用自适应底噪跟踪（推荐对麦克风输入开启） */
  adaptiveFloor?: boolean;
}

/**
 * 从原生 Web Audio `AnalyserNode` 实时提取 RMS 电平与 5 共振峰元音特征。
 * 自动根据 `analyser.context.sampleRate`（16kHz / 24kHz / 48kHz）与 `fftSize` 换算频点下标。
 */
export class FeatureExtractor {
  private analyser: AnalyserNode | null = null;
  private time: Float32Array<ArrayBuffer> = new Float32Array(0);
  private freq: Float32Array<ArrayBuffer> = new Float32Array(0);
  private bandBins: [number, number][] = [];
  private configuredFftSize = 0;
  private noiseFloorDb = -58;

  constructor(analyser: AnalyserNode | null = null) {
    this.setAnalyser(analyser);
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  setAnalyser(analyser: AnalyserNode | null): void {
    this.analyser = analyser;
    this.configuredFftSize = 0;
    if (!analyser) return;
    this.syncBuffers(analyser);
  }

  private syncBuffers(analyser: AnalyserNode): void {
    const fftSize = analyser.fftSize || 1024;
    const binCount = analyser.frequencyBinCount || fftSize >> 1;
    this.time = new Float32Array(fftSize);
    this.freq = new Float32Array(binCount);
    const sampleRate = analyser.context?.sampleRate || 24000;
    const hzPerBin = sampleRate / fftSize;
    const maxBin = Math.max(1, binCount - 1);
    this.bandBins = BANDS.map(([lo, hi]) => {
      const start = Math.min(maxBin, Math.max(1, Math.floor(lo / hzPerBin)));
      const end = Math.min(maxBin, Math.max(start, Math.ceil(hi / hzPerBin)));
      return [start, end];
    });
    this.configuredFftSize = fftSize;
  }

  read(opts: FeatureReadOptions = {}): AudioFeatureFrame {
    const a = this.analyser;
    if (!a || a.context.state === "closed") return silentFrame();
    if (a.fftSize !== this.configuredFftSize || this.time.length !== a.fftSize) {
      this.syncBuffers(a);
    }

    a.getFloatTimeDomainData(this.time);
    let sum = 0;
    for (let i = 0; i < this.time.length; i++) {
      const sample = this.time[i];
      sum += sample * sample;
    }
    const rms = Math.sqrt(sum / Math.max(1, this.time.length));
    const rmsDb = 20 * Math.log10(rms + 1e-9);

    if (opts.adaptiveFloor) {
      if (rmsDb < this.noiseFloorDb) {
        this.noiseFloorDb = rmsDb * 0.2 + this.noiseFloorDb * 0.8;
      } else {
        this.noiseFloorDb += 0.01;
      }
      this.noiseFloorDb = Math.min(-38, Math.max(-75, this.noiseFloorDb));
    }
    const floor = opts.adaptiveFloor ? this.noiseFloorDb + 6 : -56;
    const level = clamp01((rmsDb - floor) / 38);

    a.getFloatFrequencyData(this.freq);
    const e = this.bandBins.map(([lo, hi]) => {
      let s = 0;
      for (let i = lo; i <= hi; i++) {
        const db = Number.isFinite(this.freq[i]) ? this.freq[i] : -120;
        s += Math.pow(10, db / 10);
      }
      return s / Math.max(1, hi - lo + 1);
    });

    return frameFromBands(level, rmsDb, e);
  }
}

/**
 * 非对称一阶低通平滑器（默认 attack=40ms 快速张口, release=90ms 自然收口）。
 */
export class LipSmoother {
  public attack: number;
  public release: number;
  public v: VisemeWeights = emptyVisemes();
  public level = 0;

  constructor({
    attack = 0.04,
    release = 0.09,
  }: { attack?: number; release?: number } = {}) {
    this.attack = attack;
    this.release = release;
  }

  update(frame: AudioFeatureFrame, dt: number, enabled = true): VisemeWeights {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    const ka = 1 - Math.exp(-safeDt / Math.max(1e-4, this.attack));
    const kr = 1 - Math.exp(-safeDt / Math.max(1e-4, this.release));

    let sum = 0;
    for (const k of VISEMES) {
      const target = enabled ? frame.visemesRaw[k] : 0;
      this.v[k] += (target - this.v[k]) * (target > this.v[k] ? ka : kr);
      if (this.v[k] < 1e-3) this.v[k] = 0;
      sum += this.v[k];
    }
    // 防止多通道叠加导致 BlendShape 过冲破面
    if (sum > 1) {
      for (const k of VISEMES) this.v[k] /= sum;
    }

    const lt = frame.level;
    this.level += (lt - this.level) * (lt > this.level ? ka : kr);
    if (this.level < 1e-4) this.level = 0;
    return this.v;
  }

  reset(): void {
    this.v = emptyVisemes();
    this.level = 0;
  }
}

const VOWEL_BAND_SHAPES: Record<VisemeKey, [number, number, number, number, number]> = {
  aa: [0.15, 0.4, 0.3, 0.1, 0.05],
  oh: [0.35, 0.35, 0.2, 0.06, 0.04],
  ou: [0.6, 0.2, 0.1, 0.06, 0.04],
  ee: [0.2, 0.1, 0.15, 0.45, 0.1],
  ih: [0.15, 0.15, 0.3, 0.32, 0.08],
};

/**
 * 模拟自然普通话音节包络生成器（约 4.5 音节/秒 + 句间呼吸停顿）。
 * 用于无音频预览演示或浏览器原生 `speechSynthesis` 朗读兜底时驱动自然口型与光球起伏。
 */
export class SpeechSimulator {
  private t = 0;
  private sylStart = 0;
  private nextSyl = 0;
  private sylDur = 0.2;
  private vowel: VisemeKey = "aa";
  private phraseEnd = 2.4;
  private pauseUntil = 0;
  private amp = 0.78;

  reset(): void {
    this.t = 0;
    this.sylStart = 0;
    this.nextSyl = 0;
    this.phraseEnd = 2.2;
    this.pauseUntil = 0;
  }

  read(dt: number): AudioFeatureFrame {
    this.t += Math.max(0, Math.min(0.08, dt));
    const t = this.t;

    if (t > this.phraseEnd) {
      this.pauseUntil = t + 0.32 + Math.random() * 0.55;
      this.phraseEnd = this.pauseUntil + 1.4 + Math.random() * 2.5;
    }
    if (t >= this.nextSyl) {
      this.sylStart = t;
      this.sylDur = 0.13 + Math.random() * 0.16;
      this.nextSyl = t + this.sylDur + Math.random() * 0.05;
      this.vowel = VISEMES[(Math.random() * VISEMES.length) | 0];
      this.amp = 0.45 + Math.random() * 0.52;
    }

    let env = 0;
    if (t >= this.pauseUntil) {
      const p = (t - this.sylStart) / Math.max(0.05, this.sylDur);
      env =
        p < 0 || p > 1
          ? 0
          : Math.pow(Math.sin(Math.PI * Math.min(1, p * 1.25)), 0.8) * this.amp;
    }

    const shape = VOWEL_BAND_SHAPES[this.vowel];
    const level = clamp01(env);
    const voiced = level > 0.06;
    const visemesRaw = emptyVisemes();
    if (voiced) {
      visemesRaw[this.vowel] = clamp01(level * 1.08);
    }

    return {
      level,
      rmsDb: 20 * Math.log10(level * 0.2 + 1e-9),
      bands: [
        voiced ? shape[0] : 0,
        voiced ? shape[1] : 0,
        voiced ? shape[2] : 0,
        voiced ? shape[3] : 0,
        voiced ? shape[4] : 0,
      ],
      visemesRaw,
      voiced,
    };
  }
}

export interface SpeakerBusTap {
  outBus: GainNode;
  speakerAnalyser: AnalyserNode;
}

/**
 * 创建常驻扬声器输出分析总线：`outBus (GainNode) -> speakerAnalyser (AnalyserNode) -> ctx.destination`
 */
export function createSpeakerBus(ctx: AudioContext, fftSize = 1024): SpeakerBusTap {
  const outBus = ctx.createGain();
  const speakerAnalyser = ctx.createAnalyser();
  speakerAnalyser.fftSize = fftSize;
  speakerAnalyser.smoothingTimeConstant = 0.2;
  outBus.connect(speakerAnalyser);
  speakerAnalyser.connect(ctx.destination);
  return { outBus, speakerAnalyser };
}

/**
 * 从麦克风输入源分接独立只读 `micAnalyser`（绝不连接 `ctx.destination`，杜绝回授啸叫）。
 */
export function createMicAnalyser(
  ctx: AudioContext,
  source: MediaStreamAudioSourceNode,
  fftSize = 1024,
): AnalyserNode {
  const micAnalyser = ctx.createAnalyser();
  micAnalyser.fftSize = fftSize;
  micAnalyser.smoothingTimeConstant = 0.2;
  source.connect(micAnalyser);
  return micAnalyser;
}
