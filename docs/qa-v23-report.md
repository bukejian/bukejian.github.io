# rizet ngan. — Spatial Experience 2.3 技术架构说明、QA 验收与 2.2 回归报告

- **项目目录**：`E:\个人网站\rizet-house`
- **交付分支**：`feat/spatial-experience-2.3`（基于 2.2 最新提交 `48dfff3` 独立演进；`master` `ab8d70a`、`feat/spatial-experience-2.1` `225dfcb`、`feat/spatial-experience-2.2` `48dfff3` 与只读旧项目 `E:\个人网站\rizet-h6-c2` `2b7d514` 均未改动）
- **本地实时预览**：`http://127.0.0.1:8770/`

---

## 一、2.3 技术架构升级总览

| 模块文件 | 职责定位 | 2.3 核心技术升级 |
| --- | --- | --- |
| `content.js` | 三层解耦内容模型与单一数据源 | 正式建立 `Room` → `Content` → `Detail` 三层模型与 `window.RIZET_STORE` API；所有三维物件、房间抽屉、阅读器与直达 URL 共用唯一 `Content ID`；覆盖 5 类阅读器专属结构（Project 10 维 / Experiment 8+1 维 / Essay / Product Note 7 维 / About 4+1 维）。 |
| `interaction.js` | 统一四态物件交互系统 | 实现 `IDLE → HOVER / FOCUS → INSPECT → OPEN` 状态机与全局单一 `INSPECT` 锁；包含素描→全彩显露 `ShaderMaterial`、墙面画作正向飞入放大、双面暖纸悬挂海报离绳 180° 翻转（借鉴 ITom `ProjectCard`）及屏幕/雕塑微动画。 |
| `explore.js` | 纯第一人称自由探索引擎 | 彻底取消第三人称小人模型与滚轮调距；基于现有 `three-r128` 实现 Pointer Lock 主动门控、`WASD` 加减速行走、`Shift` 跑步、`Space` 重力跳跃与落地缓冲、跨 30m 循环周期简化墙体/家具碰撞层及实体门动态开合放行，移动端提供触控方向垫+跳跃键且不强制 Pointer Lock。 |
| `spaces-map.js` | Spaces 建筑平面图与局部三维剖面 | 75%–85% 宽（max 1120px）暖纸浮动面板；左侧 5 正式空间列表（无数字角标）；右侧交互建筑平面图 + C 方案原地局部三维无屋顶剖面转化（真实 3D 场景渲染素材 `assets/spaces/cutaway-*.png`）；支持 `Entrance` 与 `Corridor` 地图直达。 |
| `index.html` / `style.css` / `app.js` | 顶栏、房间索引、阅读器与全局控制 | 顶栏改为左上 `Rizet Ngan`（Hover Tooltip `Back to overview`）+ 右上 `Guided / Explore` + `Spaces`（取消全站混合目录）；底部六段式灵动岛重排为 `Lab / Work / Garden / Notes / About / Corridor`；落地房间内 A 方案完整内容抽屉（`Room Header / Featured / Collection`）、实体门两步进入、建筑全景图纸式独立标签盒与先预览后进入、`history.pushState`/`popstate` 返回栈及 `#room/<id>` / `#content/<id>` 直达路由。 |

---

## 二、A–J 全维度真机验收结果（`qa/v23/qa_v23_report.json`）

| 维度 | 验收项 | 实测指标与结果 | 状态 |
| --- | --- | --- | --- |
| **A. 品牌** | 顶栏、字标、Tooltip、字体与品牌定位 | 左上 `Rizet Ngan`（无地图图标、Tooltip `Back to overview`），右上 `Guided / Explore` + `Spaces`（带地图 SVG）；无原「内容目录」、无 `Mini`；`Instrument Serif` / `Instrument Sans` / `Noto Sans SC` 全加载 | ✅ 通过 |
| **B. Spaces** | 大型面板、五正式空间、C 方案局部三维剖面、Entrance/Corridor 直达 | 桌面宽度比 `0.78`（max 1120px）；左侧 5 空间零数字角标；点击 Work 原地展开 `800×600` 真实局部三维剖面并淡化其余区域；`Entrance` / `Corridor` 点击直达不走预览流程 | ✅ 通过 |
| **C. 底部导航** | 六段式灵动岛顺序、静默/展开态、不含 Entrance | 严格顺序 `['lab', 'work', 'courtyard', 'notes', 'about', 'corridor']`；全景隐藏、廊室居中、Hover 单容器离心展开且不抢长廊滚轮 | ✅ 通过 |
| **D. Guided** | 默认导览、六段无限长廊、自由观察后滚轮回正、全景图纸标签 | 首次访问默认 `guided`；`1920×1080` 与 `1440×900` 图纸标签盒 `textOverlaps=0, heroOverlaps=0, lineCrossings=0`；点击图纸标签先出预览卡，点「进入空间」再转场 | ✅ 通过 |
| **E. Explore** | 纯第一人称无小人、Pointer Lock 门控、行走/跑步/跳跃/碰撞 | 切 Explore 呈现「开始探索」且 `pointerLocked=false`；实测行走 `15.21m` vs 跑步 `26.94m`（明显加速区分）；跳跃峰值 `0.59m` 准确落回 `0.000m` 无陷地穿模；西墙可靠阻挡；手机端呈触控垫不强制锁鼠标 | ✅ 通过 |
| **F. 物件** | 统一四态、门两步进入、画作飞入、悬挂海报离绳翻转 | 实体门首次点击弹 `#doorInspectCard`（两步进入）；Work `Actape` 画作正向飞至相机前放大近赏；Work 中央悬挂海报离绳飞出并 180° 翻转呈现背面判断摘要；`Esc` 放回原位且视角还原误差 `< 0.05` | ✅ 通过 |
| **G. 内容** | 三层解耦、五房间完整索引、唯一 Content ID | 房间抽屉呈现 `Featured + Collection`（Notes 完整包含无墙面占坑条目 `note-cursor-workflow`），无跨房间混合目录；物件、列表与详情共享唯一 ID | ✅ 通过 |
| **H. 阅读** | 五大专属结构、iframe Demo、URL 定位与返回栈 | Project 10 维、Experiment 8+Demo、Essay 独立按需加载、Product Note 7 维、About 4+联系方式；`#room/notes` 直达与 `history.back()` 优先关阅读器保留房间通过 | ✅ 通过 |
| **I. 视觉** | 2.2 美术基准延续与四视口适配 | 完整保留 Cycles 烘焙建筑/家具/光影与暖白/胡桃木/橄榄/赤陶配色；`1920×1080` / `1440×900` / `820×1180` / `390×844` 四视口逐张肉眼复验零溢出零穿帮 | ✅ 通过 |
| **J. 稳定性** | 性能指标、零报错与 2.2 回归 | `perfTier=HIGH` · `bootMs=1161ms` · `warmupMs=235ms`；Console / Runtime 报错数 `0` | ✅ 通过 |

---

## 三、2.2 原有主要功能回归清单

| 回归项 | 状态 | 说明 |
| --- | --- | --- |
| Blender Cycles 烘焙建筑、五房间独立屋顶与镜面水池 | ✅ 完整保留 | 未破坏原有几何、光照与材质，且进一步消除了剖面墙顶轻微条纹 |
| 无限长廊 3 段动态池与远景延展 | ✅ 完整保留 | Guided 滚轮循环与第一人称 Explore 跨周期无缝漫游均正常 |
| 五扇精雕实体艺术门 | ✅ 升级保留 | Guided 升级为两步进入；Explore 靠近自动展开并动态解除门碰撞盒 |
| 3 个独立可交互 HTML Demo 与页内 iframe 浮层 | ✅ 完整保留 | `guided-reading` / `expression-mirror` / `workflow-sandbox` 均支持页内嵌入与新窗口独立打开 |
| 独立按需长文章文件与真实外链/背景 | ✅ 完整保留 | `assets/articles/*.js` 动态加载，完整保留省广、广东新华、希扬真实实践与 GitHub 外链 |
| 性能分级渲染、Shader 预热、无障碍与 WebGL 兜底 | ✅ 升级保留 | 首屏启动维持 1.16s 级别，WebGL 兜底升级为按五空间直达目录 |

---

## 四、截图套件与真实桌面交互录屏索引

- **四视口与核心交互截图（`qa/v23/`）**：
  - 桌面全览：`01a_vp1920_overview.png`、`01b_vp1440_overview.png`、`01c_overview_preview_card.png`
  - Spaces 建筑地图与局部三维剖面：`02_spaces_floorplan.png`、`03_spaces_cutaway_work.png`、`12_vp820_tablet_spaces.png`、`14_vp390_mobile_spaces.png`
  - 长廊六段灵动岛与第一人称 Explore：`04_corridor_island_expanded.png`、`05_explore_first_person.png`、`15_vp390_mobile_explore_pad.png`
  - 统一四态物件交互：`06_door_inspect_step1.png`、`07_work_painting_flyin.png`、`08_work_poster_flip.png`
  - 房间内容索引与统一阅读器：`09_room_drawer_work.png`、`10_reader_project_10dim.png`
  - 平板与手机全览：`11_vp820_tablet_overview.png`、`13_vp390_mobile_overview.png`
- **桌面真实操作录屏（H.264 MP4）**：
  - Spaces 平面图 + 实体门两步进入 + 画作飞入 + 海报 180° 翻转 + 房间抽屉与阅读器：`qa/v23/object-interactions-and-spaces.mp4`
  - 纯第一人称 Explore 行走、Shift 跑步、Space 重力跳跃与跨门穿行：`qa/v23/explore-fps.mp4`

---

## 五、已完成、未完成事项与已知边界

- **已完成**：任务书 Phase 0 至 Phase 7 全部设计、研发、多视口真机验证与回归验收均已完成，无阻塞性遗留问题。
- **已知设计边界与说明**：
  1. **Spaces 局部三维剖面实现方式**：遵循任务书 3.2“如实时转换受限，可用已有场景资产与预制局部视图保持视觉连续”的指引，采用由当前真实无屋顶 3D 场景渲染的高清局部三维剖面图（`assets/spaces/cutaway-*.png`）在平面图对应区块原地浮起转化，确保在低配设备与移动端零额外 WebGL Context 开销、毫秒级平滑响应；
  2. **Headless 环境下的 Pointer Lock 测试**：浏览器安全策略规定无头自动化模式下 `requestPointerLock()` 不会赋予系统级鼠标锁定态，因此脚本对门控机制（不自动捕获、`开始探索` 显式按钮）、`pointerlockchange` 回调与 `exploreCtrl` 物理移动/跑步/跳跃/碰撞做了全量断言，真实桌面点击「开始探索」可正常进入原生鼠标锁定与中心准星交互；
  3. **桌面与移动端手势差异**：移动端按规范不强制 Pointer Lock，通过左下方向触控垫 + 右下跳跃键 + 画布拖动自由环视完成第一人称探索。
