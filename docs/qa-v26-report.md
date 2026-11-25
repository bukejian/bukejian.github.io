# Rizet Ngan · Spatial Experience 2.6 全量 QA 验收报告

- **验证目标**：`http://127.0.0.1:8776/`（独立 Worktree `E:\个人网站\rizet-house-v26`，分支 `feat/spatial-experience-2.6`，基于 2.5 HEAD `e9017aa9a8c8f6004f2214e0b958ed4da5e7dafd` 创建）
- **基线保护**：原 2.5 工作树 `E:\个人网站\rizet-house-v25`（分支 `feat/spatial-experience-2.5`）、`master` 及更早历史分支均零改动、零覆盖
- **实测环境**：Windows 10/11 · Headless Chrome `158.0.0.0` · ANGLE D3D11 (`NVIDIA GeForce RTX 3050`) · DPR `1` · `perfTier: HIGH`
- **自动化总结果**：`qa/v26/qa-v26-full-report.json` → **`ok: true`**，Console / Runtime 错误数 **`0`**

> **测试范围诚实声明**：本报告中的桌面 `1920×1080` 与 `1440×900` 为桌面浏览器实测；平板 `820×1180` 与手机 `390×844` 均在 Chrome DevTools 设备模拟模式下采集（报告字段标注 `devtoolsEmulatedMobile: true`），**尚未在真机 iOS / Android 移动设备与物理触控屏上完成实测**。此外，自动化脚本中的 Pointer Lock 成功/拒绝分支因 Headless Chrome 不支持真实用户交互锁屏，采用了对 `canvas.requestPointerLock` 与 `document.pointerLockElement` 的事件级模拟来验证同步调用时机、转场保留态、UI 隐藏与拒绝降级；真实桌面浏览器点击 Pointer Lock 体验仍建议在可见桌面 Chrome 中复核一次。

---

## 一、核心升级项逐项验收矩阵

| 验收大类 | 状态标注 | 关键实测结果 |
|---|---|---|
| **A. Explore 默认 360° 与 Pointer Lock** | ✅ 已实现 · 已验证通过（同步调用/跨转场/360°/降级） | 点击 `#modeExplore` 同事件同步调用 `requestPointerLock`（`syncRequestOnClick: true`）；转场后保留锁定态（`preservedAcrossTransition: true`）且隐藏 `#exploreGate`；向左连续旋转 `+701.2°`、向右 `-1037.8°` 无跳变截断；`pitch` 保持在 `[-1.203, 1.212] rad`；Esc 释放后 WASD 正常移动（`0.937m`）且可重新锁定；锁定失败优雅展示 fallback gate 且 WASD 可用；Explore 滚轮第一次无缝切回 Guided（`driftZ = 0.005m`） |
| **B. 门口自动注视、单层房间预览与方案 A 滚轮** | ✅ 已实现 · 已验证通过 | 五扇门（Lab / Work / Garden / Notes / About）及 30m 第二循环段 `lab@-34.00` 全部通过；采用 `roomId + worldZ` 唯一标识零抖动；自动转向平稳（`autoYaw ≈ ±0.50 rad`，`turnProgress ≈ 0.90`）；删除旧两级 `doorAction`/`doorInspectCard`，统一为非模态 `#doorPreview` 贴门展示；连续向下滚动（间隔 `< 500ms`）顺利经过不误入；停顿 `>= 500ms` 后新向下滚动触发进入；向上滚动与键盘 `ArrowDown/PageDown` 绝不误入；手动移鼠观察成功打断自动转向（`manualOverrideWorks: true`）；未预览点击门先展示预览再进入 |
| **C. 房门进入节奏与穿门转场** | ✅ 已实现 · 已验证通过 | 修复旧版 `mode === 'room'` 全部门同时大开问题，实测入室穿门期间循环池其余门开启数 `otherDoorsOpenCount: 0`；支持 GLB 原生 `HandleBar` 门把手轻压微动效；采用三次贝塞尔平滑穿门路径穿过真实门洞中心，无穿墙/穿门板/穿地/停顿 |
| **D. 入口人物欢迎体验** | ✅ 已实现 · 已验证通过 | 原创 2.5D 欧漫建筑插画 3×3 透明精灵表（`assets/avatar/host-welcome-sheet.png`，1536×1536，零白边/零黑边）；挂载于独立非循环节点 `EntranceWelcomeHost`（`x=0.90, z=-4.40`），不参与玩家碰撞、不挡中央通道；首次从 Overview 进入长廊落稳后挥手动画正常推进（采样帧 `[0, 3, 6, 7, 8]`），靠近时自动右移让路（`x: 0.90 -> 1.372`），经过后自然淡出（`fadedAfterPass: true`），30m 循环段与进出房间均不重复触发 |
| **E. 轻量房间入场欢迎（Room Welcome）** | ✅ 已实现 · 已验证通过 | 入室转场完成后自然显现出版物式标题（如 `01 / LAB | Lab · 实验工坊 | AI Experiments`），不遮挡展品、不阻断输入，约 2 秒后自动淡出；切篇、关闭阅读器恢复空间、打开抽屉及物件交互均不重复触发 |
| **F. 25 件展品与文章连续阅读全量回归** | ✅ 已实现 · 已验证通过 | 25/25 实体展品全部就位；19/19 唯一 Canonical Content 完整；3 个在线 Demo 均返回 HTTP 200；六类物件（`poster`/`hanging`/`book`/`screen`/`plaque`/`door`）Hover 与恢复全部验证通过；Garden(9) / Notes(6) / Work(3) / About(独立档案) 连续翻篇与边界禁用全部通过；阅读器关闭后相机原位误差 `0.0000m` |
| **G. 真机移动端实测** | ⚠️ 部分实现（已完成 DevTools 模拟，待真机实测） | 已在 Chrome DevTools `820×1180` 与 `390×844` 模拟验证门前预览、点击进入与零横向溢出；真机 iOS/Android 触控惯性未实机验收 |

---

## 二、与 Spatial Experience 2.5 功能回归对照

| 基线保护项（2.5 → 2.6） | 2.5 状态 | 2.6 实测状态 | 结论 |
|---|---:|---:|---|
| 五个正式主题空间与建筑模型布局 | 5 房间 | 5 房间（零改动） | ✅ 完整保护 |
| 无限长廊 30m 循环池机制 | 3 段循环池 | 3 段循环池 + `roomId@worldZ` 唯一门标识 | ✅ 增强兼容 |
| Garden 干式庭院（零水景、1.35m 净空、卫星桌） | 通过 | 零改动、完整保留 | ✅ 完整保护 |
| 实体展品数量与六类交互系统 | 25 件 / 6 类 | 25/25 件、6/6 类全通过 | ✅ 零退化 |
| Canonical Content 与独立 Demo | 19 项 / 3 Demo | 19/19 项、3/3 Demo HTTP 200 | ✅ 零退化 |
| 底部六段式灵动岛导航（不含 Entrance） | 6 节点 | 6 节点（原顺序不变） | ✅ 完整保护 |
| WASD 首键不丢失与 Explore 滚轮无缝回 Guided | 通过 | 通过（`driftZ = 0.005m`） | ✅ 完整保护 |
| 统一阅读器连续翻篇与关闭原位恢复 | 通过 | 通过（`err = 0.0000m`） | ✅ 完整保护 |

---

## 三、性能与错误统计

| 指标 | 实测数值 | 说明 |
|---|---|---|
| Console / Runtime 错误数 | `0` | 全程所有交互、四视口切换、连续滚动与翻篇零报错 |
| 冷启动总耗时（`coldWallMs`） | `7,804 ms` | 含完整 3D GLB、烘焙贴图与人物精灵表加载 |
| 资产首屏就绪（`bootMs`） | `2,677 ms` | 场景资产与精灵表加载完成 |
| GPU 预热耗时（`warmupMs`） | `221 ms` | 首帧着色器编译 |
| 长廊滚动帧耗时均值 / P50 / P95 | `17.56 ms` / `17.6 ms` / `18.1 ms` | 150 帧连续采样约 `56.9 FPS`（Headless 软件调度稳态，无掉帧尖刺） |
| JS 堆内存（启动 → 全程测试后） | `69.75 MB` → `43.75 MB` | 稳定回落，无内存泄漏 |

---

## 四、四视口布局验收

| 视口 | 测试模式 | Overview 横向溢出 | 门前预览横向溢出 | 预览卡完全在屏内 |
|---|---|---:|---:|---:|
| `1920×1080` | 桌面浏览器 | `false` | `false` | `true` (`[1300..1574, 534..705]`) |
| `1440×900` | 桌面浏览器 | `false` | `false` | `true` (`[1027..1301, 433..604]`) |
| `820×1180` | DevTools 模拟平板 | `false` | `false` | `true` (`[524..798, 590..761]`) |
| `390×844` | DevTools 模拟手机 | `false` | `false` | `true` (`[27..363, 624..768]`) |

---

## 五、14 项必出视觉截图与关键交互录屏清单（均已逐张审片）

1. `qa/v26/01-overview.png` — Overview 建筑全景与五空间建筑图纸引线标注
2. `qa/v26/02-corridor-normal.png` — 长廊浏览状态
3. `qa/v26/03-door-approaching-turn.png` — 接近门口摄像机自然启动转向
4. `qa/v26/04-door-preview-full.png` — 房间简介完整展示（贴门右侧长廊留白，不遮挡门扇）
5. `qa/v26/05-continuous-scroll-pass.png` — 连续向下滚动经过门口不误入
6. `qa/v26/06-door-preview-hold.png` — 停留在 Lab 门前稳定预览态
7. `qa/v26/07-new-wheel-gesture-enter.png` — 停顿后新滚轮手势触发进入瞬间（简介淡出、门扇打开）
8. `qa/v26/08-door-open-camera-pass.png` — 房门开启与相机平稳穿过真实门洞进入 Work
9. `qa/v26/09-room-welcome.png` — 轻量级出版物式房间入场欢迎（`01 / LAB · Lab · 实验工坊 · AI Experiments`）
10. `qa/v26/10-explore-360.png` — Explore 默认 360° 自由视角（仅极简中心准星，无多余锁鼠标提示条）
11. `qa/v26/11-entrance-avatar-welcome.png` — 原创 2.5D 欧漫建筑插画入口人物全身挥手欢迎与柔和地面投影
12. `qa/v26/12-object-hover-reveal.png` — 展品悬停全彩显色、微浮起与微预览
13. `qa/v26/13-reader-prev-next.png` — 阅读器目录、正文与上一篇/下一篇连续浏览
14. `qa/v26/14-mobile-door-preview-enter.png` — 390×844 移动端门前安全区预览与进入交互
- **四视口截图目录**：`qa/v26/viewports/`（9 张四视口实拍）
- **关键交互录屏**：`qa/v26/videos/v26-corridor-avatar-door-enter.mp4`（`1,349 KB`，1280×720 H.264，完整展示 Overview → 入口人物挥手 → 长廊浏览 → 门前自动转向与预览 → 停顿后新滚轮穿门入室 → 房间入场欢迎）

---

## 六、审片期间发现并已闭环精修的视觉细节

1. **首版人物挥手手臂肘部出现硬直角折缝与外漂折线**：改写为连续二次贝塞尔曲线一体成型衣袖并将折痕点约束于曲线内侧，消除木偶感与杂点。
2. **首轮入口人物距入口过近（`z=-2.38`）导致脚部出底边且转场中提前播完挥手**：调整落点至 `z=-4.40, x=0.90`（完整呈现全身、赤陶皮鞋与地面投影），并改为落稳进入长廊后再启动挥手序列。
3. **首轮桌面门前预览卡轻微蹭到门扇最右边框**：加大横向安全偏置至 `±148px`，使预览卡完全落在门旁长廊留白处，零遮挡门体。

---

## 七、尚未通过 / 待人工复核项目

- **真机移动设备实测**：当前 `820×1180` 与 `390×844` 为 DevTools 模拟结果，尚未在真机 iOS Safari / Android Chrome 上实测手指惯性滑动与触控板手感。
- **桌面真实浏览器物理 Pointer Lock 授权**：自动化测试采用事件级模拟验证了调用时机与状态机流转，建议在桌面 Chrome 打开 `http://127.0.0.1:8776/` 亲测一次点击 Explore 与滚轮停顿阈值（当前 `WHEEL_IDLE_MS = 500`）的主观手感。
