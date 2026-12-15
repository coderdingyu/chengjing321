// 澄镜 v2 · 3D VRM 实时口型面试官渲染引擎（按需动态加载，不阻塞首屏）
// 兼容 VRM 0.x 与 VRM 1.0，自适应 C（温暖浅色）/ D（温暖夜色）摄影棚布光

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  VRM,
  VRMLoaderPlugin,
  VRMUtils,
  type VRMHumanBoneName,
} from "@pixiv/three-vrm";
import { VISEMES, type VisemeWeights } from "./audio";

export type CoreVrmState = "idle" | "speaking" | "listening" | "thinking";

export type InterviewerStance = "warm" | "neutral" | "probing" | "skeptical" | "encouraging";
export type InterviewerGesture = "none" | "nod" | "open_palm" | "enumerate" | "lean_in" | "check_notes";
export type InterviewerGaze = "camera" | "resume" | "thinking";

export interface InterviewerBehaviorCue {
  stance?: InterviewerStance;
  gesture?: InterviewerGesture;
  gaze?: InterviewerGaze;
}

export interface VrmModelInfo {
  version: string;
  title: string;
  author: string;
  license: string;
  visemes: string[];
  hasRelaxed: boolean;
  hasBlink: boolean;
}

export type VrmStatusEvent =
  | { type: "loading"; progress: number }
  | { type: "ready"; info: VrmModelInfo }
  | { type: "error"; message: string };

export interface VrmUpdateInput {
  state: CoreVrmState;
  visemes: Partial<VisemeWeights>;
  level: number;
  userLevel?: number;
  userActive?: boolean;
  style?: string;
  cue?: InterviewerBehaviorCue;
  beat?: number;
  closure?: number;
}

interface ArmCalibration {
  upZ: number;
  lowY: number;
  sideSign: number;
}

interface Spring1D {
  x: number;
  v: number;
}

interface NodPulse {
  t0: number;
  dur: number;
  amp: number;
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const damp = (cur: number, target: number, lambda: number, dt: number): number =>
  cur + (target - cur) * (1 - Math.exp(-lambda * dt));
const smooth = (x: number): number => x * x * (3 - 2 * x);

function detectVrmTheme(): "warm" | "warm-dark" {
  if (typeof document === "undefined") return "warm";
  const attr = document.documentElement.getAttribute("data-theme");
  return attr === "warm-dark" || attr === "ink" || attr === "dark"
    ? "warm-dark"
    : "warm";
}

// 模块级二进制缓存，避免同一轮面试官切换模式时重复下载 .vrm
const vrmArrayBufferCache = new Map<string, Promise<ArrayBuffer>>();

export function prefetchVrmBinary(url: string): Promise<ArrayBuffer> {
  if (url.startsWith("blob:")) {
    return fetch(url).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    });
  }
  let cached = vrmArrayBufferCache.get(url);
  if (!cached) {
    cached = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .catch((err) => {
        vrmArrayBufferCache.delete(url);
        throw err;
      });
    vrmArrayBufferCache.set(url, cached);
  }
  return cached;
}

export class VrmAvatar {
  private readonly container: HTMLElement;
  private readonly onStatus: (status: VrmStatusEvent) => void;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.05, 30);
  private readonly lookTarget = new THREE.Object3D();

  private readonly hemiLight = new THREE.HemisphereLight(0xfff6ee, 0x7c675b, 0.92);
  private readonly keyLight = new THREE.DirectionalLight(0xfff0df, 1.85);
  private readonly fillLight = new THREE.DirectionalLight(0xffe8d9, 0.42);
  private readonly rimLight = new THREE.DirectionalLight(0xffdfd0, 0.78);

  private vrm: VRM | null = null;
  private isVRM0 = false;
  private restHeadPos: THREE.Vector3 | null = null;
  private armPose: Partial<Record<"left" | "right", ArmCalibration>> = {};

  private loadToken = 0;
  private disposed = false;
  private t = 0;
  private st = { speak: 0, listen: 0, think: 0 };
  private nod: Spring1D = { x: 0, v: 0 };
  private yawKick: Spring1D = { x: 0, v: 0 };
  private pulses: NodPulse[] = [];
  private blink = { next: rand(1.2, 3.5), t: -1, double: false };
  private sacc = { next: 0, x: 0, y: 0 };
  private nextListenNod = rand(2, 4);
  private levelSlow = 0;
  private emphCooldown = 0;
  private thinkSide = 1;
  private prevState: CoreVrmState = "idle";
  private prevUserActive = false;
  private gest = { openPalm: 0, enumerate: 0, leanIn: 0, checkNotes: 0 };
  private expr = { smile: 0, happy: 0, focus: 0, browRaise: 0 };
  private notesGlanceTimer = 0;
  private prevCueKey = "";

  private ro: ResizeObserver | null = null;
  private themeObserver: MutationObserver | null = null;
  private reducedMql: MediaQueryList | null = null;

  constructor(
    container: HTMLElement,
    opts: { onStatus?: (status: VrmStatusEvent) => void } = {},
  ) {
    this.container = container;
    this.onStatus = opts.onStatus ?? (() => {});

    try {
      const r = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
      r.setPixelRatio(Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2));
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.setClearColor(0x000000, 0);
      r.domElement.className = "cj-vrm-canvas";
      r.domElement.style.cssText =
        "position:absolute;inset:0;width:100%;height:100%;display:block;";
      r.domElement.addEventListener("webglcontextlost", this.handleContextLost);
      container.appendChild(r.domElement);
      this.renderer = r;
    } catch (err) {
      this.onStatus({
        type: "error",
        message: `浏览器未开启 WebGL 3D 加速：${(err as Error)?.message || "初始化失败"}`,
      });
      return;
    }

    this.camera.position.set(0, 1.4, 1.5);
    this.keyLight.position.set(-1.3, 2.3, 2.4);
    this.fillLight.position.set(1.8, 1.3, 1.6);
    this.rimLight.position.set(1.2, 2.2, -2.4);
    this.scene.add(this.hemiLight, this.keyLight, this.fillLight, this.rimLight);
    this.scene.add(this.lookTarget);

    this.applyThemeLighting(detectVrmTheme());

    if (typeof window !== "undefined") {
      this.reducedMql = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
      if (typeof ResizeObserver !== "undefined") {
        this.ro = new ResizeObserver(() => this.resize());
        this.ro.observe(container);
      }
    }
    if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
      this.themeObserver = new MutationObserver(() => {
        this.applyThemeLighting(detectVrmTheme());
      });
      this.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }

    this.resize();
  }

  private handleContextLost = (ev: Event): void => {
    ev.preventDefault();
    if (!this.disposed) {
      this.onStatus({
        type: "error",
        message: "WebGL 渲染上下文已释放，已自动切换为声波光球",
      });
    }
  };

  /**
   * 随 `data-theme`（`warm` 温暖浅色 vs `warm-dark` 温暖夜色）调节暖色主光、辅光与轮廓光。
   */
  public applyThemeLighting(theme: "warm" | "warm-dark"): void {
    if (theme === "warm-dark") {
      this.hemiLight.color.setHex(0xffeadb);
      this.hemiLight.groundColor.setHex(0x2e211b);
      this.hemiLight.intensity = 0.8;

      this.keyLight.color.setHex(0xffe3ca);
      this.keyLight.intensity = 1.72;

      this.fillLight.color.setHex(0xd8ab96);
      this.fillLight.intensity = 0.36;

      this.rimLight.color.setHex(0xff9b7a);
      this.rimLight.intensity = 0.95;
    } else {
      this.hemiLight.color.setHex(0xfff7ef);
      this.hemiLight.groundColor.setHex(0x8a7265);
      this.hemiLight.intensity = 0.95;

      this.keyLight.color.setHex(0xfff0df);
      this.keyLight.intensity = 1.85;

      this.fillLight.color.setHex(0xffe8d9);
      this.fillLight.intensity = 0.44;

      this.rimLight.color.setHex(0xffd7c4);
      this.rimLight.intensity = 0.78;
    }
  }

  private getBone(name: VRMHumanBoneName): THREE.Object3D | null {
    return this.vrm?.humanoid?.getNormalizedBoneNode(name) ?? null;
  }

  /** VRM 1.0 归一化旋转约定；VRM 0.x 自动镜像 X/Z 轴 */
  private setBone(name: VRMHumanBoneName, x: number, y: number, z: number): void {
    const n = this.getBone(name);
    if (!n) return;
    const f = this.isVRM0 ? -1 : 1;
    n.rotation.set(x * f, y, z * f);
  }

  public async load(url: string): Promise<boolean> {
    if (!this.renderer || this.disposed) return false;
    const token = ++this.loadToken;
    this.onStatus({ type: "loading", progress: 0 });

    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    let gltf: Awaited<ReturnType<GLTFLoader["loadAsync"]>>;
    try {
      const cached = !url.startsWith("blob:") ? vrmArrayBufferCache.get(url) : undefined;
      if (cached) {
        this.onStatus({ type: "loading", progress: 0.7 });
        const buffer = await cached;
        if (token !== this.loadToken || this.disposed) return false;
        this.onStatus({ type: "loading", progress: 0.9 });
        gltf = await loader.parseAsync(buffer.slice(0), "");
      } else {
        gltf = await loader.loadAsync(url, (ev) => {
          if (token === this.loadToken && ev.total > 0) {
            this.onStatus({ type: "loading", progress: ev.loaded / ev.total });
          }
        });
      }
    } catch (err) {
      if (token === this.loadToken && !this.disposed) {
        this.onStatus({
          type: "error",
          message: `3D 模型加载失败：${(err as Error)?.message || String(err)}`,
        });
      }
      return false;
    }

    if (token !== this.loadToken || this.disposed) {
      VRMUtils.deepDispose(gltf.scene);
      return false;
    }

    const vrm = gltf.userData.vrm as VRM | undefined;
    if (!vrm) {
      VRMUtils.deepDispose(gltf.scene);
      this.onStatus({
        type: "error",
        message: "所选文件不是有效的 VRM 模型（缺少 VRM / VRMC_vrm 扩展）",
      });
      return false;
    }

    try {
      VRMUtils.removeUnnecessaryVertices(gltf.scene);
    } catch {
      /* ignore optional optimization errors */
    }
    try {
      const cleanup = VRMUtils.combineSkeletons ?? VRMUtils.removeUnnecessaryJoints;
      cleanup(gltf.scene);
    } catch {
      /* ignore optional optimization errors */
    }
    try {
      VRMUtils.combineMorphs?.(vrm);
    } catch {
      /* ignore optional optimization errors */
    }

    VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
    });

    this.disposeModel();
    this.vrm = vrm;
    this.isVRM0 = vrm.meta?.metaVersion === "0";
    this.scene.add(vrm.scene);
    if (vrm.lookAt) {
      vrm.lookAt.target = this.lookTarget;
    }

    this.calibratePose();
    this.applyPose({ tilt: 0, yaw: 0, pitch: 0, lean: 0, breath: 0 });
    vrm.update(0);
    vrm.scene.updateMatrixWorld(true);

    const head = this.getBone("head");
    this.restHeadPos = head
      ? head.getWorldPosition(new THREE.Vector3())
      : new THREE.Vector3(0, 1.4, 0);
    this.frame();
    this.lookTarget.position.copy(this.camera.position);
    vrm.springBoneManager?.reset();

    this.onStatus({ type: "ready", info: this.describe() });
    return true;
  }

  private disposeModel(): void {
    if (!this.vrm) return;
    this.scene.remove(this.vrm.scene);
    VRMUtils.deepDispose(this.vrm.scene);
    this.vrm = null;
    this.restHeadPos = null;
  }

  /**
   * 实测关节世界坐标自动校准自然垂臂与微屈前臂姿态（彻底消除 VRM 0.x / 1.0 T-pose）。
   */
  private calibratePose(): void {
    const vrm = this.vrm;
    if (!vrm) return;
    vrm.humanoid.resetNormalizedPose();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const upd = () => vrm.scene.updateMatrixWorld(true);
    this.armPose = {};

    for (const side of ["left", "right"] as const) {
      const up = this.getBone(`${side}UpperArm`);
      const low = this.getBone(`${side}LowerArm`);
      const hand = this.getBone(`${side}Hand`);
      if (!up || !low) continue;

      const DOWN = 1.22;
      const BEND = 0.32;
      up.rotation.set(0, 0, DOWN);
      upd();
      const zSign =
        low.getWorldPosition(a).y < up.getWorldPosition(b).y ? 1 : -1;
      up.rotation.set(0, 0, DOWN * zSign);
      upd();

      let ySign = 1;
      if (hand) {
        low.rotation.set(0, BEND, 0);
        upd();
        ySign =
          hand.getWorldPosition(a).z > low.getWorldPosition(b).z ? 1 : -1;
        low.rotation.set(0, 0, 0);
      }
      this.armPose[side] = {
        upZ: DOWN * zSign,
        lowY: BEND * ySign,
        sideSign: zSign,
      };
    }

    vrm.humanoid.resetNormalizedPose();
  }

  private applyPose(h: {
    breath?: number;
    lean?: number;
    yaw?: number;
    pitch?: number;
    tilt?: number;
    gesturePhase?: number;
    beat?: number;
    speakWeight?: number;
  }): void {
    const br = h.breath ?? 0;
    const lean = h.lean ?? 0;
    const yaw = h.yaw ?? 0;
    const pitch = h.pitch ?? 0;
    const tilt = h.tilt ?? 0;
    const phase = h.gesturePhase ?? 0;
    const beat = h.beat ?? 0;
    const spk = h.speakWeight ?? 0;
    const g = this.gest;

    this.setBone("spine", 0.006 * br + lean, yaw * 0.16, 0);
    this.setBone("chest", 0.012 * br + lean * 0.45, yaw * 0.16, 0);
    this.setBone("upperChest", 0.008 * br, 0, 0);
    this.setBone("leftShoulder", 0, 0, 0.014 * br + g.openPalm * 0.04);
    this.setBone("rightShoulder", 0, 0, -0.014 * br - (g.openPalm + g.enumerate) * 0.045);

    this.setBone("neck", pitch * 0.4, yaw * 0.4, tilt * 0.4);
    this.setBone("head", pitch * 0.6, yaw * 0.6, tilt * 0.6);

    const wave = Math.sin(phase * 2.4);
    const beatLift = beat * 0.16 + spk * 0.05 * Math.sin(phase * 3.1);

    for (const side of ["left", "right"] as const) {
      const p = this.armPose[side];
      if (!p) continue;
      const up = this.getBone(`${side}UpperArm`);
      const low = this.getBone(`${side}LowerArm`);
      const hand = this.getBone(`${side}Hand`);
      const isRight = side === "right";
      const s = isRight ? 1 : -1;

      // Natural conversational upper-arm & forearm articulation (replacing frozen vertical arms)
      const gestureAmt = isRight
        ? Math.min(1, g.openPalm + g.enumerate * 0.95 + spk * 0.22)
        : Math.min(1, g.openPalm * 0.72 + g.checkNotes * 0.85 + spk * 0.1);

      const upX = -(0.14 + gestureAmt * 0.34 + (isRight ? beatLift * 0.45 : g.checkNotes * 0.28));
      const upY = s * (0.08 + g.openPalm * 0.14);
      const upZ = p.upZ * (1 - 0.014 * br - gestureAmt * 0.14);

      const lowBend = 0.26 + gestureAmt * 0.58 + (isRight ? beatLift * 0.55 + g.enumerate * 0.12 * wave : g.checkNotes * 0.35);
      const lowY = p.lowY * (1 + gestureAmt * 0.25);

      if (up) up.rotation.set(upX * (this.isVRM0 ? -1 : 1), upY, upZ);
      if (low) low.rotation.set(-lowBend * (this.isVRM0 ? -1 : 1), lowY, 0);
      if (hand) {
        const wristTwist = isRight
          ? g.openPalm * 0.36 + g.enumerate * (0.14 + 0.12 * wave)
          : -g.openPalm * 0.28 + g.checkNotes * 0.22;
        hand.rotation.set(0.08 * gestureAmt, wristTwist, s * 0.08 * g.openPalm);
      }

      // Subtle natural finger curl (relaxed curve at rest, gently open during open_palm/enumerate)
      const fingerCurl = Math.max(0.04, 0.28 - (g.openPalm * 0.2 + g.enumerate * 0.12));
      const fSign = (this.isVRM0 ? -1 : 1) * (isRight ? -1 : 1);
      for (const finger of ["Index", "Middle", "Ring", "Little"] as const) {
        const prox = this.getBone(`${side}${finger}Proximal` as VRMHumanBoneName);
        const inter = this.getBone(`${side}${finger}Intermediate` as VRMHumanBoneName);
        if (prox) prox.rotation.set(0, 0, fingerCurl * fSign);
        if (inter) inter.rotation.set(0, 0, fingerCurl * 0.8 * fSign);
      }
    }
  }

  /** 半身视频通话构图（24° 人像镜头，展现头肩、胸腔与对话手势区域） */
  public frame(): void {
    if (!this.vrm) return;
    let hp = this.restHeadPos;
    if (!hp) {
      this.vrm.scene.updateMatrixWorld(true);
      const head = this.getBone("head");
      hp = head
        ? head.getWorldPosition(new THREE.Vector3())
        : new THREE.Vector3(0, 1.4, 0);
    }
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = this.camera.aspect || 1;
    const needH = 0.72;
    const needW = 0.66;
    let dist = needH / 2 / Math.tan(fov / 2);
    dist = Math.max(dist, needW / 2 / (Math.tan(fov / 2) * aspect));
    this.camera.position.set(hp.x, hp.y + 0.03, hp.z + dist);
    this.camera.lookAt(hp.x, hp.y - 0.1, hp.z);
  }

  public resize(): void {
    if (!this.renderer) return;
    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    if (!cw || !ch) return;
    this.renderer.setSize(cw, ch, false);
    this.camera.aspect = cw / ch;
    this.camera.updateProjectionMatrix();
    this.frame();
  }

  public describe(): VrmModelInfo {
    const m = (this.vrm?.meta ?? {}) as unknown as Record<string, unknown>;
    const em = this.vrm?.expressionManager;
    const authors = Array.isArray(m.authors) ? (m.authors as string[]).join(", ") : "";
    const rawAuthor = (typeof m.author === "string" && m.author) || authors;
    const licenseName = typeof m.licenseName === "string" ? m.licenseName : "";
    const licenseUrl = typeof m.licenseUrl === "string" ? m.licenseUrl : "";
    const title =
      (typeof m.title === "string" && m.title) ||
      (typeof m.name === "string" && m.name) ||
      "(未命名模型)";

    return {
      version: this.isVRM0 ? "VRM 0.x" : "VRM 1.0",
      title,
      author: rawAuthor || (licenseName === "CC0" ? "VRoid Official" : "-"),
      license: licenseName || licenseUrl || "-",
      visemes: VISEMES.filter((k) => !!em?.getExpression(k)),
      hasRelaxed: !!em?.getExpression("relaxed"),
      hasBlink: !!em?.getExpression("blink"),
    };
  }

  private addNod(amp = 0.07): void {
    this.pulses.push({ t0: this.t, dur: rand(0.75, 0.95), amp });
    if (Math.random() < 0.3) {
      this.pulses.push({ t0: this.t + 0.7, dur: 0.65, amp: amp * 0.65 });
    }
  }

  private updateBlink(dt: number): number {
    const b = this.blink;
    b.next -= dt;
    if (b.t < 0 && b.next <= 0) {
      b.t = 0;
      b.double = Math.random() < 0.18;
    }
    if (b.t < 0) return 0;
    b.t += dt;
    const T = 0.16;
    const p = b.t / T;
    let v = p < 0.38 ? p / 0.38 : p < 0.5 ? 1 : 1 - (p - 0.5) / 0.5;
    if (b.t >= T) {
      v = 0;
      b.t = -1;
      if (b.double) {
        b.double = false;
        b.next = 0.1;
      } else {
        b.next = rand(2, 6);
      }
    }
    return smooth(Math.max(0, Math.min(1, v)));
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

  public update(rawDt: number, inp: VrmUpdateInput): void {
    if (!this.vrm) return;
    const dt = Math.max(0, Math.min(0.05, rawDt));
    const reduced = this.isReducedMotion();
    const t = (this.t += dt);
    const S = this.st;
    const state = inp.state;
    const cue = inp.cue || {};
    const style = (inp.style || "rigorous").toLowerCase();
    const beat = inp.beat ?? 0;
    const cueKey = `${cue.stance || ""}|${cue.gesture || ""}|${cue.gaze || ""}`;

    if (cueKey !== this.prevCueKey) {
      this.prevCueKey = cueKey;
      if (!reduced && cue.gesture === "nod") {
        this.addNod(0.085);
      }
      if (!reduced && (cue.gaze === "resume" || cue.gesture === "check_notes")) {
        this.notesGlanceTimer = 2.2;
      }
    }
    if (this.notesGlanceTimer > 0) {
      this.notesGlanceTimer = Math.max(0, this.notesGlanceTimer - dt);
    }

    if (state !== this.prevState) {
      if (state === "thinking") this.thinkSide = Math.random() < 0.5 ? -1 : 1;
      if (state === "listening") this.nextListenNod = rand(2.2, 4.0);
      if (state === "speaking" && !reduced && cue.gaze === "resume") {
        this.notesGlanceTimer = Math.max(this.notesGlanceTimer, 1.8);
      }
      this.prevState = state;
    }

    S.speak = damp(S.speak, state === "speaking" ? 1 : 0, 8, dt);
    S.listen = damp(S.listen, state === "listening" ? 1 : 0, 3.2, dt);
    S.think = damp(S.think, state === "thinking" ? 1 : 0, 3.2, dt);

    // Smoothly blend semantic gesture channels
    const speakingActive = state === "speaking" && !reduced;
    this.gest.openPalm = damp(this.gest.openPalm, speakingActive && cue.gesture === "open_palm" ? 1 : 0, 4.5, dt);
    this.gest.enumerate = damp(this.gest.enumerate, speakingActive && cue.gesture === "enumerate" ? 1 : 0, 4.5, dt);
    this.gest.leanIn = damp(
      this.gest.leanIn,
      !reduced && (cue.gesture === "lean_in" || (state === "listening" && (cue.stance === "probing" || style === "strict"))) ? 1 : 0,
      3.5,
      dt,
    );
    this.gest.checkNotes = damp(this.gest.checkNotes, this.notesGlanceTimer > 0.2 && !reduced ? 1 : 0, 4.5, dt);

    const level = state === "speaking" ? inp.level : 0;
    this.levelSlow = damp(this.levelSlow, level, 2.2, dt);
    this.emphCooldown -= dt;
    if (
      !reduced &&
      state === "speaking" &&
      (level - this.levelSlow > 0.16 || beat > 0.72) &&
      this.emphCooldown <= 0
    ) {
      this.nod.v += rand(0.24, 0.48);
      this.yawKick.v += rand(-0.2, 0.2);
      this.emphCooldown = rand(0.55, 1.15);
    }
    for (const s of [this.nod, this.yawKick]) {
      s.v += (-60 * s.x - 11 * s.v) * dt;
      s.x += s.v * dt;
    }

    // Semantic listening nods: only nod while candidate is actively speaking or finishes a phrase (no blind timer nodding during silence)
    if (!reduced && state === "listening") {
      if (inp.userActive) {
        this.nextListenNod -= dt * 1.4;
        if (this.nextListenNod <= 0) {
          this.addNod(rand(0.055, 0.085));
          this.nextListenNod = rand(3.2, 5.5);
        }
      }
      if (this.prevUserActive && !inp.userActive) {
        this.addNod(0.085);
        this.nextListenNod = rand(3.0, 5.0);
      }
    }
    this.prevUserActive = !!inp.userActive;

    let pulse = 0;
    this.pulses = this.pulses.filter((p) => t < p.t0 + p.dur);
    for (const p of this.pulses) {
      if (t >= p.t0) {
        pulse += p.amp * Math.sin(Math.PI * ((t - p.t0) / p.dur)) ** 2;
      }
    }

    const motionScale = reduced ? 0.15 : 1;
    const m = (1 + S.speak * 0.45 - S.think * 0.35) * motionScale;
    const yawN = (0.026 * Math.sin(t * 0.37) + 0.014 * Math.sin(t * 0.91 + 1.3)) * m;
    const pitchN = (0.012 * Math.sin(t * 0.53 + 0.4) + 0.007 * Math.sin(t * 1.31)) * m;
    const rollN = 0.01 * Math.sin(t * 0.29 + 2.1) * m;
    const notesPitch = this.gest.checkNotes * 0.15 * motionScale;

    this.applyPose({
      yaw: yawN + S.think * 0.12 * this.thinkSide * motionScale + this.yawKick.x * 0.45 - this.gest.checkNotes * 0.06,
      pitch:
        pitchN +
        S.listen * 0.032 -
        S.think * 0.055 * motionScale +
        notesPitch +
        this.nod.x +
        pulse +
        S.speak * inp.level * 0.022,
      tilt: rollN + S.listen * 0.055 * motionScale + S.think * 0.08 * this.thinkSide * motionScale,
      lean: (S.listen * 0.028 + this.gest.leanIn * 0.065) * motionScale,
      breath: Math.sin((t * 2 * Math.PI) / 4.3) * (reduced ? 0.35 : 1),
      gesturePhase: t,
      beat: reduced ? 0 : beat,
      speakWeight: S.speak * motionScale,
    });

    // 视线微眼跳、思考移目与低头看简历笔记
    this.sacc.next -= dt;
    if (this.sacc.next <= 0) {
      this.sacc.x = reduced ? 0 : rand(-0.03, 0.03);
      this.sacc.y = reduced ? 0 : rand(-0.018, 0.022);
      this.sacc.next = rand(0.7, 2.5);
    }
    const cam = this.camera.position;
    const gazeThink = Math.max(S.think, cue.gaze === "thinking" ? 0.65 : 0);
    const gazeResume = this.gest.checkNotes;
    const lx = cam.x + this.sacc.x * (1 - gazeThink) + gazeThink * 0.48 * this.thinkSide - gazeResume * 0.18;
    const ly = cam.y + this.sacc.y * (1 - gazeThink) + gazeThink * 0.38 - gazeResume * 0.48;
    const lp = this.lookTarget.position;
    lp.set(damp(lp.x, lx, 12, dt), damp(lp.y, ly, 12, dt), cam.z);

    // 音素协同口型 + 唇闭合 + 性格/语义微表情（眉眼专注、挑眉、温暖微笑）
    const em = this.vrm.expressionManager;
    if (em) {
      const blinkVal = reduced ? 0 : this.updateBlink(dt) * (1 - S.think * 0.15);
      em.setValue("blink", blinkVal);
      const mouth = S.speak * (1 - (inp.closure ?? 0) * 0.85);
      for (const k of VISEMES) {
        em.setValue(k, (inp.visemes[k] ?? 0) * mouth);
      }

      const isWarm = cue.stance === "warm" || cue.stance === "encouraging" || style === "gentle";
      const isProbing = cue.stance === "probing" || cue.stance === "skeptical" || style === "strict";

      const targetSmile = isWarm
        ? S.listen * 0.42 + S.speak * 0.16 + 0.12
        : isProbing
          ? S.listen * 0.08 + 0.02
          : S.listen * 0.24 + S.speak * 0.06 + 0.05;
      const targetHappy = isWarm ? S.listen * 0.18 + (cue.stance === "encouraging" ? 0.14 : 0.06) : S.listen * 0.04;
      const targetFocus =
        (cue.stance === "skeptical" ? 0.22 : cue.stance === "probing" ? 0.15 : style === "strict" ? 0.12 : 0) *
        (0.55 + 0.45 * Math.max(S.speak, S.listen));
      const targetBrowRaise = !reduced && S.speak > 0.2 ? Math.min(0.18, beat * 0.14 + (cue.gesture === "open_palm" ? 0.07 : 0)) : 0;

      this.expr.smile = damp(this.expr.smile, targetSmile, 5, dt);
      this.expr.happy = damp(this.expr.happy, targetHappy, 5, dt);
      this.expr.focus = damp(this.expr.focus, targetFocus, 5, dt);
      this.expr.browRaise = damp(this.expr.browRaise, targetBrowRaise, 8, dt);

      if (em.getExpression("relaxed")) {
        em.setValue("relaxed", this.expr.smile);
        em.setValue("happy", this.expr.happy);
      } else {
        em.setValue("happy", this.expr.smile * 0.6);
      }
      if (em.getExpression("angry")) {
        // Subtle 0.12-0.22 brow concentration for strict/probing stance (never cartoon rage)
        em.setValue("angry", this.expr.focus);
      }
      if (em.getExpression("surprised")) {
        em.setValue("surprised", this.expr.browRaise);
      }
    }

    this.vrm.update(dt);
  }

  public render(): void {
    if (!this.renderer) return;
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadToken++;
    this.ro?.disconnect();
    this.ro = null;
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    this.disposeModel();
    if (this.renderer) {
      this.renderer.domElement.removeEventListener(
        "webglcontextlost",
        this.handleContextLost,
      );
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }
  }
}
