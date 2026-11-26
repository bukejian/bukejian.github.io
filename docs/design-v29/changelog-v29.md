# Rizet Ngan · Spatial Experience 2.9 升级变更日志

- **开发分支**：`feat/spatial-experience-2.9`（起点：`feat/spatial-experience-2.8` 基线 `83abebf`）
- **升级目标**：围绕进屋推门动线、4 室零重复信息架构、苏黎世美术馆（Kunsthaus Zürich）建筑铭牌美学与 Léo Parpeix 同源 3D 哑光角色风，将整个网站升级为建筑空间一体化的高品味 AI 产品经理个人品牌创作空间。

---

## 一、四大核心升级与联动改造

### 1. 推门进屋 + 6 米纯净迎宾玄关 + 纯无限循环长廊
- **南端双开胡桃木拱门**：在南端入口（`z = -0.72`）新增实体可开合双扇胡桃木拱门（`scenes/entrance/entrance_doors.glb`，含独立枢轴 `DoorPivot_L` / `DoorPivot_R`）。从建筑全景沙盘点击「进入长廊」或向下滚动时，镜头飞抵门外、双扇拱门平滑向内推开 `78°` 后穿门步入玄关。
- **6 米纯净石灰岩玄关**：封闭原 `z = -4` 西侧门洞，形成 `z = -1 ~ -7` 无侧门干扰的纯净迎宾玄关；走过玄关 8 米后抵达首扇门 `01 / LAB & WORKS · 造物工坊`（`z = -10.0`），彻底杜绝首扇门被忽略的问题。
- **锁入双向无限循环长廊**：步入长廊后，上下滚轮均在 30 米四室长廊内平滑无限循环，取消向上滚轮倒退弹出 Overview；顶栏左上角增设 `Overview 沙盘` 按钮，随时一键返回建筑全景。

### 2. 房间裁剪与四维零重复架构（对齐 `nihao` 逻辑）
5 室精简为 **4 室 · 22 项独立内容 · 跨室重复数 = 0**：
- **`01 / LAB & WORKS · 造物工坊`（12m 双开间旗舰室，唯一门 `z = -10.0`，6 项）**：打通原 Work 与 Lab 之间的隔墙，改建为宽 `3.1m` 深胡桃木包边现代主义圆拱过道。北半区保留暖洞石×烟熏胡桃木主力产品档案墙（Actape / Snug for Windows / AI 工作流交付框架）与过程档案桌，南半区保留黄金斜阳胡桃木实验大桌、钢窗橄榄树与 3 项在线可玩交互原型（锚点式 AI 阅读、自然表达练习镜、人机交互边界沙盒）。支持 5 视点穿拱导览与「全部 / 主力产品 / 交互实验」筛选。
- **`02 / WRITING · 思考庭院`（东侧干式雕塑庭院 `z = -16.0`，9 项）**：撤除原重复产品海报，北主展墙与东翼双展碑全面升级为 3 篇原创深度长文展碑（《从对话框到工作台》《Agent 时代的信任设计》《Vibe Coding 下产品经理新工作流》），保留 6 张「正在思考」命题卡与 1.35m 干景通道净空。支持「全部 / 深度文章 / 正在思考」筛选。
- **`03 / NOTES · 产品拆解`（西侧灰绿藏书室 `z = -22.0`，6 项）**：100% 专职外部标杆 AI 产品拆解与体验测评，书架 6 本封面朝外独立杂志对应 Readwise / Granola / Cursor / 腾讯 ima / NotebookLM / Perplexity，支持「全部 / 拆解 / 测评」筛选。
- **`04 / ABOUT · 关于我`（西侧陶土红展厅 `z = -28.0`，1 项档案 / 4 展面）**：中央主画幅更换为同源 3D 哑光主理人肖像，完整保留成长时间轴、核心能力与联系信函。

### 3. Kunsthaus Zürich 风格左墙三维立体古铜铭牌
- 彻底删除 2.8 半空发光白描边 2D Canvas 悬浮字标及底部滚轮教学语。
- 在玄关左侧石灰岩实墙直接镶嵌三维挤出无边框立体金属字（`scenes/entrance/wall_signage.glb`）：深烟熏胡桃青铜衬线 `Rizet Ngan` + 拉丝香槟古铜宽字距 `AI PRODUCT MANAGER` + 极细古铜分割线 + 暖灰青铜石 `AI 产品实践 · 产品判断 · 原型实验`，真实接收场景太阳光与天光反射。

### 4. Léo Parpeix 同源温润哑光 3D 主理人角色与 About 肖像统一
- 用 Blender 5.2 精雕构建无黑线、温润哑光雕塑质感的 3D 主理人模型（`scenes/entrance/host-3d.glb`），保留真实个人识别特征（四六分微卷短发、不戴眼镜、暖炭黑呢大衣、米白针织内搭、沉稳灰钴蓝流苏长围巾），通过 `HostTorso / HostHead / HostArmR_Shoulder / HostArmR_Elbow` 节点在 Three.js 中驱动实时呼吸、注视、友好挥手迎客及访客靠近时的优雅侧身礼让动画。
- 同源 3D 角色 Cycles 离线渲染胸像直接装裱至 `04 / ABOUT` 中央主画幅（`assets/rooms-v29/about-3d-portrait-hero.png`），实现全站人物视觉画风 100% 统一。

---

## 二、工程资产保护与轻量化成果

- **零覆写历史母版**：所有 2.9 场景均独立保存为 `*-v29-master.blend`（`corridor-v29-master.blend`、`host-3d-v29-master.blend`、`lab-v29-master.blend`、`courtyard-v29-master.blend`、`notes-v29-master.blend`、`about-v29-master.blend`），历史 `v24/v25/v27/v28` 母版及历史分支均零改动。
- **GLB 分级瘦身**：经 `scripts/optimize_v29_assets.py` 优化，12 个核心 GLB 总体积由 `35.8 MB` 压减至 `10.4 MB`（净省 **25.4 MB / -70.9%**），同时全量保留展板与杂志封面原始清晰度。
- **4 空间局部三维剖面更新**：同步刷新 `assets/spaces/cutaway-{lab,courtyard,notes,about}.png` 与 `spaces-map.js` 四室（含 12m 双开间圆拱）建筑平面图。
