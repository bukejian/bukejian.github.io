"""Rizet Ngan · Spatial Experience 2.8
基于本人参考照片生成的欧漫 Ligne Claire 新造型三姿态全身图与半身肖像原画：
1. 生成 1536x1536 透明 3x3 共 9 帧迎宾动作图：assets/avatar/host-welcome-v28-sheet.png
   （黑蓬松短发、无眼镜、黑大衣、白内搭、宝蓝流苏长围巾；边缘 BFS 精准去背、保护内部白色内搭与眼白、
     肘关节无损微旋合成流畅挥手序列、统一鞋底基线 y=486/512）
2. 生成 About 展厅 3 幅高精度编辑式美术馆展板：
   - assets/rooms-v28/about-portrait-hero.png   （本人新造型半身肖像主角 + Rizet Ngan / AI Product Manager / 三大专业标签）
   - assets/rooms-v28/about-story-plate.png     （商业现场与成长脉络视觉导引板）
   - assets/rooms-v28/about-capability-plate.png（核心能力与代表项目索引板）
3. 生成质检对照图至 qa/v28/avatar-v28-spritesheet-check.png
"""
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent.parent
BRAIN = Path(r"C:\Users\kj\.gemini\antigravity\brain\a2b1d2f1-abc2-488e-8f85-24ca4aca7269")
SRC_THREEPOSE = BRAIN / "rizet_ngan_3poses_character_sheet_1795691507868.jpg"
SRC_PORTRAIT = BRAIN / "rizet_ngan_editorial_portrait_v2_1795691417592.jpg"

OUT_SHEET = ROOT / "assets" / "avatar" / "host-welcome-v28-sheet.png"
OUT_ROOMS = ROOT / "assets" / "rooms-v28"
OUT_QA = ROOT / "qa" / "v28"
OUT_ROOMS.mkdir(parents=True, exist_ok=True)
OUT_QA.mkdir(parents=True, exist_ok=True)

FONT_SERIF = ROOT / "assets" / "fonts" / "InstrumentSerif-Regular.ttf"
FONT_SANS = ROOT / "assets" / "fonts" / "InstrumentSans-Regular.ttf"
FONT_ZH_CANDIDATES = [
    Path(r"C:\Windows\Fonts\msyh.ttc"),
    Path(r"C:\Windows\Fonts\msyhbd.ttc"),
    Path(r"C:\Windows\Fonts\simhei.ttf"),
]


def load_font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    try:
        if path.exists():
            return ImageFont.truetype(str(path), size)
    except Exception:
        pass
    return ImageFont.load_default()


def load_zh_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    order = [Path(r"C:\Windows\Fonts\msyhbd.ttc"), Path(r"C:\Windows\Fonts\msyh.ttc")] if bold else FONT_ZH_CANDIDATES
    for p in order:
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size)
            except Exception:
                pass
    return ImageFont.load_default()


def extract_clean_figure(arr_full: np.ndarray, x0: int, x1: int, y0: int, y1: int) -> np.ndarray:
    """边缘 BFS 泛洪去背（严格保护白内搭/眼白 + 仅保留最大前景连通主体 + 外沿抗锯齿去暖白溢色）。"""
    crop = arr_full[y0:y1, x0:x1].copy()
    h, w, _ = crop.shape
    # 从四角采样真实暖象牙底色均值
    corners = np.concatenate([
        crop[:10, :10].reshape(-1, 3),
        crop[:10, -10:].reshape(-1, 3),
        crop[-10:, :10].reshape(-1, 3),
        crop[-10:, -10:].reshape(-1, 3),
    ], axis=0).astype(np.float32)
    bg = np.median(corners, axis=0)

    rgb = crop.astype(np.float32)
    dist_bg = np.linalg.norm(rgb - bg[None, None, :], axis=2)
    is_bg_cand = dist_bg < 26.0

    visited = np.zeros((h, w), dtype=bool)
    bg_mask = np.zeros((h, w), dtype=bool)
    q = deque()

    for x in range(w):
        for y in (0, h - 1):
            if is_bg_cand[y, x] and not visited[y, x]:
                visited[y, x] = True
                bg_mask[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if is_bg_cand[y, x] and not visited[y, x]:
                visited[y, x] = True
                bg_mask[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg_cand[ny, nx]:
                visited[ny, nx] = True
                bg_mask[ny, nx] = True
                q.append((ny, nx))

    # 双腿之间封闭小缝隙（如裤腿间低处留白）仅对极接近底色且位于下半身的小区域挖空
    leg_cand = dist_bg < 20.0
    for sy in range(int(h * 0.56), int(h * 0.94), 6):
        for sx in range(int(w * 0.32), int(w * 0.68), 4):
            if dist_bg[sy, sx] < 14.0 and not visited[sy, sx]:
                sub = []
                sq = deque([(sy, sx)])
                visited[sy, sx] = True
                hit_upper = False
                while sq:
                    cy, cx = sq.popleft()
                    sub.append((cy, cx))
                    if cy < int(h * 0.52):
                        hit_upper = True
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and leg_cand[ny, nx]:
                            visited[ny, nx] = True
                            sq.append((ny, nx))
                if not hit_upper and len(sub) < 12000:
                    for cy, cx in sub:
                        bg_mask[cy, cx] = True

    alpha = np.full((h, w), 255, dtype=np.uint8)
    alpha[bg_mask] = 0

    # 仅保留最大前景连通域
    fg_bin = alpha > 0
    seen_fg = np.zeros((h, w), dtype=bool)
    best_comp = []
    for sy in range(h):
        for sx in range(w):
            if fg_bin[sy, sx] and not seen_fg[sy, sx]:
                comp = []
                fq = deque([(sy, sx)])
                seen_fg[sy, sx] = True
                while fq:
                    cy, cx = fq.popleft()
                    comp.append((cy, cx))
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and fg_bin[ny, nx] and not seen_fg[ny, nx]:
                            seen_fg[ny, nx] = True
                            fq.append((ny, nx))
                if len(comp) > len(best_comp):
                    best_comp = comp

    keep = np.zeros((h, w), dtype=bool)
    for cy, cx in best_comp:
        keep[cy, cx] = True
    bg_mask = ~keep
    alpha[bg_mask] = 0

    # 1~2px 外沿柔和抗锯齿羽化 + 去暖白溢色
    dilated = bg_mask.copy()
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        sh = np.zeros_like(bg_mask)
        sy0, sy1 = max(0, -dy), h - max(0, dy)
        sx0, sx1 = max(0, -dx), w - max(0, dx)
        sh[sy0 + dy:sy1 + dy, sx0 + dx:sx1 + dx] = bg_mask[sy0:sy1, sx0:sx1]
        dilated |= sh
    edge = dilated & (~bg_mask)
    edge_soft = edge & (dist_bg < 62.0)
    t = np.clip((dist_bg - 14.0) / 48.0, 0.0, 1.0)
    alpha[edge_soft] = np.clip((t[edge_soft] * 255.0).astype(np.int32), 0, 255).astype(np.uint8)

    rgba = np.dstack([crop, alpha])
    semi = (alpha > 0) & (alpha < 215)
    if np.any(semi):
        a_f = (alpha[semi].astype(np.float32) / 255.0)[:, None]
        obs = rgba[semi, :3].astype(np.float32)
        unmixed = (obs - (1.0 - a_f) * bg[None, :]) / np.maximum(a_f, 0.28)
        rgba[semi, :3] = np.clip(unmixed, 18, 245).astype(np.uint8)
    return rgba


def make_waving_variant(rgba_mid: np.ndarray, forearm_deg: float, body_tilt_deg: float = 0.0) -> np.ndarray:
    """对中间挥手人物（挥手前臂位于画面右侧）自动定位真实肘弯中心，仅对悬空小臂与手掌做无损微旋，零裂隙零穿帮。"""
    h, w, _ = rgba_mid.shape
    if abs(forearm_deg) < 0.05 and abs(body_tilt_deg) < 0.05:
        return rgba_mid.copy()

    alpha = rgba_mid[:, :, 3]
    ys, xs = np.where(alpha > 40)
    top_y, bot_y = int(ys.min()), int(ys.max())
    left_x, right_x = int(xs.min()), int(xs.max())
    fig_h = bot_y - top_y
    fig_w = right_x - left_x

    # 精准锁定画面右侧手臂的真实外肘弯圆心（仅旋转肘心以上斜向上抬起的小臂与手掌）
    pivot_x = left_x + fig_w * 0.805
    pivot_y = top_y + fig_h * 0.372
    # 躯干右侧腋下安全分界线，避开黑色大衣主体与围巾
    torso_right = left_x + fig_w * 0.720
    elbow_r = max(26.0, fig_h * 0.048)

    yy, xx = np.indices((h, w), dtype=np.float32)
    dx = xx - pivot_x
    dy = yy - pivot_y
    dist_elbow = np.hypot(dx, dy)

    # 悬空前臂与手掌区：仅清除真正斜向上抬起的手掌与小臂中上段，保留完整大衣外肘弯圆润黑垫片杜绝任何白缝
    forearm_mask = (xx >= torso_right + 10.0) & (yy <= pivot_y + elbow_r * 0.25) & ((dx >= -elbow_r * 0.65) | (yy <= pivot_y - elbow_r * 0.45))
    body_rgba = rgba_mid.copy()
    clear_mask = forearm_mask & (dist_elbow > elbow_r * 1.05) & (yy < pivot_y - 2.0)
    body_rgba[clear_mask, 3] = 0

    # 前臂旋转层包含手掌/前臂及向躯干侧多出 14px 交叠的圆润肘弯，任意微摆角度下都无缝衔接
    arm_rgba = np.zeros_like(rgba_mid)
    arm_keep = (forearm_mask | (dist_elbow <= elbow_r * 1.18)) & (xx >= torso_right - 10.0) & (yy <= pivot_y + elbow_r * 0.80) & (alpha > 0)
    arm_rgba[arm_keep] = rgba_mid[arm_keep]

    arm_im = Image.fromarray(arm_rgba, mode="RGBA")
    rot_arm = arm_im.rotate(-forearm_deg, resample=Image.Resampling.BICUBIC, center=(pivot_x, pivot_y), expand=False)
    out_im = Image.fromarray(body_rgba, mode="RGBA")
    out_im.alpha_composite(rot_arm)

    if abs(body_tilt_deg) > 0.05:
        out_im = out_im.rotate(body_tilt_deg, resample=Image.Resampling.BICUBIC, center=((left_x + right_x) * 0.5, bot_y), expand=False)
    return np.asarray(out_im)


def normalize_to_cell(rgba: np.ndarray, cell_size=512, target_h=454, foot_y=486, mirror=False, breath_scale_y=1.0, x_shift=0) -> Image.Image:
    """归一化至 512x512 单元格，双脚水平重心对齐居中、鞋底精确锁死 y=486。"""
    im = Image.fromarray(rgba, mode="RGBA")
    if mirror:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    arr = np.asarray(im)
    alpha = arr[:, :, 3]
    mask = alpha > 36
    ys = np.where(mask.sum(axis=1) >= 4)[0]
    xs = np.where(mask.sum(axis=0) >= 4)[0]
    y0, y1 = int(ys[0]), int(ys[-1]) + 1
    x0, x1 = int(xs[0]), int(xs[-1]) + 1
    tight = im.crop((x0, y0, x1, y1))

    tw, th = tight.size
    scale = target_h / float(th)
    nw = max(1, int(round(tw * scale)))
    nh = max(1, int(round(th * scale * breath_scale_y)))
    resized = tight.resize((nw, nh), Image.Resampling.LANCZOS)

    # 以脚部区段（底部 12%）的水平重心作为对齐锚点，杜绝挥手伸臂导致的左右漂移！
    r_arr = np.asarray(resized)
    foot_band = r_arr[int(nh * 0.86):, :, 3] > 40
    f_xs = np.where(foot_band)[1]
    anchor_x = float(np.median(f_xs)) if len(f_xs) > 10 else nw * 0.5

    cell = Image.new("RGBA", (cell_size, cell_size), (0, 0, 0, 0))
    paste_x = int(round(cell_size * 0.5 - anchor_x + x_shift))
    paste_y = int(round(foot_y - nh))
    cell.alpha_composite(resized, (paste_x, paste_y))
    return cell


def build_spritesheet():
    src = Image.open(SRC_THREEPOSE).convert("RGB")
    arr = np.asarray(src)
    h, w, _ = arr.shape
    print(f"Loaded three-pose source: {w}x{h}")

    # 自动按水平投影切分左 / 中 / 右三个人物区域
    bg = np.median(arr[:12, :12].reshape(-1, 3).astype(np.float32), axis=0)
    fg_col = (np.linalg.norm(arr.astype(np.float32) - bg[None, None, :], axis=2) > 28.0).sum(axis=0) > 16
    spans = []
    in_seg = False
    seg_s = 0
    for x in range(w):
        if fg_col[x] and not in_seg:
            in_seg = True
            seg_s = x
        elif not fg_col[x] and in_seg:
            in_seg = False
            if x - seg_s > 40:
                spans.append((max(0, seg_s - 24), min(w, x + 24)))
    if in_seg and w - seg_s > 40:
        spans.append((max(0, seg_s - 24), w))
    assert len(spans) == 3, f"Expected 3 character spans, got {spans}"
    print(f"Detected 3 figure spans: {spans}")

    fig_idle = extract_clean_figure(arr, spans[0][0], spans[0][1], 0, h)
    fig_wave = extract_clean_figure(arr, spans[1][0], spans[1][1], 0, h)
    fig_yield = extract_clean_figure(arr, spans[2][0], spans[2][1], 0, h)

    # 9 帧完整迎宾序列：温和自然小幅摆动，零袖缝
    frames = [
        normalize_to_cell(fig_idle, breath_scale_y=1.000),
        normalize_to_cell(fig_idle, breath_scale_y=1.007, x_shift=2),
        normalize_to_cell(make_waving_variant(fig_wave, forearm_deg=-6.5), breath_scale_y=1.002),
        normalize_to_cell(fig_wave, breath_scale_y=1.004),
        normalize_to_cell(make_waving_variant(fig_wave, forearm_deg=5.2, body_tilt_deg=0.4), breath_scale_y=1.006),
        normalize_to_cell(make_waving_variant(fig_wave, forearm_deg=-5.5, body_tilt_deg=-0.4), breath_scale_y=1.004),
        normalize_to_cell(make_waving_variant(fig_wave, forearm_deg=-7.2), breath_scale_y=1.001),
        normalize_to_cell(fig_idle, breath_scale_y=1.005),
        normalize_to_cell(fig_yield, breath_scale_y=1.000, x_shift=4),
    ]

    sheet = Image.new("RGBA", (1536, 1536), (0, 0, 0, 0))
    for i, cell in enumerate(frames):
        col = i % 3
        row = i // 3
        sheet.alpha_composite(cell, (col * 512, row * 512))
    sheet.save(OUT_SHEET, optimize=True)
    print(f"Saved sprite sheet: {OUT_SHEET} ({OUT_SHEET.stat().st_size // 1024} KB)")

    # 输出棋盘格 + 鞋底基线 QA 核查图
    chk = Image.new("RGBA", (1536, 1536), (225, 221, 212, 255))
    dr = ImageDraw.Draw(chk)
    tile = 32
    for y in range(0, 1536, tile):
        for x in range(0, 1536, tile):
            if ((x // tile) + (y // tile)) % 2 == 0:
                dr.rectangle([x, y, x + tile - 1, y + tile - 1], fill=(242, 239, 232, 255))
    chk.alpha_composite(sheet)
    for r in range(3):
        by = r * 512 + 486
        dr.line([(0, by), (1536, by)], fill=(160, 77, 62, 180), width=2)
    chk.convert("RGB").save(OUT_QA / "avatar-v28-spritesheet-check.png", optimize=True)


def build_about_plates():
    """生成 About 展厅 3 幅美术馆级编辑版画（主角为本人新造型欧漫肖像，左右为疏朗导引板）。"""
    # 1. 中央主角：about-portrait-hero.png (1040 x 1360)
    W, H = 1040, 1360
    portrait = Image.open(SRC_PORTRAIT).convert("RGB")
    fitted = ImageOps.fit(portrait, (W, H), method=Image.Resampling.LANCZOS, centering=(0.5, 0.56))
    canvas = fitted.copy()
    dr = ImageDraw.Draw(canvas, "RGBA")

    # 顶部极轻暖象牙渐变确保姓名衬线字清晰通透
    for y in range(310):
        a = int(215 * (1.0 - y / 310.0) ** 1.45)
        dr.line([(0, y), (W, y)], fill=(246, 243, 236, a))

    # 底部暖象牙磨砂纸带确保标签与信条在深色大衣之上高对比清晰可读
    for y in range(H - 230, H):
        t = (y - (H - 230)) / 230.0
        a = int(248 * min(1.0, (t ** 0.55) * 1.12))
        dr.line([(0, y), (W, y)], fill=(246, 242, 234, a))

    # 建筑双细线装裱内框
    dr.rectangle([28, 28, W - 28, H - 28], outline=(172, 139, 92, 175), width=3)
    dr.rectangle([42, 42, W - 42, H - 42], outline=(142, 113, 95, 78), width=1)

    f_kicker = load_font(FONT_SANS, 20)
    f_serif = load_font(FONT_SERIF, 112)
    f_role = load_font(FONT_SANS, 24)
    f_zh_tag = load_zh_font(28, bold=True)
    f_zh_sub = load_zh_font(21, bold=False)

    dr.text((76, 62), "05 / ABOUT  ·  PERSONAL BRAND STUDIO", font=f_kicker, fill=(142, 113, 95, 255))
    dr.text((74, 96), "Rizet Ngan", font=f_serif, fill=(32, 35, 33, 255))
    dr.text((78, 244), "AI  PRODUCT  MANAGER", font=f_role, fill=(160, 77, 62, 255))
    # 细古铜短线
    dr.rectangle([78, 284, 260, 287], fill=(172, 139, 92, 220))

    # 底部三专业标签（锁死确认文案）
    dr.rectangle([76, H - 150, W - 76, H - 148], fill=(172, 139, 92, 180))
    dr.text((76, H - 128), "AI 产品实践  ·  产品判断  ·  原型实验", font=f_zh_tag, fill=(32, 35, 33, 255))
    dr.text((76, H - 80), "把想法，做成产品。", font=f_zh_sub, fill=(88, 84, 76, 255))
    # 品牌四色微标（含宝蓝围巾点睛色）
    for idx, col in enumerate([(32, 35, 33), (160, 77, 62), (43, 82, 158), (172, 139, 92)]):
        bx = W - 186 + idx * 28
        dr.rectangle([bx, H - 70, bx + 18, H - 56], fill=(*col, 240))

    canvas.save(OUT_ROOMS / "about-portrait-hero.png", optimize=True)

    # 2. 左侧展板：about-story-plate.png (900 x 1120) —— 疏朗留白，不做密集简历表
    PW, PH = 900, 1120
    left_im = Image.new("RGB", (PW, PH), (245, 242, 235))
    dl = ImageDraw.Draw(left_im, "RGBA")
    dl.rectangle([28, 28, PW - 28, PH - 28], outline=(172, 139, 92, 165), width=2)
    dl.rectangle([68, 76, 118, 81], fill=(160, 77, 62, 255))
    dl.text((68, 98), "JOURNEY & PRACTICE", font=load_font(FONT_SANS, 22), fill=(160, 77, 62, 255))
    dl.text((68, 136), "职业经历与成长脉络", font=load_zh_font(44, bold=True), fill=(32, 35, 33, 255))
    dl.line([(68, 212), (PW - 68, 212)], fill=(142, 113, 95, 95), width=2)

    milestones = [
        ("现在", "独立打磨 AI 效率工具与交互原型", "Actape · Snug for Windows · Lab 可交互实验"),
        ("2025 – 2026", "AI 应用工作流方法论与产品研究", "拆解标杆产品，沉淀综合成本优先的协作框架"),
        ("商业实践现场", "省广集团 · 广东新华集团 · 希扬集团", "跨部门产品推进、业务闭环与团队交付管理"),
    ]
    y_cur = 266
    for idx, (dt_txt, title_txt, sub_txt) in enumerate(milestones):
        # 建筑时间轴节点圆点与细垂线
        dl.ellipse([70, y_cur + 8, 86, y_cur + 24], fill=(160, 77, 62, 255) if idx == 0 else (245, 242, 235, 255), outline=(160, 77, 62, 255), width=3)
        if idx < len(milestones) - 1:
            dl.line([(78, y_cur + 30), (78, y_cur + 210)], fill=(172, 139, 92, 150), width=2)
        dl.text((114, y_cur), dt_txt, font=load_zh_font(22, bold=True), fill=(160, 77, 62, 255))
        dl.text((114, y_cur + 38), title_txt, font=load_zh_font(31, bold=True), fill=(32, 35, 33, 255))
        dl.text((114, y_cur + 90), sub_txt, font=load_zh_font(22, bold=False), fill=(101, 97, 89, 255))
        y_cur += 224

    dl.line([(68, PH - 134), (PW - 68, PH - 134)], fill=(142, 113, 95, 90), width=2)
    dl.text((68, PH - 104), "点击展板查看完整时间轴与自述档案 →", font=load_zh_font(23, bold=False), fill=(142, 113, 95, 255))
    left_im.save(OUT_ROOMS / "about-story-plate.png", optimize=True)

    # 3. 右侧展板：about-capability-plate.png (900 x 1120) —— 核心能力与代表项目索引
    right_im = Image.new("RGB", (PW, PH), (245, 242, 235))
    dr2 = ImageDraw.Draw(right_im, "RGBA")
    dr2.rectangle([28, 28, PW - 28, PH - 28], outline=(172, 139, 92, 165), width=2)
    dr2.rectangle([68, 76, 118, 81], fill=(43, 82, 158, 235))
    dr2.text((68, 98), "CAPABILITIES & SELECTED WORKS", font=load_font(FONT_SANS, 22), fill=(43, 82, 158, 235))
    dr2.text((68, 136), "核心能力与代表项目", font=load_zh_font(44, bold=True), fill=(32, 35, 33, 255))
    dr2.line([(68, 212), (PW - 68, 212)], fill=(142, 113, 95, 95), width=2)

    caps = [
        ("01", "产品判断与减法定义", "从综合交付成本出发识别高价值 AI 场景"),
        ("02", "对象优先工作台设计", "平衡确定性工程与生成式模型的人机边界"),
        ("03", "原型驱动快速验证", "以可运行交互原型替代纸面空谈"),
        ("04", "跨部门协作与交付", "拉齐业务、设计与研发边界，把控风控红线"),
    ]
    y_c = 258
    for num, ct, cd in caps:
        dr2.text((68, y_c), num, font=load_font(FONT_SERIF, 40), fill=(172, 139, 92, 255))
        dr2.text((134, y_c + 2), ct, font=load_zh_font(29, bold=True), fill=(32, 35, 33, 255))
        dr2.text((134, y_c + 44), cd, font=load_zh_font(21, bold=False), fill=(101, 97, 89, 255))
        y_c += 126

    # 底部代表作索引框（使用中文字体避免缺字方块）
    dr2.rectangle([68, 782, PW - 68, 962], fill=(236, 231, 221, 255), outline=(172, 139, 92, 135), width=2)
    dr2.text((96, 804), "SELECTED WORKS · 代表项目", font=load_zh_font(19, bold=True), fill=(142, 113, 95, 255))
    dr2.text((96, 846), "Actape  ·  Snug for Windows  ·  AI 工作流交付框架", font=load_zh_font(26, bold=True), fill=(32, 35, 33, 255))
    dr2.text((96, 898), "GitHub: github.com/rizetngan   ·   hello@rizetngan.com", font=load_font(FONT_SANS, 21), fill=(101, 97, 89, 255))
    dr2.text((68, PH - 104), "点击展板与边柜信函直达能力档案与联系方式 →", font=load_zh_font(23, bold=False), fill=(142, 113, 95, 255))
    right_im.save(OUT_ROOMS / "about-capability-plate.png", optimize=True)
    print(f"Saved About v2.8 plates to {OUT_ROOMS}")


def build_work_plates():
    """生成 Work 2.8 沉稳高对比项目深度档案展板（告别 2.4 偏白单薄感，突出工程架构、职责贡献与真实产品视图）。"""
    PW, PH = 1080, 1380
    specs = [
        {
            "file": "work-v28-actape.png",
            "num": "CASE 01",
            "kicker": "WINDOWS DESKTOP · 独立主导",
            "title": "Actape",
            "subtitle": "把高频重复桌面操作沉淀为可编排、可审阅的轻量自动化工作流",
            "accent": (160, 77, 62),
            "img": ROOT / "assets" / "actape-windows-preview.png",
            "judgment": "舍弃复杂节点连线画布，收敛为“线性步骤列表 + 单步可控抽屉 + F6/F7 全局急停”，保障 60 秒跑通首个宏。",
            "bullets": [
                ("业务问题", "传统 RPA 门槛过高，老旧录制工具缺少步骤透明与安全急停"),
                ("架构方案", "四层客户端架构 · 确定性键鼠引擎优先 + AI 语义草稿渐进辅助"),
                ("真实结果", "单条常用宏从录制到验证运行闭环压缩在 60 秒内，稳定日常自用"),
            ],
        },
        {
            "file": "work-v28-snug.png",
            "num": "CASE 02",
            "kicker": "WINDOWS COMPANION · 独立设计落地",
            "title": "Snug for Windows",
            "subtitle": "克制而直觉的桌面应用运行态管理与注意力伴侣工具",
            "accent": (119, 128, 100),
            "img": ROOT / "assets" / "snug-phone-running.png",
            "judgment": "把“窗口管理”重新定义为“注意力管理”：砍掉 CPU/内存焦虑仪表盘，只留运行中/全部双视角与置顶/关闭。",
            "bullets": [
                ("用户痛点", "多任务 AI 协作窗口超过十个后任务栏拥挤难辨，高频切窗摩擦高"),
                ("克制技术", "100% 本地原生毫秒级窗口聚合，绝不为贴标签强行塞入大模型"),
                ("验证门禁", "以两周真实工作流自测做减法，完成高频多任务稳定性自测闭环"),
            ],
        },
        {
            "file": "work-v28-workflow.png",
            "num": "CASE 03",
            "kicker": "ORG DELIVERY · 商业实践与方法论",
            "title": "AI 工作流交付框架",
            "subtitle": "沉淀自省广集团、广东新华集团、希扬集团一线实践的跨部门协作框架",
            "accent": (43, 82, 158),
            "img": ROOT / "assets" / "lab-art" / "arch-sketch-main.jpg",
            "judgment": "先算清“生成 + 核验 + 返工 + 跨部门对齐”全链路综合成本，再以原型先行推动可验收的团队共享流程。",
            "bullets": [
                ("组织问题", "个人用 AI 偶发提效，但产出不稳定、返工与核查拖垮团队整体交付"),
                ("四段架构", "结构化输入 → 多案草拟 → 风险事实显性标注 → 人工审定回流规则库"),
                ("本人职责", "主导现场调研、AI 场景优先级排序、小切口试点验证与风控门禁"),
            ],
        },
    ]

    for sp in specs:
        im = Image.new("RGB", (PW, PH), (242, 238, 229))
        dr = ImageDraw.Draw(im, "RGBA")
        ac = sp["accent"]
        # 顶部沉稳胡桃/炭墨眉带，拉开画面重度对比，告别全白板！
        dr.rectangle([0, 0, PW, 212], fill=(42, 39, 35, 255))
        dr.rectangle([0, 212, PW, 220], fill=(*ac, 255))
        dr.rectangle([32, 32, PW - 32, PH - 32], outline=(172, 139, 92, 165), width=2)

        dr.text((64, 52), f"{sp['num']}  /  {sp['kicker']}", font=load_zh_font(20, bold=True), fill=(214, 194, 162, 255))
        title_font = load_font(FONT_SERIF, 78) if sp["title"].isascii() else load_zh_font(56, bold=True)
        dr.text((64, 92), sp["title"], font=title_font, fill=(246, 243, 236, 255))

        # 副标题
        dr.text((64, 248), sp["subtitle"], font=load_zh_font(24, bold=False), fill=(66, 63, 58, 255))

        # 中部产品实拍/架构图展框（深暖石托底，极强美术馆层次感）
        box_x0, box_y0, box_x1, box_y1 = 64, 304, PW - 64, 714
        dr.rectangle([box_x0, box_y0, box_x1, box_y1], fill=(224, 218, 206, 255), outline=(142, 113, 95, 130), width=2)
        if sp["img"].exists():
            pic = Image.open(sp["img"]).convert("RGB")
            pw_box, ph_box = box_x1 - box_x0 - 36, box_y1 - box_y0 - 36
            pic.thumbnail((pw_box, ph_box), Image.Resampling.LANCZOS)
            px = box_x0 + (box_x1 - box_x0 - pic.width) // 2
            py = box_y0 + (box_y1 - box_y0 - pic.height) // 2
            dr.rectangle([px - 4, py - 4, px + pic.width + 4, py + pic.height + 4], fill=(255, 253, 248, 255), outline=(172, 139, 92, 140), width=2)
            im.paste(pic, (px, py))

        # 核心判断高亮条（出版级按像素宽度避头标点折行，绝不拆分英文单词或出现行首逗号）
        def wrap_cjk_lines(txt: str, font: ImageFont.FreeTypeFont, max_w: int, max_lines: int = 2):
            no_head = set("，。、：；！？）》”’")
            tokens = []
            buf = ""
            for ch in txt:
                if ch.isascii() and (ch.isalnum() or ch in "/-+."):
                    buf += ch
                else:
                    if buf:
                        tokens.append(buf)
                        buf = ""
                    tokens.append(ch)
            if buf:
                tokens.append(buf)
            lines = []
            cur = ""
            for tk in tokens:
                cand = cur + tk
                if cur and dr.textlength(cand, font=font) > max_w and tk not in no_head:
                    lines.append(cur.rstrip())
                    cur = tk.lstrip()
                    if len(lines) >= max_lines - 1:
                        continue
                else:
                    cur = cand
            if cur:
                lines.append(cur.rstrip())
            return lines[:max_lines]

        dr.rectangle([64, 744, PW - 64, 868], fill=(233, 227, 215, 255))
        dr.rectangle([64, 744, 74, 868], fill=(*ac, 255))
        dr.text((98, 760), "核心产品判断", font=load_zh_font(20, bold=True), fill=(*ac, 255))
        f_body = load_zh_font(23, bold=False)
        for li, line_txt in enumerate(wrap_cjk_lines(sp["judgment"], f_body, PW - 188, max_lines=2)):
            dr.text((98, 796 + li * 33), line_txt, font=f_body, fill=(32, 35, 33, 255))

        # 三维项目工程摘要
        by = 900
        for bk, bv in sp["bullets"]:
            dr.rectangle([64, by + 6, 178, by + 40], fill=(42, 39, 35, 235))
            dr.text((80, by + 10), bk, font=load_zh_font(19, bold=True), fill=(246, 243, 236, 255))
            for li, line_txt in enumerate(wrap_cjk_lines(bv, f_body, PW - 280, max_lines=2)):
                dr.text((198, by + 8 + li * 34), line_txt, font=f_body, fill=(38, 36, 33, 255))
            dr.line([(64, by + 90), (PW - 64, by + 90)], fill=(142, 113, 95, 65), width=1)
            by += 110

        dr.text((64, PH - 90), "点击展面进入完整 10 维项目深度案例阅读 →", font=load_zh_font(22, bold=True), fill=(*ac, 255))
        im.save(OUT_ROOMS / sp["file"], optimize=True)
    print(f"Saved Work v2.8 plates to {OUT_ROOMS}")


if __name__ == "__main__":
    build_spritesheet()
    build_about_plates()
    build_work_plates()
