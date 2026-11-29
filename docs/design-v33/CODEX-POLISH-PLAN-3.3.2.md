# Rizet Ngan · Spatial Experience 3.3.2 终极细节精修施工规范

- **项目路径**：`E:\个人网站\rizet-house-v26`
- **工作分支**：`feat/spatial-experience-3.3`（起点 `b565838`；本轮继续在 3.3 分支完成本地提交，**绝不 push、绝不合并 `master`**）
- **Blender 烘焙环境**：`E:\个人网站\rizet-g5-r-blender52\Scripts\python.exe`（Blender 5.2.4 LTS + RTX 3050 OptiX）
- **已归档本轮实机反馈图**：`docs/design-v33/reference/polish-332/`
  - `01-door-card-eyelevel-position.jpg`（房门卡片目标位置红框：门画中上部平视留白区）
  - `02-overview-east-grass-overhang.jpg`（Overview 东侧草坪悬空突出底座红框 + 左下前缘空带）
  - `03-entrance-ground-gaps.jpg`（南大门左右两侧窗台底部悬空洞 & 走道高差黑缝红框）
- **核心美术参考图**：
  - Overview：`docs/design-v33/reference/overview/03_Overview_High_Fidelity_Target_16x10.png`
  - 南端大门：`docs/design-v32/reference/01-entrance/02-target-reference.png`

---

## 硬性保护红线

1. 严禁修改、覆写或删除任何 **2.4–3.2** 历史 `.blend` / `.glb` / 参考资产（含 `floor-v32.glb`、`assets/doors/v29-*.jpg` 等，本轮新产出全部用 `-v33` / `-v332` 命名）；
2. 严禁开启全场景实时 ShadowMap、动态体积雾、Bloom 或重型 SSAO；
3. 严禁通过篡改全站 `NoToneMapping` 或室内已烘焙光照去硬调 Overview；
4. 首屏冷启动传输体积继续守住 **`≤ 45 MB`**，四视口稳定接近 **60 FPS**、`0 Console Error / 0 Runtime Exception / 0 404`；
5. **内部 room ID（`lab` / `courtyard` / `notes` / `about`）保持不变**，避免破坏深链、交互绑定与碰撞区逻辑，仅更新全部面向用户的文案、标签与 3D 门画文字。

---

## 施工顺序（先改 3D 缝隙、草坪收口、新门画，最后联合重烘 Overview）

```
S1：全站品牌与四室命名统一（02 THINKING · 思考庭院 / 03 RESEARCH · 产品研究室 + 无损重绘门画）
  ↓
S2：南入口两侧悬浮缝隙修补 + 全站建筑底脚与接缝巡检封实（对照 03-entrance-ground-gaps.jpg）
  ↓
S3：Overview 东侧悬空草坪裁齐入座 + 左下前缘收口 + 午后斜阳光束与暖阳氛围重塑（对照 02-overview-east-grass-overhang.jpg 与参考图）
  ↓
S4：长廊房门卡片上移至中上部平视区（红框）+ 提前至 9.5m → 6.2m 完整显现（对照 01-door-card-eyelevel-position.jpg）
  ↓
S5：庭院及四室末站防误触缓冲 + 单段 C2 无拐点丝滑 3D 弧线退场（方案 A，彻底消除甩头与晃动）
  ↓
S6：`01 / LAB & WORKS` 动线优化（保留第 1 站双开间全景 + 后 3 站拉近可读并避让右侧导航条）
  ↓
S7：Explore 自由探索开放东侧罗马拱窗跳跃进入庭院（3D 高度碰撞 `maxY`）+ 清理全站多余/幽灵空气墙
  ↓
S8：缓存刷新（`?v=332`）+ 四视口自动化回归 + 全量针对性实机审片 + 本地提交
```

---

## 8 项精修详细技术规范

### S1 · 品牌与四室命名全站统一（含 3D 拱门门画与地图同步）
- **最终锁定命名体系**（内部 `id` 继续保留 `lab` / `courtyard` / `notes` / `about`）：
  - `01 / LAB & WORKS` · `造物工坊`（`label: 'Lab & Works'`，`subEn: 'Products & Experiments'`）
  - **`02 / THINKING` · `思考庭院`**（`code: 'THINKING'`，`label: 'Thinking'`，`zh: '思考庭院'`，`subEn: 'Essays & Reflections'`）
  - **`03 / RESEARCH` · `产品研究室`**（`code: 'RESEARCH'`，`label: 'Research'`，`zh: '产品研究室'`，`subEn: 'AI Product Teardowns & Reviews'`）
  - `04 / ABOUT` · `关于我`（`label: 'About'`，`subEn: 'Story & Growth'`）
- **全站文案同步拉齐**：
  1. `content.js`：
     - `BRAND.subtitle` 统一改为 `'AI 产品实践 · 产品判断 · 经营思考'`（消除旧“原型实验”）；
     - 更新 `courtyard` 与 `notes` 的 `code / label / zh / subEn / shortDesc / shortPreview / approachHint` 以及文内 `subtitle` 前缀（`Thinking · 深度文章`、`Research · 产品拆解 / 体验测评` 等），**面向用户的界面中不得再出现旧 `Writing`、`Notes` 或孤立的旧室名 `产品拆解`**（具体单篇文章标签仍可保留 `产品拆解` / `体验测评` 分类徽章）；
  2. `index.html`：
     - 玄关 `Here, you'll find` 四条清单统一为：`AI 产品实践` / `产品方法与思考` / **`AI 产品研究`** / `关于我`；
     - 更新 `<meta name="description">` 等可见元信息；
  3. `app.js`：`ROOM_GUIDED_STOPS.notes` 的站点标签与房间抽屉提示文案同步更新为“产品研究书墙 / 产品研究室”等；
  4. **3D 门画无损同步重绘（关键！）**：
     - 利用项目已有干净底画 `assets/doors/courtyard-notext.jpg` 与 `assets/doors/notes-notext.jpg`（绝不修改历史 `v29-*.jpg`），生成全新高清门画 `assets/doors/v332-courtyard.jpg`（顶字 `02 / Thinking / 思考庭院`，字体排版风格严格与 `v29-lab.jpg` / `v29-about.jpg` 一致）与 `assets/doors/v332-notes.jpg`（顶字 `03 / Research / 产品研究室`），并重新打包更新 `scenes/doors/door_courtyard_v33.glb` 与 `scenes/doors/door_notes_v33.glb`；
  5. **Spaces 空间地图核验**：确认 `spaces-map.js`（以及 `assets/map-v31/` 若含静态印字）中显示的 02 / 03 名称已 100% 同步为 `02 / THINKING · 思考庭院` 与 `03 / RESEARCH · 产品研究室`，无任何新旧混杂穿帮。

---

### S2 · 南入口两侧悬浮缝隙修补 + 全站建筑底脚巡检封实（对照 `03-entrance-ground-gaps.jpg`）
- **涉及脚本与资产**：`scripts/build_v33_entrance.py`、`scripts/build_v33_lab.py`、`scripts/build_v33_corridor.py`、`scripts/build_v33_courtyard.py`
- **必修两处实拍穿帮**：
  1. **南门左侧（Lab 转角玻璃窗底部）**：将窗台下方墙体/矮基座实心向下延伸至 `y = -0.18m` 扎实扎进石板路地基，补齐外立面石灰岩踢脚面，彻底封死窗台底下的悬浮漏光缝隙；
  2. **南门右侧（东侧长廊/庭院走道与南前院石板高差）**：在高差交界处补建实心石灰岩石阶/封口立面并向下扎入地基 `y = -0.18m`，彻底消除走道板悬浮露黑缝问题；
- **全站同类巡检**：
  - 编写/扩展巡检检查全站南入口立面、Lab 外墙底脚、长廊东侧石矮墙及拱柱底脚、Writing 展墙底部、外围红陶矮墙和罗马矮拱柱底脚、Notes/About 踢脚线底边，凡与地面间存在可见漏缝或高差未封立面的全部补实向下扎入 `≥ 5cm`，并重烘对应 Cycles 光照。

---

### S3 · Overview 东侧悬空草坪裁齐 + 前缘收口 + 午后斜阳光束与暖阳氛围重塑（对照 `02-overview-east-grass-overhang.jpg` 与目标参考图）
- **涉及脚本与文件**：`scripts/build_v33_corridor.py`（或新建 `floor-v33.glb` 替代草坪外伸）、`scripts/build_v33_overview.py`、`style.css`、`app.js`
- **必须在 S1（新门画）和 S2（缝隙封实）完成后最后联合烘焙！**
- **具体要求**：
  1. **彻底消除东侧草坪悬空突出（对照 `02-overview-east-grass-overhang.jpg`）**：
     - `floor-v32.glb` 草坪原本外伸至 `X = +17.3m` 远超底座边界 `X = +14.43m`；请新建 `scenes/corridor/floor-v33.glb`（绝不修改 `floor-v32.glb`），将草坪东侧外缘精准裁齐至罗马矮拱墙外沿约 `0.6m` 处（`X ≈ 14.32m`），严丝合缝坐落在 `overview-stage-v33.glb` 石灰岩展示底座台面内，彻底消除悬空绿色片；
     - **修整底座左下/前缘空带**：将底座南侧东半段（石板路右侧、草坪南边那条光秃秃的米白空条）收窄并与草坪/石板拼缝自然衔接齐平，使整个底座四面紧凑规整，同时依然保证左下角提示文字完全落在干净的暖象牙背景上不压底座；
  2. **补足参考图级的「午后斜阳光束与暖阳氛围」**：
     - **重做 `.overview-studio` 斜向窗光光束**：移除盖住光束的顶层不透明白底遮罩，在背景中做出 **2–3 道清晰柔和、左上 → 右下的斜向午后暖白光带**（仍严格保证左侧 34% 文字安全区明亮高对比可读），右下半场暖砂岩影调层次更饱满；
     - **新增 Overview 专属「全局斜阳暖光叠加层」**：在 `index.html` / `style.css` 中仅 `body[data-mode="overview"]` 启用一层极克制的斜向暖金日光柔和叠层（`pointer-events: none; mix-blend-mode: soft-light`，低透明度 ~`0.16–0.22` 局部斜向暖光带），将 3D 建筑主体、庭院、树冠与棚拍背景融进同一束午后暖阳里，消除“背景暖、建筑冷素”的割裂感（离开 Overview 立即隐藏，零副作用影响室内）；
     - **拉高 Overview Blender 烘焙主补光比**：在 `build_v33_overview.py` 中调高 35° 左上主太阳光与柔补光的明暗比（约 `3.5:1`），让底座顶面受光清亮、侧立面背光温润、右下方拖出更清晰舒展的暖棕长投影与接触暗角。

---

### S4 · 长廊房门卡片上移至中上部平视区 + 提前完整显现（对照 `01-door-card-eyelevel-position.jpg`）
- **涉及文件**：`app.js`、`style.css`
- **具体要求**：
  1. **位置上移至平视黄金区**：将 `DoorEditorialLabel` 从原先偏低的 `y = 0.73m` 上移至红框所指的 **门画中上部、房间标题正下方留白区（约 `y = 1.46–1.52m`）**，微调卡片尺寸比例使其优雅嵌在画作留白区中、既不挡顶部房间英文/中文主标题也不遮挡下方画作主体；
  2. **停驻居中决策卡对齐同一高度**：停驻时门面原地接管的交互决策卡（`进入空间 →` / `返回长廊 · Esc`）锚点同步上移对齐到同一平视位置，视觉无缝衔接、零位置跳动、零双卡重影；
  3. **显现时机大幅提前且流畅完整**：
     - 将触发距离提前为 **`DOOR_CARD_FAR = 9.5`、`DOOR_CARD_NEAR = 6.2`**；
     - 一旦用户进入 `9.2m` 前方视野区，即以约 `0.55s` 丝滑完成手工棉纸对角水彩笔触显影（即便用户停在 `6.5–8.0m` 处远观也能完整看清整张卡片，不再卡在半显状态），并在距离 `6.2m` 处即已 100% 完整显现并进入暖金铜边慢呼吸 + 柔光掠过；走过门后平滑隐藏；
     - 严格保持「仅朝向长廊外侧单面生成、房间内侧 0 卡片」的 3.3.1 成果。

---

### S5 · 庭院及四室末站防误触缓冲 + 单段 C2 无拐点丝滑 3D 弧线退场（方案 A）
- **涉及文件**：`app.js`、`style.css`
- **根因**：此前末站稍微多滚一下就瞬间甩出房间；且 `leaveRoom` 中 `courtyardReturn` 在 `t = 0.56` 拆成两段折线强行 1.26 秒内甩头 ~270° 外加离场 `extraDelta` 猛窜，导致严重突兀与晕晃。
- **具体要求**：
  1. **四室通用末站防误触缓冲（不再一滑即甩）**：
     - 在任意多站点房间（`lab` / `courtyard` / `notes` / `about`）滚轮滑到第 1 站或末站边界时，**首次越界滚轮先稳住停在当前站**，右侧导航条轻提示平滑变为 `继续下滑返回长廊`（或在首站向上滑提示 `继续上滑返回长廊`），并进入 `0.65s` 防误触冷静期；
     - 仅当用户在冷静期后**再次明确向同一方向滚动**（或点击左上 `← 返回长廊` / 按 `Esc`），才柔和触发 `leaveRoom()` 返回长廊，彻底杜绝逛庭院不小心多滚一格被甩出门；
  2. **单段 C2 连续丝滑 3D 弧线退场（彻底消除晃动与折线拐点）**：
     - 取消 `courtyardReturn` 中 `t < 0.56 / t >= 0.56` 的两段硬折线与 `extraDelta` 离场后猛窜位移；
     - 将退场（尤其庭院从第 4 站回廊）改为**一条连续平滑的三次贝塞尔位移曲线（起止切线柔和匹配）+ 相机四元数球面插值 `Quaternion.slerp`（先平缓抬平俯角再柔和转向长廊，全程无加速度突跳、无硬拐点）**，退场时长放缓至从容优雅的 **`1.45s`**（配合 `easeInOutCubic`）；
     - 验证实拍与录屏：退场丝滑连贯、零穿墙、零抖动、零落地后猛窜。

---

### S6 · `01 / LAB & WORKS` 动线优化（1 站全景沉浸 + 3 站拉近可读）
- **涉及文件**：`app.js`（`ROOM_GUIDED_STOPS.lab`）
- **具体要求**：
  - 参考 Writing 庭院的直观近景体验，重新精调 `lab` 的 4 个导览停靠点，兼顾双开间建筑沉浸感与展品文字清晰度：
    1. **`01 · 空间全览与转角清窗`**：保留现有极佳的双开间圆拱全景构图，第一时间建立沉浸感；
    2. **`02 · 主工作台与原型手稿`**：镜头向前拉近约 `0.7–0.9m` 并微降俯视，把桌面原型图纸、笔记本、手机 Demo 清晰放大到舒适可读好点的尺寸，背景仍保留转角大窗远山与暖台灯氛围；
    3. **`03 · 实验展墙与书架陈列`**：贴近墙面 `Agent Trust Matrix` 沙盘板与书架暖灯，文字图表一目了然；
    4. **`04 · 实践案例墙（Actape · Snug · 交付框架）`**：微调机位与视野，**确保右侧小导航条绝不遮挡第 3 块案例展板文字**，三联展板构图端正、字迹清晰、全部可直接悬停打开详情；
  - 同步在 `qa_v33_full.py` 验证 Lab 4 站实拍与悬停交互无遮挡。

---

### S7 · Explore 自由探索开放东拱窗跳跃进庭院 + 全站多余空气墙清理
- **涉及文件**：`explore.js`、`app.js`
- **具体要求**：
  1. **开放东侧罗马拱窗跳跃翻越进入庭院**：
     - 将 `explore.js` 碰撞解析升级为支持真实高度判断（`maxY`）：东侧长廊石矮墙（`x ∈ [1.96, 2.52]` 的各个拱窗开口段）赋予真实高度 **`maxY: 0.80`**（玩家跳起 `feetPos.y >= maxY - 0.08` 时允许轻松跨过，且落在矮墙顶部时可短暂踩踏，绝不无限高阻挡！）；
     - 仅在每个拱跨交界处的实心罗马石墩柱位置保留全高圆柱/方柱碰撞（符合真实物理建筑，不穿实心石柱）；
     - 将跳跃初速度 `JUMP_VELOCITY` 从 `5.35` 温和微调至 **`6.0`**（最大跳高约 `1.09m`，可轻盈跃过 `0.80m` 石矮墙落入阳光庭院，又绝不会碰顶穿模）；
     - 玩家从拱窗跳入庭院后，`currentZoneId` 实时切换为 `'courtyard'`（无论庭院门开关与否均可自由漫游与悬停阅读），再跳回长廊也同样顺畅；
  2. **全站多余/幽灵空气墙系统性清理**：
     - 逐一对照最新 3.3 实景几何核验 `WALL_COLLIDERS` 与 `FURNITURE_COLLIDERS`：
       - **删除或精准重定位旧树空气墙**（如 `writing-olive-trunk` 若原树已移走则直接移除，按最新 3.3 庭院实际树干与大石块位置精确收紧碰撞盒）；
       - 严格核对东侧 Writing 展墙段（`x ∈ [2.38, 2.64]`）长度与真实展墙 1:1 吻合，不侵入空拱窗；
       - 核查南大门前院、玄关、Lab 双开间中央圆拱通道、Notes/About 室内家具边距，消除所有无实体的空气墙或过宽隐形阻挡；
     - 在 `qa_v33_full.py` 增加实机自动化测试：**Explore 模式下从长廊助跑按 Space 跃过东侧拱窗石矮墙成功落地庭院（`feetPos.x > 3.0`、`currentZoneId === 'courtyard'`）且无卡墙报错**！

---

## S8 · 验收与本地交付标准

1. 将 `index.html` 中所有静态资源版本参数更新为 `?v=332`；
2. 跑通 `scripts/qa_v33_full.py` 四视口回归（Chrome `1920×1080` / `1440×900` / `1280×720` + Edge `1440×900`）：
   - 首屏冷启动传输继续 **`≤ 45 MB`**；
   - 四视口稳定接近 **60 FPS**，`0 Console Error / 0 Runtime Exception / 0 404`；
   - 2.4–3.2 历史 `.blend` / `.glb` 变更为 **0**；
3. **本轮新增必看实机截图并逐张肉眼审片**：
   - 命名全站统一检查：Overview 标签、玄关 `Here, you'll find`、02 `Thinking · 思考庭院` 门画与 03 `Research · 产品研究室` 门画、Spaces 地图、抽屉与阅读器标题（0 残留旧名）；
   - 南大门近景（对照 `03-entrance-ground-gaps.jpg` 确认左右两侧悬浮缝隙 100% 封实落地）；
   - Overview 1440×900 & 1920×1080（对照 `02-overview-east-grass-overhang.jpg` 与参考图确认东侧草坪零悬空、左下底座规整、斜向午后光束与暖阳氛围显著增强）；
   - 长廊门卡位置与距离（`~8.5m` 起显影、`~6.2m` 完整显现于红框中上部平视区）；
   - Lab 新 4 站近景实拍（确认桌面清晰可读且右侧导航条零压字）；
   - Writing 末站防误触提示 + 平滑单段 3D 回廊验证（录屏确认零晃动、零折线拐点）；
   - Explore 助跑跳窗跃过东矮墙落地庭院的实拍截图与状态断言；
4. 更新 `docs/design-v33/QA-REPORT-3.3.md`、`docs/design-v33/RELEASE-NOTES-3.3.md` 与 H.264 录屏 `qa/v33/rizet-spatial-3.3-walkthrough.mp4`；
5. 在 `feat/spatial-experience-3.3` 完成干净本地提交并汇报提交哈希与验收摘要（绝不 push、绝不合并 `master`）。
