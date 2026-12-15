# VRM 模型许可证与来源说明（LICENSES）

本目录下的 `.vrm` 模型用于「澄镜 · 虚拟面试官实验室（Avatar Lab）」原型演示与 VRM 0.x / VRM 1.0 双版本兼容性测试。以下元数据均直接通过 Python 解析各 `.vrm` 文件的 GLB JSON Chunk（`extensions.VRM.meta` 或 `extensions.VRMC_vrm.meta`）提取核实。

---

## 模型总览

| 文件名 | 大小 | 规范版本 | 模型名称（`title` / `name`） | 作者（`author` / `authors`） | 许可证 | 商用许可 |
| --- | ---: | --- | --- | --- | --- | --- |
| `Sakurada_Fumiriya.vrm` | 18.45 MB | VRM 0.x (`VRoidStudio-0.8.1`) | `Sakurada Fumiriya` | 未填写（VRoid 官方预设示例） | **CC0**（公共领域奉献） | 允许（`Allow`） |
| `Sendagaya_Shino.vrm` | 14.38 MB | VRM 0.x (`VRoidStudio-0.8.1`) | `Sendagaya Shino` | 未填写（VRoid 官方预设示例） | **CC0**（公共领域奉献） | 允许（`Allow`） |
| `VRM1_Constraint_Twist_Sample.vrm` | 10.28 MB | VRM 1.0 (`specVersion: 1.0`) | `VRM1_Constraint_Twist_Sample` | `pixiv Inc.` | **VRM Public License 1.0** | 允许企业商用（`corporation`） |

---

## 逐模型详细元数据与来源说明

### 1. `Sakurada_Fumiriya.vrm`（男 · 衬衫西装）

- **文件路径**：`models/Sakurada_Fumiriya.vrm`（19,342,280 字节）
- **GLB / VRM 版本**：glTF 2.0（`UniGLTF-1.24`），`extensions.VRM`（`exporterVersion: "VRoidStudio-0.8.1"`）
- **内嵌 `extensions.VRM.meta` 字段**：
  - `title`：`"Sakurada Fumiriya"`（桜田文リヤ）
  - `author`：`""`（内嵌字段为空；系 pixiv Inc. / VRoid 项目发布的官方示例角色）
  - `licenseName`：`"CC0"`（[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)）
  - `allowedUserName`：`"Everyone"`
  - `commercialUssageName`：`"Allow"`
  - `violentUssageName`：`"Allow"`
  - `sexualUssageName`：`"Allow"`
- **表情通道**：包含完整 5 元音（`A`/`I`/`U`/`E`/`O`，由 `@pixiv/three-vrm` 统一映射为 `aa`/`ih`/`ou`/`ee`/`oh`）、`Blink` / `Blink_L` / `Blink_R`、`Fun`（映射为 `relaxed`）、`Joy`（映射为 `happy`）等 14 组 BlendShape。
- **来源说明**：VRoid Studio 官方公开的 CC0 预设角色模型（常见于 VRoid 官方示例库及 `madjin/vrm-samples` 镜像归档），在实验室中担任男性衬衫西装面试官演示模型。

---

### 2. `Sendagaya_Shino.vrm`（女 · 白衬衫）

- **文件路径**：`models/Sendagaya_Shino.vrm`（15,074,328 字节）
- **GLB / VRM 版本**：glTF 2.0（`UniGLTF-1.24`），`extensions.VRM`（`exporterVersion: "VRoidStudio-0.8.1"`）
- **内嵌 `extensions.VRM.meta` 字段**：
  - `title`：`"Sendagaya Shino"`（千駄ヶ谷篠）
  - `author`：`""`（内嵌字段为空；系 pixiv Inc. / VRoid 项目发布的官方示例角色）
  - `licenseName`：`"CC0"`（[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)）
  - `allowedUserName`：`"Everyone"`
  - `commercialUssageName`：`"Allow"`
  - `violentUssageName`：`"Allow"`
  - `sexualUssageName`：`"Allow"`
- **表情通道**：包含完整 5 元音（`A`/`I`/`U`/`E`/`O` → `aa`/`ih`/`ou`/`ee`/`oh`）、`Blink` / `Blink_L` / `Blink_R`、`Fun`（`relaxed`）、`Joy`（`happy`）等 15 组 BlendShape。
- **来源说明**：VRoid Studio 官方公开的 CC0 预设角色模型（白衬衫职业感女性形象），用于验证不同身高比例（头部高度约 1.42m vs 男性模型 1.68m）下的自动半身构图（`VrmAvatar.frame()`）。

---

### 3. `VRM1_Constraint_Twist_Sample.vrm`（VRM 1.0 官方规范示例）

- **文件路径**：`models/VRM1_Constraint_Twist_Sample.vrm`（10,776,032 字节）
- **GLB / VRM 版本**：glTF 2.0，`extensions.VRMC_vrm`（`specVersion: "1.0"`，含 `VRMC_springBone`、`VRMC_materials_mtoon`、`VRMC_node_constraint`）
- **内嵌 `extensions.VRMC_vrm.meta` 字段**：
  - `name`：`"VRM1_Constraint_Twist_Sample"`
  - `version`：`"v1.0.1"`
  - `authors`：`["pixiv Inc."]`
  - `copyrightInformation`：`"(c) 2022 pixiv Inc."`
  - `licenseUrl`：`"https://vrm.dev/licenses/1.0/"`（VRM Public License 1.0）
  - `avatarPermission`：`"everyone"`
  - `commercialUsage`：`"corporation"`（允许个人及法人商业使用）
  - `creditNotation`：`"unnecessary"`（无需强制署名）
  - `allowRedistribution`：`true`（允许再分发）
  - `modification`：`"allowModificationRedistribution"`（允许修改后再分发）
  - `allowAntisocialOrHateUsage`：`false`（禁止反社会或仇恨用途）
- **表情通道**：原生 VRM 1.0 预设表情（`aa`、`ih`、`ou`、`ee`、`oh`、`blink`、`blinkLeft`、`blinkRight`、`relaxed`、`happy`、`angry`、`sad`、`surprised` 等 18 个通道）。
- **来源说明**：来自 VRM Consortium / pixiv Inc. 官方仓库（[`@pixiv/three-vrm`](https://github.com/pixiv/three-vrm) / `vrm-specification` 示例模型），用于验证实验室在 VRM 1.0 骨骼坐标系、MToon 材质与约束关节下的完整兼容性。

---

## 附：第三方运行时依赖许可（`../vendor/`）

- **Three.js (`three@0.180.0`)**：MIT License，详见 `../vendor/three/LICENSE`。
- **@pixiv/three-vrm (`@pixiv/three-vrm@3.5.5`)**：MIT License，详见 `../vendor/three-vrm/LICENSE`。

## 附：元数据自检脚本（Python）

新增自定义 `.vrm` 模型到本目录后，可运行以下命令核验内嵌许可证字段：

```bash
python -c "import json,pathlib,struct; [print(p.name, json.dumps((lambda g: g['extensions'].get('VRM',g['extensions'].get('VRMC_vrm',{})).get('meta'))(json.loads(p.read_bytes()[20:20+struct.unpack_from('<I',p.read_bytes(),12)[0]])), ensure_ascii=False, indent=2)) for p in sorted(pathlib.Path('models').glob('*.vrm'))]"
```
