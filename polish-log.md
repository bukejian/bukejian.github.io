# Spatial Experience 2.1 — 视觉与交互打磨日志（polish-log）

- **项目路径**：`E:\个人网站\rizet-house`
- **开发分支**：`feat/spatial-experience-2.1`（基于稳定提交 `ab8d70a`）
- **美术基准**：延续已确认的 `The Illustrated Design House` 欧洲建筑插画空间语言（对外品牌统一为 `rizet ngan.`）
- **验证方式**：真实 Headless Chrome + D3D11 WebGL 逐帧交互测试与 16 机位全覆盖肉眼审片（桌面端 `1440×900` + 移动端 `390×844`）

---

## 第一轮真机验证（`qa/v21-r1/`）发现的问题清单

通过 `scripts/qa_v21.py` 采集 16 张真机截图并逐张肉眼审阅，共检出 **8 项视觉/排版问题** 与 **1 项真实交互边界问题**：

1. **【P0 · 全景 Z-fighting 条纹】**：全景建筑台座 `plinth` 顶面（`Y = -0.08`）与烘焙草坪 `GardenLawn` 高度重合，导致庭院草地和建筑底部出现明显深度闪烁条纹（见 `v21-r1/01~03`）。
2. **【P0 · About 个人档案展板上下颠倒】**：动态替换 `assets/rooms/plate-about.jpg` 时误传 `flipY = true`，导致 About 房间墙面画框中的 `rizet ngan.` 文字与版式上下倒置（见 `v21-r1/13`）。
3. **【P1 · 全景背景地平硬切线与剖面墙顶黑线】**：`groundDisc` 在油画天空穹顶前形成一条生硬弧线切割，且隐藏屋顶后长廊两侧墙顶露出黑边；移动端全景视角过近导致建筑裁切、顶部文字叠在暗绿柏树上对比度不足（见 `v21-r1/01、02、14`）。
4. **【P1 · 入口处上滚退回全景边界条件失灵】**：补充真实滚轮测试发现 `syncSegments` 初始化已将 `recycles` 递增至 3，导致入口退回条件 `recycles <= 1` 永假。
5. **【P1 · 门提示遮挡门画且与灵动岛重复房间名】**：长廊接近 Lab 门时，`#doorAction` 胶囊落在门画中央台灯上且重复显示 `Lab · 实验工坊`（见 `v21-r1/05`）。
6. **【P1 · 房间顶部与灵动岛信息重复 + 浅墙对比度不足】**：房间内顶部面包屑与底部灵动岛重复显示房间名，顶部“浏览内容”与右上角“内容目录”功能重复，且白色 `rizet ngan.` 在 About 房间左侧白墙上对比度偏低（见 `v21-r1/07、13`）。
7. **【P2 · 阅读器容器焦点边框】**：打开阅读器执行 `readerArticle.focus()` 时出现浏览器默认黑色/橙黄色外框（见 `v21-r1/09~12、16`）。
8. **【P2 · 排版细节与移动端阅读器适配】**：
   - 桌面端全景左上角副标题出现孤字换行（“型。”单独一行）；
   - 收拢态灵动岛因隐藏的 `.island-preview` 未限 `max-width: 0` 而略偏宽；
   - 移动端阅读器顶部横向标签过长截断且带原生滚动条，关闭按钮仍显示桌面端 `· Esc`（见 `v21-r1/01、16`）。

---

## 本轮集中修复措施

- **三维场景与光照（`app.js`）**：
  - 将 `overviewStage` 的 `plinth` 顶面下沉至 `Y = -0.30`、`groundDisc` 放至 `Y = -0.98` 并扩大至半径 `148m`，彻底拉开与建筑草坪的高度差，根治 Z-fighting；
  - 补齐长廊左右高墙顶部暖石灰岩剖面封顶条（`topCapCorridorW`、`topCapCorridorE`），盖住剖面黑边；
  - 全景模式切换为纯净暖象牙建筑展示柔和雾效（`overviewFog`）并隐藏油画穹顶，消除地平硬切线并拉满左上角深色品牌排版对比度；进入长廊与房间后立即恢复地中海蓝天远山穹顶；
  - 修正 `assets/rooms/plate-about.jpg` 贴图加载参数为 `flipY = false`；
  - 优化全景默认构图（桌面 `radius: 32.5, el: 0.54`；移动端 `radius: 50.0, el: 0.68, fov: 44`）；
  - 重写长廊入口退回逻辑为 `enteredDeepCorridor` 深度状态位（未深入长廊时入口段上滚顺滑退回全景；深入长廊后向后滚轮无限循环绝不误触退出）。
- **导航、导视与信息架构去重（`index.html`、`style.css`、`app.js`）**：
  - `#doorAction` 移至门洞外下缘，精简为单一动作胶囊 `进入房间`，完全让出门面插画与标题；
  - 房间顶部 `#roomBar` 移除重复房间名，仅保留 `← 返回长廊 / 浏览本室内容`；房间态隐藏右上角冗余 `内容目录`，并为 `.brand` 提供暖象牙轻透背衬保障明暗墙面高对比；
  - 收拢态 `.island-preview` 增加 `max-width: 0; padding: 0;`，底部小胶囊紧贴内容宽度更显精致；
  - `.overview-hero` 放宽至 `max-width: 460px` 消除孤字换行；
  - 为 `.reader-article:focus` 去除默认容器外框；移动端隐藏 `.esc-hint` 并优化横向目录项省略号截断与隐藏原生滚动条。

---

## 第二轮真机复验结果（`qa/v21-r2/`）

全套 16 张真机对比截图已逐张肉眼审阅，所有 9 项问题 **100% 根治且无新回归**，全链路自动化断言全部通过：

| 验收维度 | 实测指标与结果 | 截图依据 |
| --- | --- | --- |
| A. 品牌定位与无重复导航 | 顶部重复空间导航数 `0`，暖象牙柔雾底上 `rizet ngan.` + `AI Product Manager` 高对比清晰 | `v21-r2/01-overview-default.png` |
| B. 全景剖面与导视牌 | Z-fighting 与硬切割线清零；5 枚导视牌 `overlaps = 0`；左键环绕 `az: 0.64 -> 1.877` 且点击导视牌直达 Work 房间 | `v21-r2/01~02` |
| C. 长廊推拉与漫游解耦 | 全景下滚无缝入廊；入口上滚平滑退回全景；深入后上滚稳留长廊；左键观察 `[-0.576, 0.078]` 位移 `0.0`，再滚回正 `[0, 0]`；WASD 与 Esc 独立解耦 | `v21-r2/04~06` |
| D. 底部唯一灵动岛 | 收拢紧凑、悬停单容器离心展开 5 项并内部延展单条微预览、离焦缓冲收拢不抖动 | `v21-r2/03、15` |
| E. 实体门与穿门转场 | Lab 门充分展开 `82°`，门面插画与新中文名零遮挡，真实点击门扇穿门进房，退出长廊平稳还原 | `v21-r2/05、07` |
| F. 双层解耦内容与阅读体验 | 悬停笔电弹出微标签，点击聚焦并进入本地可交互在线 Demo，关闭后视角还原误差 `0.0`；Work/Notes/Garden/About 四类模板排版干净无焦点框；About 展板 100% 正向 | `v21-r2/08~13` |
| G. 品牌字体与移动端适配 | `Instrument Serif + Instrument Sans + Noto Sans SC` 分层清晰；移动端 `390×844` 全景构图舒展、灵动岛与阅读器触控流畅 | `v21-r2/14~16` |
| H. 运行稳定性 | Console / Page 报错数：`0` | `QA_V21_ALL_PASSED` |


---

# Spatial Experience 2.2 — 视觉、空间交互与多视口打磨日志（polish-log）

- **开发分支**：`feat/spatial-experience-2.2`（基于 2.1 完成提交 `225dfcb` 创建，严守不动 `master` 与 `2.1`）
- **定位基准**：`rizet ngan.` — `AI Product Manager / AI 产品经理`（品牌色七色体系 + `Instrument Serif` / `Instrument Sans Variable` / `Noto Sans SC` + Chinese-first + English Editorial）
- **验证方式**：真机 Headless Chrome + D3D11 WebGL 四阶段多轮肉眼审片 + `1440×900` / `1280×800` / `820×1180` / `390×844` 四视口实测 + 三段桌面 MP4 真实交互录屏

## Phase 1 打磨（首页构图与五建筑长引线 · `qa/v22-phase1/`）
- **第 1 轮审片发现**：
  1. Lab 窗外假外景节点（`OutTerraceFloor / OutOlive`）在全景剖面态下伸入左侧 29% 品牌叙事区，削弱左白右建筑的留白秩序；
  2. 建筑长引线文字与橄榄树冠部分重合，弱化读图对比度；
  3. 移动端 `390×844` 底部五空间快捷条横向排布略微溢出。
- **修复与第 2 轮复验**：
  - 全景态通过 `userData.overviewHide = true` 隐去窗外假外景（进入长廊/房间即恢复），并用 `camera.setViewOffset` 光学偏移把建筑置中于右 71% 视域；
  - 将五条 1px 建筑制图长引线统一拉出至建筑轮廓上方纯净暖象牙留白带，阶梯错落且防交叉；
  - 移动端底部快捷栏改为 `grid-template-columns: repeat(5, minmax(0, 1fr))` 严丝合缝。
  - **复验结果**：`1440×900` / `1280×800` 下 `textOverlaps=0`、`heroOverlaps=0`、`lineCrossings=0`，`390×844` 零溢出（Commit `70cacd2`）。

## Phase 2 打磨（Guided / Explore 双模式、六节点灵动岛与 8 态相机状态机 · `qa/v22-phase2/`）
- **第 1 轮审片发现**：
  1. Lab Explore 初始站位被龟背竹前景大叶片遮挡；
  2. Work 房间 `Wall Lift` 坐标中 Actape / Snug 南北 Z 轴方向颠倒，且悬升时角色略挡展框中央；
  3. 探索角色肩部几何棱角偏硬。
- **修复与第 2 轮复验**：
  - 调整 Lab Explore `spawn` 至 `[-3.22, 0, -0.35]` 避开前景叶片；
  - 对调 Actape (`dz=+1.30`) / Snug (`dz=-1.30`) 并让角色侧立于展框斜下方，画框核心完整露出；
  - 以 `LatheGeometry` 圆润雕塑肩线并匹配接地软影。
  - **复验结果**：Guided 自由观察与滚轮回正缓存、房间滚轮穿门回廊、Explore WASD + 滚轮臂长缩放（FOV 恒定 54°）+ Lab 跃桌/落桌 + Work 悬升近赏 + 六节点灵动岛全部零错通过，生成 `guided-interaction.mp4` 与 `explore-interaction.mp4`（Commit `ceafebb`）。

## Phase 3 打磨（五房间展品聚焦、差异化展陈、独立阅读器与页内 iframe Demo · `qa/v22-phase3/`）
- **第 1 轮审片发现**：
  1. About 房间临时新增的程序化书册与小画框因原烘焙家具坐标差呈现悬空观感；
  2. Work 展馆前景临时加摆的矮方台破坏了原生 Blender Cycles 烘焙美术馆构图并压近底部灵动岛；
  3. Garden 思考庭院三个低矮摆件落在相机视野下方，未进入默认取景框。
- **修复与第 2 轮复验**：
  - 撤除三房间中破坏 Cycles 原生烘焙美感的程序化硬块，将 3×5 = 15 个精选热点精准绑定在各房间真实烘焙主角物件与景观节点（如 Work 中央石灰岩雕塑展台、About 左侧石膏雕塑与深胡桃木长凳、Garden 树影石岸/中央橄榄树水池/远景赤陶拱门）；
  - 落地 200ms 防抖 Hover Preview、五类差异化 `#objectDetail` 展陈层、独立长文动态加载（`assets/articles/*.js`）、大尺寸页内 iframe Demo（`demos/*/index.html?embed=1`）、URL Hash 直达路由与 `Esc` 四层退出优先级栈。
  - **复验结果**：5 房间 15 个热点 100% 处于默认取景框内可交互；Hover 200ms 不瞬闪；`Esc` 逐级退出并还原原视角误差 `0.0000`；生成 `content-demo-experience.mp4`（Commit `c1e4945`）。

## Phase 4 打磨（性能预热分级、无障碍与四视口全量回归 · `qa/v22-phase4/`）
- **发现与修正**：
  1. 预判并新增 `<= 960px` 平板竖屏首页断点，使 `820×1180`（iPad Air）首页与阅读器构图大气舒展、零挤撞；
  2. 在回归测试中捕获 `activateExploreInCurrentRoom()` 未同步 `navMode` 导致外部触发进 Explore 后首次按 `F` 无法一次切回 Guided 的边界 Bug，已根治；
  3. 手机端（`390×844`）进入长廊的临时提示文案自动切换为「上下滑动前进 · 左右拖动观察」，更贴合触控直觉。
- **最终复验指标**：`perfTier=HIGH`、`bootMs=1149ms`、`warmupMs=229ms`（房间 Shader 预热）、三套字体 100% 加载、零 `Mini` 或内部概念词露出、四视口零溢出零报错、2.1 全部功能回归通过。
