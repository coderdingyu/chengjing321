# VRM 模型许可证与来源说明（LICENSES）

本目录下的 `.vrm` 模型用于「澄镜 v2」前端生产环境的 3D 虚拟面试官展示，由 `design/mockups/v2/avatar-lab/models/` 合规模型按三位预设面试官一对一映射部署。以下元数据均直接通过解析各 `.vrm` 文件的 GLB JSON Chunk（`extensions.VRM.meta` 或 `extensions.VRMC_vrm.meta`）提取核实。

---

## 面试官文件映射与模型总览

| 运行时文件 | 对应面试官 | 上游原文件名 | 大小 | 规范版本 | 模型名称（`title` / `name`） | 作者（`author` / `authors`） | 许可证 | 商用许可 |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- |
| `lin.vrm` | 林知（一面） | `Sendagaya_Shino.vrm` | 14.38 MB | VRM 0.x (`VRoidStudio-0.8.1`) | `Sendagaya Shino` | 未填写（VRoid 官方预设示例） | **CC0**（公共领域奉献） | 允许（`Allow`） |
| `shen.vrm` | 沈言（二面） | `Sakurada_Fumiriya.vrm` | 18.45 MB | VRM 0.x (`VRoidStudio-0.8.1`) | `Sakurada Fumiriya` | 未填写（VRoid 官方预设示例） | **CC0**（公共领域奉献） | 允许（`Allow`） |
| `lu.vrm` | 陆遥（三面） | `VRM1_Constraint_Twist_Sample.vrm` | 10.28 MB | VRM 1.0 (`specVersion: 1.0`) | `VRM1_Constraint_Twist_Sample` | `pixiv Inc.` | **VRM Public License 1.0** | 允许企业商用（`corporation`） |

---

## 逐模型详细元数据与来源说明

### 1. `lin.vrm` ← `Sendagaya_Shino.vrm`（林知 · 女 · 白衬衫）

- **文件路径**：`/avatars/vrm/lin.vrm`（15,074,328 字节）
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

---

### 2. `shen.vrm` ← `Sakurada_Fumiriya.vrm`（沈言 · 男 · 衬衫西装）

- **文件路径**：`/avatars/vrm/shen.vrm`（19,342,280 字节）
- **GLB / VRM 版本**：glTF 2.0（`UniGLTF-1.24`），`extensions.VRM`（`exporterVersion: "VRoidStudio-0.8.1"`）
- **内嵌 `extensions.VRM.meta` 字段**：
  - `title`：`"Sakurada Fumiriya"`（桜田文リヤ）
  - `author`：`""`（内嵌字段为空；系 pixiv Inc. / VRoid 项目发布的官方示例角色）
  - `licenseName`：`"CC0"`（[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)）
  - `allowedUserName`：`"Everyone"`
  - `commercialUssageName`：`"Allow"`
  - `violentUssageName`：`"Allow"`
  - `sexualUssageName`：`"Allow"`
- **表情通道**：包含完整 5 元音（`A`/`I`/`U`/`E`/`O` → `aa`/`ih`/`ou`/`ee`/`oh`）、`Blink` / `Blink_L` / `Blink_R`、`Fun`（`relaxed`）、`Joy`（`happy`）等 14 组 BlendShape。

---

### 3. `lu.vrm` ← `VRM1_Constraint_Twist_Sample.vrm`（陆遥 · VRM 1.0 官方规范示例）

- **文件路径**：`/avatars/vrm/lu.vrm`（10,776,032 字节）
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
- **表情通道**：原生 VRM 1.0 预设表情（`aa`、`ih`、`ou`、`ee`、`oh`、`blink`、`blinkLeft`、`blinkRight`、`relaxed`、`happy` 等 18 个通道）。

---

## 附：第三方运行时依赖许可

- **Three.js (`three`)**：MIT License。
- **@pixiv/three-vrm (`@pixiv/three-vrm`)**：MIT License。
