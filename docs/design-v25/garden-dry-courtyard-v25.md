# Rizet Ngan · Spatial Experience 2.5
## Y3 Garden — Dry Sculpture Courtyard / 设计深化稿

- 状态：设计决策冻结稿 v0.3；作为 2.5 实施依据。v0.3 补齐地面所有权、碰撞盒替换、双机位 QA 与真实执行顺序。具体几何与碰撞以真实 Blender / WebGL 实测校准。
- 分支：feat/spatial-experience-2.5-design
- 基准：Spatial Experience 2.4 实际 Blender 建模脚本、Garden 专项坐标图与现有场景文件。
- 改动边界：本阶段只新增设计文档与矢量平面图；不修改 2.4 场景、GLB、前端、交互或内容数据。

## 1. 设计结论

采用 B：彻底取消大水景，改为干式艺术庭院（Dry Sculpture Courtyard）。不做环形回廊，不改变 30m 无限长廊、东西侧建筑关系、五个空间节点顺序或 Garden 的九件真实展品。

最重要的空间区分：
- Garden 展品步行平台：约 1.94m × 6.50m，位于长廊东侧拱廊之外。
- 原水景区域：约 4.60m × 13.60m，位于展品平台以东；这是本次转化为干式庭院的主体。
- 两者相邻但不是同一个区域。禁止把 13.6m 水池长度误写成 Garden 展品平台长度。

## 2. 坐标基准与现状实测

坐标沿用 Blender 源脚本：
- Blender X：由西向东。
- Blender Y：沿长廊由 Work 向 Notes 递增。
- Blender Z：高度。
- 转换到 Three.js：x = Blender X，y = Blender Z，z = -Blender Y。

| 区域 / 对象 | Blender 坐标范围或中心 | 尺寸 / 说明 |
|---|---|---|
| 原水池基底 | x 4.60–9.20；y 8.70–22.30 | 4.60m × 13.60m |
| 原水面 | x 4.69–9.11；y 8.79–22.21 | 4.42m × 13.42m |
| Garden 展品平台 | x 2.44–4.38；y 12.70–19.20 | 1.94m × 6.50m |
| 长廊东侧露台步道 | x 2.45–4.85 | 与长廊动线连续 |
| 北端展墙 | 中心 (3.41, 18.96) | 宽约 1.88m，E01 + E04 |
| 南端座椅 | 中心约 (3.20, 13.18) | 原石材座椅，保留并精修 |
| 北组思考展架 | x 4.20；y 16.42–17.92 | E05–E06 |
| 南组思考展架 | x 4.20；y 13.68–15.22 | E07–E09 |
| 两组展架参数边界间距 | y 15.22–16.42 | 1.20m；扣除 42mm 木框厚度后，真实构件净距约 1.158m |

以上数据来自 build_v24_garden.py 与 build_corridor_and_doors.py 的实际建模参数，不以概念效果图估算。

## 3. 2.5 平面布局提案

### 3.1 主体范围

干式庭院严格落在原水景 footprint：x 4.60–9.20、y 8.70–22.30。外轮廓与长廊、Garden 展品平台、东侧草坪的关系保持不变。

### 3.2 动线

1. 保留原长廊东侧露台步道 x 2.45–4.85。
2. 在干式庭院西缘新增南北向暖石主步道：x 4.85–6.20，净宽 1.35m；y 8.95–22.05。
3. 从 Garden 拱廊入口向东设置横向石材连接带：y 15.145–16.495，净宽 1.35m；x 4.85–9.05。
4. 两组胡桃木展架仍留在入口两侧，不移至庭院东缘。add_light_wood_frame() 的构件厚度 t=0.042m，原参数边界间距 1.20m 扣除两侧各 0.021m 后，真实净距只有 1.158m。为使真实木框外边缘之间达到 1.350m，北组整体向 Notes 平移 +0.096m，南组向 Work 平移 -0.096m。北组 helper 参数 Y=16.516–18.016，物理外边缘 Y=16.495–18.037；南组 helper 参数 Y=13.584–15.124，物理外边缘 Y=13.563–15.145。
5. 展架上的五件内容随各自展架同步平移，朝向、阅读高度、互动 ID 和内容数据不变。

### 3.3 景观分区

- 北端过渡带：y 19.20–22.30，约 3.10m；以浅色砾石、低矮迷迭香与少量雕塑石过渡到 Notes。
- 中央展览带：y 13.60–19.20；保留从入口看向庭院的视线，Work Archive 卫星展陈桌按已确认方案实施，不能堵住 1.35m 主通道。
- 南端过渡带：y 8.70–12.70，约 4.00m；保留现有大石景观的设计意图，改为低矮石组、薰衣草和迷迭香过渡到 Work。
- 东缘：用低矮植栽和齐平石材收边衔接原草坪；不新增高墙，不形成封闭边界。

### 3.4 Work Archive 卫星展陈桌（已确认实施）

Work 原空间已在 v2.4 按方案 A 落地为 Process & Archive：西墙三联项目过程档案展板、中央低矮建筑档案长桌，以及真实项目草图、材质样本与模型。2.5 不搬迁、不删减、不重做 Work 原空间。

Garden 新增的是一张小型卫星展陈桌，用来让用户在 Garden 成品策展场中看到少量幕后过程样本，并自然引导其继续进入 Work 查看完整档案。它不是 Work 的替代品，也不复制三联大展板。

- Blender 中心坐标：(7.55, 18.20)。
- 整体尺寸：长 1.80m（沿 Y），宽 0.65m（沿 X），高 0.72m。
- 构成：暖石材低基座、烟熏胡桃木台面、细哑光古铜收边。
- 陈列：精选真实项目草图、纸质过程样本、微缩原型与材质样本；不放大型显示屏。
- 内容：只复用 v2.4 已有 Canonical Content 与资产，不新增虚构案例、不创建重复 Content ID。
- 与动线关系：桌体范围 x 7.225–7.875、y 17.30–19.10；不得侵入 1.35m 南北主步道或 1.35m 入口横向连接带。

### 3.5 保留既有景观资产

- GardenBoulder_1（Blender 约 (8.6, 10.6, 0.52)）位于南端 Work 过渡带，优先保留；只有真实碰撞或 H03 遮挡证明必要时，才在南端景观带内小幅缩放 / 微调。
- GardenBoulder_2（约 (5.2, 23.8, 0.36)）位于原水景 footprint 之外，保持不动。
- OliveTree、Lavender、Cypress、CanopyOverhang、DistantTerraWall、DistantPavilionArch、GardenTerraceWalk、GardenLawn 等既有资产保持对象身份和相邻空间关系；只对确有碰撞或遮挡的局部植栽做克制调整。

## 4. 植栽与物件策略

控制植物种类与数量，不把庭院做成植物园：
- 橄榄树：保留现有边缘树木与树影，不在狭窄核心区新增高大树干。
- 意大利柏树：保留远景垂直轮廓。
- 薰衣草：用于南北两端低矮色彩点缀。
- 迷迭香：用于砾石边缘和石材转折处。
- 龙舌兰 / 观赏草：少量作为雕塑性植物，不重复成排摆放。

石材与砾石之间采用清晰边界；每个植物群落有独立留白。原水池中的大型石头需重新核定尺寸，避免侵入主通道或超出干式庭院边界。

## 5. 材质、颜色与光照

沿用 2.4 品牌七色，不另起一套视觉系统：
- 暖色建筑石 #E4E0D7：主步道、石材基座、边缘收口。
- 艺术象牙白 #F2F0EB：纸张与展陈留白。
- 砾石暖灰 #D7D0C1：干式景观地表，避免纯白或冷灰。
- 植物灰绿 #849176：植栽主色。
- 陶土红 #A04D3E：少量陶器与远景墙面。
- 烟熏胡桃木 #8E715F：展架、档案桌。
- 哑光古铜 #AC8B5C：夹具与局部金属收边。

地面以大块洞石 / 石灰岩板为主，细缝、哑光、微倒角；砾石采用低反射自然颗粒。保留 2.4 的午后太阳方向与 AgX 色彩管理，主要视觉层次来自橄榄树影、拱廊阴影、石材微表面和陶土冷暖关系，不靠水面反射、强 Bloom 或高饱和灯光。

## 6. 施工与 WebGL 验收约束

- 完全移除水面、池沿、池底和水体反射；不得保留蓝色平面伪装成干景。
- 删除 / 不再导出 ReflectingPoolWater、PoolBasinBed、PoolRimWest/East/North/South 与 water.glb。
- 原 Garden 九件展品与交互对象名全部保留：actape、snug、ai-workflow-delivery、thought-01 至 thought-06。
- 仅调整两组思考展架及其全部附属件：北组 Y 坐标 +0.096m，南组 Y 坐标 -0.096m；E01–E04 及其他展品位置不因干景改造而漂移。
- 主步道与入口净宽均按 1.35m 验收；展示桌、石组、花器、植物不得侵入。
- 干式庭院地面需填平原池底高差，和现有 GardenTerraceWalk 顺接；不允许凹坑、残留池沿、台阶突变或碰撞体空洞。
- 原长廊、东侧拱廊、30m 无限长廊、五空间顺序、Garden 入口、内容 ID 与相邻空间边界 100% 保留。
- 所有镜头使用原 H03 机位作回归，并新增入口向东主视角、庭院斜俯视和 Archive 桌近景三组设计对照。

## 7. 当前冻结与实施验证项

已冻结：
- B：完全取消大水景，采用干式艺术庭院；不是隐藏水面或替换水材质。
- 4.60m × 13.60m 原水景 footprint 是干景改造主体；Garden 展品平台仍为 1.94m × 6.50m，两者不可混淆。
- Garden 建筑结构、九件真实展品、内容 ID、原交互对象名与 H03 主机位继续保留。
- 两组思考展架按北 +0.096m、南 -0.096m 平移；按 42mm 构件厚度计算，真实外边缘净入口达到 1.35m。
- Work 原空间完整保留 v2.4 方案 A（Process & Archive）；Garden 新增一张卫星档案桌，不搬迁或复制 Work 的三联展板与中央档案长桌。
- 沿用 2.4 欧漫建筑插画 × 编辑式设计的美术方向与品牌色彩，不另起视觉系统。
- 30m 无限长廊、东侧拱廊、五空间节点、门扇、房间、相机、模式与全站内容均不得被重构。

实施验证项（由工程实测决定，不再作为用户待确认项）：
- GardenBoulder_1 优先保留原模型和南端景观意图；只有真实碰撞或 H03 遮挡证明必要时，才在南端过渡带内小幅缩放 / 微调。
- 最终植物簇数量以 H03、H03_SOUTH、Work / Notes 过渡视角和可通行性测试共同确定。
- 所有新建可行走地面必须兼容 Explore 固定地面高度 FLOOR_Y=0.0；不得设计依赖实时地形高度采样的坡道或台阶。
- 旧水池整体碰撞阻挡必须同步删除；展架、Archive 桌及确实阻挡通行的大型景观石按真实几何更新简化碰撞盒。

## 8. 文件索引

- garden-dry-courtyard-v25-plan.svg：按真实坐标绘制的设计平面图。
- 本文件：坐标、动线、材质、展陈和验收规范。
- 当前生成的效果图仅用于美术方向与空间氛围参考；最终验收必须以 Blender 同机位实模渲染和 WebGL 截图为准。


## 9. 水景拆除的真实工程依赖（2.5 实施时必须同步处理）

源码复核发现，水景并不是单一 water.glb：
- scripts/build_corridor_and_doors.py：PoolBasinBed 与四边 PoolRim 属于 props_objs，最终进入 corridor/props.glb；ReflectingPoolWater 单独进入 water.glb。
- scenes/corridor/manifest.json：通过 water 字段声明 water.glb。
- app.js：第 199–240 行定义动态水面 ShaderMaterial；bootAssets 中第 589–592 行按 manifest.water 加载并加入 unitBody 与 distantTemplate；tick 中第 3794 行持续更新 waterUniforms.uTime。
- scripts/build_v24_garden.py：append_corridor_context 会把 Pool / ReflectingPoolWater 等对象借入 Garden 离线预览，并为水面替换 PreviewWaterMat。

因此实施时必须同时：
1. 从 corridor Blender 主场景及 props 导出组移除池底、池沿和水面。
2. 从 corridor manifest 删除 water 字段，并停止生成 / 加载 water.glb。
3. 从 app.js 删除专用水面 Shader、加载分支、distantTemplate 水体克隆和 tick 动画更新时间。
4. 从 Garden 离线预览上下文移除 Pool 对象筛选和 PreviewWaterMat 特判。
5. 重新导出 props.glb、manifest.json，并检查重复长廊段与 Garden 离线渲染都没有残留水景或池沿。

只删除 water.glb 不算完成；只隐藏水面也不算完成。



## 10. Explore 物理碰撞与地面系统（2.5 必须同步施工）

2.4 的 Explore 控制器不是对 GLB 地面进行实时网格碰撞：
- explore.js 使用固定 FLOOR_Y = 0.0。
- 玩家移动通过 WALL_COLLIDERS、FURNITURE_COLLIDERS、DOOR_GATES 的简化 AABB 碰撞。
- _resolveCollisions() 通过 localZOf() 将碰撞体按 30m 长廊周期复用。
- PLAYER_RADIUS = 0.28m；碰撞解析器会按玩家半径从 AABB 外侧推开玩家。

### 10.1 必须拆除的旧水池碰撞

当前 explore.js 存在覆盖整块原水池区域的旧阻挡：
- minX=4.55、maxX=9.60、minZ=-20.5、maxZ=-11.5。
- 这条 WALL_COLLIDERS 规则覆盖原水池与本次干式庭院的大部分区域。若只删水景模型而保留它，玩家会看到庭院却无法进入。

2.5 必须删除这条旧水池整体 AABB 阻挡，不得用新的隐形大墙继续封闭庭院。保留 Garden 东侧拱廊入口 DOOR_GATES、既有南北建筑边界及其他真实墙体碰撞。

### 10.2 新障碍物碰撞（替换旧盒，不叠加）

- 北侧 PoolFrameNorth helper 参数 Y=16.516–18.016，42mm 构件的物理外边缘 Y=16.495–18.037，对应 Three.js Z=-18.037 至 -16.495。
- 南侧 PoolFrameSouth helper 参数 Y=13.584–15.124，42mm 构件的物理外边缘 Y=13.563–15.145，对应 Three.js Z=-15.145 至 -13.563。
- 两组框架 X 中心 4.20，depth_x=0.30m、构件厚度 t=0.042m；实际 X 外边缘为 4.029–4.371。
- 在 explore.js 中替换现有 garden-frame-north / garden-frame-south 两条旧 FURNITURE_COLLIDERS，不得保留旧盒再叠加新盒。新盒按物理外边缘设置：
  - north：minX=4.029、maxX=4.371、minZ=-18.037、maxZ=-16.495。
  - south：minX=4.029、maxX=4.371、minZ=-15.145、maxZ=-13.563。
- 1.35m 是完整物理净空，不只是木框边界尺寸。还要检查铜杆、铜丝、夹具、悬挂纸张和全部附属件的真实包围范围；任何部分侵入通行净空时，必须先调整真实几何，再复核净距。
- Garden Archive 桌 footprint：Blender X=7.225–7.875、Y=17.30–19.10；换算 Three.js X=7.225–7.875、Z=-19.10 至 -17.30。按真实桌体外轮廓增加一条 FURNITURE_COLLIDERS，替换任何临时测试盒。
- GardenBoulder_1 等大型石景只有在实际占用可通行区域时才增加精确碰撞；同时检查石头是否真实落地。植物、小陶器和小装饰继续不阻挡。
- 碰撞盒只覆盖真实障碍物，不要扩张成庭院外围封闭墙；东缘保持视觉开放。若需要限制玩家离开可行走地面，只能在主路径之外使用可见、低矮的景观边界，不得用隐形大 AABB 封闭庭院。

### 10.3 地面高度与几何所有权（2.5 必须解决，不允许重复铺地）

源码现状（Blender Z 顶面与范围）：
- Corridor Flagstone：顶面约 0.000m；Explore FLOOR_Y=0.0。
- GardenTerraceWalk：X=2.45–4.85，顶面约 -0.010m；它已经覆盖原水景 footprint 西侧 X=4.60–4.85 的 0.25m。
- GardenTile 展品平台：X=2.46–4.36、Y=12.82–19.12，顶面约 +0.0525m；由 Garden builder 的 architecture 组拥有。
- GardenLawn：X=3.50–17.50、Y=1.00–31.00，顶面约 -0.080m；由 Corridor 的 floor_objs 拥有，是一整块大地面，不是只存在于水池外缘。
- 原 PoolBasinBed：X=4.60–9.20、Y=8.70–22.30，顶面约 -0.150m；拆除后不能留下凹坑。

地面唯一所有权：
1. GardenTerraceWalk 继续拥有 X=4.60–4.85 的西侧重叠条带，不要再叠加一层 DryGround。
2. 新增 DryCourtyardGround 的主体范围从 X=4.85 到 9.20、Y=8.70 到 22.30，接续现有露台步道，顶面控制在 0.0±0.01m。
3. GardenLawn 必须在新干景范围内切除或重构，不能让绿色草坪从砾石下面露出，也不能保留一块低 80mm 的重复地面。GardenLawn 的其余区域和原材质保留。
4. 东侧与南北端凡是 Explore 实际可到达的地面，都必须与 FLOOR_Y=0.0 兼容，不能让玩家在可见地面上悬空 80mm。若某一片草坪明确不供进入，只能用可见、低矮的景观边界在主路径外自然收口；不得使用隐形大墙。
5. 与 GardenTerraceWalk（-0.01m）顺接；GardenTile（+0.0525m）保持原有平台身份。连接处不得出现可见台阶、穿插、悬空或 z-fighting。

所有新建可行走地面进入 Corridor 的 floor_objs 并由 floor.glb 导出；石头、花器、家具进入 props_objs。Garden 展品平台仍由 Garden builder 的 arch 组导出。禁止把同一块地面同时放进 Corridor 和 Garden 两个导出组，也禁止把可行走地面误放进 props 组或只用贴图冒充真实几何。


## 11. 2.5 实施顺序与 QA 机位补充（v0.3）

### 11.1 真实执行顺序

1. 先完成 Git / Worktree / 端口预检与 2.4 只读基线核对。
2. 读取 Corridor、Garden、Explore、app.js、manifest 和 QA 证据，建立水景对象、地面对象、碰撞盒、导出组的依赖表。
3. 在同一个 P0 垂直切片中同步移除水景依赖、重建干景地面、移动展架、替换展架碰撞盒并删除旧水池整体 AABB。
4. 先重建 Corridor，再重建保留 2.4 九件展品的 Garden；启动 2.5 预览，实际测试 Garden 门洞 → 干景 → Work / Notes → 返回 Garden。
5. P0 通行、地面连续和 1.35m 净空通过后，再加入 Archive 卫星桌、景观石与植物细化。
6. 最终先构建 Corridor，再构建 Garden；执行双引擎同机位审片、视觉修正和全量回归。

禁止在水景仍加载、旧水池碰撞仍存在或最终 GLB 尚未更新时，声称 P0 通行验收通过。

### 11.2 Work Archive 卫星桌的真实素材来源

Work 原空间保持只读，不修改 build_v24_rooms.py，不重烘焙 Work。Garden 卫星桌只从现有真实素材中精选复用：
- assets/rooms-v24/work-archive-actape.png
- assets/rooms-v24/work-archive-snug.png
- assets/rooms-v24/work-archive-workflow.png
- assets/lab-art/sketchbook-spread.jpg
- Work builder 中现有 SampleBlockStone / SampleBlockTerra / SampleBlockSage / SampleBronzeCylinder / WorkProcessSketch 的几何与材质制作方式。

卫星桌只呈现少量缩小的过程样本，不复制完整三联展板、中央长桌、完整展品实体或重复的 Exhibit / Content ID。不得新增虚构项目、占位图片或重复正文。

### 11.3 H03_SOUTH 是新增 QA 机位，不是现有生产相机

- H03_MAIN 已存在于 2.4 的 app.js / courtyard manifest / Garden 离线渲染流程，继续保留。
- H03_SOUTH 当前不是 app.js 或 build_v24_garden.py 中的既有相机。2.5 只把它作为 QA 专用机位新增，不改变生产相机、房间默认镜头或移动端相机行为。
- QA 机位参数：position [3.10, 1.56, -17.60]；target [3.15, 1.44, -13.20]；fov 56°。
- Blender 相机沿用现有坐标转换：Three.js (x,y,z) → Blender (x,-z,y)，sensor_fit='VERTICAL'，sensor_height=24mm；WebGL 截图使用相同 position / target / fov。
- H03_MAIN 与 H03_SOUTH 均输出 Blender Cycles 和 WebGL 同机位对照；QA 相机不得新增到生产 UI，也不得改变用户默认进入 Garden 的相机。

### 11.4 2.4 高保真参考资产

2.5 Garden 的视觉回归必须同时参考：
- docs/design-v24/H03-garden-eyelevel.png
- docs/design-v24/spec-garden-plan-and-poster-states.png
- qa/v24/gate2-h01-overview.png
- qa/v24/gate2-h02-corridor.png
- qa/v24/gate2-h03-threeway-compare.png
- qa/v24/gate2-h03-webgl-clean.png

以上是 2.4 已验收的视觉基准；2.5 只改变 Garden 水景区域及明确批准的展架 / 卫星桌，不得降低 H01 / H02 的全站建筑品质，也不得以新的风格覆盖 2.4 已定稿的品牌语言。
