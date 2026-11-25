# Rizet Ngan · Spatial Experience 2.5 全量 QA 验收报告

- **验证目标**：`http://127.0.0.1:8775/`（独立 Worktree `E:\个人网站\rizet-house-v25`，分支 `feat/spatial-experience-2.5`）
- **参考对照**：`http://127.0.0.1:8774/`（2.4 只读基线 `rizet-house-v24-reference`）与 `http://127.0.0.1:8770/`（2.3 只读对照 `rizet-house`）
- **实测环境**：Windows 10/11 · Headless Chrome `158.0.0.0` · ANGLE D3D11 (`NVIDIA GeForce RTX 3050`) · DPR `1` · `perfTier: HIGH`
- **自动化总结果**：`qa/v25/qa-v25-full-report.json` → **`ok: true`**，Console / Runtime 错误数 **`0`**

> **测试范围诚实声明**：本报告中的 `820×1180` 与 `390×844` 均在桌面 Chrome DevTools 设备模拟模式下采集（报告字段标记 `devtoolsEmulatedMobile: true`），**尚未在真机 iOS / Android 移动设备及真机触控屏上完成实测**。

---

## 一、Matrix A：水景清零专项验收（全部通过）

| 核验项 | 结果 | 证据 |
|---|---|---|
| `scenes/corridor/water.glb` 已物理删除 | ✅ 通过 (`waterGlbExists: false`) | `git status` 显示 `D scenes/corridor/water.glb` |
| `scenes/corridor/manifest.json` 无 `water` 字段 | ✅ 通过 (`manifestHasWater: false`) | 仅保留 `period / groups / foliage` |
| 源码零水景残留引用扫描（`waterUniforms / waterMat / corManifest.water / water.glb / ReflectingPoolWater / PoolBasinBed / PoolRim* / PreviewWaterMat`） | ✅ 通过 (`codeKeywordHits: []`) | 覆盖 `app.js`、`explore.js`、`build_corridor_and_doors.py`、`build_v24_garden.py` 及两份 `manifest.json` |
| 30m 无限长廊重复周期段水景清零 | ✅ 通过 | `z=-45.82` 周期段实机穿行与远景实拍确认无水池、无池沿、无蓝色反射面 |

---

## 二、Matrix B & C：地面连续性、1.35m 净空与 Explore 双向全动线验收

### 1. P0 通行验收与最终 Explore 实测

- **展架物理外边缘实测净空**：`1.3500m`（北组 `Y=[16.4950, 18.0370]`，南组 `Y=[13.5630, 15.1450]`，包含 42mm 木框、顶部古铜杆、铜丝、古铜夹具及微曲悬挂纸张）。
- **P0 独立走查**（`qa/v25/p0/p0-walk-report.json`）：16 步完整双向动线 + 30m 周期段复用（`z=-45.82`），**16/16 通过，0 错误**。
- **最终完整走查**（`qa/v25/qa-v25-full-report.json`）：13 步双向主流程 + Archive 卫星桌真实碰撞验证 + 30m 周期段复用，全部落点 `y = 0.0`、`zoneId` 准确在 `corridor` 与 `courtyard` 之间切换：
  1. 长廊 `z=-15.82` 感应开门 → 穿 Garden 门洞进入展品平台 `(2.932, -15.828)`
  2. 穿 1.35m 展架开口进入南北主步道 `(5.322, -15.820)`
  3. 沿主步道南行至 Work 过渡带 `(5.521, -9.799)` → 返回中央 `(5.516, -15.597)`
  4. 沿主步道北行至 Notes 过渡带 `(5.520, -21.074)` → 返回中央 `(5.523, -15.989)`
  5. 沿横向连接带东行至开放东缘 `(8.451, -15.818)` → 返回中央 `(5.741, -15.828)`
  6. 靠近 Archive 卫星桌西侧主步道 `(5.518, -18.038)` → 向桌心 `(7.55, -18.20)` 持续推行 → **精确阻挡在 `x = 6.945m`**（理论值 `7.225 - 0.280 = 6.945m`，误差 `0.000m`）
  7. 离开卫星桌 → 反向穿 1.35m 展架开口 `(3.269, -15.812)` → 反向穿 Garden 门洞回长廊 `(0.167, -15.820)`
  8. 30m 周期复用段 `z=-45.82` 穿门并穿过 1.35m 开口步入原水池中心 `(6.734, -45.821)`

---

## 三、Matrix D：全站既有功能与内容完整性回归（全部通过）

| 回归项 | 实测结果 | 状态 |
|---|---|---|
| 全站 25 件实体展品加载与交互绑定 | 25/25 全部就位，缺失数 `0`（Lab 3 / Work 3 / Garden 9 / Notes 6 / About 4） | ✅ 通过 |
| Canonical Content 唯一性 | 总数 `19`、唯一 ID `19`，无重复、无虚构新增 | ✅ 通过 |
| 3 个独立交互 Demo 可访问性 | `guided-reading` / `expression-mirror` / `workflow-sandbox` 全部 HTTP 200 | ✅ 通过 |
| 3 篇长文资源完整性 | `essay-chat-to-workbench.js` / `essay-agent-trust.js` / `research-vibe-coding.js` 均完整加载 | ✅ 通过 |
| 5 张建筑剖面图 | `assets/spaces/cutaway-{lab,work,courtyard,notes,about}.png` 全部存在 | ✅ 通过 |
| Garden 连续阅读 9 项 + 显式关闭原位恢复 + 背景输入隔离 | 连续切阅 9/9 项，阅读时按 `W` 不穿透移动，关闭后相机位置误差 `0.0000m` | ✅ 通过 |
| Overview 建筑标注与 WASD/滚轮模式切换 | 5 标注 `textOverlaps=0`、`heroOverlaps=0`、`lineCrossings=0`；WASD 切 Explore、滚轮无缝回切 Guided（位置差 `0.072m`） | ✅ 通过 |
| H01 全览 & H02 长廊视觉品质回归 | `regression-h01-overview.png`、`regression-h02-corridor.png` 肉眼审片通过，光影、拱廊、实体门、长廊无降级 | ✅ 通过 |

---

## 四、Matrix E：11 项必出截图、双引擎对照与关键录屏清单

所有截图均已逐张肉眼审片验证无悬空、无穿模、无 Z-fighting、无水景残留且卫星桌纸页正向可读：

1. **H03_MAIN Blender Cycles 离线图**：`qa/v25/01-h03-main-blender.png`（母图 `scenes/courtyard/courtyard-v25-offline-H03-main.png`）
2. **H03_MAIN WebGL 实机同机位图**：`qa/v25/02-h03-main-webgl.png`（含 UI 版：`qa/v25/02-h03-main-webgl-ui.png`）
3. **H03_SOUTH Blender Cycles 离线图**：`qa/v25/03-h03-south-blender.png`（母图 `scenes/courtyard/courtyard-v25-offline-H03-south.png`）
4. **H03_SOUTH WebGL 实机同机位图**：`qa/v25/04-h03-south-webgl.png`
5. **H03_MAIN 三图对照（2.4 参考 / 2.5 Blender / 2.5 WebGL）**：`qa/v25/05-compare-h03-threeway.png`
6. **H03_SOUTH 双引擎同机位对照**：`qa/v25/06-compare-h03-south.png`
7. **Work 入口过渡视角（WebGL）**：`qa/v25/07-work-transition-webgl.png`
8. **Notes 北端过渡视角（WebGL）**：`qa/v25/08-notes-transition-webgl.png`
9. **Archive 卫星桌近景（WebGL + Blender 离线）**：`qa/v25/09-archive-satellite-table-closeup.png` / `scenes/courtyard/courtyard-v25-offline-archive.png`
10. **干式庭院斜俯视总览（WebGL + 双引擎对照）**：`qa/v25/10-dry-courtyard-oblique-webgl.png` / `qa/v25/10b-compare-oblique.png`
11. **四视口实际截图目录**：`qa/v25/viewports/`（`1920x1080` / `1440x900` / `820x1180` / `390x844` × Overview / Garden / Reader 共 12 张）
- **补充回归与视频证据**：
  - H01 / H02 回归：`qa/v25/regression-h01-overview.png`、`qa/v25/regression-h02-corridor.png`
  - 干式庭院第一人称穿门→1.35m开口→卫星桌→Work 过渡带漫游录屏：`qa/v25/videos/v25-dry-courtyard-explore-walk.mp4`（`1,848 KB`，1280×720 H.264）

---

## 五、Matrix F：性能、内存与四视口实测数据

### 1. 启动与长时间 Explore 性能采样

| 指标 | 实测数值 | 说明 |
|---|---|---|
| 冷启动总耗时（`coldWallMs`） | `6,113 ms` | 从导航开始至 `ready === true` |
| 资产首屏就绪（`bootMs`） | `1,415 ms` | 场景核心 GLB + 贴图加载 |
| 预热耗时（`warmupMs`） | `252 ms` | 着色器与首帧编译 |
| Explore 帧耗时均值（`avgFrameMs`） | `16.67 ms` | 633 帧连续行走采样 |
| Explore P50 / P95 / Max 帧耗时 | `16.7 ms` / `16.8 ms` / `17.0 ms` | 稳定满帧 **60.0 FPS**，零掉帧尖刺 |
| JS 堆内存（启动 → Explore 漫游后） | `34.8 MB` → `32.3 MB`（总堆 `65.4 → 67.4 MB`） | 漫游后无内存持续增长或泄漏 |

### 2. 四视口布局验收（均零横向溢出）

| 视口 | 测试模式 | 横向溢出 | 审片备注 |
|---|---|---|---|
| `1920×1080` | 桌面浏览器 | `false`（0px） | 主视觉、干景、阅读器、底栏全部居中舒展 |
| `1440×900` | 桌面浏览器 | `false`（0px） | H03 主展墙、展架与干景比例协调 |
| `820×1180` | DevTools 模拟平板 | `false`（0px） | 竖屏视图清晰，无遮挡与裁切问题 |
| `390×844` | DevTools 模拟手机 | `false`（0px） | 阅读器排版整洁清晰；顶部房间返回胶囊在 390px 窄屏沿用 2.4 原 `style.css` 换行样式（因 2.5 任务书禁止改动 `style.css`，保持原样并记录于此） |

---

## 六、肉眼审片期间发现并已闭环修复的问题记录

1. **P0 初检发现 `GardenBoulder_1` 底部悬空约 0.37m**：水景拆除后原高置巨石底部露出。已在 Phase 4 将其稳固嵌入砾石床（`loc=(8.35, 10.55, 0.14)`, `base_clip=-0.32`），复验 `H03_SOUTH` 双引擎图确认完全接地。
2. **P0 初检发现干景砾石床偏平滑冷灰**：升级 `DryCourtyardGravel` 为双频 `Voronoi + Noise` 暖灰细砾石节点材质，兼顾 `#D7D0C1` 品牌色与哑光细砂粒质感。
3. **P0 初检发现 QA `OBLIQUE` 斜俯视机位右侧被柏树遮挡**：将 QA 专用斜俯视机位校准至 `[10.10, 5.45, -10.10] -> [5.75, 0.55, -16.65], fov 50°`，完整呈现 T 型步道、1.35m 净空与卫星桌。
4. **首轮审片发现 Archive 卫星桌桌面三张过程纸卡 UV 左右镜像**：修正 `add_flat_sheet()` 顶点与 UV 绕序，复烘焙复拍 `09-archive-satellite-table-closeup.png` 确认 `Actape`、`Snug for Windows`、`AI 工作流交付方法论` 及摊开手稿从西侧步道观看 100% 正向清晰。
