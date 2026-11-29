# Rizet Ngan · Spatial Experience 3.3.3 验收报告

基线提交 `498f544`，测试分支 `feat/spatial-experience-3.3`。测试机使用 Windows、NVIDIA GeForce RTX 3050 和 ANGLE Direct3D 11。冷启动从全新浏览器配置测量同源导航及资源的 `transferSize`。

## 八组回归锁

| 检查 | Chrome 1440×900 结果 |
|---|---|
| 1 · 零错误 | Console Error / PageError / HTTP 404 均为 0。 |
| 2 · 冷启动与性能 | 44,246,357 B。Overview、玄关、长廊、About 与 Explore 为 60.00–60.01 FPS，最高 P95 16.80 ms。 |
| 3 · Overview 命名 | 01–04 实际显示 LAB & WORKS、THINKING、RESEARCH、ABOUT。 [全景与声音开关](../../qa/v33/3.3.3/regression-lock/01-overview-sound-toggle.jpg) |
| 4 · 南门与玄关 | 南门入廊通过。人物四角透明，围巾摆动时裤线抽样逐像素一致。眨眼覆盖合眼、闭眼停留和睁眼，包络设计为 160 ms，浏览器采样跨度 149.9 ms。 [玄关](../../qa/v33/3.3.3/regression-lock/03a-welcome.jpg) · [睁眼](../../qa/v33/3.3.3/regression-lock/02-host-eye-open.png) · [闭眼](../../qa/v33/3.3.3/regression-lock/03-host-eye-closed.png) |
| 5 · 长廊与循环门 | 4.81 m 保持隐藏，4.80 m 独立显影 500.0 ms。快速滚动平行帧门角 0.0°，Explore 擦身门角 0.0°。Explore 从门后转向可触发，转身或退远均收起。室内无门卡，`∞` 自动开合与穿越通过。 [显影](../../qa/v33/3.3.3/regression-lock/04-door-watercolor-4.8m.jpg) · [铜边](../../qa/v33/3.3.3/regression-lock/05-door-brass-breath.jpg) · [平行门缝](../../qa/v33/3.3.3/regression-lock/06-door-parallel-closed.jpg) · [Explore 反向接近](../../qa/v33/3.3.3/regression-lock/07-explore-door-from-behind.jpg) |
| 6 · Guided 四室 | 展品、悬停按钮、抽屉共 12 次阅读器往返。封面成功加载，四室末站防误触通过。 |
| 7 · Explore 四室 | 实际步行进出四室。鼠标展品、悬停按钮、抽屉与原生 Pointer Lock 准星共 16 次往返，房间状态回廊后清空。两种模式最大位置偏移 0.00000 m。About 路由均使用同一张预置肖像。 [Lab](../../qa/v33/3.3.3/regression-lock/10-explore-lab-reader.jpg) · [Thinking](../../qa/v33/3.3.3/regression-lock/10-explore-courtyard-reader.jpg) · [Research](../../qa/v33/3.3.3/regression-lock/10-explore-notes-reader.jpg) · [About](../../qa/v33/3.3.3/regression-lock/10-explore-about-reader.jpg) |
| 8 · 声音与静音 | 有效交互后 Web Audio 运行。静音时无新音源节点，重载保留设置，减少动态效果开启时仍可恢复音效。 |

[回归锁运行数据](../../qa/v33/3.3.3/regression-lock/metrics.json) · [About 棉纸抽屉](../../qa/v33/3.3.3/regression-lock/08-about-cotton-drawer.jpg) · [About 阅读器封面](../../qa/v33/3.3.3/regression-lock/09-about-portrait.jpg)

首次有效点击、触摸或按键可解锁声音。单独滚动不会激活音频，解锁前遇到的预载撕纸保持静音。 [HTML 用户激活规范](https://html.spec.whatwg.org/multipage/interaction.html#tracking-user-activation)

## 四视口回归

| 浏览器与视口 | 冷启动传输 | 场景 FPS | 最高 P95 | Console Error / PageError / HTTP 404 | 原生 Pointer Lock | 证据 |
|---|---:|---:|---:|---|---|---|
| Chrome 1920×1080 | 44,246,357 B | 59.99–60.00 | 16.80 ms | 0 / 0 / 0 | 成功 | [数据](../../qa/v33/3.3.3/chrome-1920/metrics.json) |
| Chrome 1440×900 | 44,246,357 B | 59.99–60.01 | 16.80 ms | 0 / 0 / 0 | 成功 | [数据](../../qa/v33/3.3.3/chrome-1440/metrics.json) |
| Chrome 1280×720 | 44,246,357 B | 59.99–60.01 | 16.80 ms | 0 / 0 / 0 | 成功 | [数据](../../qa/v33/3.3.3/chrome-1280/metrics.json) |
| Edge 1440×900 | 44,246,357 B | 59.99–60.00 | 16.80 ms | 0 / 0 / 0 | 成功 | [数据](../../qa/v33/3.3.3/edge-1440/metrics.json) |

采样覆盖 Overview、玄关、Lab、长廊、Thinking、Research 和 Explore。四个视口均通过室内零门卡、双模式循环门、减弱动效、末站滚轮规则和 Explore 真实键盘跳窗。Chrome 触控模拟另以 375 px 和 320 px 验证 Overview 与长廊顶栏，声音按钮保持 44 px，窗口缩放无异常。

## 实拍与资产核验

逐张核对 70 张关键实拍，包括南门铭文、玄关眨眼、门卡显影与平行关门、About 三块暖纸展板、棉纸抽屉与新肖像、Explore 四室阅读和声音按钮。 [Chrome 1920](../../qa/v33/3.3.3/review-chrome-1920.jpg) · [Chrome 1440](../../qa/v33/3.3.3/review-chrome-1440.jpg) · [Chrome 1280](../../qa/v33/3.3.3/review-chrome-1280.jpg) · [Edge 1440](../../qa/v33/3.3.3/review-edge-1440.jpg) · [回归锁](../../qa/v33/3.3.3/review-regression-lock.jpg)

对照 `303c389`，2.4–3.2 历史 `.blend` 和 `.glb` 变更为 0。对照 `498f544`，南入口、Overview、长廊、庭院、`about-v30.glb`、`explore.js` 和 `leaveRoom` 单段回廊曲线保持原样。两张预置 PNG 的工作区字节与纳入版本控制的版本一致。About 的三张暖纸贴图仅由独立的 `about-v33.glb` 引用，静态资源版本为 `?v=333`。

在项目目录运行 `python scripts/qa_regression_lock.py` 和 `python scripts/qa_v33_full.py`。桌面走查录屏为 1440×900、30 FPS、H.264、56.5 秒。 [导览录屏](../../qa/v33/3.3.3/rizet-spatial-3.3-walkthrough.mp4) · [发布说明](RELEASE-NOTES-3.3.md)

# Rizet Ngan · Spatial Experience 3.3.2 验收报告

- 基线提交 `b565838`。测试分支 `feat/spatial-experience-3.3`。
- 测试机为 Windows、Intel Core i5-12400F、NVIDIA GeForce RTX 3050。Chrome 与 Edge 均确认使用 ANGLE Direct3D 11。
- Blender 5.2.4 LTS 通过 Cycles OptiX 烘焙南入口、Lab 墙基与家具、长廊、庭院和 Overview 台座。 [施工规范](CODEX-POLISH-PLAN-3.3.2.md) · [实机反馈对照](reference/polish-332/)

## 四视口回归

| 浏览器与视口 | 冷启动传输 | 场景 FPS | 最高 P95 帧耗时 | Console Error / Runtime Exception / 404 | 原生 Pointer Lock |
|---|---:|---:|---:|---|---|
| Chrome 1920×1080 | 43,741,397 B | 60.00–60.01 | 16.80 ms | 0 / 0 / 0 | 成功 |
| Chrome 1440×900 | 43,741,397 B | 59.99–60.01 | 16.80 ms | 0 / 0 / 0 | 成功 |
| Chrome 1280×720 | 43,741,397 B | 59.99–60.01 | 16.80 ms | 0 / 0 / 0 | 成功 |
| Edge 1440×900 | 43,741,397 B | 59.99–60.00 | 16.80 ms | 0 / 0 / 0 | 成功 |

从独立浏览器配置冷启动，通过 Resource Timing 汇总首屏同源导航及资源的 `transferSize`。场景帧率分别采样 Overview、玄关、Lab、长廊、思考庭院、产品研究室和 Explore。四个视口均通过减少动态效果、循环门通行、四室首末站滚轮以及 Explore 键盘跳跃验收。 [Chrome 1920](../../qa/v33/chrome-1920/metrics.json) · [Chrome 1440](../../qa/v33/chrome-1440/metrics.json) · [Chrome 1280](../../qa/v33/chrome-1280/metrics.json) · [Edge 1440](../../qa/v33/edge-1440/metrics.json)

Edge 1440×900 1 次冷启动时遇到 ANGLE 上下文丢失。重启后跑完全部用例。表格使用完成的验收数据，首次错误保留在对应 metrics.json 的 hostContextRestarts。

## S1–S8 实拍

逐张核对四视口共 220 张浏览器实拍。门画、墙脚、草坪边缘、导航遮挡和碰撞状态另看原尺寸关键帧。

| 项目 | 验收与证据 |
|---|---|
| S1 全站命名 | Overview、玄关、两扇门画及门卡、底栏、地图、抽屉和阅读器核对通过。两张 820×1440 无字源图按原尺寸叠加新标题，以质量 100 输出 JPEG，门扇双面引用新贴图。原房间 ID 和深链继续可用。 [玄关](../../qa/v33/chrome-1440/07-welcome-scarf-a.jpg) · [Thinking 门画](../../qa/v33/chrome-1440/16-writing-door-card.jpg) · [Research 门画](../../qa/v33/chrome-1440/19a-research-door-art.jpg) · [Spaces 02](../../qa/v33/chrome-1440/23a-spaces-thinking.jpg) · [Spaces 03](../../qa/v33/chrome-1440/23-spaces-map.jpg) · [抽屉](../../qa/v33/chrome-1440/22-notes-drawer.jpg) · [阅读器](../../qa/v33/chrome-1440/23-notes-reader.jpg) |
| S2 建筑底脚 | 南入口窗下墙基与东走道实心石阶下探至 Y = −0.18 m。检查 23 组共 49 个墙基、石阶、拱脚、展墙或踢脚网格。Research 和 About 已与地板贴合。红框两处在门前与 Overview 可见面均封实。 [南门](../../qa/v33/chrome-1440/05-south-entrance.jpg) · [庭院展墙](../../qa/v33/chrome-1440/17-writing-stop-2.jpg) · [几何检查](../../qa/v33/zfighting-geometry.json) |
| S3 Overview | 新版地面东界 X = 14.32 m，草坪落在 X = 14.43 m 的展示台内，南端东半段铺面自然收口。35° 主光在石台侧面和地面烘出暖棕长影，背景的三条斜向窗光清晰可见，标题与左下提示避开模型。曝光与暖光层随模式切换。 [1440×900](../../qa/v33/chrome-1440/03-overview.jpg) · [1920×1080](../../qa/v33/chrome-1920/03-overview.jpg) · [目标图](reference/overview/03_Overview_High_Fidelity_Target_16x10.png) |
| S4 长廊门卡 | 1.49 m 高度。9.62 m 处保持隐藏，8.5 m 原地停留完成显影，6.2 m 处完整显示和暖铜呼吸。停驻时仅显示同锚点的决策卡。通过门后消退，室内开合两态与室内 Explore 均无门卡。 [显影](../../qa/v33/chrome-1440/08b-corridor-card-wash.jpg) · [远距全卡](../../qa/v33/chrome-1440/08c-corridor-card-warm.jpg) · [6.2 m 全卡](../../qa/v33/chrome-1440/08d-corridor-card-warm-peak.jpg) · [交互卡](../../qa/v33/chrome-1440/09-lab-door-card.jpg) · [室内](../../qa/v33/chrome-1440/10b-lab-inside-closed-door.jpg) |
| S5 滚动缓冲与回廊 | 首末站第一次越界停住，冷静期内同向滚动仍留在原站。庭院末站再次滚动后通过拱门，连续记录 88–88 帧，实测 1.45–1.45 秒，最高相邻帧转向 2.26°，回廊落定后无追加位移。位移为单段三次贝塞尔，使用两端加速度归零的时间参数。 [末站提示](../../qa/v33/chrome-1440/18b-thinking-return-buffer.jpg) · [通过拱门](../../qa/v33/chrome-1440/18c-thinking-return-arch.jpg) |
| S6 Lab 四站 | 首站保留双开间圆拱和转角窗。第二站的手稿、电脑和手机同框，第三站可读 Agent Trust Matrix 和书架陈列。第四站导航移到板面下缘，三块展板均可悬停，第三块可点击打开实案详情。 [全景](../../qa/v33/chrome-1440/10-lab-stop-1.jpg) · [工作台](../../qa/v33/chrome-1440/11-lab-stop-2.jpg) · [实验展墙](../../qa/v33/chrome-1440/12-lab-stop-3.jpg) · [三联展板](../../qa/v33/chrome-1440/13-lab-stop-4.jpg) · [第三块悬停](../../qa/v33/chrome-1440/14a-lab-case-three-hover.jpg) |
| S7 Explore | 真实键盘助跑起跳，通过东拱窗时可见矮墙边缘。四视口落地 X = 5.05–5.31 m、Y = 0，区域切换为 `courtyard`。返回途中可站在 Y = 0.80 m 的墙顶，再跳回 `corridor`。拱脚低净空与实心柱脚通过独立步进验证。 [东拱窗](../../qa/v33/chrome-1440/30a-explore-east-arch.jpg) · [跃越](../../qa/v33/chrome-1440/30b-explore-jump-over-sill.jpg) · [落地](../../qa/v33/chrome-1440/30c-explore-landed-courtyard.jpg) · [墙顶停驻](../../qa/v33/chrome-1440/30d-explore-standing-on-sill.jpg) · [回廊](../../qa/v33/chrome-1440/30e-explore-back-in-corridor.jpg) |
| S8 资产与交付 | `index.html` 静态资源版本为 `?v=332`。本轮历史 2.4–3.2 `.blend` / `.glb` 与参考资产变更为 0。渲染继续使用 `NoToneMapping`、烘焙光照与离线投影。 [发布说明](RELEASE-NOTES-3.3.md) |

## 复跑与录屏

在项目目录运行 `python scripts/qa_v33_full.py`。可用 `--target chrome-1440 --no-video` 单视口复跑，或用 `--video-only` 只录屏。底脚和几何检查使用配置了 Blender 5.2.4 的 Python 执行 `scripts/audit_zfighting_v33.py`。

导览录屏为 56.17 秒，1440×900、30 FPS、H.264。包含冷启动、Overview、南门和玄关、门卡、Lab 四站、庭院回廊、Research 地图与抽屉、循环门及 Explore 跳窗落地。 [观看 H.264 录屏](../../qa/v33/rizet-spatial-3.3-walkthrough.mp4)
