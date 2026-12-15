// 澄镜 v2 · 表情化温暖教练声波光球（Warm Coach Voice Orb）
// 契合 C（Warm Coach 温暖浅色）与 D（Warm Night 温暖夜色）双主题的零外部资源 Canvas 2D 引擎

export type OrbState = "idle" | "speaking" | "listening" | "thinking";
export type OrbTheme = "warm" | "warm-dark";

type Rgb = [number, number, number];

interface OrbPreset {
  a: Rgb;
  b: Rgb;
  c: Rgb;
  glow: Rgb;
  glowA: number;
  amp: number;
  flow: number;
  scale: number;
  ripple: number;
  bars: number;
  orbit: number;
  swirl: number;
  halo: number;
}

const PRESETS_LIGHT: Record<OrbState, OrbPreset> = {
  idle: {
    a: [255, 205, 180],
    b: [255, 140, 106],
    c: [255, 214, 150],
    glow: [255, 170, 130],
    glowA: 0.30,
    amp: 0.022,
    flow: 0.35,
    scale: 0.94,
    ripple: 0,
    bars: 0,
    orbit: 0,
    swirl: 0.25,
    halo: 1,
  },
  speaking: {
    a: [255, 190, 156],
    b: [255, 102, 68],
    c: [255, 196, 96],
    glow: [255, 122, 89],
    glowA: 0.42,
    amp: 0.032,
    flow: 1.0,
    scale: 1.0,
    ripple: 1,
    bars: 0,
    orbit: 0,
    swirl: 0.6,
    halo: 0,
  },
  listening: {
    a: [184, 242, 218],
    b: [34, 182, 138],
    c: [142, 202, 242],
    glow: [47, 191, 143],
    glowA: 0.30,
    amp: 0.018,
    flow: 0.5,
    scale: 0.86,
    ripple: 0,
    bars: 1,
    orbit: 0,
    swirl: 0.35,
    halo: 0,
  },
  thinking: {
    a: [200, 228, 252],
    b: [70, 146, 230],
    c: [186, 168, 245],
    glow: [90, 160, 235],
    glowA: 0.32,
    amp: 0.04,
    flow: 0.9,
    scale: 0.9,
    ripple: 0,
    bars: 0,
    orbit: 1,
    swirl: 2.2,
    halo: 0,
  },
};

const PRESETS_DARK: Record<OrbState, OrbPreset> = {
  idle: {
    a: [255, 196, 168],
    b: [255, 131, 100],
    c: [255, 209, 102],
    glow: [255, 131, 100],
    glowA: 0.26,
    amp: 0.022,
    flow: 0.35,
    scale: 0.94,
    ripple: 0,
    bars: 0,
    orbit: 0,
    swirl: 0.25,
    halo: 1,
  },
  speaking: {
    a: [255, 184, 150],
    b: [255, 112, 78],
    c: [255, 209, 102],
    glow: [255, 131, 100],
    glowA: 0.38,
    amp: 0.032,
    flow: 1.0,
    scale: 1.0,
    ripple: 1,
    bars: 0,
    orbit: 0,
    swirl: 0.6,
    halo: 0,
  },
  listening: {
    a: [168, 240, 212],
    b: [56, 207, 160],
    c: [118, 192, 245],
    glow: [56, 207, 160],
    glowA: 0.28,
    amp: 0.018,
    flow: 0.5,
    scale: 0.86,
    ripple: 0,
    bars: 1,
    orbit: 0,
    swirl: 0.35,
    halo: 0,
  },
  thinking: {
    a: [188, 224, 255],
    b: [94, 178, 242],
    c: [192, 168, 248],
    glow: [94, 178, 242],
    glowA: 0.30,
    amp: 0.04,
    flow: 0.9,
    scale: 0.9,
    ripple: 0,
    bars: 0,
    orbit: 1,
    swirl: 2.2,
    halo: 0,
  },
};

const NUM_KEYS = [
  "glowA",
  "amp",
  "flow",
  "scale",
  "ripple",
  "bars",
  "orbit",
  "swirl",
  "halo",
] as const;
const COL_KEYS = ["a", "b", "c", "glow"] as const;
const WHITE: Rgb = [255, 255, 255];

function hash(i: number): number {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function vnoise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return (hash(i) + (hash(i + 1) - hash(i)) * u) * 2 - 1;
}

function fbm(x: number): number {
  return (
    vnoise(x) * 0.6 +
    vnoise(x * 2.13 + 17.3) * 0.28 +
    vnoise(x * 4.37 + 41.1) * 0.12
  );
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mix(c1: Rgb, c2: Rgb, t: number): Rgb {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

function rgba(c: Rgb, a: number): string {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a, 0, 1).toFixed(3)})`;
}

function clonePreset(p: OrbPreset): OrbPreset {
  return {
    ...p,
    a: [...p.a],
    b: [...p.b],
    c: [...p.c],
    glow: [...p.glow],
  };
}

function detectOrbTheme(): OrbTheme {
  if (typeof document === "undefined") return "warm";
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "warm-dark" || attr === "ink" || attr === "dark") return "warm-dark";
  return "warm";
}

export interface WarmOrbUpdateInput {
  state: OrbState;
  /** 面试官真实输出电平 0..1 */
  speakerLevel?: number;
  /** 是否挂载了真实面试官音频源（未挂载且处于 speaking 时启用轻柔模拟音节包络） */
  hasSpeakerSource?: boolean;
  /** 候选人麦克风真实电平 0..1 */
  userLevel?: number;
  /** 是否挂载了真实麦克风源 */
  hasMicSource?: boolean;
  /** 暂停态（降速静息呼吸） */
  paused?: boolean;
}

interface RippleItem {
  age: number;
}

interface SatelliteItem {
  x: number;
  y: number;
  z: number;
  s: number;
}

export class WarmVoiceOrb {
  public readonly canvas: HTMLCanvasElement;
  public failed = false;

  private ctx: CanvasRenderingContext2D | null;
  private width = 1;
  private height = 1;
  private theme: OrbTheme;
  private state: OrbState = "idle";
  private cur: OrbPreset;
  private target: OrbPreset;

  private t = 0;
  private ft = 0;
  private aiEnv = 0;
  private userEnv = 0;
  private pop = 0;
  private popV = 0;
  private ripples: RippleItem[] = [];
  private lastRipple = 0;
  private blinkAt = 2.4;
  private blinkT = -1;
  private doubleBlink = false;
  private look: [number, number] = [0, 0];

  private ro: ResizeObserver | null = null;
  private themeObserver: MutationObserver | null = null;
  private reducedMql: MediaQueryList | null = null;

  constructor(container: HTMLElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "cj-warm-orb-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    this.canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;";
    this.ctx = this.canvas.getContext("2d");
    if (!this.ctx) {
      this.failed = true;
    }
    container.appendChild(this.canvas);

    this.theme = detectOrbTheme();
    const table = this.theme === "warm-dark" ? PRESETS_DARK : PRESETS_LIGHT;
    this.cur = clonePreset(table.idle);
    this.target = table.idle;

    if (typeof window !== "undefined") {
      this.reducedMql = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
      if (typeof ResizeObserver !== "undefined") {
        this.ro = new ResizeObserver(() => this.resize());
        this.ro.observe(container);
      }
    }
    if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
      this.themeObserver = new MutationObserver(() => {
        const nextTheme = detectOrbTheme();
        if (nextTheme !== this.theme) {
          this.theme = nextTheme;
          const nextTable = this.theme === "warm-dark" ? PRESETS_DARK : PRESETS_LIGHT;
          this.target = nextTable[this.state];
        }
      });
      this.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }

    this.resize();
  }

  private isReducedMotion(): boolean {
    if (this.reducedMql?.matches) return true;
    if (typeof document !== "undefined") {
      if (
        document.documentElement.getAttribute("data-motion") === "reduced" ||
        document.documentElement.getAttribute("data-motion") === "off" ||
        document.querySelector('.coach-root[data-motion="off"]') !== null
      ) {
        return true;
      }
    }
    return false;
  }

  public setTheme(theme: OrbTheme): void {
    this.theme = theme;
    const table = this.theme === "warm-dark" ? PRESETS_DARK : PRESETS_LIGHT;
    this.target = table[this.state];
  }

  public resize(): void {
    if (!this.ctx) return;
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    this.width = Math.max(1, rect.width || 320);
    this.height = Math.max(1, rect.height || 320);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public update(rawDt: number, inp: WarmOrbUpdateInput): void {
    if (!this.ctx) return;
    const clampedDt = Math.max(0, Math.min(0.05, rawDt));
    const reduced = this.isReducedMotion();
    const paused = !!inp.paused;

    if (inp.state !== this.state) {
      this.state = inp.state;
      const table = this.theme === "warm-dark" ? PRESETS_DARK : PRESETS_LIGHT;
      this.target = table[this.state];
      if (!reduced && !paused) {
        this.popV += 0.9;
      }
    }

    const timeScale = paused ? 0.08 : reduced ? 0.25 : 1;
    const dt = clampedDt * timeScale;
    this.t += dt;

    // 状态与主题色平滑过渡
    const k = 1 - Math.exp(-clampedDt * 3.6);
    for (const key of NUM_KEYS) {
      this.cur[key] += (this.target[key] - this.cur[key]) * k;
    }
    for (const key of COL_KEYS) {
      this.cur[key] = mix(this.cur[key], this.target[key], k);
    }

    // 面试官音量驱动（优先使用真实 speakerAnalyser，无音频源时提供自然音节包络）
    let aiTarget = 0;
    if (!paused && this.state === "speaking") {
      if (inp.hasSpeakerSource) {
        aiTarget = clamp((inp.speakerLevel ?? 0) * 1.18, 0, 1);
      } else {
        const syll =
          Math.pow(Math.max(0, Math.sin(this.t * 13 + fbm(this.t * 1.1) * 5)), 1.5) * 0.55 +
          0.45;
        aiTarget = clamp((fbm(this.t * 6.5) * 0.5 + 0.55) * syll * 1.15, 0, 1);
      }
    }
    this.aiEnv +=
      (aiTarget - this.aiEnv) *
      (1 - Math.exp(-clampedDt * (aiTarget > this.aiEnv ? 22 : 8)));

    // 候选人麦克风音量驱动（优先使用真实 micAnalyser，倾听演示时带微幅呼吸响应）
    let uTarget = 0;
    if (!paused && this.state === "listening") {
      if (inp.hasMicSource) {
        uTarget = clamp((inp.userLevel ?? 0) * 1.25, 0, 1);
      } else {
        uTarget = reduced ? 0.08 : clamp(0.12 + (vnoise(this.t * 1.6 + 20) * 0.5 + 0.5) * 0.16, 0, 1);
      }
    }
    this.userEnv +=
      (uTarget - this.userEnv) *
      (1 - Math.exp(-clampedDt * (uTarget > this.userEnv ? 18 : 6)));

    this.ft += dt * (this.cur.flow + this.aiEnv * 0.8);

    // 状态切换微弹跳弹簧
    this.popV += (-140 * this.pop - 13 * this.popV) * clampedDt;
    this.pop += this.popV * clampedDt;

    // 说话态珊瑚声波涟漪生成与推进
    if (
      !reduced &&
      !paused &&
      this.state === "speaking" &&
      this.aiEnv > 0.34 &&
      this.t - this.lastRipple > 0.34
    ) {
      this.ripples.push({ age: 0 });
      this.lastRipple = this.t;
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += clampedDt * (paused ? 0.12 : 1);
      if (this.ripples[i].age >= 1.7) {
        this.ripples.splice(i, 1);
      }
    }

    // 自然眨眼与偶发双眨
    if (!reduced && !paused) {
      if (this.blinkT < 0 && this.t > this.blinkAt) {
        this.blinkT = 0;
        this.doubleBlink = hash(this.t * 3.7) < 0.18;
      }
      if (this.blinkT >= 0) {
        this.blinkT += clampedDt;
        if (this.blinkT >= 0.16) {
          this.blinkT = -1;
          if (this.doubleBlink) {
            this.doubleBlink = false;
            this.blinkAt = this.t + 0.11;
          } else {
            this.blinkAt = this.t + 2.4 + hash(this.t) * 3.2;
          }
        }
      }
    } else {
      this.blinkT = -1;
    }

    // 视线跟随插值
    let tl: [number, number];
    if (this.state === "thinking") {
      tl = [0.1, -0.11];
    } else if (this.state === "listening") {
      tl = [0.03, 0.04];
    } else if (this.state === "speaking") {
      tl = [0, -0.015 - this.aiEnv * 0.02];
    } else {
      tl = reduced
        ? [0, 0]
        : [vnoise(this.t * 0.25 + 9) * 0.07, vnoise(this.t * 0.21 + 3) * 0.04];
    }
    const lookFollow = 1 - Math.exp(-clampedDt * 5.2);
    this.look[0] += (tl[0] - this.look[0]) * lookFollow;
    this.look[1] += (tl[1] - this.look[1]) * lookFollow;
  }

  private radiusAt(th: number, R: number, amp: number, ph: number, seed: number): number {
    return (
      R *
      (1 +
        Math.sin(2 * th + ph * 0.9 + seed) * amp * 1.0 +
        Math.sin(3 * th - ph * 1.3 + seed * 2.1) * amp * 0.6 +
        Math.sin(5 * th + ph * 1.7 + seed * 3.3) * amp * 0.3 +
        Math.sin(7 * th - ph * 2.4 + seed * 1.7) * amp * 0.14)
    );
  }

  private blobPath(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    R: number,
    amp: number,
    ph: number,
    seed: number,
  ): void {
    const N = 96;
    const pts: [number, number][] = [];
    const TAU = Math.PI * 2;
    for (let i = 0; i < N; i++) {
      const th = (i / N) * TAU;
      const r = this.radiusAt(th, R, amp, ph, seed);
      pts.push([cx + Math.cos(th) * r, cy + Math.sin(th) * r]);
    }
    ctx.beginPath();
    ctx.moveTo(
      (pts[N - 1][0] + pts[0][0]) / 2,
      (pts[N - 1][1] + pts[0][1]) / 2,
    );
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % N];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    ctx.closePath();
  }

  private softCircle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    col: Rgb,
    a: number,
  ): void {
    if (r <= 0.5) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(col, a));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawSatellite(ctx: CanvasRenderingContext2D, s: SatelliteItem): void {
    const size = s.s * (0.75 + (s.z + 1) * 0.25);
    this.softCircle(ctx, s.x, s.y, size * 3, this.cur.c, 0.35 * this.cur.orbit);
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1.2, size), 0, Math.PI * 2);
    ctx.fillStyle = rgba(mix(this.cur.a, WHITE, 0.6), this.cur.orbit);
    ctx.fill();
  }

  private drawFace(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number): void {
    let blink = 1;
    if (this.blinkT >= 0) {
      const bp = clamp(this.blinkT / 0.16, 0, 1);
      blink = 1 - Math.sin(bp * Math.PI) * 0.92;
    }
    const squint = lerp(1, 0.78, this.cur.orbit) * lerp(1, 1.08, this.cur.bars);
    const ew = R * 0.085;
    const eh = R * 0.18 * blink * squint;
    const ex = cx + this.look[0] * R;
    const ey = cy - R * 0.03 + this.look[1] * R;

    ctx.fillStyle = "rgba(255,255,255,0.96)";
    for (const sgn of [-1, 1]) {
      const x = ex + sgn * R * 0.2;
      ctx.beginPath();
      ctx.ellipse(
        x,
        ey,
        (ew / 2) * 1.15,
        Math.max(eh / 2, R * 0.012),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // 倾听态柔和微笑弧线
    if (this.cur.bars > 0.05) {
      ctx.beginPath();
      ctx.arc(ex, ey + R * 0.1, R * 0.1, Math.PI * 0.22, Math.PI * 0.78);
      ctx.strokeStyle = rgba(WHITE, 0.9 * this.cur.bars);
      ctx.lineWidth = Math.max(1.5, R * 0.035);
      ctx.lineCap = "round";
      ctx.stroke();
    }
  }

  public render(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.width;
    const H = this.height;
    ctx.clearRect(0, 0, W, H);

    const reduced = this.isReducedMotion();
    const cx = W / 2;
    const cy = H * 0.46;
    const base = Math.min(W, H * 1.05) * 0.205;
    const breathe = 1 + Math.sin(this.t * 1.4) * 0.018 * this.cur.halo;
    const R =
      base *
      (this.cur.scale + this.pop * 0.06) *
      breathe *
      (1 + this.aiEnv * 0.075 * this.cur.ripple + this.userEnv * 0.035 * this.cur.bars);
    const amp = reduced
      ? this.cur.amp * 0.35
      : this.cur.amp + this.aiEnv * 0.052 * this.cur.ripple + this.userEnv * 0.03 * this.cur.bars;
    const TAU = Math.PI * 2;

    // 1. 柔和环境光晕
    const g = ctx.createRadialGradient(cx, cy, R * 0.35, cx, cy, R * 2.75);
    g.addColorStop(0, rgba(this.cur.glow, this.cur.glowA * (1 + this.aiEnv * 0.65)));
    g.addColorStop(1, rgba(this.cur.glow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 2. 待机呼吸同心环
    if (this.cur.halo > 0.01) {
      for (let i = 0; i < 2; i++) {
        const hr = R * (1.28 + i * 0.22 + Math.sin(this.t * 1.1 + i) * 0.025);
        ctx.beginPath();
        ctx.arc(cx, cy, hr, 0, TAU);
        ctx.strokeStyle = rgba(this.cur.b, (0.17 - i * 0.06) * this.cur.halo);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // 3. 说话态：珊瑚声波光环 + 扩散涟漪
    if (this.cur.ripple > 0.01) {
      ctx.beginPath();
      ctx.arc(cx, cy, R * (1.14 + this.aiEnv * 0.16), 0, TAU);
      ctx.strokeStyle = rgba(this.cur.b, 0.18 * this.cur.ripple + this.aiEnv * 0.14);
      ctx.lineWidth = 6 + this.aiEnv * 6;
      ctx.stroke();
    }
    for (let i = 0; i < this.ripples.length; i++) {
      const p = this.ripples[i].age / 1.7;
      ctx.beginPath();
      ctx.arc(cx, cy, R * (1.06 + p * 1.02), 0, TAU);
      ctx.strokeStyle = rgba(this.cur.b, Math.pow(1 - p, 1.8) * 0.46);
      ctx.lineWidth = 1.5 + (1 - p) * 2.5;
      ctx.stroke();
    }

    // 4. 倾听态：薄荷色 72 根径向音频电平环
    if (this.cur.bars > 0.01) {
      const NB = 72;
      const rot = this.t * 0.12;
      ctx.lineCap = "round";
      ctx.lineWidth = Math.max(2, R * 0.032);
      for (let i = 0; i < NB; i++) {
        const a = (i / NB) * TAU + rot;
        const n = vnoise(i * 0.55 + this.t * 2.4) * 0.5 + 0.5;
        const len = R * (0.035 + this.userEnv * 0.28 * (0.3 + 0.7 * n)) * this.cur.bars;
        const r0 = R * 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
        ctx.strokeStyle = rgba(this.cur.b, (0.36 + n * 0.42) * this.cur.bars);
        ctx.stroke();
      }
    }

    // 5. 思考态：旋转虚线环 + 3 条倾斜椭圆卫星星轨（后半圈）
    const sats: SatelliteItem[] = [];
    if (this.cur.orbit > 0.01) {
      ctx.save();
      ctx.setLineDash([R * 0.05, R * 0.1]);
      ctx.lineDashOffset = -this.t * R * 0.9;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.22, 0, TAU);
      ctx.strokeStyle = rgba(this.cur.b, 0.38 * this.cur.orbit);
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.restore();

      const defs: readonly [number, number, number, number, number][] = [
        [1.42, 0.38, 0.5, 1.15, 5],
        [1.62, 0.3, -0.7, -0.8, 4],
        [1.3, 0.5, 1.5, 1.7, 3.5],
      ];
      defs.forEach((d, j) => {
        const ang = this.t * d[3] + j * 2.1;
        const rx = R * d[0];
        const ry = rx * d[1];
        const lx = Math.cos(ang) * rx;
        const ly = Math.sin(ang) * ry;
        const cr = Math.cos(d[2]);
        const sr = Math.sin(d[2]);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(d[2]);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
        ctx.strokeStyle = rgba(this.cur.b, 0.14 * this.cur.orbit);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();

        sats.push({
          x: cx + lx * cr - ly * sr,
          y: cy + lx * sr + ly * cr,
          z: Math.sin(ang),
          s: d[4] * (R / 90),
        });
      });

      for (const sat of sats) {
        if (sat.z < 0) this.drawSatellite(ctx, sat);
      }
    }

    // 6. 3 层谐波柔体变形 Blob（后两层半透明色晕 + 主球体）
    const ox = Math.sin(this.ft * 0.7) * R * 0.05;
    const oy = Math.cos(this.ft * 0.6) * R * 0.04;

    this.blobPath(ctx, cx + ox, cy + oy, R * 1.1, amp * 1.15 + 0.01, this.ft * 1.1, 2.3);
    ctx.fillStyle = rgba(this.cur.b, this.theme === "warm-dark" ? 0.18 : 0.14);
    ctx.fill();

    this.blobPath(ctx, cx - ox, cy - oy, R * 1.04, amp * 1.05 + 0.006, this.ft * 0.95, 4.1);
    ctx.fillStyle = rgba(this.cur.c, this.theme === "warm-dark" ? 0.42 : 0.5);
    ctx.fill();

    this.blobPath(ctx, cx, cy, R, amp, this.ft, 0.7);
    const mg = ctx.createRadialGradient(
      cx - R * 0.35,
      cy - R * 0.4,
      R * 0.05,
      cx,
      cy,
      R * 1.15,
    );
    mg.addColorStop(0, rgba(mix(this.cur.a, WHITE, 0.45), 1));
    mg.addColorStop(0.45, rgba(mix(this.cur.a, this.cur.b, 0.45), 1));
    mg.addColorStop(1, rgba(this.cur.b, 1));
    ctx.fillStyle = mg;
    ctx.fill();

    // 7. 内部流动光斑
    ctx.save();
    this.blobPath(ctx, cx, cy, R, amp, this.ft, 0.7);
    ctx.clip();
    for (let i = 0; i < 3; i++) {
      const sa =
        this.ft * this.cur.swirl * (0.7 + i * 0.3) * (i % 2 ? -1 : 1) + i * 2.1;
      const sx = cx + Math.cos(sa) * R * 0.48;
      const sy = cy + Math.sin(sa) * R * 0.4;
      this.softCircle(
        ctx,
        sx,
        sy,
        R * (0.62 + i * 0.08),
        i === 1 ? WHITE : i === 0 ? this.cur.c : this.cur.a,
        i === 1 ? 0.32 : 0.5,
      );
    }
    ctx.restore();

    // 8. 柔和边缘高光与左上方镜面反光
    this.blobPath(ctx, cx, cy, R, amp, this.ft, 0.7);
    ctx.strokeStyle =
      this.theme === "warm-dark" ? "rgba(255,245,238,0.28)" : "rgba(255,255,255,0.38)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.save();
    ctx.translate(cx - R * 0.33, cy - R * 0.44);
    ctx.rotate(-0.55);
    const hg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.34);
    hg.addColorStop(0, "rgba(255,255,255,0.62)");
    hg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hg;
    ctx.scale(1, 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.34, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 9. 灵动双眼与倾听微笑
    this.drawFace(ctx, cx, cy, R);

    // 10. 卫星前景半圈
    for (const sat of sats) {
      if (sat.z >= 0) this.drawSatellite(ctx, sat);
    }
  }

  public dispose(): void {
    this.ro?.disconnect();
    this.ro = null;
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    this.canvas.remove();
    this.ctx = null;
  }
}
