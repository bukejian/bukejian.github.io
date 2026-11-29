# Rizet Ngan · Spatial Experience 3.3 执行计划书（Codex 完整施工规范）

- **项目路径**：`E:\个人网站\rizet-house-v26`
- **工作分支**：`feat/spatial-experience-3.3`（已从 3.2 验收基线 `303c389` 切出）
- **核心定位**：在完全保留 3.2 建筑空间结构、内容体系、阅读器/手账抽屉与 60 FPS 丝滑体验的前提下，完成 **14 项实机深度精修与体验抛光 + 首屏 Overview「暖石建筑摄影工坊」美术光影升级**，并解决上线公网前的包体体积与预加载体验短板。
- **渲染与烘焙环境**：
  - **Blender Cycles 烘焙**：必须使用本机已安装且支持 RTX 3050 OptiX 的 **`E:\个人网站\rizet-g5-r-blender52\Scripts\python.exe`**（`bpy` 5.2.4 LTS + OptiX GPU）。
  - **常规图像处理 / QA 脚本**：可使用 `E:\个人网站\rizet-e2-blender-env\Scripts\python.exe`（PIL 13 + numpy 2.5）或系统 Node/Playwright。
- **目标平台**：桌面端为主（Chrome `1920×1080`、`1440×900`、`1280×720` + Edge `1440×900`）。

---

## 0. 硬性保护红线（任何阶段不可突破）

1. **严禁覆写历史资产**：2.4–3.2 所有既有 `.blend`、`.glb`、参考图（如 `*-v32.glb`、`assets/avatar-v30/*`、`docs/design-v32/*`）必须原封不动保留；本轮新资产全部采用 `-v33` 命名或存放在 `scenes/overview/`、`assets/avatar-v33/`、`docs/design-v33/`、`qa/v33/`。
2. **严禁修改全局色彩管理污染已验收房间**：保持 `renderer.toneMapping = THREE.NoToneMapping`（Cycles 烘焙图内置 AgX）；不得通过篡改全局 `sunLight` / `fillLight` / `toneMapping` 来硬调 Overview，以免破坏 3.2 已验收的室内与长廊色调。
3. **严禁引入重型实时后处理**：禁止开启全场景实时 ShadowMap、动态体积雾、大范围 Bloom、实时 SSAO 或持续运行的高开销噪声 Shader，桌面端保持稳定接近 60 FPS。
4. **严禁推远端 / 合并主干**：仅在 `feat/spatial-experience-3.3` 完成本地开发、验证与单次干净本地提交；绝不 `git push`，绝不切回或合并 `master`。
5. **严禁无实拍验证宣称完成**：每一项视觉/交互修复必须以浏览器实机同视角截图（对照 `docs/design-v33/reference/`）+ 自动化 QA 报告 + 逐张人工审片为依据，绝不以“模型存在/无报错”代替美术与交互验收。

---

## 1. 已预置就绪的 3.3 输入资产清单（执行前必读）

在开始编码和建模前，请先阅读/检查以下已预置完毕的资产与参考图：

| 目录 / 文件 | 用途 |
|---|---|
| `assets/avatar-v33/host-v33-body.png` | **已精抠并目视验收**：无围巾尾干净主理人底图（`509×998` RGBA，透明区 RGB=0） |
| `assets/avatar-v33/host-v33-scarf.png` | **已精抠并目视验收**：像素对齐的独立垂落围巾尾 + 流苏层（`509×998` RGBA，透明区 RGB=0） |
| `assets/avatar-v33/host-v33-sketch.png` | 对应的无围巾尾铅笔线稿底图 |
| `assets/avatar-v33/host-v33-scarf-sketch.png` | 对应的独立围巾尾铅笔线稿层 |
| `assets/avatar-v33/host-v33-blink.png` | 闭眼图层（透明区 RGB=0） |
| `assets/avatar-v33/host-v33-rig.json` | 完整双图层锚点配置（含精准 `scarfTailPivot` 与 `scarfFringeEnd`） |
| `docs/design-v33/reference/avatar-v33-qa-sheet.png` | 双图层围巾 4 联校验图（验证底图无痕、围巾独立、摆动零扭曲裤子） |
| `docs/design-v33/reference/overview/03_Overview_High_Fidelity_Target_16x10.png` | **Overview 美术效果目标图（16:10）** |
| `docs/design-v33/reference/overview/01_Overview_Original.png` | Overview 结构与相机基准图 |
| `docs/design-v33/reference/overview/02_Visual_Style_Reference.png` | 3.0 欧漫暖石风格基准图 |
| `docs/design-v33/reference/overview/Overview_美术升级_交接说明.md` | Overview 详细色值、材质与验收规范 |
| `docs/design-v33/reference/issues/issue-01-*.jpg` ~ `issue-12-*.jpg` | **用户实机标注的 12 张 3.3 待修问题实拍图（逐一对应下文任务）** |
| `docs/design-v32/reference/01_entrance_high_res.png` | 南端大门高保真美术参考基准 |

---

## 2. 推荐施工顺序（严控依赖，杜绝返工与幽灵阴影）

> **核心顺序原则**：Overview 建筑沙盘复用的是真实场景第 0 段建筑，因此**必须先完成所有建筑/植被/大门/室内的 3D 修改，最后再联合烘焙 Overview 底座、剖切墙顶与透明定向阴影贴图**，确保沙盘与实景 100% 一致。

```
阶段 A（交互、着色器与前端基建修复）
  ├─ T1：双图层围巾着色器改造（hero-collage.js）
  ├─ T2：展品悬停防穿模变黑（interaction.js）
  ├─ T3：门前停驻居中原地决策（取消远距悬空卡，app.js + style.css）
  ├─ T4：4 处 3.2 视觉微瑕 + Explore 轻提示整理 + 相机 near=0.15 防闪屏底座
  └─ T5：四室动线深度梳理与收敛（尤其 Lab 4 站递进视点）

阶段 B（Blender 3D 场景精修、去穿帮与 Z-fighting 全站巡检）
  ├─ T6：东侧庭院拱洞门框严丝合缝改造（issue-01）
  ├─ T7：Writing 庭院清空展墙前遮挡大树（issue-03）
  ├─ T8：Lab 打通西墙灰色假玻璃 + 替换重复书架/贴图 + 删除悬空花盆（issue-04/05/06）
  ├─ T9：南端深胡桃木玻璃格栅大门深度精雕去塑料感 + 橄榄树盆景升级（issue-12）
  ├─ T10：长廊尽头 ITom 式自动感应双开 `∞` 循环门（3D 建模 + 自动推开逻辑）
  ├─ T11：About 偏暗盆栽提亮 + 全站 Z-fighting 几何错位巡检（≥3-5mm，issue-08/09）
  └─ T12：全站 GLB 资产大瘦身（植被实例化/复用 + WebP 贴图压缩，目标总首屏 ≤45MB）

阶段 C（Overview「暖石建筑摄影工坊」美术光影升级 + ITom 式撕纸预加载）
  ├─ T13：Blender 联合烘焙 `scenes/overview/overview-stage-v33.glb` + 透明定向阴影贴图
  ├─ T14：Overview 透明 Canvas + CSS 暖象牙无边棚拍渐变 + 右上微风淡树影 + 01-04 档案纸标签
  └─ T15：ITom 式暖象牙棉纸线稿描边预加载器（0→100% 真实进度 + 沿中轴撕纸展开）

阶段 D（缓存刷新、自动化回归与逐张实机审片验收）
  └─ T16：`?v=33` 缓存版本刷新 + `scripts/qa_v33_full.py` 四视口回归 + H.264 录屏 + QA 报告 + 本地单次提交
```

---

## 3. 逐项详细技术规范（15 项核心任务）

### T1 · 玄关主理人围巾独立图层动画（对照 `issue-07-avatar-scarf-warp.jpg`）
- **改动文件**：`hero-collage.js`
- **具体要求**：
  1. 改读 `assets/avatar-v33/host-v33-rig.json`，并发加载 `body`、`scarf`、`sketch`、`scarfSketch`、`blink` 5 张预乘安全纹理（均已处理好透明区 RGB=0）。
  2. 在同一个 WebGL Fragment Shader 内分两层采样，严禁额外新建 Canvas 或 DOM：
     - **底层身体**：`vec2 pBody = bend(vPaper, elbow, hand, wave, 0.066);` —— **彻底移除**底层对 `scarfPivot` 的 `bend()` 调用，确保毛衣、皮带、西裤、大衣下摆 100% 纹丝不动；
     - **顶层围巾尾**：围绕 `scarfPivot → fringe` 做柔和微风飘动（可用 `along` 驱动柔和二次摆动 + 轻微正弦波浪位移，顶部 `along <= 0.08` 权重为 0 牢牢衔接到领口围巾圈下沿，底部流苏摆幅约 `2.5°–4.5°`）；
     - 两层均统一应用相同的铅笔→水彩揭示遮罩 `brush`，最后以标准预乘 `over` 混合（`outCol = scarfCol * scarfA + bodyCol * (1.0 - scarfA)`，`outA = scarfA + bodyA * (1.0 - scarfA)`）输出。
  3. 保持 `premultipliedAlpha: true`、`setClearColor(0x000000, 0)`、`transparent: true` 与 Edge 上下文恢复 `warmPortrait()` 逻辑不变。
- **验收标准**：玄关停留 5 秒观察，围巾尾柔和飘动、流苏清晰，西裤折线与皮带扣像素级静止零畸变，人物四周零白框。

---

### T2 · 展品鼠标悬停防穿模变黑（对照 `issue-10-hover-clip-writing.jpg`、`issue-11-hover-clip-lab.jpg`）
- **改动文件**：`interaction.js`（重点检查 `registerExhibit` 与 `update()` 第 476–500 行）
- **根因**：此前对 `kind === 'book'` 及桌面/斜阅读台平放薄纸强加了 `rotation.z += -0.06` 倾斜旋转，且部分展品 `liftDir` 未严格沿其真实世界正面外法线方向，导致薄卡片一角下沉扎进深胡桃木板露黑穿模。
- **具体要求**：
  1. **彻底移除**平放/斜放纸张与 `kind === 'book'` 的歪斜旋转（`rotation.z += -0.06`）；
  2. 注册展品时，基于展品网格局部正面法线经 `matrixWorld` 变换（剔除平移，仅旋转归一化），并校验与相机/表面朝向一致，计算出**严格垂直于承载面的真实外法线 `liftDir`**；
  3. 悬停抬升距离收紧至优雅克制的 **`0.012–0.018` m（1.2–1.8 cm）**，配合全彩唤醒（`uReveal → 1.0`）+ 柔和哑光古铜边光（`uBronzeRim`）；
  4. `hanging` 类悬挂画保持极轻微自然微摆且确保不后仰撞墙。
- **验收标准**：在 Writing 斜阅读台、Lab 工作台薄纸、Notes 书架画框、About 墙面展板逐一悬停截图，全部零穿模、零露黑边、光标与高亮反馈干脆利落。

---

### T3 · 注视房门取消左侧远距悬空卡，改为门面居中原地展开决策（对照 `issue-02-door-focus-card.jpg`）
- **改动文件**：`app.js`、`index.html`、`style.css`
- **具体要求**：
  1. 彻底取消停驻房门时浮在画面最左侧远端的 `#doorFocusCard` 弹出逻辑；
  2. 当长廊导览靠近/停驻在任意房门前（`doorFocus.state === 'PAUSED'`）时，门板如 3.2 顺时针外展面朝用户，**在门面中央卡片位置原地呈现清晰可交互的暖棉纸决策卡**（通过 3D 门面卡片世界坐标实时投影锚定在门面正中下方，取代静态重复提示，避免“门上有一张假卡 + 旁边又飘一张真卡”的割裂感）：
     - 展示房间编号/中英文标题、一句话简介，以及清晰可点击的主按钮 **`进入空间 →`** 与次操作 **`返回长廊 · Esc`**（或继续向下滚轮跳过前进）；
     - 悬停时柔和微提亮，鼠标始终停留在画面中心附近，单手微移即可点击进屋；
  3. 离开停驻区或进入房间时丝滑淡出，不残留 DOM 遮挡。
- **验收标准**：4 扇房门停驻态实机截图确认：画面左侧彻底清爽无孤立远距卡片；门面中央决策卡清晰居中、无双卡重影、点击即进房、按 Esc/滚轮即顺畅继续前行。

---

### T4 · 4 处 3.2 轻量视觉微瑕 + Explore 轻提示 + 相机深度精度加固
- **改动文件**：`app.js`、`style.css`、`index.html`、`explore.js`
- **具体要求**：
  1. **南大门停驻界面（`mode === 'doorstep'`）左上角 `Rizet Ngan`**：在 [style.css](file:///e:/个人网站/rizet-house-v26/style.css#L162-L174) 选择器中补入 `body[data-mode="doorstep"] .brand`，使其获得与其他三维室内一致的暖象牙胶囊轻衬，避免浅色石灰岩墙面下字标发虚；
  2. **南大门门楣铭文居中圆点**：检查 `RIZET NGAN · AI PRODUCT LAB` 浮雕网格与纹理，确保中间圆点居中、立体暗古铜质感清晰不与石墙糊成一片；
  3. **Explore 自由探索未锁定态合并重复底条**：清理未锁定指针时屏幕下方同时出现两条重叠/重复提示条的问题，收敛为**单一、简洁的暖象牙轻提示条**：`点击画面锁定视角 · WASD 移动 · Shift 快跑 · Space 跳跃 · Esc 退出`；进入锁定探索后缩为极简半透明角标提示（不遮挡视野）；
  4. **相机深度缓冲基础加固**：将 [app.js](file:///e:/个人网站/rizet-house-v26/app.js#L88) 中 `PerspectiveCamera` 的 `near` 从 `0.05` 提升至 **`0.15`**（同时检查第一人称贴墙与过门时无裁剪穿帮），为全站消除 Z-fighting 提升 ~3 倍深度精度；对薄平面贴片/投影面统一设置 `polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1`。

---

### T5 · 四室动线深度梳理与收敛
- **改动文件**：`app.js`（`roomStopPose` / 各室引导停靠点表）
- **具体要求**：
  1. **`01 / LAB & WORKS`**（双开间工坊）：收敛为清晰的 **4 站递进动线**，避免零散跳跃或镜头过挤：
     - `01 · 空间全览与转角清窗`（进门总览，同时展示清透西窗自然光与主工作台）
     - `02 · 主工作台与核心产品作品`（聚焦桌面原型与核心项目展陈）
     - `03 · 书架陈列与实验样本`（聚焦翻新后差异化书架与设计草图）
     - `04 · 墙面方法论与实践展板`（正对墙面展板，文字清晰可读）
  2. **`02 / WRITING`（思考庭院）**：在 T7 清空遮挡大树后，复校庭院各视点机位与朝向，确保西展墙长文板、斜阅读台、庭院轴线与远山构图完整、不裁字、不贴树干。
  3. **`03 / NOTES` & `04 / ABOUT`**：逐站核验镜头位置、视野 FOV 与右侧导航点标签，确保无穿墙、无背对展品、滚轮切站平滑自然，右侧轻量 `↕ 滚轮切换` 提示保持克制不抢戏。

---

### T6 · 东侧 `02 / WRITING` 庭院门框严丝合缝改造（对照 `issue-01-courtyard-doorframe.jpg`）
- **改动脚本与资产**：基于 `scripts/build_v32_common.py` / `scripts/build_v32_courtyard.py` 建立 `scripts/build_v33_courtyard.py` 与 `scenes/corridor/walls-v33.glb` / `scenes/doors/door_courtyard_v33.glb`
- **根因**：长廊东侧罗马拱洞净高 ~3.2m，而外展弧顶房门净高 ~2.5m，导致门扇上方和两侧露出巨大悬空缝隙，显得像门没装好。
- **具体要求**：
  1. 在东侧 `02 / WRITING` 所在罗马拱洞内增补**定制石灰岩内收拱套墙（Arch Infill / Tympanum）**，精准收口至与 `door_courtyard` 弧顶轮廓完全一致的门洞尺寸（余量仅真实门缝 `4–6mm`）；
  2. 沿内收门洞内圈增设完整的**深胡桃木门框（Jamb & Arch Trim）与古铜合页座**，使前门框外展门关闭时严丝合缝、打开时轴线完全贴合门框，彻底根治穿模与“大门洞配小门”的违和感；
  3. 用 Blender 5.2.4 Cycles OptiX 重新烘焙受影响的东墙拱洞与庭院接合面光照。

---

### T7 · 清空 `02 / WRITING` 展览墙前遮挡大树（对照 `issue-03-courtyard-blocking-tree.jpg`）
- **改动脚本与资产**：`scripts/build_v33_courtyard.py` → `scenes/courtyard/courtyard-v33.glb`、`scenes/corridor/foliage-v33.glb`
- **具体要求**：
  1. 彻底移除紧贴庭院西侧展墙、遮挡拱门和展板文字的前排大树树干；
  2. 将庭院橄榄树合理重新布局到**东侧红陶矮墙内侧草坪、庭院远端北角及视野外侧背景**，在保持地中海午后斑驳树影与远景层次的同时，让西侧展墙与斜阅读台视野 **100% 开阔通透**；
  3. 同步重烘庭院地面与展墙 Cycles 阴影贴图（绝不残留被删大树的旧树根暗影！）。

---

### T8 · `01 / LAB & WORKS` 三项穿帮治理（对照 `issue-04`、`issue-05`、`issue-06`）
- **改动脚本与资产**：新建 `scripts/build_v33_lab.py` → 输出 `scenes/lab/*-v33.glb`（并在 `app.js` 切换引用）
- **具体要求**：
  1. **打通西墙灰色假玻璃（`issue-04-lab-grey-glass.jpg`）**：查明并移除西侧大窗格后面的不透明灰色背板/错配贴图，替换为真实通透清玻璃材质（`opacity ~0.12`、带 PMREM 柔和反射），窗外透出柔和明亮的地中海暖光背景与远景绿意/暖石庭院轮廓，不再是一块死灰贴图；
  2. **消除书架机械重复感（`issue-05-lab-repetitive-decor.jpg`）**：
     - 重建书架陈列：打破三排一模一样复制的假书阵列，做出高矮厚薄错落的暖灰/深棕/陶土/橄榄绿精装书组、倾斜斜靠书本、建筑图纸卷筒、手工陶杯与小型模型摆件；
     - 替换书架下方/墙面连续贴了 3 次完全相同的建筑小图，改为 **3 张视觉构图与信息各不相同的精致建筑草图 / AI 交互线框 / 工艺样卡**；
  3. **清理书架左侧悬空遗留花盆（`issue-06-lab-floating-pot.jpg`）**：定位并彻底删除书架左边缘与墙角交界处未清理干净的悬空遗留花盆网格及残余投影；
  4. 完成后用 Blender 5.2.4 Cycles OptiX 重烘 `lab` 静态光照贴图，确保书架层次丰富、质感温润。

---

### T9 · 南端深胡桃木玻璃格栅大门深度精雕去塑料感（对照 `issue-12-entrance-plastic-feel.jpg` 与 `docs/design-v32/reference/01_entrance_high_res.png`）
- **改动脚本与资产**：基于 `scripts/build_v32_entrance.py` 建立 `scripts/build_v33_entrance.py` → `scenes/entrance/entrance_doors_v33.glb`
- **具体要求（逐项对标高保真参考图消除 5 处塑料感）**：
  1. **默认门缝与长廊透光**：[app.js](file:///e:/个人网站/rizet-house-v26/app.js#L278) 中 `mode === 'doorstep'` 默认门缝角度由 `8°` 调宽至 **`15°`**（悬停约 **`21°`**），让长廊深处的暖阳光带与拱廊透视清晰透出；
  2. **深胡桃木门扇精雕 + 真实古铜踢脚板**：加深门芯双层凹凸线脚倒角与阴影槽，优化胡桃木 PBR 纹理对比与微妙油润质感（避免发灰发平）；门底踢脚板由生硬亮银条改为带细微铆钉/拉丝纹理的**哑光做旧古铜踢脚板**；玻璃格栅改为清透低雾暖反光玻璃；
  3. **古铜壁灯暖金辉光**：细化两侧壁灯灯帽与古铜支架造型，在灯罩内加柔和暖金渐变发光芯，并用 Cycles 在石灰岩墙面烘焙出真实的**暖金上下漫射光晕**；
  4. **石灰岩门墙午后斜阳**：增强门墙石灰岩微凹凸肌理、拱洞深凹槽 AO 以及右上方落到墙面的自然斜阳树影明暗层次；
  5. **门口两盆橄榄树与书叠咖啡小景**：彻底替换当前干瘪发黑的橄榄树叶与光面塑料白盆，改用**饱满银绿透光橄榄叶簇 + 质朴做旧风化陶土大花盆 + 细密垂坠常春藤边饰**；左侧石台精雕做旧精装书叠与小巧白瓷咖啡杯，全面看齐参考图质感。

---

### T10 · 长廊尽头 ITom 式自动感应双开 `∞` 循环门
- **改动脚本与资产**：`scripts/build_v33_corridor.py` → `scenes/corridor/loop_door_v33.glb` + `app.js` + `explore.js`
- **具体要求**：
  1. **位置与建筑风格**：放置在每个 `PERIOD = 30m` 周期末端（`04 / ABOUT` 之后、衔接下一个循环起始拱跨的位置），采用与南端大门一脉相承的**深胡桃木玻璃格栅双开拱门**，门楣居中饰有一枚克制的**哑光古铜 `∞` 徽记**，清晰传递“准备进入下一个长廊循环”的空间仪式感；
  2. **自动感应丝滑推开**：
     - Guided 导览模式与 Explore 自由探索模式均生效；
     - 当相机沿长廊靠近该门距离 `< 5.5m` 时，古铜把手自动轻压、双扇门平滑向内/两侧自动推开至 `78°–82°`，用户**无需停顿或点击**即可自然穿门进入下一循环，穿过身后约 `3.5m` 后门扇柔和自动合拢；
     - 自由探索模式下该门不设阻挡空气墙（碰撞体放行）。
  3. Overview 沙盘视图中可保持该门隐藏或轻闭，不破坏原有全景建筑轮廓。

---

### T11 · `04 / ABOUT` 盆栽提亮 + 全站 Z-fighting 移动闪屏系统性根治（对照 `issue-08`、`issue-09`）
- **改动脚本与资产**：全站 `build_v33_*.py` + `scripts/audit_zfighting_v33.py`
- **具体要求**：
  1. **`04 / ABOUT` 两侧偏黑盆栽**：提升叶片透光基底色与表面微弱暖漫射，消除“一团黑影”观感；
  2. **全站 Z-fighting 根治巡检**：
     - 编写自动化几何巡检脚本扫描全站 `corridor`、`entrance`、`doors`、`lab`、`courtyard`、`notes`、`about` 中所有门底金属踢板、门框下沿、踢脚线背面、墙体交接缝、石板地面拼缝、展板背板与墙面贴合处；
     - 强制所有平行叠合面保持 **`≥ 3–5mm` 几何错位落差**，消除 `y = 0` 或同平面共面重叠；
     - 在 Blender 中检查无重合双面网格后重导出，并在浏览器中沿长廊连续前进/后退 + 转头录制检验，确保门底、踢脚线、门框、墙角 **0 闪屏**。

---

### T12 · 全站资产包体大瘦身（公网可上线级别）
- **现状审计**：3.2 首屏加载总包体达 `112.6 MB`，最大元凶为 `scenes/corridor/foliage-v32.glb`（**37.26 MB**，树叶未共享几何/材质）、`entrance_doors_v32.glb`（11.90 MB）、`lab/plants-v32.glb`（4.06 MB）。
- **瘦身手段（严禁明显降画质）**：
  1. **植被几何共享与实例化**：对橄榄树叶簇、柏树冠、藤蔓叶片采用共享 Mesh / `InstancedMesh`（在 Blender 用 linked data-block 或导出轻量叶簇原型 + JSON 实例变换矩阵由 `app.js` 构建 `THREE.InstancedMesh`），将 `foliage-v33.glb` 从 `37.26 MB` 压降至 **`≤ 6–8 MB`**，同时 Draw Call 同步大幅下降；
  2. **贴图高效编码**：对所有新建/重烘的 `-v33` GLB 贴图使用高质量 WebP（或合理 1K/2K 分级，光照烘焙图与漫反射图质量 `85–90`，无明显色带与糊边）并做 glTF 纹理去重；
  3. **按需分层加载（非阻断）**：Overview 首屏加载期间预加载核心沙盘、入口与首段建筑，确保推门后丝滑无卡顿，同时将首屏总传输体积从 `112.6 MB` 压降至 **`≤ 45 MB`**（并可在 QA 报告里列明前后每个 GLB 体积对比表）。

---

### T13 + T14 · Overview 首屏「暖石建筑摄影工坊」美术光影升级（核心美学升级）
> **严格对照**：
> - 美术目标：`docs/design-v33/reference/overview/03_Overview_High_Fidelity_Target_16x10.png`
> - 构图与相机基准：`docs/design-v33/reference/overview/01_Overview_Original.png`
> - 详细规范：`docs/design-v33/reference/overview/Overview_美术升级_交接说明.md`
> - **以及用户已拍板的 5 项工程适配 + 选项 B**（以下全部为必做项）：

1. **WebGL 透明通道 + CSS 无边暖象牙摄影棚背景（适配 1）**：
   - `app.js`：`WebGLRenderer` 开启 `alpha: true`；Overview 模式下移除原 148m 纯白 `groundDisc`，设置 `scene.background = null`、`scene.fog = null`、`renderer.setClearColor(0x000000, 0)`；进入 `doorstep / guided / room / explore` 时立即切回不透明 `corridorFogColor`、`corridorFog`、`skyDome` 与 `renderer.setClearColor(corridorFogColor, 1)`，零副作用影响室内。
   - `style.css` + `index.html`：在 `canvas#view` 下方放置 Overview 专属背景层（仅 `body[data-mode="overview"]` 可见，离开时柔和淡出）：
     - 无缝暖象牙摄影棚渐变：左侧文字安全区 `#FBF8F0` → 中央过渡 `#F5EFE4` → 右上 `#EEE5D8` → 右下 `#E7DDCF`，保证左侧约 34% 区域始终明亮洁净、深炭黑主标题高对比可读；
     - 极低透明度手工棉纸微纹（正常观看不显颗粒）；
     - **右上角极淡柔化树影装饰层**（透明 PNG/SVG，仅落在右上背景区，严禁侵入左侧 34% 标题区），叠加极慢微风呼吸漂移（周期 ~18s，位移 `< 6px`，`prefers-reduced-motion: reduce` 下自动静止）。
2. **专属 Blender Cycles 烘焙展示底座与剖切件 `scenes/overview/overview-stage-v33.glb`（适配 2 + 3 + 选项 B）**：
   - 在 **T6–T11 全部 3D 改造完成后**，新建 `scripts/build_v33_overview.py`，将第 0 段最新主建筑模型（含清树后庭院、新拱门框、新南门、新 Lab 窗）与 Overview 底座、外墙和 Section Cap 放进同一 Blender 场景联合布光（主光：左上方 `35°–40°`、`4900K` 午后柔日光；补光：右前方低 1.5–2 档柔光；低强度暖中性环境光）进行 Cycles OptiX 烘焙，仅导出 `overview-stage-v33.glb` 整体替换 [app.js](file:///e:/个人网站/rizet-house-v26/app.js#L169-L230) 里那 9 块纯色程序化白方块（`plinth`、`plinthStep`、`westExterior`、`northCap`、`southCap`、`topCapW`、`topCapCorridorW`、`topCapCorridorE`）及旧 `shadowPlane`：
     - **三层微倒角建筑展示底座**：上层哑光石灰岩 `#CDBCA3`（roughness `0.75–0.85`）、侧边暖砂岩 `#A18C73`（视觉可见厚度约 `10–16px`）、下沿极窄深胡桃木阴影缝 `#6D5947`，边缘带 `2–3mm` 精致微倒角；
     - **底座左前齐平收边（避让左下提示字）**：将 Overview 状态下南入口左前方多伸出的一截纯装饰石板齐平收进规整的矩形展示底座边界内（不动南门实景前院），让左下角「移动鼠标观察建筑 · 向下滚动推门入廊 · 按 WASD 自由探索」文字自然落在干净暖象牙背景上，彻底根治文字压石板；
     - **Lab 与 Notes 中间空档（已拍板选项 B）**：保持凹槽敞开，铺设与底座统一的哑光暖石灰岩地面，并由 Cycles 烘焙自然的墙脚阴影与接触 AO，彻底消除惨白空洞感；
     - **外墙与 Section Cap**：外墙矿物灰泥 `#E2D7C7` + 剖切墙顶浅石灰岩 `#D9CFBF` + 内部切面边缘 `#B9AA94`，带微倒角柔和高光与细腻石材颗粒，彻底消灭纯白塑料感，且与主建筑接合处保留 `≥ 3mm` 防闪屏间隙；
     - **透明定向长投影贴图**：Cycles 烘焙底座与整座建筑向右下方延伸的柔和定向投影 + 底座接触阴影为带 Alpha 通道的透明贴图平面（`y = -0.88`，开启 `depthWrite: false`），直接柔和叠合在 CSS 暖象牙摄影棚背景上，随鼠标微视差转动与建筑严丝合缝。
3. **01–04 建筑档案纸标签与底部提示配色升级**：
   - 更新 [style.css](file:///e:/个人网站/rizet-house-v26/style.css#L388-L563) 与 [style.css](file:///e:/个人网站/rizet-house-v26/style.css#L2431-L2450)：
     - 标签底色 `#F4EFE5`、边框 `#CFC3B0`、英文 `#373630`、中文 `#82786B`、引线 `#A99B87`、引线节点 `#A57A55`、底部提示文字 `#877D6E`、分隔线 `#C9BEAD`；
     - 改为克制的暖纸卡轻阴影，去掉强毛玻璃与生硬 SaaS 感；
     - 在 1440 桌面视口下，微调 `03 / NOTES` 与 `04 / ABOUT` 卡片水平/垂直错落间距（拉开 `12–16px`），避免贴边拥挤，不改顺序与指向关系。

---

### T15 · ITom 式暖象牙手工棉纸预加载幕（撕纸展开入场）
- **改动文件**：`index.html`、`style.css`、`app.js`
- **具体要求**：
  1. 升级 `#loader` 为**暖象牙手工棉纸全屏加载幕**：
     - 居中展示简洁的欧漫建筑拱廊极细线稿 SVG（利用 `stroke-dashoffset` 随真实资产下载与着色器编译进度 `0% → 100%` 逐笔自然描边呈现），下方配 `Rizet Ngan` 衬线字标 + 克制百分比读数；
     - 进度条挂接真实 `LoadingManager` / 分阶段加载权重（首屏资产 + 纹理 + PMREM + 着色器热身），绝不卡死在 0% 或假跑进度；
  2. 加载完毕进入首帧就绪后，复用 [index.html](file:///e:/个人网站/rizet-house-v26/index.html#L48-L53) 中已有的 `#paperTearLeft` / `#paperTearRight` 锯齿撕纸遮罩，将加载幕沿中轴优雅向左右两侧撕开消退，完整露出已呈现完毕的「暖石建筑摄影工坊」Overview 首屏（`prefers-reduced-motion` 下改为干脆温和淡出）；
  3. 确保自动化 QA 的首帧时间 `bootMs` 与无障碍交互不受阻断。

---

## 4. 验收清单与交付物（T16）

完成全部开发后，必须执行以下验证闭环并产出完整交付物：

1. **缓存版本刷新**：将 `index.html` 中所有 `?v=32` 统一更新为 `?v=33`。
2. **桌面四视口自动化回归 `scripts/qa_v33_full.py`**：
   - 覆盖 Chrome `1920×1080`、`1440×900`、`1280×720` + Edge `1440×900`；
   - 验证项：
     - `Console Error = 0`、`Runtime Exception = 0`、`404 = 0`；
     - 帧率稳定接近 60 FPS（记录各关键场景平均 FPS 与 P95 帧时间）；
     - 首屏资产总体积统计（目标较 3.2 的 `112.6 MB` 大幅压降至 `≤ 45 MB`）；
     - 导出完整实机截图目录 `qa/v33/`（覆盖：预加载描边态、Overview 首屏、南大门停驻、玄关双图层围巾 2 帧对比、长廊与东拱门框、房门停驻居中卡片、Lab 4 站含清玻璃/书架/墙角、Writing 清树后展墙与阅读台悬停、Notes、About 提亮盆栽、长廊尽头 `∞` 循环门自动推开、Explore 轻提示、手账抽屉与季刊阅读器）；
     - 录制 H.264 连续浏览验收视频 `qa/v33/rizet-spatial-3.3-walkthrough.mp4`（含预加载撕纸入场 → Overview 观察 → 推门进玄关 → 漫步长廊进房悬停 → 穿 `∞` 循环门）。
3. **逐张人工审片与对照自评**：
   - 将实拍图与 `docs/design-v33/reference/overview/03_Overview_High_Fidelity_Target_16x10.png`、`docs/design-v32/reference/01_entrance_high_res.png` 及 12 张 `issue-01~12` 红框图逐一肉眼核对；凡有残留穿帮、闪屏、过曝、压字、穿模，必须当轮返修直至通过。
4. **交付文档与 Git 提交**：
   - `docs/design-v33/QA-REPORT-3.3.md`（含四视口性能表、包体瘦身对比表、15 项逐条验收结果与前后对照截图索引）；
   - `docs/design-v33/RELEASE-NOTES-3.3.md`；
   - 确认 2.4–3.2 历史 `.blend` / `.glb` 未被改动；在 `feat/spatial-experience-3.3` 完成单次干净本地提交（不 push、不合并 `master`），汇报提交哈希与验收摘要。
