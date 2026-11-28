# Rizet Ngan · Spatial Experience 3.0 工程执行清单（Codex 专用 · 美术资产已就位版）

> **执行定位**：本清单为已完成 **G0（分支与参考图归档）+ G1（欧漫人物母版与 About 肖像定稿）+ G2（透明精抠、1:1 像素对齐线稿显色对、眨眼贴片、手工水彩撕边纸张与 17 枚手绘 SVG 资产落盘）** 后的纯工程落地指令书。Codex 无需重新生成美术原画，直接基于仓库已就位资产完成 **G3 → G4 → G5** 编码、Blender About 展厅更新、自动化与肉眼验收，并在 `feat/spatial-experience-3.0` 完成本地原子提交。

---

## 0. 工作区、基线与硬性红线（严禁违反）

- **项目目录**：`E:\个人网站\rizet-house-v26`
- **当前工作分支**：`feat/spatial-experience-3.0`（已从 `feat/spatial-experience-2.9` @ `1e9ce16` 切出）
- **本地预览服务**：`http://127.0.0.1:8776/`（验收前确认服务可达，如断开则用 `python -m http.server 8776 --bind 127.0.0.1 --directory E:\个人网站\rizet-house-v26` 恢复）
- **双 Python 环境规范**：
  - Blender / PIL / numpy 脚本：`E:\个人网站\rizet-e2-blender-env\Scripts\python.exe`（Blender 可执行文件沿用仓库现有脚本配置）
  - Chrome / Edge CDP 自动化验收脚本（依赖 `websocket`）：系统默认 `python`
- **资产与 Git 保护红线**：
  1. **严禁删除或覆写** 2.4–2.9 任何历史 `.blend`、`.glb`、角色图与房间素材（包括 `scenes/entrance/host-3d.glb`、`scenes/entrance/wall_signage.glb`、`scenes/about/about-v29-master.blend`、`scenes/about/about.glb`、`assets/rooms-v29/`、`assets/avatar/host-welcome-v28-sheet.png`）。
  2. **严禁**使用 `git reset --hard` / `git clean` / `git checkout -- .` 丢弃已落盘的 `assets/*-v30/` 与 `docs/design-v30/` 资产。
  3. **严禁**推送远端（`git push`）、**严禁**合并至 `master`、**严禁**修改 `master` 或 `feat/spatial-experience-2.9`。
  4. **范围边界**：仅桌面网页端（Chrome `1920×1080` / `1440×900` / `1280×800` + Edge `1440×900`）；不增加音效/BGM、不增加成就弹窗/小游戏、不做走廊斜墙动态偏转、不重构移动端。

---

## 1. 已就位美术资产清单（G1/G2 已过关，直接调用）

| 类别 | 仓库相对路径 | 规格与用途 |
| :--- | :--- | :--- |
| **首屏构图唯一基准** | `docs/design-v30/reference/hero-layout-reference.png` | 锁定玄关拼贴主视觉构图、层级、文字、比例与装饰密度 |
| **空间地图风格参考** | `docs/design-v30/reference/itom-map-reference.png` | 锁定撕边垂落手账地图、`∞` 标志与定位图钉体验 |
| **迎宾主理人透明母版** | `assets/avatar-v30/host-v30-master.png` | RGBA 精抠零白边完整全身欧漫主理人（邀请摊掌 + 左手插兜 + 皮鞋完整） |
| **1:1 像素对齐线稿图** | `assets/avatar-v30/host-v30-sketch.png` | 与母版同尺寸同 Alpha 暖炭墨手绘线稿，专供笔触噪声显色 Shader |
| **自然眨眼透明贴片** | `assets/avatar-v30/host-v30-blink.png` | 与母版同尺寸同坐标闭眼眼睑叠加层（每 3.5–5s 轻眨 140ms） |
| **人物局部活件锚点** | `assets/avatar-v30/host-v30-rig.json` | 含 `faceCenter`、`leftEye`、`rightEye`、`speechBubbleTarget`、`welcomeElbowPivot`、`welcomeHandTip`、`scarfTailPivot`、`scarfFringeEnd`、`feetGroundY` 精确归一化坐标 |
| **About 同源半身肖像** | `assets/rooms-v30/about-illustrated-portrait.png` | `896×1200` 同源欧漫半身肖像，替换 `04 / ABOUT` 展厅主画幅 |
| **首屏左主标题撕边纸** | `assets/collage-v30/hero-left-paper.png` | `960×1080` RGBA 真实水彩棉纸 + 纸胶带 + 右上撕角 + 暖投影 |
| **首屏右清单撕边纸** | `assets/collage-v30/hero-right-paper.png` | `560×820` RGBA 真实水彩棉纸 + 顶部金属夹 + 撕边 |
| **手绘炭墨对话气泡** | `assets/collage-v30/hero-speech-bubble.png` | `640×460` RGBA 不规则手绘炭墨边线 + 纸纹填充，尾指左下人物 |
| **手工水彩棉纸底纹** | `assets/collage-v30/cotton-paper-base.png` | `1024×1024` 暖象牙冷压棉纸纹理，可供跨室转场纸页与局部浮层复用 |
| **首屏手绘矢量装饰** | `assets/collage-v30/deco-{paper-plane,books,pencil,underline-blue,sparkles,checkbox,arcade-sketch}.svg` | 7 枚高清 SVG，严格按参考图位置与密度排布，禁止随机堆贴 |
| **空间地图立式撕边纸** | `assets/map-v30/spaces-map-paper.png` | `920×1180` RGBA 顶平悬挂、三边撕边手账纸 |
| **地图四室线稿/淡彩对** | `assets/map-v30/vignette-{lab,courtyard,notes,about}-{sketch,painted}.svg` | 4 组 100% 像素重合线稿+淡彩 SVG，专供 Hover `clip-path` 0.5s 擦除上色 |
| **地图图钉与无限门标** | `assets/map-v30/map-pin.svg`、`assets/map-v30/map-infinity-doors.svg` | 当前位置立体赤陶图钉 + 顶部长廊无限循环双开门符号 |

---

## 2. 核心工程任务清单（按顺序执行）

### 任务 1 · 入口动线修正（锁定方案 B：Overview → 两段自然推门 → 玄关中轴落位）

1. **修复 Overview 遗留小问题**（[index.html](file:///E:/个人网站/rizet-house-v26/index.html)、[app.js](file:///E:/个人网站/rizet-house-v26/app.js)）：
   - `index.html` `#overviewHero .hero-sub` 副标题统一改为 `AI 产品实践 · 产品判断 · 经营思考`（取代旧的 `原型实验`）。
   - 修复 `app.js` 中 `setNavModePreference`（约 L1351）把 `#heroPrimaryAction` 覆写回「进入长廊」的 bug：Guided 下保持「推门步入工坊」，Explore 下为「推门自由探索」。
   - **Overview 态支持直接点击南端大门**：在 Overview 态保持 `entranceDoorsGroup` 外观可见并可被射线拾取，悬停大门时显示手型光标与轻微暖色边缘提亮，点击即调用 `enterCorridorFromOverview()`（与点击主按钮、向下滚轮等价）。
2. **两段自然推门飞入轨迹**（取代 `app.js` 约 L1662–1672 的单段穿屋顶贝塞尔）：
   - 将 `enterCorridorFromOverview` 在 `isFoyerEntry` 时的镜头过渡升级为**两段平滑轨迹**（无任何穿屋顶、穿墙帧）：
     - **阶段 A（0%–52%）**：从 Overview 鸟瞰机位平滑绕降至南大门外侧庭院视平点 `(0.0, 1.72, +3.95)`，视线平稳转向正门中轴 `(0.0, 1.60, -5.0)`；在阶段 A 后段（~36% 起）同步驱动南端双开胡桃木拱门向内推开至 `78°`。
     - **阶段 B（52%–100%）**：沿着建筑中轴穿门滑入 6m 石灰岩迎宾玄关落点 **`(0.0, 1.62, ENTRANCE_VIEW_Z)`**，视线**完全回正中轴 `x = 0, yaw = 0, pitch = 0`**（撤销 2.9 刻意偏左看墙的 `x = 0.36, yaw = 0.14` 偏移！），确保拱廊顶梁、两侧拱门和地砖与 `hero-layout-reference.png` 完全对称。
3. **2.9 旧玄关装置的温和退场（零破坏）**：
   - 运行时不再加载 `scenes/entrance/host-3d.glb`（原文件保留不动）。
   - 在 3.0 迎宾封面可见期间隐藏 `entranceSignageGroup`（原 `wall_signage.glb` 文件与挂载代码保留可回退，不与左侧撕边纸主标题争抢视觉）。

---

### 任务 2 · 玄关 3.0 手绘拼贴主视觉舞台 + 笔触显色 + ITom 连续开合退场

1. **统一 2.5D 分层拼贴舞台（严防“左纸反压人物”遮挡穿帮）**：
   - 在 `index.html` 中新增 `#heroCollageStage`（置于 `#view` Canvas 之上、顶栏/底栏导航之下），作为与 Three.js 相机/滚轮进度实时同步的 2.5D 叙事层，**严格按以下 4 层从底至顶咬合**：
     1. **底层**：Three.js 2.9 3D 暖石长廊实景（`#view`）。
     2. **Layer A · 左侧主标题撕边纸**：底图 `hero-left-paper.png`，宽占视口约 `30%–35%`，靠左中部偏内侧与人物重叠；叠加 SVG 装饰（左上 `deco-paper-plane.svg`、标题旁少量 `deco-sparkles.svg`、`Rizet Ngan` 下方 `deco-underline-blue.svg`、左下 `deco-books.svg`）；所有文字使用**真实可编辑高分 DOM 字体层**（`Instrument Serif` / `Cormorant Garamond` 搭配手写斜体与 `Noto Sans SC`，并做好字体加载防抖），**逐字锁定如下**：
        - 顶行手写斜体：`A Personal` 换行 `AI Product Lab`
        - 主标题两行大衬线：`Rizet` / `Ngan`（人物身体仅压左纸最右撕边，**严禁遮挡 `Rizet Ngan` 任意字母**）
        - 独立暖米白微倾斜纸条：`AI PRODUCT MANAGER`
        - 中文定位：`AI 产品实践 · 产品判断 · 经营思考`
     3. **Layer B · 中央偏右迎宾主理人（WebGL / 高清 2D Canvas 显色与微动层，压在 Layer A 之上！）**：
        - 位于屏幕中央略偏右，占视口高度约 `74%–78%`（按 `host-v30-rig.json` 的 `heroFraming` 自然裁切在大衣下摆/膝下区域，下摆轻微落于底部胶囊导航后方，完整腿鞋保留供轻微视差移动不露馅）。
        - **入场 `SketchReveal`（ITom `PaintRevealMaterial` 同款噪声笔触显色）**：推门到位落入玄关后，用 `0.85s` 噪声笔刷遮罩从左下向右上将 `host-v30-sketch.png` 丝滑刷成 `host-v30-master.png`（非生硬整图淡入）；在 `prefers-reduced-motion` 下直接平滑淡入成彩。
        - **零变脸待机与迎宾微动（严格复用 `host-v30-rig.json` 实测坐标）**：
          - 整体极轻微呼吸起伏（`scaleY ±0.35%`，周期 ~4.2s）；
          - **眨眼**：每 `3.5–5.2s` 随机间隔叠显 `host-v30-blink.png` `140ms`；
          - **局部柔摆（零拼缝）**：在主理人渲染器中利用平滑权重遮罩，仅对 `welcomeElbowPivot → welcomeHandTip` 区域施加极轻微的迎客招手弧度（入场显色完成后轻致意 1–2 次即回落自然主姿，不机械死摆），并对 `scarfTailPivot → scarfFringeEnd` 围巾垂尾施加极轻柔风摆。
     4. **Layer C · 人物对话气泡 & 右侧清单撕边纸**：
        - **对话气泡**（`hero-speech-bubble.png`）：锚定在人物头部右上方（气泡尾精准指向 `speechBubbleTarget`），居中 4 行清晰中文，**逐字锁定**：
          ```
          欢迎来到
          我的 AI 产品工坊！
          一起走进我的创作
          与思考。 →
          ```
        - **右侧清单撕边纸**（`hero-right-paper.png`）：位于人物右侧、略高于腰部、微倾 `~1.5°`，左下配 `deco-pencil.svg`，底部配 `deco-arcade-sketch.svg`；标题手写斜体 `Here, you'll find` + 手绘下划线；下方 4 条带 `deco-checkbox.svg` 的可点击条目（hover 时纸条微亮/勾选轻抬，**点击直接通过跨室轻纸页转场进入对应房间**）：
          1. `AI 产品实践` → `lab`
          2. `产品方法与思考` → `courtyard`
          3. `学习与记录` → `notes`
          4. `关于我` → `about`
2. **顶部与底部胶囊导航文案同步（逐字对齐参考图）**：
   - 顶栏左：`Rizet Ngan`（保留点击返回 Overview 沙盘 + hover Tooltip「返回建筑全景沙盘」）+ 第二个胶囊在进入玄关/长廊后显示 `Spatial Experience 3.0`（保留 `Spaces` 地图内的「返回建筑全景沙盘」入口，不丢返回路径）。
   - 顶栏右：`Guided 导览模式`、`Explore 自由探索`、`Spaces 空间地图`。
   - 底栏居中浅象牙胶囊：`Lab & Works` · `Writing` · `Notes` · `About` · `● Corridor`（保留既有跳转逻辑与当前项深色强调）。
3. **ITom 式「封面停驻态 → 开幕进入态」连续距离联动（可逆退场）**：
   - 根据当前玄关前进距离连续计算 `splitAmount ∈ [0, 1]`（停在玄关落点 `z = ENTRANCE_VIEW_Z` 时 `splitAmount = 0`，往前滚约 `2.8m` 达到 `splitAmount = 1`）：
     - 左纸沿 X 轴向左平滑滑出 + 微旋 + 淡出；
     - 右纸沿 X 轴向右平滑滑出 + 微旋 + 淡出；
     - 对话气泡向上轻收淡出；
     - 人物按 ITom `Dodge` 逻辑平滑向右侧礼让位移并渐隐，迅速让出 100% 通透 3D 长廊与中央灭点。
   - **可逆与防穿帮**：
     - 未走过首扇门深入长廊前，轻微向上回滚可让 `splitAmount` 回落至 `0` 平滑合拢封面；
     - 走过玄关深入长廊后沿用 `foyerPassedOnce = true` 锁入 30m 纯净四室无限循环（不再反复弹出拼贴）；
     - 切到 `Explore 自由探索` 或点击打开 `Spaces` 地图/进入任意房间时，拼贴层优雅散开隐藏，彻底杜绝纸片穿帮；
     - 三种桌面视口（`1920×1080` / `1440×900` / `1280×800`）用响应式相对比例缩放（`clamp` + 容器比例基准），确保任意视口不挤压、不截字、不与顶部/底部导航碰撞。

---

### 任务 3 · 镜头手感与房门交互全面校准（对标 ITom 源码精确数值）

在 [app.js](file:///E:/个人网站/rizet-house-v26/app.js) 中执行以下 5 项精确手感调优（解决 2.9 鼠标一动画面乱晃的问题）：

1. **长廊默认鼠标悬停微调**（约 L6072–6073 & L6470–6487）：
   - 取消 2.9 的 `corridorTargetYaw = ±0.42`（±24°）与 `Pitch = ±0.16`（±9.2°）大甩头；
   - 改为 ITom 式 **轻位移视差（相机位置叠加 `parallaxX ∈ [-0.16, +0.16]m`、`parallaxY ∈ [-0.07, +0.07]m`）+ 极克制微转头（`Yaw ∈ [-0.056, +0.056] rad` ≈ ±3.2°，`Pitch ∈ [-0.028, +0.028] rad` ≈ ±1.6°）**；
   - 阻尼速率从 `6.8` 放柔到 **`2.8`**（丝滑稳重不晃眼）。
2. **房间内默认鼠标悬停微调**（约 L6078–6086）：
   - 所有 4 间展厅的默认悬停偏移统一压低至 **`roomTargetYawOffset ∈ [-0.06, +0.06] rad`（±3.4°）、`roomTargetPitchOffset ∈ [-0.03, +0.03] rad`（±1.7°）**，阻尼放柔到 `3.2`；
   - **完整保留**按住鼠标左键拖动自由环视的原有灵敏度与幅度。
3. **长廊靠近房门自动微瞥（Glance）**（约 L3574–3615）：
   - 将 `idealYaw` 上限从 `±0.48 rad`（±27.5°）压缩到 **`±0.175 rad`（±10°）**；
   - 采用 ITom 非对称阻尼：**靠近瞥门慢（`dt * 2.2`）→ 离开回正快（`dt * 6.0`）**，消除经过左右门时的摇晃和拖尾；
   - 只有访客主动点击门或进入 `ALIGNING / PREVIEW` 时，才平滑正面转向门洞。
4. **鼠标滚轮前进速度与电影滑轨惯性**（约 L5794、L5820–5839、L6451）：
   - 保持舒适单格步长（约 `0.68m/格`，即 `clamp(deltaY, -1400, 1400) * 0.000225`）；
   - 将长廊前进插值阻尼从 `6.4` 放柔至 **`3.4`**（平滑长减速尾韵）；
   - 因为默认鼠标悬停转角已压到 `±3.2°`，**移除 `recenteringLook` 对滚轮的拦截缓冲**，实现滚轮一拨即动、零卡顿。
5. **长廊房门悬停迎客缝与把手联动**（约 L3671–3749）：
   - `APPROACHING`（距门 `< 6.0m`）：门扇微开 **`5°`（`0.087 rad`）** 透出暖光；
   - 鼠标悬停门扇（`isHovered`）：门把手同步轻压 **`6°`（`0.105 rad`）**，门扇轻推开 **`8.6°–10°`（`0.155 rad`）** 迎客缝；
   - `ALIGNING / PREVIEW`：平稳收回到 `~1°` 保证门牌正面清晰不斜；
   - `ENTERING`：先压把手再干脆展开 **`108°`（`Math.PI * 0.60`）** 顺滑入室。

---

### 任务 4 · `Spaces 空间地图` 升级为 ITom 撕边手账纸地图 + 跨室轻纸页转场 + 室内浮层纸感

1. **`Spaces 空间地图` 重构**（[spaces-map.js](file:///E:/个人网站/rizet-house-v26/spaces-map.js)、[index.html](file:///E:/个人网站/rizet-house-v26/index.html)、[style.css](file:///E:/个人网站/rizet-house-v26/style.css)）：
   - 地图主面板升级为**从视口顶部平滑垂落展开的暖象牙撕边手账纸**（底图 `assets/map-v30/spaces-map-paper.png`），顶部极简栏显示 `SPACES · 建筑空间地图` 与关闭按钮 `×`。
   - 纸面中央绘制细暖炭墨纵向长廊轴线，顶部置 `assets/map-v30/map-infinity-doors.svg`（双开门 + `∞` 循环标志），底部为南大门/玄关入口标记。
   - 按真实建筑左右方位排布 4 个展厅热点（左侧：`01 Lab & Works`、`03 Notes`、`04 About`；右侧：`02 Writing`）：
     - 每个展厅叠加 `vignette-{id}-sketch.svg`（底层常驻）+ `vignette-{id}-painted.svg`（上层）；
     - **ITom Hover 水彩显色**：鼠标悬停或选中某房间时，通过 CSS `clip-path`（`0.5s cubic-bezier(0.22, 1, 0.36, 1)`）横向擦除显现暖色水彩版，移出平滑退回墨线稿！
   - **实时位置图钉**：使用 `assets/map-v30/map-pin.svg` 标注访客当前所在位置（玄关/长廊/任一展厅），随当前状态平滑移动。
   - **联动 2.9 高清 3D 剖面预览**：点击任意房间，在地图纸旁优雅浮出（或切换显示）该房间对应的 2.9 高清 3D 剖面图 `assets/spaces/cutaway-{lab,courtyard,notes,about}.png`、编号、一句话简介与「直达空间 →」按钮；底部保留「返回 Overview 建筑全景沙盘」与「回到长廊入口」快捷操作。
2. **跨房间传送「轻量撕边纸页转场」**（ITom `PaperTransition` 克制版）：
   - 当访客从 `Spaces 空间地图` 或首屏右侧 4 条清单点击直达某房间时，触发 **0.55s 暖象牙撕边纸页轻合 → 后台切景就绪 → 轻掀露出目标房间**（复用 `cotton-paper-base.png` + SVG 锯齿撕裂中缝）；`prefers-reduced-motion` 自动降级为 `0.25s` 轻柔淡入淡出。
3. **室内浮层与门牌轻微纸感收口**（[style.css](file:///E:/个人网站/rizet-house-v26/style.css)）：
   - 四个展厅继续保持 2.9 纯净实体 3D 建筑展陈，绝不往房间内堆砌漫画贴纸；
   - 仅将 `#objectTag`（展品悬停识别卡）和 `#doorPreview`（门前紧凑门牌）微调为暖象牙纸面背景 + 细腻暖炭墨边框 + 克制手绘感小箭头，使玄关、地图、长廊与展厅 UI 形成完整视觉闭环。

---

### 任务 5 · `04 / ABOUT` 展厅同源肖像升级 + 2.9 遗留清理

1. **Blender 独立升级 `04 / ABOUT`（严禁覆盖 2.9 母版）**：
   - 使用 `E:\个人网站\rizet-e2-blender-env\Scripts\python.exe` 与 Blender 脚本，基于 `scenes/about/about-v29-master.blend` 另存为 **`scenes/about/about-v30-master.blend`**；
   - 将主画框贴图替换为 **`assets/rooms-v30/about-illustrated-portrait.png`**（保持正确的 UV 比例与暖光质感，不拉伸裁剪人脸）；
   - 导出独立资产 **`scenes/about/about-v30.glb`**（保持 GLB 轻量化，原 `scenes/about/about.glb` 原样不动），并在 `app.js` 中把 `about` 房间指向 `scenes/about/about-v30.glb`；
   - 同步重渲染并更新 `assets/spaces/cutaway-about.png`（提前备份旧图或保持 2.9 git 历史可追溯）。
2. **清理 2.9 只读自查遗留小项**：
   - 更新 [content.js](file:///E:/个人网站/rizet-house-v26/content.js) 中 4 间展厅的 `doorImage`（底栏预览缩略图路径）为 2.9 新图 `assets/doors/v29-*.jpg`（先核实仓库内真实文件名再绑定，杜绝 404）；
   - 全局检索并修正代码/注释/无障碍文案中残留的“五个空间 / 五房间”字样为四空间准确表述。

---

## 3. 质量闸门与全量验收规范（G3 → G4 → G5）

Codex 必须编写并运行 **`scripts/qa_v30_full.py`**（使用系统 `python` 驱动 Chrome 与 Edge CDP 访问 `http://127.0.0.1:8776/`），逐项留存截图与实测数据，并**必须肉眼逐张审视每一张截图**，确认零视觉瑕疵后方可宣称完成：

1. **多视口截图矩阵（输出至 `qa/v30/`）**：
   - Chrome `1920×1080`、`1440×900`、`1280×800` + Edge `1440×900`：
     - `01-overview.png`（校验按钮「推门步入工坊」、新副标题「经营思考」、大门可点击）；
     - `02-door-flyin-mid.png`（两段飞入中段实拍，证明零穿屋顶）；
     - `03-hero-collage-{1920,1440,1280,edge1440}.png`（逐像素对照 `hero-layout-reference.png`：左纸、人物压左纸边缘、气泡、右清单、顶栏、底栏、无挤压裁字、无旧墙铭牌重叠）；
     - `04-hero-unfold-mid.png`（滚动中段左右纸张分开 + 人物礼让）；
     - `05-corridor-clear.png`（进入长廊后 100% 通透中央灭点 + 房门悬停微开 `~9°`）；
     - `06-spaces-map-default.png` & `07-spaces-map-hover-cutaway.png`（撕边手账纸地图、图钉、Hover 水彩显色、3D 剖面联动）；
     - `08-about-v30-portrait.png`（`04 / ABOUT` 新同源欧漫肖像实景）。
2. **交互与回归硬断言**：
   - `Console Error = 0`、`Runtime Exception = 0`、`404 Asset = 0`；
   - 稳态帧率 ≥ 50 FPS（记录加载耗时、新资产总体积与实际帧率）；
   - 长廊鼠标横扫全屏测得实际相机偏航角 ≤ `±4°`（证明不晃）；靠近门自动微瞥 ≤ `±11°`；
   - 首屏右侧 4 条清单点击分别直达 `lab` / `courtyard` / `notes` / `about`；
   - 回归验证：图片灯箱、`nihao` 注入、双向 Shared Element 进出阅读器、Guided ↔ Explore 切换（切 Explore 拼贴立即散开）、`prefers-reduced-motion` 降级全部通过；
   - 录制 H.264 完整交互录屏 `qa/v30/rizet-spatial-3.0-walkthrough.mp4`（覆盖：Overview 点大门两段推门 → 笔触显色展开 3.0 拼贴 → 轻滚合拢可逆 → 滚动散开逛长廊 → 门悬停微开 → 打开撕边 Spaces 地图 Hover 上色并轻纸转场进入 `04 / ABOUT` 查看新肖像）。
3. **最终交付与本地提交**：
   - 输出 `docs/design-v30/QA-REPORT-3.0.md` 与 `docs/design-v30/RELEASE-NOTES-3.0.md`；
   - 在 `feat/spatial-experience-3.0` 分支完成清晰的本地原子提交，回报：变更文件清单、资产体积与 FPS 数据、全部截图核验结论、录屏路径、Git 状态与提交号；
   - **绝不推送远端、绝不合并 `master`**。
