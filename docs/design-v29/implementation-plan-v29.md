# Rizet Ngan · Spatial Experience 2.9 更新执行清单

> **执行模式说明**：本清单严格依据你拍板的 **4 项推荐方案（全选 A）** 制定。当前仅输出可执行规划清单，未改动任何项目代码与资产；点击 **Proceed** 或回复确认后，将在新分支 `feat/spatial-experience-2.9` 按序执行。

**核心目标**：消除首扇门被忽略、房间内容维度重叠、走廊悬浮文字违和及 2D 纸片人物割裂四大痛点，打造「外部建筑沙盘 → 推门入纯净迎宾玄关 → 四门无限循环长廊」的高质感个人品牌空间。

**空间与架构核心设计**：
1. **动线与防漏看设计**：保留精简版 `Overview` 外部建筑沙盘；点击入口或下滚时推开正门双扇胡桃木拱门（`z = -0.6`），步入 **6 米纯净迎宾玄关（`z = -1 ~ -7`，封闭原 `z = -4` 走廊门洞改为完整石灰岩铭牌墙，彻底无侧门干扰）**；走过玄关后才到达第一扇门 `01 造物工坊`（`z = -10.0`，距落点足有 `8m`）；一旦进屋，**双向滚轮全程在长廊内无限循环，不再倒退出屋**（左上角品牌标与顶栏提供一键返回 `Overview` 沙盘）。
2. **建筑内部无损合并**：原西侧 `z = -4`（实验桌区）与 `z = -10`（深度案例墙区）在室内通过宽拱洞打通，合二为一成为 **12 米双开间旗舰室 `01 / LAB & WORKS · 造物工坊`**，既保留全部高质感 3D 成果、避免 Overview 俯瞰出现空房间，又将全站收敛为与 `nihao` 一一对应的 **4 扇门**。
3. **视觉与角色同源化**：玄关左墙直接镶嵌 **Kunsthaus Zürich 风格无边框三维立体古铜/深胡桃铭牌**（删除半空发光描边贴纸）；玄关右侧与 `04 About` 主画幅统一升级为 **Léo Parpeix 风格温润哑光 3D 主理人角色**（无黑线、吃真实阳光、灰钴蓝围巾融入暖石色盘）。

**技术栈**：原生 Three.js WebGL + Blender 5.2 Cycles OptiX（独立 `.blend` 母版与光照烘焙）+ GLB 轻量化管线 + Chrome / Edge CDP 自动化与人工审片验收。

## 全局硬性约束

- **基线保护**：完整保留 `feat/spatial-experience-2.7`（`0ec9458`）与 `feat/spatial-experience-2.8`（`83abebf`）提交及全部历史 `*-v24/v25/v27/v28-master.blend` 母版，所有 2.9 建模均另存为 `*-v29-master.blend`，不推送远端、不擅自合并 `master`。
- **文案与真实性约束**：主标识锁死 `Rizet Ngan` / `AI PRODUCT MANAGER` / `AI 产品实践 · 产品判断 · 原型实验`；删除「向下滚动步入长廊，探索五个主题空间 →」说明文案；所有履历与案例保持真实，不编造业务指标。
- **既有交互保护**：保留 Explore 默认 360° 自由漫游（无角度切换按钮）、ITom 七步贴门预览与穿门进出、统一阅读器（兼容 `nihao` 全部内容结构与图片灯箱）及双向 Shared Element 平滑返回。
- **终端与性能门禁**：聚焦桌面网页端（Chrome `1920×1080` / `1440×900` / `1280×800` + Microsoft Edge `1440×900`），稳定 60 FPS，`Console Error = 0`，`Runtime Exception = 0`。

---

## 一、四维空间与 `nihao` 分栏映射表（5 室精简为 4 室）

| 门序与编号 | 空间名称 | 门洞坐标与朝向 | 对应 `nihao` 板块 | 空间职责与承载内容（零交叉重叠） |
|---|---|---|---|---|
| **前厅（无房门）** | **Entrance Foyer · 迎宾玄关** | `z = -0.6` 正门推入，`z = -1 ~ -7` | `hero` 首屏身份 | 正门双扇木拱门推开入场；左墙镶嵌无边框古铜立体铭牌；右侧 3D 主理人挥手与侧身礼让 |
| **Door 01** | **`01 / LAB & WORKS · 造物工坊`** | `z = -10.0`（西侧，内部贯通 `z = -1 ~ -13` 双开间） | `experiments`（全部动手做的产品与原型） | **我动手做出来的东西**：北半区展墙陈列主力产品深度档案（Actape / Snug / AI 工作流框架），南半区胡桃木大桌陈列在线可玩交互原型（引导式阅读 / 表达练习镜 / 边界沙盒 + `3+N` 扩展实验） |
| **Door 02** | **`02 / WRITING · 思考庭院`** | `z = -16.0`（东侧开放干式庭院） | `writing` + `thinking`（文章与正在思考） | **我写下来的深度思考**：撤除与造物工坊重复的产品广告牌，改为阳光展墙与石碑呈现 **公众号深度长文精选 + 「正在思考」核心命题**（支持 `window.ARTICLES` 多图 HTML 长文与文字封面） |
| **Door 03** | **`03 / NOTES · 产品拆解室`** | `z = -22.0`（西侧绿墙书房） | `notes`（产品拆解 + 体验测评） | **我研究与测评过的外部 AI 产品**：专职承载标杆产品拆解与测评双模板（Readwise / Granola / Cursor 等），不再混放个人长文 |
| **Door 04** | **`04 / ABOUT · 关于与成长`** | `z = -28.0`（西侧陶土红展厅） | `about` + `growth` + `contact` | **我是谁与一路走来**：中央陈列同源 3D 风格主理人艺术肖像，两侧与阅读器呈现个人自述、省广/新华/希扬商业实践、「一路走来」时间轴与联系信函 |

---

## 二、文件结构与变更地图

- **数据与前端核心**：
  - 修改 `E:\个人网站\rizet-house-v26\content.js`：重构 `ROOMS`（5 变 4）、`COLLECTIONS`、`MAP_WAYPOINTS`、`CONTENTS` 归属（`essay-*` 与 `thought-*` 归入 `courtyard/writing`；`notes` 纯净化为产品拆解与测评；`lab` 与 `work` 合并为 `lab` 造物工坊集合并支持「主力产品 / 交互实验」分组筛选）。
  - 修改 `E:\个人网站\rizet-house-v26\app.js`：
    - 移除 2D Canvas 半空悬浮字 `EntranceBrandSpatialTypography` 与 2D 精灵片 `host-welcome-v28-sheet.png`；
    - 新增正门双扇推拉拱门控制器（`EntranceDoubleDoors`）与 3D 角色控制器（加载 `scenes/entrance/host-3d.glb`，驱动呼吸、挥手、靠近侧身礼让动画）；
    - 重写长廊进出与滚动状态机：推门完成后置 `hasEnteredCorridor = true`，**彻底解除顶部倒退出屋触发器，双向滚轮均在 30m 周期内无缝循环**；新增左上角品牌按钮与顶栏 `Overview` 沙盘切换按钮；
    - 更新 4 房间多视点配置（`01 造物工坊` 升级为横跨双开间的 5 视点：总览 / 主力产品案例墙 / Actape & Snug 近景 / 胡桃木实验台 / 在线原型近景）。
  - 修改 `E:\个人网站\rizet-house-v26\spaces-map.js`：将 SVG 建筑平面图更新为「南端双扇入口大门 + 迎宾玄关 + 12m 双开间造物工坊 + 思考庭院 + 产品拆解室 + 关于我」4 空间结构。
  - 修改 `E:\个人网站\rizet-house-v26\index.html` 与 `E:\个人网站\rizet-house-v26\style.css`：优化 `Overview` 左侧标题排版为 Norm Architects / John Pawson 式克制编辑衬线 + 细体无衬线，顶栏补齐 `Overview 建筑沙盘` 返回入口，底栏精简为 4 房间胶囊。
- **3D 建模、角色与纹理生成脚本（新建）**：
  - 新建 `E:\个人网站\rizet-house-v26\scripts\build_v29_3d_character.py`：在 Blender 中构建 Léo Parpeix 风格温润哑光 3D 主理人模型（无黑线、微卷短发、无眼镜、暖炭黑呢大衣、米白高领内搭、温润灰钴蓝围巾 `#3B5878`），带骨骼/关节层级导出 `scenes/entrance/host-3d.glb`，同时渲染同源 3D 肖像画幅输出至 `assets/rooms-v29/about-3d-portrait-hero.png`。
  - 新建 `E:\个人网站\rizet-house-v26\scripts\build_v29_corridor_and_entrance.py`：基于现有长廊管线，将 `y = 4.0`（`z = -4`）西侧门洞封闭为完整暖象牙石灰岩迎宾墙，镶嵌 **Kunsthaus Zürich 风格三维立体金属字铭牌**（深青铜衬线 `Rizet Ngan` + 香槟古铜 `AI PRODUCT MANAGER` + 暖灰细黑体三标签），构建南端入口石拱门套与双扇可开合胡桃木铜柄大门 `scenes/entrance/entrance_doors.glb`，导出 4 扇门配置，独立保存 `scenes/corridor/corridor-v29-master.blend`。
  - 新建 `E:\个人网站\rizet-house-v26\scripts\build_v29_rooms.py`：
    - 打通 `Lab` 与 `Work` 中间 `y = 7.0`（`z = -7`）隔墙（开设宽敞现代主义石材圆拱过道），烘焙 12m 双开间 `scenes/lab/`（承载造物工坊双区）并停用旧独立 `scenes/work/` 加载；
    - 为 `02 / WRITING · 思考庭院`（`scenes/courtyard/`）生成公众号精选长文与「正在思考」主题石碑贴图（`assets/rooms-v29/writing-*.png`），替换原重复的 Actape/Snug 海报，独立保存 `courtyard-v29-master.blend`；
    - 更新 `04 / ABOUT` 中央主画幅为同源 3D 肖像并烘焙（`about-v29-master.blend`）。
  - 修改 `E:\个人网站\rizet-house-v26\scripts\optimize_v28_assets.py`（升级为 `scripts/optimize_v29_assets.py`）与 `scripts/render_cutaways.py`（更新 4 空间剖面机位）。
  - 新建 `E:\个人网站\rizet-house-v26\scripts\qa_v29_full.py`：全量验证推门入场、玄关古铜铭牌、3D 角色礼让、8m 后首扇门零漏看、长廊双向循环不倒退、4 空间无重复内容、Chrome 三视口 + Edge 60 FPS 与 H.264 录屏。

---

## 三、分阶段执行任务（Tasks 0 – 7）

### Task 0：基线保护与 2.9 独立分支初始化

**Files:**
- 不修改现有文件，仅切出 Git 新分支并校验本地服务。

- [ ] **Step 1: 检查 `feat/spatial-experience-2.8` 工作区干净并切出 `feat/spatial-experience-2.9`**
  - 运行：`git status --short && git checkout -b feat/spatial-experience-2.9`
  - 预期：工作区无未提交脏改动，成功创建并切换至 `feat/spatial-experience-2.9`（起点 `83abebf`）。
- [ ] **Step 2: 归档本执行清单至工程文档目录**
  - 创建：`docs/design-v29/implementation-plan-v29.md`。

---

### Task 1：`content.js` 四维信息架构重组（100% 对齐 `nihao` 分栏，消除内容重复）

**Files:**
- Modify: `E:\个人网站\rizet-house-v26\content.js`

**Interfaces:**
- 产出更新后的 `window.RIZET_STORE`：
  - `ROOMS` 精简为 4 项：`lab`（`01 / LAB & WORKS · 造物工坊`, `z: -10`, `side: -1`）、`courtyard`（`02 / WRITING · 思考庭院`, `z: -16`, `side: 1`）、`notes`（`03 / NOTES · 产品拆解`, `z: -22`, `side: -1`）、`about`（`04 / ABOUT · 关于我`, `z: -28`, `side: -1`）。
  - `lab` 集合包含两类子分组：`kindGroup: 'product'`（Actape / Snug / AI 工作流交付框架）与 `kindGroup: 'experiment'`（引导式阅读 / 表达练习镜 / 边界沙盒 + 扩展实验），目录台支持 `全部 / 主力产品 / 交互实验` 切换。
  - `courtyard`（思考庭院）集合承载全部深度原创文章（`essay-chat-to-workbench`、`essay-agent-trust`、`research-vibe-coding` 及未来 `window.ARTICLES` 公众号长文）+ 6 条「正在思考（Thinking）」命题，**彻底移除重复的产品海报绑定**。
  - `notes`（产品拆解室）纯净化为外部 AI 产品拆解与测评（Readwise / Granola / Cursor 拆解等，补齐 3 篇高质感真实产品笔记使书架 6 本杂志全部对应独立拆解/测评，目录台筛选为 `全部 / 拆解 / 测评`）。
  - `about` 保持个人自述、真实商业履历、「一路走来」时间轴与联系方式。

- [ ] **Step 1: 重构 `content.js` 中的 `ROOMS`、`COLLECTIONS`、`CONTENTS` 与 `OBJECT_BINDINGS`**
- [ ] **Step 2: 运行语法与数据零重复自检**
  - 运行：`node --check content.js` 并用 Node 脚本断言 4 个房间的 `COLLECTIONS[id].itemIds` 两两交集为空（**全站跨房间重复内容数 = `0`**）。

---

### Task 2：Léo Parpeix 同源风格化 3D 主理人角色与 About 肖像建模烘焙

**Files:**
- Create: `E:\个人网站\rizet-house-v26\scripts\build_v29_3d_character.py`
- Create: `E:\个人网站\rizet-house-v26\scenes\entrance\host-3d.glb`
- Create: `E:\个人网站\rizet-house-v26\assets\rooms-v29\about-3d-portrait-hero.png`
- Create: `E:\个人网站\rizet-house-v26\qa\v29\character-3d-turntable-check.png`

**设计规格：**
- **几何与比例**：7 头身温润现代艺术工作室雕塑造物比例（参考 `Léo Parpeix` 与高定黏土微缩人物），圆润倒角体块、自然蓬松分缕微卷短发立体网格、柔和立体鼻梁与眉弓五官（无眼镜）、修身中长款大衣翻领、米白高领针织内搭、环绕颈部垂落的立体流苏长围巾、修身西裤与皮鞋。
- **同源材质与色温**：无任何黑色勾边！使用与建筑一致的哑光石膏/羊毛微肌理材质：发色暖炭墨 `#262422`、肤色温润暖瓷 `#F0DFCE`、大衣深暖炭褐 `#2C2926`、围巾降饱和为**温润灰钴蓝 `#3B5A82`**（完美融入暖象牙石材与胡桃木环境）。
- **可动关节节点命名**：独立层级节点 `HostRoot` → `HostTorso` → `HostHead` / `HostArmR_Upper` → `HostArmR_Forearm` / `HostArmL`，供 Three.js 直接实时驱动丝滑 60fps 呼吸起伏、头部微随视、自然挥手迎客与侧身伸手礼让动画，同时真实接收场景 `DirectionalLight` 与 `HemisphereLight` 光影！
- **About 同源肖像**：在同一 Blender 场景下架设特写人像镜头与斜阳树影，渲染高精度半身肖像并叠加极简建筑排版生成 `about-3d-portrait-hero.png`，确保玄关与 About 展厅人物视觉 100% 统一。

- [ ] **Step 1: 编写并运行 `build_v29_3d_character.py`（使用 `rizet-e2-blender-env`）**
- [ ] **Step 2: 肉眼审片 `character-3d-turntable-check.png` 与 `about-3d-portrait-hero.png`**
  - 验收标准：无恐怖谷感、无纸片感、无黑线、灰钴蓝围巾与暖石背景色调和谐高级，`host-3d.glb` 体积 ≤ `800 KB`。

---

### Task 3：正门双扇胡桃木拱门 + 6m 迎宾玄关 + Kunsthaus Zürich 左墙古铜立体铭牌烘焙

**Files:**
- Create: `E:\个人网站\rizet-house-v26\scripts\build_v29_corridor_and_entrance.py`
- Create: `E:\个人网站\rizet-house-v26\scenes\corridor\corridor-v29-master.blend`
- Create: `E:\个人网站\rizet-house-v26\scenes\entrance\entrance_doors.glb`
- Create: `E:\个人网站\rizet-house-v26\scenes\entrance\wall_signage.glb`
- Modify: `E:\个人网站\rizet-house-v26\scenes\corridor\{walls,floor,roof,props,foliage}.glb` & `*.jpg`

**设计规格：**
- **南端入口门廊与双扇可开合大门（`z = -0.6`）**：在迎宾段前端建立厚实暖象牙石灰岩圆拱入口门墙，内嵌深胡桃木双开拱门（`DoorLeaf_L` / `DoorLeaf_R`，带拉丝古铜长拉手与门轴枢轴点），支持点击或滚轮时向廊内平滑推开 `78°`。
- **封闭原 `y = 4.0`（`z = -4`）西侧走廊门洞**：改为一整面 `6.0m` 宽的温润瑞士石灰岩迎宾主墙（两侧配对称黄铜暖光壁灯，墙下不放杂乱遮挡物）。
- **Kunsthaus Zürich 风格墙面直嵌三维立体字（`scenes/entrance/wall_signage.glb`）**：
  - 使用 Blender `FONT` 曲线转三维实体网格（带 `4.5mm` 物理挤出厚度与 `0.8mm` 精致微斜角，紧贴左墙 `x = -1.97, z = -4.0` 黄金视平线，并在墙面烘焙柔和环境接触阴影）：
    - 主标题：`Rizet Ngan`（优雅衬线字体，深烟熏胡桃青铜材质 `#2B2520`, `roughness: 0.38, metalness: 0.72`）
    - 身份行：`A I   P R O D U C T   M A N A G E R`（宽字距几何无衬线，拉丝香槟古铜材质 `#A88958`, `roughness: 0.28, metalness: 0.88`）
    - 细铜线 + 能力行：`AI 产品实践  ·  产品判断  ·  原型实验`（细字重无衬线，暖灰青铜石色 `#625B52`）
  - **无外框、无底板、无白描边、无多余引导语**。
- **4 扇门导出**：更新门海报与门体绑定为 4 扇门（`door_lab` 移至 `z=-10` 标 `01 Lab & Works · 造物工坊`；`door_courtyard` 在 `z=-16` 标 `02 Writing · 思考庭院`；`door_notes` 在 `z=-22` 标 `03 Notes · 产品拆解`；`door_about` 在 `z=-28` 标 `04 About · 关于我`）。

- [ ] **Step 1: 编写并运行 `build_v29_corridor_and_entrance.py` 完成 Cycles 烘焙与导出**
- [ ] **Step 2: 肉眼审片离线渲染图 `corridor-v29-foyer-offline.png`**
  - 验收标准：左墙古铜与深青铜立体字自然融入暖石灰岩墙面光影，中央长廊透视灭点 100% 干净通透，第一扇门清晰位于前方 `z = -10.0`。

---

### Task 4：12m 双开间旗舰室 `01 造物工坊` 打通与 `02 思考庭院`、`04 About` 烘焙更新

**Files:**
- Create: `E:\个人网站\rizet-house-v26\scripts\build_v29_rooms.py`
- Create: `E:\个人网站\rizet-house-v26\scenes\lab\lab-v29-master.blend`（含打通后的 12m 双区造物工坊）
- Create: `E:\个人网站\rizet-house-v26\scenes\courtyard\courtyard-v29-master.blend`
- Create: `E:\个人网站\rizet-house-v26\scenes\about\about-v29-master.blend`
- Create: `E:\个人网站\rizet-house-v26\assets\rooms-v29\writing-*.png` & `notes-mag-*.png`

**设计规格：**
- **`01 / LAB & WORKS · 造物工坊`（`z = -1 ~ -13`，门在 `z = -10`）**：
  - 拆除原 `Lab` 北墙与 `Work` 南墙在 `z = -7` 处的实心封堵，改建为一道 **宽 `3.2m`、高 `3.0m` 的深胡桃木包边现代主义大圆拱室内门洞**，使北半区（2.8 新重塑的暖洞石×深炭眉带三联主力产品墙 + 过程桌）与南半区（胡桃木实验大桌 + 钢窗橄榄树影 + 3 台可玩交互实验设备）融为一体！
  - 无论是从 `Overview` 俯瞰剖面，还是从 `z = -10` 房门步入室内，都能感受到开阔连贯的旗舰创作工坊气场。
- **`02 / WRITING · 思考庭院`（东侧开放干式庭院 `z = -16`）**：
  - 完整保留 2.7 干式庭院建筑、砾石步道、老橄榄树与石雕构图；
  - 将原北主展墙与东翼两座展碑的海报更换为 **3 篇精选原创深度文章版画**（如《从“对话框”到“工作台”》《Agent 产品的信任边界》《Vibe Coding 如何重塑产品闭环》），与庭院内的 6 张「正在思考」命题展牌共同构成纯粹的思想与写作空间，彻底告别产品海报重复。
- **`03 / NOTES · 产品拆解室`（`z = -22`）**：更新书架封面贴图使 6 本独立杂志全部对应外部标杆 AI 产品拆解与测评。
- **`04 / ABOUT · 关于与成长`（`z = -28`）**：将中央主画幅更换为 Task 2 渲染的 `about-3d-portrait-hero.png` 同源 3D 肖像并重烘。

- [ ] **Step 1: 编写并运行 `build_v29_rooms.py` 完成三室烘焙与纹理更新**
- [ ] **Step 2: 肉眼审片 `lab-v29-offline.png`、`courtyard-v29-offline.png`、`about-v29-offline.png`**

---

### Task 5：前端「推门入玄关 → 纯无限循环长廊」动线、4 门导航与 Overview 极简升级

**Files:**
- Modify: `E:\个人网站\rizet-house-v26\app.js`
- Modify: `E:\个人网站\rizet-house-v26\spaces-map.js`
- Modify: `E:\个人网站\rizet-house-v26\index.html`
- Modify: `E:\个人网站\rizet-house-v26\style.css`

**核心交互规则：**
1. **入场推门序列**：
   - 首屏处于 `Overview` 建筑鸟瞰沙盘（左侧文字按 Norm Architects 极简排版精修，去除厚重胶囊感；5 个旧标注精简为清晰的 **4 空间图纸引线标注**，零重叠）。
   - 点击「步入工坊」、点击沙盘入口大门或在 `Overview` 向下滚动 → 镜头飞抵正门外（`z = +2.8`）→ **双扇胡桃木大门向内推开 `78°`** → 镜头穿门滑入迎宾玄关（`z = -2.2`），左侧石墙古铜立体铭牌与右侧 3D 主理人同框迎客。
2. **廊内纯无限循环（取消倒退出屋）**：
   - 推门完成后 `hasEnteredCorridor = true`；当访客向下滚动穿过玄关进入长廊（`z < -7.2`）后，自动收起身后临时入口门洞，切入纯 30m 无限循环池（`seg-1, seg0, seg+1`）。
   - 此后在长廊内**无论向下滚还是向上滚，均在 4 扇门之间无限平滑循环，绝不再触发倒退回 Overview**！
   - 顶栏左上角 `Rizet Ngan` 徽标旁新增轻量 `Overview 沙盘` 按钮（同时保留右上角 `Spaces` 平面图），点击可平滑拉远俯瞰整座建筑。
3. **3D 迎宾主理人实时交互**：
   - 初入玄关时播放温和挥手动作；随镜头从 `z = -2.2` 滚向 `z = -5.5`，3D 角色平滑向右侧拱廊步退半步并做出伸手“请往里走”姿态，走入循环长廊后在后续周期不再重复站岗。
4. **双开间 `01 造物工坊` 5 视点导览**：
   - `01 工坊总览` → `02 主力产品案例墙（Actape / Snug / 工作流）` → `03 过程架构展台` → `04 穿过内拱至实验大桌（3 台可玩 Demo 屏）` → `05 人机边界沙盒墙`；点击设备屏幕依然一键直开可玩 Demo。

- [ ] **Step 1: 完成 `index.html`、`style.css`、`spaces-map.js` 与 `app.js` 升级**
- [ ] **Step 2: 运行全部 6 个 JS 文件 `node --check` 零语法报错验证**

---

### Task 6：GLB 资产瘦身与 4 空间局部三维剖面图刷新

**Files:**
- Create: `E:\个人网站\rizet-house-v26\scripts\optimize_v29_assets.py`
- Modify: `E:\个人网站\rizet-house-v26\scripts\render_cutaways.py`
- Modify: `E:\个人网站\rizet-house-v26\assets\spaces\cutaway-*.png`

- [ ] **Step 1: 对新生成的 `entrance_doors.glb`、`wall_signage.glb`、`host-3d.glb` 及重烘房间 GLB 执行分级无损瘦身**
- [ ] **Step 2: 运行 `render_cutaways.py` 重拍 4 空间最新无屋顶三维局部剖面图并肉眼审片**

---

### Task 7：桌面三视口（Chrome + Edge）全量自动化验收、肉眼审片与交付归档

**Files:**
- Create: `E:\个人网站\rizet-house-v26\scripts\qa_v29_full.py`
- Create: `E:\个人网站\rizet-house-v26\docs\design-v29\changelog-v29.md`
- Create: `E:\个人网站\rizet-house-v26\docs\qa-v29-report.md`

- [ ] **Step 1: 运行 `qa_v29_full.py` 执行端到端真机渲染测试与 H.264 录屏**
  - 覆盖断言：
    1. `Overview` 4 标注零重叠 → 点击/滚轮触发双扇大门推开动画 → 准确落于迎宾玄关（`z ≈ -2.2`）；
    2. 玄关内无任何侧门干扰，左墙古铜立体铭牌与右侧 3D 角色可见，无半空发光 Canvas 贴纸；
    3. 向下滚动经过玄关触发 3D 角色侧身礼让 → 到达首扇门 `01 造物工坊`（`z = -10.0`）自动注视并贴门展示紧凑卡，零漏看；
    4. 在长廊内连续向上回滚 40m，验证**始终保持在 `guided` 无限长廊循环内，绝不倒退出屋回 `Overview`**；点击顶栏 `Overview` 按钮可正常往返；
    5. 4 扇门贴门预览、进出房间、Explore 360°、跨房间内容零重复（交集 = 0）、`01 造物工坊` 双区 5 视点与一键直开 Demo、`02 思考庭院` 长文与灯箱、`03 产品拆解` 双模板、`04 About` 同源 3D 肖像与时间轴、双向 Shared Element 零漂移；
    6. Chrome `1920×1080` / `1440×900` / `1280×800` + Microsoft Edge `1440×900` 全程 60 FPS、`errors = []`；生成 `qa/v29/rizet-spatial-2.9-walkthrough.mp4`。
- [ ] **Step 2: 逐张肉眼审片全部实机截图（尤其盯防左墙古铜字清晰度、3D 角色光影融合度与双开间造物工坊过渡）**
- [ ] **Step 3: 撰写 `changelog-v29.md` 与 `qa-v29-report.md`，核验历史分支与历史 `.blend` 母版零改动后在 `feat/spatial-experience-2.9` 完成本地原子提交**
