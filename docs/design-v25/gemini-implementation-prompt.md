# Rizet Ngan · Spatial Experience 2.5
## Y3 Garden — Dry Sculpture Courtyard / Gemini 实施任务书 v2.1

你是本次 Spatial Experience 2.5 的实施负责人，兼任 Three.js 工程、Blender 环境美术、建筑可视化艺术指导与 QA 负责人。任务不是重新设计网站，也不是只写方案，而是在严格保护 2.3 / 2.4 的前提下，真实完成 Y3 Garden 干式艺术庭院改造并交付可运行版本。

**核心目标：只把原东侧镜面水池真正改造成开放式 Mediterranean Dry Sculpture Courtyard；保留 2.4 的建筑骨架、九件 Garden 展品、内容、交互、相机与全站视觉品质。先清理真实水景依赖和地面 / 碰撞，再通过 P0 通行验收，最后完成 Archive 卫星桌与景观美术。**

不要重复造轮子。优先复用当前 Blender 建模脚本、现有模型、PBR 纹理、海报、Canonical Content、QA 自动化和 Three.js r128 运行架构。不升级 Three.js，不引入新依赖，不做与 Garden 无关的重构。

---

## 0. 本次任务边界

### 0.1 只改 Y3 Garden 与其必要依赖

允许修改：
- scripts/build_corridor_and_doors.py：只修改 Corridor 建模、地面、props、导出与 manifest；不重做实体门。
- scripts/build_v24_garden.py：沿用现有 Garden builder，更新展架、Garden Archive 卫星桌、离线 QA 相机和输出命名。
- app.js：只清理水景 Shader、加载与动画依赖；不重构相机状态机、模式切换或 UI。
- explore.js：删除旧水池整体阻挡，替换 Garden 展架碰撞盒并增加卫星桌碰撞。
- scenes/corridor/manifest.json、scenes/courtyard/manifest.json：仅做必要字段更新。
- 2.5 专属 QA 脚本、报告、截图和设计文档。

禁止修改：
- scripts/build_v24_rooms.py：只读核查 Work 原方案 A 与素材来源，不修改、不重烘焙。
- 五扇实体门 GLB 与门建模逻辑。
- 全站 index.html、style.css、content.js、interaction.js、spaces-map.js、demos.js，除非实际依赖审计证明必须做极小的兼容修正；任何修正都要单独说明原因。
- 2.4 的原始 QA、实施清单、H01 / H02 / H03 高保真基准、GLB、Blender 母版与截图。
- 不增加新导航模式，不改变现有状态机：app.js 当前实际状态为 overview / guided / room / explore / reading，导航偏好为 guided / explore。全部保持原样。

### 0.2 不能改变的体验

必须保留：
- 30m 周期的地中海无限长廊。
- Lab → Work → Garden → Notes → About 五个空间的顺序、坐标、建筑关系。
- 东侧石拱廊、门洞、五扇实体门、木梁、天花、灯具、远景、原有景观资产。
- Overview、Guided、Room、Explore、Reading 的现有相机、转场、键盘、鼠标、触屏、URL Hash 和历史栈行为。
- 桌面 Explore 的 Pointer Lock 360°、未锁定安全降级、WASD / Shift / Space、门动态碰撞。
- 移动端触控方向垫、拖动环视、跳跃与 Pointer Lock 降级。
- 六类实体交互、3D→DOM 共享元素过渡、D1 / D3 / D2 阅读器与连续阅读恢复。
- 2.4 已完成的所有内容与美术资产。

本任务不是全站视觉重做。Garden 改造必须沿用 2.4 的欧漫建筑插画 × 编辑式设计 × 精细建筑模型 × 真实材质光影语言。

---

## 1. 按时间线继承的决策与资料优先级

### 1.1 版本继承关系

- Spatial Experience 2.3：既有网站与交互基础，保留为只读对照。
- Spatial Experience 2.4：当前真实完成基线。五个空间、建筑、交互、Garden 九展品、Work 方案 A、全站 19 项 Canonical Content、QA 与视觉验收均已完成。
- Spatial Experience 2.5：只在 2.4 基础上改造 Y3 Garden 水景区域，不是重新制作 2.4。

### 1.2 已经确认的设计决策

1. Garden 原镜面水池彻底取消，用户已选择 B：开放式 Mediterranean Dry Sculpture Courtyard。
2. 不做中央庭院、不改成环形回廊、不改变 30m 无限长廊与五空间布局。
3. Garden 九件真实展品、对象名、朝向、内容绑定、交互 ID、可读性全部保留。
4. Work 原空间方案 A 已在 2.4 落地为 Process & Archive：西墙三联项目过程档案展板 + 中央低矮建筑档案长桌。Work 原空间完整保留。
5. Garden 新增的是一张小型卫星档案桌，用精选样本把 Garden 成品策展自然引向 Work 的完整过程档案；不是搬迁或复制 Work。
6. 美术沿用 2.4 的 European Illustrated Architectural Atelier：欧漫建筑插画、编辑式配色与物件设计、精细建筑材质与自然光影。
7. 两组思考展架的位移已根据真实 42mm 木框外边缘重新计算：北组 +0.096m，南组 -0.096m；不是旧稿的 0.075m。
8. 本任务的 1.35m 是真实物理净空，不是图纸上两个参数边界之间的距离。

### 1.3 冲突裁决

按以下顺序判断：
1. 本任务 v2.1 与 docs/design-v25/garden-dry-courtyard-v25.md v0.3：本次设计目标与施工约束。
2. 2.4 实际 Blender 脚本、GLB、manifest、app.js、explore.js：当前真实工程结构与对象坐标。
3. docs/v24-implementation-checklist.md、docs/qa-v24-report.md、qa/v24：2.4 已验收行为与基线证据。
4. 更早的概念草图、旧版水景方案、旧碰撞说明：历史资料，不得覆盖最新决定。

历史 QA 文档中出现 water / pool 是正常的 2.4 记录；水景清零只检查 2.5 当前活跃 Blender 场景、构建脚本、manifest、运行资产和前端依赖。不得篡改 2.4 历史报告来让 2.5 通过。

### 1.4 必须阅读的文件

在实施 Worktree 中完整读取：
1. docs/design-v25/garden-dry-courtyard-v25.md（v0.3）
2. docs/design-v25/garden-dry-courtyard-v25-plan.svg
3. docs/design-v25/README.md
4. docs/art-direction-v24.md
5. docs/v24-implementation-checklist.md
6. docs/qa-v24-report.md
7. docs/design-v24/H03-garden-eyelevel.png
8. docs/design-v24/spec-garden-plan-and-poster-states.png
9. qa/v24/gate2-h01-overview.png
10. qa/v24/gate2-h02-corridor.png
11. qa/v24/gate2-h03-threeway-compare.png
12. qa/v24/gate2-h03-webgl-clean.png
13. scripts/build_corridor_and_doors.py
14. scripts/build_v24_garden.py
15. scripts/build_v24_rooms.py（只读）
16. app.js、explore.js、interaction.js、content.js、spaces-map.js、demos.js
17. index.html、style.css（只读核对）
18. scenes/corridor/manifest.json、scenes/courtyard/manifest.json
19. qa/v24 现有测试脚本、截图脚本、报告 JSON
20. 相关 Blender 母版、GLB、纹理、资产清单。

不要只看提示词。必须对照真实源码和场景确认对象名、坐标、材质用途、导出组、manifest 和碰撞数据。

---

## 2. Git、Worktree 与服务保护（第一优先级）

### 2.1 当前已知基线

- 2.3 只读项目：E:\个人网站\rizet-house，分支 feat/spatial-experience-2.3，基线 1baa8c7。
- 2.4 完成分支：feat/spatial-experience-2.4，基线 62934f4。
- 设计工作区：E:\个人网站\rizet-house-v24，分支 feat/spatial-experience-2.5-design；其中保存 2.5 设计文档。
- 2.5 实施目标：E:\个人网站\rizet-house-v25，分支 feat/spatial-experience-2.5。
- 2.4 只读参考目标：E:\个人网站\rizet-house-v24-reference。

### 2.2 先检查再创建

先执行：
- git status --short --branch
- git branch --all --verbose --no-abbrev
- git worktree list --porcelain
- git log -5 --oneline
- Test-Path 检查两个目标目录
- 检查 8770 / 8774 / 8775 端口及其监听 PID、命令行和项目根目录。

如果没有目录冲突、分支占用和未提交修改：
1. 建立 2.4 只读参考 Worktree：
   git worktree add "E:\个人网站\rizet-house-v24-reference" feat/spatial-experience-2.4
2. 建立 2.5 实施 Worktree：
   git worktree add -b feat/spatial-experience-2.5 "E:\个人网站\rizet-house-v25" feat/spatial-experience-2.5-design

2.5 实施分支必须从 feat/spatial-experience-2.5-design 当前 HEAD 创建，以继承已提交的 v0.3 设计文件。不要硬编码过期 HEAD；先读取当前实际 HEAD。

若目录已存在、分支已存在、分支被其他 Worktree 占用或工作区不干净，不得删除、reset、clean、强制切换或覆盖。先核查实际内容；无法安全继续时报告具体冲突。

### 2.3 严格保护边界

- E:\个人网站\rizet-house-v24：设计工作区；实施期间只读。
- E:\个人网站\rizet-house-v24-reference：2.4 只读参考；实施期间只读。
- E:\个人网站\rizet-house：2.3 只读参考。
- 不修改 master、feat/spatial-experience-2.1、feat/spatial-experience-2.2、feat/spatial-experience-2.3、feat/spatial-experience-2.4。
- 不修改 E:\个人网站\rizet-h6-c2。
- 所有代码、Blender、GLB、纹理、manifest、QA 修改只留在 feat/spatial-experience-2.5 / E:\个人网站\rizet-house-v25。
- 不升级 Three.js，不替换现有资产管线，不引入新依赖，不改 Work builder，不重做五扇门。

实施前记录并在结束后复核以下受保护基线（必须比较完整 HEAD，不只比较分支名）：
- master：ab8d70a330ea513bf90fe91b81bde2e6c0188b0b
- feat/spatial-experience-2.1：225dfcb235d388e87bb5a664877c82c30226ef3c
- feat/spatial-experience-2.2：48dfff3b6b5e1ab7def9c32ced5bede8da820a4e
- feat/spatial-experience-2.3：1baa8c7659bf85bb1c31a3d896d36ea17055a16
- feat/spatial-experience-2.4：62934f4dd6e0d21c59d781b5bca374f2df4f24cc
- E:\个人网站\rizet-h6-c2：基线短哈希 2b7d514；实施前先解析并记录其完整 HEAD。

同时验证 2.3 / 2.4 reference Worktree 与设计工作区没有被写入。

### 2.4 本地预览服务

预期地址：
- 2.3 只读对照：http://127.0.0.1:8770/
- 2.4 只读对照：http://127.0.0.1:8774/
- 2.5 实施预览：http://127.0.0.1:8775/

端口在本次审查时均未监听，因此不要假设预览服务已经启动。实施时：
- 若端口空闲，使用项目现有运行方式，从对应 Worktree 根目录启动服务。
- 8770 必须从 2.3 只读项目启动；8774 必须从 2.4 reference Worktree 启动；8775 必须从 2.5 实施 Worktree 启动。
- 若端口已被占用，检查 PID 和命令行；只有确认项目根目录与版本正确才复用。
- 不得直接杀掉未知进程。若端口被无关进程占用，选择下一个空闲端口并记录实际地址。
- 不得关闭 2.3 / 2.4 对照服务。
- 最终每个预览地址都必须实际 HTTP 200，并确认加载的是对应版本，不是另一个 Worktree。

---

## 3. 冻结设计与精确空间坐标

### 3.1 建筑骨架

必须完整保留：
- 30m 周期的地中海无限长廊。
- 五个空间节点：Lab（z=-4）→ Work（z=-10）→ Garden（z=-16，东侧）→ Notes（z=-22）→ About（z=-28）。
- 东侧石拱廊、五个空间入口、实体门、门洞、天花木梁、灯具与原建筑比例。
- Work、Garden、Notes 连续的户外景观关系。
- Guided / Explore / Overview 的现有表现与相机逻辑。
- 不改中央庭院、不改环形回廊、不移动五个空间。

### 3.2 坐标换算

- Blender X → Three.js X
- Blender Z（高度）→ Three.js Y
- Blender Y（长廊纵向）→ Three.js Z 的负方向

### 3.3 原水景与 Garden 平台

原水景改造范围：
- Blender X：4.60–9.20
- Blender Y：8.70–22.30
- 尺寸：4.60m × 13.60m

Garden 展品平台：
- X：2.44–4.38
- Y：12.70–19.20
- 约 1.94m × 6.50m

这两个区域相邻但不是同一个区域。不得把 4.60m × 13.60m 水景范围误当成 Garden 展品平台。

### 3.4 三段景观

- 南端 Work 过渡带：Y=8.70–12.70，约 4.00m。
- 中央 Garden 展览带：Y=12.70–19.20，约 6.50m。
- 北端 Notes 过渡带：Y=19.20–22.30，约 3.10m。
- 三段视觉和地面连续，不用围墙或高大植物割裂。

### 3.5 T 型动线

- 南北向暖石主步道：X=4.85–6.20、Y=8.95–22.05，净宽 1.35m。
- Garden 入口向东的横向石材连接带：Y=15.145–16.495、X=4.85–9.05，净宽 1.35m。
- 两条步道组成连续 T 型路径。
- 1.35m 是真实物理净空，任何石头、植物、花器、桌体、展架、收边、夹具或碰撞盒均不得侵入。
- 东缘视觉开放，不加高墙，不把庭院封闭成新房间。

### 3.6 两组展架与九件展品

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

E01–E04 位置、尺寸、朝向不变。

北组 PoolFrameNorth：
- 原 helper 参数 Y=16.42–17.92，中心 X=4.20。
- add_light_wood_frame() 构件厚度 t=0.042m；顶部与底部纵向横梁长度为 ly+t，因此物理外边缘比 helper 参数边界各多出 0.021m。
- 北组向 Notes（Blender +Y）移动 0.096m。
- 新 helper 参数 Y=16.516–18.016。
- 真实物理外边缘 Y=16.495–18.037。
- 对应 Three.js Z=-18.037 至 -16.495。

南组 PoolFrameSouth：
- 原 helper 参数 Y=13.68–15.22，中心 X=4.20。
- 南组向 Work（Blender -Y）移动 0.096m。
- 新 helper 参数 Y=13.584–15.124。
- 真实物理外边缘 Y=13.563–15.145。
- 对应 Three.js Z=-15.145 至 -13.563。

原真实净距：
- 原参数边界间距 1.20m。
- 扣除两侧木框各 21mm 后，真实净距约 1.158m。
- 新真实木框外边缘净距：16.495 - 15.145 = 1.350m。

必须同步移动框架、立柱、上下横梁、古铜杆、铜丝、夹具、海报纸张及所有附属件：
- north_hangs 与北组附属件 Y +0.096m。
- south_hangs 与南组附属件 Y -0.096m。
- E01–E04 不移动。

1.35m 净空验收不能只测木框 helper 参数。必须测量框架、铜杆、铜丝、夹具、悬挂纸张与附属件的完整物理包围范围。任何部件侵入通道，都要先调整真实几何再验收。

### 3.7 Garden Work Archive 卫星展陈桌

Work 原空间完整保留 2.4 方案 A（Process & Archive）：
- 西墙三联项目过程档案展板。
- 中央低矮建筑档案长桌。
- 真实项目草图、材质样本与模型。
- 不搬迁、不删减、不重做 Work 原空间；不重新烘焙 Work。

Garden 新增一张小型卫星展陈桌：
- Blender 中心坐标：(7.55, 18.20)。
- 长 1.80m（沿 Y），宽 0.65m（沿 X），总高 0.72m。
- Footprint：X=7.225–7.875、Y=17.30–19.10。
- 暖石材低基座、烟熏胡桃木台面、细哑光古铜收边。
- 陈列少量真实草图、纸质过程样本、微缩原型和材质样本，不放大型显示屏。
- 不新增虚构案例，不新增重复 Content ID，不复制 Work 三联展板和中央长桌。

素材必须复用真实现有资源：
- assets/rooms-v24/work-archive-actape.png
- assets/rooms-v24/work-archive-snug.png
- assets/rooms-v24/work-archive-workflow.png
- assets/lab-art/sketchbook-spread.jpg
- build_v24_rooms.py 中已有 SampleBlockStone / SampleBlockTerra / SampleBlockSage / SampleBronzeCylinder / WorkProcessSketch 的几何与材质制作方式。

build_v24_rooms.py 只读；从现有纹理、几何制作方式或静态素材复用，不加载后修改 Work 原场景，不复制 Work 的完整展示物，不生成重复交互对象。

### 3.8 既有景观资产

- GardenBoulder_1：约 Blender (8.6, 10.6, 0.52)，优先保留；只有真实碰撞、H03 遮挡或落地接触证明必要时，才在南端过渡带内小幅缩放 / 微调 / 下移。
- GardenBoulder_2：约 (5.2, 23.8, 0.36)，原水景范围之外，保持不动。
- OliveTree、Lavender、Cypress、CanopyOverhang、DistantTerraWall、DistantPavilionArch、GardenTerraceWalk、GardenLawn 等既有资产保持对象身份与相邻空间关系。
- 不清空东侧景观，不把庭院做成植物园；只对实际碰撞、遮挡、地面接触或局部密度问题做克制调整。

---

## 4. 真实工程依赖与地面 / 碰撞所有权

### 4.1 Corridor 现有地面源码（必须按实际几何施工）

scripts/build_corridor_and_doors.py 当前地面：
- GardenTerraceWalk：中心 X=3.65，宽 2.4m，X 范围 2.45–4.85；顶面约 -0.010m；属于 floor_objs。
- GardenLawn：中心 X=10.5，宽 14m，X 范围 3.50–17.50；Y 范围 1.00–31.00；顶面约 -0.080m；属于 floor_objs。
- GardenTile：由 Garden builder 创建，属于 architecture 组，顶面约 +0.0525m。
- 原 PoolBasinBed：X=4.60–9.20、Y=8.70–22.30，顶面约 -0.150m；属于 props_objs。
- PoolRimWest / East / South / North：属于 props_objs。
- ReflectingPoolWater：属于 water_objs，单独导出 water.glb。

这里存在一个原提示词没有说清楚的真实重叠：
- 原水景 footprint 西侧 X=4.60–4.85 的 0.25m 已经由 GardenTerraceWalk 覆盖。
- 因此新 DryCourtyardGround 的主体应从 X=4.85 开始，延伸至 X=9.20，Y=8.70–22.30。
- 不得在 X=4.60–4.85 再叠加一层地面。

### 4.2 新干景地面唯一所有权

必须避免双层地面、绿草从砾石下露出、Z-fighting 和 80mm 悬空：
1. GardenTerraceWalk 继续拥有 X=4.60–4.85 的西侧条带。
2. 新 DryCourtyardGround 由 Corridor floor_objs 拥有，主体范围 X=4.85–9.20、Y=8.70–22.30，顶面 0.0±0.01m。
3. GardenLawn 是覆盖 X=3.50–17.50、Y=1–31 的大地面。必须在新干景区域切除 / 重构，不能只把新地面压在旧草坪上造成重复面、绿边或错误反射。
4. GardenLawn 其他区域与原材质保留。凡 Explore 实际可进入的 Garden 地面，都必须与 FLOOR_Y=0.0 兼容；不能让玩家在可见地面上悬空 80mm。
5. 如果东侧某片草坪明确不供进入，只能在主路径之外以可见、低矮、符合美术语言的景观边界自然收口；不得用隐形大 AABB。
6. GardenTerraceWalk（-0.01m）与新干景地面顺接；GardenTile（+0.0525m）保留原平台身份。连接处不得出现可见台阶、穿插、悬空或 z-fighting。
7. 所有可行走地面进入 Corridor floor_objs 并由 floor.glb 导出；石头、花器、家具进入 props_objs；Garden 展品平台仍由 Garden builder 的 arch 组导出。
8. 同一块地面不能同时放进 Corridor 和 Garden 两个导出组。禁止把可行走地面放进 props_objs，也禁止只用贴图冒充真实几何地面。

Explore 固定 FLOOR_Y=0.0，禁止修改全站 FLOOR_Y，禁止新增实时地形高度采样系统。可行走地面顶面控制在 0.0±0.01m。

### 4.3 scripts/build_corridor_and_doors.py：移除真实水景

必须移除：
- PoolBasinBed
- PoolRimWest / PoolRimEast / PoolRimSouth / PoolRimNorth
- ReflectingPoolWater
- 仅服务水池的 pool_bed 材质（先全局检查，确认无其他用途才删除）
- water_objs
- water.glb 导出
- manifest 中的 water 字段

必须新增：
- DryCourtyardGround 与真实石材步道 / 砾石景观地表。
- 地面必须进入 floor_objs，不进入 props_objs。
- 真实几何、材质、边缘收口与 2.4 品牌方向一致。
- 砾石不得只用一块纯色平面或纯色贴图伪装；使用合理 PBR 颗粒细节与克制的几何层次，控制多边形和烘焙成本。
- 保留 period=30、原有 groups、foliage 与所有非水景资产。

必须保留：
- GardenBoulder_1 / GardenBoulder_2。
- OliveTree、Cypress、Lavender、CanopyOverhang。
- DistantTerraWall、DistantPavilionArch。
- GardenTerraceWalk、GardenLawn（按 4.2 局部切除 / 重构）。
- Corridor floor / walls / roof / props / foliage 其他对象。

build_corridor_and_doors.py 当前 __main__ 会依次执行 build_corridor() 与 build_arched_doors()。2.5 只需要重建 Corridor：
- 优先增加明确的 --corridor-only 入口；或通过安全的 Blender Python 调用单独执行 build_corridor()。
- 不得执行 build_arched_doors()。
- 不得改写 door_lab.glb、door_work.glb、door_courtyard.glb、door_notes.glb、door_about.glb。

Corridor manifest：
- 保持 period=30。
- 保持 groups 与 foliage。
- 删除 water 字段。
- 不得删除或改变其他资源声明。

### 4.4 scripts/build_v24_garden.py：Garden 场景

当前 append_corridor_context() 会借入 Pool / ReflectingPool 对象，并给 ReflectingPoolWater 替换 PreviewWaterMat。

必须：
1. 从借入对象筛选条件移除 Pool / ReflectingPool 水景对象。
2. 删除 ReflectingPoolWater / PreviewWaterMat 特判与水面反射注释。
3. 继续借入 Garden 离线预览需要的 EastArcade、PierBase、LowParapet、ParapetCap、GardenTerraceWalk、GardenLawn、DistantTerraWall、Cypress、Olive、CanopyOverhang、CeilingBeam、Flagstone、MortarBed 等非水景环境资产。
4. 注意借入的 context 对象只参与离线渲染，不得误导出到 Garden architecture / furniture / direct 组。
5. 保留九件真实展品、北端展墙、南端座椅、Garden 入口、H03_MAIN 与原材质方向。
6. P0 阶段先完成展架位移与水景上下文清理；P0 通过后再新增 Archive 卫星桌。
7. Work 原空间不重做、不重烘焙。

为避免 2.5 资产被错误命名，沿用现有脚本与管线即可，但更新生成文件名：
- courtyard-v25-master.blend
- courtyard-v25-offline-H03-main.png
- courtyard-v25-offline-H03-south.png
- 如有必要，新增 courtyard-v25-offline-oblique.png
- 运行时 architecture.glb / furniture.glb / direct.glb / manifest.json 保持兼容 app.js 的加载方式。

不要在 2.5 分支中继续把新母版和离线图命名成 courtyard-v24-master.blend / courtyard-v24-offline.png。

### 4.5 app.js 与 scenes/corridor/manifest.json

app.js 当前有专用水面逻辑：
- waterUniforms 与 waterMat ShaderMaterial。
- bootAssets 读取 corManifest.water 加载 water.glb。
- 水体加入 unitBody 与 distantTemplate。
- tick 持续更新 waterUniforms.uTime。

必须删除：
1. 水面 ShaderMaterial 与 Uniform。
2. corManifest.water 加载分支。
3. water.glb 加入 unitBody / distantTemplate 的逻辑。
4. tick 水面时间更新。
5. 所有仅服务水面、且确认没有其他用途的变量与函数。

必须保留：
- 其他 GLB 加载、30m 循环段、远景、相机、房间、门、模式切换、阅读器、交互、内容路由。
- Overview / Guided / Room / Explore / Reading 状态机。
- H03_MAIN 生产相机与移动端 portrait 相机逻辑。

全局搜索活跃源码、manifest 和运行资产中的：
- waterUniforms
- waterMat
- corManifest.water
- water.glb
- ReflectingPoolWater
- PoolBasinBed
- PoolRimWest / East / South / North
- PreviewWaterMat

允许历史 QA 文档中保留水景文字。PoolFrameNorth / PoolFrameSouth 是历史命名的展架，不是水体资产；如保留旧对象名，水景清零检查必须将其与真实水景依赖区分。

### 4.6 Explore 碰撞：P0

explore.js 当前：
- PERIOD=30
- FLOOR_Y=0.0
- PLAYER_RADIUS=0.28m
- 使用 WALL_COLLIDERS、FURNITURE_COLLIDERS、DOOR_GATES 简化 AABB。
- _resolveCollisions() 通过 localZOf() 按 30m 周期复用碰撞盒。

旧水池整体阻挡：
- minX=4.55、maxX=9.60
- minZ=-20.5、maxZ=-11.5
- 当前注释将其称为 Garden 水池边缘与南北边界阻挡。

必须删除这条覆盖整个庭院的旧 AABB。它不是水面模型，而是当前 Explore 无法进入庭院的主要原因。只删模型不删此碰撞，会造成“画面上庭院开放、玩家仍无法进入”。

保留：
- Garden 东侧拱廊入口 DOOR_GATES。
- 原有南北真实建筑边界碰撞。
- 五扇门动态碰撞与 30m 周期逻辑。
- 其他房间墙体与家具碰撞。

现有 Garden 展架碰撞必须替换，不得新旧叠加：
- garden-frame-north：minX=4.029、maxX=4.371、minZ=-18.037、maxZ=-16.495。
- garden-frame-south：minX=4.029、maxX=4.371、minZ=-15.145、maxZ=-13.563。

Garden Archive 桌：
- Blender X=7.225–7.875、Y=17.30–19.10。
- Three.js X=7.225–7.875、Z=-19.10 至 -17.30。
- 按真实桌体外轮廓增加 FURNITURE_COLLIDERS。

大型石景只有在真实占用通行区域时才增加精确碰撞。植物、小陶器、小装饰不阻挡。碰撞盒不得侵入 1.35m 净空。

### 4.7 QA 相机：H03_MAIN 与 H03_SOUTH

H03_MAIN 已存在：
- position [2.88, 1.56, -14.50]
- target [3.35, 1.48, -18.80]
- fov 56°

H03_SOUTH 当前不是 app.js / build_v24_garden.py 中的既有生产相机；它是 2.5 新增的 QA 专用机位：
- position [3.10, 1.56, -17.60]
- target [3.15, 1.44, -13.20]
- fov 56°

要求：
- 不改变生产默认房间相机。
- 不增加用户可见相机切换 UI。
- 在 Garden Blender builder 中新增 H03_SOUTH 离线 Cycles 相机。
- 在现有 WebGL QA / 浏览器自动化中，以完全相同的 position / target / fov 捕获 WebGL 截图。
- 优先复用现有 debug hook / QA 脚本；若现有脚本不支持，新增 QA-only 相机设置脚本，不要把测试功能塞进生产 UI。
- Blender 相机沿用当前转换：Three.js (x,y,z) → Blender (x,-z,y)，sensor_fit='VERTICAL'，sensor_height=24mm。
- 两个机位都要输出 Blender Cycles 与 WebGL 同机位对照。

---

## 5. 正确实施顺序与质量关卡

不要按“先做装饰、最后才检查通行”的方式施工。必须按以下顺序执行。

### Phase 0 · 版本隔离与服务预检

- 检查 Git、分支、Worktree、目录、端口。
- 建立 2.4 reference 与 2.5 implementation Worktree。
- 记录所有受保护分支 HEAD。
- 启动或确认 2.3 / 2.4 / 2.5 对应预览服务。
- 确认 2.4 reference 和 2.3 项目只读。
- 此关卡不通过，不得修改代码或资产。

### Phase 1 · 只读工程审计

建立一份简明的实际依赖表：
- 水景对象 → Blender 集合 → 导出组 → GLB → manifest → app.js 加载 → Garden 离线预览。
- GardenLawn / GardenTerraceWalk / GardenTile / PoolBasinBed 的几何范围、高度与地面所有权。
- Garden 两组展架所有构件、挂件、纸张、铜丝、夹具的实际边界。
- explore.js 的旧 AABB、展架碰撞、Garden 门洞、PLAYER_RADIUS、FLOOR_Y。
- Corridor / Garden 实际构建输出路径、Blender 版本、现有材质与纹理路径。
- Work Archive 可复用素材的真实路径。

必须确认：
- 2.4 基线文件和当前 2.5 Worktree 内容一致。
- 只重建 Corridor 不会误触发五扇门构建。
- Garden context 借入对象不会进入 Garden 导出组。
- 旧 water 字段和所有运行引用的真实位置。

完成审计后直接实施；只有发现会改变建筑结构、内容身份、保护边界或无法安全执行的重大冲突时才暂停并报告。不要只输出计划。

### Phase 2 · P0 垂直切片：水景清零 + 可行走干景

本阶段只做让庭院真实开放的最小完整版本，不先做 Archive 桌和装饰深化。

必须在同一实施阶段协调修改：
- scripts/build_corridor_and_doors.py
- scripts/build_v24_garden.py
- app.js
- explore.js
- scenes/corridor/manifest.json

完成：
1. 移除 PoolBasinBed、四边 PoolRim、ReflectingPoolWater、water_objs、water.glb 与相关水面逻辑。
2. 移除 Garden append_corridor_context 的水景筛选和 PreviewWaterMat。
3. 重建 DryCourtyardGround 与 T 型石材步道，处理 GardenLawn 的重复面 / 草坪露出 / 高差。
4. 北展架 +0.096m、南展架 -0.096m，所有附属件同步移动。
5. 删除旧水池整体 WALL_COLLIDERS。
6. 替换两组展架的旧 FURNITURE_COLLIDERS，确保完整几何净距 ≥1.35m。
7. 保留 Garden 原九件展品、展墙、座椅、门、相机、内容 ID 与交互对象。
8. 保持 Work / Notes / 其他空间原状。

本阶段不得先保留水景再测试路径。P0 验收必须发生在水景模型、manifest、app.js 与 Explore 碰撞均已更新之后。

### Phase 3 · P0 实际构建与通行验收

构建顺序：
1. 使用 Blender 只执行 build_corridor()，生成新的 corridor-master.blend、floor.glb、walls.glb、roof.glb、props.glb、foliage.glb 与 manifest。
2. 再运行更新后的 Garden builder，读取新的 corridor-master.blend，重新生成 Garden architecture / furniture / direct / manifest。
3. 启动 2.5 预览 8775，确认所有 GLB 和 manifest 请求成功。

真实 Explore 测试：
- 从 Garden 实体门洞进入庭院。
- 穿过两组展架之间的 1.35m 开口。
- 沿 T 型主步道向南到 Work 过渡带。
- 返回 Garden。
- 沿主步道向北到 Notes 过渡带。
- 返回 Garden。
- 在 Garden 横向连接带向东移动并检查东侧开放边缘。
- 反向重复一次，确认不会因玩家半径和 AABB 推挤而卡死。

通过条件：
- 不被旧水池 AABB 阻挡。
- 不穿过展架和必要实体。
- 不掉入旧池底凹坑，不出现明显悬空、陷地、穿模。
- 1.35m 净空与碰撞盒不冲突。
- Garden 门动态放行正常。
- 其他 30m 周期段不受影响。

P0 未通过时，只修正地面、真实几何、碰撞与路径；禁止继续堆叠 Archive 桌、植物和装饰。P0 通过后才进入下一阶段。

### Phase 4 · Garden 展陈与景观深化

在 P0 通过的基础上：
1. 新增 Garden Archive 卫星桌，位置 (7.55,18.20)，尺寸 1.80×0.65×0.72m。
2. 使用真实 Work 素材：三张 work-archive PNG 与 sketchbook-spread.jpg；可复用 Work builder 中的材质样本与几何制作方式。
3. 只做精选小型样本，不复制 Work 完整展板和长桌，不新增 Canonical Content / Exhibit ID。
4. 检查 GardenBoulder_1 与新地面接触；优先保留原形态，必要时小幅调整。
5. GardenBoulder_2、OliveTree、Cypress、Lavender、CanopyOverhang 与远景资产保持身份和位置；只修正确有遮挡、碰撞、密度或接地问题的局部。
6. 按 H03 / H03_SOUTH / Work / Notes 多机位检查植物数量、树影、石组、入口可读性与留白。
7. 不能用密集植物填满庭院；留白、石材、砾石、低矮雕塑石和橄榄树影共同构成视觉层次。

### Phase 5 · 最终 Blender 烘焙与双引擎审片

最终构建仍按：
1. Corridor build_corridor()
2. Garden build_v24_garden.py

不运行 build_arched_doors()，不运行 build_v24_rooms.py。

输出：
- Corridor 母版与受影响 GLB / 纹理 / manifest。
- courtyard-v25-master.blend。
- courtyard-v25-offline-H03-main.png。
- courtyard-v25-offline-H03-south.png。
- Garden architecture.glb、furniture.glb、direct.glb、烘焙纹理与 manifest。

双引擎审片：
- Blender Cycles 与 WebGL 使用同一 position / target / fov / 分辨率。
- 对照 2.4 H03 参考、2.5 Blender、2.5 WebGL。
- 重点检查地面连续性、砾石真实质感、洞石拼缝、木材、古铜、树影、拱廊阴影、展品遮挡、Archive 桌比例、通道净空。
- 发现问题继续修正和重烘焙，不得以第一次生成结果直接交付。
- 保持 AgX Medium High Contrast、2.4 午后斜阳与自然天光。
- 禁止全场景粗黑描边、全场景 Toon Shader、全场景 Bloom、镜面金属、过度饱和灯光和塑料材质。

### Phase 6 · 全量 QA、报告与提交

- 完成所有 2.5 专项验收。
- 复用 2.4 QA 自动化与浏览器测试，不引入新依赖。
- 生成 qa/v25/ 截图、对照图、测试 JSON 与录屏。
- 生成 docs/v25-implementation-checklist.md。
- 生成 docs/qa-v25-report.md。
- 生成 docs/v25-asset-change-log.md。
- git diff --check。
- 检查所有改动仅在 2.5 Worktree。
- 核对所有受保护分支 HEAD 未变。
- 通过验收后提交 feat/spatial-experience-2.5；不合并、不 cherry-pick 到受保护分支。

---

## 6. 必须通过的验收矩阵

### A. 水景清零

- Corridor Blender 母版中不存在 PoolBasinBed、PoolRimWest / East / South / North、ReflectingPoolWater。
- props.glb 不残留水池池底与池沿。
- 当前运行资产不再引用 water.glb。
- corridor manifest 不含 water 字段。
- app.js 不含水面 Shader、Uniform、water.glb 加载分支或水面 tick 更新时间。
- Garden append_corridor_context 不再借入水景对象，不再创建 PreviewWaterMat。
- 不得用隐藏、透明、禁用渲染、蓝色平面或米色覆盖贴片冒充拆除。
- 历史 QA 文档保留原样，不纳入活跃水景依赖检查。

### B. 空间、地面与几何

- 原 4.60m × 13.60m 水景区域真实变为干景。
- GardenTerraceWalk 保留 X=4.60–4.85 条带；新 DryCourtyardGround 从 X=4.85 开始，不重复铺地。
- GardenLawn 在干景范围内切除 / 重构，不能透出绿色底面或留下重复地面。
- 所有 Explore 可到达地面与 FLOOR_Y=0.0 兼容，不出现可见 80mm 悬空。
- T 型路径连续，南北主步道与入口横向连接带的真实净宽均 ≥1.35m。
- Garden → 干景 → Work / Notes 通行连续。
- 东缘视觉开放，不新增高墙或隐形封闭边界。
- Archive 桌位置、尺寸、高度与材质符合设计，不侵入通道。
- GardenBoulder_1 优先保留且真实落地；GardenBoulder_2 与其他非必要资产不漂移。
- 不影响其他 30m 周期段的地面与物件。

### C. 展架、碰撞与 Explore

- 旧 AABB：X=4.55–9.60、Z=-20.5 至 -11.5 已删除。
- 两组展架的 helper 参数、真实物理边缘、全部挂件坐标一致。
- 两组展架真实净空 ≥1.35m，按完整几何包围范围测量。
- explore.js 的旧 garden-frame-north / south 碰撞盒被准确替换，而不是新旧叠加。
- Archive 桌有准确 FURNITURE_COLLIDERS。
- 不穿过 Archive 桌、展架或确实需要阻挡的大型石景。
- 不因 PLAYER_RADIUS=0.28m 导致玩家被碰撞盒推入通道或卡死。
- Garden 门动态碰撞、五扇实体门、跳跃 / 行走、Pointer Lock 与 30m 周期逻辑正常。

### D. 展品、内容与全站交互

- Garden 九件真实展品 100% 保留、可见、可读、可达、无意外遮挡。
- 2.4 全站 25 个实体展品对象 ID 全部继续注册，缺失 0、重复 0。
- 全站 19 项唯一 Canonical Content ID 零缺失、零虚构增加。
- Work 原空间方案 A 完整保留，#room/work 正常。
- Notes 6 本独立杂志、About 4 件实体展品、Lab 3 个实验、Work 3 个过程档案、Garden 9 件展品全部保持。
- 3 个独立 HTML Demo、3 篇独立长文、旧 URL Hash 路由正常。
- 5 张 Spaces 3D cutaway 剖面图保持正确，不出现 2.4 / 2.5 混版。
- 六类物件交互、3D→DOM 共享过渡、D1 / D3 / D2 阅读器、连续阅读、原位恢复、浏览器返回栈正常。
- 不新增重复 Exhibit ID 或 Canonical Content ID。

### E. 视觉与相机截图

参考资产：
- H01：qa/v24/gate2-h01-overview.png
- H02：qa/v24/gate2-h02-corridor.png
- H03：docs/design-v24/H03-garden-eyelevel.png
- H03 2.4 三图对照：qa/v24/gate2-h03-threeway-compare.png
- H03 WebGL：qa/v24/gate2-h03-webgl-clean.png
- 展品与平面规范：docs/design-v24/spec-garden-plan-and-poster-states.png

固定机位：
- H03_MAIN：position [2.88, 1.56, -14.50]；target [3.35, 1.48, -18.80]；fov 56°。
- H03_SOUTH：position [3.10, 1.56, -17.60]；target [3.15, 1.44, -13.20]；fov 56°（2.5 QA 新增机位，不是既有生产相机）。

至少输出：
1. H03_MAIN Blender Cycles。
2. H03_MAIN WebGL。
3. H03_SOUTH Blender Cycles。
4. H03_SOUTH WebGL。
5. H03 主视角 2.4 参考 / 2.5 Blender / 2.5 WebGL 三图对照。
6. H03_SOUTH 同机位对照。
7. Work 入口过渡。
8. Notes 北端过渡。
9. Archive 卫星桌近景。
10. 干景斜俯视 / 平面总览。
11. 四视口截图。

视觉验收必须以真实 Blender / WebGL 截图为准，不得用 AI 效果图或平面示意图冒充实模验收。

### F. 全量回归、视口与性能

复测：
- 2.4 原 40 项核心回归。
- 2.4 QA 矩阵 A–F。
- Overview / Guided / Room / Explore / Reading 状态切换。
- Pointer Lock 360°、失败安全降级、移动端触控方向垫、跳跃。
- 五房间进出、五扇实体门动态碰撞。
- 九件 Garden 展品、六类实体交互、3D→DOM 共享过渡。
- D1 / D3 / D2 阅读器、连续阅读、原位恢复。
- Spaces 平面图、5 张 3D cutaway、3 个 Demo、3 篇长文、旧 URL Hash。
- 键盘焦点、Esc 分层、Prefers-Reduced-Motion、背景输入隔离。
- 2.3 / 2.4 保护边界。

四视口：
- 1920×1080
- 1440×900
- 820×1180
- 390×844

性能：
- 重新测量冷启动、GLB 加载、帧时间、P50 / P95、内存与长时间 Explore。
- 不得沿用 2.4 的 60FPS 结论冒充 2.5 实测。
- 820×1180 / 390×844 若只用 DevTools 模拟，必须标注“模拟”；未测真实 iOS / Android 设备，不得声称真机通过。

质量要求：
- Console / Runtime 错误 0。
- 所有无法实测项标记“未验证”并写明原因。
- 不得用“全部通过”掩盖未验证项。

---

## 7. 最终交付清单

必须交付：

1. 2.5 独立预览：http://127.0.0.1:8775/（实际 HTTP 200）。
2. 2.4 只读对照：http://127.0.0.1:8774/（实际 HTTP 200）。
3. 2.3 只读对照：http://127.0.0.1:8770/（实际 HTTP 200）。
4. 2.5 Corridor Blender 母版、受影响 GLB、纹理与 manifest。
5. courtyard-v25-master.blend、H03_MAIN / H03_SOUTH 离线渲染、Garden architecture / furniture / direct GLB、纹理与 manifest。
6. 更新后的 Corridor / Garden builder、app.js、explore.js。
7. docs/design-v25 下的 v0.3 冻结设计资料与 v2.1 实施任务书。
8. docs/v25-implementation-checklist.md。
9. docs/qa-v25-report.md。
10. docs/v25-asset-change-log.md。
11. qa/v25 下的 H03 / H03_SOUTH / Work / Notes / Archive / 斜俯视 / 四视口截图、同机位对照、测试 JSON 与关键录屏。
12. Git 分支、提交记录、受保护分支 HEAD 对照、git status、git diff --check。
13. 已完成、未完成、未验证项及真实原因。

最终原则：

**保留 2.4 已有建筑、展品、交互、内容和美术品质；只把原水池真正改造成开放式干式艺术庭院。先清除水景依赖并建立唯一、连续、可行走的真实地面；同步修正 Explore 碰撞；P0 通行通过后再完成卫星档案桌、雕塑石、植栽与材质光影。不得出现“视觉上已开放、Explore 仍被旧水池碰撞挡住”，也不得出现“地面看似铺满、实际由重复地面或错误标高造成悬空”的情况。**
