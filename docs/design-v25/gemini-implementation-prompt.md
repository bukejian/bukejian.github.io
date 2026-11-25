# Gemini 执行任务书｜Rizet Ngan · Spatial Experience 2.5
## Y3 Garden — Dry Sculpture Courtyard（干式艺术庭院）

你现在接手的是一个已经完成 Spatial Experience 2.4 的真实 Three.js + Blender 项目。你的任务不是重新设计整个网站，也不是只给建议，而是在现有工程基础上完成 2.5 的庭院空间改造、资产重新烘焙、前端水景依赖清理、视觉验收和可运行预览。

请以资深建筑可视化艺术指导、Blender 环境美术师、Three.js 工程师和 QA 负责人的标准执行。优先复用已有脚本、模型、材质、资产和交互体系，不重复造轮子，不做超出目标的重构。

---

## 0. 开始前：先确认工程和保护边界

项目目录：
E:\个人网站\rizet-house-v24

目标分支：
feat/spatial-experience-2.5-design

分支基线：
- 2.4 完成基线：62934f4。
- 2.5 设计准备已在该基线上建立 docs/design-v25；最新 HEAD 以执行时 git log -1 为准，不要硬编码要求某个短哈希。确认目标分支包含本目录设计文档与本 Gemini 提示词后再继续。

开始先检查 git branch、git status、git log。若当前分支不是目标分支，先确认是否可以安全切换；不要自行 reset、clean、覆盖用户未提交修改或强制切换。若 HEAD 与预期不一致，先查清差异，不要用硬重置修复。

严格保护：
- 不修改 master、feat/spatial-experience-2.1、feat/spatial-experience-2.2、feat/spatial-experience-2.3。
- 不修改只读旧项目 E:\个人网站\rizet-h6-c2。
- 不删除与本任务无关的文件，不升级 Three.js，不更换现有资产管线，不引入新依赖。
- 所有 2.5 变更只留在目标分支。

先阅读以下资料，再执行：
1. docs/design-v25/garden-dry-courtyard-v25.md
2. docs/design-v25/garden-dry-courtyard-v25-plan.svg
3. docs/art-direction-v24.md
4. docs/v24-implementation-checklist.md
5. docs/qa-v24-report.md
6. scripts/build_corridor_and_doors.py
7. scripts/build_v24_garden.py
8. scripts/build_v24_rooms.py
9. app.js
10. scenes/corridor/manifest.json 与 scenes/courtyard/manifest.json

资料冲突的处理原则：
- v2.4 的实际 Blender 源码、manifest、v24-implementation-checklist 和已通过的 QA 报告，是判断现状的依据。
- docs/art-direction-v24.md 中仍写有“保留镜面水池”或“Work 用途待确认”的部分属于 2.4 早期设计记录；2.5 的“完全取消水景”是用户最新确认，优先级更高。
- Work 原空间的方案 A 已经在 v2.4 实际落地，不是待选择方案。build_v24_work() 已实现 Process & Archive：西墙三联项目过程档案展板、中央低矮档案长桌、真实项目草图和材质样本。2.5 必须保留它。

不要停留在计划阶段。完成源码核查后直接实施；只有遇到会改变空间结构、内容身份或保护边界的重大冲突才暂停询问。

---

## 1. 已确认的 2.5 设计决策（不得擅自改回）

### 1.1 完全取消原镜面水景

用户已确认采用 B：彻底取消长廊东侧原有大水池，将其改造为开放式 Mediterranean Dry Sculpture Courtyard（地中海干式艺术庭院）。

不是隐藏水面，不是把水材质换成米色，也不是只删除 water.glb。必须从真实 Blender 场景、烘焙资产、manifest、Garden 离线预览和 Three.js 加载逻辑中完整移除水池及其依赖。

### 1.2 保留原有建筑与空间体系

必须完整保留：
- 30m 周期的地中海无限长廊。
- 五个空间节点顺序与位置：Lab（z=-4）→ Work（z=-10）→ Garden（z=-16，东侧）→ Notes（z=-22）→ About（z=-28）。
- 东侧石拱廊、五个房间入口、门扇、门洞、长廊天花木梁、灯具、原有建筑比例。
- 原有 Guided / Explore / Overview 模式、相机、路线、碰撞与空间交互。
- Work、Garden、Notes 三个节点之间的连续户外景观关系。

禁止改成中央庭院、环形回廊或新的建筑布局。只改造原水池所在的东侧景观带。

### 1.3 Work 与 Garden 的档案关系

Work 原空间继续完整保留 v2.4 已落地的方案 A：Process & Archive。不得删除、搬迁或重做 Work 原空间的三联过程档案展板和中央档案长桌。

Garden 新增一张小型 Work Archive 卫星展陈桌，让用户在 Garden 的成品展览中看到少量幕后过程样本，并自然理解 Work 是完整过程档案空间。它不是第二个 Work 房间，也不是把 Work 的全部展板搬进 Garden。

Garden 桌体设计：
- Blender 中心坐标：(7.55, 18.20)。
- 长 1.80m，沿 Blender Y 轴；宽 0.65m，沿 Blender X 轴；总高 0.72m。
- 暖石材低基座、烟熏胡桃木台面、细哑光古铜收边。
- 桌面精选真实项目草图、纸质过程样本、微缩原型与材质样本；不放大型显示屏。
- 只复用项目已有 Canonical Content 与资产，不新增虚构案例、不创建重复 Content ID。
- 桌体范围约 x=7.225–7.875、y=17.30–19.10，不得侵入主步道和入口连接带。
- 不必为了这张桌新增复杂交互；先保证空间展陈和现有交互不受影响。

---

## 2. 必须遵守的真实坐标与空间关系

所有平面尺寸以 Blender 源码为准，不可从概念效果图目测。

坐标转换：
- Blender X → Three.js X。
- Blender Z（高度）→ Three.js Y。
- Blender Y（长廊纵向）→ Three.js Z 的负方向。

### 2.1 原水景改造范围

原水池 footprint：
- Blender X：4.60–9.20。
- Blender Y：8.70–22.30。
- 尺寸：4.60m × 13.60m。

原水面约：
- X：4.69–9.11。
- Y：8.79–22.21。
- 尺寸：4.42m × 13.42m。

这 13.60m 是跨 Work、Garden、Notes 的户外景观长度，不是 Garden 展品平台长度。Garden 展品平台只有约 1.94m × 6.50m，二者绝不能混淆。

### 2.2 三段景观关系

沿 Blender Y 轴由南向北：
- 南端 Work 过渡带：Y=8.70–12.70，约 4.00m。
- 中央 Garden 展览带：Y=12.70–19.20，约 6.50m。
- 北端 Notes 过渡带：Y=19.20–22.30，约 3.10m。

三段必须在视觉和地面上连续，不要用围墙或高大植物把它们割裂。

### 2.3 原 Garden 展品平台

- 东侧露台步道 GardenTerraceWalk：中心约 (3.65,16.0,-0.06)，尺寸 (2.4,30.0,0.10)，沿长廊连续。
- Garden 实际铺装展品区域约 X=2.44–4.38、Y=12.70–19.20，约 1.94m × 6.50m。
- 当前 GardenTile 实际铺装约 X=2.46–4.36、Y=12.82–19.12。
- 保留原有石材平台、拱廊入口、展墙和所有九件展品。不要把 4.60m × 13.60m 的原水池误当成展品平台。

### 2.4 干式庭院主步道

按设计稿实施并以实际碰撞/净空测试校正：
- 南北向暖石主步道：X=4.85–6.20，Y=8.95–22.05，净宽 1.35m。
- 从 Garden 入口向东的横向石材连接带：Y=15.145–16.495，X=4.85–9.05，净宽 1.35m。
- 两条步道相连，构成清晰的 T 型开放动线。
- 步道必须是实际可行走的实体地面，不是贴图、装饰线或悬空平面。
- 所有花器、石头、档案桌、植物和边缘收口不得侵入净空范围。
- 与 GardenTerraceWalk 和现有地面顺接，不能出现凹坑、残留池沿、悬空、碰撞体空洞或突兀台阶。

高度必须以现有 Blender 几何和 Three.js 实际行走/碰撞逻辑复核，不要盲目套用单一数值：现有 GardenTerraceWalk 顶面约 z=-0.01，GardenTile 顶面约 z=0.0525，原 PoolBasinBed 顶面约 z=-0.15。请先核查真实导出后的表面高度，再确定干景基底与铺装标高，解决原池底低差，让通行面连续。

### 2.5 原有展架与九件展品

九件真实展品和对象身份全部保留：
- Exhibit__actape
- Exhibit__snug
- Exhibit__ai-workflow-delivery
- Exhibit__thought-01
- Exhibit__thought-02
- Exhibit__thought-03
- Exhibit__thought-04
- Exhibit__thought-05
- Exhibit__thought-06

E01–E04 原位置、朝向、尺寸、交互对象名和内容绑定不变。

E05–E06 位于北侧 PoolFrameNorth：
- 原框架 Y=16.42–17.92，中心 X=4.20。
- 整个北侧框架及其全部附属构件向北（Blender +Y）移动 0.075m。
- 新范围 Y=16.495–17.995。

E07–E09 位于南侧 PoolFrameSouth：
- 原框架 Y=13.68–15.22，中心 X=4.20。
- 整个南侧框架及其全部附属构件向南（Blender -Y）移动 0.075m。
- 新范围 Y=13.605–15.145。

移动时必须同步处理木框立柱、上下横梁、古铜悬挂杆、铜丝、夹具、海报纸张及其他挂件；不能只移动框架而让海报留在原地。两组框架之间的净入口由 1.20m 扩大到 1.35m。保留原对象命名和交互绑定，不能重新创建一套 ID。

### 2.6 原有景观资产

优先保留，不要为了做干景而清空整个东侧环境：
- GardenBoulder_1：约 (8.6,10.6,0.52)，位于南端 Work 过渡带；保留原景观意图，若阻碍动线，只在南端范围内微调或缩小。
- GardenBoulder_2：约 (5.2,23.8,0.36)，在原水景 footprint 之外，保持不动。
- OliveTree、Lavender、Cypress、CanopyOverhang、DistantTerraWall、DistantPavilionArch、GardenTerraceWalk、GardenLawn 等既有资产保持对象身份与建筑关系。
- 只对实际碰撞、遮挡或景观密度过高的局部植栽做克制调整。

---

## 3. 施工文件与必须处理的真实代码依赖

### A. scripts/build_corridor_and_doors.py

现状已经核查：
- PoolBasinBed 与 PoolRimWest / East / South / North 在 props_objs 中生成，最终进入 props.glb。
- ReflectingPoolWater 独立进入 water_objs，并导出 water.glb。
- corridor manifest 当前包含 period、groups、foliage、water。

实施要求：
1. 删除池底、四边池沿和水面对象的真实建模逻辑。
2. 删除仅服务于水池的 water_objs、导出 water.glb 和 manifest 中的 water 字段。
3. 重新设计原水池 footprint 内的连续干式地面、石材主路径、砾石景观区、低矮石组与少量植栽。
4. 新地面必须进入正确的烘焙 / 导出分组，并参与实际行走与碰撞测试。
5. 保留 Corridor 其他 floor、walls、roof、props、foliage、period=30 及所有非水景资产。
6. 不要误删 GardenBoulder、Cypress、DistantTerraWall 等相邻景观。
7. 重新生成 corridor-master.blend、props.glb、foliage.glb 和 manifest.json。

### B. app.js

当前已经找到水景专用依赖：
- 第 199–240 行附近：waterUniforms 与 waterMat 动态 ShaderMaterial。
- bootAssets 中：通过 corManifest.water 加载 water.glb，替换材质并加入 unitBody 与 distantTemplate。
- tick 中：更新 waterUniforms.uTime。

实施要求：
1. 完整删除水景 Shader、Uniform、材质和相关加载分支。
2. 删除 distantTemplate 中水体克隆逻辑。
3. 删除 tick 中水面动画更新时间。
4. 保留其余 Corridor 资产加载、循环复制、相机、交互、五房间和模式切换。
5. 全局搜索 waterUniforms、waterMat、waterG、corManifest.water 等引用，确保无残留且没有运行时报错。

### C. scripts/build_v24_garden.py

当前 append_corridor_context() 会从 corridor-master.blend 借入 Pool / ReflectingPool 对象，并对 ReflectingPoolWater 创建 PreviewWaterMat。

实施要求：
1. 删除池体和水面的导入筛选条件。
2. 删除 PreviewWaterMat 特判。
3. 继续导入 Garden 所需的 EastArcade、PierBase、GardenTerraceWalk、GardenLawn、Olive、Cypress、CanopyOverhang、DistantTerraWall 等环境资产。
4. 保留原九件展品、北端展墙、南端座椅、Garden 入口和 H03 机位。
5. 新增 Garden Work Archive 卫星展陈桌，按本任务书尺寸、位置、材质和内容约束制作。
6. 同步平移两组展架及所有附属构件，保证 1.35m 净入口。
7. 重新烘焙 Garden architecture、furniture 与 direct.glb，更新 courtyard manifest。

### D. 资产与依赖清理

- corridor manifest 删除 water 字段。
- 旧 water.glb 不再被任何脚本或前端引用；确认无引用后删除旧文件。
- props.glb 中不得残留 PoolBasinBed、PoolRim*。
- corridor-master.blend 与 Garden 离线预览中不得残留 ReflectingPoolWater 或池沿。
- 不要通过隐藏对象、透明材质或覆盖平面假装完成拆除。
- 更新 2.5 自己的资产变更说明和 QA 记录；不要篡改历史 v2.4 QA 报告。

---

## 4. 统一美术语言与视觉验收标准

正式方向：European Illustrated Architectural Atelier（欧漫建筑插画 × 编辑式设计 × 精致建筑模型 × 细腻材质光影）。

视觉关键词：
- Mediterranean Dry Sculpture Courtyard。
- 温暖、克制、安静、建筑化、编辑式策展。
- 大面积暖石材和自然砾石留白，少量灰绿植栽、陶土器物、低矮雕塑石。
- 让橄榄树影、拱廊阴影、石材微表面和木铜细节成为视觉重点。
- 不要把庭院做成密集植物园、普通景观小区或商业地产样板间。

严格沿用品牌七色：
- 艺术象牙白 #F2F0EB
- 暖色建筑石 #E4E0D7
- 烟熏胡桃木 #8E715F
- 植物灰绿 #849176
- 墨色石墨 #202321
- 陶土红 #A04D3E
- 哑光古铜 #AC8B5C
- 干景砾石可用暖灰 #D7D0C1

材质与光照：
- 洞石 / 石灰岩：真实细微孔隙、哑光、细缝、柔和 8–16mm 倒角；不发黄、不发黑、不做塑料感。
- 砾石：自然暖灰颗粒与清晰边界，不用纯白平面贴图。
- 胡桃木：真实木纹方向、细腻边缘与合理厚度。
- 古铜：哑光微反射，不做镜面金属。
- 植物：橄榄、意大利柏、薰衣草、迷迭香、少量龙舌兰 / 观赏草；控制数量和高度，保留建筑视线。
- 延续 2.4 的 Cycles + AgX Medium High Contrast、午后东侧斜阳与清透天光；能使用 OptiX 时沿用现有 GPU 管线。
- 禁止全场景粗黑描边、全场景 Toon Shader、全场景 Bloom、夸张镜面反射和高饱和灯光。

参考图：
- docs/design-v24/H03-garden-eyelevel.png
- docs/design-v24/spec-garden-plan-and-poster-states.png
- docs/design-v25/garden-dry-courtyard-v25-plan.svg
本轮概念效果图只用于美术氛围参考，不能当作几何尺寸、真实材质贴图或 WebGL 验收截图。

---

## 5. 执行顺序

1. 检查分支、工作区、源码、manifest、资产引用和 Blender 安装位置。
2. 全局搜索所有池体 / 水面对象、材质、导出和前端引用，建立完整删除清单。
3. 修改 corridor Blender 源码：拆除池体，补齐连续干景地面和动线。
4. 运行 corridor 生成管线，检查 corridor-master.blend、GLB 和 manifest。
5. 修改 Garden 离线场景引用、展架坐标与卫星档案桌。
6. 运行 Garden Blender 烘焙与导出管线。
7. 清理 app.js 水景加载和 Shader 逻辑。
8. 检查所有 manifest、GLB 和脚本引用，确认没有旧水景残留。
9. 启动独立 2.5 预览，优先使用 http://127.0.0.1:8775/；不要关闭或覆盖 2.4 的 8774 预览。
10. 进行 Blender 离线渲染与 WebGL 同机位对照，持续修正构图、尺度、材质、光影和净空问题。
11. 完成 QA、更新 2.5 交付文档，再提交 Git。

先定位实际 blender.exe。若机器找不到 Blender，不得伪称已经完成烘焙或实模验收；应先完成可安全完成的源码工作，并明确报告缺失环境及阻塞项。不要手工伪造 GLB 或截图。

---

## 6. 必须通过的验收

### 几何与空间
- 原水池池底、池沿、水面全部消失，不存在凹陷和残余池边。
- 干景地面与相邻 GardenTerraceWalk / Corridor 地面连续、无碰撞空洞、无突兀台阶。
- 南北主步道和入口连接带净宽均不小于 1.35m。
- 档案桌不侵入步道；低石、花器、植物不侵入通行净空。
- Work → Garden → Notes 的户外景观连续，空间节点和建筑入口不变。
- 九件展品全部保留、可见、可达、无遮挡，所有原交互对象名和内容绑定不变。
- 两组展架之间实际净入口达到 1.35m。

### 资产与代码
- corridor manifest 保持 period=30，保留原 groups 和 foliage，删除 water 字段。
- app.js 不再加载 water.glb，不再包含水面 Shader 或动画更新时间。
- Blender corridor master、props.glb、Garden 离线预览均无池体、水面或池沿。
- 不能因为移除水景而丢失相邻树木、远景建筑、拱廊、长廊地面、房间门或灯具。
- 全站 19 项唯一 Content ID、Work 的 #room/work、Garden 九件展品和旧 URL 均正常。

### 视觉与运行
- 使用 v2.4 CAM_H03_MAIN 主机位：
  position [2.88, 1.56, -14.50]
  target [3.35, 1.48, -18.80]
  fov 56°
- 使用 CAM_H03_SOUTH：
  position [3.10, 1.56, -17.60]
  target [3.15, 1.44, -13.20]
  fov 56°
- 输出至少 H03 主视角、Garden 南向回望、Work 入口过渡、Notes 北端过渡四组实际渲染 / 浏览器截图。
- Blender 离线图与 WebGL 图必须同机位对照；不要用效果图冒充真实截图。
- 浏览器 Console / Runtime 错误为 0。
- 四视口回归：1920×1080、1440×900、820×1180、390×844。
- 回归 v2.4 双模式切换、房间进出、九展品交互、阅读器、移动端操作；不得因水景拆除破坏旧功能。
- 运行现有可复用的 v2.4 回归测试，并新增 v2.5 专项检查；历史报告只读。

若某项无法实测，必须标为未验证并说明原因，不能写“全部通过”。

---

## 7. 最终交付

完成后必须提供：
1. 可运行的 2.5 本地预览地址（优先 8775）。
2. 2.5 实际 Blender 母版、重新烘焙的 GLB / JPG 与 manifest。
3. 更新后的 corridor / Garden 建模脚本与 app.js。
4. 2.5 平面图、实施说明、资产变更清单和 QA 报告。
5. H03、H03_SOUTH、Work、Notes 的实际截图及 Blender / WebGL 同机位对照。
6. 四视口截图和关键交互回归结果。
7. Git 分支、提交记录、工作区状态。
8. 明确列出已完成、未完成、未验证项及真实原因。

最终提交前运行 git diff --check，确认只改动 2.5 任务相关文件；在目标分支提交，不合并到 master，不覆盖旧版本。

最重要的验收原则：**保留 2.4 已有的建筑、展品、交互和品质，只把原水池真正改造成一座有完整动线、合理尺度、真实材质和精致光影的干式艺术庭院。不要为了改造庭院牺牲整个空间系统。**