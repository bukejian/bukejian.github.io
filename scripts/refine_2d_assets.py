"""精修龟背竹有机叶片与建筑师手绘两点透视线稿。"""
from pathlib import Path
import math
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
FOLIAGE_DIR = ROOT / "assets" / "foliage"
LAB_ART_DIR = ROOT / "assets" / "lab-art"


def fbm_2d(h, w, seed=1, octaves=4):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for i in range(octaves):
        gh = max(4, h // (2 ** (octaves - i + 2)))
        gw = max(4, w // (2 ** (octaves - i + 2)))
        grid = rng.random((gh, gw), dtype=np.float32)
        im = Image.fromarray((grid * 255).astype(np.uint8)).resize((w, h), Image.Resampling.BICUBIC)
        acc += (np.asarray(im, dtype=np.float32) / 255.0) * amp
        norm += amp
        amp *= 0.5
    return acc / norm


def rebuild_monstera():
    """用多片自然弧形裂瓣合成真实不对称油画龟背竹大叶。"""
    S = 2048
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)

    # 先画中脉心部叶片（柔和心形核心，连接所有裂瓣）
    cx, cy_base = S * 0.50, S * 0.78
    # 略微弯曲的叶柄与主脉坐标函数
    def mid_pt(t):
        # t in [0, 1] 从叶基到叶尖
        x = cx + math.sin(t * math.pi) * 28.0
        y = cy_base - t * (S * 0.68)
        return x, y

    # 绘制一片圆润饱满的有机裂瓣
    def draw_lobe(t0, t1, side, reach, droop, col):
        p0 = mid_pt(t0)
        p1 = mid_pt(t1)
        # 裂瓣外端略带弧度垂落
        pts = []
        steps = 18
        # 上缘
        for i in range(steps + 1):
            u = i / steps
            # 从 p1 向外伸展并略微下弯
            x = p1[0] + side * (u * reach)
            y = p1[1] - math.sin(u * math.pi * 0.85) * 48 + (u ** 1.7) * droop
            pts.append((x, y))
        # 圆润叶尖过渡
        tip_x = p1[0] + side * reach
        tip_y = p1[1] + droop
        bot_tip_x = p0[0] + side * (reach * 0.94)
        bot_tip_y = p0[1] + droop * 0.92 + 12
        for k in range(1, 7):
            a = k / 7.0
            bx = tip_x * (1 - a) + bot_tip_x * a + side * math.sin(a * math.pi) * 32
            by = tip_y * (1 - a) + bot_tip_y * a
            pts.append((bx, by))
        # 下缘回程
        for i in range(steps, -1, -1):
            u = i / steps
            x = p0[0] + side * (u * reach * 0.94)
            y = p0[1] + (u ** 1.5) * (droop * 0.92 + 12) + math.sin(u * math.pi) * 18
            pts.append((x, y))
        draw.polygon(pts, fill=col)

    # 先画叶柄
    draw.line([(cx + 12, S * 0.96), (cx + 4, cy_base + 20)], fill=(64, 92, 52, 255), width=26)

    # 顶叶（优雅宽圆收尖）
    top_pts = []
    for i in range(41):
        a = -math.pi * 0.5 + (i / 40.0 - 0.5) * math.pi * 1.45
        rr = 310 + 45 * math.cos(2 * a)
        px = cx + 22 + math.cos(a) * rr * 0.95
        py = S * 0.25 + math.sin(a) * rr * 0.82
        top_pts.append((px, py))
    draw.polygon(top_pts, fill=(56, 88, 48, 255))

    # 中心融合区（连接主脉）
    draw.ellipse((cx - 190, S * 0.22, cx + 215, S * 0.80), fill=(52, 84, 46, 255))

    # 左右各 4 组不对称自然裂瓣
    left_lobes = [
        (0.06, 0.22, 470, 75, (48, 80, 44, 255)),
        (0.28, 0.44, 610, 45, (58, 92, 50, 255)),
        (0.50, 0.66, 580, -25, (68, 102, 56, 255)),
        (0.71, 0.86, 440, -85, (74, 108, 60, 255)),
    ]
    right_lobes = [
        (0.04, 0.19, 440, 82, (44, 72, 40, 255)),
        (0.25, 0.41, 590, 52, (52, 84, 46, 255)),
        (0.47, 0.63, 600, -15, (60, 92, 50, 255)),
        (0.69, 0.84, 455, -78, (64, 98, 54, 255)),
    ]
    for t0, t1, r, dr, c in left_lobes:
        draw_lobe(t0, t1, -1, r, dr, c)
    for t0, t1, r, dr, c in right_lobes:
        draw_lobe(t0, t1, 1, r, dr, c)

    # 抠出自然水滴形穿孔（少量、不对称）
    arr = np.asarray(im, dtype=np.float32)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    for hx, hy, rx, ry, rot in [
        (cx - 165, S * 0.44, 34, 52, 0.25),
        (cx + 178, S * 0.52, 32, 48, -0.22),
        (cx - 140, S * 0.61, 26, 38, 0.18),
    ]:
        dx, dy = xx - hx, yy - hy
        u = dx * math.cos(rot) - dy * math.sin(rot)
        v = dx * math.sin(rot) + dy * math.cos(rot)
        d = (u / rx) ** 2 + (v / ry) ** 2
        hole = np.clip((d - 0.88) / 0.22, 0.0, 1.0)
        arr[:, :, 3] *= hole

    # 叠加阳光渐变与油画笔触肌理
    brush = fbm_2d(S, S, seed=418, octaves=4)
    sun = np.clip(0.65 - (xx / S) * 0.55 - (yy / S) * 0.28, 0.0, 1.0)
    mask = (arr[:, :, 3:4] > 20).astype(np.float32)
    arr[:, :, 0] = np.clip(arr[:, :, 0] + sun * 46 + (brush - 0.5) * 28, 0, 255)
    arr[:, :, 1] = np.clip(arr[:, :, 1] + sun * 54 + (brush - 0.5) * 32, 0, 255)
    arr[:, :, 2] = np.clip(arr[:, :, 2] + sun * 22 + (brush - 0.5) * 18, 0, 255)

    out = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    # 在最后画清晰自然的主叶脉与分支侧脉
    d = ImageDraw.Draw(out)
    spine = [mid_pt(i / 20.0) for i in range(21)]
    for i in range(len(spine) - 1):
        w = max(4, int(18 * (1.0 - 0.72 * i / 20.0)))
        d.line([spine[i], spine[i + 1]], fill=(108, 138, 76, 235), width=w)
    for t0, t1, r, dr, _ in left_lobes:
        tm = (t0 + t1) * 0.5
        p = mid_pt(tm)
        d.line([p, (p[0] - r * 0.78, p[1] + dr * 0.72)], fill=(104, 134, 74, 190), width=6)
    for t0, t1, r, dr, _ in right_lobes:
        tm = (t0 + t1) * 0.5
        p = mid_pt(tm)
        d.line([p, (p[0] + r * 0.78, p[1] + dr * 0.72)], fill=(92, 122, 66, 180), width=6)

    out.resize((1024, 1024), Image.Resampling.LANCZOS).save(FOLIAGE_DIR / "monstera-leaf.png")
    print("MONSTERA_REBUILT")


def rebuild_arch_sketch():
    """重绘更具建筑师手绘功力的两点透视长廊建筑铅笔草图。"""
    W, H = 1280, 960
    n1 = fbm_2d(H, W, seed=821, octaves=4)
    paper = np.zeros((H, W, 3), dtype=np.float32)
    paper[:, :, 0] = 238 + (n1 - 0.5) * 18
    paper[:, :, 1] = 228 + (n1 - 0.5) * 17
    paper[:, :, 2] = 207 + (n1 - 0.5) * 16
    im = Image.fromarray(np.clip(paper, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(im)
    rng = random.Random(2026)

    ink = (66, 58, 49)
    mid = (118, 106, 92)
    faint = (176, 164, 146)

    def hand(p0, p1, col=ink, w=2, n=2):
        for _ in range(n):
            a = (p0[0] + rng.uniform(-1.4, 1.4), p0[1] + rng.uniform(-1.4, 1.4))
            b = (p1[0] + rng.uniform(-1.4, 1.4), p1[1] + rng.uniform(-1.4, 1.4))
            draw.line([a, b], fill=col, width=w)

    # 两点透视地平线与灭点
    hy = 520
    vp_l, vp_r = (-160, hy), (1460, hy)
    hand((60, hy), (1220, hy), faint, 1, 1)

    # 建筑透视主体（左侧高耸现代主义体块 + 右侧连绵拱廊翼楼）
    def lerp_pt(a, b, t):
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)

    # 淡彩阴影块（模拟建筑师马克笔/水彩轻扫）
    draw.polygon([(180, 260), (540, 175), (540, 610), (180, 560)], fill=(224, 212, 191))
    draw.polygon([(540, 175), (1090, 325), (1090, 565), (540, 610)], fill=(232, 222, 202))
    # 地面投影淡彩
    draw.polygon([(180, 560), (540, 610), (1090, 565), (1180, 640), (95, 650)], fill=(219, 208, 188))

    # 主建筑轮廓（多笔石墨手绘延出线）
    hand((160, 265), (565, 168), ink, 3, 2)
    hand((520, 170), (1115, 332), ink, 3, 2)
    hand((180, 235), (180, 585), ink, 3, 2)
    hand((540, 155), (540, 635), ink, 3, 2)
    hand((1090, 315), (1090, 580), ink, 2, 2)
    hand((160, 558), (560, 613), ink, 3, 2)
    hand((525, 612), (1120, 562), ink, 3, 2)

    # 左侧立面落地格栅窗（透视收敛）
    for i in range(5):
        t = 0.14 + i * 0.18
        top = lerp_pt((180, 295), (540, 225), t)
        bot = lerp_pt((180, 535), (540, 580), t)
        hand(top, bot, ink, 2, 2)
    for j in range(4):
        s = j / 3.0
        p0 = lerp_pt((230, 285), (230, 542), s)
        p1 = lerp_pt((490, 235), (490, 574), s)
        hand(p0, p1, mid, 2, 1)

    # 右侧立面 5 个透视渐小圆拱
    for k in range(5):
        t0 = 0.08 + k * 0.175
        t1 = t0 + 0.125
        tm = (t0 + t1) * 0.5
        b0 = lerp_pt((540, 608), (1090, 565), t0)
        b1 = lerp_pt((540, 608), (1090, 565), t1)
        s0 = lerp_pt((540, 380), (1090, 415), t0)
        s1 = lerp_pt((540, 380), (1090, 415), t1)
        apex = lerp_pt((540, 310), (1090, 375), tm)
        hand(b0, s0, ink, 2, 2)
        hand(b1, s1, ink, 2, 2)
        # 透视拱弧
        arc_pts = []
        for u in range(13):
            a = u / 12.0
            px = (1 - a) ** 2 * s0[0] + 2 * (1 - a) * a * apex[0] + a ** 2 * s1[0]
            py = (1 - a) ** 2 * s0[1] + 2 * (1 - a) * a * apex[1] + a ** 2 * s1[1]
            arc_pts.append((px, py))
        for u in range(len(arc_pts) - 1):
            hand(arc_pts[u], arc_pts[u + 1], ink, 2, 1)
        # 拱洞内细密建筑斜排线阴影
        for h_i in range(6):
            frac = 0.14 + h_i * 0.13
            px = b0[0] + (b1[0] - b0[0]) * frac
            py_top = s0[1] + (s1[1] - s0[1]) * frac - 12
            py_bot = b0[1] + (b1[1] - b0[1]) * frac
            draw.line([(px, py_top), (px, py_bot)], fill=mid, width=1)

    # 建筑上方与下方细腻标尺线、剖面线稿和手绘柏树
    for cx, ch in [(1135, 195), (1170, 160), (125, 155)]:
        hand((cx, 565), (cx, 565 - ch), mid, 2, 1)
        for u in range(18):
            yy = 550 - u * (ch / 19.0)
            ww = math.sin((u / 18.0) * math.pi) * 20
            draw.line([(cx - ww, yy), (cx + ww, yy - 6)], fill=mid, width=1)

    # 下方细密剖面比例草图
    hand((180, 740), (1090, 740), faint, 1, 1)
    hand((180, 820), (1090, 820), faint, 1, 1)
    for x in range(220, 1060, 84):
        hand((x, 740), (x, 820), mid, 1, 1)
        hand((x - 10, 755), (x + 10, 755), mid, 1, 1)

    im.save(LAB_ART_DIR / "arch-sketch-main.jpg", quality=93)
    print("ARCH_SKETCH_REBUILT")


if __name__ == "__main__":
    rebuild_monstera()
    rebuild_arch_sketch()
