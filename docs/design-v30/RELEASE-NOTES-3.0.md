# Rizet Ngan Spatial Experience 3.0

## 玄关与长廊

- Overview 的南端双扇门可直接点击。从沙盘先降到门外，再沿中轴越过门槛进入玄关。
- 玄关采用已定稿的 3.0 手绘资产。人物由线稿笔触显色，随后轻致意、呼吸和眨眼。左纸保留 DOM 文字，右纸四项可直接抵达对应房间。
- 向长廊前进约 2.8 米可完整打开封面。越过首扇房门前可以滚回玄关合拢封面。
- 长廊和四个房间调低默认悬停转角。长廊保留模态外的实时滚轮响应与靠门微瞥，房间保留原有按住左键环视。
- 靠近和悬停房门时，门扇与把手有不同幅度的迎客反馈。主动对齐后，门牌恢复接近平正。

## 地图与 About

- Spaces 地图从上方落下，展示建筑方位和当前位置。房间插图可擦出淡彩，选中后显示三维剖面和直达按钮。
- 地图与玄关清单共用约 550 毫秒的双页纸转场。减少动态效果时使用 250 毫秒淡化。
- About 沿用 2.9 的烘焙建筑，换装 3.0 半身肖像。新展品已导出为独立 GLB，新母版通过 Blender 从 2.9 母版另存。地图剖面同步重渲染。
- 四个房间的底栏预览引用实际存在的 2.9 门图。中文界面字形随项目加载。

## 工程文件

| 文件 | 内容 |
| --- | --- |
| [app.js](../../app.js) | 推门轨迹、镜头阻尼、门扇、纸转场与 About 接入 |
| [index.html](../../index.html) · [style.css](../../style.css) | 首屏拼贴、导航、地图和纸面浮层 |
| [hero-collage.js](../../hero-collage.js) · [spaces-map.js](../../spaces-map.js) | 人物显色、局部微动和交互式地图 |
| [content.js](../../content.js) · [explore.js](../../explore.js) | 门图、入口点和四空间说明 |
| [build_v30_about.py](../../scripts/build_v30_about.py) | Blender 母版与轻量 GLB 导出 |
| [qa_v30_full.py](../../scripts/qa_v30_full.py) · [render_cutaways.py](../../scripts/render_cutaways.py) | 浏览器截图、交互验收、性能采样、剖面与录屏 |
| [About GLB](../../scenes/about/about-v30.glb) · [About 母版](../../scenes/about/about-v30-master.blend) · [About 剖面](../../assets/spaces/cutaway-about.png) | 新肖像的运行时资产与可编辑源文件 |
| [人物](../../assets/avatar-v30/) · [拼贴](../../assets/collage-v30/) · [地图](../../assets/map-v30/) · [肖像](../../assets/rooms-v30/) | G1/G2 定稿素材与 rig |
| [字体子集](../../assets/fonts/NotoSansCJKsc-Interface.woff2) · [OFL](../../assets/fonts/OFL-Noto-CJK.txt) | 本地简体中文字形与许可 |
| [执行清单](CODEX-EXECUTION-PLAN-3.0.md) · [参考](reference/) · [定稿预览](previews/) | G0–G2 的设计依据与资产审片 |

[QA 报告](QA-REPORT-3.0.md)
