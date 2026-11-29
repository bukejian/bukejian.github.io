# Rizet Ngan · Spatial Experience 3.2

## 建筑与景观

- 南端入口更新了深胡桃木格栅门、薄玻璃、古铜灯笼与五金、石门槛、手账门卡、橄榄盆栽和旧书咖啡角。沿用原入口三段动线与 8°／13°／78° 开门角。
- Notes 采用凹槽档案柜、暗藏暖光的胡桃木书柜、真实窗光与左侧阅读台。六件产品拆解继续使用现有内容和拾取 ID。
- Writing 保留三幅长文、两座阅读台和六张思考卡。新共享景观包括有分枝的橄榄树、立体柏树、花穗和攀藤，以及铺石、种植带、风化景观石和赭红石压顶围墙。
- 长廊、Overview 与四张 Spaces 剖面图同步新版资产。Lab 和 About 保留原建筑与家具烘焙，更新局部植物和器皿。

## 交互与出版物

- 四扇房门使用南侧铰链。访客接近时，房门外展至 35° 并随门面展示简介。点击先停驻在门前，再选择入室或返回长廊。穿门过渡期间打开拱口，镜头落位后恢复 0°。
- 长廊沿中轴滑轨巡航，保留轻微平移视差。主动悬停门面时，镜头朝该侧微瞥约 6°。
- Explore 增加一行按键提示。房内右侧刻度在首次成功滚轮换视点后收为 ↕。南门停驻时可以点门、点底部提示或滚轮向下继续。
- 侧抽屉用撕边棉纸、细分隔线、印章与批注。阅读器用双页书脊、完整封面和细胡桃木滚条。继续支持原有目录、前后篇、侧边阅读、富文本、图片灯箱和双向 Shared Element。

## 本地复现

1. 使用本机 Blender 5.2 Python 环境运行 `scripts/build_v32_entrance.py`、`scripts/build_v32_notes.py`、`scripts/build_v32_courtyard.py`、`scripts/build_v32_details.py all`。三个空间母版独立保存，图像和字体已打包。入口可用 `--render-only` 更新已生成的共享背景离线对照。
2. 用系统 Python 运行 `python -m http.server 8776 --bind 127.0.0.1`，再运行 `python scripts/qa_v32_full.py --entrance-gate --comparisons` 生成同机位审片与 Spaces 剖面。
3. 运行 `python scripts/qa_v32_full.py` 复测四档桌面配置，使用 `--video` 生成 H.264 录屏。

素材来源见 [资产授权](ASSETS-LICENSE-3.2.md)，实测与审片见 [QA 报告](QA-REPORT-3.2.md)。
