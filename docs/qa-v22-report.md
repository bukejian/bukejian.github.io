# rizet ngan. — Spatial Experience 2.2 最终 QA 验收与 2.1 回归报告

- **项目路径**：`E:\个人网站\rizet-house`
- **本地预览**：`http://127.0.0.1:8770/`
- **交付分支**：`feat/spatial-experience-2.2`（严格基于 2.1 完成提交 `225dfcb` 演进；未改动 `master` `ab8d70a`、`feat/spatial-experience-2.1` `225dfcb` 与只读对照项目 `E:\个人网站\rizet-h6-c2` `2b7d514`）
- **真机环境**：Headless Chrome + D3D11 WebGL + FFmpeg H.264 录屏

---

## 一、Git 分阶段提交清单

| 阶段 | 提交摘要 | 关键交付 |
| --- | --- | --- |
| Phase 0 | `862933d` | 四大参考项目源码研究映射表、现有资产审计与分阶段方案（`docs/phase0-audit-and-plan.md`、`direction-approved.md`） |
| Phase 1 | `70cacd2` | 建筑编辑式首页构图（左 29% 品牌叙事 / 右 71% 建筑全景）、五条 1px 建筑制图长引线、自托管 `Instrument Sans Variable`、七色体系与 Guided/Explore 切换 |
| Phase 2 | `ceafebb` | 统一 8 态相机状态机、六节点暖润单容器灵动岛、Guided 鼠标自由观察/滚轮回正缓存与房间穿门回廊、Explore 第三人称漫游（`explore.js`、WASD 阻尼、滚轮三维缩放、Lab Auto Mount、Work Wall Lift） |
| Phase 3 | `c1e4945` | 五房间每室 3 精选热点（共 15 热点）、200ms 稳定 Hover Preview、五类差异化 Object Detail 展陈层、六类解耦内容模型（11 维案例/6 维实验/7 维拆解/6 维测评/独立长文文件/6 维 About）、页内大尺寸独立 iframe Demo、URL Hash 直达与 Esc 4 层退出栈 |
| Phase 4 | 本次提交 | 三档性能分级渲染（`HIGH/MEDIUM/LOW`）、`renderer.compile` 房间 Shader 预热、无障碍与 WebGL 兜底增强、四视口精修（含 `820×1180` 平板竖屏）与 2.1 全量回归闭环 |

---

## 二、2.2 核心体验与性能指标（真机实测）

| 验收维度 | 实测结果 | 证据来源 |
| --- | --- | --- |
| 首屏启动与房间预热 | `perfTier=HIGH` · 总加载 `1149 ms` · GPU 房间 Shader 预热 `229 ms` | `qa/v22-phase4/qa_phase4_report.json` |
| 字体与品牌红线 | `Instrument Serif` + `Instrument Sans` + `Noto Sans SC` 全部真机 `loaded`；`Mini` 出现次数 `0`；内部概念词对外露出 `0` | `qa/v22-phase4/qa_phase4_report.json` |
| 四视口排版与防重叠 | `1440×900` / `1280×800`：`textOverlaps=0, heroOverlaps=0, lineCrossings=0`；`820×1180` / `390×844`：快捷栏与建筑全景 `overflow=False` | `qa/v22-phase4/01~07.png` |
| 五房间 15 精选热点 | Lab / Work / Garden / Notes / About 每室 3 热点，15/15 均 `active` 且 `projected` 在默认取景框内 | `qa/v22-phase3/qa_phase3_report.json` |
| Hover Preview 与视角还原 | 50ms 内不瞬闪、200ms 延迟稳定呈现；点击聚焦 `ObjectFocus` → 阅读器 `ContentReader` → 两次 `Esc` 逐级退回原视角误差 `0.0000` | `qa/v22-phase3/06~08.png` |
| 独立长文与页内 iframe Demo | `assets/articles/*.js` 动态按需加载；3 个 `demos/*/index.html?embed=1` 页内交互正常且 3D 滚轮/键盘零穿透；`#article/...` 与 `#demo/...` Hash 直达生效 | `qa/v22-phase3/10~14.png` |
| 无障碍与控制台健康度 | 无 `aria-label` 空按钮数 `0`；全流程 Console / Runtime 报错数 `0` | `qa/v22-phase3` & `qa/v22-phase4` |

---

## 三、2.1 功能全量回归清单

| 编号 | 2.1 原有核心功能 | 回归状态 | 实测说明 |
| --- | --- | --- | --- |
| R1 | 建筑模型与五房间（Lab / Work / Garden / Notes / About） | ✅ 通过 | Blender 5.2 Cycles 烘焙资产、独立屋顶、全景台座无 Z-fighting、About 展板正向 |
| R2 | 无限长廊与 3 段动态池无缝循环 | ✅ 通过 | 滚轮平稳推进，深入后上滚无限向后循环不误退全景，入口段上滚可回全景 |
| R3 | 实体门接近自动 82° 展开与离去收回 | ✅ 通过 | 实测接近 Lab 门自动展开至 `82°`，点击门扇穿门进房，退出平稳还原 |
| R4 | Explore 第三人称角色、碰撞盒与滚轮三维缩放 | ✅ 通过 | 帧率无关 WASD 加减速、鼠标独立观察、滚轮臂长缩放且 FOV 恒定 `54°` |
| R5 | Lab 工作台 Auto Mount（跃桌 / 落桌） | ✅ 通过 | 实测 `surface: floor -> desk -> floor` 平滑切换并带上下文提示 |
| R6 | Work 墙面展框 Wall Lift（Actape / Snug 近赏） | ✅ 通过 | 实测 `wallLift: actape -> null` 侧立悬升近赏不遮画框中央 |
| R7 | 房间展品聚焦、独立阅读器与本地可交互 Demo | ✅ 通过 | 既支持页内大尺寸独立 iframe Demo，也保留阅读器内联快测与新窗口独立打开 |
| R8 | Actape、Snug 与真实背景/原始外链保留 | ✅ 通过 | 完整保留省广集团、广东新华集团、希扬集团真实实践背景及 `github.com/rizetngan`、`Actape`、`snug-for-windows` 外链，未编造任何虚假数据 |
| R9 | 键盘交互（`F` 切模式、`Esc` 逐层退出、`WASD`） | ✅ 通过 | 实测 `F` 双向切换 `Guided / Explore`、`Esc` 4 层退出栈零冲突 |

---

## 四、可视化交付物索引（截图套件 & MP4 录屏）

### 1. 真实桌面交互录屏（H.264 MP4）
- **Guided 空间导览操作**：`qa/v22-phase2/guided-interaction.mp4`
- **Explore 自由探索操作（含 Auto Mount / Wall Lift）**：`qa/v22-phase2/explore-interaction.mp4`
- **内容阅读、展品聚焦与页内 iframe Demo 体验**：`qa/v22-phase3/content-demo-experience.mp4`

### 2. 全场景多视口截图套件
- **Phase 1 首页构图与五建筑引线**：`qa/v22-phase1/`
- **Phase 2 双模式与六节点灵动岛**：`qa/v22-phase2/01~06.png`
- **Phase 3 五房间、Hover Preview、Object Detail、阅读器与 iframe Demo**：`qa/v22-phase3/01~14.png`
- **Phase 4 四视口全量精修（`1440×900` / `1280×800` / `820×1180` / `390×844`）**：`qa/v22-phase4/01~08.png`

---

## 五、诚实披露与已知边界

1. **参考站网络访问说明**：Phase 0 调研期间，`jesse-zhou.com` 在本机网络环境出现 `ERR_CONNECTION_CLOSED`，已通过其完整开源 GitHub 仓库（`enderh3art/Ramen-Shop`，遵守 `UNLICENSED` 仅学习思路不复制代码/素材）完成架构与镜头交互机制研究；其余参考站（ITom、Lusion、MelodyZ）均完成真机访问与源码精读。
2. **中文字体策略**：英文 `Instrument Serif` 与 `Instrument Sans Variable` 已全量自托管至 `assets/fonts/` 实现断网可用；中文 `Noto Sans SC` 保留 Google Fonts 加载并配齐系统原生高质量黑体降级栈（`PingFang SC / Hiragino Sans GB / Microsoft YaHei`），未将数十 MB 全字集 CJK 字体打入静态仓库以保证首屏加载速度。
3. **无真实后端的数据诚实声明**：项目案例与联系信息严格基于现有真实公开信息（Actape、Snug、真实机构经历与 GitHub 仓库），所有尚未对外公开的大规模商业营收/用户数均诚实表述为当前自用/试点阶段，无任何编造数字。
