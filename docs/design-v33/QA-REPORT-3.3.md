# Rizet Ngan · Spatial Experience 3.3.1 验收报告

施工基线为 `a575741`。在 Windows、Intel Core i5-12400F、NVIDIA GeForce RTX 3050 上测试，Chrome 和 Edge 均使用 ANGLE Direct3D 11。离线材质由 Blender 5.2.4 LTS 的 Cycles OptiX 烘焙。

## 四视口回归

| 浏览器与视口 | 冷启动传输 | 各场景 FPS | 最高 P95 帧耗时 | Console Error / Runtime Exception / 404 | 原生 Pointer Lock |
|---|---:|---:|---:|---:|---|
| Chrome 1920×1080 | 44.44 MB | 60.00 | 16.80 ms | 0 / 0 / 0 | 成功 |
| Chrome 1440×900 | 44.44 MB | 60.00–60.01 | 16.80 ms | 0 / 0 / 0 | 成功 |
| Chrome 1280×720 | 44.44 MB | 59.99–60.00 | 16.80 ms | 0 / 0 / 0 | 成功 |
| Edge 1440×900 | 44.44 MB | 60.00–60.01 | 16.80 ms | 0 / 0 / 0 | 成功 |

每个视口采样 Overview、玄关、Lab、长廊、Writing、Notes 和 Explore。FPS 与帧时间取各场景独立的约 1.15 秒样本。冷启动从浏览器 Resource Timing 读取同源导航及资源的 `transferSize`，1 MB = 1,000,000 字节。3.3 同口径为 42.87 MB，本轮距离 45 MB 上限还有 0.56 MB。

首轮连续测试中，Chrome 1440×900 有一次宿主 ANGLE 上下文丢失。修正共享 WebGL 画布的恢复监听后重新跑完两个 Chrome 视口，表格采用修正后的结果。四个最终记录均无需重启。Chrome 1440×900 另用实际鼠标和键盘事件核对拖动视角、锁定、移动、快跑、跳跃和 Esc 释放。

## 针对性审片

逐张检查四视口共 180 张实拍。南门与 Overview 对照各自美术目标，长廊门卡、房间内侧门和 Explore 对照四张返工反馈图。小图审查布局，关键帧放大核对纹理、文字与遮挡。 [施工规范](CODEX-POLISH-PLAN-3.3.1.md) · [实机反馈](reference/polish-331/) · [南门目标](../design-v32/reference/01-entrance/02-target-reference.png) · [Overview 目标](reference/overview/03_Overview_High_Fidelity_Target_16x10.png)

| 项目 | 审片结果与证据 |
|---|---|
| 南门与 `∞` 循环门 | 南门停驻 26°、悬停 34°，Overview 为 24°。两座门的凹槽阴影和木纹随扇转动，黄铜护板与把手随视角产生反射。南门灯罩有完整亮面与墙晕，拱圈去除长竖纹，陶盆呈浅米灰，叶冠带银绿亮面。复看闭合、开启与通过下一周期。 [南门](../../qa/v33/chrome-1920/05-south-entrance.jpg) · [悬停](../../qa/v33/chrome-1920/06-entrance-hover.jpg) · [循环门近景](../../qa/v33/chrome-1440/26a-loop-brass-walnut.jpg) · [循环门开启](../../qa/v33/chrome-1440/26-loop-auto-open.jpg) · [About 盆栽](../../qa/v33/chrome-1440/25-about-plants.jpg) |
| Overview | 左前铺面有连续拼缝，Lab 与 Notes 之间保留开敞石地，剖切顶的浅色轮廓连续。底座接触阴影随建筑移动，右上树影保持在标题区以外。四视口引线无交叉、四张标签无重叠。 [1440×900](../../qa/v33/chrome-1440/03-overview.jpg) · [1920×1080](../../qa/v33/chrome-1920/03-overview.jpg) · [视差](../../qa/v33/chrome-1440/04-overview-parallax.jpg) |
| 长廊门卡 | 距门超过 5.5 米及走过后，卡片隐藏。靠近可见从左下斜向显影，完整后铜边起伏。四扇门停驻时由决策卡接管，连续画面无双卡。Lab 室内侧开、合两态均无卡片，Explore 位于 Lab 时也核对到门卡为隐藏。 [远距](../../qa/v33/chrome-1440/08a-corridor-doors-far.jpg) · [显影](../../qa/v33/chrome-1440/08b-corridor-card-wash.jpg) · [铜边亮相](../../qa/v33/chrome-1440/08d-corridor-card-warm-peak.jpg) · [停驻](../../qa/v33/chrome-1440/16-writing-door-card.jpg) · [室内开门](../../qa/v33/chrome-1440/10a-lab-inside-clean-door.jpg) · [室内关门](../../qa/v33/chrome-1440/10b-lab-inside-closed-door.jpg) |
| Writing 四站 | 三张长文与两组各三张思考卡均可悬停。审片中发现并修正阅读台贴图左右镜像，首站盆栽留在展板文字下方。第 4 站保留南阅读台正视，最后一次滚动转身对准拱门回廊。实际点击思考卡进入阅读器，关闭后回到同一站。 [南展板](../../qa/v33/chrome-1440/17-writing-stop-1.jpg) · [西墙双联](../../qa/v33/chrome-1440/17-writing-stop-2.jpg) · [北阅读台](../../qa/v33/chrome-1440/17-writing-stop-3.jpg) · [南阅读台](../../qa/v33/chrome-1440/17-writing-stop-4.jpg) · [阅读器](../../qa/v33/chrome-1440/18a-writing-lectern-reader.jpg) |
| Explore | 解锁提示位于导航岛上方，按钮有暖金下划线。锁定提示在右下，两个状态均通过无底色、无边框、无玻璃模糊及 3.6 秒周期检查。减少动态效果下保持静止。 [未锁定](../../qa/v33/chrome-1440/27-explore-unlocked-hint.jpg) · [已锁定](../../qa/v33/chrome-1440/28-explore-locked-badge.jpg) · [穿过循环门](../../qa/v33/chrome-1440/29-explore-past-loop.jpg) |

## 资产与保护核验

- 两座门均验证到各自的 `DoorLeafL_Baked`、`DoorLeafR_Baked`，各为 1024×1024 WebP，绑定到对应门轴，使用 `KHR_materials_unlit`。黄铜材质保留独立颜色、粗糙度、法线贴图及 0.82 金属度，由浏览器加载现有 PMREM。
- Overview 的 `OverviewPlinthBaked331` 和 `OverviewSectionsBaked331` 图集均为 2048×2048 WebP，共 142,562 字节，比 3.3 单张图集增加 66,642 字节。连同几何和透明投影，Overview 专属资产共 574,620 字节。
- 静态环境反射及离线投影继续沿用 GLB 和 WebP 路径。Overview 暖阳与半球补光在场景模式切换时恢复到室内参数。渲染使用 `NoToneMapping`，全局实时 ShadowMap 关闭。
- `index.html` 的静态资源参数统一为 `?v=331`。与 `a575741` 比较，2.4–3.2 历史 `.blend`、`.glb` 和参考资产变更均为 0。

## 复跑与录屏

使用 `python scripts/qa_v33_full.py` 运行四视口回归并录屏。`--target chrome-1440 --no-video` 仅运行指定视口，`--video-only` 仅录屏。原始浏览器指标包含逐场景帧时间、资源明细及浏览器事件。 [1920 Chrome](../../qa/v33/chrome-1920/metrics.json) · [1440 Chrome](../../qa/v33/chrome-1440/metrics.json) · [1280 Chrome](../../qa/v33/chrome-1280/metrics.json) · [1440 Edge](../../qa/v33/edge-1440/metrics.json)

录屏为 43.93 秒、1440×900、30 FPS 的 H.264，覆盖 Overview、南门停驻与悬停、玄关、长廊卡片显影、Writing 四站、循环门和 Explore 两态。 [H.264 录屏](../../qa/v33/rizet-spatial-3.3-walkthrough.mp4)
