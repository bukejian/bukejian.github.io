"""Rizet Ngan · Spatial Experience 2.6
原创 2.5D 欧漫建筑插画风入口欢迎人物 3×3 Sprite Sheet 生成脚本（精修连续曲线衣袖版）。

美术规范：
- 延续 Rizet Ngan 欧洲建筑插画体系（Ligne Claire 暖炭清线 + 水粉低饱和柔和光影）
- 品牌色彩：暖象牙 #F2F0EB / 橄榄绿 #849176 / 胡桃木 #5E4738 & #8E715F / 赤陶色 #A04D3E / 暖炭 #2D2824
- 连续二次/三次贝塞尔曲线一体成型衣袖（彻底消除木偶式关节折缝！）
- 松弛自然的建筑师打招呼挥手姿态（肘部自然下垂微弯、前臂轻抬至肩颊旁柔和左右摆手）
- Chrome 原生 omitBackground 透明渲染 9 帧 512×512 高清透明帧，拼合为 1536×1536 3×3 Sprite Sheet
"""
import base64
import json
import math
import shutil
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
from PIL import Image
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "avatar"
OUT_DIR.mkdir(parents=True, exist_ok=True)
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def rot_pt(ox, oy, length, deg):
    """以 (ox, oy) 为原点，0° 指向正下方 (+Y)，正角度顺时针向左偏转（朝画面左侧 -X）。"""
    rad = math.radians(deg)
    return ox - math.sin(rad) * length, oy + math.cos(rad) * length


def perp(dx, dy, width):
    ln = math.hypot(dx, dy) or 1.0
    return (-dy / ln) * width, (dx / ln) * width


def build_smooth_arm_svg(upper_deg, fore_abs_deg, hand_abs_deg):
    """用连续贝塞尔曲线一体成型绘制自然衣袖、挽起袖口与优雅手掌，绝无关节生硬折断。"""
    # 肩关节起点（画面左侧）
    sx, sy = 221.0, 152.0
    upper_len = 56.0
    fore_len = 54.0

    ex, ey = rot_pt(sx, sy, upper_len, upper_deg)
    wx, wy = rot_pt(ex, ey, fore_len, fore_abs_deg)

    # 计算上臂、肘部、腕部两侧轮廓法线
    u_dx, u_dy = ex - sx, ey - sy
    f_dx, f_dy = wx - ex, wy - ey
    # 肘部平均切向，用于平滑过渡
    avg_dx = u_dx / (math.hypot(u_dx, u_dy) or 1) + f_dx / (math.hypot(f_dx, f_dy) or 1)
    avg_dy = u_dy / (math.hypot(u_dx, u_dy) or 1) + f_dy / (math.hypot(f_dx, f_dy) or 1)

    s_nx, s_ny = perp(u_dx, u_dy, 11.2)
    e_nx, e_ny = perp(avg_dx, avg_dy, 10.0)
    w_nx, w_ny = perp(f_dx, f_dy, 8.2)

    # 轮廓 A 侧（外侧）与 B 侧（内侧）
    sa_x, sa_y = sx + s_nx, sy + s_ny
    sb_x, sb_y = sx - s_nx, sy - s_ny
    ea_x, ea_y = ex + e_nx, ey + e_ny
    eb_x, eb_y = ex - e_nx, ey - e_ny
    wa_x, wa_y = wx + w_nx, wy + w_ny
    wb_x, wb_y = wx - w_nx, wy - w_ny

    # 袖口位置（腕部回缩 9px）
    cuff_t = 0.84
    cx = ex + f_dx * cuff_t
    cy = ey + f_dy * cuff_t
    ca_x, ca_y = cx + w_nx * 1.05, cy + w_ny * 1.05
    cb_x, cb_y = cx - w_nx * 1.05, cy - w_ny * 1.05

    # 肘部柔和折痕短线（严格取二次贝塞尔真实曲线上的内侧中点，绝不漂出衣袖轮廓外）
    bend = abs(fore_abs_deg - upper_deg)
    crease_op = min(0.55, max(0.0, (bend - 18.0) / 110.0))
    mid_in_x = 0.25 * sb_x + 0.5 * eb_x + 0.25 * wb_x
    mid_in_y = 0.25 * sb_y + 0.5 * eb_y + 0.25 * wb_y
    mid_c_x = 0.25 * sx + 0.5 * ex + 0.25 * wx
    mid_c_y = 0.25 * sy + 0.5 * ey + 0.25 * wy
    cr_x1 = mid_in_x + (mid_c_x - mid_in_x) * 0.18
    cr_y1 = mid_in_y + (mid_c_y - mid_in_y) * 0.18
    cr_x2 = mid_in_x + (mid_c_x - mid_in_x) * 0.85
    cr_y2 = mid_in_y + (mid_c_y - mid_in_y) * 0.85

    # 高光线沿衣袖受光侧
    hl_sx = sx - s_nx * 0.55
    hl_sy = sy - s_ny * 0.55
    hl_ex = ex - e_nx * 0.55
    hl_ey = ey - e_ny * 0.55
    hl_wx = cx - w_nx * 0.50
    hl_wy = cy - w_ny * 0.50

    # 手掌朝向：以手腕 (wx, wy) 为中心，沿 hand_abs_deg 伸展（0° 向下，180° 向上）
    # SVG rotate 顺时针为正，而我们的 rot_pt 定义 0°=(0,+1), 90°=(-1,0), 180°=(0,-1) 正好与 SVG rotate(+deg) 一致！
    return f"""
      <g id="wavingArm">
        <!-- 连续曲线一体成型衣袖（肩→肘→腕流畅圆润过渡） -->
        <path d="M {sa_x:.1f} {sa_y:.1f}
                 Q {ea_x:.1f} {ea_y:.1f}, {wa_x:.1f} {wa_y:.1f}
                 L {wb_x:.1f} {wb_y:.1f}
                 Q {eb_x:.1f} {eb_y:.1f}, {sb_x:.1f} {sb_y:.1f}
                 C {sx - 4:.1f} {sy - 11:.1f}, {sx + 8:.1f} {sy - 10:.1f}, {sa_x:.1f} {sa_y:.1f} Z"
              fill="url(#jacketMain)" stroke-width="2.05"/>
        <!-- 衣袖柔和日光高光带 -->
        <path d="M {hl_sx:.1f} {hl_sy:.1f} Q {hl_ex:.1f} {hl_ey:.1f}, {hl_wx:.1f} {hl_wy:.1f}"
              fill="none" stroke="#B4C1A2" stroke-width="1.45" opacity="0.52"/>
        <!-- 肘弯自然布料褶皱短线（严格位于衣袖内部） -->
        <line x1="{cr_x1:.1f}" y1="{cr_y1:.1f}" x2="{cr_x2:.1f}" y2="{cr_y2:.1f}"
              stroke="#535F48" stroke-width="1.25" opacity="{crease_op:.2f}"/>
        <!-- 挽起的暖象牙亚麻袖口 -->
        <path d="M {ca_x:.1f} {ca_y:.1f} L {wa_x:.1f} {wa_y:.1f} L {wb_x:.1f} {wb_y:.1f} L {cb_x:.1f} {cb_y:.1f} Z"
              fill="#EFEAE0" stroke-width="1.65"/>

        <!-- 优雅舒展的手掌与自然五指 -->
        <g transform="translate({wx:.1f}, {wy:.1f}) rotate({hand_abs_deg:.1f})">
          <path d="M -5.8 -1 L 5.8 -1 C 8.4 4, 10.2 11, 9.2 17 C 8.0 21.5, 4.4 23.5, 0 23.5 C -5.2 23.5, -8.8 20.5, -9.0 15.2 C -9.2 9.5, -7.5 3.5, -5.8 -1 Z"
                fill="url(#skinGrad)" stroke-width="1.8"/>
          <!-- 大拇指（内侧） -->
          <path d="M 6.5 4 C 12.2 6, 15.0 10.5, 14.0 14.8 C 13.0 17.5, 9.6 17.5, 7.6 14.0"
                fill="url(#skinGrad)" stroke-width="1.65"/>
          <!-- 四指自然微并微张 -->
          <path d="M 6.2 16.5 C 7.6 24.5, 7.6 31.8, 5.8 34.4 C 4.2 35.8, 2.4 34.2, 2.6 29.5 L 2.8 21.5"
                fill="url(#skinGrad)" stroke-width="1.45"/>
          <path d="M 2.4 18.2 C 3.0 26.8, 2.4 34.8, 0.4 36.8 C -1.4 37.6, -2.8 35.5, -2.2 30.2 L -1.8 21.5"
                fill="url(#skinGrad)" stroke-width="1.45"/>
          <path d="M -1.8 18.0 C -2.0 25.8, -3.0 33.2, -4.8 34.8 C -6.4 35.2, -7.4 32.8, -6.4 27.5 L -5.5 20.2"
                fill="url(#skinGrad)" stroke-width="1.45"/>
          <path d="M -5.6 15.6 C -6.8 22.0, -8.4 27.4, -10.0 28.4 C -11.4 28.5, -12.0 25.8, -10.4 21.2 L -8.4 15.0"
                fill="url(#skinGrad)" stroke-width="1.4"/>
        </g>
      </g>
    """


# 9 帧自然克制挥手关键帧：
# (upper_deg, fore_abs_deg, hand_abs_deg, head_tilt_deg, torso_lean_deg, breath_y, smile_lift, left_arm_deg)
# 角度体系：0° 垂直向下，90° 水平向左，180° 垂直向上（155°-195° 是在肩颊旁自然温和挥手的黄金区间！）
KEYFRAMES = [
    # 0: 沉稳松弛的自然站姿（挥手完成后回到此帧）
    (10.0,   14.0,   16.0,  0.0,  0.0,  0.0, 0.05, -6.5),
    # 1: 轻柔起臂（肘部微外展，前臂自然抬起）
    (36.0,   88.0,  102.0, -0.8, -0.4, -0.7, 0.35, -7.2),
    # 2: 举至肩侧展开迎客
    (58.0,  156.0,  166.0, -1.8, -0.9, -1.4, 0.80, -8.0),
    # 3: 柔和向内轻摆
    (62.0,  184.0,  196.0, -1.3, -0.7, -1.7, 0.95, -7.8),
    # 4: 向外舒展轻摆（最具亲和力峰点）
    (56.0,  148.0,  156.0, -2.3, -1.1, -1.9, 1.00, -8.4),
    # 5: 再次柔和向内轻摆
    (61.0,  182.0,  193.0, -1.4, -0.7, -1.6, 0.95, -7.9),
    # 6: 轻幅外展收势
    (54.0,  152.0,  160.0, -1.7, -0.8, -1.2, 0.78, -7.6),
    # 7: 从容放下过渡
    (32.0,   76.0,   86.0, -0.6, -0.3, -0.5, 0.30, -7.0),
    # 8: 回到松弛自然站姿（微呼吸，与 0 帧平滑衔接）
    (11.5,   16.0,   18.0, -0.1, -0.1, -0.3, 0.08, -6.6),
]


def build_frame_svg(idx: int, params: tuple) -> str:
    upper_deg, fore_abs_deg, hand_abs_deg, head_tilt, torso_lean, breath_y, smile_lift, left_arm_deg = params
    mouth_cy = -21.2 + smile_lift * 2.0
    eye_scale_y = 1.0 - smile_lift * 0.14
    coat_sway = torso_lean * 0.9
    arm_svg = build_smooth_arm_svg(upper_deg, fore_abs_deg, hand_abs_deg)

    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="skinGrad" x1="0.85" y1="0.1" x2="0.15" y2="0.95">
      <stop offset="0%" stop-color="#F2D7C0"/>
      <stop offset="56%" stop-color="#E4BEA0"/>
      <stop offset="100%" stop-color="#CFA282"/>
    </linearGradient>
    <linearGradient id="skinShadow" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#D9AE8E"/>
      <stop offset="100%" stop-color="#C49675"/>
    </linearGradient>
    <linearGradient id="hairGrad" x1="0.7" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="#453C36"/>
      <stop offset="55%" stop-color="#2E2926"/>
      <stop offset="100%" stop-color="#211D1B"/>
    </linearGradient>
    <linearGradient id="jacketMain" x1="0.85" y1="0.08" x2="0.12" y2="0.95">
      <stop offset="0%" stop-color="#96A388"/>
      <stop offset="48%" stop-color="#849176"/>
      <stop offset="100%" stop-color="#6A765E"/>
    </linearGradient>
    <linearGradient id="jacketDark" x1="0.8" y1="0" x2="0.1" y2="1">
      <stop offset="0%" stop-color="#7C896F"/>
      <stop offset="100%" stop-color="#5E6A53"/>
    </linearGradient>
    <linearGradient id="shirtIvory" x1="0.8" y1="0" x2="0.15" y2="1">
      <stop offset="0%" stop-color="#F8F5EE"/>
      <stop offset="65%" stop-color="#ECE7DC"/>
      <stop offset="100%" stop-color="#DAD3C4"/>
    </linearGradient>
    <linearGradient id="trouserGrad" x1="0.85" y1="0.05" x2="0.15" y2="0.95">
      <stop offset="0%" stop-color="#725948"/>
      <stop offset="52%" stop-color="#5E4738"/>
      <stop offset="100%" stop-color="#473529"/>
    </linearGradient>
    <linearGradient id="trouserBack" x1="0.8" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="#5A4436"/>
      <stop offset="100%" stop-color="#3F2E24"/>
    </linearGradient>
    <linearGradient id="shoeTerra" x1="0.7" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="#AA6B56"/>
      <stop offset="60%" stop-color="#8A523F"/>
      <stop offset="100%" stop-color="#683B2C"/>
    </linearGradient>
    <linearGradient id="collarAccent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#B06150"/>
      <stop offset="100%" stop-color="#91483A"/>
    </linearGradient>
    <filter id="paperGrain" x="-6%" y="-6%" width="112%" height="112%">
      <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="2" seed="14" result="noise"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0.25  0 0 0 0 0.21  0 0 0 0 0.17  0 0 0 0.042 0" in="noise" result="tinted"/>
      <feComposite in="tinted" in2="SourceGraphic" operator="atop"/>
    </filter>
  </defs>

  <g filter="url(#paperGrain)" stroke="#2D2824" stroke-linecap="round" stroke-linejoin="round">

    <!-- ==================== 1. 下半身（成熟建筑站姿，脚底稳固于 y=482） ==================== -->
    <g id="legs">
      <!-- 画面右侧后承重腿 -->
      <path d="M 267 278 L 296 278 C 300 326, 299 376, 295 458 L 270 458 C 268 394, 267 336, 265 282 Z"
            fill="url(#trouserBack)" stroke-width="2.05"/>
      <path d="M 274 366 Q 284 370 294 364" fill="none" stroke="#36271F" stroke-width="1.3" opacity="0.62"/>

      <!-- 右脚赤陶麂皮鞋 -->
      <path d="M 270 456 L 295 456 C 299 463, 309 470, 312 475 C 314 479, 310 482, 301 482 L 269 482 C 266 482, 266 477, 268 468 Z"
            fill="url(#shoeTerra)" stroke-width="2.05"/>
      <path d="M 268 478.5 L 311 478.5" fill="none" stroke="#E5DEC9" stroke-width="1.9" opacity="0.82"/>
      <path d="M 268 481.5 L 310 481.5" fill="none" stroke="#2D2824" stroke-width="1.5"/>

      <!-- 画面左侧主承重腿（微自然分立，呈现轻盈优雅的建筑师站姿） -->
      <path d="M 227 276 L 266 276 L 263 356 C 261 398, 258 430, 254 460 L 226 460 C 223 414, 222 356, 224 286 Z"
            fill="url(#trouserGrad)" stroke-width="2.05"/>
      <path d="M 242 292 C 240 346, 239 402, 238 455" fill="none" stroke="#8C715E" stroke-width="1.55" opacity="0.50"/>
      <path d="M 230 372 Q 243 376 257 370" fill="none" stroke="#3B2B21" stroke-width="1.3" opacity="0.52"/>

      <!-- 左脚赤陶麂皮鞋 -->
      <path d="M 225 458 L 254 458 C 255 467, 255 475, 253 481 C 251 483, 217 483, 211 481 C 206 479, 207 473, 215 468 C 221 465, 224 461, 225 458 Z"
            fill="url(#shoeTerra)" stroke-width="2.05"/>
      <path d="M 210 478.5 L 253 478.5" fill="none" stroke="#E5DEC9" stroke-width="1.9" opacity="0.82"/>
      <path d="M 210 482 L 253 482" fill="none" stroke="#2D2824" stroke-width="1.5"/>
      <path d="M 225 454 L 255 454" fill="none" stroke="#3B2B21" stroke-width="1.25" opacity="0.7"/>
      <path d="M 270 452 L 296 452" fill="none" stroke="#33241C" stroke-width="1.25" opacity="0.7"/>
    </g>

    <!-- ==================== 2. 上半身（柔和圆润肩线 + 轻呼吸微动） ==================== -->
    <g id="upperBody" transform="translate(0, {breath_y:.2f}) rotate({torso_lean:.2f}, 260, 276)">

      <!-- 画面右侧手臂（角色左臂，自然轻垂于身侧） -->
      <g id="rightSideArm" transform="rotate({left_arm_deg:.2f}, 298, 152)">
        <path d="M 292 146 C 309 149, 319 167, 321 206 C 322 232, 319 257, 314 275 L 294 272 C 296 244, 297 212, 291 170 Z"
              fill="url(#jacketMain)" stroke-width="2.05"/>
        <path d="M 295 266 L 314 269" fill="none" stroke="#4D5744" stroke-width="1.4" opacity="0.72"/>
        <path d="M 311 168 C 316 196, 317 228, 313 262" fill="none" stroke="#B2BF9F" stroke-width="1.45" opacity="0.54"/>
        <path d="M 296 273 L 313 275 C 315 286, 313 298, 307 304 C 303 307, 297 304, 296 297 C 294 290, 294 281, 296 273 Z"
              fill="url(#skinGrad)" stroke-width="1.85"/>
        <path d="M 304 287 C 304 294, 303 298, 302 302" fill="none" stroke="#A67C5E" stroke-width="1.1" opacity="0.68"/>
      </g>

      <!-- 挥手手臂（放于外套左衣襟边缘底层，由肩线自然延出，无缝衔接！） -->
      {arm_svg}

      <!-- 躯干暖象牙针织内搭 + 胡桃木腰带 -->
      <path d="M 228 144 C 246 135, 274 135, 294 145 L 296 280 L 226 280 Z"
            fill="url(#shirtIvory)" stroke-width="2.0"/>
      <path d="M 245 140 Q 261 156 277 140" fill="none" stroke="#B8AFA0" stroke-width="1.75"/>
      <rect x="227" y="266" width="69" height="10" rx="2" fill="#4C382B" stroke-width="1.65"/>
      <rect x="255" y="265" width="12" height="12" rx="1.5" fill="#AC8B5C" stroke-width="1.45"/>

      <!-- 橄榄绿亚麻工装外套（左右敞开衣襟，圆润肩线覆盖上臂起端） -->
      <path d="M 244 139 C 235 140, 226 143, 221 147 C 216 178, 215 230, {213 + coat_sway:.1f} 298 L {247 + coat_sway * 0.5:.1f} 298 C 248 242, 248 188, 247 148 Z"
            fill="url(#jacketDark)" stroke-width="2.05"/>
      <path d="M 278 139 C 287 140, 296 143, 300 148 C 305 180, 306 232, {309 + coat_sway:.1f} 299 L {273 + coat_sway * 0.5:.1f} 299 C 274 242, 275 188, 275 148 Z"
            fill="url(#jacketMain)" stroke-width="2.05"/>
      <!-- 翻领 -->
      <path d="M 244 139 L 235 159 L 247 174" fill="#768469" stroke-width="1.65"/>
      <path d="M 278 139 L 288 159 L 275 174" fill="#95A287" stroke-width="1.65"/>
      <!-- 建筑师胸袋 + 赤陶笔帽 + 贴袋 -->
      <rect x="280" y="182" width="17" height="20" rx="2" fill="#7D8A6F" stroke-width="1.45"/>
      <line x1="286" y1="175" x2="286" y2="184" stroke="url(#collarAccent)" stroke-width="3.0"/>
      <rect x="218" y="242" width="21" height="27" rx="2.5" fill="#636F58" stroke-width="1.45"/>
      <rect x="281" y="242" width="21" height="27" rx="2.5" fill="#78866B" stroke-width="1.45"/>
      <circle cx="281" cy="216" r="2.2" fill="#4A382B" stroke-width="1.15"/>
      <circle cx="281" cy="236" r="2.2" fill="#4A382B" stroke-width="1.15"/>
      <path d="M 297 152 C 302 186, 304 238, 306 293" fill="none" stroke="#B6C3A4" stroke-width="1.45" opacity="0.56"/>

      <!-- ==================== 3. 颈部与头部（微调 7.5 头身成熟自然比例） ==================== -->
      <g id="headGroup" transform="translate(261, 138) rotate({head_tilt:.2f})">
        <!-- 颈部（适度紧凑自然） -->
        <path d="M -10.5 3 L -10.5 -14 L 10.5 -14 L 10.5 4 C 5.5 10.5, -5.5 10.5, -10.5 3 Z"
              fill="url(#skinShadow)" stroke-width="1.85"/>
        <path d="M -9.5 -10 Q 0 -2 9.5 -10" fill="#B78A6C" stroke="none" opacity="0.52"/>

        <!-- 双耳 -->
        <path d="M -21 -40 C -25 -40, -26 -31, -23 -26 C -21 -24, -19 -25, -19 -28" fill="url(#skinGrad)" stroke-width="1.65"/>
        <path d="M 21 -40 C 25 -40, 26 -31, 23 -26 C 21 -24, 19 -25, 19 -28" fill="url(#skinGrad)" stroke-width="1.65"/>

        <!-- 脸部轮廓 -->
        <path d="M -21.5 -46 C -22.5 -66, -15 -78, 0 -78 C 15.5 -78, 22.5 -66, 21.5 -46 C 20.5 -29, 14.5 -18, 5.8 -12 C 2 -10, -2 -10, -5.8 -12 C -14.5 -18, -20.5 -29, -21.5 -46 Z"
              fill="url(#skinGrad)" stroke-width="1.95"/>
        <path d="M -19.5 -44 C -18.5 -29, -12.5 -19, -4 -13 C -9.5 -18, -13.5 -28, -14.5 -44 Z"
              fill="#C99878" stroke="none" opacity="0.32"/>

        <!-- 利落短发 -->
        <path d="M -22.5 -43 C -25.5 -56, -23.5 -73, -12 -80 C -3 -85, 11 -84, 19.5 -76 C 26.5 -69, 25.5 -54, 22.5 -42 C 20.5 -51, 17.5 -59, 11.5 -63 C 4.5 -60, -6 -60, -13.5 -64 C -18.5 -59, -20.5 -51, -22.5 -43 Z"
              fill="url(#hairGrad)" stroke-width="1.95"/>
        <path d="M -11.5 -72 C -4 -68, 6 -68, 13.5 -72" fill="none" stroke="#5A5048" stroke-width="1.5" opacity="0.62"/>
        <path d="M -6 -63 C -2 -58, 4 -57, 9 -62" fill="none" stroke="#2D2824" stroke-width="1.4"/>

        <!-- 眉、温润建筑师细框眼镜、眼、鼻、自然微笑 -->
        <path d="M -14.5 -50 Q -8.8 -52.2 -4 -50.2" fill="none" stroke="#2D2824" stroke-width="1.75"/>
        <path d="M 4 -50.2 Q 8.8 -52.2 14.5 -50" fill="none" stroke="#2D2824" stroke-width="1.75"/>
        <rect x="-17" y="-45.5" width="14" height="10" rx="3" fill="rgba(255,252,246,0.16)" stroke="#4E3B2E" stroke-width="1.3"/>
        <rect x="3" y="-45.5" width="14" height="10" rx="3" fill="rgba(255,252,246,0.16)" stroke="#4E3B2E" stroke-width="1.3"/>
        <path d="M -3 -41 Q 0 -42.2 3 -41" fill="none" stroke="#4E3B2E" stroke-width="1.25"/>
        <line x1="-21.5" y1="-41" x2="-17" y2="-41" stroke="#4E3B2E" stroke-width="1.15"/>
        <line x1="17" y1="-41" x2="21.5" y2="-41" stroke="#4E3B2E" stroke-width="1.15"/>

        <ellipse cx="-10" cy="-40.5" rx="2.0" ry="{2.0 * eye_scale_y:.2f}" fill="#26221F" stroke="none"/>
        <ellipse cx="10" cy="-40.5" rx="2.0" ry="{2.0 * eye_scale_y:.2f}" fill="#26221F" stroke="none"/>
        <circle cx="-9.3" cy="-41.2" r="0.62" fill="#F8F5EE" stroke="none"/>
        <circle cx="10.7" cy="-41.2" r="0.62" fill="#F8F5EE" stroke="none"/>

        <path d="M 0 -41.5 L -1.1 -31.2 Q 0.5 -30.0 2.3 -31.2" fill="none" stroke="#7D5942" stroke-width="1.3"/>
        <path d="M -6.5 -23.5 Q 0 {mouth_cy:.2f} 6.5 -23.5" fill="none" stroke="#6E4436" stroke-width="1.7"/>
      </g>
    </g>
  </g>
</svg>"""


def render_spritesheet():
    tmp_dir = Path(tempfile.mkdtemp(prefix="rizet-avatar-"))
    profile_dir = tmp_dir / "chrome-profile"
    profile_dir.mkdir(parents=True, exist_ok=True)
    proc = None
    ws = None
    try:
        proc = subprocess.Popen(
            [
                CHROME, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
                f"--user-data-dir={profile_dir}", "--no-first-run", "--window-size=512,512", "about:blank",
            ],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        pf = profile_dir / "DevToolsActivePort"
        dp = None
        for _ in range(80):
            if pf.exists():
                lines = pf.read_text(encoding="utf-8").splitlines()
                if lines and lines[0].strip().isdigit():
                    dp = lines[0].strip()
                    break
            time.sleep(0.15)
        if not dp:
            raise RuntimeError("Chrome DevToolsActivePort timeout")

        tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{dp}/json/list"))
        tab = next(t for t in tabs if t["type"] == "page")
        ws = websocket.create_connection(tab["webSocketDebuggerUrl"], timeout=30, suppress_origin=True)
        seq = 0

        def call(method, params=None):
            nonlocal seq
            seq += 1
            cid = seq
            ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
            while True:
                msg = json.loads(ws.recv())
                if msg.get("id") == cid:
                    return msg.get("result", {})

        call("Page.enable")
        call("Emulation.setDeviceMetricsOverride", {
            "width": 512, "height": 512, "deviceScaleFactor": 1, "mobile": False,
        })
        call("Emulation.setDefaultBackgroundColorOverride", {
            "color": {"r": 0, "g": 0, "b": 0, "a": 0},
        })

        sheet = Image.new("RGBA", (1536, 1536), (0, 0, 0, 0))
        for idx, params in enumerate(KEYFRAMES):
            svg = build_frame_svg(idx, params)
            html_file = tmp_dir / f"frame_{idx}.html"
            html_file.write_text(
                f"<!doctype html><html><body style='margin:0;padding:0;background:transparent;overflow:hidden;'>{svg}</body></html>",
                encoding="utf-8",
            )
            call("Page.navigate", {"url": html_file.as_uri()})
            time.sleep(0.16)
            shot = call("Page.captureScreenshot", {"format": "png", "omitBackground": True})
            frame_png = tmp_dir / f"frame_{idx}.png"
            frame_png.write_bytes(base64.b64decode(shot["data"]))
            im = Image.open(frame_png).convert("RGBA")
            if im.size != (512, 512):
                im = im.resize((512, 512), Image.LANCZOS)
            col = idx % 3
            row = idx // 3
            sheet.paste(im, (col * 512, row * 512))
            if idx == 4:
                im.save(OUT_DIR / "host-welcome-preview-f4.png")

        out_path = OUT_DIR / "host-welcome-sheet.png"
        sheet.save(out_path, optimize=True)
        print(f"AVATAR_SHEET_OK: {out_path} ({out_path.stat().st_size // 1024} KB)")
    finally:
        if ws:
            try:
                ws.close()
            except Exception:
                pass
        if proc:
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                pass
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    render_spritesheet()
