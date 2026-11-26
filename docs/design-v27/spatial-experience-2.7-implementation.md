# Rizet Ngan · Spatial Experience 2.7 实施总说明

> **工作分支**：`feat/spatial-experience-2.7`（基线提交 `9cbed8f`）  
> **实施定位**：在 Spatial Experience 2.6 既有 Three.js、Blender 5.2 与三层内容数据架构上，完成面向个人品牌表达、空间交互秩序、主展场策展重构、编辑式内容展示与原创欢迎人物的系统性升级。

---

## 一、参考项目研究结论与转化（ITom Poland & Studio 10b）

在开始改写代码前，已完整检视 `ITomPoland/portfolio-itom` 核心源码（`useInfiniteCamera.js`、`useScrollCamera.js`、`DoorSection.jsx`、`Avatar.jsx`、`HeroText.jsx`、`RoomInterior.jsx`、`GalleryRoom.jsx`、`InfiniteSkyManager.jsx`、`StoryMilestone.jsx`）及 Studio 10b / Painted Paths 策展范式，并严格遵循「只借鉴成熟机制，绝不照搬游戏化与原作视觉」原则完成转化：

| 借鉴维度 | 参考机制 | 转化到 Rizet Ngan 2.7 的具体落地 |
| --- | --- | --- |
| 房门自动注视与回正 | 接近门时柔和转向、离开时加速回正，不阻断主轴推进 | `updateDoorAutoFocus()` 将接近态严格限定为 `APPROACHING`，靠近柔和偏转（最大 0.48 rad）、离开加速回正、绝不弹预览且不拦滚轮 |
| 显式预览与二次确认入室 | 主动交互后聚焦房门，再通过独立手势进入 | 点击房门才进入 `PREVIEW`，通过 8×8 单应矩阵将单层预览直接透视贴合在目标 3D 门扇中下半平面；预览稳定后需新的独立向下滚轮或点击「进入空间 →」进入 |
| 展品三级识别与阅读衔接 | L1 实景展品 → L2 轻识别 → L3 直达阅读 | 精简 `#objectTag` 为轻量识别卡（移除旧“近赏预览”文案），一次点击经正向 Shared Element FLIP 直达阅读器，关闭时反向 FLIP 飞回 3D 展品并原位恢复相机 |
| 入口个人品牌第一视觉 | 进入空间后立即确立创作者姓名、身份与辨识度 | 放弃云朵人物与游戏化任务，改用「左侧暖石象牙白建筑品牌立牌 + 右侧欧漫 Ligne Claire 建筑插画风原创人物」的 Editorial Brand Portrait 组合 |

---

## 二、核心升级清单与完成状态

### 1. P0 第一人称 Explore 默认完整 360° 自由视角（已实现 · 已测试通过）
- **交互规则**：移除所有 180°/360° 视角选择按钮与文案；点击 `Explore` 时在用户手势事件内直接申请 Pointer Lock；若 Pointer Lock 失败、被拒绝或用户按 `Esc` 释放，自动无缝降级为**按住鼠标左键拖动 360° 连续环视**（移除原有无按键漂移逻辑），不退出 Explore。
- **技术实现**（`explore.js`、`app.js`、`index.html`）：
  - Pointer Lock 与左键拖动共用 `exploreCtrl.onMouseMove(dx, dy)` 单一旋转数据源，连续累积 `targetYaw`（无 `±π` 截断、无回弹）；
  - 区分 `preserveAngles` 标记，重新进入或切回时不重置用户已调视角；
  - WASD 始终可用、滚轮保持最高优先切回 Guided。

### 2. P0 房门自动注视、单层贴门预览与进入状态机（已实现 · 已测试通过）
- **严格五态状态机**：`IDLE → APPROACHING → PREVIEW → ENTERING → ROOM`。
  - `APPROACHING`：沿长廊接近任意房门时自动轻柔转向与门扇微开提示，**绝不自动弹预览、绝不拦截滚轮**，用户继续滚轮将无视房门顺畅沿长廊前行。
  - `PREVIEW`：仅当用户主动点击房门时触发；通过 `computeHomographyMatrix3d()` 解算 8×8 射影单应矩阵，以 CSS `matrix3d` 将 `#doorPreview` **直接透视贴合在目标门扇面向访客一侧的中下半平面**（`y ∈ [0.62, 1.48]`），完整避开上方门标题识别区，且动态校正面朝向与左右顺序避免镜像。
  - 防误触与防惯性误入：点击预览卡空白区不触发进入；记录 `previewReadyAt` 与 `wheelSession`，过滤点击前残留滚轮惯性，仅在预览稳定后识别**新的独立向下滚轮手势**（或点击「进入空间 →」）触发 `ENTERING`；向上滚轮或点 `×` / Esc / 空白区调用 `closeDoorPreviewAndRestore()` 平滑返回原位。
  - **全域覆盖**：五扇门（Lab / Work / Garden / Notes / About）与 30m 无限长廊第二循环段（实测 `lab@-34.00`）全部一致可用。

### 3. P1 Garden 展览优先重构与 Guided 360°（已实现 · 已测试通过）
- **180° 限制根因修复**（`app.js`）：解除原 Guided Room `±0.36 rad` 硬限幅，为 Garden Guided 引入独立累积角 `roomDragYaw / roomDragPitch`，实现 4 个策展视点均支持按住左键/单指完整 360° 自由环视零回弹，且与滚轮视点切换互不干扰。
- **空间策展重构**（`scripts/build_v24_garden.py`、`scripts/build_corridor_and_doors.py`、`explore.js`）：
  - **三件核心作品主角化**：`Exhibit__actape` 升级为 `1.34m × 0.94m` 独享北端暖石主展墙 C 位；`Exhibit__snug`（`(7.22, 17.35)`）与 `Exhibit__ai-workflow-delivery`（`(7.35, 13.95)`）升格为干景东翼两座独立暖石×古铜顶建筑展碑，迎向入口主步道形成黄金门户。
  - **六件思考作品四类差异化呈现**：`thought-01` 移至西拱柱装裱卡位；原北竖向展架改造为 `1.18m` 低矮胡桃木×古铜双位斜向阅读展台（`thought-02 / 03`），**从根源彻底消除入口视野对 `Actape` 主展墙的遮挡**；南竖向画廊架保留 `thought-04 / 06` 细铜丝悬挂纸，中段内嵌 `thought-05` 22° 仰角出版物阅读托台。
  - **美术馆装裱吸收 `garden-sample-a` 评估结论**：未采用前端硬叠加网格方案（避免破坏循环池与阴影一致性），而是将深胡桃木外框 + 暖象牙卡纸内衬 + 细古铜内线原生建制进 Blender Cycles 烘焙管线。
  - **景观退让与历史缺陷修复**：`GardenBoulder_2` 悬空已下沉接地（`z=0.08, base_clip=-0.26`）；`GardenBoulder_1` 与低矮石组/植栽退让至南北过渡带与东缘，`DryRock_NorthA` 外移为北移后的 `Archive` 卫星桌留白；实测物理通道净宽 `CLEARANCE = 1.3710m`（严守 `≥ 1.35m`），零水景，`FLOOR_Y = 0.0`。
  - **母版保护**：新版庭院母版独立保存为 `scenes/courtyard/courtyard-v27-master.blend`，未覆盖 v24/v25 历史母版。

### 4. P2 房间内容展示与双向 Shared Element FLIP（已实现 · 已测试通过）
- **L2 轻识别**：`#objectTag` 仅展示分类、状态、标题、1–2 行短定位及按类型精准生成的直达按钮（去除“近赏预览”旧词），点击卡片或按钮一次直达阅读器。
- **五房间零重复差异化 `Room Drawer`**（`app.js`、`style.css`）：
  - **Lab**：3 项实验卡片直配「体验在线 Demo →」与「查看实验记录」双动作；
  - **Work**：3 项产品档案卡突出平台、时间与「核心产品判断」引用条；
  - **Garden**：明确分「核心作品展区（3）」与「产品思考展区（6）」；
  - **Notes**：分「深度文章与研究（3）」与「产品拆解与测评（3）」；
  - **About**：顶部个人品牌英雄卡 + 一键复制邮箱 + GitHub + 4 个 Profile Dimensions 直达卡。
  - 所有房间彻底消除 Featured 与 Collection 同 ID 重复项。
- **双向 Shared Element FLIP**：补齐 `playReverseSharedElementTransition()`，关闭阅读器瞬间从 DOM 封面平滑飞回对应 3D 展品屏幕投影矩形，完成后自动销毁无残影，并零漂移恢复相机原位。

### 5. P2 个人品牌欢迎人物与 Editorial Brand Portrait 装置（已实现 · 已测试通过）
- **五官一致性与三视角审核**：严格参照用户上传的五官参考图（仅借鉴直眉、深棕杏仁眼、挺直鼻梁、温和唇形与立体东亚男性下颌骨相，绝不照搬少年炸毛发型、卫衣、惊讶表情及多余道具），生成欧漫 Ligne Claire 建筑插画风格三视角一致性检查图（`qa/v27/avatar-three-view-check.png`），28–32 岁成熟温和气质、超细古铜眼镜、植物灰绿夹克 + 象牙白针织内搭 + 烟熏胡桃棕长裤 + 陶土红棕德比鞋。
- **3×3 高清透明动作图**（`assets/avatar/host-welcome-sheet.png`，1536×1536）：在三视角母版审片通过后，因 `generate_image` 触发 HTTP 429 配额上限，采用确定性脚本 `scripts/build_v27_avatar_from_threeview.py` 对三视角原画执行边缘 BFS 泛洪去背（剔除暖白底色与水平参考线、保护内部象牙白针织衫与眼白）、最大连通域净化与肘关节无损分层微形变合成 9 帧，统一鞋底锁死 `y=486/512`，确保 9 帧五官 100% 原画级无损一致。
- **Editorial Brand Portrait 入口装置**（`app.js`）：
  - 左侧：厚磅暖石/象牙白建筑品牌立牌 + 沉稳哑光古铜细双脚支架，使用 `Instrument Serif` / `Instrument Sans` / `Noto Sans SC` 高分渲染 `Rizet Ngan` / `AI PRODUCT MANAGER` / `AI 产品实践 · 产品判断 · 原型实验`；
  - 右侧：全身原创欧漫欢迎人物 Sprite（鞋底精准接地 `y=0.000` + 柔和暖胡桃地面投影），首次入廊播放一次自然克制挥手（帧 0→7）→ 微待机呼吸 → 靠近时切换第 8 帧优雅侧身向右让道且左侧立牌提前柔和淡出 → 经过后彻底淡出，不参与物理碰撞，不在 30m 无限循环段重复出现。
