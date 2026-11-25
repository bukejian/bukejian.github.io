# Phase 0 审计报告、参考映射表与实施计划（Spatial Experience 2.2）

- **项目路径**：`E:\个人网站\rizet-house`
- **基准与分支**：
  - `master` 稳定基准：`ab8d70a`（只读不动）
  - `feat/spatial-experience-2.1` 完成提交：`225dfcb`（只读不动）
  - `feat/spatial-experience-2.2` 当前开发分支：基于 `225dfcb` 创建
  - 旧项目只读对照：`E:\个人网站\rizet-h6-c2`（`2b7d514`，只读不动）
- **2.1 浏览器基准截图**：`qa/v21-r2/01~16.png`（16 张桌面 `1440×900` 与移动端 `390×844` 全量实机基准已存档）
- **参考站点截屏存档**：`qa/v22-phase0-refs/01~04.png`

---

## 一、Git、代码与三维资产审计

### 1.1 五房间三维实体完整性核查
经解析 `scenes/{corridor,doors,lab,work,courtyard,notes,about}/manifest.json` 及各房间 `direct.glb` 节点，**全部五个独立房间与中央长廊均存在真实 Blender 5.2 Cycles OptiX 2K 烘焙三维实体模型，且屋顶 `roof.glb` 均已独立分离，无需重建建筑模型**：

| 空间 | 真实坐标 (`z` / `side`) | 已有真实模型与可交互节点 | 2.2 精选三维热点规划（2–4 个/室） |
| --- | --- | --- | --- |
| `01 / LAB` 实验工坊 | `z = -4`, `side = -1` | `SCREEN__actape`（主显示器）、`SCREEN__snug`（手机支架）、`WallArchMain`（墙面研究草图）、`OpenSketchbookA/B`（桌面手稿）、胡桃木工作台 | 3 热点：① 主显示器（AI 原型与在线 Demo）② 手机/平板（移动交互实验）③ 墙面草图与桌面手稿（假设、验证与复盘）+ 工作台 **Auto Mount** 跃桌探索 |
| `02 / WORK` 产品实践 | `z = -10`, `side = -1` | `Exhibit__actape`（Actape 展框）、`Exhibit__snug`（Snug 展框） | 3 热点：① Actape 墙面展框（桌面自动化完整案例）② Snug 墙面展框（应用空间工具完整案例）③ 室内编辑式产品实践台座（AI 工作流产品架构、团队协作与业务交付实践）+ 展框前 **Wall Lift** 轻盈悬升近赏 |
| `03 / GARDEN` 思考庭院 | `z = -16`, `side = +1` | 镜面水池、石桌、石凳、陶罐橄榄树、薰衣草 | 3 热点（温润编辑式实体纸页/卡片置于石桌与石凳）：① `Observations`（AI 行业与体验观察）② `Questions`（正在追问的开放问题）③ `Perspectives`（产品判断） |
| `04 / NOTES` AI 与产品笔记 | `z = -22`, `side = -1` | `Exhibit__notes`（阅读桌展屏）、`NotesShelfCardA/B`（书架卡片）、藏书墙 | 3 热点：① 阅读桌展屏（`Essays` 深度观点文章）② 书架笔记卡片（`Product Notes` 产品拆解与体验测评）③ 研究资料书架区（`Research` 系统研究记录） |
| `05 / ABOUT` 关于我 | `z = -28`, `side = -1` | `Exhibit__about`（墙面个人档案展板）、实木长凳、陶罐橄榄与石膏台座 | 3 热点：① 墙面个人档案展板（成长档案与联系方式）② 实木长凳书册与收藏物（产品判断如何形成与商业实践影响）③ 窗侧留影画框/立牌（我是谁、为何做 AI 产品与未来方向） |

### 1.2 现有 2.1 架构与历史功能审计
- **相机与控制现状（2.1 `app.js`）**：2.1 使用单一变量 `mode`（`overview | guided | room | free | reading`）与单一 `transition` 对象，但 Guided 长廊观察仍需按住鼠标左键拖动（2.2 需升级为**移动鼠标即可平滑阻尼自由观察、滚轮自动平滑回正并缓存滚轮输入**），且 2.1 缺少真正的 **Explore 第三人称房间有限制自由漫游**（角色模型、动画、WASD 加减速惯性、相机真实距离拉近拉远与防穿墙碰撞、Auto Mount 跃桌与 Wall Lift 悬升）。
- **历史可继承机制（来自只读参考 `E:\个人网站\rizet-h5`）**：确认历史上包含精雕低多边形第三人称角色模型（深松绿外套 + 暖象牙色头颈 + 陶土色领饰 + 柔和落地影，带 `idle / walk / mount / float / land` 动画）、`Auto Mount`（Lab 工作台边缘自动弧线跃上与落回）、`Wall Lift`（Work 墙面展框前悬升预览），以及真实背景与外链（省广集团、广东新华集团、希扬集团；GitHub `https://github.com/rizetngan`、`Actape`、`snug-for-windows`）。2.2 将以“**Explore / 自由探索**”统一命名（彻底移除 `Mini / Mini Explore / Mini Mode`）重构并无缝融入统一相机状态机。
- **美术基准核查**：本地已存档对照图 `qa/ref-corridor-a.jpg`、`qa/ref-corridor-b.jpg`、`qa/ref-doors.jpg`、`qa/ref-lab.jpg` 及对话内用户提供的 5 张高保真视觉标准图，严格作为 Phase 1–4 视觉验收基准。

---

## 二、四大参考项目与字体官方研究映射表

### 2.1 源码与站点深度研究结果

| 参考项目 | 实测仓库 / 许可 | 核心目录与必读源码核查结论 | 2.2 可借鉴交互与技术思想 | 严格不可复用清单 | 2.2 对应改造模块 |
| --- | --- | --- | --- | --- | --- |
| **Jesse Zhou** | `enderh3art/Ramen-Shop` (`main`, 196 files) / **`UNLICENSED`** | 精读 `src/Experience/Camera.js`、`Controller.js`、`RayCaster.js`、`Experience.js`、`PreLoader.js`。站点本机网络直连 `ERR_CONNECTION_CLOSED`，已通过完整源码深入分析。 | ① 每个空间视角独立配置方位角/俯仰角/距离限幅（`camAngle.*`）；② 转场前立即锁输入（`buttonsLocked`），运镜结束后再按目标状态解锁；③ 建筑全景到局部热点的连续镜头推进节奏。 | **严禁复制任何代码、着色器、模型、贴图与音效**；不采用赛博暗色调与拉面馆主题。 | Phase 1 首页全景环绕与长引线直达；Phase 2 状态机锁定与转场保护。 |
| **ITom Portfolio** | `ITomPoland/portfolio-itom` (`main`, 560 files) / **MIT** | 实机访问 `itomdev.com`；精读 `.agent/PROJECT.md`、`src/hooks/useInfiniteCamera.js`、`SegmentDoors.jsx`、`Experience.jsx`、`SceneContext.jsx`、`RoomWarmup.jsx`、`PerformanceContext.jsx`、`texturePreloadList.js`。 | ① **软恢复与控制权移交**（`setCameraOverride` 在交权时同步真实相机位姿并以 `blendInFrames` 混合旋转，彻底消除回切跳变）；② **双阈值实体门防抖**（`openDistance` 与 `closeDistance` 分离，进房 X 偏移自动收门）；③ **Shader 预编译与房间预热**（启动阶段 `renderer.compile(scene, camera)` 避免首次进房掉帧）；④ **性能分级**（`HIGH / MEDIUM / LOW` 动态调节 `dpr` 与后处理）；⑤ Canvas 与 2D DOM 严格分层。 | **禁止复用黑白铅笔手绘视觉风格、纸张撕裂动效及任何受版权保护的模型、纹理、图片、文案与音频**。 | Phase 2 统一相机状态机、实体门滞回、Guided 软回正；Phase 4 预热与设备分级性能策略。 |
| **Lusion** | `https://lusion.co/`（无开源仓库） | 实机访问观察其加载节奏、平滑阻尼、UI 与 3D 的呼吸感。 | ① 极克制的缓动阻尼曲线（`cubic-bezier(0.22, 1, 0.36, 1)` 与指数帧率无关阻尼）；② UI 信息进出场干净克制，高留白编辑秩序；③ 3D 空间与 2D 排版作为同一整体设计而非贴片。 | 不采用暗黑科技风、高饱和霓虹、重粒子或品牌工作室叙事。 | 全站动效曲线、首页编辑构图与六节点灵动岛呼吸感。 |
| **MelodyZ** | `ZouYue123321/nihao` (`main`, 98 files) / 无开源许可 | 实机访问 `melodyzpm.com` 并截屏 `04-melodyzpm.png`；精读 `README.md`、`assets/content.js`、`assets/app.js`、`assets/articles/*.js`、`demos/` 结构。 | ① **内容与结构彻底解耦**（单一 `content.js` 统管列表与字段，长文章按 `assets/articles/<id>.js` 独立拆文件按需加载，纯静态无 CORS 问题）；② **产品拆解与产品测评结构化字段分离**；③ **独立 `demos/<id>/index.html?embed=1` 页内大尺寸 iframe 浮层体验**（不刷新主页面、支持 `Esc` 退出与原位恢复、屏蔽外部滚轮）；④ Hash 路由直达（`#project/<id>` / `#article/<id>` / `#note/<id>` / `#demo/<id>`）。 | **禁止复用其品牌、个人文字、图片素材、人物插画与高饱和红 `#E5322D` 配色**；按任务书不移植 `?edit=1` 编辑器。 | Phase 3 内容模型重构、独立长文文件、独立阅读器、独立 iframe Demo 浮层与直达链接。 |

### 2.2 官方字体资源核查与自托管策略
- **Instrument Serif**（`Instrument/instrument-serif`，SIL OFL 1.1）：已自托管常规与斜体（`InstrumentSerif-Regular.ttf`、`InstrumentSerif-Italic.ttf`），仅用于 `rizet ngan.` 品牌字标、英文编辑标题、少量引用与装饰编号。
- **Instrument Sans**（`Instrument/instrument-sans`，SIL OFL 1.1）：官方仓库提供真正的多轴可变字体 `fonts/webfonts/InstrumentSans[wdth,wght].woff2`（`wght: 400–700`, `wdth: 75–100`）。现有 2.1 的 `InstrumentSans-Regular.ttf` 仅含常规单字重，2.2 Phase 1 将升级下载自托管官方可变字重 WOFF2，彻底消除浏览器伪粗与首屏字形跳动。
- **Noto Sans SC**（SIL OFL 1.1）：通过 Google Fonts `unicode-range` 分片（`font-display: swap`）结合优质系统中文无衬线回退栈（`PingFang SC / Hiragino Sans GB / Microsoft YaHei`）保证首屏零阻塞、正文行高 `1.75–1.85` 与中英文基线对齐。

---

## 三、与 2.1 架构兼容性分析及核心风险清单

| 风险点 | 影响 | 2.2 预防与缓解方案 |
| --- | --- | --- |
| **多相机控制权打架导致视角跳变** | Guided 鼠标观察、滚轮回正、穿门转场、Explore 第三人称、Object Focus 并存极易冲突 | 建立单一 `CameraStateMachine`，严格枚举 8 个状态（`Overview` / `GuidedCorridor` / `GuidedRoom` / `ExploreRoom` / `RoomTransition` / `ObjectFocus` / `ContentReader` / `DemoExperience`），每次切换走统一交权协议并强制校验单一拥有者。 |
| **Guided 鼠标自由观察干扰按钮点击与物件 Hover** | 在长廊/房间移动鼠标就转动视角时，若幅度过大或未排除 UI 区域会导致点不到门/导航 | 仅当指针在 Canvas 内部且未悬停灵动岛/顶栏/面板时生效；采用柔和低幅阻尼（水平约 ±26°、俯仰约 ±12°）；滚轮触发平滑回正并缓存回正期间的滚轮增量，连续滚轮不重复重置。 |
| **Explore 第三人称在窄房间内相机穿墙或卡家具** | 五个烘焙房间纵深约 `4.8m × 5.8m`，传统固定臂长第三人称相机极易穿出墙外 | 实现基于房间盒体与家具碰撞体的射线相机臂长收缩（real distance zoom `1.5m–3.4m` + 墙面碰撞前推，绝不用 FOV 伪缩放），角色与相机分别做碰撞校验；靠近房间实体门拱洞时触发受控穿门转场而非越界走失。 |
| **首页五个长引线标签在环绕时穿插重叠或穿过左侧标题** | 旋转建筑时右侧 5 个标签锚点投影可能挤作一团或跑进左侧 30% 品牌叙事区 | SVG 全屏 1px 暖灰引线层 + 实时 3D 锚点投影 + 安全边界约束（限制标签落在右侧建筑视窗 `x >= 32%`），采用垂直排序去重与防交叉槽位分配，背面遮挡时自动降透明度弱化；移动端切换为紧凑编号热点与底部空间速览。 |
| **长文章与 iframe Demo 影响三维交互与 `Esc` 层次** | 滚动长文或操作 iframe Demo 时若未隔离事件，会导致底层 3D 移动或一次 `Esc` 退错层 | 严格执行输入隔离与 4 层 `Esc` 优先级栈：`1. 完整阅读器 → 2. 物件信息面板 → 3. Demo 体验 → 4. 临时观察状态`；iframe Demo 内监听 `Escape` 并通过 `postMessage` 通知宿主层关闭。 |

---

## 四、2.1 功能回归基准清单（2.2 逐项保留不丢失）

1. 完整建筑模型（中央长廊 + 镜面水池 + 橄榄树/柏树/薰衣草 + 全景剖面台座无 Z-fighting）
2. 五个真实烘焙主题房间（Lab / Work / Garden / Notes / About）及其独立分离屋顶
3. 无限长廊 3 段动态回收池 + 4 段远景延伸（零边界穿帮）
4. 五扇精雕实体艺术门（82°–86° 双阈值防抖开启/关闭、零穿模、全门面可点击）
5. **Auto Mount**（Explore 模式下 Lab 胡桃木工作台前自动弧线跃上桌面近赏与边缘落回）
6. **Wall Lift**（Explore 模式下 Work 墙面展框前轻盈悬升近赏与平稳落回）
7. 房间内真实三维物件悬停微预览与点击聚焦/详情/状态精确还原
8. 宽适出版物级独立阅读器（进度条、目录、图片适配、移动排版）
9. 真实可体验在线 Demo（升级为独立 `demos/<id>/index.html?embed=1` 页内大尺寸 iframe 浮层 + 新窗口直达）
10. 现有真实项目内容（`Actape`、`Snug`）与真实商业实践背景及原有 GitHub 外链（`rizetngan` / `Actape` / `snug-for-windows`）

---

## 五、Phase 1–4 实施计划

- **Phase 1 — 首页与品牌重塑**：升级自托管可变字体 `InstrumentSans[wdth,wght].woff2`；按 `#EAE6DC / #292A25 / #A56F58 / #778064 / #594536 / #C9C2B7 / #77746B` 统一配色令牌；重构首页左 `29%` 品牌叙事（`AI PRODUCT MANAGER` / `把想法，做成产品。` / 副标 / 主次双操作）+ 右 `71%` 完整建筑剖面全景；实现左上 `rizet ngan.` + 右上 `Guided / Explore` 模式切换；用 SVG 1px 建筑式长引线标签（`01 / LAB` 至 `05 / ABOUT`）替换旧悬浮气泡并实现实时投影、防交叉与遮挡弱化；真机截图对照美术基准验收后独立提交。
- **Phase 2 — Guided / Explore 双模式、六节点灵动岛与统一相机状态机**：建立 8 态统一 `CameraStateMachine` 与单一相机控制权交接协议；构建六节点单容器灵动岛（`Corridor / Lab / Work / Garden / Notes / About`，静默态六点自带极简短标签，展开态单容器向两侧舒展 + 单条预览，全景隐藏、廊室显示）；升级 Guided 鼠标免拖拽自由观察 + 滚轮自动平滑回正与输入缓存 + 房间内滚轮平滑穿门回廊继续六段式导览；实现 Explore 第三人称房间有限制自由漫游（角色模型与步态动画、WASD 加减速制动归一化、鼠标观察、滚轮真实距离缩放、防穿墙碰撞、Lab 工作台 Auto Mount、Work 展框 Wall Lift、实体门受控切房）；真机交互测试并录制桌面端 Guided / Explore 操作视频验收后独立提交。
- **Phase 3 — 五房间精选热点、解耦内容体系、独立阅读器与 iframe Demo**：补全五房间编辑式实体陈设使每室具备 2–4 个精选 3D 热点；落地 `180–250ms` 稳定 Hover Preview 与差异化 Object Detail 展陈；拆分 `content.js`（六类模型，强化 Work 11 段完整 AI 产品经理与团队管理/商业价值案例、Lab 6 段实验结构、Garden 三类卡片、Notes 三分类与独立长文文件 `assets/articles/<id>.js`、About 六维个人叙事）；独立打包 3 个可运行在线 Demo 到 `demos/<id>/index.html` 并支持页内大尺寸 iframe 浮层与独立直达 URL Hash；真机截五房间图并录制内容与 Demo 完整体验视频后独立提交。
- **Phase 4 — 精修、性能预热、无障碍、移动端与全量回归**：落地 ITom 式启动 `renderer.compile` 预热与 `HIGH/MEDIUM/LOW` 设备分级渲染；完善 `Esc` 4 层退出栈、键盘导航、`prefers-reduced-motion` 与无 WebGL 降级；执行 `1440×900`、`1280×800`、`390×844` 与 `820×1180` 平板四视口全量真机打磨环、2.1 功能回归清单逐项验证与最终 QA 报告交付。
