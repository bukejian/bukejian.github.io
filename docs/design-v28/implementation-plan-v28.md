# Rizet Ngan · Spatial Experience 2.8 落实执行计划清单

**核心目标**：在完整保护 Spatial Experience 2.7 既有成果的前提下，完成个人品牌新造型人物与 ITom 式空间迎宾升级、Work 空间美术重塑、四内室多视点聚焦交互、对 `nihao` 全类型内容与持续扩容的原生兼容、精准性能优化，以及桌面端三视口（Chrome + Edge）正式验收交付。

**架构策略**：采用「**3D 精选展位（免重烘固定锚点）+ 空间全量目录台（无限扩容自动排序分页）+ 双格式统一阅读器**」解耦架构，在不推倒既有高水准建筑与烘焙模型的前提下，实现空间沉浸感与长期内容承载力的统一。

**技术栈**：原生 ES6+（`app.js` / `content.js` / `explore.js` / `interaction.js` / `spaces-map.js` / `demos.js`）· Three.js r128 · Blender 5.2（Cycles OptiX 烘焙）· Python 自动化构建与浏览器实测管线。

---

## 全局约束与工程红线

- **工作目录与预览**：`E:\个人网站\rizet-house-v26`，本地预览地址 `http://127.0.0.1:8776/`。
- **Git 与母版保护**：严禁使用 `git reset`、`git clean`、`git restore` 清理工作区；严禁改动 `master` 及 v2.1–v2.6 历史分支；严禁覆盖 `*-v24-master.blend` / `*-v25-master.blend` / `*-v27-master.blend` 历史母版；严禁擅自推送到远端或合并 `master`。
- **终端范围收敛**：本轮仅面向**桌面网页端**（Chrome 主验收视口：`1920×1080`、`1440×900`、`1280×800` + Edge 基础兼容性检查），不做手机/平板适配与移动真机测试。
- **品牌身份锁死**：姓名 `Rizet Ngan` · 头衔 `AI Product Manager` · 三个专业领域标签 `AI 产品实践 · 产品判断 · 原型实验`；所有项目与履历严格基于既有确认资料，绝不编造经历或经营指标。
- **美术与体验底线**：延续欧漫建筑插画风（暖象牙 `#F2F0EB`、暖石 `#E4E0D7`、烟熏胡桃 `#8E715F`、植物灰绿 `#849176`、陶土红 `#A04D3E`、哑光古铜 `#AC8B5C`、墨色 `#202321` + 人物宝蓝围巾点睛）；不引入游戏化成就弹窗、赛博霓虹或撕纸遮罩。
- **既有成果回归保护（只验不拆）**：30m 无限长廊 3 段循环池、Explore 默认 360°（Pointer Lock + 左键拖动降级）、五扇门七步贴门预览与穿门状态机、Garden 2.7 九件展品与四个 Guided 视点、双向 Shared Element FLIP 过渡及相机零误差复位。

---

## 文件变更全景映射

| 文件路径 | 操作类型 | 核心职责与变更范围 |
| --- | --- | --- |
| `content.js` | 修改 | 扩展 `RIZET_STORE` 数据契约：兼容 `nihao` 富文本 HTML 长文、无封面 `coverText`、产品笔记「拆解/测评」双结构与 `待写` 草稿保护、可扩展 `3+N` 实验列表、自由时间节点 `timeline` 及 `Garden/Work` 入口详略区分 |
| `app.js` | 修改 | ① ITom 式长廊前庭无背板空间悬浮迎宾与可逆视差礼让；② 四内室（Lab/Work/Notes/About）接入通用多视点导览 `ROOM_GUIDED_STOPS`；③ Lab 点击设备屏幕直开可玩 Demo；④ 阅读器支持 HTML 多图长文、灯箱、自动文字封面、分类筛选分页目录台；⑤ 相机阻尼软移交与内室可见性裁剪 |
| `interaction.js` | 修改 | 升级 `createSketchRevealMaterial` 着色器，融入 2D 笔触噪声晕染唤醒（`paintNoise`），提升欧漫纸本手作质感 |
| `style.css` & `index.html` | 修改 | 适配通用房间视点导航胶囊、`nihao` 图文混排与拆解/测评详情样式、目录台分类筛选与分页器样式、桌面三视口（含 `1280×800`）版心精修 |
| `spaces-map.js` | 修改 | 修正平面图中 Garden 区块遗留的水池 SVG 线稿，同步为干式庭院、双展碑与卫星展桌建筑线稿 |
| `scripts/build_v28_avatar_assets.py` | 新增 | 基于用户提供的两张本人照片特征生成并处理三视角核查图、`assets/avatar/host-welcome-v28-sheet.png`（1536×1536 透明 9 帧）与 About 肖像主画幅 `assets/rooms-v28/about-portrait-hero.png` |
| `scripts/build_v28_work_and_about.py` | 新增 | Blender 5.2 构建并 Cycles 烘焙重塑后的 Work 项目案例室（`work-v28-master.blend`）与升级后的 About 个人品牌展厅（`about-v28-master.blend`） |
| `scripts/optimize_v28_assets.py` | 新增 | 无损压缩 `scenes/lab/direct.glb` 内嵌大体积贴图（目标从 6.9MB 降至 ≤2.0MB），保持画质无肉眼损失 |
| `scripts/render_cutaways.py` | 修改/运行 | 重新渲染五房间最新局部三维剖面图 `assets/spaces/cutaway-*.png` |
| `scripts/qa_v28_full.py` | 新增 | 桌面三视口（`1920×1080` / `1440×900` / `1280×800`）Chrome + Edge 自动化交互测试、截图、关键路径 MP4 录屏与性能采集脚本 |
| `docs/design-v28/*` & `docs/qa-v28-report.md` | 新增 | 2.8 设计变更记录、实施完成清单、资产清单与正式 QA 验收报告 |

---

## 分阶段执行任务清单

### Stage 0 · 2.7 未提交成果安全归档与 2.8 分支隔离

#### Task 0：锁定 2.7 基线并创建 `feat/spatial-experience-2.8`
- **操作文件**：当前工作区已修改的 24 个文件及 2.7 新增资产/文档；新建 `docs/design-v28/implementation-plan-v28.md`
- **执行步骤**：
  - [ ] **Step 1**：运行 `node --check` 校验 `app.js`、`content.js`、`explore.js`、`interaction.js`、`spaces-map.js`、`demos.js` 零语法错误，确认本地预览 `http://127.0.0.1:8776/` 正常响应 HTTP 200（若未启动则启动后台静态预览服务）。
  - [ ] **Step 2**：检查 `git status`，确保 `.gitignore` 保持忽略 `qa/` 大体积截图视频目录，将当前工作区全部 2.7 正式代码、烘焙场景、脚本与 `docs/design-v27/`、`docs/qa-v27-report.md` 在 `feat/spatial-experience-2.7` 分支完成一次完整本地原子提交，建立可安全回溯的 2.7 锚点。
  - [ ] **Step 3**：基于该提交切出新分支 `git checkout -b feat/spatial-experience-2.8`，并将本计划归档保存至 `docs/design-v28/implementation-plan-v28.md`。

---

### Stage 1 · 数据引擎与统一阅读器全面兼容 `nihao` 内容体系

#### Task 1：升级 `content.js` 数据模型与自动文字封面生成器
- **操作文件**：`content.js`
- **核心接口契约**：
  - `STORE.resolveCover(item)`：有 `cover` 图片路径时直接返回；`cover: ""` 留空时，基于 `item.coverText || item.title.slice(0, 8)` 自动生成统一暖石底×古铜细框×衬线/黑体排版的 SVG/Canvas DataURL 文字封面，确保卡片、阅读器、Shared Element 与 3D 动态贴图零破图。
  - `STORE.isPendingText(val)`：识别空值或以 `待写` / `待填写` 开头的草稿字段，前端自动隐藏具体占位字并在卡片展示「撰写中」状态。
  - `STORE.getFilteredNotes(filterType)`：支持 `'全部' | '拆解' | '测评'` 过滤，并按 `period` 或 `date`（兼容 `YYYY.MM.DD` 与 `YYYY-MM` 格式）自动从新到旧排序。
- **执行步骤**：
  - [ ] **Step 1**：在 `content.js` 中补齐对 `nihao` 字段体系的原生命名映射与兼容解析器：
    - 文章支持 `window.ARTICLES[id]`（HTML 模板字符串）与 `window.RIZET_ARTICLES[id]`（结构化块数组）双数据源自动识别；
    - 产品笔记支持 `noteKind`（`拆解` / `测评`）、`period`（使用时间）、`link`（产品官网外链）、`question`（「我想回答」切入点）、拆解三字段（`problem` / `highlight` / `improve`）、测评字段（`verdict` / `feeling` / `rating` / `image` / `tags`）及底部空行分段的 `body` 全文，并将现有 3 篇产品笔记平滑升级为该标准结构以作示范；
    - 实验项支持 `wip`（进行中空心圆点 / 已完成实心圆点）、`link`（站内 `demos/...` 或外部 `https://` URL）、`repo`（`GitHub 仓库 ↗`）、`points: [{ k, v }]`（思路/原理/边界键值说明）及 `art: 'film' | 'dots'` 无图动态占位；
    - About 支持多段个人自述 `paragraphs`、领域 `tags`、支持自然语言时间标签（如 `"现在"`、`"2025–2026"`）与 `placeholder` 空心圆点占位的 `timeline` 成长记录，以及联系信条 `headline`。
  - [ ] **Step 2**：为 `Actape`、`Snug for Windows`、`商业内容与产品协作的 AI 工作流方法论` 补齐 `gardenHighlights`（面向 Garden 主展场的精炼产品亮点、核心判断与界面快览）与完整 10 维深度案例结构（面向 Work 案例室的背景、业务问题、产品方案、技术架构与协作、本人职责贡献、可验证产品结果），确保两处共享唯一真实数据源但阅读重心清晰区分。

#### Task 2：升级统一阅读器、分类分页目录台与增强型 Demo 浮层
- **操作文件**：`app.js`、`style.css`、`index.html`
- **执行步骤**：
  - [ ] **Step 1**：升级 `app.js` 中的文章正文渲染器：当加载到 `window.ARTICLES[id]` HTML 字符串时，执行白名单安全净化后按 D2 编辑出版物排版渲染 `<h2>`、`<h3>`、`<p>`、`<strong>`、`<blockquote>`、`<hr>` 与 `<img loading="lazy">`，并为文内配图提供点击原图放大预览灯箱。
  - [ ] **Step 2**：升级产品笔记阅读视图与项目案例视图：
    - 产品笔记渲染顶部类型/时间胶囊、「我想回答」引言框、拆解/测评差异化定义列表、底部「全文」分段区及 `官网 ↗` 外链；
    - 项目案例根据打开来源（`entryContext === 'courtyard'` vs `'work'`）自动切换精炼展签视图（底部附「展开完整工程与业务档案 →」一键展开）与完整深度案例视图。
  - [ ] **Step 3**：将 `openRoomDrawer(roomId)` 升级为支持无限扩容的**空间全量目录台（Catalogue Hub）**：
    - `Notes` 目录台新增 `全部 | 深度文章 | 产品拆解 | 体验测评` 筛选栏（带实时计数角标）、按日期自动倒序与分页器（每页 6 项）；
    - `Lab` 目录台支持渲染任意数量（`3 + N`）的实验卡片，前 3 项提供「推镜查看实验台」与「立即体验 Demo →」，扩展项提供动态占位/封面、`points` 要点、GitHub 仓库链接与一键浮层试玩。
  - [ ] **Step 4**：升级 `openDemoExperience()`：兼容站内路径与外部 `https://` 链接（正确处理已有 `?` 查询串），加入加载过渡指示与「新窗口打开 ↗」显式入口；关闭浮层时重置 `iframe.src = 'about:blank'` 彻底释放内存。

---

### Stage 2 · 本人新造型欧漫人物重制、ITom 式长廊迎宾与 About 展厅升级

#### Task 3：基于两张本人参考照生成欧漫新造型人物与品牌肖像资产
- **操作文件**：新建 `scripts/build_v28_avatar_assets.py`；输出 `assets/avatar/host-welcome-v28-sheet.png`、`assets/rooms-v28/about-portrait-hero.png`、`assets/rooms-v28/about-story-plate.png`、`assets/rooms-v28/about-capability-plate.png`
- **人物造型刚性规范**（严格对齐上传的两张本人照片）：
  - **发型与面部**：黑色自然蓬松微卷短发（带自然分缝层次），参考本人脸型、浓眉、杏仁眼、挺直鼻梁与利落下颌线，**不戴眼镜**，温和自信神态；
  - **穿搭与配色**：**黑色中长款大衣 + 白色内搭 + 标志性宝蓝色流苏长围巾** + 深色修身长裤与皮鞋（剔除照片中的雨伞与夜景雪花，统一融入欧漫 Ligne Claire 建筑插画光影，宝蓝色适度沉稳化以契合暖象牙空间）。
- **执行步骤**：
  - [ ] **Step 1**：结合 `image-generator` 子代理与两张参考照片（先将参考图复制至会话 `scratch` 供比对核验），生成欧漫建筑插画风格的新造型全身设定母版与半身品牌肖像原画，人工肉眼比对确认五官、发型、无眼镜、黑大衣、白内搭、宝蓝流苏围巾 100% 达标。
  - [ ] **Step 2**：编写并运行 `scripts/build_v28_avatar_assets.py`：
    - 执行高精度边缘去背（严格保护白色内搭与眼白，消除一切白边杂线），合成 `1536×1536` 透明 `3×3` 共 9 帧动作精灵表 `assets/avatar/host-welcome-v28-sheet.png`（站立 → 注意 → 抬手迎客 → 温和挥手序列 → 自然待机呼吸 → 礼貌侧身向右让道，9 帧脚底像素锁死同一基线）；
    - 合成 About 展厅正中主画幅 `assets/rooms-v28/about-portrait-hero.png`（新造型半身肖像主导 + `Rizet Ngan` / `AI Product Manager` / `AI 产品实践 · 产品判断 · 原型实验` 编辑式版面），以及左侧「商业现场与成长脉络」视觉导引板、右侧「核心能力与代表项目」索引板（版面疏朗有建筑出版物美感，不堆砌密集简历小字）。

#### Task 4：实现 ITom 式长廊无背板悬浮迎宾与可逆视差礼让
- **操作文件**：`app.js`
- **执行步骤**：
  - [ ] **Step 1**：**移除 2.7 挡住长廊灭点的不透明实心白底立牌**，重构为无遮挡的**空间悬浮立体排版组（Spatial Brand Typography）**：在长廊迎宾位左侧高透明 Canvas/Mesh 分层呈现衬线大字 `Rizet Ngan`、`AI PRODUCT MANAGER` 与 `AI 产品实践 · 产品判断 · 原型实验`，让背后的 30m 拱廊木梁与阳光洞石地面从字间完整透出。
  - [ ] **Step 2**：**校准长廊入口落点与迎宾前庭错位**：将首次进入长廊的起点前移至 `z = +1.10`，迎宾组合置于 `z = -1.85`（位于第一扇门 `Lab z=-4.0` 之前 `2.15m` 处，并自动隐藏 `seg.index === -1` 在 `z=+2.0` 的后方循环门洞避免穿帮），彻底消除迎宾组与 `Lab` 门同排抢戏的问题。
  - [ ] **Step 3**：**实现 ITom 式基于空间距离的可逆视差开合（Split & Dodge）**：
    - 当访客向下滚动靠近迎宾位（距离从 `3.0m → 0m`）时，左侧三层品牌字标以不同速率向左侧轻盈视差散开并柔和淡隐，右侧新造型人物完成挥手后平滑向右侧移侧身让出中央步道，走过后自然衔接前方 `Lab` 门自动注视；
    - 取消“滚过一次即永久销毁”的生硬逻辑：只要访客在起点第 0 段（`z ∈ [-2.8, +2.0]`）往回退回入口，人物与悬浮字标平滑归位；在 `z = -30, -60...` 的后续无限循环段严格隐藏不重复。

---

### Stage 3 · Work 空间美术重塑、四内室多视点推镜导览与画纸笔触交互

#### Task 5：重塑 Work 项目案例室 3D 美术并更新 About 展厅烘焙资产
- **操作文件**：新建 `scripts/build_v28_work_and_about.py`；输出 `scenes/work/work-v28-master.blend` 及 `scenes/work/{architecture,furniture,direct,roof}.glb/*.jpg`、`scenes/about/about-v28-master.blend` 及 `scenes/about/*.glb/*.jpg`
- **执行步骤**：
  - [ ] **Step 1**：编写并运行 Blender 5.2 构建脚本升级 **Work 项目案例室**（保存为独立新母版 `work-v28-master.blend`，零覆盖 v24 母版）：
    - 保持房间外墙尺寸与圆拱门洞绝对不变；告别原有四面纯白单薄感，升级为**暖灰洞石建筑墙面 + 烟熏胡桃木天花横梁与踢脚收口 + 哑光古铜展陈导轨**；
    - 西墙打造三座有厚度与阴影层次的**项目档案独立展示面**（分别对应 `Actape`、`Snug for Windows`、`AI 工作流方法论` 高精度编辑展板），空间中央偏南升级为胡桃木×暖石**案例过程与系统架构台**（摆放摊开的架构手稿册与模块体块，注册为全量项目目录交互热点），使用 Cycles OptiX 烘焙自然天光光影。
  - [ ] **Step 2**：同步通过 Blender 5.2 更新 **About 个人品牌展厅**（保存为 `about-v28-master.blend`）：保留温暖鲜明的陶土红主墙与木梁斜阳，将中央主画框替换为大幅新造型欧漫品牌肖像画 `about-portrait-hero.png`，两侧更新为精炼经历与能力索引板，下方胡桃木边柜精修哑光古铜联系铭牌与手工信函热区。
  - [ ] **Step 3**：在 `app.js` 的 `loadBakedRoom('notes')` 中升级 `Book__*` 封面动态挂载机制（优先读取 `content.js` 中 Notes 前 6 项精选内容的封面或自动文字封面，无需重烘模型即可随时换书），并将中央圆桌摊开刊物绑定为 `notes-catalogue-desk` 热区（点击直接打开带分类筛选分页的阅览总目录）。

#### Task 6：全站五房间统一多视点空间导览（Guided Stops）、Lab 直开 Demo 与笔触晕染唤醒
- **操作文件**：`app.js`、`interaction.js`、`spaces-map.js`、`index.html`、`style.css`、`scripts/render_cutaways.py`
- **核心视点配置（`ROOM_GUIDED_STOPS`）**：
  - `lab`（4 视点）：`01 工坊总览` → `02 引导阅读实验台` → `03 表达练习镜台` → `04 边界沙盒与手稿墙`；
  - `work`（4 视点）：`01 案例室总览` → `02 Actape 档案面` → `03 Snug 档案面` → `04 AI 工作流与架构台`；
  - `courtyard`（4 视点）：原封不动保留 2.7 已验证的 4 个策展视点与 360° 自由环视；
  - `notes`（3 视点）：`01 阅览室总览` → `02 出版物档案墙近景` → `03 中央阅览桌精读位`；
  - `about`（3 视点）：`01 品牌展厅总览` → `02 个人肖像与经历主墙` → `03 边柜联系信函特写`。
- **执行步骤**：
  - [ ] **Step 1**：将原有的庭院专属视点切换逻辑泛化为支持全部五个房间的通用 `ROOM_GUIDED_STOPS` 控制器：进入任一房间后右侧显示精致视点导航条（含中文短标题提示），支持点击胶囊或滚动滚轮平滑推进镜头（首尾边界继续滚动平滑退回长廊），且房间内同样支持按住左键舒适环视观察。
  - [ ] **Step 2**：**Lab 交互链路提速**：在 Lab 房间内，点击总览索引自动推镜至对应实验设备；当点击实验设备屏幕（`guided-reading` / `expression-mirror` / `workflow-sandbox`）时**直接启动页内可玩 Demo 浮层**（L2 悬停轻卡片同时提供「立即体验 Demo →」主按钮与「查看研究手稿」次按钮；点击桌面摊开草图本或墙面副手稿则打开实验研究记录阅读器）。
  - [ ] **Step 3**：在 `interaction.js` 的 `createSketchRevealMaterial` 片元着色器中加入 2D 笔触噪声掩码（`paintNoise`），使鼠标悬停展品时在 280ms 内呈现柔和的画纸水彩晕染全彩唤醒与古铜微高光。
  - [ ] **Step 4**：修正 `spaces-map.js` 中 Garden 平面图的旧水池元素，改为干式庭院步道、北主展墙、东翼双展碑与 Archive 展桌建筑制图线稿；运行 `scripts/render_cutaways.py` 重新生成 5 张与 2.8 实景完全一致的 `assets/spaces/cutaway-*.png` 局部三维剖面图。

---

### Stage 4 · 动效统一、精准性能瘦身与桌面三视口全量验收交付

#### Task 7：相机阻尼软移交、内室可见性裁剪与 `lab/direct.glb` 体积优化
- **操作文件**：新建 `scripts/optimize_v28_assets.py`；修改 `scenes/lab/direct.glb`、`app.js`
- **执行步骤**：
  - [ ] **Step 1**：运行 `scripts/optimize_v28_assets.py`，在不改动网格拓扑与物件命名的前提下，将 `scenes/lab/direct.glb` 内嵌的超规格贴图无损重编码优化，把文件体积从 **6.9 MB** 压缩至 **≤ 2.0 MB**，加快首屏冷启动。
  - [ ] **Step 2**：在 `app.js` 实现**不破坏首屏 Overview 全景的房间级渲染裁剪（Room Visibility Culling）**：
    - `mode === 'overview'` 时保持全部 5 个房间内部陈设 100% 可见，保障剖切式建筑全景完整性；
    - 当相机进入某一封闭内室（`Lab` / `Work` / `Notes` / `About`）且穿门转场完成后，自动将当前循环段内其余非相邻内室的高面数 `direct` 装饰组设为 `visible = false`，退出房间瞬间恢复 `visible = true`（零显存销毁重建、零闪烁，大幅降低内室 GPU 绘制调用）。
  - [ ] **Step 3**：统一全站镜头动效曲线与控制权阻尼移交（引入退房、退出门口预览、关闭阅读器时的 ~0.4s 角度平滑融合期，消除切换瞬间的微小视角硬跳）。

#### Task 8：桌面三视口（Chrome + Edge）真实浏览器验收、报告生成与本地原子提交
- **操作文件**：新建 `scripts/qa_v28_full.py`、`docs/design-v28/changelog-v28.md`、`docs/qa-v28-report.md`
- **执行步骤**：
  - [ ] **Step 1**：编写并运行 `scripts/qa_v28_full.py`，在 **Chrome** 的三个目标桌面视口（**`1920×1080`** 大屏桌面、**`1440×900`** 常规笔记本、**`1280×800`** 紧凑桌面窗口）及 **Edge** 浏览器下执行端到端真实渲染与交互测试，逐张肉眼审片：
    - 核验六个空间（Overview / Corridor / Lab / Work / Garden / Notes / About）整体欧漫建筑美术统一性与光影品质；
    - 核验长廊新人物迎宾（造型特征、无背板悬浮字标、视差散开与侧身让路、可逆归位）与 About 品牌肖像主视觉；
    - 核验五扇门自动注视、贴门预览、穿门进出、Explore 360°、五房间多视点导览、Lab 一键玩 Demo、Work 深度案例 vs Garden 精炼展签、`nihao` 多图 HTML 长文与无封面文字封面及拆解/测评筛选分页、双向 Shared Element 零误差返回、Spaces 地图最新剖面图；
    - 采集冷启动时间、常规与跨室连续探索帧率（目标稳态 `60 FPS`）、JS 堆内存曲线，确认全程 **`Console Error = 0`**、**`Runtime Exception = 0`**；
    - 录制串联核心体验流程的高清 H.264 MP4 实机演示视频保存至 `qa/v28/`。
  - [ ] **Step 2**：如审片中发现任何文字挤压（特别是 `1280×800` 紧凑窗口下）、曝光偏差、对齐微瑕或动效生硬处，立即在代码/材质层闭环修缮并复拍确认。
  - [ ] **Step 3**：编写正式交付文档 `docs/design-v28/changelog-v28.md`（设计变更记录、修改文件与资产清单）与 `docs/qa-v28-report.md`（完整实测数据、三视口与五房间验收结论，明确区分已完成、已验证与边界说明；保持 `.gitignore` 忽略海量原始 `qa/` 媒体，在 `docs/design-v28/` 附量化结果摘要）。
  - [ ] **Step 4**：二次核查 `master` 及历史分支、历史 `.blend` 母版零改动后，在 `feat/spatial-experience-2.8` 分支完成干净的本地原子提交，向用户交付预览地址、五房间与三视口实拍图、录屏及完整验收报告。
