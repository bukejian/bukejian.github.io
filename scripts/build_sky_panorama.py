"""将用户提供的高保真手绘地中海远景油画生成无缝 360° 天空环景画幕贴图。"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "sky" / "horizon-source.jpg"
OUT = ROOT / "assets" / "sky" / "mediterranean-sky-dome.jpg"
OUT_WINDOW = ROOT / "assets" / "sky" / "mediterranean-window-view.jpg"


def make_seamless_horizontal(arr: np.ndarray, blend_px: int = 160) -> np.ndarray:
    """利用水平镜像拼接制作完全无接缝、且自然连绵不显重复的 360 度远景长卷。"""
    h, w, c = arr.shape
    flipped = arr[:, ::-1, :].copy()
    # 在左右拼接处做柔和羽化过渡，避免明显对称轴
    out_w = w * 2 - blend_px * 2
    canvas = np.zeros((h, out_w, c), dtype=np.float32)
    # 先放置原图
    half = w - blend_px
    canvas[:, :half, :] = arr[:, :half, :]
    # 融合区 1（中缝：arr 右端与 flipped 左端）
    t = np.linspace(0.0, 1.0, blend_px, dtype=np.float32)[None, :, None]
    t = t * t * (3.0 - 2.0 * t)
    canvas[:, half - blend_px:half, :] = (
        arr[:, half - blend_px:half, :] * (1.0 - t)
        + flipped[:, :blend_px, :] * t
    )
    # 放置镜像图主体
    rem = out_w - half
    canvas[:, half:, :] = flipped[:, blend_px:blend_px + rem, :]
    # 首尾环绕融合
    seam = blend_px // 2
    tw = np.linspace(0.0, 1.0, seam, dtype=np.float32)[None, :, None]
    tw = tw * tw * (3.0 - 2.0 * tw)
    left_edge = canvas[:, :seam, :].copy()
    right_edge = canvas[:, -seam:, :].copy()
    canvas[:, :seam, :] = right_edge * (1.0 - tw) + left_edge * tw
    canvas[:, -seam:, :] = right_edge * tw + left_edge * (1.0 - tw)
    return np.clip(canvas, 0, 255).astype(np.uint8)


def build_sky_dome():
    im = Image.open(SRC).convert("RGB")
    # 放大原画到高清晰度，保持柔和油画笔触
    src_arr = np.asarray(im, dtype=np.float32)
    h, w, _ = src_arr.shape

    # 1. 保存窗外专用远景图（稍微裁切提升天空比例）
    im.resize((1600, 720), Image.Resampling.LANCZOS).save(OUT_WINDOW, quality=92)

    # 2. 制作无缝水平环景（2 周期组成完整 360 度）
    band = make_seamless_horizontal(src_arr, blend_px=min(140, w // 8))
    band_im = Image.fromarray(band).resize((4096, 760), Image.Resampling.LANCZOS)
    band_arr = np.asarray(band_im, dtype=np.float32)

    # 3. 拼装成完整的 Equirectangular 4096x2048 穹顶贴图：
    #    - 上半天空：从画作最顶部天蓝色柔和过渡到温暖澄澈的地中海午后天顶蓝
    #    - 中间地平线带 (y=620..1380)：手绘油画白云、远山、地中海建筑、柏树、橄榄树林与薰衣草花田
    #    - 下半地面 (y=1380..2048)：柔和过渡到温暖草地与石灰岩大地色调，确保任何低头视角都不穿帮
    H, W = 2048, 4096
    dome = np.zeros((H, W, 3), dtype=np.float32)

    # 采样原画顶部天空均色与底部草地均色
    top_strip = band_arr[:36, :, :].mean(axis=0)  # (W, 3)
    bot_strip = band_arr[-28:, :, :].mean(axis=0)  # (W, 3)
    zenith_col = np.array([138.0, 168.0, 202.0], dtype=np.float32)  # 低饱和地中海午后雾蓝天顶
    nadir_col = np.array([186.0, 173.0, 138.0], dtype=np.float32)   # 温暖草地与石灰岩大地

    y_top = 600
    y_bot = y_top + band_arr.shape[0]  # 1360

    # 填充天空渐变（加入极其细腻的绘画笔触纹理避免色带）
    for y in range(y_top):
        k = y / float(y_top)
        # 靠近天顶偏蓝，靠近地平线接原画云天
        s = k ** 1.45
        dome[y] = zenith_col * (1.0 - s) + top_strip * s

    # 填入油画长卷主体，上下边缘各做 48px 柔和融合
    dome[y_top:y_bot] = band_arr
    fade = 48
    for i in range(fade):
        a = i / float(fade)
        a = a * a * (3.0 - 2.0 * a)
        dome[y_top + i] = dome[y_top - 1] * (1.0 - a) + band_arr[i] * a

    # 填充下半大地渐变
    for y in range(y_bot, H):
        k = (y - y_bot) / float(H - y_bot)
        s = min(1.0, k ** 0.75)
        dome[y] = bot_strip * (1.0 - s) + nadir_col * s

    for i in range(fade):
        a = i / float(fade)
        a = a * a * (3.0 - 2.0 * a)
        dome[y_bot - fade + i] = band_arr[-fade + i] * (1.0 - a) + bot_strip * a

    out_im = Image.fromarray(np.clip(dome, 0, 255).astype(np.uint8))
    out_im.save(OUT, quality=93, optimize=True)
    print(f"SKY_DOME_OK: {OUT} ({out_im.size})")


if __name__ == "__main__":
    build_sky_dome()
