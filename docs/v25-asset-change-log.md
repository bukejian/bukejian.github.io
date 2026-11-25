# Rizet Ngan · Spatial Experience 2.5 资产与源码变更清单

- **分支**：`feat/spatial-experience-2.5`（基于 `feat/spatial-experience-2.5-design` `d9fd552`）
- **对比基准**：Spatial Experience 2.4 只读基线（`feat/spatial-experience-2.4` `62934f4`）

---

## 一、代码与配置改动（严格限于允许修改范围）

| 文件 | 变更类型 | 变更摘要 |
|---|---|---|
| `scripts/build_corridor_and_doors.py` | 修改 | 彻底移除 `water_objs`、`PoolBasinBed`、`PoolRim*`、`ReflectingPoolWater` 与 `water.glb` 导出；切除干景范围内 `GardenLawn` 拆分为南/北/东三块（顶面 `-0.025m`）；新增暖灰细砾石床（`DryCourtyardGravelBed`）、1.35m 南北主步道（`DryPathMain_*`）、1.35m 横向连接带（`DryPathCross_*`）、齐平暖石收边（`DryEdging_*`）；下沉接地 `GardenBoulder_1`；增补南北过渡带与中段留白低矮雕塑石组及克制贴地薰衣草/迷迭香；新增 `--corridor-only` 开关严禁重跑实体门 |
| `scripts/build_v24_garden.py` | 修改 | 清理 `append_corridor_context()` 中 `Pool / ReflectingPool / PreviewWaterMat` 依赖；将北组展架及 E05/E06 同步平移 `+0.096m`、南组展架及 E07–E09 同步平移 `-0.096m`，加入完整包围盒净空实测打印（`1.3500m`）；新增 `(7.55, 18.20)` Work Archive 卫星展陈桌及复用过程纸卡/手稿/材质小样；母版独立保存为 `courtyard-v25-master.blend`，输出 4 张 2.5 离线 Cycles 图（`H03-main / H03-south / oblique / archive`） |
| `app.js` | 修改 | 彻底删除 `waterUniforms`、`waterMat`、`corManifest.water` 加载分支（含远景复制体）与 `tick()` 中水面时间更新；未改动状态机、双模式、阅读器、返回栈与 UI |
| `explore.js` | 修改 | 彻底删除原水池整块阻挡 AABB（`4.55–9.60, -20.5..-11.5`）；按 42mm 真实物理外边缘替换 `garden-frame-north` / `garden-frame-south` 碰撞盒；新增 `garden-archive-table`（`7.225–7.875, -19.10..-17.30`）与东南角主石 `garden-boulder-south`（`7.35–9.20, -11.45..-9.65`）碰撞盒；保留远景赤陶墙真实边界且东缘视觉完全开放；扩展 `detectZone()` 覆盖干式庭院全区 |
| `scenes/corridor/manifest.json` | 修改 | 删除 `"water": "water.glb"` 字段并更新 4 个静态分组字节数 |
| `scenes/courtyard/manifest.json` | 修改 | 更新 `architecture` / `furniture` 字节数，`camera` 保持 H03_MAIN 不变 |
| `scripts/qa_v25_p0_walk.py` | 新增 | 2.5 Phase 3 专属 P0 真实 Explore 16 步双向走查与 30m 周期段复用验收脚本 |
| `scripts/qa_v25_full.py` | 新增 | 2.5 Phase 6 全量 QA、水景清零扫描、11 项必出截图、三图对照、性能采样、四视口检验与漫游 MP4 录屏脚本 |
| `docs/v25-implementation-checklist.md` | 新增 | 2.5 实施清单与几何/碰撞/保护基线核对表 |
| `docs/qa-v25-report.md` | 新增 | 2.5 全量 QA 验收报告 |
| `docs/v25-asset-change-log.md` | 新增 | 本文档（资产与源码变更清单） |

---

## 二、三维母版、GLB 与烘焙纹理体积对照（v2.4 → v2.5）

### 1. `scenes/corridor/`

| 文件 | v2.4 大小（Bytes） | v2.5 大小（Bytes） | 变化说明 |
|---|---:|---:|---|
| `water.glb` | 存在（水体网格） | **已物理删除** | 彻底移除水景导出 |
| `corridor-master.blend` | 720,484 | 720,949 | 更新干景地面、石组与低矮植栽母版 |
| `corridor-offline-preview.png` | 1,290,386 | 1,289,122 | 重渲长廊离线预览 |
| `floor.glb` | 947,616 | 991,048 | 新增干景砾石床、T 型暖石步道与齐平收边几何 |
| `floor.jpg` | 513,134 | 634,800 | 2048px 重烘焙（含细砾石颗粒与新地面阴影） |
| `foliage.glb` | 2,333,104 | 2,362,040 | 增加克制低矮薰衣草与灰绿迷迭香叶簇 |
| `props.glb` | 854,612 | 879,792 | 移除池底/四边池沿；接地 `GardenBoulder_1`；新增 5 块低矮雕塑石 |
| `props.jpg` | 802,106 | 851,116 | 2048px 重烘焙 |
| `roof.glb` / `roof.jpg` | 470,152 / 434,591 | 470,152 / 435,257 | 同步重烘焙 |
| `walls.glb` / `walls.jpg` | 688,960 / 621,251 | 688,960 / 619,469 | 同步重烘焙 |
| `manifest.json` | 515 | 490 | 删除 `water` 字段 |

### 2. `scenes/courtyard/`

| 文件 | v2.4 大小（Bytes） | v2.5 大小（Bytes） | 变化说明 |
|---|---:|---:|---|
| `courtyard-v25-master.blend` | —（新增） | 204,266 | 2.5 独立 Garden 母版（保留 `courtyard-v24-master.blend` 原封不动） |
| `courtyard-v25-offline-H03-main.png` | —（新增） | 1,361,083 | 2.5 H03 主视角 Cycles 离线图 |
| `courtyard-v25-offline-H03-south.png` | —（新增） | 1,467,912 | 2.5 H03_SOUTH QA 机位 Cycles 离线图 |
| `courtyard-v25-offline-oblique.png` | —（新增） | 1,524,203 | 2.5 干式庭院斜俯视 Cycles 离线图 |
| `courtyard-v25-offline-archive.png` | —（新增） | 1,231,754 | 2.5 Archive 卫星桌近景 Cycles 离线图 |
| `architecture.glb` / `architecture.jpg` | 164,268 / 432,433 | 164,268 / 450,721 | 几何零改动，贴图按 2.5 干景环境反弹光重烘焙 |
| `furniture.glb` / `furniture.jpg` | 310,448 / 633,534 | 431,264 / 683,240 | 展架精确平移 + 新增 Work Archive 卫星展陈桌与材质小样块 |
| `direct.glb` | 1,466,104 | 1,992,428 | 保留全部 9 件 `Exhibit__*` 海报，新增卫星桌 4 张正向过程纸页（不带 `Exhibit__` 前缀） |
| `manifest.json` | 485 | 485 | 更新组字节数，生产相机配置不变 |

---

## 三、明确未改动的受保护资产声明

以下资产经 `git status` 与文件体积核验，在整个 2.5 实施过程中 **零修改、零重烘焙、零覆盖**：
- 五扇实体艺术门：`scenes/doors/door_{lab,work,courtyard,notes,about}.glb`
- 四个西侧主题房间全部母版、GLB 与烘焙贴图：`scenes/{lab,work,notes,about}/*` 及 `scripts/build_v24_rooms.py`
- 2.4 Garden 历史母版与离线图：`scenes/courtyard/courtyard-v24-master.blend`、`scenes/courtyard/courtyard-v24-offline.png`、`scenes/courtyard/courtyard-offline.png`
- 前端框架、样式、交互、内容与 Demo：`index.html`、`style.css`、`content.js`、`interaction.js`、`spaces-map.js`、`demos.js`、`demos/*`、`assets/*`
- 2.4 全量 QA 证据与历史文档：`qa/v24/*`、`docs/design-v24/*`、`docs/design-v25/*`
