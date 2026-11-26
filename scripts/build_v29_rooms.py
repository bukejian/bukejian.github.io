"""Rizet Ngan · Spatial Experience 2.9
4 大空间（零跨室重复）3D 重装与 Cycles OptiX 烘焙总管脚本：
1. 01 / LAB & WORKS · 造物工坊（12m 双开间旗舰室：打通 Work 北半区 y=7..13 与 Lab 南半区 y=1..7，中置 3.1m 胡桃木包边现代主义圆拱过道）
   -> 独立保存 scenes/lab/lab-v29-master.blend，烘焙导出 scenes/lab/{architecture,furniture,roof,direct}.glb + manifest.json
2. 02 / WRITING · 思考庭院（撤除重复产品海报，北主墙与东翼双展碑升级为 3 篇原创深度长文展碑，保留 6 张思考卡与干景净空）
   -> 独立保存 scenes/courtyard/courtyard-v29-master.blend，烘焙导出 scenes/courtyard/{architecture,furniture,direct}.glb + manifest.json
3. 03 / NOTES · 产品拆解室（6 本封面朝外独立杂志 100% 专职外部 AI 产品拆解与体验测评）
   -> 独立保存 scenes/notes/notes-v29-master.blend，烘焙导出 scenes/notes/{architecture,furniture,roof,direct}.glb + manifest.json
4. 04 / ABOUT · 关于我（中央主画幅换装 2.9 同源 3D 哑光主理人肖像 about-3d-portrait-hero.png）
   -> 独立保存 scenes/about/about-v29-master.blend，烘焙导出 scenes/about/{architecture,furniture,roof,direct}.glb + manifest.json

资产保护规则：
- 绝不覆写任何历史 *-v24-master.blend / *-v27-master.blend / *-v28-master.blend！
- 用法：E:\\个人网站\\rizet-e2-blender-env\\Scripts\\python.exe scripts/build_v29_rooms.py [assets|lab|courtyard|notes|about|all]
"""
from pathlib import Path
import sys
import math
import random
import time
import json
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import build_lab_studio as lab_base
import build_v28_work_and_about as wa_base
import build_v24_garden as garden_base
import build_v24_rooms as rooms_base

TEX = ROOT / "assets" / "textures"
FOLIAGE = ROOT / "assets" / "foliage"
LAB_ART = ROOT / "assets" / "lab-art"
POSTERS = ROOT / "assets" / "posters-v24"
ROOMS_V24 = ROOT / "assets" / "rooms-v24"
ROOMS_V28 = ROOT / "assets" / "rooms-v28"
ROOMS_V29 = ROOT / "assets" / "rooms-v29"
SKY_IMG = ROOT / "assets" / "sky" / "mediterranean-sky-dome.jpg"
FONT_SERIF = ROOT / "assets" / "fonts" / "InstrumentSerif-Regular.ttf"
FONT_SANS = ROOT / "assets" / "fonts" / "InstrumentSans-Regular.ttf"
FONT_ZH = Path(r"C:\Windows\Fonts\msyh.ttc")
FONT_ZH_BOLD = Path(r"C:\Windows\Fonts\msyhbd.ttc")

ROOMS_V29.mkdir(parents=True, exist_ok=True)
QA_V29 = ROOT / "qa" / "v29"
QA_V29.mkdir(parents=True, exist_ok=True)


def load_font(path: Path, size: int):
    try:
        if path.exists():
            return ImageFont.truetype(str(path), size)
    except Exception:
        pass
    return ImageFont.load_default()


def add_subtle_paper_grain(im: Image.Image, strength=5.0, seed=29):
    rng = np.random.default_rng(seed)
    arr = np.asarray(im, dtype=np.float32)
    noise = rng.normal(0.0, strength, arr.shape[:2])[..., None]
    arr = np.clip(arr + noise, 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def generate_v29_graphics():
    """生成 02 思考庭院 3 张原创深度文章展碑图 + 03 产品拆解 3 张新杂志封面图（编辑出版物高级质感）。"""
    # === A. 02 / WRITING · 3 篇原创深度长文展碑 ===
    # 1. 北端主展墙大横幅（1200 x 840）：《从对话框到工作台》
    W, H = 1200, 840
    im = Image.new("RGB", (W, H), (244, 240, 232))
    d = ImageDraw.Draw(im)
    # 顶部炭灰细眉带 + 古铜细线
    d.rectangle([0, 0, W, 86], fill=(42, 38, 34))
    d.rectangle([0, 86, W, 90], fill=(172, 139, 92))
    f_tag = load_font(FONT_SANS, 22)
    f_en = load_font(FONT_SERIF, 58)
    f_zh_xl = load_font(FONT_ZH_BOLD, 66)
    f_zh_sub = load_font(FONT_ZH, 29)
    f_body = load_font(FONT_ZH, 24)
    f_sm = load_font(FONT_SANS, 19)

    d.text((64, 30), "ESSAY 01  /  AI INTERACTION ARCHITECTURE", fill=(214, 189, 148), font=f_tag)
    d.text((W - 260, 32), "RIZET NGAN · WRITING", fill=(184, 178, 168), font=f_sm)

    # 左侧大标题与核心论点
    d.text((68, 138), "From Chatbox to Workbench", fill=(140, 108, 68), font=f_en)
    d.text((68, 224), "从对话框到工作台", fill=(34, 31, 28), font=f_zh_xl)
    d.text((68, 314), "当模型能力逼近上限，决定产品壁垒的是上下文结构与工作流载体。", fill=(94, 86, 76), font=f_zh_sub)
    d.line([(68, 376), (620, 376)], fill=(172, 139, 92), width=2)

    # 下半部极简建筑示意图：左侧单线对话框 -> 右侧三栏结构化工作台
    # 左框 Chatbox
    d.rounded_rectangle([68, 424, 390, 742], radius=10, fill=(235, 229, 218), outline=(188, 179, 165), width=2)
    d.text((94, 448), "01 · 线性对话流", fill=(110, 102, 92), font=f_body)
    for idx_b, (by, bw, col) in enumerate([(506, 210, (216, 209, 196)), (566, 248, (206, 198, 184)), (626, 190, (216, 209, 196))]):
        d.rounded_rectangle([94, by, 94 + bw, by + 38], radius=8, fill=col)
    d.text((94, 690), "上下文易失 · 难定位修改", fill=(145, 92, 76), font=load_font(FONT_ZH, 20))

    # 箭头
    d.line([(416, 582), (492, 582)], fill=(172, 139, 92), width=4)
    d.polygon([(508, 582), (486, 568), (486, 596)], fill=(172, 139, 92))

    # 右框 Structured Workbench
    d.rounded_rectangle([534, 424, 1132, 742], radius=10, fill=(250, 247, 241), outline=(92, 82, 70), width=2)
    d.text((560, 448), "02 · 锚点式结构化工作台 (Structured Canvas)", fill=(40, 36, 32), font=f_body)
    # 三栏卡片：原文锚点 / 推理链 / 实时产物
    cols_spec = [
        (560, 730, "原文锚点", (228, 234, 223), (84, 104, 78)),
        (746, 916, "可控推演", (241, 230, 214), (146, 108, 62)),
        (932, 1104, "持久产物", (224, 231, 240), (61, 93, 133)),
    ]
    for x0, x1, lbl, bgc, acc in cols_spec:
        d.rounded_rectangle([x0, 498, x1, 676], radius=8, fill=bgc, outline=acc, width=2)
        d.text((x0 + 18, 514), lbl, fill=acc, font=load_font(FONT_ZH_BOLD, 21))
        for ly in (556, 588, 620):
            d.rectangle([x0 + 18, ly, x1 - 24, ly + 12], fill=(255, 255, 255))
    d.text((560, 694), "人负责判断与取舍 · AI 负责结构展开与局部重写", fill=(68, 92, 68), font=load_font(FONT_ZH, 21))

    # 页脚
    d.text((68, 784), "点击展碑阅读完整深度文章  ·  约 6 分钟", fill=(122, 114, 102), font=load_font(FONT_ZH, 20))
    im = add_subtle_paper_grain(im, 4.0, 291)
    im.save(ROOMS_V29 / "writing-essay-workbench.png", optimize=True)

    # 2 & 3. 东翼双展碑竖版（860 x 1180）
    vertical_essays = [
        (
            "writing-essay-trust.png",
            "ESSAY 02  /  AGENT DESIGN",
            "Trust & Control",
            "Agent 时代的\n信任设计",
            "为什么「可解释、可中断、可回滚」\n比「端到端全自动」更决定留存",
            (61, 93, 133),
            (236, 240, 245),
            ["01 · 意图透明而非黑盒魔法", "02 · 关键决策节点人工确认", "03 · 错误成本低且随时可回退"],
            "点击展碑阅读全文 · 约 5 分钟",
        ),
        (
            "writing-essay-vibe.png",
            "ESSAY 03  /  PM WORKFLOW",
            "Vibe Coding & PM",
            "Vibe Coding 下\n产品经理新工作流",
            "从画静态原型到 48 小时跑通\n可交互真产品验证闭环",
            (152, 80, 62),
            (246, 237, 231),
            ["01 · 用真实运行原型替代长篇 PRD", "02 · 快速验证高不确定性 AI 边界", "03 · 工程理解力成为核心审美杠杆"],
            "点击展碑阅读研究报告 · 约 7 分钟",
        ),
    ]
    for fname, tag, en_title, zh_title, sub, acc_rgb, panel_rgb, bullets, foot in vertical_essays:
        W, H = 860, 1180
        im = Image.new("RGB", (W, H), (244, 240, 233))
        d = ImageDraw.Draw(im)
        d.rectangle([0, 0, W, 76], fill=(42, 38, 34))
        d.rectangle([0, 76, W, 80], fill=(172, 139, 92))
        d.text((54, 25), tag, fill=(214, 189, 148), font=load_font(FONT_SANS, 21))

        d.text((54, 128), en_title, fill=acc_rgb, font=load_font(FONT_SERIF, 62))
        d.multiline_text((54, 218), zh_title, fill=(32, 29, 26), font=load_font(FONT_ZH_BOLD, 62), spacing=18)
        d.multiline_text((54, 404), sub, fill=(92, 85, 76), font=load_font(FONT_ZH, 28), spacing=14)
        d.line([(54, 514), (W - 54, 514)], fill=(172, 139, 92), width=2)

        # 中央极简建筑图谱面板
        d.rounded_rectangle([54, 558, W - 54, 1026], radius=12, fill=panel_rgb, outline=acc_rgb, width=2)
        d.text((88, 592), "KEY THESES", fill=acc_rgb, font=load_font(FONT_SANS, 20))
        d.text((228, 590), "·  核心论点", fill=acc_rgb, font=load_font(FONT_ZH_BOLD, 21))
        for idx_b, btxt in enumerate(bullets):
            by = 656 + idx_b * 110
            d.rounded_rectangle([88, by, W - 88, by + 78], radius=8, fill=(252, 250, 246), outline=(212, 206, 195), width=1)
            d.rectangle([88, by, 98, by + 78], fill=acc_rgb)
            d.text((120, by + 23), btxt, fill=(44, 40, 36), font=load_font(FONT_ZH_BOLD, 26))

        d.text((54, 1094), foot, fill=(124, 115, 104), font=load_font(FONT_ZH, 22))
        im = add_subtle_paper_grain(im, 4.0, hash(fname) & 0xFFFF)
        im.save(ROOMS_V29 / fname, optimize=True)

    # === B. 03 / NOTES · 3 本新外部 AI 产品拆解与测评独立杂志封面（760 x 1040） ===
    mag_specs = [
        (
            "mag-note-ima-breakdown.png",
            "ISSUE 04  ·  TEARDOWN",
            "TENCENT IMA",
            "腾讯 ima",
            "知识库产品拆解",
            "为什么把微信公众号生态接入个人知识库\n是极高杠杆的冷启动设计",
            (58, 92, 74),
            (236, 241, 234),
            ["微信生态采集闭环", "个人 / 共享双空间", "问答即检索的克制边界"],
        ),
        (
            "mag-note-notebooklm-breakdown.png",
            "ISSUE 05  ·  TEARDOWN",
            "NOTEBOOK LM",
            "NotebookLM",
            "信息重构体验拆解",
            "从多源文档到双人播客 Audio Overview：\n把阅读焦虑转为低摩擦吸收",
            (61, 93, 133),
            (235, 240, 246),
            ["Source-Grounded 强溯源", "多模态播客重构", "单笔记本轻工作台"],
        ),
        (
            "mag-note-perplexity-review.png",
            "ISSUE 06  ·  REVIEW",
            "PERPLEXITY",
            "Perplexity",
            "AI 搜索体验测评",
            "回答引擎如何平衡实时信源引用、\n追问路径与信息核查效率",
            (156, 84, 62),
            (247, 239, 233),
            ["内联引用信任锚点", "Pro Search 渐进追问", "研究与快搜的体验分流"],
        ),
    ]
    for fname, issue, en_head, zh_main, zh_sub, desc, acc, bg_box, tags in mag_specs:
        W, H = 760, 1040
        im = Image.new("RGB", (W, H), (245, 241, 234))
        d = ImageDraw.Draw(im)
        # 独立杂志精致内框
        d.rectangle([28, 28, W - 28, H - 28], outline=(198, 190, 176), width=2)
        d.rectangle([28, 28, W - 28, 96], fill=acc)
        d.text((54, 48), issue, fill=(244, 240, 232), font=load_font(FONT_SANS, 22))
        d.text((W - 220, 50), "PRODUCT NOTES", fill=(224, 220, 212), font=load_font(FONT_SANS, 19))

        d.text((54, 132), en_head, fill=acc, font=load_font(FONT_SERIF, 68))
        d.text((54, 226), zh_main, fill=(32, 29, 26), font=load_font(FONT_ZH_BOLD, 62))
        d.text((54, 308), zh_sub, fill=(96, 88, 78), font=load_font(FONT_ZH_BOLD, 36))
        d.line([(54, 376), (W - 54, 376)], fill=(172, 139, 92), width=2)

        # 中央色块图解卡片
        d.rounded_rectangle([54, 412, W - 54, 796], radius=10, fill=bg_box, outline=acc, width=2)
        d.multiline_text((82, 444), desc, fill=(52, 48, 44), font=load_font(FONT_ZH, 26), spacing=14)
        for idx_t, ttxt in enumerate(tags):
            ty = 576 + idx_t * 64
            d.rounded_rectangle([82, ty, W - 82, ty + 48], radius=6, fill=(252, 250, 246), outline=(214, 208, 198), width=1)
            d.ellipse([100, ty + 17, 114, ty + 31], fill=acc)
            d.text((130, ty + 11), ttxt, fill=(46, 42, 38), font=load_font(FONT_ZH_BOLD, 22))

        # 底部出版物落款
        d.line([(54, 868), (W - 54, 868)], fill=(208, 200, 188), width=1)
        d.text((54, 902), "RIZET NGAN · PRODUCT TEARDOWN ARCHIVE", fill=(128, 120, 108), font=load_font(FONT_SANS, 20))
        d.text((54, 944), "点击杂志翻阅完整拆解与产品判断笔记 →", fill=acc, font=load_font(FONT_ZH_BOLD, 22))
        im = add_subtle_paper_grain(im, 4.0, hash(fname) & 0xFFFF)
        im.save(ROOMS_V29 / fname, optimize=True)

    print("V29_GRAPHICS_GENERATED: 6 editorial plates", flush=True)


# ==================== 1. 01 / LAB & WORKS · 12m 双开间旗舰工坊 ====================

def build_interior_arch_partition(name, y_pos, x_min, x_max, z_max, thick, arch_cx, arch_half_w, spring_h, wall_mat, walnut_mat, arch_col):
    """在 y = 7.00 处构建一道贯通南北两翼的现代主义圆拱隔墙 + 深胡桃木建筑拱套！"""
    bm = bmesh.new()
    segs = 28
    # 外边界逆时针轮廓 (x, z)
    outer_pts = [(x_min, 0.0), (x_max, 0.0), (x_max, z_max), (x_min, z_max)]
    # 圆拱洞口轮廓（半径 arch_half_w，起拱 spring_h，确保 arch_cx - r > x_min 且 arch_cx + r < x_max）
    r = arch_half_w
    arch_r_z = min(r, z_max - spring_h - 0.28)
    hole_pts = [(arch_cx - r, 0.0), (arch_cx - r, spring_h)]
    for i in range(1, segs):
        ang = math.pi - i * math.pi / segs
        hole_pts.append((arch_cx + r * math.cos(ang), spring_h + arch_r_z * math.sin(ang)))
    hole_pts.extend([(arch_cx + r, spring_h), (arch_cx + r, 0.0)])

    # 将墙体按左右墩柱 + 顶部圆拱 spandrel 干净构造（零非流形孔洞，完美 Smart UV！）
    # 1) 西墩柱：x_min .. arch_cx - r
    x_lw = (arch_cx - r) - x_min
    wa_base.box(f"{name}_WestPier", (x_min + x_lw * 0.5, y_pos, z_max * 0.5), (x_lw, thick, z_max), wall_mat, 0.010, col=arch_col)
    # 2) 东墩柱：arch_cx + r .. x_max
    x_rw = x_max - (arch_cx + r)
    wa_base.box(f"{name}_EastPier", (arch_cx + r + x_rw * 0.5, y_pos, z_max * 0.5), (x_rw, thick, z_max), wall_mat, 0.010, col=arch_col)
    # 3) 圆拱上方 spandrel（精确圆弧下沿 + 水平顶沿 z_max）
    bm = bmesh.new()
    hy = thick * 0.5
    top_f, top_b = [], []
    arc_f, arc_b = [], []
    for i in range(segs + 1):
        ang = math.pi - i * math.pi / segs
        ax = arch_cx + r * math.cos(ang)
        az = spring_h + arch_r_z * math.sin(ang)
        arc_f.append(bm.verts.new((ax, y_pos - hy, az)))
        arc_b.append(bm.verts.new((ax, y_pos + hy, az)))
        top_f.append(bm.verts.new((ax, y_pos - hy, z_max)))
        top_b.append(bm.verts.new((ax, y_pos + hy, z_max)))
    for i in range(segs):
        bm.faces.new((arc_f[i], arc_f[i + 1], top_f[i + 1], top_f[i]))
        bm.faces.new((top_b[i], top_b[i + 1], arc_b[i + 1], arc_b[i]))
        bm.faces.new((arc_f[i + 1], arc_f[i], arc_b[i], arc_b[i + 1]))
        bm.faces.new((top_f[i], top_f[i + 1], top_b[i + 1], top_b[i]))
    # 左右端封口
    bm.faces.new((arc_f[0], top_f[0], top_b[0], arc_b[0]))
    bm.faces.new((arc_b[-1], top_b[-1], top_f[-1], arc_f[-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(f"{name}_Spandrel")
    bm.to_mesh(me)
    bm.free()
    o_sp = bpy.data.objects.new(f"{name}_Spandrel", me)
    bpy.context.scene.collection.objects.link(o_sp)
    o_sp.data.materials.append(wall_mat)
    arch_col.append(o_sp)

    # 4) 深烟熏胡桃木圆拱内套框（前后略微凸出墙面 2cm，极具建筑仪式感！）
    frame_d = thick + 0.045
    frame_t = 0.075
    bm_f = bmesh.new()
    hf = frame_d * 0.5
    inner_f, inner_b, outer_f, outer_b = [], [], [], []
    # 沿左下 -> 左起拱 -> 弧顶 -> 右起拱 -> 右下
    pts_inner = [(arch_cx - r + frame_t, 0.0), (arch_cx - r + frame_t, spring_h)]
    pts_outer = [(arch_cx - r, 0.0), (arch_cx - r, spring_h)]
    for i in range(1, segs):
        ang = math.pi - i * math.pi / segs
        pts_inner.append((arch_cx + (r - frame_t) * math.cos(ang), spring_h + (arch_r_z - frame_t) * math.sin(ang)))
        pts_outer.append((arch_cx + r * math.cos(ang), spring_h + arch_r_z * math.sin(ang)))
    pts_inner.extend([(arch_cx + r - frame_t, spring_h), (arch_cx + r - frame_t, 0.0)])
    pts_outer.extend([(arch_cx + r, spring_h), (arch_cx + r, 0.0)])
    for (ix, iz), (ox, oz) in zip(pts_inner, pts_outer):
        inner_f.append(bm_f.verts.new((ix, y_pos - hf, iz)))
        inner_b.append(bm_f.verts.new((ix, y_pos + hf, iz)))
        outer_f.append(bm_f.verts.new((ox, y_pos - hf, oz)))
        outer_b.append(bm_f.verts.new((ox, y_pos + hf, oz)))
    n = len(pts_inner)
    for i in range(n - 1):
        bm_f.faces.new((inner_f[i], inner_f[i + 1], outer_f[i + 1], outer_f[i]))
        bm_f.faces.new((outer_b[i], outer_b[i + 1], inner_b[i + 1], inner_b[i]))
        bm_f.faces.new((inner_f[i + 1], inner_f[i], inner_b[i], inner_b[i + 1]))
        bm_f.faces.new((outer_f[i], outer_f[i + 1], outer_b[i + 1], outer_b[i]))
    bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
    me_f = bpy.data.meshes.new(f"{name}_WalnutArchTrim")
    bm_f.to_mesh(me_f)
    bm_f.free()
    o_tr = bpy.data.objects.new(f"{name}_WalnutArchTrim", me_f)
    bpy.context.scene.collection.objects.link(o_tr)
    o_tr.data.materials.append(walnut_mat)
    arch_col.append(o_tr)


def build_v29_double_bay_lab():
    """构建 12m 双开间旗舰室 01 / LAB & WORKS · 造物工坊：
    - 北翼（y = 7.0 .. 12.92，唯一走廊门洞位于 y = 10.0）：Work 2.8 暖洞石×烟熏胡桃木主力产品档案墙 + 过程档案桌
    - 中央圆拱隔墙（y = 7.00）：宽 3.10m 深胡桃木包边现代主义圆拱过道，两翼视线与自然光通透贯通
    - 南翼（y = 1.08 .. 7.0）：Lab 2.4 经典黄金斜阳胡桃木实验大桌 + 黑框落地钢窗 + 窗外橄榄树 + 3 台可玩原型交互展品
    """
    t0 = time.monotonic()
    sc = wa_base.init_cycles(exposure=0.16)
    yc_n = 10.0

    # === 统一双开间高质感材质 ===
    # 北翼（Work 沉稳暖洞石×烟熏胡桃）
    west_stone_wall = wa_base.make_pbr("DualWestStone", "BDB4A4", rough=0.88, pbr_folder="Plaster001", scale=(0.50, 0.50, 0.50), bump=0.30, mix_f=0.48, noise_var=0.10)
    north_warm_wall = wa_base.make_pbr("DualNorthWarm", "D7D0C3", rough=0.92, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.24, mix_f=0.40, noise_var=0.08)
    arch_wall_plaster = wa_base.make_pbr("DualArchPartition", "DED5C5", rough=0.90, pbr_folder="Plaster001", scale=(0.50, 0.50, 0.50), bump=0.26, mix_f=0.44, noise_var=0.09)
    ceil_plaster = wa_base.make_pbr("DualCeil", "ECE6DA", rough=0.94, pbr_folder="Plaster001", scale=(0.45, 0.45, 0.45), bump=0.16, mix_f=0.32)
    floor_stone_n = wa_base.make_pbr("DualFloorN", "D4CDC2", rough=0.64, custom_tex=TEX / "travertine-warm.jpg", scale=(0.72, 0.72, 0.72), mix_f=0.55, noise_var=0.07)
    walnut = wa_base.make_pbr("DualWalnut", "5E4433", rough=0.42, pbr_folder="Wood094", scale=(0.78, 0.78, 0.78), bump=0.22, mix_f=0.65, noise_var=0.08)
    walnut_dark = wa_base.make_pbr("DualWalnutDark", "473427", rough=0.46, pbr_folder="Wood094", scale=(0.85, 0.85, 0.85), bump=0.24, mix_f=0.68, noise_var=0.07)
    bronze = wa_base.make_pbr("DualBronze", "AC8B5C", rough=0.28, metal=0.90, noise_var=0.04)
    charcoal_metal = wa_base.make_pbr("DualCharcoal", "32302D", rough=0.42, metal=0.65, noise_var=0.04)
    terra = wa_base.make_pbr("DualTerra", "9C4C3C", rough=0.80, pbr_folder="Plaster001", scale=(1.1, 1.1, 1.1), bump=0.22, mix_f=0.42)
    sage_accent = wa_base.make_pbr("DualSage", "748168", rough=0.82, noise_var=0.05)
    cobalt_accent = wa_base.make_pbr("DualCobalt", "3D5D85", rough=0.55, noise_var=0.04)
    spot_glow = wa_base.make_glow("DualSpotGlow", "FFE9BF", strength=5.0)

    # 南翼（Lab 暖手抹灰泥×温润胡桃桌×黑框钢窗）
    lab_plaster = lab_base.make_pbr_mat("LabSouthPlaster", "EAE0CE", rough=0.92, pbr_folder="Plaster001", scale=(0.45, 0.45, 0.45), bump_strength=0.32, tex_mix=0.50, noise_var=0.11)
    floor_stones_s = [
        lab_base.make_pbr_mat(f"LabSouthFloor_{i}", hx, rough=0.48 + (i % 3) * 0.06, custom_tex=TEX / "travertine-warm.jpg", scale=(0.8, 0.8, 0.8), tex_mix=0.54, noise_var=0.09)
        for i, hx in enumerate(["DDD0B6", "D3C5A9", "E2D7C2", "CFC0A2", "D9CBB0"])
    ]
    walnut_desk = lab_base.make_pbr_mat("LabDeskWalnut", "9A663E", rough=0.38, pbr_folder="Wood094", scale=(0.65, 1.3, 0.65), bump_strength=0.22, tex_mix=0.62, noise_var=0.11, coat=0.18)
    walnut_shelf = lab_base.make_pbr_mat("LabShelfWalnut", "845534", rough=0.46, pbr_folder="Wood094", scale=(0.75, 0.75, 0.75), bump_strength=0.24, tex_mix=0.64, noise_var=0.11)
    oak_chair = lab_base.make_pbr_mat("LabOakChair", "AB7847", rough=0.40, pbr_folder="Wood094", scale=(1.2, 1.2, 1.2), bump_strength=0.16, tex_mix=0.56, noise_var=0.08)
    beam_wood = lab_base.make_pbr_mat("LabBeamWood", "4B2E1B", rough=0.52, pbr_folder="Wood094", scale=(0.6, 0.4, 0.6), bump_strength=0.22, tex_mix=0.68, noise_var=0.09)
    steel_black = lab_base.make_pbr_mat("LabSteel", "272C2A", rough=0.36, metal=0.68, noise_var=0.05)
    chrome_mat = lab_base.make_pbr_mat("LabChrome", "D8DDD9", rough=0.14, metal=0.96, noise_var=0.02)
    leather_cognac = lab_base.make_pbr_mat("LabLeather", "9C5226", rough=0.36, custom_tex=TEX / "cognac-leather.jpg", scale=(1.8, 1.8, 1.8), tex_mix=0.65, noise_var=0.12, coat=0.22)
    green_enamel = lab_base.make_pbr_mat("LabGreenEnamel", "1D3C31", rough=0.22, metal=0.35, noise_var=0.04, coat=0.55)
    aluminum = lab_base.make_pbr_mat("LabAlu", "B8BCB8", rough=0.26, metal=0.88, noise_var=0.02)
    ceramic_cream = lab_base.make_pbr_mat("LabCeramicCream", "E6DCC8", rough=0.45, noise_var=0.06)
    ceramic_dark = lab_base.make_pbr_mat("LabCeramicDark", "4A382E", rough=0.48, noise_var=0.06)
    linen_mat = lab_base.make_pbr_mat("LabLinen", "EBE2CE", rough=0.94, pbr_folder="Plaster001", scale=(3.0, 3.0, 3.0), bump_strength=0.10, tex_mix=0.30, noise_var=0.05)
    stem_green = lab_base.make_pbr_mat("LabStem", "46633B", rough=0.72, noise_var=0.08)
    bark_mat = lab_base.make_pbr_mat("LabOutBark", "5E4C3A", rough=0.92, custom_tex=TEX / "bark-paint.jpg", scale=(1.2, 1.2, 0.8), tex_mix=0.75)
    glow_lamp = lab_base.make_emissive_mat("LabLampGlow", "FFF3D4", strength=10.0)
    akari_glow = lab_base.make_emissive_mat("LabAkariGlow", "FFE6BE", strength=4.2)
    book_palette = [lab_base.make_pbr_mat(f"LabBook_{i}", hx, rough=0.84, noise_var=0.07) for i, hx in enumerate(["E5DAC2", "495A4F", "9E563B", "526072", "C9B28B", "373C3A", "B47C4A", "7D8B74", "D6C6A8"])]
    tape_mat = lab_base.make_pbr_mat("LabTape", "DECFA8", rough=0.88, noise_var=0.05)

    # 高清画作与屏幕材质
    m_actape = wa_base.make_img_mat("DualActape", ROOMS_V28 / "work-v28-actape.png", rough=0.84)
    m_snug = wa_base.make_img_mat("DualSnug", ROOMS_V28 / "work-v28-snug.png", rough=0.84)
    m_wf = wa_base.make_img_mat("DualWorkflow", ROOMS_V28 / "work-v28-workflow.png", rough=0.84)
    spread_m = wa_base.make_img_mat("DualSpread", LAB_ART / "sketchbook-spread.jpg", rough=0.86)
    sketch_main = lab_base.make_image_mat("WorkflowSandboxBoard", ROOMS_V24 / "lab-board-workflow-sandbox.png", rough=0.88)
    sketch_detail = lab_base.make_image_mat("LabProcessNotes", ROOMS_V24 / "lab-board-process-notes.png", rough=0.90)
    study_villa = lab_base.make_image_mat("StudyVilla", LAB_ART / "study-villa.jpg", rough=0.86)
    study_hills = lab_base.make_image_mat("StudyHills", LAB_ART / "study-hills.jpg", rough=0.86)
    study_mod = lab_base.make_image_mat("StudyMod", LAB_ART / "study-modernist.jpg", rough=0.86)
    study_arch = lab_base.make_image_mat("StudyArch", LAB_ART / "study-arch.jpg", rough=0.86)
    screen_guided = lab_base.make_image_mat("SCREEN_GUIDED_READING", ROOMS_V24 / "lab-screen-guided-reading.png", rough=0.18, emit=1.05)
    screen_mirror = lab_base.make_image_mat("SCREEN_EXPRESSION_MIRROR", ROOMS_V24 / "lab-screen-expression-mirror.png", rough=0.18, emit=0.98)

    olive_m = wa_base.make_alpha_mat("DualOlive", FOLIAGE / "olive-branch.png")
    olive_m_b = lab_base.make_alpha_mat("DualOliveB", FOLIAGE / "olive-branch-b.png", "EDE8D4")
    monstera_mat = lab_base.make_alpha_mat("DualMonstera", FOLIAGE / "monstera-leaf.png", "F4F6EA")
    ivy_mat = lab_base.make_alpha_mat("DualIvy", FOLIAGE / "vine-flowers.png", "DCE6CC")

    arch, furn, roof, direct, outside = [], [], [], [], []
    rng = random.Random(2901)

    # ==================== PART A: 北半区（Work 2.8 产品档案翼 y = 7.0 .. 12.92） ====================
    for ix in range(5):
        for iy in range(6):
            wa_base.box(f"NFloor_{ix}_{iy}", (-6.7 + ix * 0.98, yc_n - 2.45 + iy * 0.98, -0.02), (0.972, 0.972, 0.04), floor_stone_n, 0.004, col=arch)

    wa_base.box("WWestWall", (-7.18, yc_n, 1.81), (0.28, 5.90, 3.62), west_stone_wall, 0.012, col=arch)
    wa_base.box("WNorthWall", (-4.75, yc_n + 2.92, 1.81), (4.90, 0.24, 3.62), north_warm_wall, 0.012, col=arch)
    wa_base.box("WWestDadoPanel", (-7.02, yc_n, 0.36), (0.045, 5.66, 0.72), walnut, 0.006, col=arch)
    wa_base.box("WWestDadoCap", (-7.00, yc_n, 0.735), (0.068, 5.68, 0.028), bronze, 0.004, col=arch)
    for py_pil in (yc_n - 2.38, yc_n - 0.77, yc_n + 0.77, yc_n + 2.38):
        wa_base.box(f"WWestPilaster_{py_pil:.2f}", (-7.02, py_pil, 1.88), (0.048, 0.068, 2.26), walnut_dark, 0.005, col=arch)

    wa_base.box("WRoofMain", (-3.95, yc_n, 3.66), (3.40, 5.95, 0.16), ceil_plaster, 0.0, col=roof)
    wa_base.box("WRoofSkylightLip", (-5.66, yc_n, 3.56), (0.14, 5.90, 0.34), ceil_plaster, 0.010, col=roof)
    wa_base.box("WRoofSkylightBack", (-7.10, yc_n, 3.74), (0.28, 5.90, 0.22), ceil_plaster, 0.010, col=roof)
    for by in (yc_n - 1.72, yc_n, yc_n + 1.72):
        wa_base.box(f"WBeam_{by:.2f}", (-4.75, by, 3.46), (4.85, 0.19, 0.22), walnut, 0.010, col=roof)

    wa_base.box("WGalleryTrack", (-6.96, yc_n, 2.86), (0.036, 4.92, 0.032), bronze, 0.003, col=furn)
    wa_base.box("WSpotRail", (-5.95, yc_n, 3.24), (0.042, 4.40, 0.034), charcoal_metal, 0.004, col=roof)
    for py_s in (yc_n - 1.54, yc_n, yc_n + 1.54):
        wa_base.cyl(f"WSpotCan_{py_s:.2f}", (-6.02, py_s, 3.12), 0.048, 0.14, charcoal_metal, (0.0, 0.52, 0.0), verts=20, col=roof)
        wa_base.cyl(f"WSpotRing_{py_s:.2f}", (-6.06, py_s, 3.06), 0.046, 0.018, bronze, (0.0, 0.52, 0.0), verts=20, col=roof)
        wa_base.cyl(f"WSpotBulb_{py_s:.2f}", (-6.07, py_s, 3.05), 0.034, 0.012, spot_glow, (0.0, 0.52, 0.0), verts=16, col=roof)

    bw, bh = 1.20, 1.54
    for nm, py, pmat in [
        ("Exhibit__actape", yc_n - 1.54, m_actape),
        ("Exhibit__snug", yc_n + 0.00, m_snug),
        ("Exhibit__ai-workflow-delivery", yc_n + 1.54, m_wf),
    ]:
        wa_base.box(f"Frame_{nm}", (-7.00, py, 1.90), (0.056, bw + 0.082, bh + 0.082), walnut_dark, 0.006, col=furn)
        wa_base.box(f"Inlay_{nm}", (-6.982, py, 1.90), (0.022, bw + 0.024, bh + 0.024), bronze, 0.002, col=furn)
        wa_base.quad_x(nm, (-6.968, py, 1.90), bw, bh, pmat, col=direct)
        for dy_r in (-bw * 0.32, bw * 0.32):
            wa_base.cyl(f"HangRod_{nm}_{dy_r:.2f}", (-6.97, py + dy_r, 2.76), 0.006, 0.22, bronze, verts=10, col=furn)

    tx_w = -5.36
    wa_base.box("ArchiveTableTop", (tx_w, yc_n, 0.72), (0.76, 2.38, 0.052), walnut, 0.008, col=furn)
    wa_base.box("ArchiveTableRim", (tx_w, yc_n, 0.69), (0.70, 2.32, 0.016), bronze, 0.003, col=furn)
    for dy_t in (-0.90, 0.90):
        wa_base.box(f"ArchiveTableLeg_{dy_t:.2f}", (tx_w, yc_n + dy_t, 0.34), (0.58, 0.15, 0.68), floor_stone_n, 0.010, col=furn)
    wa_base.cyl("ArchiveCrossBar", (tx_w, yc_n, 0.24), 0.016, 1.80, bronze, (math.pi * 0.5, 0.0, 0.0), verts=14, col=furn)
    wa_base.box("SampleBlockStone", (tx_w - 0.08, yc_n - 0.80, 0.825), (0.19, 0.19, 0.16), floor_stone_n, 0.006, (0, 0, 0.18), furn)
    wa_base.box("SampleBlockTerra", (tx_w + 0.11, yc_n - 0.58, 0.795), (0.15, 0.15, 0.10), terra, 0.005, (0, 0, -0.22), furn)
    wa_base.box("SampleBlockSage", (tx_w - 0.07, yc_n - 0.44, 0.780), (0.12, 0.19, 0.07), sage_accent, 0.004, (0, 0, 0.08), furn)
    wa_base.box("SampleBlockCobalt", (tx_w + 0.14, yc_n + 0.56, 0.772), (0.11, 0.16, 0.05), cobalt_accent, 0.004, (0, 0, 0.14), furn)
    wa_base.cyl("SampleBronzeCylinder", (tx_w - 0.04, yc_n + 0.78, 0.825), 0.068, 0.16, bronze, verts=24, col=furn)
    wa_base.box("ScaleRuler", (tx_w + 0.24, yc_n + 0.02, 0.754), (0.024, 0.34, 0.008), bronze, 0.002, (0, 0, 0.09), furn)

    wa_base.box("SketchPadBase", (tx_w - 0.02, yc_n, 0.750), (0.42, 0.54, 0.010), walnut_dark, 0.002, col=furn)
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new((tx_w - 0.20, yc_n - 0.25, 0.758)), bm.verts.new((tx_w + 0.16, yc_n - 0.25, 0.758)),
          bm.verts.new((tx_w + 0.16, yc_n + 0.25, 0.758)), bm.verts.new((tx_w - 0.20, yc_n + 0.25, 0.758))]
    f = bm.faces.new(vs)
    for loop, uv in zip(f.loops, [(0, 0), (0, 1), (1, 1), (1, 0)]):
        loop[uv_l].uv = uv
    me_w = bpy.data.meshes.new("WorkProcessSketch")
    bm.to_mesh(me_w)
    bm.free()
    ow = bpy.data.objects.new("WorkProcessSketch", me_w)
    sc.collection.objects.link(ow)
    ow.data.materials.append(spread_m)
    direct.append(ow)

    wa_base.box("GalleryBenchTop", (-3.80, yc_n + 0.18, 0.43), (0.44, 1.56, 0.065), walnut, 0.010, col=furn)
    for dy_b in (-0.55, 0.55):
        wa_base.box(f"GalleryBenchLeg_{dy_b:.2f}", (-3.80, yc_n + 0.18 + dy_b, 0.20), (0.38, 0.14, 0.40), floor_stone_n, 0.010, col=furn)
    wa_base.lathed_pot("WorkCornerPot", (-6.42, yc_n - 2.38, 0.0), 0.25, 0.56, terra, furn)
    for k in range(3):
        wa_base.add_foliage_cluster(f"WorkPlantLeaf_{k}", (-6.42, yc_n - 2.38, 0.46), 0.84, 0.98, (0.14, 0, k * 2.1), olive_m, direct)

    # ==================== PART B: 贯通南北两翼的 3.10m 现代主义胡桃木圆拱隔墙（y = 7.00） ====================
    build_interior_arch_partition(
        "DualArchDivide",
        y_pos=7.00,
        x_min=-7.20,
        x_max=-2.28,
        z_max=3.62,
        thick=0.34,
        arch_cx=-4.58,
        arch_half_w=1.52,
        spring_h=2.04,
        wall_mat=arch_wall_plaster,
        walnut_mat=walnut_dark,
        arch_col=arch,
    )
    # 拱道下方无缝衔接洞石门槛石
    wa_base.box("ArchThresholdStone", (-4.58, 7.00, -0.018), (3.12, 0.42, 0.042), floor_stone_n, 0.004, col=arch)

    # ==================== PART C: 南半区（Lab 2.4 阳光实验工坊翼 y = 1.08 .. 6.92） ====================
    for ix in range(5):
        for iy in range(7):
            fx = -6.70 + ix * 0.98
            fy = 1.48 + iy * 0.84
            lab_base.add_box(f"LabTile_{ix}_{iy}", (fx, fy, -0.022 + rng.uniform(-0.001, 0.001)), (0.968, 0.828, 0.044), floor_stones_s[(ix * 2 + iy + rng.randrange(2)) % len(floor_stones_s)], 0.004, col=arch)

    # 西墙（钢窗 + 灰泥展示主墙）
    lab_base.add_box("LabWestWall_Sill", (-7.18, 2.25, 0.21), (0.28, 2.38, 0.42), lab_plaster, 0.012, col=arch)
    lab_base.add_box("LabWestWall_Head", (-7.18, 2.25, 3.49), (0.28, 2.38, 0.26), lab_plaster, 0.010, col=arch)
    lab_base.add_box("LabWestWall_Solid", (-7.18, 5.17, 1.81), (0.28, 3.52, 3.62), lab_plaster, 0.012, col=arch)
    lab_base.add_box("LabWestWindowLedge", (-7.04, 2.25, 0.43), (0.34, 2.38, 0.055), floor_stones_s[0], 0.008, col=arch)

    # 南墙（黑框工业格栅窗）
    lab_base.add_box("LabSouthWall_Sill", (-4.78, 1.08, 0.21), (4.84, 0.26, 0.42), lab_plaster, 0.012, col=arch)
    lab_base.add_box("LabSouthWall_Head", (-4.78, 1.08, 3.49), (4.84, 0.26, 0.26), lab_plaster, 0.010, col=arch)
    lab_base.add_box("LabSouthWall_EastPier", (-2.65, 1.08, 1.81), (0.62, 0.26, 3.62), lab_plaster, 0.012, col=arch)
    lab_base.add_box("LabSouthWindowLedge", (-4.92, 1.20, 0.43), (4.48, 0.30, 0.055), floor_stones_s[0], 0.008, col=arch)

    # 东墙（2.9 玄关实墙内侧，贴紧 x = -2.38，完整封闭南翼东侧，绝不向长廊侧透光）
    lab_base.add_box("LabEastSolidWall", (-2.34, 4.00, 1.81), (0.22, 5.96, 3.62), lab_plaster, 0.012, col=arch)

    # 天花与深胡桃木大梁
    lab_base.add_box("LabCeilingSlab", (-4.75, 4.00, 3.66), (5.10, 6.08, 0.14), ceil_plaster, 0.0, col=roof)
    for by in (2.30, 4.00, 5.70):
        lab_base.add_box(f"LabRoofBeam_{by:.1f}", (-4.75, by, 3.47), (4.84, 0.22, 0.24), beam_wood, 0.012, col=roof)

    # 黑框工业格栅落地钢窗
    for wy in (1.17, 1.92, 2.67, 3.40):
        lab_base.add_box(f"WestWinV_{wy:.2f}", (-7.12, wy, 1.90), (0.065, 0.048, 2.92), steel_black, 0.004, col=arch)
    for wz in (0.46, 1.42, 2.38, 3.34):
        lab_base.add_box(f"WestWinH_{wz:.2f}", (-7.12, 2.28, wz), (0.065, 2.28, 0.044), steel_black, 0.004, col=arch)
    for wx in (-7.06, -6.04, -5.02, -4.00, -2.98):
        lab_base.add_box(f"SouthWinV_{wx:.2f}", (wx, 1.12, 1.90), (0.048, 0.065, 2.92), steel_black, 0.004, col=arch)
    for wz in (0.46, 1.42, 2.38, 3.34):
        lab_base.add_box(f"SouthWinH_{wz:.2f}", (-5.02, 1.12, wz), (4.12, 0.065, 0.044), steel_black, 0.004, col=arch)

    # 胡桃木实验长桌 + 双设计椅 + 墨绿台灯 + 笔记本(SCREEN__guided-reading) + 手机(SCREEN__expression-mirror) + 后墙(Exhibit__workflow-sandbox)
    dx, dy, dz = -4.88, 3.92, 0.78
    for k in range(4):
        lab_base.add_box(f"DeskPlank_{k}", (dx - 0.39 + k * 0.26, dy, dz), (0.254, 2.68, 0.068), walnut_desk, 0.009, col=furn)
    lab_base.add_box("DeskApronA", (dx - 0.36, dy, dz - 0.065), (0.055, 2.30, 0.075), beam_wood, 0.006, col=furn)
    lab_base.add_box("DeskApronB", (dx + 0.36, dy, dz - 0.065), (0.055, 2.30, 0.075), beam_wood, 0.006, col=furn)
    for sy in (-1.08, 1.08):
        lab_base.add_box(f"DeskLegA_{sy:.1f}", (dx - 0.40, dy + sy, 0.37), (0.068, 0.068, 0.74), steel_black, 0.006, col=furn)
        lab_base.add_box(f"DeskLegB_{sy:.1f}", (dx + 0.40, dy + sy, 0.37), (0.068, 0.068, 0.74), steel_black, 0.006, col=furn)
        lab_base.add_box(f"DeskCross_{sy:.1f}", (dx, dy + sy, 0.14), (0.82, 0.048, 0.052), steel_black, 0.005, col=furn)
    lab_base.add_box("DeskPedestal", (dx - 0.04, dy - 0.72, 0.37), (0.72, 0.46, 0.72), walnut_shelf, 0.012, col=furn)

    lab_base.add_bauhaus_leather_chair((-4.08, 3.06, 0.0), yaw=2.55, chrome_mat=chrome_mat, leather_mat=leather_cognac, col=furn)
    lab_base.add_plywood_chair((-4.12, 4.98, 0.0), yaw=3.72, oak_mat=oak_chair, dark_mat=steel_black, col=furn)

    top_z = dz + 0.034
    lab_base.add_bauhaus_green_lamp((-5.08, 3.44, top_z), green_enamel, bronze, glow_lamp, furn)
    bz = top_z
    for k, (b_w, b_d, b_h, rot, bi) in enumerate([(0.28, 0.36, 0.038, 0.04, 0), (0.26, 0.34, 0.036, -0.05, 5), (0.24, 0.31, 0.032, 0.03, 1)]):
        lab_base.add_box(f"DeskBookLeft_{k}", (-4.82, 2.92, bz + b_h * 0.5), (b_w, b_d, b_h), book_palette[bi], 0.003, (0, 0, rot), furn)
        bz += b_h
    for idx_c, (cx, cy, cm) in enumerate([(-4.72, 3.24, ceramic_cream), (-4.78, 3.38, ceramic_dark)]):
        lab_base.add_cyl(f"PenCup_{idx_c}", (cx, cy, top_z + 0.058), 0.042, 0.116, cm, verts=20, col=furn)
        for p_i in range(6):
            ang = p_i * 1.05 + idx_c
            lab_base.add_tube(f"Pencil_{idx_c}_{p_i}", (cx + math.cos(ang) * 0.012, cy + math.sin(ang) * 0.012, top_z + 0.02),
                              (cx + math.cos(ang) * 0.046, cy + math.sin(ang) * 0.046, top_z + 0.19 + (p_i % 3) * 0.022), 0.0042, book_palette[(p_i + idx_c * 3) % len(book_palette)], furn)

    # 笔记本电脑 -> SCREEN__guided-reading
    lx, ly = -5.12, 3.92
    lab_base.add_box("LaptopBase", (lx, ly, top_z + 0.007), (0.25, 0.36, 0.013), aluminum, 0.003, (0, 0, 0.0), furn)
    lab_base.add_box("LaptopKeyboard", (lx + 0.01, ly, top_z + 0.014), (0.13, 0.30, 0.003), steel_black, 0.001, (0, 0, 0.0), furn)
    lid_tilt = 0.20
    lid_cx = lx - 0.125 - 0.115 * math.sin(lid_tilt)
    lid_cz = top_z + 0.013 + 0.115 * math.cos(lid_tilt)
    lab_base.add_box("LaptopLid", (lid_cx, ly, lid_cz), (0.009, 0.362, 0.234), aluminum, 0.002, (0.0, -lid_tilt, 0.0), furn)
    lab_base.add_screen_quad("SCREEN__guided-reading", (lid_cx + math.cos(lid_tilt) * 0.007, ly, lid_cz + math.sin(lid_tilt) * 0.007), 0.342, 0.214, lid_tilt, screen_guided, col=direct)

    # 手机原型架 -> SCREEN__expression-mirror
    sx, sy = -5.12, 4.44
    lab_base.add_box("SnugStand", (sx, sy, top_z + 0.014), (0.095, 0.115, 0.028), walnut_shelf, 0.006, (0, 0, 0.0), furn)
    snug_tilt = 0.15
    s_cx = sx - 0.015 * math.sin(snug_tilt)
    s_cz = top_z + 0.132
    lab_base.add_box("SnugPhoneBody", (s_cx, sy, s_cz), (0.014, 0.106, 0.214), steel_black, 0.004, (0.0, -snug_tilt, 0.0), furn)
    lab_base.add_screen_quad("SCREEN__expression-mirror", (s_cx + math.cos(snug_tilt) * 0.009, sy, s_cz + math.sin(snug_tilt) * 0.009), 0.094, 0.196, snug_tilt, screen_mirror, col=direct)

    # 桌面亚麻布、速写本与右摞画册
    lab_base.add_box("DeskCloth", (-4.68, 3.88, top_z + 0.003), (0.48, 0.92, 0.005), linen_mat, 0.002, (0, 0, 0.02), furn)
    lab_base.add_uv_plane("OpenSketchbookA", (-4.66, 3.74, top_z + 0.018), 0.42, 0.29, (-math.pi * 0.5, 0.0, 1.48), spread_m, bend=0.05, col=direct)
    lab_base.add_uv_plane("OpenSketchbookB", (-4.64, 4.26, top_z + 0.018), 0.40, 0.28, (-math.pi * 0.5, 0.0, 1.66), spread_m, bend=0.05, col=direct)
    bz2 = top_z
    for k, (b_w, b_d, b_h, rot, bi) in enumerate([(0.32, 0.38, 0.036, -0.04, 3), (0.30, 0.36, 0.034, 0.05, 2), (0.28, 0.34, 0.032, -0.02, 0), (0.25, 0.31, 0.028, 0.07, 6)]):
        lab_base.add_box(f"DeskBookRight_{k}", (-4.84, 4.88, bz2 + b_h * 0.5), (b_w, b_d, b_h), book_palette[bi], 0.003, (0, 0, rot), furn)
        bz2 += b_h

    # 后墙边柜与 Exhibit__workflow-sandbox
    lab_base.add_box("BackCredenzaTop", (-6.82, 4.62, 0.78), (0.44, 2.05, 0.048), walnut_shelf, 0.008, col=furn)
    for sy_c in (3.72, 4.62, 5.52):
        lab_base.add_box(f"BackCredenzaLeg_{sy_c:.1f}", (-6.82, sy_c, 0.38), (0.36, 0.055, 0.76), walnut_shelf, 0.006, col=furn)
    lab_base.add_box("BackCredenzaShelf", (-6.82, 4.62, 0.26), (0.36, 1.85, 0.036), walnut_shelf, 0.006, col=furn)
    for k in range(9):
        b_h = 0.24 + (k % 4) * 0.032
        lab_base.add_box(f"CredenzaBook_{k}", (-6.80, 5.10 + k * 0.046, 0.804 + b_h * 0.5), (0.20, 0.038, b_h), book_palette[k % len(book_palette)], 0.003, col=furn)
    lab_base.add_uv_plane("CredenzaLeanArtA", (-6.88, 4.72, 1.08), 0.34, 0.44, (0.0, 0.14, math.pi * 0.5), study_arch, col=direct)
    lab_base.add_uv_plane("CredenzaLeanArtB", (-6.84, 4.28, 1.00), 0.28, 0.34, (0.0, 0.12, math.pi * 0.5 - 0.06), study_mod, col=direct)

    wall_x = -7.022
    for nm, py, pz, pw, ph, pmat in [
        ("Exhibit__workflow-sandbox", 4.56, 2.18, 1.06, 0.78, sketch_main),
        ("WallArchDetail", 3.74, 2.42, 0.48, 0.60, sketch_detail),
        ("WallStudyMod", 3.74, 1.78, 0.42, 0.46, study_mod),
        ("WallStudyVilla", 5.34, 2.38, 0.42, 0.34, study_villa),
        ("WallStudyHills", 5.34, 1.92, 0.42, 0.34, study_hills),
    ]:
        lab_base.add_uv_plane(nm, (wall_x, py, pz), pw, ph, (0.0, 0.0, math.pi * 0.5), pmat, col=direct)
        if nm.startswith("Exhibit__"):
            lab_base.add_box(f"ClipL_{nm}", (wall_x + 0.008, py - pw * 0.32, pz + ph * 0.50), (0.018, 0.048, 0.032), bronze, 0.003, col=furn)
            lab_base.add_box(f"ClipR_{nm}", (wall_x + 0.008, py + pw * 0.32, pz + ph * 0.50), (0.018, 0.048, 0.032), bronze, 0.003, col=furn)
        else:
            lab_base.add_box(f"Tape_{nm}", (wall_x + 0.004, py, pz + ph * 0.49), (0.003, 0.075, 0.022), tape_mat, 0.0, col=furn)

    # 西墙北端通顶胡桃木书架 + Akari 和纸灯笼（紧贴西墩柱 x=-6.76, y=5.72..6.76，完全不挡圆拱门洞！）
    sx0, sy_center, sw, sd = -6.76, 6.24, 1.08, 0.50
    lab_base.add_box("ShelfCabinetBody", (sx0, sy_center, 0.46), (sd, sw, 0.92), walnut_shelf, 0.010, col=furn)
    for dy_d in (-0.25, 0.25):
        lab_base.add_box(f"ShelfDoor_{dy_d:.2f}", (sx0 + sd * 0.51, sy_center + dy_d, 0.48), (0.026, 0.46, 0.78), walnut_desk, 0.006, col=furn)
        lab_base.add_box(f"ShelfKnob_{dy_d:.2f}", (sx0 + sd * 0.55, sy_center + dy_d * 0.25, 0.72), (0.022, 0.022, 0.075), bronze, 0.004, col=furn)
    lab_base.add_box("ShelfCounter", (sx0 + 0.02, sy_center, 0.94), (sd + 0.06, sw + 0.04, 0.045), walnut_desk, 0.008, col=furn)
    lab_base.add_box("ShelfBack", (sx0 - sd * 0.48, sy_center, 2.18), (0.03, sw, 2.50), walnut_shelf, 0.0, col=furn)
    for dy_s in (-sw * 0.48, sw * 0.48):
        lab_base.add_box(f"ShelfSide_{dy_s:.2f}", (sx0, sy_center + dy_s, 2.18), (sd, 0.042, 2.50), walnut_shelf, 0.006, col=furn)
    for s_idx, sz in enumerate([1.56, 2.08, 2.60, 3.10]):
        lab_base.add_box(f"ShelfBoard_{s_idx}", (sx0, sy_center, sz), (sd - 0.02, sw - 0.04, 0.036), walnut_shelf, 0.006, col=furn)
        if s_idx < 3:
            cur_y = sy_center - sw * 0.42
            b_idx = 0
            while cur_y < sy_center + sw * 0.40:
                bt = rng.uniform(0.028, 0.054)
                b_h = rng.uniform(0.24, 0.36)
                bd = rng.uniform(0.20, 0.26)
                if cur_y + bt > sy_center + sw * 0.42:
                    break
                lab_base.add_box(f"ShelfBook_{s_idx}_{b_idx}", (sx0 + 0.04, cur_y + bt * 0.5, sz + 0.018 + b_h * 0.5), (bd, bt - 0.003, b_h), book_palette[(s_idx * 5 + b_idx) % len(book_palette)], 0.003, col=furn)
                cur_y += bt + rng.uniform(0.002, 0.012)
                b_idx += 1
    for k in range(3):
        lab_base.add_box(f"CounterBook_{k}", (sx0 + 0.06, sy_center - 0.24, 0.98 + k * 0.032), (0.24, 0.30, 0.030), book_palette[k], 0.003, (0, 0, k * 0.05), furn)
    lab_base.add_akari_lantern((sx0 + 0.08, sy_center + 0.22, 0.962), akari_glow, oak_chair, furn)
    lab_base.add_uv_plane("ShelfIvyA", (sx0 + 0.24, sy_center - 0.50, 2.24), 0.54, 1.25, (0.0, 0.0, math.pi * 0.55), ivy_mat, bend=0.10, col=direct)

    # 龟背竹大盆栽 + 窗外地中海橄榄树林
    lab_base.add_monstera_plant((-3.36, 2.04, 0.0), terra, stem_green, monstera_mat, furn, direct)
    lab_base.add_box("OutTerraceFloor", (-10.2, 1.4, -0.15), (6.4, 9.0, 0.20), floor_stones_s[2], 0.01, col=outside)
    lab_base.add_box("OutGardenWall", (-13.2, 1.6, 0.65), (0.35, 9.0, 1.5), lab_plaster, 0.02, col=outside)
    for idx_t, (tx, ty, tz) in enumerate([(-9.4, 2.55, -0.1), (-9.6, 1.25, -0.1), (-9.2, 3.65, -0.1)]):
        pts = [(tx, ty, tz), (tx - 0.12, ty + 0.10, tz + 0.75), (tx - 0.05, ty + 0.18, tz + 1.55), (tx + 0.08, ty + 0.06, tz + 2.30), (tx - 0.08, ty + 0.22, tz + 3.05)]
        lab_base.add_curved_trunk(f"OutTrunk_{idx_t}", pts, [0.18, 0.14, 0.11, 0.08, 0.04], bark_mat, segs=12, col=outside)
        for k in range(12):
            ang = k * 2.1 + idx_t
            rad = rng.uniform(0.45, 1.15)
            pos = (min(-7.95, tx + math.cos(ang) * rad), max(0.85, min(4.8, ty + math.sin(ang) * rad)), tz + rng.uniform(1.4, 3.6))
            sz = rng.uniform(1.30, 1.80)
            lab_base.add_uv_plane(f"OutOlive_{idx_t}_{k}", pos, sz, sz, (rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), ang), olive_m if k % 2 == 0 else olive_m_b, bend=0.18, col=direct)

    # ==================== PART D: 双翼协同自然光与射灯 ====================
    # 黄金斜阳从西南窗入室并映亮双翼
    sun = bpy.data.lights.new("DualStudioSun", type="SUN")
    sun.energy = 8.6
    sun.color = (1.0, 0.87, 0.66)
    sun.angle = math.radians(1.4)
    so = bpy.data.objects.new("DualStudioSun", sun)
    so.rotation_euler = Vector((0.55, 0.62, -0.56)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)

    # 北翼天窗柔光 + 三组美术馆定点暖射灯
    wa_base.add_area_light("NorthSkylightWash", (-6.35, yc_n, 3.55), (0.0, 0.12, 0.0), 0.85, 5.2, 160.0, (0.95, 0.96, 1.0))
    for py_s in (yc_n - 1.54, yc_n, yc_n + 1.54):
        wa_base.add_point_light(f"NorthSpot_{py_s:.1f}", (-6.12, py_s, 2.92), 52.0, (1.0, 0.90, 0.72), 0.20)
    # 南翼窗外天光补光
    wa_base.add_area_light("SouthWestWinFill", (-7.45, 2.28, 1.95), (0.0, math.pi * 0.5, 0.0), 2.6, 2.2, 200.0, (0.90, 0.95, 1.0))
    wa_base.add_area_light("SouthFrontWinFill", (-5.00, 0.85, 1.95), (-math.pi * 0.5, 0.0, 0.0), 3.8, 2.6, 190.0, (0.90, 0.95, 1.0))

    # 保存 2.9 独立母版（绝不覆写 lab-v24-master.blend！）
    out_dir = ROOT / "scenes" / "lab"
    out_dir.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / "lab-v29-master.blend"))

    # 双机位离线审片图：1) 从唯一入口看案例墙 + 左侧圆拱穿景  2) 穿过圆拱看南翼阳光实验大桌
    def render_view(name, pos, tgt, fov, fname):
        cd = bpy.data.cameras.new(name)
        cd.sensor_fit = "VERTICAL"
        cd.sensor_height = 24.0
        cd.lens = 24.0 / (2.0 * math.tan(math.radians(fov) * 0.5))
        co = bpy.data.objects.new(name, cd)
        sc.collection.objects.link(co)
        co.location = Vector((pos[0], -pos[2], pos[1]))
        co.rotation_euler = (Vector((tgt[0], -tgt[2], tgt[1])) - co.location).to_track_quat("-Z", "Y").to_euler()
        sc.camera = co
        sc.render.resolution_x = 1280
        sc.render.resolution_y = 720
        sc.render.filepath = str(QA_V29 / fname)
        sc.cycles.samples = 48
        bpy.ops.render.render(write_still=True)

    render_view("LabV29CamNorth", [-2.68, 1.56, -10.35], [-6.55, 1.48, -9.20], 58, "lab-v29-offline-north.png")
    render_view("LabV29CamSouth", [-3.30, 1.50, -6.15], [-5.85, 1.24, -3.75], 56, "lab-v29-offline-south.png")

    # 烘焙并导出 scenes/lab/{architecture,furniture,roof,direct}.glb + manifest.json
    direct_all = direct + outside
    bpy.ops.object.select_all(action="DESELECT")
    for o in direct_all:
        if o.name in bpy.data.objects:
            o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_dir / "direct.glb"), export_format="GLB", use_selection=True,
        export_animations=False, export_materials="EXPORT", export_image_format="AUTO",
        export_texcoords=True, export_normals=True,
    )
    print(f"V29_LAB_DIRECT: {(out_dir / 'direct.glb').stat().st_size // 1024}KB", flush=True)

    sc.cycles.samples = 48
    groups = {}
    for gname, glist, res in [("architecture", arch, 2048), ("furniture", furn, 2048), ("roof", roof, 1024)]:
        merged = prep_mesh_group(glist, f"lab_{gname}")
        info = bake_mesh_group(sc, merged, gname, res, out_dir)
        if info:
            groups[gname] = info

    manifest = {
        "room": "lab",
        "version": "2.9",
        "doubleBay": True,
        "groups": groups,
        "direct": "direct.glb",
        "camera": {"position": [-2.68, 1.56, -10.35], "target": [-6.55, 1.48, -9.20], "fov": 58},
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"V29_LAB_DOUBLE_BAY_DONE in {round(time.monotonic() - t0, 1)}s", flush=True)


# ==================== 通用高质量烘焙函数 ====================

def prep_mesh_group(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    valid = []
    for o in objs:
        if o.name not in bpy.data.objects or o.type != "MESH":
            continue
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        for mod in list(o.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=mod.name)
            except Exception:
                pass
        o.select_set(False)
        valid.append(o)
    if not valid:
        return None
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    if len(valid) > 1:
        bpy.ops.object.join()
    m = bpy.context.object
    m.name = name
    if "BAKE_UV" in m.data.uv_layers:
        m.data.uv_layers.remove(m.data.uv_layers["BAKE_UV"])
    uv = m.data.uv_layers.new(name="BAKE_UV")
    m.data.uv_layers.active = uv
    uv.active_render = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    return m


def bake_mesh_group(sc, merged, gname, res, out_dir: Path):
    if merged is None:
        return None
    ts = time.monotonic()
    bpy.ops.object.select_all(action="DESELECT")
    merged.select_set(True)
    bpy.context.view_layer.objects.active = merged
    img = bpy.data.images.new(f"v29_b_{gname}", res, res, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Linear Rec.709"
    tmp = []
    for mat in merged.data.materials:
        if not mat or not mat.use_nodes:
            continue
        n = mat.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        mat.node_tree.nodes.active = n
        tmp.append((mat, n))
    b = sc.render.bake
    b.use_clear = True
    b.margin = 12
    b.margin_type = "EXTEND"
    b.use_pass_direct = True
    b.use_pass_indirect = True
    b.use_pass_color = True
    b.use_pass_diffuse = True
    b.use_pass_glossy = True
    b.use_pass_transmission = False
    b.use_pass_emit = True
    bpy.ops.object.bake(type="COMBINED", uv_layer="BAKE_UV")
    png_p = out_dir / f"{gname}.png"
    jpg_p = out_dir / f"{gname}.jpg"
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.color_depth = "8"
    img.save_render(str(png_p), scene=sc)
    im_p = Image.open(png_p).convert("RGB")
    luma = float(np.asarray(im_p, dtype=np.float32).mean())
    im_p.save(jpg_p, quality=92, optimize=True)
    png_p.unlink(missing_ok=True)
    for mat, n in tmp:
        mat.node_tree.nodes.remove(n)
    for u in list(merged.data.uv_layers):
        if u.name != "BAKE_UV":
            merged.data.uv_layers.remove(u)
    merged.data.uv_layers.active = merged.data.uv_layers["BAKE_UV"]
    merged.data.materials.clear()
    glb_p = out_dir / f"{gname}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb_p), export_format="GLB", use_selection=True,
        export_animations=False, export_materials="NONE", export_texcoords=True, export_normals=True,
    )
    print(f"V29_BAKED {out_dir.name}/{gname} ({res}px, luma={luma:.1f}) in {round(time.monotonic() - ts, 1)}s", flush=True)
    return {"file": glb_p.name, "texture": jpg_p.name, "bytes": glb_p.stat().st_size}


# ==================== 2. 02 / WRITING · 思考庭院（3 篇深度文章展碑 + 6 块正在思考） ====================

def build_v29_courtyard():
    """直接基于 courtyard-v27-master.blend 替换 3 块主展碑对象名与贴图（彻底去除重复产品广告，100% 专职深度写作与思考），保存 courtyard-v29-master.blend 并重导出 direct.glb！"""
    t0 = time.monotonic()
    src_blend = ROOT / "scenes" / "courtyard" / "courtyard-v27-master.blend"
    out_dir = ROOT / "scenes" / "courtyard"
    bpy.ops.wm.open_mainfile(filepath=str(src_blend))
    sc = bpy.context.scene

    # 3 块展碑（北主墙 + 东翼双展碑）升级为 3 篇原创深度长文展碑
    swap_specs = [
        ("Exhibit__actape",               "Exhibit__essay-chat-to-workbench", ROOMS_V29 / "writing-essay-workbench.png"),
        ("Exhibit__snug",                 "Exhibit__essay-agent-trust",       ROOMS_V29 / "writing-essay-trust.png"),
        ("Exhibit__ai-workflow-delivery", "Exhibit__research-vibe-coding",    ROOMS_V29 / "writing-essay-vibe.png"),
        # 卫星桌台面 3 张缩略纸页也同步切换为 3 篇原创长文手稿，彻底零跨室重复！
        ("SatArchiveSheet_Actape",        "SatWritingSheet_Workbench",        ROOMS_V29 / "writing-essay-workbench.png"),
        ("SatArchiveSheet_Snug",          "SatWritingSheet_Trust",            ROOMS_V29 / "writing-essay-trust.png"),
        ("SatArchiveSheet_Workflow",      "SatWritingSheet_Vibe",             ROOMS_V29 / "writing-essay-vibe.png"),
    ]
    swapped = 0
    for old_name, new_name, img_path in swap_specs:
        o = bpy.data.objects.get(old_name)
        if not o:
            continue
        o.name = new_name
        if o.data:
            o.data.name = new_name
        mat = garden_base.make_img_mat(f"MatV29_{new_name}", img_path, rough=0.88)
        o.data.materials.clear()
        o.data.materials.append(mat)
        swapped += 1

    print(f"V29_COURTYARD_SWAPPED: {swapped} exhibits", flush=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / "courtyard-v29-master.blend"))

    # 仅需重新导出 direct.glb（architecture / furniture 几何体与光影完全不变！）
    direct_names = [
        "Exhibit__essay-chat-to-workbench", "Exhibit__essay-agent-trust", "Exhibit__research-vibe-coding",
        "Exhibit__thought-01", "Exhibit__thought-02", "Exhibit__thought-03",
        "Exhibit__thought-04", "Exhibit__thought-05", "Exhibit__thought-06",
        "SatWritingSheet_Workbench", "SatWritingSheet_Trust", "SatWritingSheet_Vibe", "SatProcessSketchbook",
    ]
    bpy.ops.object.select_all(action="DESELECT")
    sel_cnt = 0
    for o in bpy.data.objects:
        if o.name in direct_names or o.name.startswith("GardenCornerOlive_") or o.name.startswith("GardenCornerLav_"):
            o.select_set(True)
            sel_cnt += 1
    bpy.ops.export_scene.gltf(
        filepath=str(out_dir / "direct.glb"), export_format="GLB", use_selection=True,
        export_animations=False, export_materials="EXPORT", export_image_format="AUTO",
        export_texcoords=True, export_normals=True,
    )
    print(f"V29_COURTYARD_DIRECT_OK ({sel_cnt} objs, {(out_dir / 'direct.glb').stat().st_size // 1024}KB) in {round(time.monotonic() - t0, 1)}s", flush=True)


# ==================== 3. 03 / NOTES · 产品拆解室（6 本纯外部 AI 产品拆解与测评杂志） ====================

def build_v29_notes():
    """基于 notes-v24-master.blend 将 6 本封面朝外杂志全部升级为外部 AI 产品拆解与测评，保存 notes-v29-master.blend 并重导出 direct.glb！"""
    t0 = time.monotonic()
    src_blend = ROOT / "scenes" / "notes" / "notes-v24-master.blend"
    out_dir = ROOT / "scenes" / "notes"
    bpy.ops.wm.open_mainfile(filepath=str(src_blend))

    # 原 3 本原创文章/研究杂志原地换装为 3 本外部 AI 产品拆解/测评杂志
    mag_swaps = [
        ("Book__essay-chat-to-workbench", "Book__note-ima-breakdown",        ROOMS_V29 / "mag-note-ima-breakdown.png"),
        ("Book__essay-agent-trust",       "Book__note-notebooklm-breakdown", ROOMS_V29 / "mag-note-notebooklm-breakdown.png"),
        ("Book__research-vibe-coding",    "Book__note-perplexity-review",    ROOMS_V29 / "mag-note-perplexity-review.png"),
    ]
    for old_n, new_n, img_p in mag_swaps:
        o = bpy.data.objects.get(old_n)
        if not o:
            continue
        o.name = new_n
        if o.data:
            o.data.name = new_n
        mat = rooms_base.make_img_mat(f"MatV29_{new_n}", img_p, rough=0.82)
        o.data.materials.clear()
        o.data.materials.append(mat)

    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / "notes-v29-master.blend"))

    direct_names = [
        "Book__note-ima-breakdown", "Book__note-notebooklm-breakdown", "Book__note-readwise-breakdown",
        "Book__note-granola-review", "Book__note-cursor-workflow", "Book__note-perplexity-review",
        "NotesTableSpread",
    ]
    bpy.ops.object.select_all(action="DESELECT")
    sel_cnt = 0
    for nm in direct_names:
        o = bpy.data.objects.get(nm)
        if o:
            o.select_set(True)
            sel_cnt += 1
    bpy.ops.export_scene.gltf(
        filepath=str(out_dir / "direct.glb"), export_format="GLB", use_selection=True,
        export_animations=False, export_materials="EXPORT", export_image_format="AUTO",
        export_texcoords=True, export_normals=True,
    )
    print(f"V29_NOTES_DIRECT_OK ({sel_cnt} objs, {(out_dir / 'direct.glb').stat().st_size // 1024}KB) in {round(time.monotonic() - t0, 1)}s", flush=True)


# ==================== 4. 04 / ABOUT · 关于我（同源 3D 哑光角色肖像画幅） ====================

def build_v29_about():
    """基于 about-v28-master.blend 将中央主画幅 Exhibit__about 换装为 2.9 同源 3D 哑光主理人肖像，保存 about-v29-master.blend 并重导出 direct.glb！"""
    t0 = time.monotonic()
    src_blend = ROOT / "scenes" / "about" / "about-v28-master.blend"
    out_dir = ROOT / "scenes" / "about"
    bpy.ops.wm.open_mainfile(filepath=str(src_blend))

    hero_obj = bpy.data.objects.get("Exhibit__about")
    if hero_obj:
        mat = wa_base.make_img_mat("MatAboutHeroV29", ROOMS_V29 / "about-3d-portrait-hero.png", rough=0.82)
        hero_obj.data.materials.clear()
        hero_obj.data.materials.append(mat)

    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / "about-v29-master.blend"))

    # 重拍离线审片图确认 3D 肖像在陶土红主墙上的实际观感
    sc = bpy.context.scene
    if not sc.camera:
        cd = bpy.data.cameras.new("AboutV29Cam")
        cd.sensor_fit = "VERTICAL"
        cd.sensor_height = 24.0
        cd.lens = 24.0 / (2.0 * math.tan(math.radians(56.0) * 0.5))
        co = bpy.data.objects.new("AboutV29Cam", cd)
        sc.collection.objects.link(co)
        co.location = Vector((-2.65, 28.0, 1.54))
        co.rotation_euler = (Vector((-6.85, 28.0, 1.56)) - co.location).to_track_quat("-Z", "Y").to_euler()
        sc.camera = co
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 720
    sc.render.filepath = str(QA_V29 / "about-v29-offline.png")
    sc.cycles.samples = 40
    bpy.ops.render.render(write_still=True)

    direct_names = {"Exhibit__about", "Exhibit__about-timeline", "Exhibit__about-craft", "Exhibit__about-contact", "AboutDeskOlive", "AboutGoboA"}
    bpy.ops.object.select_all(action="DESELECT")
    sel_cnt = 0
    for o in bpy.data.objects:
        if o.name in direct_names or o.name.startswith("AboutOliveLeaf_"):
            o.select_set(True)
            sel_cnt += 1
    bpy.ops.export_scene.gltf(
        filepath=str(out_dir / "direct.glb"), export_format="GLB", use_selection=True,
        export_animations=False, export_materials="EXPORT", export_image_format="AUTO",
        export_texcoords=True, export_normals=True,
    )
    print(f"V29_ABOUT_DIRECT_OK ({sel_cnt} objs, {(out_dir / 'direct.glb').stat().st_size // 1024}KB) in {round(time.monotonic() - t0, 1)}s", flush=True)


if __name__ == "__main__":
    arg = sys.argv[1].lower() if len(sys.argv) > 1 else "all"
    if arg in ("assets", "all"):
        generate_v29_graphics()
    if arg in ("lab", "all"):
        build_v29_double_bay_lab()
    if arg in ("courtyard", "all"):
        build_v29_courtyard()
    if arg in ("notes", "all"):
        build_v29_notes()
    if arg in ("about", "all"):
        build_v29_about()
    print(f"V29_ROOMS_PIPELINE_COMPLETE: {arg}", flush=True)
