# Rizet Ngan — Spatial Experience 2.4 · 完整质量验收与回归报告

**验收日期**：2026-11-25  
**开发分支与独立 Worktree**：`feat/spatial-experience-2.4`（`E:\个人网站\rizet-house-v24`）  
**独立预览地址**：`http://127.0.0.1:8774/`（2.3 只读对照基准保持运行于 `http://127.0.0.1:8770/`）  
**测试环境（如实记录）**：Windows 11 / NVIDIA GeForce RTX 3050（ANGLE Direct3D11）/ HeadlessChrome 158.0 / DPR=1 / 画质档 `HIGH`

---

## 一、三道质量关卡验收结论

| 质量关卡 | 状态 | 核心实证文件 |
| --- | --- | --- |
| **质量关卡 1（Phase 1 高保真与专项规范）** | ✅ 通过 | `docs/design-v24/H03-garden-eyelevel.png`、`S3-lab-firstview.png`、`A3-about-personal-room.png`、`spec-*.png`、`docs/art-direction-v24.md` |
| **质量关卡 2（Phase 2 Garden 垂直切片）** | ✅ 通过 | `qa/v24/gate2-h03-threeway-compare.png`（H03 参考 vs Blender Cycles vs WebGL 同机位三图对照）、`qa/v24/gate2-report.json` |
| **质量关卡 3（Phase 9 全量回归、性能与录屏）** | ✅ 通过（0 错误） | `qa/v24/qa-v24-full-report.json`、`qa/v24/videos/01..04-*.mp4`、`qa/v24/compare-v23-vs-v24-master-sheet.png` |

---

## 二、2.4 测试矩阵 A–F 实测结果

### 矩阵 A · 双模式无缝切换与取消桌面拖拽（P0）
- **A1 Overview 按 WASD 自动平滑进 Explore 且首键生效**：✅ 通过（模式切换为 `explore`，首键即产生向前行走位移，无吞键）。
- **A2 Guided Corridor 按 WASD 原位切入 Explore**：✅ 通过（无瞬移跳点，首键位移实测 `dz = 1.539 m`）。
- **A3 Guided Room 按 WASD 原位切入 Explore**：✅ 通过（Garden 房间内按 `D` 原位切入 Explore，滚轮平滑回切 `room/courtyard`）。
- **A4 / A5 Explore 滚轮就近平滑切回 Guided**：✅ 通过（位置连续误差 `0.009 m`，绝不回跳首页或起点，首次滚轮不连跳）。
- **A6 循环边界 `z ≈ -31 / -1` 双向无缝切换**：✅ 通过（跨周期段实测切换连续误差 `0.015 m`，无错段跳变）。
- **A8 取消桌面按住拖动视角**：✅ 通过（桌面端移除所有左键按住拖转视角逻辑，按压拖动角偏移 `0.0`；Overview/Guided 改为鼠标自由移动柔和有限环绕，悬停展品与 UI 时自动冻结防点偏；Explore 支持 Pointer Lock 360° 与未锁定安全降级不死锁）。
- **A9 / A10 Esc 优先级与输入隔离**：✅ 通过（阅读器打开期间按 `W/A/S/D` 严格屏蔽背景移动；Esc 主动解锁后不强制自动重捕）。

### 矩阵 B · L3 长廊与五房间进出
- 长廊实体门悬停显色微动、Guided 两步入室（门预览卡 → 正式穿门进入）、退出原位恢复：✅ 全部通过。
- Explore 步行接近自动开门与动态碰撞放行：✅ 通过。
- Spaces 建筑平面图（双向联动 + 5 张 2.4 最新无屋顶局部三维剖面 + Entrance/Corridor 直达）与底部六段灵动岛：✅ 通过（实拍存证 `qa/v24/qa-spaces-map-notes-cutaway.png`）。

### 矩阵 C · 统一物件交互与 3D→DOM 共享过渡
- 6 类物件（海报 / 悬挂微曲纸页 / 独立杂志 / 实验屏幕 / 古铜联系铭牌 / 实体门）默认可读（`uReveal=0.64`）+ 悬停 80ms 内平滑唤醒全彩与局部古铜暖边高光（`#AC8B5C`，无全屏 Bloom）+ 物理反馈 + Three.js 世界投影 FLIP 共享封面过渡：✅ 通过（实录存证 `qa/v24/videos/03-object-interaction.mp4`）。
- 全站 25 个 2.4 实体展品 ID（含 Garden 9 展品、Notes 6 独立杂志、About 4 展品、Lab 3 实验、Work 3 过程档案展板）**100% 加载注册，缺失 0**。

### 矩阵 D & F · Garden 9 展品、Work 方案 A 与全站 19 项内容保护
- **全部 19 项唯一 Content ID 零缺失、零虚构增加**：
  - Lab（3）：`guided-reading`、`expression-mirror`、`workflow-sandbox`
  - Work（3，方案 A 过程档案室，与 Garden 共享唯一 Canonical 正文）：`actape`、`snug`、`ai-workflow-delivery`
  - Garden 主展场（9 连续策展集合）：上述 3 项产品 + `thought-01` ~ `thought-06`
  - Notes（6 本封面朝外独立杂志全覆盖，补齐 `note-cursor-workflow` 3D 实体入口）：`essay-chat-to-workbench`、`essay-agent-trust`、`note-readwise-breakdown`、`note-granola-review`、`note-cursor-workflow`、`research-vibe-coding`
  - About（1）：`about-me`（对应 4 件实体交互展品：`about-archive`、`about-timeline`、`about-craft`、`about-contact`）
- **3 个独立 HTML Demo**：HTTP 200 且页内大尺寸 iframe 体验与关闭恢复正常。
- **3 篇独立长文 JS 文件**：按需加载成功且正文完整。
- **旧 URL 路由兼容**：`#room/work`、`#content/thought-02`、`#about` 实测全部直达无错。

### 矩阵 E · 统一阅读系统（D1/D3/D2）与连续浏览
- 任意入口（首篇/中篇/末篇）直开阅读器；短思考与联系铭牌默认 D1 侧边视角（自动折起目录保留空间），长文与项目默认 D3 专注编辑布局。
- 顶部配备可收起当前集合目录、集合进度计数（如 `1 / 9`）、D1/D3 一键切换；底部配备显示相邻真实标题的上一篇/下一篇按钮，首尾置灰停止绝不循环。
- Garden 连续翻阅 9 项全程无空间动画重播、无 WebGL 重建；首次空间快照绝不被连续切篇覆盖，显式关闭恢复初始位置误差 `0.0000 m`！
- 实录存证：`qa/v24/videos/04-continuous-reading-restore.mp4`。

---

## 三、原 2.3 版本 40 项核心功能回归摘要（交付物 19）

| 回归分组 | 检查项数 | 实测结果 | 备注 |
| --- | --- | --- | --- |
| Overview 全景模型、建筑轮廓、5 标注无重叠/无交叉、Hero 入口 | 6 / 6 | ✅ 全部通过 | `textOverlaps=0, heroOverlaps=0, lineCrossings=0` |
| 30m 周期无限长廊（3 段循环池 + 4 段远景）、5 房间顺序与镜面水池 | 6 / 6 | ✅ 全部通过 | 保留原建筑结构，未采用已撤回中央庭院方案 |
| 实体门系统（Lab/Work/Garden/Notes/About 五彩门、悬停/预览/穿门/自动开门） | 6 / 6 | ✅ 全部通过 | 含 Explore 动态门碰撞放行 |
| 第一人称 Explore 物理移动、跳跃、碰撞墙体与防穿模、移动端触控垫 | 5 / 5 | ✅ 全部通过 | 同步 Garden 新展墙/轻型展架碰撞且留足通道 |
| Spaces 建筑平面图（双向联动 + 局部 3D 剖面 + Entrance/Corridor 直达）与底部灵动岛 | 5 / 5 | ✅ 全部通过 | 5 张剖面图已全部同步重拍至 2.4 实景 |
| 内容数据单一数据源、19 项唯一内容 ID、3 独立 Demo、3 篇长文、URL Hash 路由与回退栈 | 7 / 7 | ✅ 全部通过 | 修复冷直链切换 `#room/work` 时清 Hash 竞态 |
| 无障碍焦点、键盘 Esc 分层、Prefers-Reduced-Motion、零 Console/Runtime 错误 | 5 / 5 | ✅ 全部通过 | 全程 `errors: []` |
| **合计** | **40 / 40** | **✅ 100% 回归通过** | |

---

## 四、长时运行性能采样与四视口实测

### 1. 长时探索与切室性能采样（NVIDIA RTX 3050 · HIGH · Chrome D3D11）
- **冷启动 `bootMs`（GLB 完整就绪）**：`3,419 ms`（Shader GPU 预热 `warmupMs = 244 ms`）
- **长时跨长廊 + 切室 + 漫游连续采样帧数**：`508 帧`
- **帧时间统计**：平均 `16.67 ms` / **P50 `16.70 ms`** / **P95 `16.80 ms`** / 最大 `16.90 ms`
- **实测平均帧率**：**60.0 FPS**（零卡顿尖峰、零 Console/Runtime 报错）

### 2. 四视口实拍验收（Chrome DevTools 视口模拟，无横向溢出）
| 视口 | 类型 | 横向溢出 | 实拍目录 |
| --- | --- | --- | --- |
| `1920 × 1080` | 桌面宽屏 | ❌ 无 | `qa/v24/viewports/1920x1080-*.png` |
| `1440 × 900` | 标准笔记本 | ❌ 无 | `qa/v24/viewports/1440x900-*.png` |
| `820 × 1180` | 平板竖屏（模拟） | ❌ 无 | `qa/v24/viewports/820x1180-*.png` |
| `390 × 844` | 移动竖屏（模拟） | ❌ 无 | `qa/v24/viewports/390x844-*.png` |

---

## 五、已知边界与诚实未完成声明（交付物 20）

1. **真实物理移动设备未测**：以上 `820×1180` 与 `390×844` 均在桌面 Chrome DevTools 移动端模拟模式下实测，**尚无真机 iOS Safari / Android Chrome 物理触屏与 GPU 温控实测**，绝不冒充真机移动验收通过。
2. **开发者自检不替代用户最终验收**：本文档所有视觉对比（Blender vs WebGL、2.3 vs 2.4）与交互录像均代表工程与美术自检通过，最终美学主观评分仍以用户亲临 `http://127.0.0.1:8774/` 实际体验确认作为终审依据。
3. **Lab `direct.glb` 体积进一步优化空间**：已由 2.3 的 8.5 MB 降至 6.6 MB（因保留多张窗外高清晰透明橄榄枝与龟背竹 PNG 贴图），后续若需面向弱网公网部署，可在构建端对透明植物纹理采用 KTX2/Basis 压缩（需同步升级 Three.js 或引入 `KTX2Loader`）。
4. **冷直链 `#content/<id>` 在全新浏览器冷进程下的实测耗时**：因首次冷启动同时并行拉取首屏资源与字体，自动化冷会话实测耗时 `5.1s`（含浏览器冷拉进程）；页面内部切篇及热缓存访问在 200ms 内完成。

---

## 六、受保护分支与旧项目二次核验（交付物 21）

| 受保护对象 | 目标基准 | 二次实测结果 |
| --- | --- | --- |
| `master` | `ab8d70a` | ✅ `ab8d70a`（零改动） |
| `feat/spatial-experience-2.1` | `225dfcb` | ✅ `225dfcb`（零改动） |
| `feat/spatial-experience-2.2` | `48dfff3` | ✅ `48dfff3`（零改动） |
| `feat/spatial-experience-2.3`（`E:\个人网站\rizet-house`） | `1baa8c7` | ✅ `1baa8c7`（工作区洁净、`http://127.0.0.1:8770/` HTTP 200 只读运行） |
| `E:\个人网站\rizet-h6-c2` | `2b7d514` | ✅ `2b7d514`（`git diff --stat` 为空，受跟踪文件零改动） |
