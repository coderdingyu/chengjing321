# Interviewer Character & Avatar Assets (`frontend/public/avatars`)

澄镜 v2 采用 **双引擎虚拟面试官架构**：支持在零外部资源的 **温暖教练声波光球（Warm Coach Voice Orb）** 与 **3D VRM 实时口型形象** 之间一键无缝切换。人物外观、展示引擎、性别和音色均独立于面试评分逻辑。

---

## 1. 3D VRM Models (`vrm/`)

All three bundled `.vrm` models are driven locally in WebGL via `three` (MIT) + `@pixiv/three-vrm` (MIT) with client-side 5-vowel formant lip-sync (`aa / ih / ou / ee / oh`).

| Interviewer | Runtime Path | Upstream Model | Spec | Author / Copyright | License |
| --- | --- | --- | --- | --- | --- |
| **林知 (`lin`)** | `/avatars/vrm/lin.vrm` | `Sendagaya_Shino.vrm` (`Sendagaya Shino`) | VRM 0.x (`VRoidStudio-0.8.1`) | VRoid Official Sample (pixiv Inc.) | **CC0 1.0 Universal** (`https://creativecommons.org/publicdomain/zero/1.0/`) |
| **沈言 (`shen`)** | `/avatars/vrm/shen.vrm` | `Sakurada_Fumiriya.vrm` (`Sakurada Fumiriya`) | VRM 0.x (`VRoidStudio-0.8.1`) | VRoid Official Sample (pixiv Inc.) | **CC0 1.0 Universal** (`https://creativecommons.org/publicdomain/zero/1.0/`) |
| **陆遥 (`lu`)** | `/avatars/vrm/lu.vrm` | `VRM1_Constraint_Twist_Sample.vrm` | VRM 1.0 (`specVersion: 1.0`) | `(c) 2022 pixiv Inc.` | **VRM Public License 1.0** (`https://vrm.dev/licenses/1.0/`, `commercialUsage: corporation`, `allowRedistribution: true`, `allowAntisocialOrHateUsage: false`) |

See [`vrm/LICENSES.md`](./vrm/LICENSES.md) for the exact embedded GLB `extensions.VRM.meta` / `extensions.VRMC_vrm.meta` verification records.

Users may also load custom `.vrm` avatars exported from VRoid Studio via local file selection; custom files are read strictly via browser `URL.createObjectURL` in local memory and are never uploaded to the server.

---

## 2. 2D Cartoon Portraits & Thumbnails (`cartoon-v1/`)

- `cartoon-v1/lin.png`, `cartoon-v1/shen.png`, `cartoon-v1/lu.png` — Original AI-generated cartoon illustrations created for this project (`design/avatar-concepts/2026-10-28/cartoon-manifest.json`).
- `cartoon-v1/lin-thumb.webp`, `cartoon-v1/shen-thumb.webp`, `cartoon-v1/lu-thumb.webp` — Lightweight WebP portrait thumbnails (~20–40 KB, resized with Pillow LANCZOS) for fast loading in interviewer selector cards while preserving the original `.png` paths for backward compatibility.

---

## 3. Legacy Assets Removed

Unused legacy Blender Studio adaptation `.glb` / `.png` / `.webp` files at the root of `public/avatars/` (`{lin,shen,lu}.glb`, `{lin,shen,lu}.png`, `{lin,shen,lu}.webp`) were removed in v2 to save ~15.2 MB of static bundle weight.
