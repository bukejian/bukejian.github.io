"""生成 rizet ngan. 沉浸式艺术个人网站全套高保真 2D 原画与手绘透明植物图集。"""
from pathlib import Path
import math
import random
import shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
OLD_PROJ = Path(r"E:\个人网站\rizet-h6-c2")
MASTER_DOORS = OLD_PROJ / "art-f5" / "F5-original-master.png"
HORIZON_SRC = ROOT / "assets" / "sky" / "horizon-source.jpg"

DOORS_DIR = ROOT / "assets" / "doors"
FOLIAGE_DIR = ROOT / "assets" / "foliage"
LAB_ART_DIR = ROOT / "assets" / "lab-art"
TEX_DIR = ROOT / "assets" / "textures"

for d in (DOORS_DIR, FOLIAGE_DIR, LAB_ART_DIR, TEX_DIR):
    d.mkdir(parents=True, exist_ok=True)


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def fbm_2d(h: int, w: int, seed: int = 1, octaves: int = 4) -> np.ndarray:
    """生成平滑多频绘画笔触噪点场 [0, 1]。"""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for i in range(octaves):
        gh = max(4, h // (2 ** (octaves - i + 2)))
        gw = max(4, w // (2 ** (octaves - i + 2)))
        grid = rng.random((gh, gw), dtype=np.float32)
        im = Image.fromarray((grid * 255).astype(np.uint8)).resize(
            (w, h), Image.Resampling.BICUBIC
        )
        acc += (np.asarray(im, dtype=np.float32) / 255.0) * amp
        norm += amp
        amp *= 0.5
    return acc / norm


def build_doors():
    """从大师级无字母画无缝融合制作五扇拱形实体艺术门原画（零硬接缝 + 出版级排版）。"""
    master = Image.open(MASTER_DOORS).convert("RGB")
    mw, mh = master.size
    col_w = mw / 5.0

    # F5-original-master.png 结构：上半 31.6% 为主题笔触纯色底，下半 68.4% 为大师插画
    split_y = int(round(mh * 0.316))

    specs = [
        ("lab", "Lab", "设计实验室", (42, 36, 29), (74, 64, 52), 0.35),
        ("work", "Work", "项目展馆", (40, 31, 22), (68, 52, 38), 0.36),
        ("courtyard", "Garden", "建筑庭院", (245, 238, 222), (225, 217, 198), 0.35),
        ("notes", "Notes", "研究藏书室", (244, 237, 222), (218, 213, 203), 0.36),
        ("about", "About", "关于我", (246, 237, 222), (232, 215, 196), 0.35),
    ]

    font_en = ImageFont.truetype(r"C:\Windows\Fonts\georgia.ttf", 92)
    font_zh = ImageFont.truetype(r"C:\Windows\Fonts\simsun.ttc", 36)

    W, H = 820, 1440  # 拱门高精细比例

    for idx, (slug, en, zh, col_en, col_zh, blend_center) in enumerate(specs):
        x0 = int(round(idx * col_w)) + 4
        x1 = int(round((idx + 1) * col_w)) - 4

        # 分别取出上部纯色笔触画布与下部大师插画
        top_patch = master.crop((x0, 4, x1, split_y - 6))
        bot_patch = master.crop((x0, split_y + 6, x1, mh - 4))

        # 目标尺寸：把上部色带拉伸铺满上 54%（为拱顶与平滑融合留足余量），下部插画铺在下 74%
        top_canvas = Image.new("RGB", (W, H))
        top_resized = top_patch.resize((W, int(H * 0.56)), Image.Resampling.LANCZOS)
        top_canvas.paste(top_resized, (0, 0))
        # 下半填满底部均色防止边缘串色
        top_arr = np.asarray(top_canvas, dtype=np.float32)
        top_arr[int(H * 0.56):] = top_arr[int(H * 0.56) - 1:int(H * 0.56)]

        bot_canvas = Image.new("RGB", (W, H))
        bot_h = int(H * 0.72)
        bot_resized = bot_patch.resize((W, bot_h), Image.Resampling.LANCZOS)
        # 顶部用插画顶部柔和镜像/拉伸延展上去做无缝基底
        ext_h = H - bot_h
        bot_top_strip = bot_resized.crop((0, 0, W, min(140, bot_h))).transpose(
            Image.Transpose.FLIP_TOP_BOTTOM
        ).resize((W, ext_h), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(14))
        bot_canvas.paste(bot_top_strip, (0, 0))
        bot_canvas.paste(bot_resized, (0, ext_h))
        bot_arr = np.asarray(bot_canvas, dtype=np.float32)

        # 用有机手绘干笔刷掩膜做 240px 宽带无缝融合，彻底消灭水平硬接缝！
        yy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
        brush = fbm_2d(H, W, seed=101 + idx * 17, octaves=4)
        # 笔触扰动边界（让过渡像欧洲油画湿画法自然融合）
        y_perturbed = yy + (brush - 0.5) * 0.085
        mask = smoothstep(blend_center - 0.085, blend_center + 0.095, y_perturbed)
        mask3 = mask[:, :, None]

        merged = top_arr * (1.0 - mask3) + bot_arr * mask3

        # 叠加微妙的统一暖光柔晕与亚麻油画布肌理
        grain = (fbm_2d(H, W, seed=303 + idx * 13, octaves=3) - 0.5) * 8.0
        merged = np.clip(merged + grain[:, :, None], 0, 255).astype(np.uint8)
        im_notext = Image.fromarray(merged)
        im_notext.save(DOORS_DIR / f"{slug}-notext.jpg", quality=92)

        # 在拱顶下方黄金位置精确排版极简门名（只留英文+中文，零冗余文案）
        im = im_notext.copy()
        draw = ImageDraw.Draw(im)
        # 居中略偏左或优雅居中排版（严格呼应效果图 2：在圆拱顶下方自然居中/左齐舒适呼吸）
        # 效果图 2 中圆拱内部是左齐偏中，为了在拱形顶内左右都有充足留白，采用优雅居中排版
        en_bbox = draw.textbbox((0, 0), en, font=font_en)
        en_w = en_bbox[2] - en_bbox[0]
        zh_bbox = draw.textbbox((0, 0), zh, font=font_zh)
        zh_w = zh_bbox[2] - zh_bbox[0]

        tx_en = (W - en_w) // 2
        ty_en = 235
        tx_zh = (W - zh_w) // 2
        ty_zh = ty_en + 114

        # 极轻的印刷压印/阴影增强层次感而不显脏
        shadow_col = (24, 20, 16) if sum(col_en) > 400 else (248, 242, 230)
        draw.text((tx_en + 1, ty_en + 2), en, font=font_en, fill=shadow_col)
        draw.text((tx_en, ty_en), en, font=font_en, fill=col_en)
        draw.text((tx_zh, ty_zh), zh, font=font_zh, fill=col_zh)

        # 保存高质量门画
        im.save(DOORS_DIR / f"{slug}.jpg", quality=94, optimize=True)
    print("DOORS_OK: 5 seamless arch door artworks generated")


def _paint_leaf_polygon(draw, cx, cy, angle, length, width, fill, vein_col, outline=None):
    """在 RGBA 画布上绘制一片自然弯曲、带主叶脉的手绘披针形叶片。"""
    ca, sa = math.cos(angle), math.sin(angle)
    nx, ny = -sa, ca
    pts = []
    steps = 14
    # 右缘
    for i in range(steps + 1):
        t = i / steps
        # 披针形轮廓 + 轻微自然弧弯
        w = math.sin(math.pi * (t ** 0.85)) * width * 0.5
        bend = math.sin(math.pi * t) * length * 0.06
        px = cx + ca * (t * length) + nx * (w + bend)
        py = cy + sa * (t * length) + ny * (w + bend)
        pts.append((px, py))
    # 左缘回程
    for i in range(steps, -1, -1):
        t = i / steps
        w = math.sin(math.pi * (t ** 0.85)) * width * 0.5
        bend = math.sin(math.pi * t) * length * 0.06
        px = cx + ca * (t * length) + nx * (-w + bend)
        py = cy + sa * (t * length) + ny * (-w + bend)
        pts.append((px, py))
    draw.polygon(pts, fill=fill, outline=outline)
    # 主叶脉
    p0 = (cx + ca * length * 0.06, cy + sa * length * 0.06)
    p1 = (
        cx + ca * length * 0.86 + nx * length * 0.04,
        cy + sa * length * 0.86 + ny * length * 0.04,
    )
    draw.line([p0, p1], fill=vein_col, width=max(2, int(width * 0.07)))


def build_olive_branch(filename: str, seed: int):
    """绘制高解析度欧洲油画风橄榄枝条簇透明图（2x超采样抗锯齿）。"""
    S = 2048
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    rng = random.Random(seed)

    # 低饱和地中海橄榄色板（银绿、深橄榄、暖阳橄榄、灰绿）
    leaf_palette = [
        (82, 102, 68, 255),
        (104, 122, 84, 255),
        (126, 141, 101, 255),
        (67, 86, 56, 255),
        (146, 156, 114, 255),
        (94, 114, 76, 255),
        (164, 166, 122, 255),
    ]
    bark_col = (94, 77, 57, 255)
    bark_hi = (128, 109, 84, 255)

    def draw_twig(p0, angle, length, thickness, depth):
        segs = 6
        pts = [p0]
        cur = list(p0)
        a = angle
        for k in range(1, segs + 1):
            a += rng.uniform(-0.14, 0.14)
            step = length / segs
            cur = [cur[0] + math.cos(a) * step, cur[1] + math.sin(a) * step]
            pts.append(tuple(cur))
        # 画渐细枝条
        for k in range(len(pts) - 1):
            w = max(3, int(thickness * (1.0 - 0.65 * k / segs)))
            draw.line([pts[k], pts[k + 1]], fill=bark_col, width=w)
            draw.line(
                [(pts[k][0], pts[k][1] - 1), (pts[k + 1][0], pts[k + 1][1] - 1)],
                fill=bark_hi,
                width=max(1, w // 3),
            )
        # 在节点处生出自然对生/互生橄榄叶簇
        for k in range(1, len(pts)):
            px, py = pts[k]
            if depth <= 2:
                # 两片对生叶 + 偶尔侧叶
                for side in (-1, 1):
                    la = a + side * rng.uniform(0.45, 1.15)
                    ll = rng.uniform(135, 225) * (0.85 if depth == 2 else 1.0)
                    lw = ll * rng.uniform(0.24, 0.34)
                    col = rng.choice(leaf_palette)
                    # 受光偏上更暖亮
                    if py < S * 0.48:
                        col = (
                            min(220, col[0] + 18),
                            min(225, col[1] + 18),
                            min(185, col[2] + 10),
                            255,
                        )
                    vein = (
                        min(235, col[0] + 34),
                        min(235, col[1] + 34),
                        min(200, col[2] + 24),
                        220,
                    )
                    _paint_leaf_polygon(draw, px, py, la, ll, lw, col, vein)
                # 偶尔点缀一颗青橄榄果
                if rng.random() < 0.18:
                    ox = px + rng.uniform(-28, 28)
                    oy = py + rng.uniform(16, 42)
                    draw.ellipse(
                        (ox - 18, oy - 24, ox + 18, oy + 24),
                        fill=(124, 132, 74, 255),
                        outline=(82, 90, 48, 255),
                        width=2,
                    )
                    draw.ellipse((ox - 9, oy - 14, ox - 2, oy - 4), fill=(176, 182, 126, 220))
        # 顶芽叶
        if depth <= 1:
            ex, ey = pts[-1]
            for da in (-0.35, 0.0, 0.35):
                col = rng.choice(leaf_palette)
                vein = (min(235, col[0] + 30), min(235, col[1] + 30), min(200, col[2] + 22), 210)
                _paint_leaf_polygon(draw, ex, ey, a + da, rng.uniform(140, 195), 48, col, vein)

        if depth > 0:
            n_sub = 3 if depth == 2 else 2
            for i in range(n_sub):
                idx = rng.randint(1, len(pts) - 2)
                side = -1 if (i % 2 == 0) else 1
                sub_a = a + side * rng.uniform(0.38, 0.85)
                draw_twig(pts[idx], sub_a, length * rng.uniform(0.55, 0.72), thickness * 0.62, depth - 1)

    # 主枝干从底部偏中自然向上伸展分叉
    base = (S * 0.50, S * 0.90)
    draw_twig(base, -math.pi * 0.5 + rng.uniform(-0.18, 0.18), S * 0.56, 26, 2)
    draw_twig((S * 0.50, S * 0.82), -math.pi * 0.72, S * 0.44, 18, 1)
    draw_twig((S * 0.50, S * 0.80), -math.pi * 0.28, S * 0.44, 18, 1)

    # 添加细微油画笔触肌理（只在非透明区）
    arr = np.asarray(im, dtype=np.float32)
    brush = (fbm_2d(S, S, seed=seed + 99, octaves=4) - 0.5) * 26.0
    alpha_mask = (arr[:, :, 3:4] > 10).astype(np.float32)
    arr[:, :, :3] = np.clip(arr[:, :, :3] + brush[:, :, None] * alpha_mask, 0, 255)
    out = Image.fromarray(arr.astype(np.uint8)).resize((1024, 1024), Image.Resampling.LANCZOS)
    out.save(FOLIAGE_DIR / filename)


def build_monstera_leaf():
    """绘制 Lab 前景招牌的经典龟背竹裂叶（带自然裂口与穿孔 + 油画光影）。"""
    S = 1024
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = (xx - S * 0.50) / (S * 0.38)
    v = (yy - S * 0.46) / (S * 0.40)

    # 心形龟背竹叶片轮廓（上部宽圆，基部心形凹入，叶尖微垂）
    angle = np.arctan2(v, u)
    rad = np.sqrt(u * u + v * v)
    # 定制心形极坐标曲线
    r_max = 0.88 - 0.22 * np.sin(angle) + 0.12 * np.cos(2 * angle) + 0.08 * np.sin(3 * angle)
    # 叶尖拉长（底部 v > 0 方向为叶尖，或顶部 v < 0 为叶尖，这里让底部为叶柄连接、顶部为宽心叶）
    leaf = rad < r_max

    # 切出经典的放射状龟背竹裂口（左右各 4 条自然弧形裂隙）
    cut = np.zeros_like(leaf)
    for side in (-1.0, 1.0):
        for idx, (vy, tilt, width, inner_r) in enumerate([
            (-0.46, 0.35, 0.055, 0.20),
            (-0.14, 0.15, 0.068, 0.16),
            (0.18, -0.10, 0.064, 0.18),
            (0.46, -0.32, 0.052, 0.24),
        ]):
            # 裂口从外缘伸向叶脉
            du = u * side
            dy = v - (vy + tilt * (du - 0.4))
            slit = (du > inner_r) & (np.abs(dy) < width * (0.55 + 0.55 * du))
            # 裂口内端圆润
            end_cap = ((du - inner_r) ** 2 + (dy * 1.4) ** 2) < (width * 0.65) ** 2
            cut |= slit | end_cap
        # 经典穿孔（靠近中脉的椭圆形小孔）
        for hx, hy, rx, ry in [(0.24, -0.28, 0.055, 0.08), (0.28, 0.04, 0.06, 0.09)]:
            hole = (((u * side - hx) / rx) ** 2 + ((v - hy) / ry) ** 2) < 1.0
            cut |= hole

    mask = leaf & (~cut)
    # 轻微平滑掩膜边缘
    mask_im = Image.fromarray((mask.astype(np.uint8) * 255)).filter(ImageFilter.GaussianBlur(2.2))
    alpha = np.clip((np.asarray(mask_im, dtype=np.float32) - 96.0) * 2.2, 0, 255)

    # 丰富的深绿/暖阳高光油画色彩 + 放射状叶脉
    brush = fbm_2d(S, S, seed=404, octaves=4)
    # 左侧受窗光温暖发亮，右侧偏深松绿
    sun_grad = np.clip(0.55 - 0.52 * u - 0.25 * v, 0.0, 1.0)
    r = 46.0 + 62.0 * sun_grad + (brush - 0.5) * 22.0
    g = 76.0 + 70.0 * sun_grad + (brush - 0.5) * 26.0
    b = 44.0 + 32.0 * sun_grad + (brush - 0.5) * 16.0

    # 主叶脉与侧叶脉高光
    mid_vein = np.exp(-((u / 0.022) ** 2)) * (v > -0.78) * (v < 0.72)
    r += mid_vein * 42.0
    g += mid_vein * 52.0
    b += mid_vein * 24.0

    rgba = np.stack([
        np.clip(r, 0, 255),
        np.clip(g, 0, 255),
        np.clip(b, 0, 255),
        alpha,
    ], axis=-1).astype(np.uint8)
    Image.fromarray(rgba, mode="RGBA").save(FOLIAGE_DIR / "monstera-leaf.png")


def build_vine_flowers():
    """绘制长廊拱柱攀援白花藤蔓透明图（深绿叶 + 暖象牙白五瓣野蔷薇簇）。"""
    S = 2048
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    rng = random.Random(777)

    # 3 条交织蜿蜒的藤条从上垂挂向下
    vines = []
    for k, x0 in enumerate([S * 0.36, S * 0.50, S * 0.64]):
        pts = []
        for i in range(28):
            t = i / 27.0
            px = x0 + math.sin(t * math.pi * 3.1 + k * 1.4) * 115 + rng.uniform(-18, 18)
            py = 60 + t * (S - 120)
            pts.append((px, py))
        vines.append(pts)
        for i in range(len(pts) - 1):
            draw.line([pts[i], pts[i + 1]], fill=(68, 82, 52, 255), width=12)

    # 先画密集的深浅橄榄绿叶片
    greens = [(58, 78, 48, 255), (74, 96, 58, 255), (92, 114, 68, 255), (46, 64, 40, 255), (112, 128, 82, 255)]
    for pts in vines:
        for i in range(1, len(pts) - 1):
            px, py = pts[i]
            for _ in range(3):
                ang = rng.uniform(0, math.tau)
                ll = rng.uniform(90, 155)
                lw = ll * rng.uniform(0.45, 0.62)
                c = rng.choice(greens)
                v = (min(220, c[0] + 28), min(230, c[1] + 32), min(190, c[2] + 22), 220)
                _paint_leaf_polygon(draw, px + rng.uniform(-45, 45), py + rng.uniform(-35, 35), ang, ll, lw, c, v)

    # 再画簇簇暖象牙白五瓣野蔷薇/木香花（呼应效果图 4 拱柱白花藤蔓！）
    for pts in vines:
        for i in range(2, len(pts) - 2, 2):
            if rng.random() > 0.72:
                continue
            bx, by = pts[i]
            for _ in range(rng.randint(1, 2)):
                fx = bx + rng.uniform(-95, 95)
                fy = by + rng.uniform(-55, 55)
                rad = rng.uniform(34, 54)
                rot = rng.uniform(0, math.tau)
                # 5 片暖象牙白花瓣
                for p in range(5):
                    pa = rot + p * math.tau / 5.0
                    pcx = fx + math.cos(pa) * rad * 0.56
                    pcy = fy + math.sin(pa) * rad * 0.56
                    pr = rad * 0.54
                    tone = rng.randint(-10, 8)
                    pcol = (244 + tone, 236 + tone, 214 + tone, 255)
                    draw.ellipse((pcx - pr, pcy - pr, pcx + pr, pcy + pr), fill=pcol, outline=(212, 200, 174, 210), width=2)
                # 温暖淡金花蕊
                cr = rad * 0.24
                draw.ellipse((fx - cr, fy - cr, fx + cr, fy + cr), fill=(214, 176, 92, 255))
                draw.ellipse((fx - cr * 0.5, fy - cr * 0.5, fx + cr * 0.5, fy + cr * 0.5), fill=(176, 134, 62, 255))

    out = im.resize((1024, 1024), Image.Resampling.LANCZOS)
    out.save(FOLIAGE_DIR / "vine-flowers.png")


def build_lavender_clump():
    """绘制地中海紫色薰衣草与银绿细叶透明簇。"""
    S = 1024
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    rng = random.Random(512)

    base_x, base_y = S * 0.50, S * 0.92
    # 底部银绿细叶放射状丛生
    leaf_cols = [(118, 134, 108, 255), (96, 114, 88, 255), (138, 150, 124, 255), (82, 98, 76, 255)]
    for i in range(65):
        ang = -math.pi * 0.5 + rng.uniform(-0.92, 0.92)
        ll = rng.uniform(220, 420)
        sx = base_x + rng.uniform(-110, 110)
        sy = base_y + rng.uniform(-30, 10)
        _paint_leaf_polygon(draw, sx, sy, ang, ll, rng.uniform(16, 28), rng.choice(leaf_cols), (156, 168, 144, 200))

    # 38 根细长薰衣草花茎与穗状紫花
    purple_cols = [
        (132, 114, 164, 255),
        (150, 132, 182, 255),
        (114, 96, 148, 255),
        (166, 146, 194, 255),
        (102, 86, 136, 255),
    ]
    for i in range(42):
        sx = base_x + rng.uniform(-125, 125)
        sy = base_y - rng.uniform(10, 60)
        ang = -math.pi * 0.5 + rng.uniform(-0.62, 0.62)
        stem_len = rng.uniform(420, 740)
        ex = sx + math.cos(ang) * stem_len
        ey = sy + math.sin(ang) * stem_len
        draw.line([(sx, sy), (ex, ey)], fill=(116, 130, 104, 255), width=4)
        # 顶部 32% 串状小紫花蕾
        for k in range(11):
            t = 0.66 + (k / 10.0) * 0.34
            fx = sx + math.cos(ang) * (stem_len * t) + rng.uniform(-7, 7)
            fy = sy + math.sin(ang) * (stem_len * t) + rng.uniform(-5, 5)
            rx = rng.uniform(10, 17) * (1.15 - 0.45 * (k / 10.0))
            ry = rx * 1.25
            draw.ellipse((fx - rx, fy - ry, fx + rx, fy + ry), fill=rng.choice(purple_cols))

    im.save(FOLIAGE_DIR / "lavender-clump.png")


def build_lab_wall_art():
    """制作 Lab 后墙建筑透视线稿、地中海油画小稿、摊开速写本与笔记本画面。"""
    # 1. 手绘建筑透视线稿主图（1200x900，温润棉纸 + 细腻石墨建筑透视与立面线稿）
    W, H = 1200, 900
    paper = np.zeros((H, W, 3), dtype=np.float32)
    n1 = fbm_2d(H, W, seed=811, octaves=4)
    n2 = fbm_2d(H, W, seed=812, octaves=3)
    paper[:, :, 0] = 236 + (n1 - 0.5) * 18 + (n2 - 0.5) * 8
    paper[:, :, 1] = 225 + (n1 - 0.5) * 17 + (n2 - 0.5) * 7
    paper[:, :, 2] = 204 + (n1 - 0.5) * 16 + (n2 - 0.5) * 6
    im = Image.fromarray(np.clip(paper, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(im)

    ink = (76, 68, 58)
    light_ink = (138, 126, 110)
    wash = (214, 198, 172)

    # 细腻建筑轴测/透视辅助线
    for y in [180, 320, 560, 720]:
        draw.line([(70, y), (1130, y)], fill=(198, 186, 166), width=1)
    for x in [160, 420, 680, 940]:
        draw.line([(x, 80), (x, 820)], fill=(198, 186, 166), width=1)

    # 现代主义地中海庭院立面 + 透视建筑主体线稿
    # 淡淡水彩阴影底块
    draw.rectangle((190, 240, 520, 560), fill=(224, 212, 190))
    draw.rectangle((560, 310, 980, 560), fill=(218, 206, 184))
    # 建筑外框与分层屋檐（多笔微颤手绘感）
    rng = random.Random(88)

    def sketch_line(p0, p1, col=ink, w=2, passes=2):
        for _ in range(passes):
            o0 = (p0[0] + rng.uniform(-1.5, 1.5), p0[1] + rng.uniform(-1.5, 1.5))
            o1 = (p1[0] + rng.uniform(-1.5, 1.5), p1[1] + rng.uniform(-1.5, 1.5))
            draw.line([o0, o1], fill=col, width=w)

    # 主建筑立面
    sketch_line((150, 560), (1050, 560), ink, 3, 2)
    sketch_line((190, 560), (190, 220), ink, 3, 2)
    sketch_line((190, 220), (540, 220), ink, 3, 2)
    sketch_line((540, 220), (540, 560), ink, 3, 2)
    sketch_line((540, 290), (980, 290), ink, 3, 2)
    sketch_line((980, 290), (980, 560), ink, 3, 2)
    # 连续拱门立面（4个优雅半圆拱）
    for i in range(4):
        ax = 585 + i * 92
        sketch_line((ax, 560), (ax, 420), ink, 2, 2)
        sketch_line((ax + 68, 560), (ax + 68, 420), ink, 2, 2)
        draw.arc((ax, 386, ax + 68, 454), 180, 360, fill=ink, width=2)
        # 拱内细密排线阴影
        for k in range(0, 62, 6):
            draw.line([(ax + 4 + k, 412), (ax + 4 + k, 558)], fill=light_ink, width=1)
    # 左侧大面格栅窗草图
    for x in range(230, 491, 65):
        sketch_line((x, 265), (x, 515), ink, 2, 1)
    for y in range(265, 516, 83):
        sketch_line((230, y), (490, y), ink, 2, 1)
    # 屋顶透视木梁与投影线
    for i in range(12):
        bx = 555 + i * 35
        sketch_line((bx, 290), (bx - 22, 262), light_ink, 2, 1)
    # 下方平面图与尺度研究线稿
    sketch_line((190, 635), (980, 635), light_ink, 2, 1)
    sketch_line((190, 755), (980, 755), light_ink, 2, 1)
    for x in range(190, 981, 130):
        sketch_line((x, 635), (x, 755), ink, 2, 1)
        draw.arc((x + 15, 650, x + 105, 740), 0, 90, fill=light_ink, width=1)
    # 右侧手绘铅笔橄榄树速写
    sketch_line((1020, 560), (1035, 390), ink, 3, 2)
    for _ in range(26):
        cx = 1030 + rng.uniform(-65, 65)
        cy = 340 + rng.uniform(-65, 55)
        rr = rng.uniform(16, 36)
        draw.arc((cx - rr, cy - rr, cx + rr, cy + rr), 0, 310, fill=light_ink, width=2)

    im.save(LAB_ART_DIR / "arch-sketch-main.jpg", quality=92)

    # 2. 第二张竖幅建筑细部草图（拱门剖面与光影分析）
    im2 = Image.fromarray(np.clip(paper[:, :900], 0, 255).astype(np.uint8)).resize((760, 960))
    d2 = ImageDraw.Draw(im2)
    for y in range(120, 860, 90):
        d2.line([(80, y), (680, y)], fill=(202, 190, 170), width=1)
    d2.rectangle((140, 180, 620, 780), outline=ink, width=2)
    d2.arc((210, 260, 550, 600), 180, 360, fill=ink, width=3)
    d2.line([(210, 430), (210, 780)], fill=ink, width=3)
    d2.line([(550, 430), (550, 780)], fill=ink, width=3)
    # 45° 日照光线分析虚线
    for i in range(10):
        d2.line([(160 + i * 48, 190), (610, 640 - i * 32)], fill=(154, 134, 108), width=1)
    im2.save(LAB_ART_DIR / "arch-sketch-detail.jpg", quality=92)

    # 3. 从高保真油画素材中精心裁切 4 张地中海油画小稿（挂在 Lab 后墙与边柜上，风格 100% 统一！）
    horizon = Image.open(HORIZON_SRC).convert("RGB")
    hw, hh = horizon.size
    # 小稿 A：暖光地中海白屋与柏树
    horizon.crop((0, 0, int(hw * 0.42), hh)).resize((640, 520), Image.Resampling.LANCZOS).save(
        LAB_ART_DIR / "study-villa.jpg", quality=92
    )
    # 小稿 B：远山与薰衣草田
    horizon.crop((int(hw * 0.34), 0, int(hw * 0.78), hh)).resize((640, 520), Image.Resampling.LANCZOS).save(
        LAB_ART_DIR / "study-hills.jpg", quality=92
    )
    # 小稿 C & D：从大师门画母画中裁切局部建筑雕塑和庭院拱门小稿
    master = Image.open(MASTER_DOORS).convert("RGB")
    mw, mh = master.size
    col_w = mw // 5
    master.crop((col_w + 10, int(mh * 0.36), col_w * 2 - 10, int(mh * 0.96))).resize(
        (560, 640), Image.Resampling.LANCZOS
    ).save(LAB_ART_DIR / "study-modernist.jpg", quality=92)
    master.crop((col_w * 2 + 10, int(mh * 0.36), col_w * 3 - 10, int(mh * 0.96))).resize(
        (560, 640), Image.Resampling.LANCZOS
    ).save(LAB_ART_DIR / "study-arch.jpg", quality=92)

    # 4. 摊开速写本双页贴图（左页建筑草图、右页设计笔记，放在 Lab 实木大桌上）
    spread = Image.new("RGB", (1024, 680), (240, 231, 212))
    ds = ImageDraw.Draw(spread)
    # 中缝阴影
    for dx in range(-28, 29):
        shade = int(240 - 34 * math.exp(-(dx / 12.0) ** 2))
        ds.line([(512 + dx, 0), (512 + dx, 680)], fill=(shade, shade - 9, shade - 24), width=1)
    # 左页放精致微缩建筑草图
    left_sk = im.resize((440, 560), Image.Resampling.LANCZOS)
    spread.paste(left_sk, (36, 60))
    # 右页放排版优雅的设计手写草图线条与几何框
    ds.rectangle((566, 84, 966, 340), outline=(112, 100, 86), width=2)
    ds.arc((630, 125, 900, 395), 180, 360, fill=(92, 82, 70), width=2)
    for k in range(10):
        y = 385 + k * 24
        ds.line([(566, y), (940 - (k % 3) * 45, y)], fill=(138, 128, 114), width=2)
    spread.save(LAB_ART_DIR / "sketchbook-spread.jpg", quality=92)

    # 5. 笔记本电脑屏幕（温暖极简设计作品展示画面，呼应效果图 1 中屏幕里的地中海建筑画作，同时清晰融入 Actape 标识）
    scr = Image.new("RGB", (1280, 800), (242, 236, 226))
    art_hero = master.crop((col_w + 15, int(mh * 0.34), col_w * 2 - 15, int(mh * 0.90))).resize(
        (960, 680), Image.Resampling.LANCZOS
    )
    scr.paste(art_hero, (280, 76))
    dsc = ImageDraw.Draw(scr)
    # 极简左侧边栏（macOS/独立设计工具风格）
    dsc.rectangle((0, 0, 256, 800), fill=(247, 243, 236))
    dsc.line([(256, 0), (256, 800)], fill=(216, 208, 194), width=2)
    for i, c in enumerate([(204, 114, 96), (218, 178, 96), (126, 158, 118)]):
        dsc.ellipse((24 + i * 24, 24, 38 + i * 24, 38), fill=c)
    f_title = ImageFont.truetype(r"C:\Windows\Fonts\georgia.ttf", 28)
    f_small = ImageFont.truetype(r"C:\Windows\Fonts\msyhl.ttc", 18)
    dsc.text((28, 86), "Actape", font=f_title, fill=(46, 52, 46))
    dsc.text((28, 128), "Design Workflow", font=f_small, fill=(116, 108, 94))
    for i in range(6):
        y = 190 + i * 54
        fill = (232, 224, 210) if i == 0 else (242, 238, 230)
        dsc.rounded_rectangle((24, y, 230, y + 38), radius=6, fill=fill)
        dsc.rectangle((40, y + 15, 160 - (i % 3) * 20, y + 22), fill=(136, 128, 114))
    scr.save(LAB_ART_DIR / "laptop-screen.jpg", quality=94)
    print("LAB_ART_OK: architectural sketches, oil studies, sketchbook, laptop screen")


def copy_pbr_textures():
    """复制并增强 CC0 PBR 贴图包，确保 Blender Cycles 具备真实石膏、深胡桃木与树皮肌理。"""
    for folder in ("Plaster001", "Wood094"):
        src_dir = OLD_PROJ / "art-f1" / "cc0" / folder
        dst_dir = TEX_DIR / folder
        dst_dir.mkdir(exist_ok=True)
        for p in src_dir.glob("*.jpg"):
            shutil.copy2(p, dst_dir / p.name)
    bark_src = OLD_PROJ / "art-f5-2" / "bark-paint.jpg"
    if bark_src.exists():
        shutil.copy2(bark_src, TEX_DIR / "bark-paint.jpg")

    # 制作一块温暖做旧洞石/石灰岩拼接纹理（1024x1024，带有细微石材色差、气孔与柔笔触）
    S = 1024
    n1 = fbm_2d(S, S, seed=901, octaves=5)
    n2 = fbm_2d(S, S, seed=902, octaves=3)
    r = 212 + (n1 - 0.5) * 42 + (n2 - 0.5) * 22
    g = 194 + (n1 - 0.5) * 38 + (n2 - 0.5) * 18
    b = 165 + (n1 - 0.5) * 34 + (n2 - 0.5) * 16
    stone = np.stack([np.clip(r, 0, 255), np.clip(g, 0, 255), np.clip(b, 0, 255)], axis=-1).astype(np.uint8)
    Image.fromarray(stone).save(TEX_DIR / "travertine-warm.jpg", quality=92)

    # 焦糖做旧真皮贴图（用于 Lab 标志性包豪斯真皮镀铬扶手椅！）
    nl = fbm_2d(512, 512, seed=905, octaves=5)
    lr = 162 + (nl - 0.5) * 44
    lg = 92 + (nl - 0.5) * 32
    lb = 46 + (nl - 0.5) * 20
    leather = np.stack([np.clip(lr, 0, 255), np.clip(lg, 0, 255), np.clip(lb, 0, 255)], axis=-1).astype(np.uint8)
    Image.fromarray(leather).save(TEX_DIR / "cognac-leather.jpg", quality=92)
    print("TEXTURES_OK: PBR texture pack ready")


if __name__ == "__main__":
    build_doors()
    build_olive_branch("olive-branch.png", seed=2025)
    build_olive_branch("olive-branch-b.png", seed=4099)
    build_monstera_leaf()
    build_vine_flowers()
    build_lavender_clump()
    build_lab_wall_art()
    copy_pbr_textures()
    print("ALL_2D_ASSETS_COMPLETE")
