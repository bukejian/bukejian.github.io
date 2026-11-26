# Rizet Ngan · Spatial Experience 2.9 桌面端全量验收报告

- **验收日期**：2026-11-26
- **交付分支**：`feat/spatial-experience-2.9`
- **预览地址**：`http://127.0.0.1:8776/`
- **自动化验收脚本**：`scripts/qa_v29_full.py`
- **机器可读汇总**：`qa/v29/qa-v29-summary.json`、`docs/design-v29/qa-v29-summary.json`
- **端到端 H.264 演示录屏**：`qa/v29/rizet-spatial-2.9-walkthrough.mp4`（1280×720，270 帧，3.85 MB）

---

## 一、全链路功能与体验验收矩阵

| 验收维度 | 核心检查项 | 实测证据与结论 | 状态 |
|---|---|---|---|
| **四室零重复架构** | 5 室精简为 4 室，严格对齐 `nihao` 四维分栏 | `lab(6) + courtyard(9) + notes(6) + about(1) = 22` 项独立内容，`duplicates = 0` | 通过 |
| **Overview 沙盘三视口** | Chrome `1920×1080` / `1440×900` / `1280×800` 四室引线标注 | 全部三视口 `count=4, textOverlaps=0, heroOverlaps=0, lineCrossings=0` | 通过 |
| **推门入玄关序列** | 点击进入后双扇胡桃木拱门向内推开 `78°`，步入 6m 石灰岩玄关 | `doorDeg = 78`, `camZ = -1.55`, `hasEnteredCorridor = true` | 通过 |
| **Kunsthaus Zürich 古铜铭牌** | 左墙直嵌三维挤出无边框金属字，无 2D 发光悬浮 Canvas | `wallSignage.visible = true`；16:9（Chrome）与 16:10（Edge）实机审片均完整留白无裁切 | 通过 |
| **Léo Parpeix 3D 迎宾主理人** | 无黑线温润哑光 3D 模型，挥手迎客 + 靠近侧身礼让 | `host3DLoaded = true`, 挥手至礼让平滑位移 `hostX: 0.76 -> 1.105` (`splitAmount=0.941`) | 通过 |
| **首扇门防漏看与贴门预览** | 玄关后 8m 处 `01 / LAB & WORKS` 完整可见，点击贴门正面预览 | `door01Preview: state=PREVIEW, previewVisible=true, mappedOnDoor=true`，门画零旧标题重影 | 通过 |
| **纯无限循环长廊锁止** | 进屋后连续大幅向上回滚 40m 不倒退回 Overview；顶栏按钮显式返沙盘 | 回滚后 `modeAfterReverse = "guided", recycles = 4`；点击 `#overviewBackBtn` 正常返回沙盘 | 通过 |
| **12m 双开间造物工坊** | 北翼主力案例墙 + 3.1m 胡桃木圆拱过道 + 南翼阳光实验大桌 5 视点 | `roomGuide.count = 5`，穿拱切镜、页内直开 Demo 及「主力产品(3) / 交互实验(3)」筛选全通过 | 通过 |
| **02 思考庭院 / 03 产品拆解 / 04 关于我** | 原创文章展碑、6 本纯产品拆解杂志筛选、同源 3D 肖像上墙 | `notes` 筛选 `全部(6) / 拆解(4) / 测评(2)` 通过；所有展碑中英文字体清晰零缺字 | 通过 |
| **Spaces 四室平面图与剖面** | 更新 12m 双开间圆拱平面图 + 4 张实时局部无屋顶三维剖面 | `cutaway-{lab,courtyard,notes,about}.png` 刷新完成并实机审片通过 | 通过 |
| **Explore 第一人称 360°** | 长廊及 12m 双开间圆拱无阻穿行、360° 环视 | `mode = "explore"` 正常转向并可一键回 Overview | 通过 |
| **跨浏览器兼容性** | Chrome 三视口 + Microsoft Edge `1440×900` | `chromeErrors = []`，`edgeErrors = []`（全链路零控制台报错） | 通过 |

---

## 二、性能与资源体量基线

- **冷启动加载**：`bootMs = 1156 ms`，GPU 着色器预热 `warmupMs = 361 ms`
- **桌面端渲染帧率（实机 Headless 60Hz 采样）**：
  - Chrome Overview `1920×1080`：**56.8 FPS**（`maxDtMs = 18.1 ms`）
  - Chrome 迎宾玄关（含 3D 主理人 + 立体古铜铭牌）：**56.7 FPS**（`maxDtMs = 18.1 ms`）
  - Chrome 12m 双开间 `01 造物工坊`：**56.8 FPS**（`maxDtMs = 18.1 ms`）
  - Microsoft Edge `1440×900` 迎宾玄关：**56.7 FPS**（`maxDtMs = 18.1 ms`）
- **GLB 轻量化优化**：12 个核心 3D 资产总体积由 `35.8 MB` 压减至 **`10.4 MB`**（净省 **25.4 MB / -70.9%**）

---

## 三、审片缺陷闭环记录

首次实机审片后主动定位并完成了 4 处细节闭环精修，随后复跑全量验收与二次肉眼审片确认全部清零：
1. **左墙古铜铭牌左缘留白**：将 `wall_signage.glb` 沿长廊前移至 `y_start = 4.30`、玄关落点调至 `z = -1.55, x = 0.36, fov = 48°`，确保 Chrome 16:9 与 Edge 16:10 左侧均完整展现 `"Rizet Ngan"` 与完整中文标签；
2. **双扇正门推开时机**：将双门开启触发提前至转场 `t > 0.28` 并加快阻尼，消除穿门瞬间门板擦镜；
3. **新版门画旧标题彻底擦除**：将 `build_v29_door_artworks` 羽化遮盖带向下延伸至 `34.5%`，彻底消除门画旧中文副标题残影；
4. **思考庭院东翼展碑中文字体**：修复 `KEY THESES · 核心论点` 英文无衬线字体回退导致的方块缺字，改为中英分字体精准渲染。

---

## 四、已知边界说明

- 本轮验收严格聚焦桌面端（Chrome 三视口 + Edge），未针对手机竖屏触控做额外交互重构；移动端保留既有兼容布局与降级触控逻辑。
- 所有历史 `*-v24/v25/v27/v28-master.blend` 母版及历史分支均保持原样未修改，本次交付仅在 `feat/spatial-experience-2.9` 分支本地原子提交，未推送远端或合并主分支。
