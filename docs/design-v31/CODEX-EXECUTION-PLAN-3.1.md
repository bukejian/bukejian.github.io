# Rizet Ngan · Spatial Experience 3.1 工程执行清单（Codex 专用 · 参考图与撕痕资产已就位版）

> **执行定位**：本清单承接 `feat/spatial-experience-3.0`（当前提交 `2e922fe`），聚焦解决真机预览实测暴露的问题并落地用户确认的 **9 项高价值精修升级**。全部新视觉基准图、人物透明区 RGB 归零修复、数学级互补撕痕三联地图纸与大门左右门柱手账卡均已预置落盘，Codex 请严格按本清单完成开发、Blender 场景重构、自动化与肉眼审片验收，并在 `feat/spatial-experience-3.0` 完成本地原子提交。

---

## 0. 工作区、环境与保护红线（严禁违反）

- **项目目录**：`E:\个人网站\rizet-house-v26`
- **当前分支**：`feat/spatial-experience-3.0`（在 `2e922fe` 之上提交，**严禁推送远端、严禁合并 `master`、严禁修改 `master` 或 `feat/spatial-experience-2.9`**）
- **本地预览服务**：`http://127.0.0.1:8776/`
- **双 Python 环境**：
  - Blender / PIL / numpy：`E:\个人网站\rizet-e2-blender-env\Scripts\python.exe`（Blender 路径沿用仓库既有脚本）
  - Chrome / Edge CDP 自动化验收（含 `websocket`）：系统默认 `python`
- **资产保护红线**：
  1. **严禁覆盖或删除**任何 2.4–3.0 历史 `.blend` / `.glb` 母版（含 `scenes/entrance/entrance_doors.glb`、`scenes/notes/notes-v29-master.blend`、`scenes/notes/notes.glb`、`scenes/courtyard/courtyard-v29-master.blend`、`scenes/courtyard/courtyard.glb`、`scenes/about/about-v30-master.blend`、`scenes/about/about-v30.glb`）。所有新 Blender 场景必须另存为 `*-v31-master.blend` 与 `*-v31.glb`。
  2. **严禁**使用 `git reset --hard` / `git clean` / `git checkout -- .` 破坏已预置的 `assets/*-v30/`、`assets/*-v31/`、`docs/design-v30/`、`docs/design-v31/`。
  3. 仅覆盖桌面网页端（Chrome `1920×1080` / `1440×900` / `1280×800` + Edge `1440×900`）；不加音效/BGM、不加小游戏弹窗。

---

## 1. 本轮已预置就位的 3.1 资产清单（直接调用，无需重画）

| 类别 | 仓库相对路径 | 说明 |
| :--- | :--- | :--- |
| **南端大门视觉定稿基准** | `docs/design-v31/reference/south-entrance-reference.png` | 锁定深胡桃木玻璃格栅双开拱门、古铜壁灯与门楣字、石阶、橄榄盆栽、左下书堆咖啡及左右手账门卡 |
| **`03 / NOTES` 重装视觉基准** | `docs/design-v31/reference/notes-room-reference.png` | 锁定雾鼠尾草灰泥墙、胡桃木格栅拱窗、带暖白暗藏灯带深胡桃木满墙书柜、3×2 黄金视平线横幅大展板、封闭档案底柜及靠左窗小阅读台 |
| **人物透明区已清理 PNG** | `assets/avatar-v30/host-v30-{master,sketch,blink}.png` | 所有 `alpha == 0` 像素 RGB 已强制归零为 `(0,0,0)`，配合下方 WebGL 预乘修复彻底杜绝白框 |
| **互补撕痕地图纸三联组** | `assets/map-v31/spaces-map-center.png`<br>`assets/map-v31/spaces-card-left.png`<br>`assets/map-v31/spaces-card-right.png`<br>`assets/map-v31/tear-layout.json` | 中央地图纸与左/右介绍卡**共用同一条数学撕裂曲线**，左右贴合留 `10–12px` 透景裂缝时凹凸锯齿 100% 精准咬合！质检图见 `docs/design-v31/previews/v31-assets-qa.png` |
| **南端大门左右门柱手账卡** | `assets/entrance-v31/entrance-card-left.png`<br>`assets/entrance-v31/entrance-card-right.png` | 高清透明 RGBA：左卡（纸胶带 + 纸飞机虚线 + `AI Product Lab · Open`）、右卡（古铜夹 + 线框/节点/勾选/拱廊速写 + `Step Inside →`） |

---

## 2. 9 项核心工程任务（逐项落地）

### 任务 1 · P0 根治人物纯白矩形大框 + 顶栏精简 + 防缓存版本参数

1. **彻底根治真机 Chrome D3D11 合成人物纯白矩形 Bug**（[hero-collage.js](file:///E:/个人网站/rizet-house-v26/hero-collage.js)）：
   - 原 `2e922fe` 代码使用 `premultipliedAlpha: false` 且 `ShaderMaterial` 未启用 `transparent: true`、未调用 `setClearColor(0x000000, 0)`，导致真实 Chrome GPU 合成器将透明区域渲染为整块纯白大框并遮挡 `Rizet Ngan` 标题。
   - 必须修改 `hero-collage.js`：
     - `new T.WebGLRenderer({ canvas: this.canvas, alpha: true, premultipliedAlpha: true, antialias: true })`；
     - 显式调用 `this.renderer.setClearColor(0x000000, 0)`；
     - `ShaderMaterial` 显式开启 `transparent: true, depthWrite: false, depthTest: false`；
     - 片元着色器在 `paint.a < 0.01` 时直接 `discard;`，并输出**严格预乘 Alpha 颜色**：
       ```glsl
       if (paint.a < 0.01) discard;
       vec3 col = mix(ink.rgb, paint.rgb, brush);
       gl_FragColor = vec4(col * paint.a, paint.a);
       ```
     - 同步确保 `#heroCollageStage canvas` 无任何白色背景 CSS，且在真实渲染截图自动化中增加像素硬断言（采样人物 Canvas 四角区域确认完全透明透出背景，绝非 `#FFFFFF`）。
2. **移除左上角 `Spatial Experience 3.0` 胶囊**（[index.html](file:///E:/个人网站/rizet-house-v26/index.html)、[app.js](file:///E:/个人网站/rizet-house-v26/app.js)、[style.css](file:///E:/个人网站/rizet-house-v26/style.css)）：
   - 彻底移除左上角 `Spatial Experience 3.0` 胶囊（不显示、不占位），左上角仅保留极简 **`Rizet Ngan`** 品牌按钮（点击返回 Overview 建筑全景沙盘，悬停保留「返回建筑全景沙盘」Tooltip）。
3. **静态资源防缓存参数**（[index.html](file:///E:/个人网站/rizet-house-v26/index.html)）：
   - 为 `style.css`、`content.js`、`interaction.js`、`explore.js`、`hero-collage.js`、`spaces-map.js`、`app.js` 统一加上 `?v=31` 查询参数，防止用户浏览器复用旧缓存。

---

### 任务 2 · 三幕式门前停驻定调 + 按 `south-entrance-reference.png` 重塑南端大门

1. **Blender 全新建模南端大门组合**（编写 `scripts/build_v31_entrance.py`，另存 `scenes/entrance/entrance-v31-master.blend`，导出轻量化 `scenes/entrance/entrance_doors_v31.glb`，**严禁覆盖旧 `entrance_doors.glb`**）：
   - 严格对照 `docs/design-v31/reference/south-entrance-reference.png` 构图与材质：
     - **暖象牙粗面石灰岩立面拱墙 + 内凹深胡桃木拱形门框**；
     - **深胡桃木双开拱形玻璃格栅大门**（保留独立枢轴 `DoorPivot_L` / `DoorPivot_R`）：
       - 门顶弧线较拱框内沿内缩 **`3.5–4.0cm`** 留真实暗缝，**100% 根除拱顶穿模花斑**；
       - 上半部为**通透拱形清玻窗格 + 细深胡桃木格子窗棂**（真实微反射透明玻璃，闭门/微开时清晰透见长廊内暖光吊灯与石砖灭点）；
       - 下半部为**立体凹槽倒角深胡桃木门芯板** + **拉丝古铜长竖拉手** + **拉丝古铜底踢脚板**；
     - **门前地面与踏步**：新增**暖灰石灰岩整石门槛踏步 + 门前石板庭院铺砖台面**，彻底取代原光秃米黄空底；
     - **门廊陈设**：拱门左右两侧石灰岩墙挂一对**暖光古铜建筑壁灯**；门前踏步左右对称摆放两盆**做旧陶土橄榄盆栽**；左侧盆栽旁石台上放一摞**精装古书 + 温热陶瓷咖啡杯**；
     - **立体门楣字**：拱门上方正中安装有厚度的**深古铜立体字 `RIZET NGAN · AI PRODUCT LAB`**；
     - **左右石柱手账门卡**：在左右石灰岩门柱正面（距墙 `1.8cm` 略带阴影）精准贴挂已预置高清透明资产 `assets/entrance-v31/entrance-card-left.png`（左柱微倾 `-4°`）与 `assets/entrance-v31/entrance-card-right.png`（右柱端正悬挂），并纳入可点击拾取目标。
2. **升级为三幕式进屋动线（对标 ITom 门前停驻定调）**（[app.js](file:///E:/个人网站/rizet-house-v26/app.js)）：
   - **第一幕 · Overview 建筑全景沙盘**：点击南端大门 / 点击「推门步入工坊」/ 向下滚轮 → 平滑降落（约 `1.1s`，零穿屋顶）至 **第二幕 · 门前庭院停驻态 (`doorstep`)**，停稳于 `(0.0, 1.64, +3.75)` 正视 `(0.0, 1.60, -4.0)`，完整呈现南大门、双壁灯、橄榄盆栽和左右两张定调门卡；
   - **第二幕 · 门前停驻交互**：
     - 双扇深胡桃木玻璃门默认向内微开 **`8°`**，透出温暖长廊纵深；
     - 鼠标悬停大门或右侧 `Step Inside →` 门卡时，把手轻压、双门轻启至 **`13°`** + 光标变手型；
     - 底部可保留极克制的轻引导（或直接依赖右柱门卡 `Step Inside →`），点击大门/右卡或**再次向下滚轮**进入第三幕；向上滚轮或点左上角 `Rizet Ngan` 平滑退回 Overview。
   - **第三幕 · 推门穿入 + 主理人已在门内等候（无突兀凭空蹦出）**：
     - 双门平滑向内推开至 **`78°`**，镜头沿中轴 `x = 0` 平顺穿门滑入玄关落点 `(0.0, 1.62, ENTRANCE_VIEW_Z)`（约 `1.15s`）；
     - **主理人“已在门内等候”衔接**：在穿门滑入进度 `t = 0.40 → 1.0` 时，主理人层立即同步随镜头靠近自然由远及近放大（`scale: 0.72 → 1.0`）并同步完成 `SketchReveal` 水彩笔触显色，视觉上如同主人一直站在玄关内迎面迎接你；当镜头停稳玄关中轴（`t = 0.78 → 1.0`），左侧主标题撕边纸、头侧对话气泡与右侧清单撕边纸顺势优雅展开咬合（人物手臂稳压左纸右缘）；
     - **开幕退场气泡优先淡出**：访客向下滚轮步入长廊时，**对话气泡在前 40% 滚动进度（`splitAmount: 0 → 0.40`）内优先收起淡出完毕**，绝不在中段压到深色天花板木梁上发灰。

---

### 任务 3 · 纯正 ITom 无抢权丝滑相机重写 + 长廊房门大方半开与正面清晰纸牌

1. **彻底清除旧视角晃动与抢权打架**（[app.js](file:///E:/个人网站/rizet-house-v26/app.js)）：
   - **Overview 沙盘页**：把鼠标悬停自动环绕幅度从 `±19.5°` 压低至极克制的 **`±4.5°` 方位角 / `±2.5°` 仰角**（鼠标划过稳如展柜；支持按住鼠标左键平稳拖拽自由环视沙盘）；
   - **门前停驻态 (`doorstep`)**：仅允许极微弱的纯平移呼吸视差（`X ±0.08m, Y ±0.04m`），稳重聚焦建筑立面；
   - **长廊导览态 (`guided`)**：
     - **彻底删除**遗留的 `2200ms` `manualOverride` 抢权开关以及“平移+同向转头放大”的晃动写法；
     - 严格采用 **ITom `useInfiniteCamera.js` 同款纯加法稳重公式**：
       - 鼠标移动仅驱动轻位置平移：`targetParallaxX = nx * 0.14`，`targetParallaxY = -ny * 0.06`（柔和阻尼 `dt * 2.4`）；
       - 相机 `lookAt` X 轴微微回扣锁向远方中轴灭点：`lookX = parallaxX * 0.28 + doorGlanceX`（远景灭点稳如滑轨，近景拱柱呈现高级立体视差）；
       - 靠近房门自动微瞥仅叠加纯距离平滑曲线（`max ±8.5°`，靠近慢瞥 `dt * 2.0`，离开快回正 `dt * 5.0`），绝不因微移鼠标而突变拉扯；
       - 滚轮滑行阻尼保持 `dt * 3.4`，无卡顿拦截。
   - **四展厅室内**：默认悬停保持极轻 `±3.0°` 以内，完整保留左键按住自由拖动环视。
2. **长廊房门大方半开迎客 + 正面向镜头清晰纸牌**（[app.js](file:///E:/个人网站/rizet-house-v26/app.js)、[style.css](file:///E:/个人网站/rizet-house-v26/style.css)）：
   - `APPROACHING`（距门 `< 6.5m`）：门扇向室内平稳迎客半开 **`24°`（`0.42 rad`）**，从长廊中轴即可窥见门缝内暖光与房间实景；
   - `HOVERED`（悬停门扇或门牌）：门把手轻压 **`6°`**，门扇大方展开至 **`40°–42°`（`0.71 rad`）**，充分暴露室内氛围；
   - `ENTERING`：把手下压、门扇展开 **`108°`（`Math.PI * 0.60`）** 穿门入室；
   - **正面向镜头清晰门牌（不再贴死在斜门板上扭曲）**：
     - 靠近/悬停门时，在门框旁平滑浮出一张**正面向镜头、零透视扭曲**的暖象牙纸面紧凑预览卡（跟随 3D 门框外沿屏幕投影定位并自动做视口安全边界夹紧），清晰呈现：`01 / LAB & WORKS` + `造物工坊` + 一句核心简介 + 底部极克制手绘风引导 **`点击推门进入 →`**（悬停卡片或门扇时右箭头轻滑 `+4px` 并轻描下划线）；
     - 点击门扇或预览卡均流畅进入该房间；不想进时继续向下滚轮即可顺滑合门路过。

---

### 任务 4 · 按 `notes-room-reference.png` 重装 `03 / NOTES` 产品拆解室

- 编写 `scripts/build_v31_notes.py`，基于 `scenes/notes/notes-v29-master.blend` 另存 **`scenes/notes/notes-v31-master.blend`** 并导出轻量化 **`scenes/notes/notes-v31.glb`**（原 `v29` 母版与 `notes.glb` 原样保留）：
  - **建筑与光影升级**：墙面改为浅润高级的**雾鼠尾草灰泥绿**（带细腻微肌理），地面铺**暖色洞石/石灰岩大砖 + 深胡桃木踢脚线**，左侧开窗升级为**深胡桃木格子拱窗**并投射温暖斜阳窗影；
  - **满墙深胡桃木精品书柜 + 暗藏暖光灯带**：书柜材质统一为深胡桃木，加细黄铜层板边条，并在每层搁板底面安装**暖白 LED 洗墙灯带**（烘焙或自发光+真实暖光点/面光渲染出图 2 级别的柔和层次光晕）；
  - **6 个核心产品拆解信息位登上黄金 3×2 视平线 C 位**：
    - 移除旧版上面两排廉价假书块；
    - 在视平线最黄金的两排（3 列 × 2 行 = 6 格）摆放 **6 块大幅横向编辑式产品拆解展示板**（宽度占满格宽 ~78%、高度占格高 ~76%，放在细黄铜斜托上），**封面内容必须程序化高清渲染 `content.js` 中真实的 6 份 `notes` 产品拆解数据**（按 `notes-room-reference.png` 的高级瑞士编辑风色系：暖象牙、深炭黑、雾鼠尾草、暖砂岩、灰钴蓝配极简几何图谱，清晰大字无乱码），并准确绑定 6 个 `Exhibit__*` 交互碰撞体；
    - 底层做成 **3 组深胡桃木凹槽封闭档案柜门 + 双黄铜圆拉手**；顶层仅点缀极少量水平叠放建筑书、浅陶花瓶橄榄枝与小拱门画框；
  - **前景瘦身留白**：移除旧版挡在正中的红棕大圆桌与橙椅，仅在靠左侧窗边放一张**轻巧细腿深胡桃木小阅读台** + **一盏暖光黄铜台灯** + **一本摊开手绘笔记**，让正前方观展视野完全通透；
  - 更新 `app.js` 指向 `scenes/notes/notes-v31.glb`，并重渲染更新 `assets/spaces/cutaway-notes.png`。

---

### 任务 5 · 重构 `02 / WRITING` 思考庭院中轴动线

- 编写 `scripts/build_v31_courtyard.py`，基于 `scenes/courtyard/courtyard-v29-master.blend` 另存 **`scenes/courtyard/courtyard-v31-master.blend`** 并导出轻量化 **`scenes/courtyard/courtyard-v31.glb`**（原 `v29` 与 `courtyard.glb` 保留不动）：
  - **清理杂乱摆设**：彻底移除门口铁艺挂架、北墙前挡路矮木条凳、柱面孤立挂框、以及堵在庭院中央背对人的两堵厚重独立石碑；
  - **建立清晰的南北中轴石板游园步道**：
    - **步道左侧（沿拱廊暖阳石灰岩连续墙面）**：等距布置 **3 座规格完全一致的深胡桃木嵌入式大展框**（高度齐平、正面清晰展示 `content.js` 中的 **3 篇深度原创长文**，绑定对应 `Exhibit__*`）；
    - **步道右侧（沿柏树与远山草坪边界）**：沿步道直线排布 **2 组统一的极简低矮暖石灰岩斜阅读台**（高度约 `0.95m`，每组承载 3 张思考短卡 = 完整覆盖 **6 张思考短卡**，斜角朝向步道，绝不遮挡橄榄树、柏树和远山天空）；
  - **重调 `courtyard` Guided 4 视点**：顺着笔直石板步道由南向北线性推进（`01 庭院游园全景` → `02 前段长文与思考台` → `03 中段长文与思考台` → `04 远端长文与远山`），视线连贯、零乱跳；
  - 更新 `app.js` 指向 `scenes/courtyard/courtyard-v31.glb`，并重渲染更新 `assets/spaces/cutaway-courtyard.png`。

---

### 任务 6 · `Spaces` 空间地图升级（方案 B：悬浮即翻出左右互补撕痕介绍卡 + 裂缝隔开）

- 改造 [spaces-map.js](file:///E:/个人网站/rizet-house-v26/spaces-map.js)、[index.html](file:///E:/个人网站/rizet-house-v26/index.html)、[style.css](file:///E:/个人网站/rizet-house-v26/style.css)：
  1. **换装三联互补撕痕透明纸**：
     - 中央垂落主地图改用 `assets/map-v31/spaces-map-center.png`；
     - 均匀拉开左侧三室（`04 About`、`03 Notes`、`01 Lab & Works`）的垂直间距，彻底消除 `04 About` 与 `03 Notes` 图文粘连；
     - 底部「返回 Overview 建筑全景沙盘」「回到长廊入口」增加优雅暖纸细边框/下划线可点击态。
  2. **悬浮即翻页出卡（免点击预览）+ 左右分侧互补撕痕裂缝**：
     - 鼠标悬浮左侧三室（`lab` / `notes` / `about`）→ 房间插图 `clip-path` 0.5s 擦出淡彩，同时在主地图**左侧**平滑翻出/滑入 **`assets/map-v31/spaces-card-left.png`**；
     - 鼠标悬浮右侧房间（`courtyard`）→ 擦出淡彩，同时在主地图**右侧**平滑翻出/滑入 **`assets/map-v31/spaces-card-right.png`**；
     - **严格按 `assets/map-v31/tear-layout.json` 的公式定位**：让介绍卡内侧锯齿与主地图对应外侧锯齿**凹凸完全互补对齐，同时刻意保留 `10px–12px` 平行呼吸裂缝**，透出背后暖光长廊，绝不直接贴合成一整张平图！
     - **防误关交互**：在 `11px` 裂缝处设置不可见鼠标桥接区 + `220ms` 离开防抖延迟，鼠标移到卡片上点击「直达空间 →」稳如磐石；同时**直接单击地图上的任意房间插图也可立即触发 0.55s 撕纸转场直达该房间**！
     - 三桌面视口（`1920 / 1440 / 1280`）严格校验左卡+中图+右卡均不裁出视口左右边界。

---

## 3. 全量验收标准与交付要求（严禁跳过肉眼审片）

编写并运行 **`scripts/qa_v31_full.py`**（系统 `python` 驱动 Chrome `1920×1080` / `1440×900` / `1280×800` + Edge `1440×900` 访问 `http://127.0.0.1:8776/`），必须产出全部截图与实测数据并**逐张肉眼检查**：

1. **必检截图矩阵（`qa/v31/`）**：
   - `01-overview.png`（无左上角 `Spatial Experience 3.0`，南端新胡桃木玻璃大门清晰可见）；
   - `02-doorstep-pause.png`（停驻南大门前：对照 `south-entrance-reference.png` 核验深胡桃木玻璃门、零拱顶穿模、壁灯、橄榄盆栽、石阶、门楣古铜字、左右门柱手账纸卡）；
   - `03-door-open-host-waiting.png`（推门穿入中段：验证门大开 `78°` 时主理人已在门内迎面显影）；
   - `04-hero-collage-{1920,1440,1280,edge1440}.png`（**像素硬断言人物 Canvas 四角非白框** + 无左上角 `Spatial Experience 3.0` + 标题文字零遮挡）；
   - `05-hero-unfold-mid.png`（确认对话气泡在前 40% 滚动已干净淡出）；
   - `06-corridor-door-open-card.png`（验证长廊门悬停大方展开 `~40°` + 正面不扭曲清晰纸牌 + `点击推门进入 →`）；
   - `07-spaces-hover-left-seam.png` & `08-spaces-hover-right-seam.png`（验证免点击悬浮翻出左/右互补撕痕卡片、可见 `~11px` 平行锯齿裂缝、左侧三室间距舒展、联动最新 `cutaway-notes.png` / `cutaway-courtyard.png`）；
   - `09-notes-v31.png`（对照 `notes-room-reference.png` 核验胡桃木灯带书柜、3×2 真实 6 份横幅大展板、靠左窗小阅读台）；
   - `10-writing-v31-promenade.png` & `11-writing-v31-mid.png`（核验中轴石板步道、左墙 3 座大展框、右侧 2 组低矮石材斜阅读台、视野通透无杂物）；
   - `12-about-v30.png`（核验 About 展厅回归正常）。
2. **硬性指标与回归断言**：
   - `Console Error = 0`、`Runtime Exception = 0`、`404 = 0`、稳态 FPS ≥ 50；
   - **人物 Canvas 四角像素断言**（证明完全透明，彻底根除纯白大框）；
   - Overview 鼠标横扫偏航 ≤ `±5.5°`；长廊鼠标横扫无 `2200ms` 猛扯回正、灭点稳定；悬停房门实测开角 `36°–44°`；
   - 完整回归：灯箱、`nihao` 注入、双向 Shared Element、Guided/Explore 切换、`prefers-reduced-motion`；
   - 录制最新 H.264 全流程录屏 `qa/v31/rizet-spatial-3.1-walkthrough.mp4`（覆盖三幕进门 → 门前停驻 → 门内迎宾 → 长廊大方开门 → 左右互补裂缝地图悬浮 → 新 Notes & 新 Writing 展厅）。
3. **最终交付**：
   - 输出 `docs/design-v31/QA-REPORT-3.1.md` 与 `docs/design-v31/RELEASE-NOTES-3.1.md`；
   - 在 `feat/spatial-experience-3.0` 分支完成本地原子提交并汇报变更文件、性能/断言实测数据、截图核验结论与新提交号；**严禁推送远端或合并 `master`**。
