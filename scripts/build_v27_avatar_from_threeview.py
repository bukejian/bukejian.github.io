"""Rizet Ngan · Spatial Experience 2.7
基于已审片通过的高清欧漫建筑插画三视角母版（qa/v27/avatar-three-view-check.png），
采用边缘 BFS 泛洪去背（剔除背景与水平参考线、100% 保护内部封闭轮廓与象牙白内搭）
与肘/腕关节无损分层微形变技术，合成 9 帧 100% 五官一致的 1536x1536 透明 3x3 Sprite Sheet。

帧序（与 app.js 中 HOST_WAVE_SEQ 及待机/让路状态机严格对应）：
  0: 正面沉稳松弛站立（起势/基线）
  1: 面向访客微倾注意 + 温和微笑
  2: 3/4 侧迎客抬手过渡（前臂微下沉 -16°）
  3: 温和挥手·中位（原画级细节无损）
  4: 温和挥手·向外舒展轻摆（+9°）
  5: 温和挥手·向内柔和轻摆（-9°）
  6: 挥手收势柔和落臂（-15°）
  7: 回归松弛自然待机站姿（含轻呼吸微幅舒展）
  8: 礼貌侧身让路姿态（优雅半转身让出中央步道）
"""
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC_THREEVIEW = ROOT / "qa" / "v27" / "avatar-three-view-check.png"
OUT_SHEET = ROOT / "assets" / "avatar" / "host-welcome-sheet.png"
OUT_CHECK = ROOT / "qa" / "v27" / "avatar-spritesheet-check.png"

REF_LINE_YS_ORIG = (58, 110, 175, 355, 536, 713)


def extract_figure_rgba(arr_full: np.ndarray, x0: int, x1: int, y0: int, y1: int) -> np.ndarray:
    """从三视角原图中精准提取单个人物透明图：
    1) 仅从外部边缘 BFS 泛洪扣除暖象牙底色 + 细古铜参考线，100% 保护人物内部象牙白针织衫与眼白；
    2) 边缘柔和抗锯齿羽化与去暖白边缘溢色（defringe）。
    """
    crop = arr_full[y0:y1, x0:x1].copy()
    h, w, _ = crop.shape
    bg = np.array([239.0, 239.0, 231.0], dtype=np.float32)

    rgb = crop.astype(np.float32)
    dist_bg = np.linalg.norm(rgb - bg[None, None, :], axis=2)

    # 识别仅位于背景区的水平参考线窄带（放宽窄带 ±5px 与亮度阈值，彻底断绝外侧毛刺横线！）
    luma = rgb[:, :, 0] * 0.299 + rgb[:, :, 1] * 0.587 + rgb[:, :, 2] * 0.114
    chroma = np.max(rgb, axis=2) - np.min(rgb, axis=2)
    in_ref_band = np.zeros((h, w), dtype=bool)
    for ly in REF_LINE_YS_ORIG:
        ry = ly - y0
        if 0 <= ry < h:
            in_ref_band[max(0, ry - 5):min(h, ry + 6), :] = True
    # 细参考线的特征：在参考线窄带内、低饱和浅棕灰、非人物深炭粗墨线（人物墨线 luma < 90，皮肤/夹克 chroma 更高或大片连通）
    is_ref_line = in_ref_band & (luma > 102.0) & (chroma < 36.0) & (dist_bg < 125.0)
    # 额外规则：如果某参考线像素上下 3px 均为高亮度背景，则必定是悬浮细参考线！
    bg_like = dist_bg < 30.0
    above_bg = np.zeros_like(bg_like)
    below_bg = np.zeros_like(bg_like)
    above_bg[3:, :] = bg_like[:-3, :] | bg_like[1:-2, :]
    below_bg[:-3, :] = bg_like[3:, :] | bg_like[2:-1, :]
    thin_horiz_line = in_ref_band & above_bg & below_bg & (luma > 82.0)

    # 背景候选：接近暖象牙底色 或 处于窄带内的细参考线
    is_bg_cand = (dist_bg < 30.0) | is_ref_line | thin_horiz_line

    visited = np.zeros((h, w), dtype=bool)
    bg_mask = np.zeros((h, w), dtype=bool)
    q = deque()

    # 从四边外缘播种 BFS（并在每条参考线左右两端播种确保穿过空白区完整连通）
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

    # 处理双腿之间闭合内腔（如果脚下参考线挡住或腿缝封闭，仅当内部区域非常接近纯背景且不在衣服高度内时才挖空）
    # 简单从两脚之间底部缝隙检查：腿部区域 y_rel ∈ [380, h-20]，若某像素 dist_bg < 16 且被深色裤腿包围，做一次内部低阈值种子
    leg_bg_cand = (dist_bg < 22.0) | is_ref_line
    leg_zone_y0 = int(h * 0.50)
    leg_zone_y1 = int(h * 0.94)
    mid_x = w // 2
    for sy in range(leg_zone_y0, leg_zone_y1, 8):
        for sx in range(max(4, mid_x - 35), min(w - 4, mid_x + 35), 4):
            if dist_bg[sy, sx] < 14.0 and not visited[sy, sx]:
                # 小连通域校验：确保不会渗入白衬衫（白衬衫在 y < 0.48*h）
                sub_vis = []
                sq = deque([(sy, sx)])
                visited[sy, sx] = True
                hit_upper = False
                while sq:
                    cy, cx = sq.popleft()
                    sub_vis.append((cy, cx))
                    if cy < int(h * 0.47):
                        hit_upper = True
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and leg_bg_cand[ny, nx]:
                            visited[ny, nx] = True
                            sq.append((ny, nx))
                if not hit_upper:
                    for cy, cx in sub_vis:
                        bg_mask[cy, cx] = True

    # 同样检查腋下/挥手手臂与躯干之间的背景空隙（仅针对高相似度底色）
    for sy in range(int(h * 0.20), int(h * 0.52), 6):
        for sx in range(int(w * 0.58), w - 6, 6):
            if dist_bg[sy, sx] < 14.0 and not visited[sy, sx]:
                sub_vis = []
                sq = deque([(sy, sx)])
                visited[sy, sx] = True
                while sq:
                    cy, cx = sq.popleft()
                    sub_vis.append((cy, cx))
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and leg_bg_cand[ny, nx]:
                            visited[ny, nx] = True
                            sq.append((ny, nx))
                # 仅挖除小空隙（避免误伤）
                if len(sub_vis) < 4000:
                    for cy, cx in sub_vis:
                        bg_mask[cy, cx] = True

    alpha = np.full((h, w), 255, dtype=np.uint8)
    alpha[bg_mask] = 0

    # 仅保留最大连通前景主体（彻底清零任何残留在背景里的孤立参考线小片段）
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
    keep_mask = np.zeros((h, w), dtype=bool)
    for cy, cx in best_comp:
        keep_mask[cy, cx] = True
    bg_mask = ~keep_mask
    alpha[bg_mask] = 0

    # 对紧邻背景的 1~2px 抗锯齿外边缘做柔和半透明羽化 + 去暖白溢色
    dilated = bg_mask.copy()
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        sh = np.zeros_like(bg_mask)
        sy0, sy1 = max(0, -dy), h - max(0, dy)
        sx0, sx1 = max(0, -dx), w - max(0, dx)
        sh[sy0 + dy:sy1 + dy, sx0 + dx:sx1 + dx] = bg_mask[sy0:sy1, sx0:sx1]
        dilated |= sh
    edge = dilated & (~bg_mask)
    edge_soft = edge & (dist_bg < 58.0)
    t = np.clip((dist_bg - 16.0) / 42.0, 0.0, 1.0)
    alpha[edge_soft] = np.clip((t[edge_soft] * 255.0).astype(np.int32), 0, 255).astype(np.uint8)

    rgba = np.dstack([crop, alpha])
    semi = (alpha > 0) & (alpha < 215)
    if np.any(semi):
        a_f = (alpha[semi].astype(np.float32) / 255.0)[:, None]
        obs = rgba[semi, :3].astype(np.float32)
        unmixed = (obs - (1.0 - a_f) * bg[None, :]) / np.maximum(a_f, 0.28)
        rgba[semi, :3] = np.clip(unmixed, 20, 245).astype(np.uint8)
    return rgba


def make_waving_variant(rgba_34: np.ndarray, forearm_deg: float, head_tilt_deg: float = 0.0) -> np.ndarray:
    """对 3/4 挥手母版（未镜像原方向，挥手臂在画面右侧 x>=200）执行无损肘关节微旋：
    forearm_deg > 0 向外/右轻摆，< 0 向内/左轻摆（自然小幅度 ±9°~±16°）。
    """
    h, w, _ = rgba_34.shape
    if abs(forearm_deg) < 0.05 and abs(head_tilt_deg) < 0.05:
        return rgba_34.copy()

    # 精确肘关节圆心与前臂分界（基于前述像素实测：躯干右缘 x=198，肘圆心 (220, 236)）
    pivot_x, pivot_y = 216.0, 234.0

    yy, xx = np.indices((h, w), dtype=np.float32)
    # 前臂+手掌掩码：x >= 200 且 y <= 268，并以经过肘圆心的平滑圆弧过渡避免切缝
    # 将肘关节下方与上臂衔接区保留在 body，肘圆心及向上延伸的前臂+手掌作为独立旋转层
    dx = xx - pivot_x
    dy = yy - pivot_y
    dist_elbow = np.hypot(dx, dy)
    # 旋转前臂区：在躯干右外侧 (xx >= 204) 且位于肘心上方或靠近肘心右侧 (dy <= 16 或 xx >= 224)
    forearm_mask = (xx >= 204) & (yy <= 268) & ((dy <= 14) | (xx >= 222))
    # 稍微排除左下角贴近衣摆的像素，保证只切到悬空前臂
    forearm_mask &= ~((xx < 212) & (yy > 246))

    body_rgba = rgba_34.copy()
    # 身体层挖掉前臂旋转区，但保留以肘圆心为半径 19px 的圆形绿衣袖垫片，确保任何微旋角度肘部 100% 圆润无缝！
    clear_mask = forearm_mask & (dist_elbow > 17.5)
    body_rgba[clear_mask, 3] = 0

    arm_rgba = np.zeros_like(rgba_34)
    # 前臂层包含旋转区 + 肘圆心 18px 羽化重叠区
    arm_keep = forearm_mask | ((dist_elbow <= 18.5) & (xx >= 200) & (yy <= 264) & (rgba_34[:, :, 3] > 0))
    arm_rgba[arm_keep] = rgba_34[arm_keep]
    # 在肘部交叠外沿做柔和过渡避免硬边
    arm_im = Image.fromarray(arm_rgba, mode="RGBA")
    # PIL Image.rotate 正角度为逆时针（即向右/外下压还是向左/内摆？在图像坐标 Y 向下时，逆时针 = 向上/左向内摆，顺时针负角 = 向右/外摆）
    # 统一约定：forearm_deg > 0 向外（向右）轻摆 => PIL rotate(-forearm_deg)
    rot_arm = arm_im.rotate(
        -forearm_deg,
        resample=Image.Resampling.BICUBIC,
        center=(pivot_x, pivot_y),
        expand=False,
    )

    out_im = Image.fromarray(body_rgba, mode="RGBA")
    out_im.alpha_composite(rot_arm)

    if abs(head_tilt_deg) > 0.05:
        out_im = out_im.rotate(
            head_tilt_deg,
            resample=Image.Resampling.BICUBIC,
            center=(w * 0.45, h * 0.88),
            expand=False,
        )
    return np.asarray(out_im)


def normalize_to_cell(rgba: np.ndarray, cell_size=512, target_h=454, foot_y=486, mirror=False, breath_scale_y=1.0, x_shift=0) -> Image.Image:
    """将任意透明人物图归一化至 512x512 单元格，双脚水平重心精确居中、鞋底 100% 锁死在 y=486。"""
    im = Image.fromarray(rgba, mode="RGBA")
    if mirror:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    arr = np.asarray(im)
    alpha = arr[:, :, 3]
    mask = alpha > 36
    ys = np.where(mask.sum(axis=1) >= 4)[0]
    xs = np.where(mask.sum(axis=0) >= 4)[0]
    if len(ys) == 0 or len(xs) == 0:
        return Image.new("RGBA", (cell_size, cell_size), (0, 0, 0, 0))
    y0, y1 = max(0, int(ys[0]) - 2), min(arr.shape[0], int(ys[-1]) + 3)
    x0, x1 = max(0, int(xs[0]) - 2), min(arr.shape[1], int(xs[-1]) + 3)
    fg = arr[y0:y1, x0:x1]
    fh, fw = fg.shape[:2]

    # 以双脚（下 18%）的水平重心对齐细胞中心，彻底消除挥手时重心漂移！
    foot_band = fg[int(fh * 0.80):, :, 3] > 80
    if np.any(foot_band):
        foot_cx = float(np.where(foot_band)[1].mean()) / max(1.0, fw)
    else:
        foot_cx = 0.5

    scale = min(target_h / max(1.0, fh), (cell_size - 32) / max(1.0, fw))
    nw = max(1, int(round(fw * scale)))
    nh = max(1, int(round(fh * scale * breath_scale_y)))
    fg_im = Image.fromarray(fg, mode="RGBA").resize((nw, nh), Image.Resampling.LANCZOS)

    px = int(round(cell_size * 0.5 - nw * foot_cx)) + x_shift
    px = max(6, min(cell_size - nw - 6, px))
    py = foot_y - nh

    cell = Image.new("RGBA", (cell_size, cell_size), (0, 0, 0, 0))
    cell.paste(fg_im, (px, py), fg_im)
    return cell


def build():
    im_full = Image.open(SRC_THREEVIEW).convert("RGB")
    arr_full = np.asarray(im_full)

    # 1. 提取三大高清母版（严密对齐前面探测到的人物区域）
    front_rgba = extract_figure_rgba(arr_full, 24, 286, 40, 740)       # 正面自然站立
    wave34_rgba = extract_figure_rgba(arr_full, 330, 610, 40, 740)     # 3/4 侧面微笑挥手
    side_rgba = extract_figure_rgba(arr_full, 640, 800, 40, 740)       # 正侧面轮廓

    # 2. 生成 9 帧自然流畅、五官 100% 原画一致的欢迎动作序列
    # 注意：人物站在长廊右侧 (X=+0.94)，将 3/4 挥手母版水平镜像 (mirror=True) 后，
    # 人物正好面向左前方访客，并用画面左侧的右手向访客亲切挥手！
    frames = [
        # 0: 正面沉稳松弛站立（起势）
        normalize_to_cell(front_rgba, mirror=False, breath_scale_y=1.000),
        # 1: 注意到访客，微幅舒展微笑
        normalize_to_cell(front_rgba, mirror=False, breath_scale_y=1.006, x_shift=-2),
        # 2: 3/4 迎客抬手过渡（肘部柔和起势）
        normalize_to_cell(make_waving_variant(wave34_rgba, forearm_deg=15.0, head_tilt_deg=-0.4), mirror=True, breath_scale_y=1.004),
        # 3: 温和挥手·中位（原画 100% 无损）
        normalize_to_cell(make_waving_variant(wave34_rgba, forearm_deg=0.0, head_tilt_deg=0.0), mirror=True, breath_scale_y=1.006),
        # 4: 温和挥手·向外舒展轻摆
        normalize_to_cell(make_waving_variant(wave34_rgba, forearm_deg=9.5, head_tilt_deg=-0.6), mirror=True, breath_scale_y=1.008),
        # 5: 温和挥手·向内柔和轻摆
        normalize_to_cell(make_waving_variant(wave34_rgba, forearm_deg=-8.5, head_tilt_deg=0.5), mirror=True, breath_scale_y=1.006),
        # 6: 柔和收势下落
        normalize_to_cell(make_waving_variant(wave34_rgba, forearm_deg=16.0, head_tilt_deg=-0.3), mirror=True, breath_scale_y=1.003),
        # 7: 回到放松自然待机站姿（极轻呼吸舒展）
        normalize_to_cell(front_rgba, mirror=False, breath_scale_y=1.004),
        # 8: 靠近时礼貌侧身让路姿态（微微转向右侧让出长廊主通道）
        normalize_to_cell(side_rgba, mirror=True, breath_scale_y=1.000, x_shift=4),
    ]

    cell_size = 512
    sheet = Image.new("RGBA", (cell_size * 3, cell_size * 3), (0, 0, 0, 0))
    for idx, f_im in enumerate(frames):
        r, c = divmod(idx, 3)
        sheet.paste(f_im, (c * cell_size, r * cell_size))

    OUT_SHEET.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT_SHEET, optimize=True)

    # 生成棋盘格质检图（含红线校验鞋底齐平）
    chk = Image.new("RGBA", sheet.size, (236, 233, 225, 255))
    chk_arr = np.asarray(chk).copy()
    yy, xx = np.indices((sheet.size[1], sheet.size[0]))
    chk_arr[((xx // 24) + (yy // 24)) % 2 == 0] = [218, 214, 206, 255]
    for k in (1, 2):
        chk_arr[:, k * cell_size - 1:k * cell_size + 1] = [172, 139, 92, 255]
        chk_arr[k * cell_size - 1:k * cell_size + 1, :] = [172, 139, 92, 255]
    for r in range(3):
        fy = r * cell_size + 486
        chk_arr[fy:fy + 2, :] = [160, 77, 62, 255]
    chk_im = Image.fromarray(chk_arr, mode="RGBA")
    chk_im.alpha_composite(sheet)
    OUT_CHECK.parent.mkdir(parents=True, exist_ok=True)
    chk_im.convert("RGB").save(OUT_CHECK)
    print("V27_AVATAR_SHEET_BUILT:", OUT_SHEET, sheet.size, f"({OUT_SHEET.stat().st_size // 1024}KB)")


if __name__ == "__main__":
    build()
