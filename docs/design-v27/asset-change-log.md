# Rizet Ngan · Spatial Experience 2.7 资产与代码变更清单

> **工作分支**：`feat/spatial-experience-2.7`  
> **基线提交**：`9cbed8f`  
> **保护原则**：不覆盖 `master` 与历史分支、不覆盖 v24/v25 历史 `.blend` 母版、不改动五扇实体门 GLB 与 Lab/Work/Notes/About 四室既有烘焙资产。

---

## 一、核心前端代码修改

| 文件路径 | 变更类别 | 主要内容 |
| --- | --- | --- |
| `app.js` | 修改 | 升级 Explore Pointer Lock / 左键拖动 360° 衔接；实现五态房门状态机与 `computeHomographyMatrix3d()` 贴门单层透视预览；解除 Garden Guided 180° 限幅并更新 4 策展视点；修复 `releaseInspectionCamera` / `resize` 位置同步；精简 L2 `#objectTag`；重构五房间零重复差异化 `openRoomDrawer()`；补齐 `playReverseSharedElementTransition()` 反向 FLIP；新增 Editorial Brand Portrait 入口个人品牌立牌与新版 9 帧欢迎人物状态机 |
| `explore.js` | 修改 | 移除无按键自由漂移，统一 360° 连续水平旋转与 `preserveAngles`；同步更新 Garden 2.7 碰撞盒（新增 `garden-stele-snug`、`garden-stele-workflow`，更新 `garden-north-wall`、`garden-archive-table`、`garden-boulder-south`） |
| `index.html` | 修改 | 升级 `#doorPreview` 贴门预览 DOM、去除 `#exploreGate` 视角选择按钮、新增 `#courtyardGuideNav` 4 视点导航、更新 `#objectTag` L2 默认文案 |
| `style.css` | 修改 | 新增 `.door-preview.is-door-mapped` 透视贴门样式、`.courtyard-guide-nav` 样式、五房间差异化 `Room Drawer` 编辑排版样式、L2 轻识别截断样式、以及 `<=780px` 手机端 `.room-bar` 次行防挤压适配 |

---

## 二、3D 场景与 Blender 构建资产

| 文件路径 | 变更类别 | 说明与体积 |
| --- | --- | --- |
| `scripts/build_corridor_and_doors.py` | 修改 | 仅 `--corridor-only` 重烘：下沉接地悬空 `GardenBoulder_2`、缩小外移 `GardenBoulder_1`、`DryRock_NorthA` 外移为 `Archive` 桌留白、中区石块与低矮植栽退居边缘 |
| `scripts/build_v24_garden.py` | 修改 | 新增原生美术馆装裱系统 `add_museum_framed_exhibit()`；`Actape` 扩幅独享北主展墙；东翼新建 `Snug` 与 `AI Workflow` 独立暖石展碑；北展架改为 1.18m 低矮双位斜向阅读台；南展架中位内嵌 `thought-05` 22° 仰角阅读台；`Archive` 桌北移；独立保存 2.7 母版与 4 张离线图 |
| `scenes/courtyard/courtyard-v27-master.blend` | **新增** | Garden 2.7 独立母版文件（完整保留 v24/v25 历史母版零覆盖） |
| `scenes/courtyard/{architecture,furniture,direct}.glb` & `*.jpg` & `manifest.json` | 重新烘焙 | Garden 2.7 烘焙 GLB（`direct.glb` 1942 KB，9 件独立 `Exhibit__*` 保留）与 2048px Cycles 贴图 |
| `scenes/courtyard/courtyard-v27-offline-{H03-main,H03-south,oblique,archive}.png` | **新增** | 4 张 Garden 2.7 Cycles OptiX 离线验收对照图 |
| `scenes/corridor/{props,foliage,roof}.glb` & `*.jpg` & `corridor-master.blend` | 重新烘焙 | 配合庭院干景边缘石块与植栽退让同步更新长廊环境（严格 `--corridor-only` 未重跑五扇门） |

---

## 三、个人品牌人物资产与验收脚本

| 文件路径 | 变更类别 | 说明 |
| --- | --- | --- |
| `assets/avatar/host-welcome-sheet.png` | 替换升级 | 1536×1536 透明 PNG（811 KB），3×3 共 9 帧欧漫 Ligne Claire 建筑插画风原创欢迎人物动作序列（基于三视角设定母版高精度去背与关节分层合成，统一鞋底对齐 `y=486/512`） |
| `scripts/build_v27_avatar_from_threeview.py` | **新增** | 三视角母版 BFS 泛洪去背、参考线净化、最大连通域提取与肘关节无损分层 3×3 动作图生成脚本 |
| `scripts/qa_v27_full.py` | **新增** | 2.7 全量自动化 QA 验收、四视口截图与 H.264 MP4 端到端录屏脚本 |
| `qa/v27/` | **新增** | 含 `avatar-three-view-check.png`、`avatar-spritesheet-check.png`、33 张全量及四视口截图、`rizet-spatial-2.7-walkthrough.mp4`、`qa-v27-summary.json` |
| `docs/design-v27/spatial-experience-2.7-implementation.md`、`docs/qa-v27-report.md`、`docs/design-v27/asset-change-log.md` | **新增** | 2.7 三份正式交付技术文档 |

---

## 四、受保护零改动资产确认

- `scenes/doors/door_{lab,work,courtyard,notes,about}.glb`：**零改动**
- `scenes/{lab,work,notes,about}/*`：**零改动**
- `scenes/courtyard/courtyard-v24-master.blend` & `courtyard-v25-master.blend`：**零改动**
- `qa/v26/` & `docs/qa-v26-report.md` & `docs/design-v25/`：**零改动**
- `qa/v27/garden-sample-a.*`：**保持原样未覆盖**（仅评估并吸收其美术馆画框语言进 Blender 原生烘焙）
