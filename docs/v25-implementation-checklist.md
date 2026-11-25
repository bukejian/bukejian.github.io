# Rizet Ngan · Spatial Experience 2.5 实施清单与验收核对表

- **目标分支**：`feat/spatial-experience-2.5`（Worktree：`E:\个人网站\rizet-house-v25`）
- **依据规范**：`docs/design-v25/garden-dry-courtyard-v25.md`（设计冻结稿 v0.3）与 `docs/design-v25/garden-dry-courtyard-v25-plan.svg`
- **实施结果**：P0 → 景观与卫星桌深化 → 最终烘焙 → 全量自动化 QA 与双引擎逐图审片 **全部通过**

---

## 一、阶段执行核对

| 阶段 | 核心任务 | 状态 | 实测证据 / 关键结果 |
|---|---|---|---|
| **Phase 0** | Git 基准核验、独立 2.4 只读 Worktree 与 2.5 实施 Worktree 建立、三端口预览 | ✅ 完成 | 7 个受保护基线完整 HEAD 零改动；`8770` (2.3) / `8774` (2.4) / `8775` (2.5) 均返回 HTTP 200 |
| **Phase 1** | 只读审计设计冻结稿、平面图、Corridor/Garden/Rooms 脚本、`app.js`、`explore.js` 与 Manifest | ✅ 完成 | 建立完整水景依赖表、地面标高唯一所有权表与 42mm 展架真实外边缘映射 |
| **Phase 2** | P0 垂直切片：彻底清除水景代码/模型/导出、重建 T 型干景地面、平移双展架、删除旧水池碰撞并替换展架碰撞盒 | ✅ 完成 | `water.glb` 物理删除；`manifest.json` 删除 `water` 字段；`app.js` 移除动态水 Shader 与动画更新；`explore.js` 删除旧水池整块 AABB |
| **Phase 3** | 按序执行 Corridor（`--corridor-only`）→ Garden 烘焙 + P0 真实 Explore 双向全动线通行验收 | ✅ 完成 | 实测展架完整包围盒净空 `1.3500m`；16 步双向走查（含 30m 周期段 `z=-45.82`）全部通过，0 错误（`qa/v25/p0/p0-walk-report.json`） |
| **Phase 4** | 新增 Garden Work Archive 卫星展陈桌、升级多频细砾石材质、下沉接地 `GardenBoulder_1`、克制南北石组与低矮植栽、补齐卫星桌与主石碰撞盒 | ✅ 完成 | 卫星桌严格落在 `(7.55, 18.20)`，尺寸 `1.80m × 0.65m × 0.72m`；仅复用 v2.4 已有素材，无大屏、无重复 `Exhibit__` 或 Content ID |
| **Phase 5** | 最终按序烘焙 Corridor → Garden + 双引擎同机位三图对照与逐图肉眼审片 + 卫星桌纸页 UV 正向精修 | ✅ 完成 | 修正三张水平过程卡与摊开手稿 UV 绕序，西侧主步道低头阅读 100% 正向清晰；消除 `GardenBoulder_1` 悬空与斜俯视柏树遮挡 |
| **Phase 6** | 全量 QA（Matrix A–F）、11 项必出截图、性能/内存采样、干景漫游 MP4、三份交付文档、受保护基线复核与洁净提交 | ✅ 完成 | `qa/v25/qa-v25-full-report.json` `ok: true`，0 Console/Runtime 错误，633 帧实测 60 FPS |

---

## 二、关键几何、标高与碰撞实测核对

### 1. 地面唯一所有权与标高（兼容 Explore `FLOOR_Y = 0.0`）

| 区域对象 | 归属导出组 | Blender 坐标范围 | 顶面 Z（m） | 验收状态 |
|---|---|---|---|---|
| `Flagstone_*` | Corridor `floor_objs` → `floor.glb` | 长廊 `X=-2.35..2.55, Y=1..31` | `0.000` | ✅ 保留不变 |
| `GardenTerraceWalk` | Corridor `floor_objs` → `floor.glb` | `X=2.45–4.85, Y=1..31`（唯一拥有 `4.60–4.85`） | `-0.010` | ✅ 零双层重叠 |
| `GardenTile_*` | Garden `arch` → `architecture.glb` | `X=2.46–4.36, Y=12.82–19.12` | `+0.0525` | ✅ 原展品平台保留 |
| `DryCourtyardGravelBed` | Corridor `floor_objs` → `floor.glb` | `X=4.85–9.20, Y=8.70–22.30` | `-0.010` | ✅ 暖灰细砾石，顺接露台 |
| `DryPathMain_*` | Corridor `floor_objs` → `floor.glb` | `X=4.85–6.20, Y=8.95–22.05`（宽 1.35m） | `0.000` | ✅ 嵌入式暖石大板 |
| `DryPathCross_*` | Corridor `floor_objs` → `floor.glb` | `X=6.20–9.05, Y=15.145–16.495`（宽 1.35m） | `0.000` | ✅ 入口横向连接带 |
| `DryEdging_*` | Corridor `floor_objs` → `floor.glb` | 南/北/东缘收口（东缘横向开口敞开） | `0.000` | ✅ 齐平收边、零台阶断层 |
| `GardenLawn_South/North/East` | Corridor `floor_objs` → `floor.glb` | 干景范围精准切除，仅留外围三块草坪 | `-0.025` | ✅ 零透绿、零 80mm 悬空 |

### 2. 展架真实物理外边缘净空实测（含 42mm 木框、古铜杆、铜丝、夹具与微曲纸张）

- **北组 `PoolFrameNorth` + E05/E06**：平移 `+0.096m`，Blender 实测完整包围盒 `Y = [16.4950, 18.0370]`，`X = [4.029, 4.371]`；
- **南组 `PoolFrameSouth` + E07/E08/E09**：平移 `-0.096m`，Blender 实测完整包围盒 `Y = [13.5630, 15.1450]`，`X = [4.029, 4.371]`；
- **实测物理净空**：`16.4950 - 15.1450 = 1.3500m`（`V25_FRAME_BOUNDS CLEARANCE=1.3500m`）；
- **Explore 碰撞盒替换**：`garden-frame-north` (`4.029–4.371, -18.037..-16.495`)、`garden-frame-south` (`4.029–4.371, -15.145..-13.563`)，无旧盒残留叠加。

### 3. Garden Work Archive 卫星展陈桌核对

- **Blender 中心与尺寸**：`(7.55, 18.20)`，`1.80m（沿 Y: 17.30–19.10）× 0.65m（沿 X: 7.225–7.875）× 0.72m`；
- **碰撞盒与实测阻挡**：`garden-archive-table` (`7.225–7.875, -19.10..-17.30`)；Explore 从西侧径直推走，实测精确阻挡于 `x = 6.945m`（`7.225 - 0.280 = 6.945m`），零穿模且不侵入 1.35m 主步道与横向连接带；
- **素材与数据红线**：仅只读复用 `work-archive-{actape,snug,workflow}.png` 与 `sketchbook-spread.jpg`；对象名均为 `SatArchiveSheet_*` / `SatProcessSketchbook`，不带 `Exhibit__` 前缀，全站仍严格保持 19 项 Canonical Content / 25 实体展品。

---

## 三、修改边界与受保护基线复核

- **允许修改且已改动**：`scripts/build_corridor_and_doors.py`、`scripts/build_v24_garden.py`、`app.js`、`explore.js`、`scenes/corridor/manifest.json`、`scenes/courtyard/manifest.json` 及 2.5 专属脚本、导出场景资产、报告与截图。
- **严禁修改且确认零改动**：`scripts/build_v24_rooms.py`、五扇实体门 GLB（`scenes/doors/door_*.glb`）、`index.html`、`style.css`、`content.js`、`interaction.js`、`spaces-map.js`、`demos.js`、`scenes/courtyard/courtyard-v24-master.blend`、`scenes/courtyard/courtyard-v24-offline.png` 及全部 2.4 QA 历史证据。
- **7 个受保护分支 / 仓库完整 HEAD 逐字未变**：
  - `master`：`ab8d70a330ea513bf90fe91b81bde2e6c0188b0b`
  - `feat/spatial-experience-2.1`：`225dfcb235d388e87bb5a664877c82c30226ef3c`
  - `feat/spatial-experience-2.2`：`48dfff3b6b5e1ab7def9c32ced5bede8da820a4e`
  - `feat/spatial-experience-2.3`：`1baa8c7659bf85bb1c31a3d896d36ea17055a16b`
  - `feat/spatial-experience-2.4`：`62934f4dd6e0d21c59d781b5bca374f2df4f24cc`
  - `feat/spatial-experience-2.5-design`：`d9fd5522b3e579ddc173e6abae68f7c40f5616fd`
  - `E:\个人网站\rizet-h6-c2`：`2b7d5148239cc8be26d3efb7121383aae0611cfd`
