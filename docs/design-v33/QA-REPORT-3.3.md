# Rizet Ngan · Spatial Experience 3.3 验收报告

测试设备为 Windows 工作站、Intel Core i5-12400F、NVIDIA GeForce RTX 3050。场景在 Blender 5.2.4 LTS 用 Cycles OptiX 烘焙。浏览器通过 CDP 驱动原生 Chrome 和 Edge，ANGLE 使用 Direct3D 11。每个性能样本独立采集约 1.15 秒，首屏统计同源导航和资源的实际 `transferSize`。

## 四视口回归

| 浏览器与视口 | 场景平均 FPS | 各场景最高 P95 | 首帧就绪 | Console Error | Runtime Exception | 404 |
|---|---:|---:|---:|---:|---:|---:|
| Chrome 1920×1080 | 60.00 | 16.80 ms | 2,427 ms | 0 | 0 | 0 |
| Chrome 1440×900 | 60.00 | 16.80 ms | 2,354 ms | 0 | 0 | 0 |
| Chrome 1280×720 | 60.00 | 16.80 ms | 2,269 ms | 0 | 0 | 0 |
| Edge 1440×900 | 60.00 | 16.80 ms | 2,296 ms | 0 | 0 | 0 |

性能逐场景样本覆盖 Overview、玄关、Lab、长廊、Writing、Notes 和 Explore。Explore 解锁态用真实浏览器输入验证。此环境的无头 Chromium 拒绝系统级 pointer lock，锁定角标通过标准 `pointerlockchange` 事件复现，随后恢复真实解锁态并实际以 WASD 穿门继续漫游。

每个视口保留 37 张截图，共 148 张。宿主 ANGLE 上下文偶发丢失时，脚本用干净浏览器实例复跑，并将先前的初始化错误保存在对应 `metrics.json` 的 `hostContextRestarts` 中。表格采用各视口成功完成全流程的一次运行。

玄关使用主场景的 WebGL 上下文执行双层围巾着色器，再经原有人物画布呈现。首次以拒绝第二个上下文复现 GPU 初始化问题时，共享上下文的 Chrome 1440×900 实测 60 FPS，P95 帧时间 16.8 ms，错误和 404 均为 0。 [共享上下文实拍](../../qa/v33/shared-portrait-fallback.jpg)

## 首屏资源

同一台机器、同一首屏冷启动口径，传输从 **102.14 MB 降至 42.87 MB**，减少 **58.0%**，比 45 MB 目标低 2.13 MB。与计划引用的 112.60 MB 比较，减少 61.9%。

体积以 MB 计，1 MB = 1,000,000 字节。资源行使用文件字节；首屏对比使用冷启动传输字节，含 HTTP 响应计量开销。计划中的 112.60 MB 来自 3.2 归档的完整验收会话，包含验收途中才请求的资源。

| 资源 | 3.2 | 3.3 |
|---|---:|---:|
| 长廊及庭院植被 GLB | 39.07 MB | 2.67 MB |
| 植被合计，含 55,755 个独立叶片实例的数据 | 39.07 MB | 5.52 MB |
| 南门模型 | 12.48 MB | 7.83 MB |
| Lab 室内外盆栽 | 4.25 MB | 2.74 MB |
| Writing 模型 | 4.93 MB | 1.37 MB |
| Notes 模型 | 4.95 MB | 2.39 MB |
| Overview 专属台座与透明阴影 | — | 0.35 MB |

复测 3.2 首屏时，以同一服务读取基线提交的页面和脚本，历史资产由工作区中保留的原文件提供。  [3.2 同口径资源清单](../../qa/v33/baseline-303c389.json) · [3.2 归档原始指标](../../qa/v32/1440/metrics.json)

反射使用原 3.2 HDR 通过原版 r128 预滤得到的 768 × 768 RGBE CubeUV。浏览器加载这张静态贴图，复载时省去 PMREM 的运行时着色器编译。

## 15 项验收

| 项目 | 结果与审片证据 |
|---|---|
| T1 · 围巾 | 通过。蓝色围巾尾和流苏随风变化，裤线与腰带轮廓保持稳定。对照 issue-07。 [帧 A](../../qa/v33/chrome-1920/07-welcome-scarf-a.jpg) · [帧 B](../../qa/v33/chrome-1920/08-welcome-scarf-b.jpg) |
| T2 · 展品悬停 | 通过。Writing 斜台与 Lab 工作台的纸张清晰，Notes 画册和 About 墙板沿外法线轻浮。对照 issue-10、11。 [Writing](../../qa/v33/chrome-1920/18-writing-lectern-hover.jpg) · [Lab](../../qa/v33/chrome-1920/14-lab-paper-hover.jpg) · [Notes](../../qa/v33/chrome-1920/21-notes-book-hover.jpg) · [About](../../qa/v33/chrome-1920/25-about-board-hover.jpg) |
| T3 · 门前选择 | 通过。四门卡片中心与屏幕中心偏差小于视口宽度的 5%。点击入室、向下滚轮继续、Esc 返回均通过。对照 issue-02。 [Lab](../../qa/v33/chrome-1920/09-lab-door-card.jpg) · [Writing](../../qa/v33/chrome-1920/16-writing-door-card.jpg) · [Notes](../../qa/v33/chrome-1920/19-notes-door-card.jpg) · [About](../../qa/v33/chrome-1920/24-about-door-card.jpg) |
| T4 · 微调与深度精度 | 通过。南门字标有暖纸底，门楣中央圆点清楚。Explore 解锁提示和锁定角标各自单独显示，近裁剪面为 0.15 m。 [门楣](../../qa/v33/chrome-1920/05-south-entrance.jpg) · [解锁提示](../../qa/v33/chrome-1920/27-explore-unlocked-hint.jpg) · [锁定角标](../../qa/v33/chrome-1920/28-explore-locked-badge.jpg) |
| T5 · 四室动线 | 通过。Lab 四站、Writing 四站、Notes 三站和 About 三站逐站复查。书架、桌面和展墙的主要内容仍可点击。 [Lab 全览](../../qa/v33/chrome-1920/10-lab-stop-1.jpg) · [Lab 方法论](../../qa/v33/chrome-1920/13-lab-stop-4.jpg) · [Writing 远端](../../qa/v33/chrome-1920/17-writing-stop-4.jpg) · [Notes 阅读台](../../qa/v33/chrome-1920/21-notes-reading-desk.jpg) · [About 联系台](../../qa/v33/chrome-1920/25-about-contact.jpg) |
| T6 · Writing 拱套门框 | 通过。石灰岩拱套与固定胡桃木框跟随门扇弧线，门上方与侧面原有空洞闭合。对照 issue-01。 [长廊斜视](../../qa/v33/chrome-1920/15-writing-jamb-from-corridor.jpg) · [门面正视](../../qa/v33/chrome-1920/16-writing-door-card.jpg) |
| T7 · Writing 树木与旧投影 | 通过。西墙前通道清出，旧树基深色铺料移除，走道、墙脚与展板重新烘焙。对照 issue-03。 [第 1 站](../../qa/v33/chrome-1920/17-writing-stop-1.jpg) · [第 2 站](../../qa/v33/chrome-1920/17-writing-stop-2.jpg) |
| T8 · Lab 环境和陈列 | 通过。实机两面玻璃都可见远景，三排书架构图分明，书柜左侧悬空物消失，墙面与边柜图稿各异。对照 issue-04、05、06。 [转角窗与工作台](../../qa/v33/chrome-1920/11-lab-stop-2.jpg) · [书架](../../qa/v33/chrome-1920/12-lab-stop-3.jpg) |
| T9 · 南门与陈设 | 通过。停驻 15°、悬停 21°。复查木门线脚、铆钉、古铜下护板、灯晕、常春藤、橄榄树与咖啡书叠。参考图张角较大，运行镜头采用计划指定角度。对照 issue-12。 [停驻](../../qa/v33/chrome-1920/05-south-entrance.jpg) · [悬停](../../qa/v33/chrome-1920/06-entrance-hover.jpg) |
| T10 · ∞ 循环门 | 通过。Guided 与 Explore 穿过 -30.72 m 门槛后继续进入下一周期。接近开启至约 80°，越门 3.5 m 后合拢。 [门闭合](../../qa/v33/chrome-1920/26-loop-closed.jpg) · [自动开启](../../qa/v33/chrome-1920/26-loop-auto-open.jpg) · [Explore 越门](../../qa/v33/chrome-1920/29-explore-past-loop.jpg) |
| T11 · About 盆栽与共面巡检 | 可见区域通过。About 叶色提亮，原问题的门底与踢脚线在静帧和移动样本中未见闪烁。四扇门的新资产在 3 mm 门限内为零候选。详见下方几何口径。对照 issue-08、09。 [About](../../qa/v33/chrome-1920/25-about-plants.jpg) · [Lab 门脚](../../qa/v33/chrome-1920/09-lab-door-card.jpg) · [Writing 踢脚线](../../qa/v33/chrome-1920/17-writing-stop-2.jpg) |
| T12 · 包体 | 通过。叶片实例化、WebP、静态网格压缩及按需载入 Explore 铭牌，四视口冷启动均低于 45 MB。 |
| T13 · 联合烘焙 | 通过。在南门、Writing 和 Lab 确定后，将同源建筑与底座重新烘焙。两次离线照明渲染的差值生成透明投影，凹槽保留暖石地面与墙脚阴影。 [原版实机](../../qa/v33/baseline-303c389-overview.jpg) · [3.3 首屏](../../qa/v33/chrome-1440/03-overview.jpg) |
| T14 · 暖象牙摄影棚 | 通过。四视口的四张档案标签与标题区无相撞，引线无交叉。Notes 与 About 横向至少相隔 29 px。沙盘左前收边，淡树影留在右侧。 [1440×900](../../qa/v33/chrome-1440/03-overview.jpg) · [鼠标视差](../../qa/v33/chrome-1440/04-overview-parallax.jpg) |
| T15 · 真实进度与撕纸 | 通过。资源与首帧完成后到达 100%，撕纸揭开；减少动态效果下直接淡出。 [绘制中](../../qa/v33/chrome-1920/01-preload-drawing.jpg) · [撕纸中](../../qa/v33/chrome-1920/02-midline-tear.jpg) |

## 审片与证据口径

- 已逐张查看 12 张红框问题图，并对照上表实拍。Overview 同时核对原始构图与高保真目标。任务所列的 `01_entrance_high_res.png` 在项目中缺失，南门使用 3.2 交接文档指定的主目标。 [问题图](reference/issues/) · [Overview 高保真图](reference/overview/03_Overview_High_Fidelity_Target_16x10.png) · [3.2 南门主目标](../design-v32/reference/01-entrance/02-target-reference.png)
- 在 Chrome 1920×1080 两帧中，以 8 位 RGB 逐像素对比同坐标裁片。裤线裁片的最大通道差为 0，皮带扣的平均通道差为 0.038，围巾流苏的平均通道差为 34.980。
- 几何脚本按轴向面和投影包围盒列出相距小于 3 mm 的区域。其余候选包含结构底面、柜门背面、画框拼接和 Lab 内门槛邻面。该扫描范围与截图、连续运动审片共同用于判读。 [几何扫描原始结果](../../qa/v33/zfighting-geometry.json)
- 手账抽屉、Notes 读者和 Spaces 地图已回归。 [抽屉](../../qa/v33/chrome-1920/22-notes-drawer.jpg) · [季刊阅读器](../../qa/v33/chrome-1920/23-notes-reader.jpg) · [Spaces](../../qa/v33/chrome-1920/23-spaces-map.jpg)
- 录屏为 1440×900、30 FPS、32.83 秒，覆盖加载、Overview、南门、玄关、导览入室与悬停、Writing 门边前进后退，以及越过循环门。 [H.264 录屏](../../qa/v33/rizet-spatial-3.3-walkthrough.mp4)

复跑入口为 `python scripts/qa_v33_full.py`。使用 `--target chrome-1440 --no-video` 单独验证视口，`--baseline` 复测 3.2。几何巡检使用 Blender 5.2 Python 执行 `scripts/audit_zfighting_v33.py`。反射贴图可由 `python scripts/build_v33_environment.py` 重建。
