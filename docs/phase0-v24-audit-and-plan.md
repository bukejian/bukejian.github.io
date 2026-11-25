# Rizet Ngan — Spatial Experience 2.4 · Phase 0 环境审计与版本保护报告

- **日期**：2026-11-25
- **基准来源**：`E:\个人网站\rizet-house`（分支 `feat/spatial-experience-2.3`，提交 `1baa8c7`，工作区洁净，原预览 `http://127.0.0.1:8770/` 保持只读运行 HTTP 200）
- **2.4 独立开发环境**：
  - Git Worktree 目录：`E:\个人网站\rizet-house-v24`
  - Git 分支：`feat/spatial-experience-2.4`（基于 `1baa8c7` 创建）
  - 2.4 独立预览地址：`http://127.0.0.1:8774/`（独立 Python HTTP 守护进程，HTTP 200，绝不覆盖 8770）
- **历史审计目录引用**：`E:\个人网站\rizet-house-v24-audit`（保留原样作为 2.3 只读基准截图与 `baseline.json` 对照档案）

---

## 一、受保护分支与项目核验（全部完整未改动）

| 受保护对象 | 期望基准提交 | 实测核验结果 | 保护状态 |
| --- | --- | --- | --- |
| `master` | `ab8d70a` | `ab8d70a` | ✅ 完整保留，只读 |
| `feat/spatial-experience-2.1` | `225dfcb` | `225dfcb` | ✅ 完整保留，只读 |
| `feat/spatial-experience-2.2` | `48dfff3` | `48dfff3` | ✅ 完整保留，只读 |
| `feat/spatial-experience-2.3` | `1baa8c7` | `1baa8c7`（工作区洁净，8770 HTTP 200） | ✅ 完整保留，只读 |
| `E:\个人网站\rizet-h6-c2` | `2b7d514` | `2b7d514`（历史未跟踪资产原样保留） | ✅ 完整保留，只读 |

### 脚本硬编码路径与端口隔离清零
已对 2.4 独立 Worktree 内全部 15 个包含旧硬编码路径 `E:\个人网站\rizet-house` 或端口 `8770` 的脚本完成彻底隔离改造：
- 全部 14 个 `scripts/*.py`（含 `build_art_assets.py`、`build_corridor_and_doors.py`、`build_lab_studio.py`、`build_other_rooms.py`、`build_sky_panorama.py`、`refine_2d_assets.py`、`render_cutaways.py` 及历史 QA 脚本）的 `ROOT` 已统一替换为 `Path(__file__).resolve().parent.parent`；
- `scripts/render_cutaways.py` 与 `start-preview.cmd` 预览端口统一切换至 `127.0.0.1:8774`；
- 二次全文检索确认 2.4 目录内对原 `rizet-house` 绝对路径及 `8770` 端口残留为 **0 处**，彻底杜绝运行构建或 QA 脚本误写回 2.3 资产的风险。

---

## 二、真实建筑几何、碰撞边界与三维资产精细审计

### 2.1 真实建筑拓扑与精确坐标（来源：`build_corridor_and_doors.py` / `build_lab_studio.py` / `build_other_rooms.py` / `explore.js`）
> 说明：Blender 坐标系 `(x, y, z)` 导出 glTF 到 Three.js 为 `(x, z, -y)`，下表统一采用 **Three.js 运行时世界坐标**。

| 结构要素 | Three.js 精确坐标 / 参数 | 2.4 保护与改造约束 |
| --- | --- | --- |
| 无限长廊周期 | `PERIOD = 30m`（单段 `z ∈ [-31, -1]`），3 段动态池 + 4 段远景 | **严格保留**，禁止改回已撤回的中央庭院/环形回廊方案 |
| 长廊地面通行带 | `x ∈ [-2.35, +2.55]`, `y = 0`，洞石板宽 `4.90m` | 保留骨架，精修暖色建筑石 `#E4E0D7` 材质与柔和接缝 |
| 西侧承重门墙 | 中心 `x = -2.20`, 厚 `0.44m`（内表面 `x = -1.98`）, 高 `3.68m` | 保留 Lab(`-4`)、Work(`-10`)、Notes(`-22`)、About(`-28`) 四圆拱门洞（`r=0.98m, 顶=3.02m`）及 Garden 对面实墙(`z ∈ [-19, -13]`) |
| 东侧地中海拱廊墙 | 中心 `x = +2.20`, 厚 `0.48m`（内 `1.96`, 外 `2.44`）, 高 `3.68m` | 保留 5 大圆拱（`r=1.84m, 拱顶=3.50m`），`z=-16` Garden 敞开无矮墙，其余 4 拱保留 `0.625m` 矮护墙 |
| **Garden 真实池畔可行走区** | **石材露台 `x ∈ [2.44, 4.38]`（净宽约 `1.94m`，含拱洞过渡约 `2.42m`），`z ∈ [-19.0, -13.0]`** | **核心发现**：现有 `OliveTree_303`(`x=4.15, z=-16.4`) 与 `GardenHeroUrnA`(`x=3.92, z=-14.62`) 直接堵住入口视野，且 2.3 的 3 个思考热区竟设在水池/对岸（`x=5.45~7.80`）。2.4 将整理低矮遮挡植栽并在此真实可达区布置 9 件 Y3 混合策展展品 |
| 镜面水池（东侧） | 西池沿 `x=4.55`（外沿 `4.38`），水面 `x ∈ [4.69, 9.11], z ∈ [-22.21, -8.79], y=0.04` | **完整保留**；水池阻挡区 `x ∈ [4.55, 9.60]` 绝不放置主要展品 |
| 远景东侧建筑配景 | 赤陶矮墙 `x=11.6`，现有白块 `DistantVillaBlockA/B/C` (`x=13.8~14.8`) | 2.3 全景暴露为粗糙纯白方盒，2.4 精修为比例优雅的欧漫地中海建筑/拱廊轮廓 |
| 西侧四房间内腔 | `x ∈ [-7.04, -2.42]`（深 `4.62m`），南北净宽 `5.60m`（`z_c ± 2.80`），层高 `3.60m` | 全部保留独立屋顶 `roof.glb` 与真实结构，逐室升级内部展陈与美术 |
| 第一人称探索参数 | 眼高 `1.56m`、半径 `0.28m`、行走 `2.85m/s`、跑步 `5.15m/s`、重力 `-16.5`、起跳 `5.35` | 完整继承并无缝升级为双模式自由接管与动态碰撞同步 |

### 2.2 现有 GLB 与纹理资产细粒度盘点（实测解析）

| 场景模块 | GLB 文件与三角面数 | 贴图分辨率与体量 | 2.4 资产策略（复用 / 精修 / 重制） |
| --- | --- | --- | --- |
| `corridor` | `floor`(15,684 tris) / `walls`(13,008) / `roof`(7,928) / `props`(14,848) / `foliage`(10,242, 569 meshes) / `water`(2) | 4×2K JPG（~2.2MB）+ 1K 植物 RGBA | 复用拱廊与木梁母版（`corridor-master.blend`）；精修石板色温/接缝、吊灯、远景白块配景、修剪 `z=-16` 遮挡枝干 |
| `doors` | `door_{lab,work,courtyard,notes,about}.glb`（5 扇精雕拱形实体门） | 5×`820×1440` JPG（正反双面） | 复用门体结构；增强门画悬停显色、古铜拉手高光与入口预告视觉 |
| `courtyard` | `architecture.glb`(极简石台) / `furniture.glb`(石凳双瓮) / `direct.glb` | 2×2K JPG（~567KB） | **重点升级（Phase 2 垂直切片首发）**：Blender 精细建制 Y3 建筑化北展墙、西拱双翼展壁、临水胡桃木×古铜轻型展架、局部悬挂纸张与 9 张原创编辑海报纹理 |
| `lab` | `architecture` / `furniture` / `roof` / `direct.glb`(7.1MB) | 2×2K + 1K JPG；含 `lab-master.blend` | 复用窗格/胡桃木桌/皮椅/书架/灯具母版；将桌面双屏与后墙图稿升级为 3 个真实 AI 实验的直观原型演示屏与过程展陈，并优化 `direct.glb` 体积 |
| `work` | `architecture`(3,564) / `furniture`(3,020) / `roof`(228) / `direct`(10) | 2×2K + 1K JPG | 保留建筑体量与优雅美术馆天窗；按 Phase 1 用户确认的保留方案（推荐方案 A：产品制作过程与项目档案室）精修 |
| `notes` | `architecture`(3,888) / `furniture`(29,092) / `roof`(336) / `direct`(6) | 2×2K + 1K JPG | **重点改造**：从书脊藏书升级为封面朝外 6 本独立杂志出版物展墙（含 `note-cursor-workflow`）+ 专题展架 + 阅读桌 |
| `about` | `architecture`(3,564) / `furniture`(2,736) / `roof`(336) / `direct`(10) | 2×2K + 1K JPG | 保留赤陶红×象牙白空间调性；升级为个人品牌版画 + 编辑式时间线/专业判断墙板 + 精致胡桃木边柜 + 可交互古铜联系铭牌/信纸信封 + 精修雕塑 |
| `assets/` | 字体 4 个（自托管 `Instrument Serif/Sans`）、文章 3 个、独立 Demo 3 个、局部剖面 5 张(`800×600`) | 真实产品截图 `actape-windows-preview.png`(`1097×732`)、`snug-phone-running.png`(`1080×1834`) | 全部保留真实内容与资源；房间更新后同步重渲染 5 张局部三维剖面图 |

---

## 三、成熟参考项目源码研究与 2.4 架构映射

| 参考项目 | 重点研究模块 / 思想 | 2.4 具体落地与复用方式 | 严守边界 |
| --- | --- | --- | --- |
| **ITom Portfolio** (`ITomPoland/portfolio-itom`, MIT) | `Experience.jsx`、`DoorSection.jsx`、`SceneContext.jsx`、`GalleryRoom.jsx`、`StudioRoom.jsx`、`GlobalOverlay.jsx`、`NavigationUI.jsx`、`PaperTransition.jsx` | ① 借鉴 `SceneContext` 单一相机与场景控制权移交（`blendInFrames` 软衔接，消除模式切换跳变）；② 借鉴 `DoorSection` 接近预开、悬停显色、门框对齐与穿门揭示；③ 借鉴 `GalleryRoom` / `ProjectCard` 低饱和→全彩唤醒 Shader、离绳微弯翻转物理反馈；④ 借鉴 `StudioRoom` 屏幕亮起聚焦与悬停状态防竞争保护；⑤ 延续启动 `renderer.compile` Shader 预热与 `HIGH/MEDIUM/LOW` 性能分级。 | 不迁移至 R3F；保留原生 JS + Three.js r128；不抄袭黑白铅笔风格、撕纸动效及受版权保护美术资产；保留并强化 Rizet Ngan 独有的 WASD 第一人称双模式。 |
| **Divya Island** (`Diva1010/divya-island-portfolio`) | 物件聚焦、相机平滑阻尼、连续内容切换与多比例视口适配 | 借鉴物件聚焦时的留白偏移计算与连续内容切换时的镜头静止保护。 | 不引入其岛屿题材与前端框架。 |
| **Painted Paths** (`studio10b`) | 自由探索、策展导览与独立二维内容集合解耦 | 确立 `Canonical Content / Exhibit Instance / Collection / Entry Context` 数据解耦，保证 Garden 9 展品与 Work 档案共享唯一正文。 | 保留 2.3 的 `RIZET_STORE` 单一数据源基座。 |
| **GSAP FLIP** 思路 | Shared Element Transition、坐标投影与动画中断 | 采用原生 Three.js 世界坐标 8 顶点屏幕投影（`Vector3.project(camera)`）+ CSS `transform` FLIP 实现 3D 展品封面到 DOM 阅读器封面的无闪跳共享过渡（无需强制引入重依赖，支持快速关闭与 `prefers-reduced-motion` 优雅降级）。 | 避免 3D 与 DOM 同时可见造成双影或残影。 |
| **Poster House & Pentagram Double Portrait** | 编辑式海报网格、大小节奏、海报与建筑空间整体关系 | 建立 2.4 四类原创 SVG/平面海报规范（产品型 / 商业实践型 / 思考文章型 / 实验研究型），共享品牌字体、暖象牙纸质、留白网格与古铜夹具，实现“远看主题与标题，近读细节”。 | 100% 采用真实产品数据与截图，绝不虚构 UI 或指标。 |

---

## 四、2.3 真实性能与功能基准（来自 `rizet-house-v24-audit/baseline.json`）

- **测试环境**：Windows + NVIDIA GeForce RTX 3050，Chrome Headless CDP（D3D11 WebGL），模拟四视口（注：非真实物理移动设备，仅作 2.3 短时间全景基线参照，完整多场景探索与长时稳定性测试将在 Phase 9 严格分场景记录）：
  - `1920×1080`（HIGH）：boot `4051ms`（首轮冷载），全景 ~1.6s RAF `60.23 FPS`（median `16.7ms`, p95 `16.8ms`），0 Console/Runtime 错误
  - `1440×900`（HIGH）：boot `626ms`，全景 RAF `60.17 FPS`（median `16.7ms`, p95 `16.8ms`），0 错误
  - `820×1180`（HIGH）：boot `664ms`，全景 RAF `60.62 FPS`（median `16.7ms`, p95 `16.8ms`），0 错误
  - `390×844`（MEDIUM）：boot `684ms`，全景 RAF `60.16 FPS`（median `16.7ms`, p95 `16.8ms`），0 错误
- **全量保护清单**：
  - 40 项 2.3 既有功能全部纳入回归保护（无限长廊、3 段池、5 空间与 5 门、全景与长引线、Spaces 地图与局部三维剖面、顶部品牌与模式按钮、底部六段灵动岛、第一人称行走/跑步/跳跃/动态门与碰撞、移动端触控垫、四态交互、三层数据模型与 19 项唯一内容、3 独立 Demo 与 3 独立长文、URL Hash 与返回栈、快照恢复、分级渲染/预热/WebGL 兜底/无障碍）；
  - 19 项唯一内容 ID 清单逐一锁定：`Lab` 3 项（`guided-reading`, `expression-mirror`, `workflow-sandbox`）、`Work` 3 项（`actape`, `snug`, `ai-workflow-delivery`）、`Garden` 6 项（`thought-01` ~ `thought-06`）、`Notes` 6 项（`essay-chat-to-workbench`, `essay-agent-trust`, `note-readwise-breakdown`, `note-granola-review`, `note-cursor-workflow`, `research-vibe-coding`）、`About` 1 项（`about-me`）。

---

## 五、2.4 源码改造热点映射与质量关卡路线

| 阶段 | 核心目标与改动模块 | 质量关卡 / 验收标准 |
| --- | --- | --- |
| **Phase 0**（已完成） | 环境审计、建立独立 Worktree (`rizet-house-v24`) 与 `8774` 预览、脚本路径清零 | 受保护分支零改动、硬编码清零、双预览 HTTP 200 |
| **Phase 1**（当前） | 校准 H01/H02、产出独立平视正式 H03、完成 Lab/Notes/About/Work/海报三态/阅读器/移动端专项设计、固定验收机位 | **质量关卡 1**：呈交正式 H03 高保真图与 Work 原空间用途方案获用户确认后方可大规模施工 |
| **Phase 2** | Garden 垂直切片：Blender 精细建制与 Cycles 烘焙局部展墙/海报/夹具/植物/光影 + 1 件完整交互与 3D→DOM 过渡原型 | **质量关卡 2**：输出同机位三图对照（H03 高保真 vs Blender 渲染 vs WebGL 截图），达标后方可推广全站 |
| **Phase 3** | `explore.js` + `app.js`：WASD 任意态无缝接管（含首键保留与全景安全落点）、Explore 滚轮就近平滑切回 Guided、彻底取消桌面按住拖动视角、Pointer Lock 优雅降级、输入隔离与单一相机控制权 | 通过交互测试矩阵 A（11 项全绿） |
| **Phase 4** | L3 长廊深化：门预告、悬停显色微动、Guided 两步入室与 Explore 步行开门穿行及离开原位恢复 | 通过交互测试矩阵 B（11 项全绿） |
| **Phase 5** | `interaction.js` + `app.js`：统一自然低饱和→全彩唤醒+微浮+局部暖高光、六类物件专属物理动效、3D→DOM 共享元素过渡、快速划过保护 | 通过交互测试矩阵 C（10 项全绿） |
| **Phase 6** | 逐室 Blender 美术升级、Cycles 烘焙、接入真实内容/碰撞/锚点、单室真机截图验收并同步 `spaces-map.js` 与局部三维剖面（顺序：L3 长廊 → Y3 Garden → S3 Lab → R3 Notes → A3 About → Work 确认方案） | 单室过关再推下一室；通过矩阵 D & F（19 项内容全覆盖） |
| **Phase 7** | `content.js` + `app.js` + `style.css`：D1/D3/D2 统一阅读系统、任意入口直开、上一篇/下一篇（真实标题、首尾停止）、可收起当前集合目录（Garden 贯穿 9 项）、首次快照防覆盖与 `popstate` 精准区分 | 通过交互测试矩阵 E（17 项全绿） |
| **Phase 8** | 多轮真机截图→对照→修→再截精修，完善 `polish-log-v24.md` | 消除一切材质、构图、层级、曝光与动效瑕疵 |
| **Phase 9** | 全量 2.3 回归 + 2.4 矩阵 A–F + 四视口与长时性能测试 + 4 类 MP4 录屏 + 前后对比图 + 21 项最终交付物 | **质量关卡 3**：0 一票否决项、0 Console/Runtime 错误、版本保护二次核验 |
