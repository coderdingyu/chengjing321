# 澄镜 · 虚拟面试官实验室（Avatar Lab）

`avatar-lab` 是「澄镜 v2」用于评估与打磨 **AI 面试官视觉形象方案** 的独立纯前端实验室，支持在同一套实时音频特征管线下对比 **3D VRM 实时口型形象** 与 **抽象声波光球（Voice Orb）**，并已将核心渲染与音频特征提取解耦为无框架 ES Module，可直接平滑迁入 `frontend/` React 生产工程。

---

## 1. 目录结构与核心特性

```text
design/mockups/v2/avatar-lab/
├── index.html          # 实验室页面（含本地化 importmap 与返回 ../index.html 入口）
├── lab.css             # 响应式布局样式（支持桌面端双栏与 390px 移动端自适应）
├── lab.js              # 页面状态机、控制面板、实时音量与 5 元音权重仪表
├── vrm-avatar.js       # 3D VRM 面试官渲染器（兼容 VRM 0.x / 1.0、校准垂臂、半身构图、口型与微表情）
├── orb.js              # 零依赖原生 WebGL 抽象声波光球（Simplex 噪声 + 四态色板/涟漪/星轨）
├── audio.js            # Web Audio 总线、5 频段共振峰特征提取、非对称平滑器与模拟语音包络
├── demo-zh.wav         # 中文二面面试官示例语音（24kHz 单声道 WAV，约 14.4 秒）
├── models/             # VRM 0.x 与 VRM 1.0 示例模型及 LICENSES.md 许可说明
└── vendor/             # 本地化依赖（three@0.180.0 + @pixiv/three-vrm@3.5.5，离线可运行）
```

### 核心表现能力
- **VRM 0.x / 1.0 双规范自适应**：自动执行 `VRMUtils.rotateVRM0` 统一朝向，通过关节世界坐标实测校准上臂下垂与前臂微曲方向（消除 T-pose），并根据头部骨骼位置自动计算 24° 人像焦段半身视频通话构图。
- **5 元音实时口型同步（Lip-Sync）**：在 `audio.js` 中对 `AnalyserNode` 的 120–7000Hz 频谱按 5 个共振峰频段统计能量占比，映射为 `aa / ih / ou / ee / oh` 权重，经 `attack=40ms / release=90ms` 非对称一阶滤波平滑过渡，静音时自然合拢。
- **四态精细微动作**：
  - `idle`（待机）：平静注视镜头、4.3 秒周期胸腔与双肩呼吸起伏、微眼跳（micro-saccades）与随机眨眼（含 18% 概率自然双眨）。
  - `speaking`（说话）：5 元音口型驱动 + 语音能量波峰触发轻重音点头与微偏头。
  - `listening`（倾听）：身体微前倾、温和浅笑（优先使用 `relaxed` 通道避免眯眼）、随候选人说话节奏（VAD）加快回应点头并在停顿时给出确认点头。
  - `thinking`（思考）：目光与头部轻柔转向一侧上方思考，眨眼与晃动幅度收敛。
- **性能与容错保障**：标签页切至后台（`visibilitychange`）自动暂停渲染循环；`vrm-avatar.js` 按需动态加载，即使 WebGL 模型加载失败也可无缝退回抽象光球或给出明确诊断提示。

---

## 2. 本地 HTTP 预览方式

由于浏览器对 ES Module、`importmap` 及 `.vrm` / `.wav` `fetch` 请求的安全限制，**请勿使用 `file://` 双击直接打开**，需在 `design/mockups/v2`（样稿根目录，可同时访问 `../index.html` 总览页）启动任意静态 HTTP 服务器：

### 方式一：Python 内置服务器（推荐）
```powershell
cd c:\Users\22412\Desktop\ai面试系统开发\design\mockups\v2
python -m http.server 5600 --bind 127.0.0.1
```
启动后在浏览器访问：
- 虚拟面试官实验室：<http://127.0.0.1:5600/avatar-lab/index.html>
- 样稿总览评审台：<http://127.0.0.1:5600/index.html#avatar-lab>

### 方式二：Node `http-server`（禁用缓存便于调参）
```powershell
npx --yes http-server c:\Users\22412\Desktop\ai面试系统开发\design\mockups\v2 -p 5600 -c-1
```

> **提示**：若需测试「🎙 麦克风驱动」，请务必通过 `http://127.0.0.1:5600` 或 `http://localhost:5600` 访问（浏览器仅在安全上下文 `localhost` / `127.0.0.1` / `https` 下开放 `navigator.mediaDevices.getUserMedia`）。

---

## 3. 移植进 `frontend/` React 应用的组件设计

`vrm-avatar.js`、`orb.js` 与 `audio.js` 均采用零全局变量、纯命令式生命周期类设计（`new` → `update(dt, input)` → `render()` → `dispose()`），可直接迁入 `frontend/src/coach/avatar/` 并封装为统一的 `<InterviewerAvatar />` 组件，替代或增强现有的静态插画组件 `frontend/src/coach/Avatar.tsx`。

### 3.1 依赖安装与静态资源放置
1. 在 `frontend/` 安装运行时依赖：
   ```bash
   cd frontend
   npm install three@^0.180.0 @pixiv/three-vrm@^3.5.5
   npm install -D @types/three
   ```
2. 将选定的 `.vrm` 模型放入 `frontend/public/avatars/vrm/`（例如 `shen.vrm`、`lin.vrm`、`lu.vrm`，与 `frontend/src/coach/Avatar.tsx` 中的 `AvatarId: "lin" | "shen" | "lu"` 一一对应）。
3. 将 `audio.js`、`orb.js`、`vrm-avatar.js` 迁入 `frontend/src/coach/avatar/`（可直接改为 `.ts`）。

### 3.2 `<InterviewerAvatar />` Props 与状态归一化设计

现有 `frontend/src/coach/Immersive.tsx`（第 52 行）与 `LivePanel.tsx` 会产出 `"idle" | "speaking" | "listening" | "answering" | "thinking" | "interjecting" | "interrupted" | "settling"` 等细分状态。组件内部将其归一化为四态后驱动渲染器：

```tsx
// frontend/src/coach/avatar/InterviewerAvatar.tsx
import { useEffect, useRef, useState } from "react";
import { FeatureExtractor, LipSmoother } from "./audio";
import { VoiceOrb } from "./orb";
import type { VrmAvatar } from "./vrm-avatar";

export type AvatarKind = "vrm" | "orb";
export type CoreAvatarState = "idle" | "speaking" | "listening" | "thinking";

export interface InterviewerAvatarProps {
  /** 渲染方案："vrm" 3D 形象（加载失败自动降级为 "orb"）| "orb" 抽象声波光球 */
  kind: AvatarKind;
  /** VRM 模型地址，如 "/avatars/vrm/shen.vrm" */
  modelUrl?: string;
  /** 面试间业务状态（兼容 LivePanel / VoicePanel / ImmersiveRoom 全部状态枚举） */
  state: string;
  /** 面试官语音输出总线的 AnalyserNode（用于说话口型与光球起伏） */
  speakerAnalyser?: AnalyserNode | null;
  /** 候选人麦克风输入的 AnalyserNode（可选，用于倾听态点头加速与光球涟漪响应） */
  micAnalyser?: AnalyserNode | null;
  /** 面试暂停或用户手动关闭动效时置为 true */
  paused?: boolean;
  /** 模型加载状态回调（供外层显示骨架屏或降级提示） */
  onFallback?: (reason: string) => void;
}

export function normalizeAvatarState(raw: string): CoreAvatarState {
  switch (raw) {
    case "speaking":
    case "interjecting":
      return "speaking";
    case "listening":
    case "answering":
    case "interrupted":
    case "settling":
      return "listening";
    case "thinking":
      return "thinking";
    default:
      return "idle";
  }
}

export function InterviewerAvatar({
  kind,
  modelUrl = "/avatars/vrm/shen.vrm",
  state,
  speakerAnalyser,
  micAnalyser,
  paused = false,
  onFallback,
}: InterviewerAvatarProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [fallbackOrb, setFallbackOrb] = useState(false);
  const effectiveKind: AvatarKind = kind === "vrm" && !fallbackOrb ? "vrm" : "orb";

  const latestRef = useRef({ state, paused });
  latestRef.current = { state, paused };

  const speakerFxRef = useRef(new FeatureExtractor(null));
  const micFxRef = useRef(new FeatureExtractor(null));
  const spkSmootherRef = useRef(new LipSmoother({ attack: 0.04, release: 0.09 }));
  const micSmootherRef = useRef(new LipSmoother({ attack: 0.05, release: 0.12 }));

  useEffect(() => { speakerFxRef.current.setAnalyser(speakerAnalyser ?? null); }, [speakerAnalyser]);
  useEffect(() => { micFxRef.current.setAnalyser(micAnalyser ?? null); }, [micAnalyser]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let vrmInstance: VrmAvatar | null = null;
    let orbInstance: VoiceOrb | null = null;
    let raf = 0;
    let last = performance.now();
    const vad = { active: false, on: 0, off: 0 };

    if (effectiveKind === "orb") {
      orbInstance = new VoiceOrb(host);
    } else {
      // 按需动态加载 Three.js + @pixiv/three-vrm，保证首屏包体积轻量
      import("./vrm-avatar")
        .then(async ({ VrmAvatar }) => {
          if (disposed) return;
          vrmInstance = new VrmAvatar(host, {
            onStatus: (s) => {
              if (s.type === "error") {
                setFallbackOrb(true);
                onFallback?.(s.message);
              }
            },
          });
          await vrmInstance.load(modelUrl);
        })
        .catch((err) => {
          if (!disposed) {
            setFallbackOrb(true);
            onFallback?.(err?.message || "3D 渲染模块加载失败");
          }
        });
    }

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || latestRef.current.paused) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const coreState = normalizeAvatarState(latestRef.current.state);

      const spkFrame = speakerFxRef.current.read();
      const visemes = spkSmootherRef.current.update(spkFrame, dt, coreState === "speaking");
      const spkLevel = spkSmootherRef.current.level;

      const micFrame = micFxRef.current.read({ adaptiveFloor: true });
      micSmootherRef.current.update(micFrame, dt, false);
      const userLevel = micSmootherRef.current.level;
      if (userLevel > 0.14) { vad.on += dt; vad.off = 0; if (vad.on > 0.12) vad.active = true; }
      else { vad.off += dt; vad.on = 0; if (vad.off > 0.45) vad.active = false; }

      if (vrmInstance) {
        vrmInstance.update(dt, {
          state: coreState,
          visemes,
          level: spkLevel,
          userLevel,
          userActive: coreState === "listening" && vad.active,
        });
        vrmInstance.render();
      }
      if (orbInstance && !orbInstance.failed) {
        orbInstance.update(dt, {
          state: coreState,
          level: coreState === "listening" ? userLevel : spkLevel,
        });
        orbInstance.render();
      }
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      vrmInstance?.dispose();
      orbInstance?.dispose();
    };
  }, [effectiveKind, modelUrl]);

  return <div ref={hostRef} className="interviewer-avatar-host" />;
}
```

---

## 4. 与现有项目音频链路的精确对接点

现有前端共有 **3 条面试官语音播放链路**，均使用原生 Web Audio API `AudioBufferSourceNode` 直接连接到了 `ctx.destination`。只需抽取一个极薄的辅助函数，在 `AudioBufferSourceNode` 与 `ctx.destination` 之间串联 `GainNode -> AnalyserNode -> ctx.destination` 总线，即可在不改变任何播放时序、打断逻辑（`LiveTurnGate`）或回声抑制的前提下拿到实时频谱：

### 4.1 共享输出总线辅助函数（建议新建 `frontend/src/coach/avatar/audioTap.ts`）

```ts
export interface SpeakerTap {
  bus: GainNode;
  analyser: AnalyserNode;
}

export function createSpeakerTap(ctx: AudioContext): SpeakerTap {
  const bus = ctx.createGain();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.2;
  bus.connect(analyser);
  analyser.connect(ctx.destination);
  return { bus, analyser };
}

export function createMicTap(ctx: AudioContext, stream: MediaStream): AnalyserNode {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.2;
  // 注意：micAnalyser 绝不连接 ctx.destination，避免扬声器啸叫回授
  ctx.createMediaStreamSource(stream).connect(analyser);
  return analyser;
}
```

### 4.2 三处精确代码对接位置

#### 对接点 A：`frontend/src/coach/LivePanel.tsx`（Live 双向实时语音，24kHz PCM16 流）
- **AudioContext 初始化位置**（第 87–89 行）：
  在 `const ctx = new AudioContext({ sampleRate: 24000 });` 后创建总线并通过回调 `onAudioNodes?.({ speaker: tap.analyser, mic: micAnalyser })` 暴露给上层 `ImmersiveRoom`（并在 `stop()` 第 46 行置空 `onAudioNodes?.({ speaker: null, mic: null })`）。
- **PCM 分片播放位置**（第 67 行 `play(base64, itemId)` 内）：
  ```ts
  // 原代码（LivePanel.tsx 第 67 行）：
  const source = ctx.createBufferSource(); source.buffer = buffer; source.connect(ctx.destination);

  // 改为接入面试官输出总线：
  const source = ctx.createBufferSource(); source.buffer = buffer; source.connect(speakerTapRef.current!.bus);
  ```

#### 对接点 B：`frontend/src/coach/VoicePanel.tsx`（经典语音转写 + TTS 朗读，WAV 缓冲）
- **AudioContext 初始化位置**（第 139–149 行）：
  在 `const audioCtx = new AudioContext({ sampleRate: 16000 });` 后调用 `createSpeakerTap(audioCtx)`（以及可选 `createMicTap(audioCtx, input)`），通过新增回调属性 `onAnalyser?: (analyser: AnalyserNode | null) => void` 传给 `ImmersiveRoom` / `Simulation`（并在 `stop()` 第 75 行回调 `null`）。
  > *注：`16000Hz` 采样率下奈奎斯特频率为 `8000Hz`，完全覆盖 `audio.js` 中 `120–7000Hz` 的全部 5 个共振峰频段，`FeatureExtractor` 会根据 `analyser.context.sampleRate` 自动换算 FFT bin 下标，无需修改算法参数。*
- **TTS 音频播放位置**（第 98–100 行 `play(audio)` 内）：
  ```ts
  // 原代码（VoicePanel.tsx 第 98–100 行）：
  const source = audioCtx.createBufferSource();
  source.buffer = decoded;
  source.connect(audioCtx.destination);

  // 改为接入面试官输出总线：
  const source = audioCtx.createBufferSource();
  source.buffer = decoded;
  source.connect(speakerTapRef.current!.bus);
  ```

#### 对接点 C：`frontend/src/coach/VoicePreview.tsx`（人物设置页音色试听）
- **试听播放位置**（第 17–24 行 `play()` 内）：
  若在面试间暂停态或开场设置页（`InterviewSetup` / `RoomInterviewerSettings`）中同时展示了 3D 面试官预览，可在第 17 行创建 `ctx` 后挂载 `const tap = createSpeakerTap(ctx)`，并将第 24 行：
  ```ts
  // 原代码（VoicePreview.tsx 第 24 行）：
  const source = ctx.createBufferSource(); source.buffer = buffer; source.connect(ctx.destination);

  // 改为：
  const source = ctx.createBufferSource(); source.buffer = buffer; source.connect(tap.bus);
  ```
  试听开始时将 `tap.analyser` 与 `"speaking"` 状态传给预览形象，试听结束 `stop()` 时恢复 `"idle"`，即可实现「点选音色时面试官同步开口自我介绍」的丝滑体验。

---

## 5. 使用免费 VRoid Studio 定制职业装面试官指南

团队或用户无需 3D 建模基础，即可用免费的 **VRoid Studio** 在 10–15 分钟内捏出契合一面/二面/三面人设（如「林知 · 温和一面」「沈言 · 严谨二面」「陆遥 · 高管三面」）的定制职业装面试官并导入本项目：

### 步骤 1：获取与创建角色
1. 前往官网 [https://vroid.com/en/studio](https://vroid.com/en/studio) 或 Steam 免费下载 **VRoid Studio**（支持 Windows / macOS）。
2. 新建角色（男/女基底），依次调整：
   - **发型与五官（Face / Hair）**：推荐干练短发、齐肩发或束发；眼神与眉形可根据面试官风格微调（温和型眉眼舒展，严谨型眉弓略平直），避免夸张二次元发色以契合求职产品调性。
   - **职业装穿搭（Outfit）**：在内置预设中选择 **西装外套（Suit / Jacket）+ 衬衫（Dress Shirt）**、针织开衫或商务休闲衬衫，配色建议使用低饱和灰蓝、炭黑、米白、雾霾蓝，与澄镜界面色板保持协调。

### 步骤 2：检查表情通道（确保口型与微表情完整）
VRoid Studio 默认生成的角色**已自带全部标准 ARKit / VRM 表情通道**（无需手动绑定）：
- 5 个元音口型：`aa` / `ih` / `ou` / `ee` / `oh`（VRM 0.x 中对应 `A` / `I` / `U` / `E` / `O`）；
- 眨眼与神态：`blink`（眨眼）、`relaxed`（舒缓微笑，倾听态主力通道）、`happy`（开心）。

### 步骤 3：减面优化与导出 `.vrm`（推荐控制单文件 ≤ 10 MB）
面试间首屏加载速度对用户体验至关重要，导出时建议开启轻量化选项：
1. 点击右上角导出图标 → **Export as VRM**。
2. 在右侧 **Polygon Reduction / Reduce Materials** 面板中：
   - **Delete Transparent Meshes**：勾选（剔除衣服遮挡下的不可见网格）；
   - **Combine Hair Mesh**：勾选；
   - **Combine Materials**：设为 `2`–`4` 个材质球；
   - **Max Texture Resolution / Atlas Size**：设为 `1024 × 1024` 或 `2048 × 2048`（半身视频通话构图下 `1024`–`2048` 清晰度完全足够，可将默认的 15–20 MB 大幅压缩至 **4–8 MB**）。
3. **VRM 版本选择**：选择 **VRM 1.0**（推荐）或 **VRM 0.x** 均可——本实验室 `vrm-avatar.js` 对两个版本完全兼容。
4. 填写标题、作者与许可信息后导出为 `.vrm` 文件。

### 步骤 4：放入项目测试与上线
- **快速在实验室预览**：打开 Avatar Lab 页面，直接点击右侧控制面板的 **「加载本地 .vrm（VRoid Studio 导出）」** 选择刚导出的文件，即可立即查看模型信息（是否齐全支持 5 元音、`blink`、`relaxed`）并用示例语音或麦克风测试口型与神态。
- **固化为实验室预设模型**：将文件放入 `design/mockups/v2/avatar-lab/models/`，在 `lab.js` 顶部的 `MODELS` 数组中追加一项，并在 `models/LICENSES.md` 中补充来源与许可证记录。
- **上线至正式前端**：将优化后的 `.vrm` 放入 `frontend/public/avatars/vrm/`，配置到对应轮次面试官的 `modelUrl` 即可。
