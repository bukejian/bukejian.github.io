# Rizet Ngan · Spatial Experience 2.8 变更说明与资产清单

- **基线分支**：`feat/spatial-experience-2.7`（归档提交 `0ec9458`）
- **交付分支**：`feat/spatial-experience-2.8`
- **本地预览**：`http://127.0.0.1:8776/`
- **适用终端**：桌面网页端（Chrome `1920×1080` / `1440×900` / `1280×800` 及 Microsoft Edge `1440×900`）

---

## 一、核心升级概览

### 1. 个人品牌形象与双场域迎宾升级
- **统一新造型欧漫资产**：以本人真实照片为参考（黑色自然蓬松短发、不戴眼镜、黑色中长款大衣、白色内搭、宝蓝色流苏长围巾），采用欧漫清晰线条（Ligne Claire）风格绘制并合成全新 9 帧全身迎宾序列图（`assets/avatar/host-welcome-v28-sheet.png`）与 About 展厅主角半身肖像版画（`assets/rooms-v28/about-portrait-hero.png`）。
- **长廊前庭无背板空间悬浮迎宾**：吸收 `ITomPoland/portfolio-itom` 设计思路，去除生硬实体白板，改为三层空间悬浮建筑字标（`Rizet Ngan` / `AI PRODUCT MANAGER` / `AI 产品实践 · 产品判断 · 原型实验`）搭配暖象牙柔光描边；人物前移至 `z = -1.68`（与第一扇门 Lab `z = -4.0` 拉开 `2.32m` 纵深），设立前庭迎宾保护区防止提前向 Lab 偏转；实现可逆的双向视差礼让（访问者靠近时人物右退伸手示意、字标向左侧散开消隐，退回前庭自动复原），30m 循环后绝不重复出现。
- **About 个人品牌展厅主角升级**：保留陶土红矿物质主墙、斜阳天窗、橄榄叶影与细腿镂空胡桃木边柜，将中央本人肖像主画幅放大为 `1.16m × 1.52m` 双层胡桃木×古铜画框，两侧配以疏朗留白的成长脉络板（`about-story-plate.png`）与核心能力板（`about-capability-plate.png`），独立保存 `scenes/about/about-v28-master.blend` 并重新烘焙。

### 2. Work 档案室建筑美术重塑与阅读器双入口详略区分
- **Work 2.8 空间美术重塑**：解决 2.4 版本偏白单薄问题，西主墙升级为暖灰建筑洞石 + 烟熏胡桃木矮护墙与古铜压顶线脚 + 四根分格立柱 + 连续哑光古铜展陈轨道与黑炭轨道射灯；天花增加三道胡桃木顶梁与全站建筑语汇统一；三联展面更换为高对比深炭眉带项目案例展板（`work-v28-actape.png` / `work-v28-snug.png` / `work-v28-workflow.png`）；中央低矮过程长桌补齐品牌五色建筑小样与比例尺；独立保存 `scenes/work/work-v28-master.blend` 并重烘。
- **Work vs Garden 阅读器入口侧重**：保持单一 Canonical 正文源不重复维护；从 **Garden** 点击核心产品默认呈现精炼的「核心判断 + 三大设计支柱 + 真实进展」，附一键按钮展开完整案例；从 **Work** 点击默认直接展开完整 10 维工程与业务深度档案。

### 3. 全站五房间多视点导览与 Lab 直开可玩 Demo
- **五房间通用导览视点（共 18 个视点）**：将原 Garden 专属右侧刻度导览泛化至全部五个房间，支持滚轮切换、点击右侧带中文浮标的圆点切换及按住左键环视：
  - `Lab`（4 视点）：工坊总览 / 实验 01 锚点式引导阅读 / 实验 02 表达练习镜 / 实验 03 人机边界沙盒
  - `Work`（4 视点）：案例室总览 / Actape 深度档案 / Snug 深度档案 / AI 工作流交付框架
  - `Garden`（4 视点）：完整保留 2.7 已确认的 4 视点与滚轮退出规则 A
  - `Notes`（3 视点）：阅览室总览 / 精选杂志档案墙 / 中央阅览目录桌
  - `About`（3 视点）：品牌展厅总览 / 肖像与经历主墙 / 边柜联系信函
- **Lab 交互提效**：点击实验设备屏幕一次直达页内可玩 Demo（附加载过渡与新窗口打开），悬停 L2 轻卡提供次级「研究手稿」按钮直达阅读器。

### 4. `nihao` 内容结构 100% 原生兼容（无需后台编辑器）
- **富文本 HTML 多图长文与图片灯箱**：阅读器自动加载 `window.ARTICLES` HTML 与既有 `window.RIZET_ARTICLES` 数组两种格式，内置白名单 HTML 安全净化；点击长文与笔记中任意图片弹出全屏放大灯箱（支持 `Esc` 或点击背景关闭）。
- **无封面自动生成编辑式文字封面**：当文章或笔记 `cover: ""` 为空时，由 `STORE.generateEditorialTextCover` 自动按 `coverText` 生成暖象牙红陶金线 SVG 封面，并在 Notes 书架 `Book__*` 支持动态刷新。
- **产品笔记「拆解 / 测评」双模板与草稿保护**：原生支持「我想回答」、拆解三问（解决什么问题 / 体验亮点 / 我会怎么改）、测评双栏（一句话评价 / 使用感受 / 评分）、底部「全文」分段及「官网 ↗」外链；包含 `待写` 的字段自动隐藏并在全草稿态展示友好「撰写中」提示。
- **无限扩容目录台**：Notes 目录台支持 `全部 / 文章 / 拆解 / 测评` 分类筛选、按日期自动倒序与分页；Lab 目录台支持 `3 + N` 动态扩容（兼容 `wip` 脉冲圆点、`points` 键值要点、艺术占位与站内/外部 `https://` 链接）；About 阅读器支持多段自述、专业标签胶囊与自由日期时间轴。

### 5. 视觉动效、地图同步与性能瘦身
- **笔触水彩晕染材质**：升级 `interaction.js` 中 `createSketchRevealMaterial` 片元着色器，融合 2D 笔触噪声掩码实现纸感晕染过渡。
- **建筑地图同步**：修正 `spaces-map.js` 中 Garden SVG 平面图旧水池为干式庭院、展墙与 Archive 卫星桌线稿，并重拍 5 张最新三维无屋顶剖面图（`assets/spaces/cutaway-*.png`）。
- **GLB 资产瘦身 76.0% + 房间级动态可见性裁剪**：保留全部网格/节点/UV 与高清展板锐度，将 10 个核心 GLB 总体积由 `25.96 MB` 压至 `6.24 MB`（其中 `scenes/lab/direct.glb` 由 `6.76 MB` 降至 `1.32 MB`）；进入单间封闭内室且转场结束后自动隐藏其余非当前内室的高面数 `direct` 装饰组，Overview 仍保持 5 室全可见。

---

## 二、修改与新增文件清单

### 核心前端代码
- `content.js`：个人品牌扩展、`nihao` 数据字段兼容、自动文字封面生成器、`registerContent` 动态扩容、分类排序工具与热区绑定。
- `app.js`：前庭无背板悬浮迎宾与 Split & Dodge 视差礼让、内室动态可见性裁剪、全站五房间 18 视点导览、Lab 直开 Demo、Notes/Lab 扩容筛选分页目录台、Work/Garden 双入口阅读器详略区分、HTML 富文本渲染与图片灯箱、Notes 书封动态覆盖与状态观测接口。
- `interaction.js`：笔触噪声晕染着色器升级。
- `spaces-map.js`：Garden 干式庭院 SVG 平面图同步。
- `index.html`：泛化五房间刻度导航、L2 次级按钮、Demo 加载态、图片灯箱结构。
- `style.css`：2.8 全套增量视觉样式及 `1280×800` 紧凑桌面适配。

### 2D / 3D 生产与验收脚本
- `scripts/build_v28_avatar_assets.py`：本人新造型 9 帧精灵表、About 三联展板与 Work 三联深度案例展板生成脚本。
- `scripts/build_v28_work_and_about.py`：Work 2.8 与 About 2.8 Blender Cycles OptiX 独立建制与烘焙流水线。
- `scripts/optimize_v28_assets.py`：GLB 内嵌纹理分级无损/轻损重组瘦身脚本。
- `scripts/render_cutaways.py`：端口更新为 `8776`，刷新 5 张最新三维局部剖面图。
- `scripts/qa_v28_full.py`：桌面三视口（Chrome 1920/1440/1280）+ Edge 自动化验收、性能采样与 H.264 录屏脚本。

### 新增与更新资产
- `assets/avatar/host-welcome-v28-sheet.png`
- `assets/rooms-v28/about-portrait-hero.png`、`about-story-plate.png`、`about-capability-plate.png`
- `assets/rooms-v28/work-v28-actape.png`、`work-v28-snug.png`、`work-v28-workflow.png`
- `scenes/work/work-v28-master.blend`、`work-v28-offline.png` 及烘焙后的 `architecture/furniture/roof/direct.glb` + `*.jpg` + `manifest.json`
- `scenes/about/about-v28-master.blend`、`about-v28-offline.png` 及烘焙后的 `architecture/furniture/roof/direct.glb` + `*.jpg` + `manifest.json`
- 优化瘦身后的 `scenes/lab/direct.glb`、`scenes/courtyard/direct.glb`、`scenes/corridor/foliage.glb`、`scenes/doors/door_*.glb`
- 刷新后的 `assets/spaces/cutaway-{lab,work,courtyard,notes,about}.png`

---

## 三、历史成果保护确认
- `master` 与 `feat/spatial-experience-2.7` 分支零改写、零合并、零推送。
- 全部历史 Blender 母版（`*-v24-master.blend`、`*-v25-master.blend`、`*-v27-master.blend`）完整保留、零覆写。
- 既有长廊 30m 无限循环、Explore 默认 360° 自由漫游、五扇门 ITom 七步贴门交互、Garden 2.7 九件展品四视点及双向 Shared Element FLIP 全部回归通过。
