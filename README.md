# 澄镜 ChengJing · AI 面试成长教练

> **「把真实经历，讲清楚。每一次开口，都有回响。」**
>
> 面向求职者的**原话证据锚定型** AI 面试训练与成长系统 —— 融合 **C/D 温暖双主题设计系统**、**3D VRM 五元音实时口型 + 表情化声波光球双引擎面试官**、**三轮原生双向语音打断面试** 与 **1 / 3 / 7 天间隔复习闭环**。

| 首页工作台 · C 温暖浅色（Warm Coach） | 首页工作台 · D 温暖夜色（Warm Night） |
| :---: | :---: |
| ![首页工作台 · 温暖浅色](design/previews/v2/home-c-light.png) | ![首页工作台 · 温暖夜色](design/previews/v2/home-d-dark.png) |
| **沉浸面试间 · 表情化声波光球** | **沉浸面试间 · 3D VRM 实时口型面试官** |
| ![沉浸面试间 · 声波光球](design/previews/v2/room-orb.png) | ![沉浸面试间 · 3D VRM](design/previews/v2/room-vrm.png) |

---

## 一、项目定位：为什么做「澄镜」？

许多模拟面试工具停留在「随机出题 + 笼统总分 + 背诵标准答案」，容易让求职者陷入越练越焦虑、简历细节一追问就露怯的困境。

**澄镜（ChengJing）** 将面试准备重新定义为一套**有据可查、温和可信的刻意练习闭环**：

| 传统模拟痛点 | 澄镜的工程与产品解法 |
| :--- | :--- |
| **背模板、编故事** | **简历深挖地图**：从真实经历原文拆出能力节点，面试官围绕「你本人承担的关键动作与取舍依据」连续追问；假设案例保存时强制打上「假设情境」徽章，绝不污染真实履历。 |
| **黑盒打分、无从改进** | **原话证据锚定评分**：每个维度得分必须绑定候选人回答中的**原句引用（Verbatim Quote）**，点击复盘维度即可在原文高亮定位；未覆盖维度保持 `null` 诚实留白，绝不伪造 `0` 分。 |
| **外貌/神态偏见风险** | **代码级防偏见硬约束（`HiringScoreGuard`）**：摄像头仅提供本机镜像自检预览（不上传、不录制），任何视觉特征在架构层被硬性阻断，100% 排除在能力评分之外。 |
| **冰冷压迫、练完即忘** | **温暖教练双主题 + 1/3/7 天间隔巩固**：提供三级渐进提示、同题时光机重练（RETRY）、换题迁移验证（TRANSFER）与基于独立达标判定的间隔重复复习清单。 |

---

## 二、核心亮点

### 1. Warm Coach（浅色）+ Warm Night（夜色）双主题设计系统
- **1:1 语义令牌映射**：基于 CSS RGB 通道变量与 Tailwind 扩展，构建奶油暖白（`#FFF8F1` / Coral `#FF7A59`）与书房暖夜（`#171311` / Coral `#FF8364`）双主题，兼顾长时间阅读舒适度与清晰信息层级。
- **克制流畅的动效与无障碍支持**：全站支持一键日夜切换与动效开关，严格遵循 `prefers-reduced-motion` 自动降级。

### 2. 双引擎实时虚拟面试官（3D VRM + 表情化声波光球）
- **3D VRM 实时口型形象（`VrmAvatar`）**：
  - 基于 Three.js 与 `@pixiv/three-vrm` 按需动态加载（不阻塞首屏），自动兼容 VRM 0.x / 1.0 骨骼朝向与自然垂臂校准（消除 T-pose）。
  - **五元音共振峰驱动**：通过 Web Audio `AnalyserNode` 实时提取 120–7000Hz 五频段能量，映射 `aa / ih / ou / ee / oh` 口型权重并经 40ms/90ms 非对称平滑过滤，配合随机眨眼（含自然双眨）、胸腔呼吸微动与镜头注视（`lookAt`）。
  - 支持求职者在界面直接导入自己在 VRoid Studio 导出的 `.vrm` 形象立即上场，加载异常时无感回退至声波光球。
- **表情化教练声波光球（`WarmVoiceOrb`）**：
  - Canvas 2D 实时绘制三层正弦谐波柔体、内部流动光斑与灵动眨眼双眼，在四种对话状态间具备鲜明视觉语言：**待机**（双光环慢呼吸）、**说话**（珊瑚色声浪涟漪随音量起伏）、**倾听**（薄荷色 72 根径向电平条 + 鼓励微笑）、**思考**（天蓝色 3D 倾斜星轨卫星环绕）。

### 3. 三轮差异化职责面试 & 原生双向实时语音
- **三轮递进角色**：一面「技术基础 · 温和」→ 二面「方案取舍 · 严谨」→ 三面「动机成长 · 好奇」，每轮独立考察重点，结束后汇总生成六维能力雷达与跨轮证据报告。
- **低延迟双向语音与防回声门控（`LiveTurnGate`）**：支持全双工实时语音、按段语音转写、纯文字三种作答方式随时切换；内置播放尾音保护窗与自然插话打断（Barge-in），防止扬声器回声误触发或吞字。

### 4. 证据锚定评价、二次校准与全链路训练闭环
- **五步复盘动作闭环**：每次专项练习复盘均支持 **「再练一次（RETRY）」「换题验证（TRANSFER）」「存为经历素材」「加入复习清单」「提交评分异议」**。
- **11 类岗位 × 33 段三阶段现场挑战**：覆盖后端、前端、产品、数据等 11 个方向，每题分三幕动态演进条件，训练真实工作现场中的排查与权衡。
- **多时长素材提纲**：素材库核对事实后可一键生成 **30 秒电梯演讲 / 2 分钟标准回答 / 5 分钟深度展开** 三档提纲并复制使用。

---

## 三、系统架构

```mermaid
flowchart TB
  subgraph Client["前端工作台 (React 18 + TypeScript + Tailwind CSS)"]
    Shell["Warm Coach / Warm Night 双主题工作台"]
    Avatar["双引擎虚拟面试官 (Three.js VRM + Canvas 声波光球)"]
    AudioBus["Web Audio 分析总线 (AudioWorklet + AnalyserNode + LiveTurnGate)"]
    Pages["核心训练流 (深挖地图 / 三轮沉浸 / 逐题模拟 / 现场挑战 / 证据复盘 / 素材与复习)"]
    Cam["本机镜像预览 (仅本地渲染 · 不上传不计分)"]
    Shell --> Pages
    Pages --> Avatar
    AudioBus --> Avatar
  end

  subgraph Server["后端服务 (Spring Boot 3 + Java 17 + JPA)"]
    API["REST API + WebSocket 双向语音网关 (/api/v1 & /ws)"]
    Coach["教练与复盘引擎 (CoachService / Simulation / Immersive)"]
    Rehearsal["1-3-7 天间隔复习引擎 (RehearsalService)"]
    Guard["防偏见与证据守卫 (HiringScoreGuard · 原句引用校验)"]
    Jobs["持久化异步评估队列 (AnswerJob 断点恢复与重试)"]
    Store[("关系型持久化存储 (H2 本机开箱即用 / PostgreSQL 生产环境)")]
    API --> Coach
    API --> Rehearsal
    Coach --> Guard
    Coach --> Jobs
    Coach --> Store
    Rehearsal --> Store
  end

  subgraph AI["可插拔模型与离线回退层 (CoachAiAdapter)"]
    Step["阶跃星辰 StepFun (step-5-preview / Realtime 语音)"]
    OpenAI["OpenAI 兼容接口 (按账号独立配置对话 / 评分 / 语音)"]
    Offline["离线确定性训练引擎 (无密钥可完整走通全流程 · 诚实标注未打分)"]
  end

  Pages <-->|"HTTPS / JSON"| API
  AudioBus <-->|"WebSocket PCM16 / 事件流"| API
  Coach --> Step
  Coach --> OpenAI
  Coach --> Offline
```

---

## 四、快速启动指南

### 方式一：Windows 一键启动（最推荐，作品集演示首选）
1. 双击项目根目录的 **`启动澄镜.cmd`**（首次运行或修改源码后可执行 `.\scripts\start-local.ps1 -Build`）。
2. 服务就绪后浏览器会自动打开 **`http://127.0.0.1:8080`**。
3. 日常运维脚本：双击 `重启澄镜.cmd` 重启服务，双击 `停止澄镜.cmd` 安全停止后台进程。

### 方式二：无密钥即刻离线体验（含一键示例数据）
1. 打开 `http://127.0.0.1:8080`，注册或登录任意本地账号。
2. 在登录页或进入首页后点击 **「加载示例数据」**，即可一键体验完整的 **简历深挖地图、六维能力雷达与趋势折线、历史证据复盘、经历素材库与今日待复习清单**。
3. 未配置云端 API Key 时，界面明确显示 **「离线练习」** 状态：所有作答记录、三级提示、时光机重练、素材沉淀全部可用，且严格遵守「离线不伪造 AI 能力分」的诚信原则。

### 方式三：前后端分离开发模式
```powershell
# 1. 启动后端（默认监听 http://127.0.0.1:8080）
cd backend
.\mvnw.cmd -s .mvn/settings.xml spring-boot:run

# 2. 启动前端开发服务器（默认监听 http://localhost:5173，自动代理 /api 与 /ws）
cd frontend
npm install
npm run dev
```

### 模型与实时语音密钥配置（可选）
- **界面内按账号配置（推荐）**：登录后进入左侧栏底部 **「模型设置」**（`/settings`），可添加供应商配置并分别指定**对话追问、证据评分、实时语音**所使用的模型，支持在线连通性测试，密钥加密存储且不在前端明文回显。
- **本机命令行加密配置**：
  ```powershell
  .\scripts\start-backend.ps1 -ConfigureModel
  ```
  密钥通过当前 Windows 用户凭据加密保存在项目目录之外，确保 Git 仓库零密钥泄露风险。

---

## 五、目录结构速览

```text
├── backend/                  # Spring Boot 3 后端（认证、深挖地图、沉浸/模拟面试、证据评分、间隔复习）
├── frontend/                 # React 18 + TypeScript + Tailwind 前端（C/D 双主题、VRM/光球双引擎、训练闭环）
│   ├── public/avatars/       # 合规 CC0 / VRM Public License 模型资产与许可证声明
│   └── src/
│       ├── avatar/           # VrmAvatar、WarmVoiceOrb、共振峰口型提取与设备检测弹窗
│       ├── coach/            # 语音面板、LiveTurnGate 防回声打断门控、异步评估轮询 Hook
│       ├── pages/            # 首页工作台、深挖地图、三轮沉浸、逐题模拟、现场挑战、证据复盘、素材与复习
│       ├── shell/            # 272px 悬浮圆角导航壳层、命令面板 (Ctrl/⌘+K) 与移动端抽屉
│       ├── theme/            # Warm Coach / Warm Night 双主题 CSS 语义令牌
│       └── ui/               # 共享圆角卡片、胶囊按钮、六维雷达图与趋势折线图组件
├── design/mockups/v2/        # 视觉演进高保真样稿评审台与 VRM 形象实验室
├── eval/                     # 自动化质量评估、语音门控单测与防偏见伦理扫描脚本
├── scripts/                  # 本地一键构建、启停、备份恢复与答辩验收 PowerShell 脚本
└── docs/                     # 需求分析、软件设计报告、模型接入与服务器迁移文档
```

---

## 六、自动化测试与验收命令

项目内置可复现的离线自动化验证套件（使用隔离内存数据库，不污染本机练习数据）：

```powershell
# 1. 一键运行全量答辩级验收（后端测试 + 前端逻辑单测 + 前端生产构建校验）
.\验证答辩版.cmd
# 或命令行执行：
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\verify-defense.ps1

# 2. 后端单元与集成测试（权限隔离、证据校验、异步评估任务、复习间隔推导）
cd backend
.\mvnw.cmd -s .mvn/settings.xml test

# 3. 前端实时语音门控与面试官配置单测
node --test eval/frontend_live.test.mjs eval/interviewer_profiles.test.mjs

# 4. 防偏见硬约束静态扫描（验证视觉特征零渗入评分路径）
python eval/ethics_scan.py

# 5. 前端 TypeScript 严格类型检查与生产打包
cd frontend
npx tsc -b
npm run build
```

---

## 七、更多文档与许可说明

- 产品与架构文档：[求职成长版需求](docs/求职成长版需求.md) · [三轮面试与六维报告](docs/三轮面试与六维报告.md) · [三维面试官与 Live 语音](docs/三维面试官与Live语音.md) · [本机运行与服务器迁移](docs/本机运行与服务器迁移.md)
- 3D 形象模型致谢与许可声明：详见 `frontend/public/avatars/ATTRIBUTION.md` 与 `frontend/public/avatars/vrm/LICENSES.md`（均采用合规 CC0 / VRM Public License 1.0 开源授权模型）。
