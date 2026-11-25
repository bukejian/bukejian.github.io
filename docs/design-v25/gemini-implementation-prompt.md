# Rizet Ngan · Spatial Experience 2.5
## Y3 Garden — Dry Sculpture Courtyard / Gemini 实施任务书 v2.0

你接手的是已经完成 Spatial Experience 2.4 的真实 Three.js + Blender 项目。任务是基于现有工程完成 2.5 的东侧庭院改造、资产重新烘焙、前端水景依赖清理、Explore 碰撞同步、视觉验收与可运行预览。

这不是重新设计整个网站，也不是只给方案。请直接实施并交付。以建筑可视化艺术指导、Blender 环境美术、Three.js 工程与 QA 负责人的标准执行。优先复用现有脚本、模型、材质、纹理、内容与交互，不重复造轮子，不做无关重构。

---

## 0. 项目边界、Git 与独立工作环境（第一优先级）

### 当前已知工程状态

- 设计工作区：E:\个人网站\rizet-house-v24
- 当前分支：feat/spatial-experience-2.5-design
- 2.4 完成分支：feat/spatial-experience-2.4，已知基线提交 62934f4
- 2.3 只读项目：E:\个人网站\rizet-house，分支 feat/spatial-experience-2.3，基线 1baa8c7
- 2.3 预览端口：8770
- 2.4 预览目标端口：8774
- 2.5 预览目标端口：8775

已核实：2.5-design 相对 feat/spatial-experience-2.4 的差异仅为 docs/design-v25/ 下的四份设计文档；当前设计工作区不是施工工作区。执行时必须再次验证，不要依赖本提示词中的历史状态。

### 必须建立两个独立 Worktree

先检查 git status、git branch、git worktree list、git log，并确认没有未提交修改、目标目录冲突或分支已被其他 Worktree 占用。

1. 建立 2.4 只读参考 Worktree：
   - 路径：E:\个人网站\rizet-house-v24-reference
   - 分支：feat/spatial-experience-2.4
   - 预览：8774
   - 只用于对照与回归，不允许写入。

2. 建立 2.5 实施 Worktree：
   - 路径：E:\个人网站\rizet-house-v25
   - 新分支：feat/spatial-experience-2.5
   - 从 feat/spatial-experience-2.5-design 当前 HEAD 创建。
   - 预览：8775
   - 该分支应继承当前设计文档和 2.4 源码基线。

建议命令（执行前仍须检查目录、分支和 Worktree 状态）：
- git worktree add "E:\个人网站\rizet-house-v24-reference" feat/spatial-experience-2.4
- git worktree add -b feat/spatial-experience-2.5 "E:\个人网站\rizet-house-v25" feat/spatial-experience-2.5-design

如果目录已存在、分支已存在、分支被占用或工作区不干净，不得删除目录、reset、clean、强制切换或覆盖。先检查实际内容；无法安全继续时报告具体冲突。

### 严格保护

- E:\个人网站\rizet-house-v24：设计工作区，只读；不得在这里实施代码或资产修改。
- E:\个人网站\rizet-house-v24-reference：2.4 只读参考。
- E:\个人网站\rizet-house：2.3 只读参考。
- 不修改 master、feat/spatial-experience-2.1、feat/spatial-experience-2.2、feat/spatial-experience-2.3、feat/spatial-experience-2.4。
- 不修改 E:\个人网站\rizet-h6-c2。
- 所有 2.5 实施修改只留在 feat/spatial-experience-2.5 / E:\个人网站\rizet-house-v25。
- 不升级 Three.js，不更换现有资产管线，不引入新依赖，不做与庭院无关的重构。
- 不关闭 2.3 / 2.4 对照服务；若端口被占用，先识别进程，不得直接杀进程。

---

## 1. 资料读取顺序与冲突裁决

在 2.5 Worktree 中先完整阅读：

1. docs/design-v25/garden-dry-courtyard-v25.md（v0.2 冻结设计）
2. docs/design-v25/garden-dry-courtyard-v25-plan.svg（真实坐标平面图）
3. docs/design-v25/README.md
4. docs/art-direction-v24.md
5. docs/v24-implementation-checklist.md
6. docs/qa-v24-report.md
7. scripts/build_corridor_and_doors.py
8. scripts/build_v24_garden.py
9. scripts/build_v24_rooms.py（只读核查 Work 的真实资产和构成）
10. app.js
11. explore.js
12. interaction.js、content.js
13. scenes/corridor/manifest.json、scenes/courtyard/manifest.json
14. 相关 Blender 母版、GLB、纹理与资产清单。

冲突裁决：
- 当前 v2.5 冻结设计文档 + 用户最终确认的 B 方案，是本次设计目标。
- 2.4 实际 Blender 源码、manifest、实施清单与 QA 报告，是判断现状的依据。
- art-direction-v24.md 中早期的“保留镜面水池”或“Work 用途待确认”是历史记录，不得覆盖最新决定。
- Work 原空间方案 A 已在 2.4 实际落地；不是待选方案。
- v2.4 QA 报告与实施清单属于历史证据，只读保留，不得篡改或为了适配 2.5 而删除旧记录。
- 历史 QA 文档里出现 water / pool 是正常历史记录；“水景清零”检查只针对 2.5 活跃源码、Blender 场景、当前运行资产和 manifest。

不要停留在分析或计划阶段。完成核查后直接实施；只有发现会改变建筑结构、内容身份、保护边界或无法安全执行的重大冲突时才暂停。

---

## 2. 已冻结的设计决策（不得擅自改回）

### 2.1 彻底取消大水景

用户已选择 B：完全取消原镜面水池，改为开放式 Mediterranean Dry Sculpture Courtyard（地中海干式艺术庭院）。

必须从真实 Blender 场景、props、独立水体 GLB、manifest、Garden 离线预览与 Three.js 加载逻辑中完整移除水景依赖。不能只隐藏水面、改水面材质、用米色平面覆盖，或只删除 water.glb。

### 2.2 建筑骨架与空间体系全部保留

必须完整保留：
- 30m 周期的地中海无限长廊。
- 五个空间节点顺序与位置：Lab（z=-4）→ Work（z=-10）→ Garden（z=-16，东侧）→ Notes（z=-22）→ About（z=-28）。
- 东侧石拱廊、五个空间入口、实体门、门洞、天花木梁、灯具与原建筑比例。
- Guided / Explore / Overview 三种模式、相机、路线、模式切换与现有交互。
- Work、Garden、Notes 之间连续的户外景观关系。
- Explore 第一人称 Pointer Lock 360° 观察与现有安全降级行为。

禁止改成中央庭院、环形回廊或新建筑布局。只改造原水池所在的东侧景观带。

### 2.3 真实坐标与动线

坐标转换：
- Blender X → Three.js X
- Blender Z（高度）→ Three.js Y
- Blender Y（长廊纵向）→ Three.js Z 的负方向

原水景改造范围：
- Blender X：4.60–9.20
- Blender Y：8.70–22.30
- 尺寸：4.60m × 13.60m

Garden 展品平台：
- X：2.44–4.38
- Y：12.70–19.20
- 约 1.94m × 6.50m
- 这是原有展品步行平台，不是 4.60m × 13.60m 水景范围。严禁混淆。

三段景观：
- 南端 Work 过渡带：Y=8.70–12.70，约 4.00m。
- 中央 Garden 展览带：Y=12.70–19.20，约 6.50m。
- 北端 Notes 过渡带：Y=19.20–22.30，约 3.10m。
- 三段在视觉和地面上连续，不用围墙或高大植物割裂。

T 型动线：
- 南北向暖石主步道：X=4.85–6.20、Y=8.95–22.05，净宽 1.35m。
- 从 Garden 入口向东的横向石材连接带：Y=15.145–16.495、X=4.85–9.05，净宽 1.35m。
- 两条步道连成清晰、连续的 T 型路径。
- 1.35m 是真实净空，不只是地面图案宽度；任何石头、植物、花器、桌体、展架和收边都不得侵入。
- 东缘保持开放，不加高墙，不把庭院封闭成新房间。

### 2.4 两组展架与九件展品

九件真实展品全部保留，原对象名、朝向、内容绑定、交互 ID 与可读性不变：
- Exhibit__actape
- Exhibit__snug
- Exhibit__ai-workflow-delivery
- Exhibit__thought-01
- Exhibit__thought-02
- Exhibit__thought-03
- Exhibit__thought-04
- Exhibit__thought-05
- Exhibit__thought-06

E01–E04 的位置、尺寸、朝向保持不变。

北组 PoolFrameNorth：
- 原 helper 参数 Y=16.42–17.92，中心 X=4.20。
- add_light_wood_frame() 的构件厚度 t=0.042m；上下横梁的 Y 长度为 ly+t，因此物理外边缘会比 helper 参数边界各多出 0.021m。
- 为使真实木框外边缘净距达到 1.350m，整组向北（Blender +Y）移动 0.096m。
- 新 helper 参数 Y=16.516–18.016；物理外边缘 Y=16.495–18.037。

南组 PoolFrameSouth：
- 原 helper 参数 Y=13.68–15.22，中心 X=4.20。
- 整组向南（Blender -Y）移动 0.096m。
- 新 helper 参数 Y=13.584–15.124；物理外边缘 Y=13.563–15.145。

原参数边界之间虽有 1.20m，但扣除两侧木框各 21mm 后，原真实净距只有 1.158m。修正后按物理外边缘计算：16.495 - 15.145 = 1.350m。不能把 helper 参数间距或平面图尺寸当成真实净距。

### 2.5 Garden Work Archive 卫星展陈桌

Work 原空间完整保留 v2.4 方案 A（Process & Archive）：
- 西墙三联项目过程档案展板。
- 中央低矮建筑档案长桌。
- 真实项目草图、材质样本与模型。
- 不搬迁、不删减、不重做 Work 原空间；不为本任务重新烘焙 Work 房间。

Garden 新增一张小型卫星展陈桌：
- Blender 中心坐标：(7.55, 18.20)。
- 长 1.80m（沿 Y），宽 0.65m（沿 X），总高 0.72m。
- Footprint：X=7.225–7.875、Y=17.30–19.10。
- 暖石材低基座、烟熏胡桃木台面、细哑光古铜收边。
- 仅陈列精选真实项目草图、纸质过程样本、微缩原型和材质样本，不放大型显示屏。
- 复用 v2.4 Work 已有真实资产与 Canonical Content；不新增虚构案例、不创建重复 Content ID，不必新增复杂交互。
- 桌体不得侵入南北向 1.35m 主步道或入口横向 1.35m 连接带。

### 2.6 既有景观资产

- GardenBoulder_1（约 Blender (8.6, 10.6, 0.52)）位于南端 Work 过渡带，优先保留原模型和景观意图；只有真实碰撞或 H03 遮挡证明必要时，才在南端范围内小幅缩放 / 微调。
- GardenBoulder_2（约 (5.2, 23.8, 0.36)）位于原水景范围之外，保持不动。
- OliveTree、Lavender、Cypress、CanopyOverhang、DistantTerraWall、DistantPavilionArch、GardenTerraceWalk、GardenLawn 等既有资产保持对象身份和相邻空间关系。
- 不清空东侧景观，不把庭院做成植物园；只对实际碰撞、遮挡或密度过高的局部植物做克制调整。

---

## 3. 必须同步处理的真实工程依赖

### A. scripts/build_corridor_and_doors.py

源码现状：
- PoolBasinBed 与 PoolRimWest / East / South / North 属于 props_objs，最终进入 props.glb。
- ReflectingPoolWater 属于 water_objs，独立导出 water.glb。
- pool_bed 材质只服务于原池底和水面时，应一并移除。
- corridor manifest 当前包含 period、groups、foliage、water。

实施要求：
1. 从 Blender 主场景移除 PoolBasinBed、四边 PoolRim 与 ReflectingPoolWater 的建模逻辑。
2. 删除仅服务水池的 water_objs、water.glb 导出逻辑和无其他用途的 pool_bed 材质。
3. 在原水景 footprint 内建立真实连续的干景地面、石材主路径、砾石景观区与低矮石组。
4. 所有可行走地面进入 floor_objs；石头、花器、桌体等实体进入 props_objs。
5. 保留原有 Corridor floor / walls / roof / props / foliage、period=30 与所有非水景资产。
6. 保留 GardenBoulder、OliveTree、Cypress、DistantTerraWall、DistantPavilionArch、GardenTerraceWalk、GardenLawn 等相邻资产。
7. corridor manifest 保持 period=30、原有 groups 与 foliage，删除 water 字段。
8. 重新生成 Corridor 母版、props.glb、floor.glb、其他受影响 GLB 与 manifest。

重要：当前脚本的 __main__ 入口会依次执行 build_corridor() 和 build_arched_doors()。2.5 只需重建 Corridor，不要无意义地重烘焙五扇实体门。可增加明确的 --corridor-only 构建选项，保留原默认行为；或使用安全的 Blender 调用方式单独执行 build_corridor()。不要改动 door_*.glb。

### B. scripts/build_v24_garden.py

当前 append_corridor_context() 会从 corridor-master.blend 借入 Pool / ReflectingPool 对象，并为 ReflectingPoolWater 创建 PreviewWaterMat。

实施要求：
1. 从借入对象筛选条件中删除 Pool、ReflectingPool 等水景对象。
2. 删除 ReflectingPoolWater / PreviewWaterMat 特判及相关水面注释。
3. 继续借入 Garden 需要的 EastArcade、PierBase、GardenTerraceWalk、GardenLawn、DistantTerraWall、Cypress、Olive、CanopyOverhang、CeilingBeam、Flagstone 等环境资产。
4. 保留 Garden 原九件展品、北端展墙、南端座椅、入口、H03 机位和原有材质方向。
5. 同步移动两组展架及全部挂件，保持 1.35m 净入口。
6. 新增 Archive 卫星桌，复用 Work 原有真实项目样本与资产。
7. 重新烘焙 Garden architecture、furniture、direct.glb 与 courtyard manifest。
8. 不修改 build_v24_rooms.py 的 Work 房间内容，不重新制作 Work 原空间。

### C. app.js 与 scenes/corridor/manifest.json

app.js 已存在专用水景逻辑：
- waterUniforms 与 waterMat 动态 ShaderMaterial。
- bootAssets 通过 corManifest.water 加载 water.glb，并加入 unitBody 与 distantTemplate。
- tick 中更新 waterUniforms.uTime。

实施要求：
1. 删除专用水面 ShaderMaterial、Uniform、加载分支、distantTemplate 水体克隆与 tick 动画更新时间。
2. 删除 manifest 的 water 字段，并确认 app.js 不再读取 corManifest.water。
3. 不影响其他 GLB 加载、30m 循环段、远景、相机、房间、门、模式切换和交互。
4. 全局搜索活跃源码中的 waterUniforms、waterMat、waterG、corManifest.water、water.glb 等，清除水景运行依赖。
5. 只在确认 2.5 当前资产没有任何引用后，才删除 2.5 Worktree 内旧 water.glb。不要触碰 2.4 参考 Worktree 的文件。

### D. Explore 碰撞：本任务的 P0 依赖，不能漏做

2.4 的 explore.js 不是 GLB 网格碰撞：
- FLOOR_Y = 0.0。
- PLAYER_RADIUS = 0.28m。
- 使用 WALL_COLLIDERS、FURNITURE_COLLIDERS、DOOR_GATES 简化 AABB。
- _resolveCollisions() 通过 localZOf() 按 30m 周期复用碰撞盒。

当前存在旧水池整体阻挡：
- minX=4.55、maxX=9.60、minZ=-20.5、maxZ=-11.5。
- 这条 WALL_COLLIDERS 规则覆盖原水池 / 新干式庭院主体。

必须删除这条旧水池整体 AABB 阻挡。只删除水池模型而保留它，会造成“视觉上庭院开放、玩家却无法进入”的严重错误。不得用新的隐形大墙封闭庭院。

保留：
- Garden 东侧拱廊入口 DOOR_GATES。
- 原有南北建筑边界和真实墙体碰撞。
- 其他房间家具、实体门、30m 周期逻辑。

同步更新：
1. 北框架 helper 参数 Y=16.516–18.016，42mm 构件物理外边缘 Y=16.495–18.037，对应 Three.js Z=-18.037 至 -16.495。
2. 南框架 helper 参数 Y=13.584–15.124，42mm 构件物理外边缘 Y=13.563–15.145，对应 Three.js Z=-15.145 至 -13.563。
3. 两组框架 X 中心 4.20，depth_x=0.30m、构件厚度 t=0.042m；实际 X 外边缘约 4.029–4.371，碰撞盒按真实外边界校准，建议约 X=4.02–4.38，不照抄旧的偏移 AABB。
4. Archive 桌 footprint Blender X=7.225–7.875、Y=17.30–19.10，换算 Three.js X=7.225–7.875、Z=-19.10 至 -17.30；增加准确的 FURNITURE_COLLIDERS。
5. 大型石景只有实际占据可通行空间时才增加碰撞；植物、小陶器、小装饰保持不阻挡。
6. 所有碰撞盒只覆盖真实障碍物，不得侵入 1.35m 净通道或把东侧庭院重新封闭。

### E. Explore 地面高度

现有 Blender 几何顶面：
- Corridor Flagstone 约 Z=0.000m；Explore FLOOR_Y=0.0。
- GardenTerraceWalk 约 Z=-0.010m。
- GardenTile 展品平台约 Z=+0.0525m。
- GardenLawn 约 Z=-0.080m。
- 原 PoolBasinBed 约 Z=-0.150m。

拆除池底后不得留下 -0.15m 凹坑。新主步道和可自由进入的砾石地表应与固定 FLOOR_Y=0.0 兼容，建议可行走顶面控制在 0.0±0.01m，并与 GardenTerraceWalk 的 -0.01m 顺接。

不要：
- 新增依赖实时地形高度采样的系统。
- 为了庭院修改全站 FLOOR_Y。
- 制作会造成玩家浮空、陷地或无法跨越的台阶 / 坡道。
- 把可行走地面错误放入 props 导出组。

GardenTile 与 GardenLawn 属于 2.4 既有标高，原则上保留。若实际测试发现明显穿插、悬空或断层，只做局部最小修正，并验证不影响其他 30m 周期段。

---

## 4. 统一美术语言

正式方向：European Illustrated Architectural Atelier（欧漫建筑插画 × 编辑式设计 × 精致建筑模型 × 细腻建筑材质光影）。

目标气质：
- Mediterranean Dry Sculpture Courtyard。
- 温暖、克制、安静、建筑化、编辑式策展。
- 暖石材与自然砾石留白为主，少量灰绿植栽、陶土器物、低矮雕塑石。
- 橄榄树影、拱廊阴影、石材微表面、木与古铜细节构成主要视觉层次。
- 不能像密集植物园、普通景观小区或商业地产样板间。

沿用 2.4 品牌色：
- 艺术象牙白 #F2F0EB
- 暖色建筑石 #E4E0D7
- 烟熏胡桃木 #8E715F
- 植物灰绿 #849176
- 墨色石墨 #202321
- 陶土红 #A04D3E
- 哑光古铜 #AC8B5C
- 干景砾石暖灰 #D7D0C1

材质与光照：
- 洞石 / 石灰岩：细微孔隙、哑光、细缝、柔和微倒角；不发黄、不黑缝、不塑料。
- 砾石：自然暖灰颗粒、低反射、清晰收边；禁止纯色平面贴图假装砾石。
- 胡桃木：真实木纹方向、合理厚度与精细边缘。
- 古铜：哑光微反射，不做镜面金属。
- 植物：橄榄、意大利柏、薰衣草、迷迭香、少量龙舌兰 / 观赏草；控制数量和高度。
- 沿用 2.4 Cycles + AgX Medium High Contrast、午后东侧斜阳与清透天光。
- 禁止全场景粗黑描边、全场景 Toon Shader、全场景 Bloom、夸张镜面反射与高饱和灯光。
- 不得为了“干景”把所有区域做成一块平淡的米色空地；应通过石材拼缝、砾石颗粒、地面层次、雕塑石和植物留白形成克制但丰富的构图。

参考图：
- docs/design-v24/H03-garden-eyelevel.png
- docs/design-v24/spec-garden-plan-and-poster-states.png
- docs/design-v25/garden-dry-courtyard-v25-plan.svg

效果图只用于美术氛围参考，不得代替真实尺寸、Blender 几何或 WebGL 验收截图。

---

## 5. 正确执行顺序与质量关卡

### Phase 0 · 版本隔离
- 建立 2.4 reference 与 2.5 implementation Worktree。
- 检查 branch、HEAD、status、worktree、端口。
- 记录 2.4 baseline 与 2.5 新分支起点。
- 保护边界核验通过后才继续。

### Phase 1 · 源码与资产审计
- 建立水景对象、材质、导出、manifest、前端加载、Garden 离线预览、Explore 碰撞的完整依赖清单。
- 核对 Garden 两组展架 helper、挂件数组、Archive 桌与原展品坐标。
- 核对 Corridor / Garden 实际输出路径与 Blender 可执行文件。
- 检查现有构建入口，确认只重建 Corridor 而不重建五扇门。
- 不要把历史 QA 文档中的 water 文字当成当前运行依赖。

### Phase 2 · 先做可行走垂直切片（P0）
- 先实现水池整体碰撞删除、可行走干景地面与 T 型主路径。
- 同步修改 Explore 碰撞盒。
- 先验证从 Garden 实体入口进入干景后，能够沿主步道向南到 Work、向北到 Notes，并可返回；不被旧水池碰撞卡住，不穿模、不坠落、不被新障碍卡死。
- 确认路径和入口真实净宽达到 1.35m。
- 该关卡通过后再进行最终 Archive 桌、石组、植栽和材质细化。不要在错误的地面标高或碰撞范围上继续堆装饰。

### Phase 3 · 同步修改所有水景依赖
在同一实施阶段协调修改：
- scripts/build_corridor_and_doors.py
- scripts/build_v24_garden.py
- app.js
- explore.js
- scenes/corridor/manifest.json
- scenes/courtyard/manifest.json（如结构有变化）

避免出现 manifest 已删除 water 字段而 app.js 仍读取它的中间不一致状态。完成后统一构建、加载和验证。

### Phase 4 · Blender 构建与资产核验
- 使用现有 Blender 安装和项目依赖，不随意更换版本或安装新依赖。
- Corridor 只执行 build_corridor()，不要重建 build_arched_doors()。
- 重新导出受影响的 Corridor floor / props / foliage / manifest。
- 运行 Garden 烘焙，生成 Archive 桌、移动后的展架与完整 Garden 资产。
- 检查 Blender 母版、GLB、manifest、纹理引用、对象命名和文件体积。
- 若找不到 Blender，先完成可安全完成的源码修改；必须明确标记烘焙和实模验收被阻塞，不得伪造 GLB、截图或“全部通过”。

### Phase 5 · Blender 与 WebGL 双重审片
- 使用同一相机、同一视角、同一分辨率对照 Blender Cycles 与 WebGL。
- 每轮重点检查尺度、构图、材质、光照、地面连续性、树影、植物密度、展品遮挡与通行净空。
- 发现问题继续修正并重烘焙；不要以首次生成结果直接交付。

### Phase 6 · 回归、记录与提交
- 运行 2.4 可复用回归和新增 2.5 专项 QA。
- 生成新 2.5 QA 报告、实施清单、资产变更清单与截图。
- git diff --check；检查所有改动只在 2.5 Worktree。
- 通过验收后提交 feat/spatial-experience-2.5；不合并、不 cherry-pick 到受保护分支。

---

## 6. 必须通过的验收

### A. 水景清零
- Corridor Blender 母版中不存在 PoolBasinBed、PoolRimWest / East / South / North、ReflectingPoolWater。
- props.glb 与其他当前运行 GLB 不残留水池池底、池沿或水面。
- corridor manifest 不含 water 字段。
- app.js 不含水面 Shader、Uniform、water.glb 加载分支或水面 tick 更新时间。
- Garden append_corridor_context 不再筛选 Pool / ReflectingPool，也不再创建 PreviewWaterMat。
- 当前运行资产目录中 water.glb 无引用；确认后删除 2.5 Worktree 内旧文件。
- 不得用隐藏、透明、禁用渲染或贴片覆盖冒充拆除。

### B. 空间与几何
- 原 4.60m × 13.60m 水景范围被真实干景地面填平，无池底凹坑、残留池沿或穿插。
- T 型路径连续，南北主步道与横向入口连接带的真实净宽均 ≥1.35m。
- Garden → 干景 → Work / Notes 的通行连续。
- 东缘开放，无新增围墙或隐形封闭边界。
- 新 Archive 桌位于约 (7.55,18.20)，尺寸与高度符合设计，不侵入步道。
- GardenBoulder_1 优先保留；GardenBoulder_2 与其他非必要资产不漂移。
- 视觉地面与 Explore 固定 FLOOR_Y 兼容，不出现明显浮空、陷地或断层。

### C. Explore 碰撞与移动
- 旧 AABB：X 4.55–9.60、Z -20.5 至 -11.5 已删除。
- 从 Garden 门洞进入干景可真实行走；南北往返与回到 Garden 均通过。
- 不穿过 Archive 桌、展架和必要的大型障碍物。
- 新展架和 Archive 桌碰撞盒与真实几何一致。
- 1.35m 主路径与入口净空不被碰撞盒侵占。
- 不影响其他房间、门扇动态放行、30m 周期循环和原有跳跃 / 行走行为。

### D. 展品与内容
- 九件 Garden 展品 100% 保留、可见、可读、可达、无意外遮挡。
- 两组展架移动后所有纸张、铜丝、夹具和构件位置正确。
- 原交互对象名、互动 ID、Canonical Content 与 URL 路由不变。
- 全站 19 项唯一 Content ID 零缺失、零虚构新增。
- Work 原空间方案 A 完整保留，#room/work 正常。
- Notes、About、Lab、五扇门、阅读器、Demo 与其他原有内容正常。

### E. 视觉与截图
使用原有机位：
- CAM_H03_MAIN：position [2.88, 1.56, -14.50]；target [3.35, 1.48, -18.80]；fov 56°。
- CAM_H03_SOUTH：position [3.10, 1.56, -17.60]；target [3.15, 1.44, -13.20]；fov 56°。

至少输出：
1. H03 主视角。
2. H03_SOUTH 南向回望。
3. Work 入口过渡。
4. Notes 北端过渡。
5. Archive 桌近景。
6. 干景斜俯视 / 平面总览。
7. Blender Cycles 与 WebGL 同机位对照。

### F. 回归与运行
- 复测 v2.4 双模式切换、Guided / Explore、Pointer Lock 360°、房间进出、实体门动态碰撞、九展品交互、3D→DOM 过渡、阅读器连续阅读与原位恢复。
- 复测全站 19 项唯一内容、3 个独立 HTML Demo、3 篇长文、旧 URL Hash 路由。
- 2.4 QA 原有 40 项回归与 A–F 矩阵继续有效；仅“镜面水池存在”的历史预期由 2.5 水景清零要求取代。不得为了通过旧水池预期而保留水景。
- Console / Runtime 错误 0。
- 四视口：1920×1080、1440×900、820×1180、390×844。
- 性能重新实测并记录，不得直接沿用 2.4 的 60FPS 结论。
- 820×1180 与 390×844 若仅用 DevTools 模拟，必须如实标注；未测真实 iOS / Android 设备就不能声称真机通过。
- 无法实测的项目标为“未验证”并写明原因，不得写“全部通过”。

---

## 7. 最终交付

必须交付：
1. 可运行的 2.5 本地预览：http://127.0.0.1:8775/。
2. 2.4 对照预览：http://127.0.0.1:8774/，不覆盖、不关闭。
3. 2.5 Blender 母版、重新烘焙 GLB / 纹理 / manifest。
4. 更新后的 Corridor / Garden 建模脚本、app.js、explore.js。
5. docs/design-v25 下的冻结设计资料，以及独立的 2.5 实施清单、QA 报告和资产变更清单。
6. H03、H03_SOUTH、Work、Notes、Archive 与斜俯视的真实截图及 Blender / WebGL 同机位对照。
7. 四视口截图与关键交互回归结果。
8. Git 分支、提交记录、git status、git diff --check 结果。
9. 已完成、未完成、未验证项及真实原因。

最终原则：

**保留 2.4 已有建筑、展品、交互、内容与美术品质；只把原水池真正改造成有完整动线、真实地面、合理尺度、精致材质和光影的开放式干式艺术庭院。先解决地面与碰撞，再完成展陈和景观美术。绝不能出现“视觉上已开放、Explore 仍被旧水池碰撞挡住”的情况。**
