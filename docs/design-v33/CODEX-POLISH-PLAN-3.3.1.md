# Rizet Ngan · Spatial Experience 3.3.1 质感与交互精修返工规范

- **项目路径**：`E:\个人网站\rizet-house-v26`
- **工作分支**：`feat/spatial-experience-3.3`（起点 `a575741`；本轮继续在 3.3 分支上完成精修并做本地提交，**绝不 push、绝不合并 `master`**）
- **Blender 烘焙环境**：`E:\个人网站\rizet-g5-r-blender52\Scripts\python.exe`（Blender 5.2.4 LTS + RTX 3050 OptiX）
- **已归档本轮实机反馈图**：`docs/design-v33/reference/polish-331/`
  - `01-south-entrance-flat-actual.jpg`（南门偏平现状）
  - `02-corridor-door-card-reveal.jpg`（长廊远距门卡常驻现状）
  - `03-room-interior-no-door-card.jpg`（房间内侧门仍贴卡片现状）
  - `04-explore-hint-borderless.jpg`（Explore 底条硬框与文案不准现状）
- **核心美术基准图**：
  - 南端大门：`docs/design-v32/reference/01-entrance/02-target-reference.png`
  - Overview 建筑沙盘：`docs/design-v33/reference/overview/03_Overview_High_Fidelity_Target_16x10.png`

---

## 硬性保护红线

1. 严禁修改、覆写或删除任何 **2.4–3.2** 历史 `.blend` / `.glb` / 参考资产；
2. 严禁开启全场景实时 ShadowMap、动态体积雾、Bloom 或重型 SSAO；
3. 严禁通过篡改全站 `NoToneMapping` 或室内已烘焙光照去硬调 Overview；
4. 首屏冷启动传输体积必须继续控制在 **`≤ 45 MB`**，四视口稳定接近 **60 FPS**、`0 Console Error / 0 Runtime Exception / 0 404`。

---

## 施工顺序（注意依赖：先改大门与植物，最后联合重烘 Overview）

```
P1：南端大门 + 长廊尽头 `∞` 循环门同步材质与光影精修（含 About 盆栽润色）
  ↓
P2：Overview「暖石建筑摄影工坊」双 2048 烘焙 + 光影层次与树影二次精雕
  ↓
P3：长廊房门卡片「棉纸水彩笔触显影 + 暖金铜边慢呼吸 + 柔光掠过」+ 房间内侧门彻底去卡
  ↓
P4：`02 / WRITING` 思考庭院 4 站紧凑 U 型绕圈动线
  ↓
P5：Explore 自由探索模式无框无底慢呼吸轻提示与准确文案改造
  ↓
P6：缓存参数更新（`?v=331`）+ 四视口回归 + 逐张对照审片 + 本地提交
```

---

## 6 项精修详细技术规范

### P1 · 南端大门 + 长廊尽头 `∞` 循环门同步材质与光影精修（对照 `02-target-reference.png` 与 `01-south-entrance-flat-actual.jpg`）
- **涉及脚本与资产**：`scripts/build_v33_entrance.py`、`scripts/build_v33_corridor.py`、`scripts/build_v33_plants.py`、`app.js`
- **根因诊断（3.3 实查确认）**：
  - `entrance_doors_v33.glb` 中两扇门本体（`Walnut · oiled`、`Dark walnut panel rebate`、`V32 Patinated bronze`）完全未做 Cycles 烘焙，且 `visible_shadow = False`；后两者更是无贴图纯色材质，在关闭实时阴影的 Three.js 中凹槽 0 AO、木纹发灰发平、踢脚板无黄铜质感；
  - 石灰岩门墙偏灰白平滑、拱套圈 UV 条纹拉伸、壁灯缺少磨砂暖金发光罩与墙面柔光晕、停驻张角 `15°` 略窄、橄榄树冠偏黑硬；
  - 长廊尽头 `loop_door_v33.glb` 复用同一套未烘焙胡桃木与纯色踢脚板，需同步拉齐。
- **精修要求**：
  1. **门扇本体 Cycles 自烘焙 + 真实拉丝暖金黄铜 PBR 踢脚板（南门 + `∞` 循环门共用）**：
     - 在 Blender 中让左右胡桃木门扇（门框、双层凹凸镶板、线脚、凹槽阴影边、格栅棂条）在自然微开姿态下分别烘焙独立高精外观贴图（`DoorLeafL_Baked` / `DoorLeafR_Baked`，单扇 `1024×1024` 或合图 `2048×1024` WebP，`KHR_materials_unlit`），呈现参考图同款**油润深红棕胡桃木纹理 + 深邃线脚凹槽 AO + 柔和暖阳倒角高光**；门旋转开关时凹凸立体光影完整随门转动、永不穿帮；
     - 门底踢脚板与长执手升级为带真实拉丝细纹贴图（`baseColor` + `roughnessMap` + `normalMap`）的**暖金拉丝做旧黄铜 PBR 材质**（`metalness ~0.82`、`roughness ~0.30–0.40`，保留四角小铆钉与 PMREM 暖金反射），彻底消除纯色棕塑料块；
     - **将同一套升级后的门扇自烘焙木作 + 拉丝暖金黄铜踢脚板与古铜把手同步应用于 `scenes/corridor/loop_door_v33.glb`（长廊尽头 `∞` 循环门）**，并同步润色门楣 `∞` 古铜徽记金属质感；
  2. **南门壁灯暖金灯笼 + 墙面柔和辉光**：
     - 壁灯加装**磨砂暖金渐变发光玻璃灯罩**（不再是一根孤立细黄管），并在 Cycles 烘焙中增强灯周上下柔和暖金漫射光晕，使石灰岩门墙在壁灯四周映出温柔暖金光圈；
  3. **石灰岩门墙粗粝肌理 + 拱套圈去拉伸 + 午后斜阳树影**：
     - 调暖调润外墙石灰岩灰泥色阶与微观凹凸质感，修正拱洞石套圈（Arch Surround）UV 接缝与竖条纹拉伸，强化右上方午后斜阳树影与拱内深凹阴影对比；
  4. **停驻门缝张角优化**：
     - `app.js` 中 `mode === 'doorstep'` 停驻门缝由 `15°` 放宽至 **`26°`**（悬停约 **`34°`**），`mode === 'overview'` 设为 **`24°`**，将长廊内部暖金吊灯序列与地面阳光斜带漂亮地透出来；
  5. **门口两盆橄榄树与陶土盆精修 + About 盆栽润色**：
     - 南门两只大肚陶土盆改做**浅米灰风化斑驳石陶质感**（去黄去塑料光泽）；橄榄树冠改为更蓬松柔和的**银绿透光叶簇**（带柔和暖阳亮面梯度，减少暗黑细硬枝条感），盆沿垂蔓改为更自然细密的柔叶；
     - 顺手润色 `scenes/about/plants-v33.glb`（`build_v33_plants.py`）两盆植物，提高在亮红陶墙前的银绿柔和层次，消除发黑干瘦感。

---

### P2 · Overview「暖石建筑摄影工坊」二次精雕（对照 `03_Overview_High_Fidelity_Target_16x10.png`）
- **涉及脚本与文件**：`scripts/build_v33_overview.py`、`style.css`、`app.js`
- **根因诊断（3.3 实查确认）**：
  - `build_v33_overview.py` 将 22.7m×34.4m 底座+外墙+剖切顶+石板全部塞进单张 `2048` 贴图（像素密度仅 ~30px/m），且侧边误用偏暗粗糙的 `rock_surface`，导致左前底座和剖切墙顶发暗发脏发糊；
  - `style.css` 右上树影最终有效透明度仅 `0.13`（几乎看不见），且 `capture_shadow()` 将地面投影压至 `alpha <= 104/255` 且做了 `alpha ** 1.33` 衰减，右下定向长投影过弱。
- **精修要求（必须在 P1 南门与植物完成后再联合烘焙）**：
  1. **拆分为双 `2048` 高精烘焙图集**（总增量 `< 0.5 MB` WebP，完全守住 45MB 红线）：
     - 图集 1（`OverviewPlinthBaked331`，`2048×2048`）：三层展示底座 + 左前规整石板露台与拼缝 + Lab–Notes 凹槽暖石灰岩地面；
     - 图集 2（`OverviewSectionsBaked331`，`2048×2048`）：外墙矿物灰泥 + 全部剖切墙顶 Section Cap + 内部切面边缘；
  2. **底座与剖切墙顶提亮去脏 + 锐利微倒角高光**：
     - 底座顶面与侧边均改用**明净哑光暖石灰岩/细砂岩**（顶 `#DFD0BA`、侧 `#C4B198`，严禁使用黑灰粗糙 `rock_surface`），底沿保留精致极窄深胡桃木缝 `#6D5947`；左前侧露台补齐干净规整的浅石板拼缝；
     - 剖切墙顶 Section Cap 提亮为温润浅石灰岩 `#E6DAC6`，微倒角加至 `8–12mm` 建筑模型尺度，使左上方 `4900K` 主光在每条墙顶与底座边缘切出清晰柔和的暖白高光脊线；
     - Lab 与 Notes 中间空档继续保持**选项 B（敞开暖石灰岩凹槽 + 自然角落软阴影）**；
  3. **拉实右下定向长投影与接触阴影**：
     - 优化 `capture_shadow()`：`alpha` 曲线改用更自然的线性/温和伽马（如 `alpha ** 0.95 * 168`），清晰呈现底座与建筑向右下方延伸的柔和定向长影以及底座底沿扎实的 Contact Shadow（仍保持外缘平滑羽化、绝不侵入左侧 34% 标题区）；
  4. **加强棚拍背景斜阳层次与右上清晰柔化橄榄树影**：
     - `style.css` `.overview-studio`：左侧文字区保持洁净明亮 `#FBF7EE`，中央至右下过渡更有暖石纵深感（`#F5ECE0 → #EBDDCB → #DFCEB8`），并叠加一道极克制的左上→右下斜向午后柔光光带；
     - `.overview-tree-shadow`：重做更精致自然的橄榄枝叶投影纹理，调整有效可见透明度至约 `0.24–0.28`（柔和清晰可辨、绝不脏乱、仍保持 ~18s `< 6px` 极轻微风呼吸动画）；
  5. **Overview 专属实时暖阳补光（零副作用影响室内）**：
     - `app.js` 在 `mode === 'overview'` 时将场景 `sunLight` 柔和切至左上方 `4900K` 暖阳方向并适度提升 `hemiLight` 暖漫射（离开 Overview 立即恢复原有走廊/室内参数），专门提亮 Overview 中实例化橄榄树冠与实时金属材质，缩小与单帧摄影参考图的氛围差。

---

### P3 · 长廊房门卡片「棉纸水彩笔触显影 + 暖金铜边慢呼吸」+ 房间内侧门去卡（对照 `02`、`03` 反馈图）
- **涉及文件**：`app.js`、`style.css`
- **具体要求**：
  1. **彻底移除房间内侧门卡片（解决 `03-room-interior-no-door-card.jpg`）**：
     - 修改 `attachDoorLabel(template, zone)`：**取消 `for (const side of [-1, 1])` 双面贴片**，仅在**朝向长廊的外侧面**生成单张 3D 门卡（确认左右两侧房门：西侧门 `lab/notes/about` 与东侧门 `courtyard` 在关闭与外展时，卡片均只出现在长廊一侧，房间内部一侧 100% 纯净无卡！）；
     - 当 `mode === 'room'` 或 Explore 模式处于命名房间内部时，强制隐藏门面 3D 卡片（`visible = false`）。
  2. **远距隐藏 → 靠近「棉纸水彩笔触显影」→「暖金铜边慢呼吸 + 柔光掠过」（主推方案 A，解决 `02-corridor-door-card-reveal.jpg`）**：
     - 将 `DoorEditorialLabel` 的材质升级为轻量自定义 GLSL `ShaderMaterial`（带 `transparent: true, depthWrite: false, polygonOffset: true`）：
       - **未靠近态（沿长廊距该门 `> 5.5m` 或已走过）**：`uReveal = 0`（卡片完全隐形，长廊远景只展示纯粹优雅的欧漫拱门画作）；
       - **靠近显影（`5.5m → 3.2m` 平滑驱动 `uReveal: 0 → 1`，约 `0.45s`）**：复用与迎宾玄关 `hero-collage.js` 同源的手工棉纸纤维噪点对角笔触遮罩（`smoothstep` 从左下向右上如水彩晕染般浮现），同时卡片沿门面外法线温柔向前微浮 `0.012m`（配极轻纸背暖影）；
       - **慢呼吸微光与柔光掠过（显现完成后持续运行，`prefers-reduced-motion` 下保持静谧常亮）**：
         - 卡片四周极细古铜边框（UV 边带）与底部 `点击查看 →` 区域按 **`3.2s` 慢周期正弦呼吸**泛起柔和午后暖金微光（`#E8C58E` 暖金增量，克制温润、绝不刺眼频闪）；
         - 每隔约 `4.5s` 有一道极淡、极柔的**斜向暖阳微光带**自左上向右下缓缓掠过纸面；
       - **停驻无缝交接（`doorFocus.state === 'PAUSED'`）**：门板面向镜头停驻时，3D 门卡原地无缝交接为居中可点击决策卡（`进入空间 →` / `返回长廊 · Esc`），视觉位置与色调统一、零双卡重影、零突兀闪烁。

---

### P4 · `02 / WRITING` 思考庭院 4 站紧凑 U 型绕圈动线
- **涉及文件**：`app.js`（`COURTYARD_GUIDED_STOPS` 及进入庭院落点）
- **具体要求**：
  - 将原先沿 `x = 5.65` 一条直线往北直推、导致所有展板/阅读台都斜着看的 4 站，重构为**顺时针「西墙去 → 东台回」4 站紧凑 U 型闭环**，每一站都**正面端正朝向当前可阅读实体**，滚轮 4 下刚好逛完庭院全部 9 件展品并自然回到拱门附近：
    1. **`01 · 南展板与庭院视野`**：入园站定，正面清晰展示拱门南侧西墙第 1 块长文展板（《从“对话框”到“工作台”》）并带出庭院阳光氛围；
    2. **`02 · 西墙核心长文双联`**：沿西墙向北平推并转向西墙，端正聚焦拱门北侧 2 块核心长文展板（《Agent 信任设计》与《Vibe Coding》），文字清晰平直、直接悬停阅读；
    3. **`03 · 北思考阅读台`**：在庭院北端柔和向右转弯折返，正面俯视北侧斜阅读台上的 3 张「正在思考」卡片；
    4. **`04 · 南思考阅读台与归廊`**：沿东侧步道向南回绕，正面俯视南侧斜阅读台上的 3 张「正在思考」卡片，余光自然带出回廊拱门，直观完成一圈游览；
  - 逐站实拍验证：每站目标展品完全位于安全构图内、无树干/石墩/UI 遮挡、悬停均可直接触发交互卡与阅读器，站间平滑插值不穿模。

---

### P5 · Explore 自由探索模式无框无底慢呼吸轻提示与准确文案（对照 `04-explore-hint-borderless.jpg`）
- **涉及文件**：`index.html`、`style.css`、`app.js`
- **具体要求**：
  1. **彻底移除边框、白底胶囊与背景模糊**：将 `#exploreGate`（未锁定态）与 `#exploreKeys`（已锁定态）改为**纯悬浮轻柔文字提醒**（`background: transparent; border: none; box-shadow: none; backdrop-filter: none;`），文字使用温润暖象牙白/深炭墨自适应配柔和暗暖 `text-shadow`（确保无论站在亮石板还是暗阴影处都清晰易读），并赋予约 **`3.6s` 周期的轻柔慢呼吸透明度动画（`opacity: 0.70 ↔ 0.96`，`prefers-reduced-motion` 自动静止）**；
  2. **修正不准确的操作文案**：
     - **未锁定态（`#exploreGate`）**：
       `按住画面拖动视角 · ` **[`点击此处锁定鼠标`](可点击 `<button id="exploreStartBtn">`，配极细暖金下划线，悬停轻亮为陶土暖色)** ` · WASD 移动 · Shift 快跑 · Space 跳跃`
     - **已锁定态（`#exploreKeys`）**：
       `WASD 移动 · Shift 快跑 · Space 跳跃 · Esc 释放鼠标`
  3. 保证 `#exploreGate` 放在底部导航岛屿正上方适当间距处，不遮挡视野、不与岛屿重叠，点击 `点击此处锁定鼠标` 正常触发 Pointer Lock。

---

## P6 · 验收与交付标准

1. 将 `index.html` 静态资源版本号统一刷新为 `?v=331`；
2. 跑通 `scripts/qa_v33_full.py` 四视口回归（Chrome `1920/1440/1280` + Edge `1440`），确保：
   - **60 FPS 级别**、**0 Console Error / 0 Runtime Exception / 0 404**；
   - 首屏冷启动传输继续 **`≤ 45 MB`**；
   - 2.4–3.2 历史 `.blend`/`.glb` 核验为 **0 修改**；
3. **新增/更新针对性实机截图并逐张肉眼审片**：
   - 南端大门停驻 & 悬停（与 `02-target-reference.png` 对照，重点验木门凹凸 AO、暖金拉丝黄铜踢脚板、壁灯暖金光晕、石灰岩肌理与橄榄树）；
   - 长廊尽头 `∞` 循环门近景（验证与南门同等级胡桃木+暖金黄铜质感）；
   - Overview 1440×900 & 1920×1080（与 `03_Overview_High_Fidelity_Target_16x10.png` 对照，重点验明净底座、剖切顶高光、右下长投影、右上清晰柔化树影）；
   - 长廊远距看房门（确认无卡片）→ 靠近房门显影中/慢呼吸态 → 房间内侧回看房门（确认 0 卡片）；
   - Writing 思考庭院新 4 站 U 型绕圈全部 4 张实拍（确认每站正视对应展板/阅读台）；
   - Explore 未锁定态 & 锁定态（确认无边框无底色慢呼吸浮字与新文案准确无误）；
4. 更新 `docs/design-v33/QA-REPORT-3.3.md`、`docs/design-v33/RELEASE-NOTES-3.3.md` 与 H.264 录屏 `qa/v33/rizet-spatial-3.3-walkthrough.mp4`；
5. 在 `feat/spatial-experience-3.3` 完成干净本地提交并汇报提交哈希、关键指标与审片结果（不 push、不合并 `master`）。
