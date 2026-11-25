# Rizet Ngan — Spatial Experience 2.4 · 依赖与三维/平面资产总清单

本清单覆盖 2.4 最终交付物第 4、5、6、7 项，所有路径、文件数与体积均由工作区 `E:\个人网站\rizet-house-v24` 实测统计（`qa/v24/asset-stats.json`）。

---

## 一、新增或调整依赖说明（交付物 4）

- **零新增前端框架或运行时依赖**：严格沿用原生 JavaScript + Three.js r128 + 原生 HTML/CSS 架构，未迁移 React/Vite/Next，未引入重复渲染器或第三方动画库。
- **前端核心运行时脚本**（均位于 `E:\个人网站\rizet-house-v24`）：
  - `index.html`、`style.css`、`content.js`、`explore.js`、`interaction.js`、`spaces-map.js`、`app.js`、`demos.js`
  - 自托管字体：`assets/fonts/InstrumentSerif-Regular.ttf`、`InstrumentSerif-Italic.ttf`、`InstrumentSans-Variable.woff2`
- **离线制作与自动化验收工具链**（仅开发与验收阶段使用，不进入浏览器运行态）：
  - Blender 5.2 Cycles OptiX Python 环境（`E:\个人网站\rizet-g5-r-blender52\Scripts\python.exe`）
  - Python 3 + `PIL` (Pillow) + `websocket-client` + 本机 Google Chrome CDP + `ffmpeg`（H.264 交互录屏编码）

---

## 二、Blender 美术母版源文件与构建脚本（交付物 5）

| 空间 | Blender 母版源文件（`.blend`） | 构建脚本 | 同机位离线光追参考图 |
| --- | --- | --- | --- |
| L3 无限长廊与五实体门 | `scenes/corridor/corridor-master.blend`（703 KB） | `scripts/build_corridor_and_doors.py` | `scenes/corridor/corridor-offline-preview.png` |
| Y3 Garden 主展场庭院 | `scenes/courtyard/courtyard-v24-master.blend`（177 KB） | `scripts/build_v24_garden.py` | `scenes/courtyard/courtyard-v24-offline.png` |
| S3 Lab 实验工坊 | `scenes/lab/lab-v24-master.blend`（413 KB） | `scripts/build_lab_studio.py` | `scenes/lab/lab-v24-offline.png` |
| R3 Notes 产品笔记（6 本独立杂志） | `scenes/notes/notes-v24-master.blend`（212 KB） | `scripts/build_v24_rooms.py` (`notes`) | `scenes/notes/notes-v24-offline.png` |
| A3 About 陶土红人文展室 | `scenes/about/about-v24-master.blend`（188 KB） | `scripts/build_v24_rooms.py` (`about`) | `scenes/about/about-v24-offline.png` |
| Work（方案 A：过程档案室） | `scenes/work/work-v24-master.blend`（150 KB） | `scripts/build_v24_rooms.py` (`work`) | `scenes/work/work-v24-offline.png` |

---

## 三、原始纹理与可编辑 SVG 原创海报/图版源文件（交付物 6）

所有 2.4 新增平面展品均采用**原生矢量 SVG 编码生成 + Chrome 高清无锯齿光栅化 PNG**，100% 保留可编辑 `.svg` 源文件，严禁将生成式 AI 效果图切片当作贴图：

1. **Garden 主展场 15 张原创海报**（生成脚本：`scripts/generate_v24_posters.py`）：
   - 可编辑矢量源：`assets/posters-v24/src/*.svg`（15 个，合计 490 KB）
   - 渲染纹理 PNG：`assets/posters-v24/*.png`（15 个，合计 1.17 MB）
     - 产品海报：`poster-actape.png`、`poster-snug.png`、`poster-ai-workflow.png`（内置真实产品截图 `assets/actape-windows-preview.png` / `assets/snug-phone-running.png`）
     - 思考挂纸正反面：`poster-thought-01.png` ~ `poster-thought-06.png` 及对应 `-back.png`
2. **Lab / Notes / About / Work 17 张原创室内展板、屏幕与杂志封面**（生成脚本：`scripts/generate_v24_room_graphics.py`）：
   - 可编辑矢量源：`assets/rooms-v24/src/*.svg`（17 个，合计 512 KB）
   - 渲染纹理 PNG：`assets/rooms-v24/*.png`（17 个，合计 1.57 MB）
     - S3 Lab（4 张）：`lab-screen-guided-reading.png`、`lab-screen-expression-mirror.png`、`lab-board-workflow-sandbox.png`、`lab-board-process-notes.png`
     - R3 Notes（6 本封面朝外独立杂志）：`mag-essay-chat-to-workbench.png`、`mag-essay-agent-trust.png`、`mag-note-readwise-breakdown.png`、`mag-note-granola-review.png`、`mag-note-cursor-workflow.png`、`mag-research-vibe-coding.png`
     - A3 About（4 张）：`about-brand-plate.png`、`about-timeline-plate.png`、`about-craft-plate.png`、`about-contact-letter.png`
     - Work 方案 A（3 张过程减法档案板）：`work-archive-actape.png`、`work-archive-snug.png`、`work-archive-workflow.png`
3. **Spaces 地图局部三维无屋顶剖面图**（重拍脚本：`scripts/render_cutaways.py`）：
   - `assets/spaces/cutaway-lab.png`、`cutaway-work.png`、`cutaway-courtyard.png`、`cutaway-notes.png`、`cutaway-about.png`（5 张，合计 2.25 MB，全部同步更新至 2.4 实景）

---

## 四、运行时优化 GLB 与 Cycles 烘焙纹理清册（交付物 7）

| 分组 | 文件数 | 总体积 | 说明 |
| --- | --- | --- | --- |
| 长廊网格与五实体门 GLB | 11 | 16.29 MB | `corridor/{floor,walls,roof,props,foliage,water}.glb` + `doors/door_*.glb`（保留全部 PBR 门画与 30m 无限循环池） |
| Garden 主展场 GLB | 3 | 1.89 MB | `courtyard/{architecture,furniture,direct}.glb`（9 实体展品 + 双轻型木框 + 暖石展墙，100% 消除空气热区） |
| Lab 实验工坊 GLB | 4 | 7.87 MB | `lab/{architecture,furniture,roof,direct}.glb`（`direct.glb` 由 2.3 的 8.5MB 降至 6.6MB） |
| Notes 产品笔记 GLB | 4 | 1.15 MB | `notes/{architecture,furniture,roof,direct}.glb`（6 本独立杂志 `direct.glb` 仅 440 KB） |
| About 关于我 GLB | 4 | 1.32 MB | `about/{architecture,furniture,roof,direct}.glb`（三段版画 + 古铜信纸 `direct.glb` 仅 909 KB） |
| Work 过程档案室 GLB | 4 | 1.34 MB | `work/{architecture,furniture,roof,direct}.glb`（三联过程档案展板 `direct.glb` 仅 1.07 MB） |
| Cycles AgX 烘焙贴图 JPG | 18 | 7.37 MB | 2048px 建筑/家具光照烘焙图 + 1024px 屋顶图，均衡明度无死黑无过曝 |
| **运行时 3D 资产合计** | **48** | **37.11 MB** | 兼容 Three.js r128 原生 glTF 2.0（AUTO JPEG/PNG），无不兼容 WebP 扩展 |
