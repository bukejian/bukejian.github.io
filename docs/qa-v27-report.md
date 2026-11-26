# Rizet Ngan · Spatial Experience 2.7 质量验收报告（QA Report）

> **验收日期**：2026-11-26  
> **工作分支**：`feat/spatial-experience-2.7`  
> **测试入口**：`http://127.0.0.1:8776/`  
> **自动验收脚本**：`scripts/qa_v27_full.py` · 结果数据：`qa/v27/qa-v27-summary.json`

---

## 一、总览结论

| 验收维度 | 状态 | 实测关键证据 |
| --- | --- | --- |
| A. 工程保护与代码语法 | **已测试通过** | 全部修改位于 `feat/spatial-experience-2.7`；`master`/历史分支/五扇门 GLB/v24-v25 母版零改动；`node --check` 零报错 |
| B. 第一人称 Explore 360° 自由视角 | **已测试通过** | 无 180°/360° 按钮；降级左键拖动连续旋转实测 `816.8°` 且等待 0.35s 零回弹；WASD 移动与滚轮切回 Guided 正常 |
| C. 房门状态机与贴门单层预览 | **已测试通过** | `APPROACHING` 自动注视不弹窗、滚轮无视通过；5 扇门 + 30m 第二循环段 `lab@-34.00` 全部 `mappedOnDoor: true`；点卡片空白不误入；新下滑滚轮进房正常 |
| D. Garden 展览优先重构与 360° | **已测试通过** | 物理净空 `CLEARANCE = 1.3710m`；Guided 360° 拖动实测 `806.5°`；4 视点 + 滚轮规则 A 全向通过；9 展品全注册可点；Explore 步进 `2.537m`；4 组 Cycles/WebGL 同机位对照完成 |
| E. 五房间内容展示与双向过渡 | **已测试通过** | 五室 Room Drawer 全部零重复（Lab 3 / Work 3 / Garden 9 / Notes 6 / About 1）；L2 轻识别无旧词；正向+反向 Shared Element FLIP 实测通过（相机恢复误差 `0.0m`）；3 个 Demo HTTP 200 |
| F. 个人品牌欢迎人物与展示装置 | **已测试通过** | 三视角五官一致性检查图通过；3×3 透明动作图（1536×1536）零杂线零白边；挥手→待机→靠近侧身让路→30m 循环段不重复全通过 |
| G. 四视口适配、性能与零报错 | **部分实测 + DevTools 模拟通过** | 桌面 `1920×1080` 与 `1440×900` 实测通过；`820×1180` 与 `390×844` 为 **Chrome DevTools 模拟测试通过**（并发现且修复了 390px 进房顶栏挤压问题），**尚未在实体平板/手机真机测试**；所有测试 Console Error = 0、Runtime Exception = 0 |

> **诚实标注说明**：
> - **已测试通过**：桌面端全链路功能、交互状态机、3D 渲染、Blender Cycles 离线图与 WebGL 同机位对照、MP4 端到端录屏、以及 DevTools 模拟的多视口布局。
> - **尚未测试**：物理 iOS / Android 真机设备上的触控手势与真实 Pointer Lock 硬件交互（受限于当前 Windows 本地自动化环境，仅完成 Chrome DevTools 移动端模拟）。

---

## 二、核心量化实测数据（`qa/v27/qa-v27-summary.json`）

- **冷启动与 GPU 预热**（1920×1080 HIGH 档）：`bootMs = 1508ms`、`warmupMs = 241ms`
- **Console Error / Runtime Exception**：全部测试会话均为 **`0`**
- **Overview 首页标注审计**：`count = 5, textOverlaps = 0, heroOverlaps = 0, lineCrossings = 0`
- **Explore 360° 自由环视实测**：连续拖拽旋转 **`816.8°`**，静置 0.35s 零回弹
- **Garden Guided 360° 自由环视实测**：连续拖拽旋转 **`806.5°`**，零回弹，滚轮切换 4 视点（`overview → exhibits → archive → sculpture`）及首尾退出回长廊全部通过
- **Garden 物理通道实测净空**：`North Y=[16.5160, 18.0160]`, `South Y=[13.5630, 15.1450]`, **`CLEARANCE = 1.3710m`**（≥ 1.35m）
- **贴门 3D 透视预览（`matrix3d` 单应矩阵）**：`lab@-4.0`、`work@-10.0`、`courtyard@-16.0`、`notes@-22.0`、`about@-28.0` 及第二循环段 `lab@-34.0` 全部 `mappedOnDoor: true`
- **双向 Shared Element FLIP**：正向与反向过渡均成功触发，`reverseCount = 1`，关闭阅读器后相机恢复误差 **`0.0m`**，无动画残影
- **3 个独立在线 Demo HTTP 校验**：
  - `demos/guided-reading/index.html` → `200 OK`
  - `demos/expression-mirror/index.html` → `200 OK`
  - `demos/workflow-sandbox/index.html` → `200 OK`

---

## 三、Blender Cycles vs WebGL 同机位对照

四组固定验收机位在 Blender 5.2 Cycles（OptiX GPU）与 Three.js WebGL 中保持完全一致的 `position / target / fov`（1280×720）：

| 机位 | Blender Cycles 离线图 | WebGL 实时渲染图 | 对照核查结论 |
| --- | --- | --- | --- |
| H03 Main（入园双焦点） | `scenes/courtyard/courtyard-v27-offline-H03-main.png` | `qa/v27/23-webgl-compare-H03-main.png` | 左侧 `Actape` 主展墙完整无遮挡、左下低矮阅读台、右侧 `Snug` 展碑、远景 `Archive` 桌构图与光影一致 |
| H03 South（南翼回望） | `scenes/courtyard/courtyard-v27-offline-H03-south.png` | `qa/v27/23-webgl-compare-H03-south.png` | `AI Workflow` 东翼建筑展碑与南段悬挂架/仰角托台比例与阴影一致 |
| Oblique（高空斜视总览） | `scenes/courtyard/courtyard-v27-offline-oblique.png` | `qa/v27/23-webgl-compare-oblique.png` | 四类展陈载体高低错落清晰、石景植栽退居边缘、`GardenBoulder_2` 稳固接地 |
| Archive（卫星展桌近景） | `scenes/courtyard/courtyard-v27-offline-archive.png` | `qa/v27/23-webgl-compare-archive.png` | 桌面过程卡与材质小样清晰正向、`DryRock_NorthA` 外移留白干净 |

---

## 四、四视口适配记录（显式区分模拟环境）

| 视口 | 测试方式 | 截图证据 | 审片与修复结论 |
| --- | --- | --- | --- |
| `1920×1080` | 桌面 Chrome 无头实测 | `qa/v27/01` ~ `22` | 全部构图、标注、贴门预览、抽屉、阅读器与品牌立牌零重叠、零报错 |
| `1440×900` | 笔记本桌面 Chrome 无头实测 | `qa/v27/24-vp-1440x900-overview.png`、`25-vp-1440x900-garden.png` | 布局紧凑舒展，双展碑与主展墙完整入画 |
| `820×1180` | **Chrome DevTools 平板竖屏模拟（非真机）** | `qa/v27/26-vp-820x1180-overview.png`、`27-vp-820x1180-garden.png` | 顶栏、底岛与右侧 4 视点胶囊布局清晰，零重叠 |
| `390×844` | **Chrome DevTools 手机竖屏模拟（非真机）** | `qa/v27/28-vp-390x844-overview.png`、`29-vp-390x844-corridor.png`、`30-vp-390x844-garden.png` | 首轮审片发现进房时 `#roomBar` 挤压换行并挤出 `Spaces`，已在 `style.css` 将移动端 `.room-bar` 独立落于次行单行胶囊并下移 `.room-welcome`，复拍核验已修复 |

---

## 五、完整截图与录屏证据索引（`qa/v27/`）

- **完整端到端流程录屏**：`qa/v27/rizet-spatial-2.7-walkthrough.mp4`（H.264 1280×720，205 帧，6254 KB，串联 `Overview → 进入长廊 → 欢迎人物与品牌立牌 → 房门自动注视 → 滚轮继续前进 → 点击房门贴门预览 → 新滚轮入室 → Garden 360° → 四视点切换 → L2 悬停与 L3 阅读 → 关闭反向 Shared Element 返回原位`）
- **人物与品牌专项证据**：
  - 三视角五官一致性检查图：`qa/v27/avatar-three-view-check.png`
  - 3×3 透明动作图棋盘格与脚底基线质检图：`qa/v27/avatar-spritesheet-check.png`
  - 长廊实景挥手与待机图：`qa/v27/02-entrance-brand-avatar-waving.png`、`qa/v27/03-entrance-brand-avatar-idle.png`
- **交互与内容截图**：`qa/v27/01` ~ `30` 共 33 张完整截图均已落盘并经肉眼复核。
