# Spatial Experience 2.3 — 开工审计、架构选型与改造映射表

- **项目目录**：`E:\个人网站\rizet-house`
- **基准与保护**：
  - 2.2 完成提交：`48dfff3`（分支 `feat/spatial-experience-2.2`，只读保留）
  - `master`：`ab8d70a` ｜ 2.1：`225dfcb` ｜旧项目：`E:\个人网站\rizet-h6-c2`（`2b7d514`，只读不动）
  - 2.3 开发分支：`feat/spatial-experience-2.3`（已基于 `48dfff3` 创建）
- **本地预览**：`http://127.0.0.1:8770/`（已重启守护进程并核验 HTTP 200）

---

## 一、2.2 现有代码与三维资产审计结果

1. **建筑与场景资产**：
   - 完整保留 `scenes/{corridor,doors,lab,work,courtyard,notes,about}/` 全部 Blender 5.2 Cycles 烘焙 GLB 与 2K 贴图、分离屋顶 `roof.glb`、五扇精雕实体门 `door_*.glb`、双面门画贴图 `assets/doors/*.jpg`、手绘天空穹顶与水池着色器。
   - 完整保留自托管字体 `InstrumentSerif-Regular/Italic.ttf`、`InstrumentSans-Variable.woff2` 与 `Noto Sans SC` 排版栈。
   - 完整保留 3 篇独立长文 `assets/articles/*.js`、3 个独立可运行 Demo `demos/{guided-reading,expression-mirror,workflow-sandbox}/index.html` 与全部真实项目外链及实践背景（Actape、Snug for Windows、省广集团、广东新华集团、希扬集团）。
2. **2.2 需要重构的核心能力差距**：
   - **顶部导航**：2.2 左上角为小写 `rizet ngan.`（无 `Back to overview` Tooltip），右上角保留了全站混合「内容目录」按钮；2.3 需改为左上 `Rizet Ngan`（Hover 显示 `Back to overview`）、右上 `Guided / Explore` + `Spaces`（独立地图图标 + 英文），删除全站混合内容目录。
   - **Spaces 建筑空间导航**：2.2 无建筑平面图导航；2.3 新增 75%–85% 宽（max ~1120px）暖纸浮动面板，左侧五正式空间列表（无计数角标），右侧交互建筑平面图 + C 方案局部三维剖面转化，支持 `Entrance` 与 `Corridor` 地图直达。
   - **底部六段式灵动岛**：2.2 顺序为 `Corridor / Lab / Work / Garden / Notes / About`；2.3 调整为严格顺序 `1. Lab / 2. Work / 3. Garden / 4. Notes / 5. About / 6. Corridor`（不含 Entrance）。
   - **Explore 模式**：2.2 为单房间第三人称小人 + 滚轮调距；2.3 彻底取消第三人称角色与滚轮调距，升级为**纯第一人称自由探索**（点击「开始探索」才触发 Pointer Lock，`WASD` 行走、`Shift` 跑步、`Space` 重力跳跃、跨长廊与五房间动态门碰撞漫游、视线中心 Raycast 交互、打开面板自动释放鼠标且关闭不自动重捕）。
   - **统一物件交互**：2.2 为悬停微预览 + 直接打开侧边 Object Detail；2.3 升级为统一四态状态机 `IDLE → HOVER / FOCUS → INSPECT → OPEN`，涵盖实体门两步进入、墙面画作彩色显露并飞移至相机前放大预览、新增建筑风悬挂海报脱离挂绳并自然翻转预览，以及显示器/书册/庭院物件的独立微动画。
   - **三层内容模型与房间内容索引**：2.2 的内容按类型分散在数组里；2.3 重构为显式三层模型（`Room` / `Content` / `Detail` + 单一数据源 Store），并在每个房间提供 A 方案完整内容抽屉/索引（`Room Header` + `Featured` + `Collection` + `Content Detail`），统一阅读器按 5 大内容类型补全标准字段结构，增加 `history.pushState`/`popstate` 返回栈与 `#room/<id>` / `#content/<id>` 独立 URL。
   - **建筑全景标签**：2.2 为轻文本长引线直进房间；2.3 升级为带独立建筑图纸式边框标签盒的长引线，点击先展示空间预览卡片，明确点击「进入空间」后再穿门入室。

---

## 二、Explore 第一人称技术选型决策

- **基座**：严格沿用现有 `vendor/three-r128.min.js` 单一 Runtime，不引入重复 Three.js 实例或 React Three Fiber。
- **物理与碰撞架构**：借鉴 Three.js 官方 `games_fps.html` 的 **Capsule 胶囊体 + 步进重力 + 地面/空中分离阻尼** 方案，结合面向本建筑几何结构定制的**独立简化碰撞层（`CollisionWorld`）**：
  - 墙体与地面：覆盖循环长廊两侧墙面、五房间四周墙面与地面平面 `y = 0`（支持跨 30m 周期无缝取模映射 `localZ`）；
  - 动态门碰撞体：5 扇实体门实时读取 `door.userData.angle`，门开启超过 35° 自动放行通行，关闭或微开时阻挡穿模，靠近并点击或交互开门即可自由出入各房间；
  - 大型家具：Lab 工作台与书柜、Work 中央雕塑展台、Garden 陶罐与石凳、Notes 圆桌与书架、About 长凳与雕塑台采用简化 AABB 碰撞盒；
  - 植物与小摆件不做物理阻挡，彻底杜绝移动卡顿；画作、悬挂海报、屏幕、书册归属独立交互射线层。

---

## 三、2.3 改造模块映射与分阶段计划

| 阶段 | 改造文件 | 核心交付目标 |
| --- | --- | --- |
| **Phase 0** | `docs/phase0-v23-audit-and-plan.md` | 完成 2.2 审计、创建 `feat/spatial-experience-2.3`、重启 8770 预览、落盘改造映射 |
| **Phase 1** | `content.js`、`assets/articles/*.js`、`interaction.js`（骨架） | 建立三层内容模型（`Room / Content / Detail`）与 `RIZET_STORE` 单一数据源；搭建统一四态物件交互管理器 |
| **Phase 2** | `explore.js`、`app.js`、`index.html`、`style.css` | 全面重构为纯第一人称 Explore 引擎（无小人、Pointer Lock 门控、WASD/Shift/Space 重力跳跃、动态门与简化建筑/家具碰撞、中心准星 Raycast、移动端非 Pointer Lock 触控探索） |
| **Phase 3** | `interaction.js`、`app.js`、`style.css` | 落地四态交互动画：实体门两步进入、Work 墙面画作显色浮起+飞至眼前放大、新建悬挂海报摆动+离绳翻转、显示器/书籍/庭院独立微动画与单一 INSPECT 状态保护 |
| **Phase 4** | `index.html`、`style.css`、`app.js` | 落地五房间 A 方案完整内容索引（`Room Header / Featured / Collection / Content Detail`）、升级统一阅读器五大专属结构、浏览器返回栈与 `#room/<id>` / `#content/<id>` 直达路由 |
| **Phase 5** | `spaces-map.js`、`assets/spaces/cutaway-*.png`、`index.html`、`style.css`、`app.js` | 用真实 3D 场景无屋顶渲染 5 房间局部三维剖面素材；落地 75%–85% 宽 Spaces 建筑平面图浮动面板（列表与地图双向联动 + C 方案原地局部三维剖面 + Entrance/Corridor 直达）；重构顶部品牌区（`Rizet Ngan` + `Back to overview` Tooltip + `Guided/Explore` + `Spaces`） |
| **Phase 6** | `index.html`、`style.css`、`app.js` | 底部六段式灵动岛顺序调整为 `Lab / Work / Garden / Notes / About / Corridor`；建筑全景升级为建筑图纸式独立标签盒 + 点击先预览后进入；全站动效阻尼与视觉统一打磨 |
| **Phase 7** | `scripts/qa_v23_*.py`、`docs/qa-v23-report.md`、`polish-log.md` | 1920px / 1440px / 平板 / 手机四视口真机实测与多轮肉眼审片、录制多段真实交互 MP4、完成 2.2 全量回归验收与最终交付 |
