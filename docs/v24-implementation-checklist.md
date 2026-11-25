# Rizet Ngan — Spatial Experience 2.4 · 实施与验收核对清单（已完结归档）

本清单记录 2.4 任务书全部需求与 21 项最终交付物的逐项核验结果。

---

## 一、三道质量关卡（全部实测通过）

- [x] **Phase 0 环境与版本保护**：独立 Worktree `E:\个人网站\rizet-house-v24`、分支 `feat/spatial-experience-2.4`、独立预览 `8774`、硬编码路径清零、受保护分支与旧项目零改动。
- [x] **质量关卡 1（Phase 1 正式高保真与布局定稿）**：H01/H02 校准图、正式独立内部平视 H03 庭院高保真图、Lab/Notes/About 专项设计、Garden 9 展品精确坐标蓝图、海报三态与 D1/D3/D2 阅读器/移动端规范图板、Work 原空间方案 A（过程档案室）落地定稿。
- [x] **质量关卡 2（Phase 2 Garden 垂直切片）**：Blender 建模 + Cycles 烘焙北展墙/海报/古铜夹具/池畔双轻型木框/悬挂纸页/光影 + 9 展品实体交互 + 3D→DOM 共享元素过渡；产出同机位三图对照 `qa/v24/gate2-h03-threeway-compare.png` 并经多轮真机审片通过。
- [x] **质量关卡 3（Phase 9 全量验收与 21 项最终交付）**：40 项 2.3 回归 + 2.4 矩阵 A–F + 四视口与 508 帧 60FPS 长时性能采样 + 4 类交互 MP4 + 前后对比图 + 0 报错 + 保护核验。

---

## 二、核心功能与交互测试矩阵核对项

### 矩阵 A · 双模式无缝切换与取消桌面拖拽（Phase 3，P0）
- [x] A1. Overview 按 W/A/S/D 自动平滑过渡到安全落点并进入 Explore，**首次按键产生有效移动不丢失**
- [x] A2. Guided Corridor 按 W/A/S/D 原位无缝切入 Explore，保留当前位置与朝向且消费首键（实测 `dz=1.539m`）
- [x] A3. Guided Room 按 W/A/S/D 原位无缝切入 Explore，保留当前房间位置与朝向且消费首键
- [x] A4. Explore 滚动鼠标滚轮就近平滑切回 Guided（误差 `0.009m`，不跳首页/起点、不跨错循环段；首次滚轮不连跳）
- [x] A5. 不同房间内 Explore 滚轮平滑切回对应 Guided Room
- [x] A6. 长廊循环边界（`z ≈ -31` / `-1`）附近双向无缝切换零跳段（误差 `0.015m`）
- [x] A7. 可接管转场中途按 WASD 或滚轮能安全中断并接管，无相机竞争
- [x] A8. 彻底取消桌面端所有“按住鼠标拖动转视角”：Explore 指针直控（Pointer Lock + 失败安全降级不死锁）；Guided 廊/室鼠标移动柔和观察且悬停展品/UI 时冻结防点偏；Overview 免拖拽自然环绕且标注稳定可点
- [x] A9. Esc 主动解锁后绝不强制自动重捕；浏览器失焦自动清理按键防止卡键连走
- [x] A10. 阅读器 / 目录 / Spaces / Demo / 输入框状态下严格屏蔽背景 WASD 与滚轮
- [x] A11. 移动端保留自然滑动观察、方向触控垫与跳跃，不强制 Pointer Lock

### 矩阵 B · L3 长廊与五房间进出（Phase 4）
- [x] B1–B11. 五房间远距预告、悬停门画显色微动、Guided 门预览与正式穿门两步进入、Explore 步行靠近自动开门与动态碰撞放行、退出原位恢复、Spaces 平面图与局部 3D 剖面、底部六段灵动岛、全景预览与进入全部实测通过

### 矩阵 C · 统一物件交互与 3D→DOM 共享过渡（Phase 5）
- [x] C1–C10. 六类物件默认清晰可见（`uReveal=0.64`）；悬停 80ms 内唤醒全彩 + 微浮起 + 局部古铜暖高光；专属物理反馈；Three.js 世界投影→DOM 共享封面过渡无闪跳双影；快速划过与关闭无残留；触屏与键盘焦点等效

### 矩阵 D & F · Garden 9 展品与全站 19 项唯一内容保护（Phase 6）
- [x] D1–D8. Garden 9 件实体展品全部位于真实可行走区且零遮挡可读可达；入口不堵塞；水池与无限长廊架构完整；Work 旧 URL `#room/work` 与方案 A 过程档案室运行正常
- [x] F1. 全部 19 项唯一 Content ID 零缺失零虚构；3 个独立 HTML Demo 与 3 篇独立长文完整可用；5 张 Spaces 局部三维剖面全部更新至 2.4 实景

### 矩阵 E · 统一阅读系统（D1/D3/D2）与连续浏览（Phase 7）
- [x] E1–E17. 任意入口直开阅读；上一篇/下一篇显示真实相邻标题且首尾置灰不循环；可收起集合目录；Garden 连续贯穿 9 项；Work 与 Garden 共享唯一 Canonical 正文；切篇不重播空间动画、不覆盖首次空间快照；显式关闭恢复误差 `0.0m`；浏览器返回栈分层准确；直链 `#content/<id>` / `#room/work` / `#about` 全部通过；阅读期间输入严格隔离；移动端零横向溢出

---

## 三、最终 21 项交付物清单（全部完成）

1. [x] 独立 2.4 Git 分支 (`feat/spatial-experience-2.4`) 与分阶段原子提交记录
2. [x] 独立可访问 2.4 预览地址 (`http://127.0.0.1:8774/`)
3. [x] 完整前端源码（`index.html`、`style.css`、`content.js`、`explore.js`、`interaction.js`、`spaces-map.js`、`app.js`、`demos.js`）
4. [x] 新增或调整依赖说明（`docs/v24-asset-manifest.md`）
5. [x] Blender 美术源文件（`scenes/*/*-v24-master.blend`、`corridor-master.blend` 与 `scripts/build_*.py`）
6. [x] 原始纹理与可编辑 SVG 海报/图版源文件（`assets/posters-v24/src/*.svg` 15 份 + `assets/rooms-v24/src/*.svg` 17 份）
7. [x] 运行时优化 GLB 与烘焙纹理资产（`scenes/**/*.glb` 30 份 + `*.jpg` 18 份 + `assets/spaces/cutaway-*.png` 5 份）
8. [x] 正式 H01、H02、H03 高保真定稿图（`docs/design-v24/`）
9. [x] 各房间、海报三态、阅读器与移动端专项设计图（`docs/design-v24/spec-*.png`、`S3-*.png`、`A3-*.png`）
10. [x] Blender 离线渲染与 WebGL 实时截图同镜头对照图（`qa/v24/gate2-h03-threeway-compare.png`、`compare-{lab,notes,about,work}-blender-vs-webgl.png`）
11. [x] 2.3 与 2.4 升级前后同机位对照图（`qa/v24/before-after/compare-23-vs-24-*.png` + 总览长图 `qa/v24/compare-v23-vs-v24-master-sheet.png`）
12. [x] 四视口实际截图（`qa/v24/viewports/{1920x1080,1440x900,820x1180,390x844}-*.png`，共 12 张）
13. [x] 双模式切换操作录像（`qa/v24/videos/01-dual-mode-switch.mp4`）
14. [x] 房间进入退出操作录像（`qa/v24/videos/02-room-entry-exit.mp4`）
15. [x] 物件悬停、聚焦及展开录像（`qa/v24/videos/03-object-interaction.mp4`）
16. [x] 连续阅读及原位恢复录像（`qa/v24/videos/04-continuous-reading-restore.mp4`）
17. [x] 完整功能测试报告（`docs/qa-v24-report.md` + 机器数据 `qa/v24/qa-v24-full-report.json`）
18. [x] 完整美术打磨记录（`polish-log-v24.md`）
19. [x] 原版本 40 项回归报告（含于 `docs/qa-v24-report.md` 第三章）
20. [x] 已知问题及未完成事项（含真实物理移动设备未测如实声明，见 `docs/qa-v24-report.md` 第五章）
21. [x] 原有分支与项目保护二次核验（`master` `ab8d70a` / `2.1` `225dfcb` / `2.2` `48dfff3` / `2.3` `1baa8c7` / `rizet-h6-c2` `2b7d514` 全部洁净零改动）
