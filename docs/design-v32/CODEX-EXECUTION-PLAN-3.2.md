# Rizet Ngan · Spatial Experience 3.2 整合执行计划书（Codex 最终执行版）
## Architectural Diorama Craft × Seamless Spatial Interaction & Editorial UI

> **文档定位**：本计划书整合了 `docs/design-v32/Spatial-Experience-3.2-Handoff.md`（建筑美术品质混合渲染升级）与用户经 V3.1 实机体验确认的全部 **7+1 项交互/UI 收口需求**，并已补齐全站共享植物/道具/庭院景观资产归属，作为 Codex 执行 Spatial Experience 3.2 的唯一权威规范。  
> **工作区**：`E:\个人网站\rizet-house-v26`  
> **当前分支**：`feat/spatial-experience-3.2`（已基于 `feat/spatial-experience-3.0` @ `24d33a2` 切出）  
> **保护红线**：**严禁推送远端、严禁合并 `master`、严禁修改 `master` 与 `feat/spatial-experience-3.0`、严禁覆写或删除 2.4–3.1 任何历史 `.blend` / `.glb` / 资产**（所有新资产使用 `v32` 独立命名）；严禁使用 `git reset --hard` / `git clean` 破坏已归档的 `docs/design-v32/` 参考图包。  
> **适用端**：仅桌面网页端（Chrome `1920×1080` / `1440×900` / `1280×800` + Edge `1440×900`）；不加音效/BGM、不加小游戏弹窗、不做移动端重构。  
> **本地预览**：`http://127.0.0.1:8776/`  
> **双 Python 环境**：Blender / PIL / numpy 使用 `E:\个人网站\rizet-e2-blender-env\Scripts\python.exe`（沿用项目既有 Blender 5.2 Cycles OptiX 路径）；Chrome / Edge CDP 自动化验收（含 `websocket`）使用系统默认 `python`。

---

## 1. 全套锁定视觉参考基准（均已归档至 `docs/design-v32/reference/`）

请先逐张查看以下全部参考图，再开始工程审计与制作：

| 模块 | 仓库内归档路径 | 验收定位 |
| :--- | :--- | :--- |
| **南端入口大门** | `docs/design-v32/reference/01-entrance/02-target-reference.png`（对照现状 `01-v31-current.png`） | **P0 主基准**：深胡桃木玻璃格栅双开门、古铜壁灯/门楣/五金、细磨石阶、立体树干枝叶橄榄盆栽、旧书咖啡、左右门卡 |
| **`03 / NOTES` 拆解室** | `docs/design-v32/reference/03-notes/02-target-reference.png`（对照现状 `01-v31-current.png`） | **P0 主基准**：雾鼠尾草灰泥、洞石地砖、胡桃木灯带满墙定制书柜、3×2 黄金 C 位横幅展板、真实凹槽底柜、左窗斜阳与小阅读台 |
| **`02 / WRITING` 思考庭院** | `docs/design-v32/reference/02-writing/02-target-hero.png`（主视觉）<br>`03-material-lighting-variant.png`（材质与树影）<br>`04-aerial-reference.png`（种植带与铺装组织，**不照搬多余阅读台**） | **P0 主基准**：地中海艺术庭院材质、自然斑驳树影、碎石种植带、整石雕塑式低斜阅读台（严格保留 3 长文 + 2 组 6 短卡与 `content.js` 真实数据） |
| **本室内容侧边抽屉** | `docs/design-v32/reference/04-ui-editorial/drawer-target-reference.png` | **UI 主基准**：左侧手撕棉纸边投影 + 印章小标 + 左竖线暖砂岩批注 + 3px 细胡桃木滚条 + 右上微小建筑速写与右下橄榄枝 |
| **全屏出版物阅读器** | `docs/design-v32/reference/04-ui-editorial/reader-target-reference.png` | **UI 主基准**：摊开棉纸双页装帧书脊阴影 + 羊皮纸目录左竖线激活 + 纸胶带完整无裁切封面 + 荧光淡暖小标题底色 + 赤陶上下篇 |

> **参考图红线**：所有参考图仅用于锁定建筑工艺、材质、光影与出版物 UI 品质，严禁整图贴片伪装 3D 场景，严禁引入 AI 图中虚构文字或多余家具；所有展品内容与交互 ID 严格以 `content.js` 为单一数据源。

---

## 2. 建筑美术混合渲染技术底座（强制红线，严禁重犯 V3.1 塑胶化错误）

先完整核查 `docs/design-v32/Spatial-Experience-3.2-Handoff.md` 与 `scripts/build_v24_rooms.py`（已有成熟 Blender 5.2 Cycles OptiX 管线），严格遵守以下 4 条底线：

1. **禁止再裸导出未烘焙静态场景，必须运行 Blender Cycles OptiX 静态完整外观烘焙**：
   - 静态架构（拱墙、石阶、庭院铺装、书柜主体与隐藏式 LED 灯带洗墙光、窗光投影、石材展台、庭院围墙、地面树影与接触阴影）必须建立无重叠 `BAKE_UV` 并在 Blender Cycles（AgX 色彩管理 + 去噪）中执行真实 `COMBINED` 烘焙，在 Three.js 侧使用 `MeshBasicMaterial` 零二次色调映射呈现，与 2.4–3.0 老房间色温无缝统一。
   - 严禁用白色发光条块冒充灯带、严禁用人工 alpha 贴片冒充窗影或树影！
2. **禁止让实时 PBR 金属与玻璃裸奔，必须配置暖调地中海 PMREM 环境反射**：
   - 动态与高光件（门扇、清玻璃、古铜壁灯/长拉手/踢脚片/门楣立体字/黄铜台灯/画灯）保留 `MeshStandardMaterial` / `MeshPhysicalMaterial`；
   - 在 `app.js` 中使用 `THREE.PMREMGenerator` 生成一套轻量化**暖调地中海建筑环境反射图（`envMap`）**，**仅按需绑定到实时 PBR 材质**（绝不污染 2.4–3.0 已烘焙的 `MeshBasicMaterial` 场景），彻底根治古铜/黄铜发白变塑料、玻璃发灰的问题。
3. **淘汰 `build_v31_common.py` 的 `ImageOps.colorize` 假染色，建立 CC0 真实 PBR 材质库**：
   - 优先选用 Poly Haven / ambientCG 等授权清晰的真实建筑贴图（BaseColor 按 sRGB、Normal/Roughness 按 Non-Color，统一物理尺度，木纹严格顺结构方向），记录来源与授权至 `docs/design-v32/ASSETS-LICENSE-3.2.md`；
   - 全部木作、石材展台、柜门、灯具必须做出真实倒角、凹槽门芯、分缝与厚度，禁止粗厚木方拼装。
4. **淘汰“白柱直筒 + 稀疏纸片”低模植物，全站共享植物与道具资产整体升级**：
   - 经代码审计，全站大部分旧低模橄榄树、柏树、薰衣草、爬藤均位于共享文件 **`scenes/corridor/foliage.glb`**，长廊陶盆/木凳/壁灯位于 **`scenes/corridor/props.glb`**，庭院大草坪与围墙部分位于 **`scenes/corridor/floor.glb` & `walls.glb`**；
   - 必须建立独立新版本 **`scenes/corridor/foliage-v32.glb`** 与 **`scenes/corridor/props-v32.glb`**（以及必要的 `floor-v32.glb` / `walls-v32.glb` 庭院共享段），确保 **Overview、南端大门、中央长廊、思考庭院** 四处看到的树木、花盆、草坪边界、鹅卵石、围墙全部同步达到 3.2 品质，绝不留“旧低模树配新展台”的断层！
   - 同步核查 `scripts/optimize_v29_assets.py`，保证优化前后法线、UV、金属度/粗糙度、透明玻璃、对象命名与动画枢轴 100% 完整无损。

---

## 3. 分阶段实施清单与质量闸门（Phase 0 → Phase 7）

### Phase 0 · 审计与基线记录
- 确认当前分支 `feat/spatial-experience-3.2` 与 `docs/design-v32/reference/` 全部参考图完整。
- 审计现有 `app.js`、`scripts/build_v24_rooms.py`、`scripts/optimize_v29_assets.py`、`scenes/corridor/` 共享网格归属，确认三大 P0 场景坐标、展品 ID 与碰撞盒。

### Phase 1 · 混合渲染最小样板闸门（南端大门技术验证）
- 搭建最小样板验证：Cycles 烘焙暖象牙石灰岩拱墙/石阶 + 实时 PBR 深胡桃木门扇/清玻璃/做旧古铜五金 + Three.js 暖调 PMREM `envMap`。
- **闸门校验**：同视角输出「参考图 vs Cycles 离线渲染 vs 浏览器实机图」三图对照，验证金属不发白、玻璃通透、动静态色温连续、桌面 60 FPS，确认管线成立后再批量制作全部场景。

### Phase 2 · P0 南端深胡桃木玻璃格栅大门（`scenes/entrance/entrance-v32-master.blend` / `entrance_doors_v32.glb`）
- 严格对标 `docs/design-v32/reference/01-entrance/02-target-reference.png`：
  - 精细木作深胡桃木双开玻璃格栅拱门（保留 `DoorPivot_L` / `DoorPivot_R`，真实门梃/横档/凹槽门芯/细窗棂/倒角，拱顶留 `3.5cm` 暗缝零穿模，顺结构真实胡桃木纹）；
  - 真实做旧古铜长拉手、连接件、踢脚片、真实立体结构古铜壁灯（灯架 + 暖光灯罩 + 烘焙柔和墙面光晕）与立体古铜门楣字 `RIZET NGAN · AI PRODUCT LAB`（清晰古铜色、厚度与墙面投影，绝不发灰发白）；
  - 细磨暖象牙石灰岩拱墙、门槛石阶与石板庭院 Cycles 烘焙；
  - 高品质立体橄榄树（自然扭转深褐树干 + 多级分枝 + 体积感叶冠，严禁白树干！）+ 风化陶土盆可见土壤 + 精细旧书（封面/书脊/页边）与釉面咖啡杯；
  - 保留 `assets/entrance-v31/entrance-card-{left,right}.png` 排版与点击功能，增加纸张微厚度与墙面接触阴影，**调整左右橄榄盆栽高度与站位，确保绝不遮挡右卡 `Step Inside →` 关键文字**。

### Phase 3 · P0 `03 / NOTES` 产品拆解室（`scenes/notes/notes-v32-master.blend` / `notes-v32.glb`）
- 严格对标 `docs/design-v32/reference/03-notes/02-target-reference.png`：
  - 浅润雾鼠尾草灰泥墙、暖色洞石地砖、胡桃木踢脚线、左侧深胡桃木格栅拱窗与真 Cycles 斜向午后窗光（自然落在左墙、阅读台、底柜与地面上，非单独地面贴片）；
  - 建筑级满墙深胡桃木定制书柜（细倒角层板、凹入背板、隐藏式暖白洗墙灯带 Cycles 烘焙柔和光晕，绝不暴露刺眼白条）；
  - 黄金 3×2 视平线 6 块产品拆解展板（实体厚度、艺术纸质感、精致黄铜斜托，无粗白边），**严格保留 `content.js` 真实 6 篇产品拆解数据与 `Exhibit__*` 交互绑定**，确保字迹清晰、不反光过曝；
  - 底部三组双开真凹槽胡桃木档案柜门与温润做旧黄铜圆钮（非白塑料点！）；顶层仅留少量真实细节精装书、亚光陶器橄榄枝与建筑小画框；
  - 靠左窗轻巧深胡桃木阅读台、真实金属做旧黄铜台灯与摊开笔记；重渲 `assets/spaces/cutaway-notes.png`。

### Phase 4 · P0 `02 / WRITING` 思考庭院 + 共享植物/景观重塑（`courtyard-v32.glb` + `corridor/foliage-v32.glb`）
- 严格对标 `docs/design-v32/reference/02-writing/02-target-hero.png` 及两张辅助参考，**严格遵守 V3.1 尺寸、坐标与数量约束**（3 幅长文大展框 + 右侧恰为 **2 组**低斜阅读台共 **6 张**短卡 + 4 个线性 Guided 视点 + 保留全部 9 个 `Exhibit__*`）：
  - **全面重做共享植物体系 `scenes/corridor/foliage-v32.glb`**：彻底替换掉全站低模橄榄树、克隆锥形柏树、平片薰衣草和长廊右拱洞贴片白花爬藤，升级为真实扭转树干多级分枝橄榄树、3–4 种差异化柏树轮廓、自然丛生低饱和薰衣草/迷迭香/低灌木、立体垂挂爬藤；
  - **庭院地面、边界与围墙**：细磨暖色洞石/石灰岩中轴步道（真实拼缝、微倒角、自然色差）+ 鹅卵石/碎石种植边界自然过渡至细腻纹理草地 + 自然风化形态景观石（告别“白馒头”圆石）+ 温暖赭红灰泥带石压顶围墙；
  - **展墙与阅读台**：暖象牙石灰岩拱廊与展墙一体化收口，3 座胡桃木展框配克制古铜画灯（不挡字）；右侧 2 组整石雕塑式带胡桃木收边低斜阅读台；
  - **Cycles 统一午后树影与间接光烘焙**：让橄榄树斑驳树影自然洒在洞石步道与赭红墙面上，同时保持 9 件展品文字清晰可读；重渲 `assets/spaces/cutaway-courtyard.png`。

### Phase 5 · P1/P2 全站一致性精修（分层克制，不推倒成熟老房间）
- **P1 必做**：
  - 长廊共享道具升级为 `scenes/corridor/props-v32.glb`（风化陶土花盆 + 可见土壤 + 做旧古铜壁灯与吊灯框架 + 细腻木长凳）；
  - 四扇长廊房门升级为 `scenes/doors/door_*_v32.glb`（配合 Phase 6 前门框铰链外展，统一深胡桃木倒角门框、门扇厚度、做旧古铜拉手与清晰主题门画）；
- **成熟老房间克制保护**：`01 / LAB & WORKS` 与 `04 / ABOUT` 保留原有高质量 Cycles 烘焙建筑底子，只巡检曝光一致性并替换零星偏塑料感的低模盆栽小件（如 About 左侧花盆、Lab 角落绿植），消除全站新旧断层；
- **P2 同步**：确认 Overview 建筑沙盘外观与 `Spaces` 撕纸地图剖面图 100% 同步到 3.2 新实景。

### Phase 6 · 7+1 项交互收口与出版物手账 UI 全面重塑

1. **UX-1 · 长廊房门「前门框铰链外展 + 门面直带简介 + 保留点击门停驻二次决策」（完整三段动线）**：
   - **铰链位置与外展**：将四扇房门铰链迁至**靠近访客的南侧前门框**；在长廊靠近房门时，门扇向长廊内侧顺滑外展 **`32°–38°`** 迎向访客（走廊净宽 `4.12m`，门外展仅伸入 `~0.73m`，中轴余 `1.33m` 绝不撞镜头）；
   - **门面直带信息、取消旁边冗余悬空大卡片**：门板外展迎向访客时，直接由门面及其上轻浮/附着的极简纸质简介条清晰呈现空间编号、名称与一句话定位（带轻提示 `点击查看 →`），彻底去除当前漂在门框旁边的多余大卡片；
   - **走过逆时针平滑回关**：访客继续往前走经过这扇门时，门扇随距离自然平滑逆时针合回 `0°` 贴齐门框；
   - **保留点击门停驻二次决策（ITom 式停顿）**：访客点击这扇门 → 镜头平滑对齐停驻在门前正视位，展开清晰完整房间预览（含核心看点、`进入空间 →` 与退回提示）；用户向上滚轮 / Esc / 点击门外空白平滑回廊继续逛；用户再次点击「进入空间 →」或再次向下滚轮 → 门扇大开让出完整拱洞，镜头穿门入室。
2. **UX-2 · 入室后自动关门防穿模**：
   - 进入 `02 / WRITING` 及全部房间镜头落位后，对应房门平滑合回 **`0°` 闭合态**（加上前铰链本就向长廊侧外展，双重彻底消除门扇穿进庭院展墙的问题）。
3. **UX-3 · 彻底消除长廊双门临近连续晃动**：
   - 取消长廊默认前进时的“多门距离硬切左右扭头”——长廊巡航改为**沿中轴笔直、稳如滑轨的纯正 ITom 平移微视差前进**（因门已主动外展迎向访客，镜头无需左右乱甩）；仅当鼠标**主动悬停**在某扇门上时，视线柔和朝该门微瞥 **`~6°`**，移开平滑回正。
4. **UX-4 · 自由探索模式恢复按键轻提示**：
   - 进入 `Explore` 模式（包含 Pointer Lock 鼠标锁定态）时，底部居中展示极轻暖象牙磨砂单行胶囊：`WASD 移动 · Shift 快跑 · Space 跳跃 · 滚轮切回导览 · Esc 释放鼠标`（前 5 秒清晰，随后淡降至约 45% 低存在感常驻，不遮视线）。
5. **UX-5 · 房间内右侧导航条加克制滚轮引导**：
   - 在 `#courtyardGuideNav` 最底部增加微图标与四字轻提示 `↕ 滚轮切换`；初次进房轻柔呼吸 2 次（约 3.5 秒），访客用滚轮切过一次视点后文字自动淡出收起，仅保留极简 `↕` 图标。
6. **UX-6 · 南端大门停驻态底部轻提示**：
   - 在 `doorstep` 门前停驻态底部居中（底栏导航上方安全区）加一行极克制暖象牙磨砂轻提示：`点击大门或向下滚动 · 推门步入工坊`（悬停大门轻亮，推门即刻优雅淡出）。
7. **UX-7 · 本室内容侧边抽屉 (`#roomDrawer`) 出版物手账化重设计**：
   - 严格对标 `docs/design-v32/reference/04-ui-editorial/drawer-target-reference.png`：
     - 暖象牙冷压棉纸表面（叠加极轻 `cotton-paper-base.png` 纤维纹）+ **左侧真实手撕棉纸边缘与暖胡桃投影**；
     - 头部为赤陶编号 `03 / NOTES` + 斜体衬线标题 + 简洁中文副标题 + 右上角极细欧式建筑线稿速写 + 撕纸感 `关闭 · Esc`；
     - 列表彻底移除白色现代圆角卡片：用极细炭墨手绘分隔线区隔，分类标改为轻倾细炭墨/赤陶框印章小标，日期斜体，「我想回答」改为左竖线暖砂岩批注块配右箭头 `→`，右下角点缀淡雅手绘橄榄枝；
     - 替换丑陋原生粗灰滚动条为 **3px 细暖胡桃木自定义滚动条**。
8. **UX-8 · 全屏阅读器 (`#readerOverlay`) 建筑季刊化重设计**：
   - 严格对标 `docs/design-v32/reference/04-ui-editorial/reader-target-reference.png`：
     - 浮于虚化实景之上的摊开棉纸双页装帧（细腻棉纸外缘 + 左右页间柔和书脊折痕投影）；
     - 顶栏保留 `≡ 目录`、面包屑、淡赤陶页码胶囊、`切换侧边视角`、`关闭 · Esc`（统一细炭墨线框胶囊风）；
     - 左栏稍暖羊皮纸目录（配小羽毛笔图标，激活项用赤陶左竖线与柔和暖纸高光）；
     - 右栏宽裕书页留白，**文章封面改为完整无裁切展示（修复旧版 `object-fit: cover` 切字问题）并用两角半透明米色纸胶带固定**，灰钴蓝细框印章标签 + 斜体日期阅读时长 + 舒适深炭墨正文 + 淡暖荧光笔底色小标题 + 淡雅建筑线稿点缀 + 底部赤陶 `← 上一篇 / 下一篇 →` + 3px 细自定义滚条；
     - 100% 保留既有 `nihao` 富文本渲染、图片灯箱与进出双向 Shared Element 过渡，同步更新资源防缓存参数为 `?v=32`。

---

## 4. 独立美术验收制度与全量回归闸门（Phase 7）

1. **三图对照与多视角美术审片（不得以控制台 0 报错代替美术验收）**：
   - 对南端大门、`03 / NOTES`、`02 / WRITING` 分别输出「① 目标参考图 / ② Blender Cycles 离线渲染 / ③ 浏览器实机截图」同视角对照，外加近景（木纹/古铜/树干叶片/展台石缝/灯带）、斜侧、推门动态、长廊新门外展与 Explore 自由探索实拍；
   - 必须逐张肉眼审片并按 `Spatial-Experience-3.2-Handoff.md` 11.2 节给出真实人工美术评分（目标 ≥ 90/100）；出现金属发白、近景纸片树、穿模、烘焙黑缝、人物白框回归、抽屉/阅读器残留粗灰滚动条或切图、关键交互退化一律打回返工。
2. **跨浏览器自动化回归（`scripts/qa_v32_full.py`）**：
   - 覆盖 Chrome `1920×1080` / `1440×900` / `1280×800` + Edge `1440×900`；
   - 硬断言：`Console Error = 0`、`Runtime Exception = 0`、`404 = 0`、稳态目标 `60 FPS`（记录冷/热启动、帧时间、draw calls、总资产体积）；
   - 专项断言：前铰链外展门角度（`32°–38°`）与走过回关（`0°`）、点击门停驻二次决策与取消回廊、入室关门零穿模、长廊连过 `Writing/Notes/About` 零晃动、Explore `WASD` 轻提示、房内 `↕ 滚轮切换` 轻提示与用后收起、南门底部轻提示、新抽屉与阅读器零裁图/零原生粗滚条、人物 Canvas 四角非白框、`Spaces` 互补撕痕裂缝地图、灯箱 / `nihao` / 双向 Shared Element / `prefers-reduced-motion`；
   - 录制 H.264 完整交互录屏 `qa/v32/rizet-spatial-3.2-walkthrough.mp4`。
3. **最终交付**：
   - `docs/design-v32/ASSETS-LICENSE-3.2.md`（外部 CC0 材质/模型来源授权表）、`docs/design-v32/QA-REPORT-3.2.md`（含三图对照与真实美术评分）、`docs/design-v32/RELEASE-NOTES-3.2.md`；
   - 在 `feat/spatial-experience-3.2` 完成单次清晰本地原子提交并回报变更文件、性能与美术验收结论、Git 状态与提交号（**严禁推送远端、严禁合并 `master`**）。
