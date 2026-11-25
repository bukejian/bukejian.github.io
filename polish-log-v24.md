# Rizet Ngan — Spatial Experience 2.4 · 完整美术与真机打磨记录

本日志严格记录 2.4 从 Phase 1 到 Phase 8 的每一轮真实发现、问题根因、修复动作与复测闭环（严禁虚构打磨项）。

---

## Round 1 · Phase 1 高保真视觉校准与裁边/拼字清理
- **发现问题**：图像生成产出的首版 `H03-garden-eyelevel.png` 与 `A3-about-personal-room.png` 存在局部英文提示词漏印、边缘轻微文字贴边。
- **修复动作**：通过精准采样暖石与陶土红纸底色进行局部擦除与规范中英文排印精修，形成最终无瑕疵定稿图 `docs/design-v24/H03-garden-eyelevel.png`、`S3-lab-firstview.png`、`A3-about-personal-room.png`。
- **复验结果**：肉眼逐图审验，零拼写错误、零画面破绽、与真实建筑几何 100% 对齐。

## Round 2 · Garden 平面海报中文标点避头点修正
- **发现问题**：审阅首批生成的 15 张 Garden 矢量海报时，发现 `poster-thought-01.png` 标题换行处右双引号 `”` 出现在行首，不符合中文出版物排印规范。
- **修复动作**：在 `scripts/generate_v24_posters.py` 的 `wrap_svg_lines()` 中增加中文避头点标点集 `no_head = set("”，。？！、：；）]】》")`，重新生成全部 15 张海报与 SVG 源文件。
- **复验结果**：全部 15 张海报换行均衡、零孤标点、产品截图清晰无锯齿。

## Round 3 · Garden 主展场三轮物理空间与构图迭代（`build_v24_garden.py`）
- **问题 3.1（通道遮挡）**：2.3 原场景中 `OliveTree_303 (x=4.15, y=16.4)` 与 `GardenHeroUrnA` 直接堵死 Garden 入口与视线中心。
  - **修复**：在 `build_corridor_and_doors.py` 将 303 号树移至北展墙外侧 `y=20.15`，移除入口阻挡物，保留高空枝叶树影并彻底清空可行走石材露台（`>=1.35m` 通道宽度）。同时移除 `build_v24_garden.py` 中的重复平移偏移量防双倍错位。
- **问题 3.2（北展墙背阳偏暗）**：首轮离线烘焙 `NorthExWall` 仅受间接光，平均亮度偏低（`luma=72.8`），与 H03 通透温暖气质有落差。
  - **修复**：在北展墙前方增设柔和暖白环境漫反射面光（`GardenWarmBounce`, `energy=42`），将 `architecture` 烘焙亮度提升至温润通透的 `luma=84.8`。
- **问题 3.3（`Snug` 海报斜角微挡 `Actape` 左缘）**：第 2 轮把 `Snug` 置于东侧偏斜 32° 时，在 `CAM_H03_MAIN` 视角下左缘略微侵入北展墙 `Actape` 左边框。
  - **修复**：通过三维视线投影反算，将 `Exhibit__snug` 贴挂于北拱柱南向柱面（`bx=2.24, by=17.80, yaw=0.10`），`Exhibit__actape` 居中 `bx=3.20`；水池西沿双轻型木框内收至 `bx=4.20`，中间保留 `1.20m` 纯净镜面水景取景窗。
- **复验结果**：`courtyard-v24-offline.png` 与 `gate2-h03-threeway-compare.png` 中 `Snug`、`Actape`、`thought-01..03` 零遮挡、呼吸留白舒展。

## Round 4 · 质量关卡 2 真机审片揪出 4 处细节瑕疵并一轮清除
- **瑕疵 4.1（北展墙脚下穿模薰衣草）**：WebGL 实机截图中发现旧长廊 `foliage.glb` 里 `(3.40, 18.8)` 的薰衣草直接穿过北展墙前方地砖。
  - **修复**：将该薰衣草簇移至北展墙外侧 `(3.35, 20.4)` 并重新导出 `corridor/foliage.glb`。
- **瑕疵 4.2（H01 全景远景亭廊红顶过艳）**：将原 2.3 三个素白粗糙块改为圆拱花园亭廊后，俯视下红色屋顶块视觉略抢主体。
  - **修复**：将 `DistantPavilionRoof` 材质收敛为暖白石材薄檐 + 烟熏胡桃木凉架梁，前排保留赤陶红矮墙，整体全景立面克制高级。
- **瑕疵 4.3（Guided 长廊模式左上角品牌字反差不足）**：当门扇打开在画面左侧形成浅色背景时，白色无底品牌字可读性下降。
  - **修复**：在 `style.css` 中将暖象牙磨砂轻胶囊背板同步应用至 `body[data-mode="guided"] .brand`。
- **瑕疵 4.4（D1 侧边阅读模式下封面挤压标题成竖列）**：在 560px 宽的 D1 侧边面板中，若目录栏展开且封面采用两列 Grid，右侧中文标题会被挤压至每行 1–2 字。
  - **修复**：在 `app.js` 切入 D1 时自动折叠目录栏（随时可点左上角“目录”展开），并在 `style.css` 将 `.reader-overlay[data-layout="d1"] .article-d2-hero` 改为单列上下排布，阅读舒展度显著提升。

## Round 5 · 四室原创图版排印审片与 Three.js r128 贴图兼容性拦截
- **瑕疵 5.1（`about-brand-plate.png` 底部色块与品牌标语轻碰）**：肉眼审阅首批四室图版发现 7 个色块右边缘与 `THE ILLUSTRATED DESIGN HOUSE` 轻微重叠。
  - **修复**：将色块宽度由 `76px` 精调为 `54px`，留出充裕空白并重生成。
- **瑕疵 5.2（`mag-essay-chat-to-workbench.png` 封面孤字换行）**：标题末字“台”单独落入第二行。
  - **修复**：手动优化为均衡双行排印“从“对话框” / 到“工作台””，封面构成立刻平衡。
- **技术防坑 5.3（Three.js r128 WebP 扩展拦截）**：导出 `lab/direct.glb` 前拦截了会导致 r128 `GLTFLoader` 黑图的 `EXT_texture_webp` 选项，保持标准 `AUTO`（JPEG/PNG）格式，同时将 `lab/direct.glb` 体积从 8.5 MB 优化至 6.6 MB。

## Round 6 · 四大室内空间逐室 Blender vs WebGL 同机位验收闭环
- **S3 Lab**：验证桌面双屏（引导阅读原型 + 表达练习镜）与后墙大型边界沙盒图版实体绑定与斜阳窗影还原度，Blender vs WebGL 高度一致，零多余旧海报叠加。
- **R3 Notes**：彻底替换 2.3 冷蓝灰墙与密排方块书脊，重构为植物灰绿矿物质灰泥 + 烟熏胡桃木展架 + 6 本 12° 仰角封面朝外独立杂志与古铜细书托，补齐 `note-cursor-workflow` 3D 实体入口。
- **A3 About**：彻底替换 2.3 粗糙方块球头半身像与沉重实木箱，重构为陶土红矿物质主墙三段编辑挂板 + 细腿古铜脚套镂空胡桃木边柜 + 现代主义有机双环石雕 + 古铜联系信纸托盘。
- **Work（方案 A）**：升级为产品制作过程与项目档案室（三联项目减法过程展板 + 中央低矮石墩过程长桌），与 Garden 主展场形成互补且共享唯一 Canonical 正文。
- **Spaces 剖面图同步**：重新运行 `scripts/render_cutaways.py` 更新全部 5 张无屋顶局部三维剖面图并更新 `spaces-map.js` 2D 建筑平面家具符号。
