// 澄镜 Avatar Lab — VRM interviewer (three.js + @pixiv/three-vrm v3)
// Exposes a small imperative API so it can be wrapped by a React component later:
//   const a = new VrmAvatar(hostEl, { onStatus });  await a.load(url);
//   every frame: a.update(dt, { state, visemes, level, userLevel, userActive }); a.render();
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

const VIS = ['aa', 'ih', 'ou', 'ee', 'oh'];
const rand = (a, b) => a + Math.random() * (b - a);
const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
const smooth = (x) => x * x * (3 - 2 * x);

export class VrmAvatar {
  constructor(container, { onStatus } = {}) {
    this.container = container;
    this.onStatus = onStatus || (() => {});
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.setClearColor(0x000000, 0);
    r.domElement.className = 'vrm-canvas';
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(24, 1, 0.05, 30);
    this.camera.position.set(0, 1.4, 1.5);

    // Soft studio lighting: hemisphere ambient + warm key (front-left, high) + cool fill + rim from behind.
    const hemi = new THREE.HemisphereLight(0xf6f3ff, 0x4d4855, 0.85);
    const key = new THREE.DirectionalLight(0xfff1e2, 1.85); key.position.set(-1.3, 2.3, 2.4);
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.35); fill.position.set(1.8, 1.3, 1.6);
    const rim = new THREE.DirectionalLight(0xcfe0ff, 0.8); rim.position.set(1.2, 2.2, -2.4);
    this.scene.add(hemi, key, fill, rim);

    this.lookTarget = new THREE.Object3D();
    this.scene.add(this.lookTarget);

    this.vrm = null;
    this.loadToken = 0;
    this.t = 0;
    this.st = { speak: 0, listen: 0, think: 0 };
    this.nod = { x: 0, v: 0 };
    this.yawKick = { x: 0, v: 0 };
    this.pulses = [];
    this.blink = { next: rand(1.2, 3.5), t: -1, double: false };
    this.sacc = { next: 0, x: 0, y: 0 };
    this.nextListenNod = rand(2, 4);
    this.levelSlow = 0;
    this.emphCooldown = 0;
    this.thinkSide = 1;
    this.prevState = 'idle';
    this.prevUserActive = false;

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
  }

  N(name) { return this.vrm?.humanoid?.getNormalizedBoneNode(name) || null; }

  /** Rotation in VRM1 normalized convention; x/z are mirrored for VRM 0.x (same as three-vrm's Mixamo example). */
  setBone(name, x, y, z) {
    const n = this.N(name); if (!n) return;
    const f = this.isVRM0 ? -1 : 1;
    n.rotation.set(x * f, y, z * f);
  }

  async load(url) {
    const token = ++this.loadToken;
    this.onStatus({ type: 'loading', progress: 0 });
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    let gltf;
    try {
      gltf = await loader.loadAsync(url, (ev) => {
        if (token === this.loadToken && ev.total) this.onStatus({ type: 'loading', progress: ev.loaded / ev.total });
      });
    } catch (e) {
      if (token === this.loadToken) this.onStatus({ type: 'error', message: `模型加载失败：${e?.message || e}` });
      return false;
    }
    if (token !== this.loadToken) { VRMUtils.deepDispose(gltf.scene); return false; }
    const vrm = gltf.userData.vrm;
    if (!vrm) { this.onStatus({ type: 'error', message: '文件不是有效的 VRM（缺少 VRM / VRMC_vrm 扩展）' }); return false; }

    // Performance clean-ups recommended by three-vrm.
    try { VRMUtils.removeUnnecessaryVertices(gltf.scene); } catch (e) { console.warn(e); }
    try { (VRMUtils.combineSkeletons || VRMUtils.removeUnnecessaryJoints)(gltf.scene); } catch (e) { console.warn(e); }
    try { VRMUtils.combineMorphs?.(vrm); } catch (e) { console.warn(e); }
    VRMUtils.rotateVRM0(vrm); // VRM0 faces -Z; rotate so every model faces +Z (toward the camera)
    vrm.scene.traverse((o) => { o.frustumCulled = false; });

    this.disposeModel();
    this.vrm = vrm;
    this.isVRM0 = vrm.meta?.metaVersion === '0';
    this.scene.add(vrm.scene);
    if (vrm.lookAt) vrm.lookAt.target = this.lookTarget;

    this.calibratePose();
    this.applyPose(0, { tilt: 0, yaw: 0, pitch: 0, lean: 0, breath: 0 });
    vrm.update(0);
    vrm.scene.updateMatrixWorld(true);
    const head = this.N('head');
    this.restHeadPos = head ? head.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.4, 0);
    this.frame();
    this.lookTarget.position.copy(this.camera.position);
    vrm.springBoneManager?.reset?.();
    this.onStatus({ type: 'ready', info: this.describe() });
    return true;
  }

  disposeModel() {
    if (!this.vrm) return;
    this.scene.remove(this.vrm.scene);
    VRMUtils.deepDispose(this.vrm.scene);
    this.vrm = null;
    this.restHeadPos = null;
  }

  /**
   * Arms-down pose that works for both VRM0/VRM1 and any rig quirks:
   * try a rotation, measure where the child joint ends up, flip the sign if it went the wrong way.
   */
  calibratePose() {
    const vrm = this.vrm;
    vrm.humanoid.resetNormalizedPose();
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const upd = () => vrm.scene.updateMatrixWorld(true);
    this.armPose = {};
    for (const side of ['left', 'right']) {
      const up = this.N(`${side}UpperArm`), low = this.N(`${side}LowerArm`), hand = this.N(`${side}Hand`);
      if (!up || !low) continue;
      const DOWN = 1.22, BEND = 0.32;
      up.rotation.set(0, 0, DOWN); upd();
      const zSign = low.getWorldPosition(a).y < up.getWorldPosition(b).y ? 1 : -1;
      up.rotation.set(0, 0, DOWN * zSign); upd();
      let ySign = 1;
      if (hand) {
        low.rotation.set(0, BEND, 0); upd();
        ySign = hand.getWorldPosition(a).z > low.getWorldPosition(b).z ? 1 : -1; // forearm should swing toward camera (+Z)
        low.rotation.set(0, 0, 0);
      }
      this.armPose[side] = { upZ: DOWN * zSign, lowY: BEND * ySign, sideSign: zSign };
    }
    vrm.humanoid.resetNormalizedPose();
  }

  applyPose(t, h = {}) {
    const br = h.breath || 0;
    const lean = h.lean || 0;
    const yaw = h.yaw || 0;
    const pitch = h.pitch || 0;
    const tilt = h.tilt || 0;
    // Breathing: subtle spine/chest pitch + shoulder lift.
    this.setBone('spine', 0.006 * br + lean, yaw * 0.15, 0);
    this.setBone('chest', 0.012 * br, yaw * 0.15, 0);
    this.setBone('upperChest', 0.008 * br, 0, 0);
    this.setBone('leftShoulder', 0, 0, 0.012 * br);
    this.setBone('rightShoulder', 0, 0, -0.012 * br);
    // Head: split between neck (40%) and head (60%).
    this.setBone('neck', pitch * 0.4, yaw * 0.4, tilt * 0.4);
    this.setBone('head', pitch * 0.6, yaw * 0.6, tilt * 0.6);
    // Arms (calibrated, raw rotations).
    for (const side of ['left', 'right']) {
      const p = this.armPose?.[side]; if (!p) continue;
      const up = this.N(`${side}UpperArm`), low = this.N(`${side}LowerArm`);
      up.rotation.set(0, 0, p.upZ * (1 - 0.012 * br));
      low.rotation.set(0, p.lowY, 0);
    }
  }

  frame() {
    if (!this.vrm) return;
    let hp = this.restHeadPos;
    if (!hp) {
      this.vrm.scene.updateMatrixWorld(true);
      const head = this.N('head');
      hp = head ? head.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.4, 0);
    }
    this.headPos = hp;
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = this.camera.aspect || 1;
    const needH = 0.6, needW = 0.56; // metres of subject visible: head + shoulders (video-call bust shot)
    let dist = needH / 2 / Math.tan(fov / 2);
    dist = Math.max(dist, needW / 2 / (Math.tan(fov / 2) * aspect));
    this.camera.position.set(hp.x, hp.y + 0.08, hp.z + dist);
    this.camera.lookAt(hp.x, hp.y - 0.04, hp.z); // slight look-down
  }

  resize() {
    const cw = this.container.clientWidth, ch = this.container.clientHeight;
    if (!cw || !ch) return;
    this.renderer.setSize(cw, ch, false);
    this.camera.aspect = cw / ch;
    this.camera.updateProjectionMatrix();
    this.frame();
  }

  describe() {
    const m = this.vrm.meta || {};
    const em = this.vrm.expressionManager;
    const rawAuthor = m.author || (m.authors || []).join(', ');
    return {
      version: this.isVRM0 ? 'VRM 0.x' : 'VRM 1.0',
      title: m.title || m.name || '(未命名)',
      author: rawAuthor || (m.licenseName === 'CC0' ? 'VRoid Official (未署名)' : '-'),
      license: m.licenseName || m.licenseUrl || '-',
      visemes: VIS.filter((k) => em?.getExpression(k)),
      hasRelaxed: !!em?.getExpression('relaxed'),
      hasBlink: !!em?.getExpression('blink'),
    };
  }

  addNod(amp = 0.07) {
    this.pulses.push({ t0: this.t, dur: rand(0.75, 0.95), amp });
    if (Math.random() < 0.3) this.pulses.push({ t0: this.t + 0.7, dur: 0.65, amp: amp * 0.65 });
  }

  updateBlink(dt) {
    const b = this.blink;
    b.next -= dt;
    if (b.t < 0 && b.next <= 0) { b.t = 0; b.double = Math.random() < 0.18; }
    if (b.t < 0) return 0;
    b.t += dt;
    const T = 0.16, p = b.t / T;
    let v = p < 0.38 ? p / 0.38 : p < 0.5 ? 1 : 1 - (p - 0.5) / 0.5;
    if (b.t >= T) {
      v = 0; b.t = -1;
      if (b.double) { b.double = false; b.next = 0.1; } else b.next = rand(2, 6);
    }
    return smooth(Math.max(0, Math.min(1, v)));
  }

  /**
   * @param {number} dt seconds
   * @param {{state:'idle'|'speaking'|'listening'|'thinking', visemes:Record<string,number>, level:number, userLevel?:number, userActive?:boolean}} inp
   */
  update(dt, inp) {
    if (!this.vrm) return;
    dt = Math.min(dt, 0.05);
    const t = (this.t += dt);
    const S = this.st;
    const state = inp.state;
    if (state !== this.prevState) {
      if (state === 'thinking') this.thinkSide = Math.random() < 0.5 ? -1 : 1;
      if (state === 'listening') this.nextListenNod = rand(1.2, 2.5);
      this.prevState = state;
    }
    S.speak = damp(S.speak, state === 'speaking' ? 1 : 0, 8, dt);
    S.listen = damp(S.listen, state === 'listening' ? 1 : 0, 3, dt);
    S.think = damp(S.think, state === 'thinking' ? 1 : 0, 3.2, dt);

    // Speaking: small head emphasis on energy peaks.
    const level = state === 'speaking' ? inp.level : 0;
    this.levelSlow = damp(this.levelSlow, level, 2.2, dt);
    this.emphCooldown -= dt;
    if (state === 'speaking' && level - this.levelSlow > 0.16 && this.emphCooldown <= 0) {
      this.nod.v += rand(0.3, 0.6);
      this.yawKick.v += rand(-0.25, 0.25);
      this.emphCooldown = rand(0.45, 1.0);
    }
    for (const s of [this.nod, this.yawKick]) { s.v += (-60 * s.x - 11 * s.v) * dt; s.x += s.v * dt; }

    // Listening: slow nods, more frequent while the user is talking, plus an acknowledgement nod when they pause.
    if (state === 'listening') {
      this.nextListenNod -= dt * (inp.userActive ? 1.7 : 1);
      if (this.nextListenNod <= 0) { this.addNod(rand(0.05, 0.08)); this.nextListenNod = rand(3, 6); }
      if (this.prevUserActive && !inp.userActive) { this.addNod(0.09); this.nextListenNod = rand(2.5, 5); }
    }
    this.prevUserActive = !!inp.userActive;
    let pulse = 0;
    this.pulses = this.pulses.filter((p) => t < p.t0 + p.dur);
    for (const p of this.pulses) if (t >= p.t0) pulse += p.amp * Math.sin(Math.PI * ((t - p.t0) / p.dur)) ** 2;

    // Micro head motion (layered sines ~ smooth noise); calmer while thinking.
    const m = 1 + S.speak * 0.5 - S.think * 0.4;
    const yawN = (0.03 * Math.sin(t * 0.37) + 0.016 * Math.sin(t * 0.91 + 1.3)) * m;
    const pitchN = (0.014 * Math.sin(t * 0.53 + 0.4) + 0.008 * Math.sin(t * 1.31)) * m;
    const rollN = 0.012 * Math.sin(t * 0.29 + 2.1) * m;
    const head = {
      yaw: yawN + S.think * 0.12 * this.thinkSide + this.yawKick.x * 0.5,
      pitch: pitchN + S.listen * 0.035 - S.think * 0.06 + this.nod.x + pulse + S.speak * inp.level * 0.025,
      tilt: rollN + S.listen * 0.065 + S.think * 0.085 * this.thinkSide,
      lean: S.listen * 0.03,
      breath: Math.sin((t * 2 * Math.PI) / 4.3),
    };
    this.applyPose(t, head);

    // Eyes: look at the camera with micro-saccades; thinking glances up to one side.
    this.sacc.next -= dt;
    if (this.sacc.next <= 0) { this.sacc.x = rand(-0.035, 0.035); this.sacc.y = rand(-0.02, 0.025); this.sacc.next = rand(0.6, 2.6); }
    const cam = this.camera.position;
    const lx = cam.x + this.sacc.x * (1 - S.think) + S.think * 0.5 * this.thinkSide;
    const ly = cam.y + this.sacc.y * (1 - S.think) + S.think * 0.42;
    const lp = this.lookTarget.position;
    lp.set(damp(lp.x, lx, 14, dt), damp(lp.y, ly, 14, dt), cam.z);

    // Expressions.
    const em = this.vrm.expressionManager;
    if (em) {
      em.setValue('blink', this.updateBlink(dt) * (1 - S.think * 0.15));
      const mouth = S.speak;
      for (const k of VIS) em.setValue(k, (inp.visemes?.[k] || 0) * mouth);
      const smile = S.listen * 0.32 + S.speak * 0.06 + (1 - S.listen - S.speak - S.think) * 0.04;
      if (em.getExpression('relaxed')) { em.setValue('relaxed', smile); em.setValue('happy', S.listen * 0.06); }
      else em.setValue('happy', smile * 0.6);
    }
    this.vrm.update(dt);
  }

  render() { this.renderer.render(this.scene, this.camera); }

  dispose() {
    this.loadToken++;
    this.ro.disconnect();
    this.disposeModel();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
