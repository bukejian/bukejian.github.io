"""Rizet Ngan · Spatial Experience 2.9
长廊四门架构改造 + 6m 纯净石灰岩迎宾玄关 + 南端双开胡桃木拱门 + Kunsthaus Zürich 左墙三维立体古铜铭牌
Blender 5.2 Cycles OptiX 建模与烘焙脚本。

资产保护规则：
- 绝不覆写历史 scenes/corridor/corridor-master.blend！独立保存 scenes/corridor/corridor-v29-master.blend。
- 严格保留全部 2.7 干式庭院地面、橄榄树、柏树、藤蔓、薰衣草、石拱廊、吊灯与暖石铺装。
- 仅改造西墙 y=4.0 门洞为纯净迎宾铭牌墙（释放原 z=-4 门洞），并输出：
  1. scenes/corridor/{floor,walls,roof,props,foliage}.glb + *.jpg + manifest.json
  2. scenes/entrance/entrance_doors.glb（含可独立开合枢轴 DoorLeaf_L / DoorLeaf_R）
  3. scenes/entrance/wall_signage.glb（Kunsthaus Zürich 风格三维挤出金属立体字，无边框零白描边）
  4. scenes/doors/door_{lab,courtyard,notes,about}.glb（4 扇新版门画与门体）
  5. qa/v29/corridor-v29-foyer-offline.png（同机位玄关离线渲染审片图）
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
from mathutils import Vector, Euler
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import build_corridor_and_doors as base  # 复用 2.7 已经过验证的全部地中海材质、树、拱廊与烘焙基础函数

TEX = ROOT / "assets" / "textures"
FOLIAGE = ROOT / "assets" / "foliage"
DOORS_IMG = ROOT / "assets" / "doors"
SKY_IMG = ROOT / "assets" / "sky" / "mediterranean-sky-dome.jpg"
FONT_SERIF = ROOT / "assets" / "fonts" / "InstrumentSerif-Regular.ttf"
FONT_SANS = ROOT / "assets" / "fonts" / "InstrumentSans-Regular.ttf"
FONT_ZH = Path(r"C:\Windows\Fonts\msyh.ttc")

OUT_COR = ROOT / "scenes" / "corridor"
OUT_ENT = ROOT / "scenes" / "entrance"
OUT_DOORS = ROOT / "scenes" / "doors"
OUT_QA = ROOT / "qa" / "v29"
for d in (OUT_COR, OUT_ENT, OUT_DOORS, OUT_QA):
    d.mkdir(parents=True, exist_ok=True)


def load_pil_font(path: Path, size: int):
    try:
        if path.exists():
            return ImageFont.truetype(str(path), size)
    except Exception:
        pass
    return ImageFont.load_default()


def build_v29_door_artworks():
    """在既有高清艺术门画基础上，更新 4 扇门的 2.9 统一标题（01 Lab & Works / 02 Writing / 03 Notes / 04 About）。"""
    specs = [
        ("lab",       DOORS_IMG / "lab.jpg",       "01", "Lab & Works", "造物工坊"),
        ("courtyard", DOORS_IMG / "courtyard.jpg", "02", "Writing",     "思考庭院"),
        ("notes",     DOORS_IMG / "notes.jpg",     "03", "Notes",       "产品拆解"),
        ("about",     DOORS_IMG / "about.jpg",     "04", "About",       "关于我"),
    ]
    out_paths = {}
    for slug, src_p, num, en, zh in specs:
        im = Image.open(src_p).convert("RGB")
        W, H = im.size
        # 保留原门画精美的下半部场景插画，在门拱顶部做柔和同色温渐变重排新版 4 室标题，避免旧标题重影
        arr = np.asarray(im, dtype=np.float32)
        top_band = arr[int(H * 0.04):int(H * 0.09), int(W * 0.30):int(W * 0.70)].reshape(-1, 3)
        sky_col = tuple(int(v) for v in np.median(top_band, axis=0))
        dr = ImageDraw.Draw(im, "RGBA")
        # 顶部柔和遮盖原旧字区域 (y = 6.5% .. 34.5%，彻底覆盖原有中文副标题零重影！)
        y_top, y_bot = int(H * 0.065), int(H * 0.345)
        for y in range(y_top, y_bot):
            t = (y - y_top) / max(1, y_bot - y_top)
            if t < 0.10:
                a = int(255 * (t / 0.10))
            elif t > 0.84:
                a = int(255 * (1.0 - (t - 0.84) / 0.16))
            else:
                a = 255
            dr.line([(0, y), (W, y)], fill=(*sky_col, a))

        # 依据底色明暗自动选用深胡桃墨或暖象牙字色
        luma = 0.299 * sky_col[0] + 0.587 * sky_col[1] + 0.114 * sky_col[2]
        fg = (38, 33, 28, 255) if luma > 135 else (246, 242, 234, 255)
        fg_sub = (112, 92, 70, 235) if luma > 135 else (228, 214, 192, 235)

        f_num = load_pil_font(FONT_SANS, 28)
        f_en = load_pil_font(FONT_SERIF, 92)
        f_zh = load_pil_font(FONT_ZH, 34)
        dr.text((W * 0.5, int(H * 0.105)), num, font=f_num, fill=fg_sub, anchor="mm")
        dr.text((W * 0.5, int(H * 0.165)), en, font=f_en, fill=fg, anchor="mm")
        dr.text((W * 0.5, int(H * 0.228)), zh, font=f_zh, fill=fg_sub, anchor="mm")

        dst = DOORS_IMG / f"v29-{slug}.jpg"
        im.save(dst, quality=90, optimize=True)
        out_paths[slug] = dst
    return out_paths


def add_3d_text(name, body, font_path: Path, size, extrude, bevel, loc, rot, mat, align_x="LEFT", space_char=1.0, col=None):
    """在 Blender 中直接创建真实三维挤出字体并转为网格（用于 Kunsthaus Zürich 墙面立体金属铭牌）。"""
    bpy.ops.object.text_add(location=loc, rotation=Euler(rot, "XYZ"))
    o = bpy.context.object
    o.name = name
    o.data.body = body
    if font_path.exists():
        o.data.font = bpy.data.fonts.load(str(font_path), check_existing=True)
    o.data.size = size
    o.data.space_character = space_char
    o.data.align_x = align_x
    o.data.align_y = "CENTER"
    o.data.extrude = extrude
    o.data.bevel_depth = bevel
    o.data.bevel_resolution = 2
    o.data.resolution_u = 8
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.object
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    if col is not None:
        col.append(o)
    return o


def build_kunsthaus_wall_signage(bronze_dark_mat, brass_mat, stone_charcoal_mat):
    """构建 Kunsthaus Zürich 风格左墙直嵌三维立体金属字（无外框、无白底、无发光描边，面向 +X 长廊通道）。"""
    sign_objs = []
    # 位于迎宾玄关左墙 x = -1.974（墙面表面 x = -1.980），y_start = 4.30 延伸至 y = 6.10（确保 16:9 与 16:10 桌面视口均 100% 完整展示 R 开头，留足左侧呼吸感！）
    rot_east = (math.pi * 0.5, 0.0, math.pi * 0.5)
    wx = -1.974
    y_start = 4.30

    # 1. 主标题：Rizet Ngan（优雅现代衬线，深烟熏胡桃青铜立体字）
    add_3d_text(
        "Sign_Name", "Rizet Ngan", FONT_SERIF,
        size=0.44, extrude=0.0055, bevel=0.0012,
        loc=(wx, y_start, 1.88), rot=rot_east,
        mat=bronze_dark_mat, align_x="LEFT", space_char=1.02, col=sign_objs,
    )
    # 2. 身份行：AI PRODUCT MANAGER（宽字距现代几何无衬线，拉丝香槟古铜立体字）
    add_3d_text(
        "Sign_Role", "AI  PRODUCT  MANAGER", FONT_SANS,
        size=0.080, extrude=0.0040, bevel=0.0008,
        loc=(wx, y_start + 0.02, 1.54), rot=rot_east,
        mat=brass_mat, align_x="LEFT", space_char=1.28, col=sign_objs,
    )
    # 3. 极细拉丝古铜建筑分割线
    base.add_box("Sign_BrassRule", (wx + 0.003, y_start + 0.74, 1.41), (0.005, 1.44, 0.005), brass_mat, bevel=0.001, col=sign_objs)
    # 4. 中文专业标签（克制细字重暖灰青铜石色，无任何废话引导语）
    add_3d_text(
        "Sign_Tags", "AI 产品实践  ·  产品判断  ·  原型实验", FONT_ZH,
        size=0.074, extrude=0.0032, bevel=0.0006,
        loc=(wx, y_start + 0.02, 1.26), rot=rot_east,
        mat=stone_charcoal_mat, align_x="LEFT", space_char=1.06, col=sign_objs,
    )
    return sign_objs


def build_double_entrance_doors(plaster_mat, walnut_deep, walnut_warm, brass_mat, bronze_dark):
    """构建南端正门石拱入口墙与可独立推开的双扇胡桃木大门（Blender y = 0.72 -> Three.js z = -0.72）。
    导出至 scenes/entrance/entrance_doors.glb，保留独立枢轴节点 DoorPivot_L / DoorPivot_R。
    """
    portal_objs = []
    py = 0.72
    arch_r = 1.24
    spring_h = 2.02

    # 1. 石拱入口墙（位于 XZ 平面，沿 Y 挤出厚度 0.42m，开口对称居中于 x = 0）
    half_w = 2.46
    height = 3.74
    thick = 0.42
    pts = [(-half_w, 0.0), (-arch_r, 0.0), (-arch_r, spring_h)]
    segs = 32
    for i in range(1, segs):
        ang = math.pi - i * math.pi / segs
        pts.append((arch_r * math.cos(ang), spring_h + arch_r * math.sin(ang)))
    pts.extend([(arch_r, spring_h), (arch_r, 0.0), (half_w, 0.0), (half_w, height), (-half_w, height)])

    bm = bmesh.new()
    v_f = [bm.verts.new((px, py - thick * 0.5, pz)) for px, pz in pts]
    v_b = [bm.verts.new((px, py + thick * 0.5, pz)) for px, pz in pts]
    bm.faces.new(v_f)
    bm.faces.new(list(reversed(v_b)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((v_f[i], v_b[i], v_b[j], v_f[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("EntrancePortalWall")
    bm.to_mesh(me)
    bm.free()
    pw = bpy.data.objects.new("EntrancePortalWall", me)
    bpy.context.scene.collection.objects.link(pw)
    pw.data.materials.append(plaster_mat)
    bv = pw.modifiers.new("Bevel", "BEVEL")
    bv.width = 0.014
    bv.segments = 2
    portal_objs.append(pw)

    # 2. 门拱胡桃木包边套框
    inner_pts = [(-arch_r, 0.0), (-arch_r, spring_h)]
    for i in range(1, segs):
        a = math.pi - i * math.pi / segs
        inner_pts.append((arch_r * math.cos(a), spring_h + arch_r * math.sin(a)))
    inner_pts.extend([(arch_r, spring_h), (arch_r, 0.0)])
    r_out = arch_r + 0.10
    outer_pts = [(-r_out, 0.0), (-r_out, spring_h)]
    for i in range(1, segs):
        a = math.pi - i * math.pi / segs
        outer_pts.append((r_out * math.cos(a), spring_h + r_out * math.sin(a)))
    outer_pts.extend([(r_out, spring_h), (r_out, 0.0)])
    bm2 = bmesh.new()
    f_d = 0.36
    in_f = [bm2.verts.new((px, py - f_d * 0.5, pz)) for px, pz in inner_pts]
    in_b = [bm2.verts.new((px, py + f_d * 0.5, pz)) for px, pz in inner_pts]
    out_f = [bm2.verts.new((px, py - f_d * 0.5, pz)) for px, pz in outer_pts]
    out_b = [bm2.verts.new((px, py + f_d * 0.5, pz)) for px, pz in outer_pts]
    for i in range(len(inner_pts) - 1):
        bm2.faces.new((out_f[i], in_f[i], in_f[i + 1], out_f[i + 1]))
        bm2.faces.new((in_b[i], out_b[i], out_b[i + 1], in_b[i + 1]))
        bm2.faces.new((in_f[i], in_b[i], in_b[i + 1], in_f[i + 1]))
        bm2.faces.new((out_b[i], out_f[i], out_f[i + 1], out_b[i + 1]))
    bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
    me2 = bpy.data.meshes.new("EntranceArchFrame")
    bm2.to_mesh(me2)
    bm2.free()
    pf = bpy.data.objects.new("EntranceArchFrame", me2)
    bpy.context.scene.collection.objects.link(pf)
    pf.data.materials.append(walnut_deep)
    portal_objs.append(pf)

    # 3. 门楣外侧克制古铜字标：RIZET NGAN · STUDIO（面对外部 -Y，供推门前凝视）
    add_3d_text(
        "PortalLintelTitle", "RIZET  NGAN  ·  STUDIO", FONT_SANS,
        size=0.088, extrude=0.004, bevel=0.001,
        loc=(0.0, py - thick * 0.5 - 0.004, 3.48), rot=(math.pi * 0.5, 0.0, 0.0),
        mat=brass_mat, align_x="CENTER", space_char=1.22, col=portal_objs,
    )

    # 4. 左右双扇半拱形胡桃木实木大门（挂在 DoorPivot_L / DoorPivot_R 下，支持向内平滑推开 ±78°！）
    pivots = []
    for side, sgn in (("L", -1.0), ("R", 1.0)):
        piv = bpy.data.objects.new(f"DoorPivot_{side}", None)
        bpy.context.scene.collection.objects.link(piv)
        piv.location = (sgn * (arch_r - 0.015), py, 0.0)
        pivots.append(piv)

        # 单扇半拱门板几何（以门轴为局部 x=0，向中缝延伸 width = arch_r - 0.025）
        leaf_w = arch_r - 0.022
        lpts = [(0.0, 0.0), (0.0, spring_h)]
        # 从门轴上方圆弧延伸到门中缝顶点 (x = -sgn * leaf_w, z = spring_h + arch_r)
        for k in range(1, 17):
            # sgn=-1(左门): ang 从 pi 走到 pi/2；sgn=+1(右门): ang 从 0 走到 pi/2
            ang = (math.pi - k * (math.pi * 0.5) / 16.0) if sgn < 0 else (k * (math.pi * 0.5) / 16.0)
            lx = (arch_r - 0.018) * math.cos(ang) - sgn * (arch_r - 0.015)
            lz = spring_h + (arch_r - 0.018) * math.sin(ang)
            lpts.append((lx, lz))
        lpts.append((-sgn * leaf_w, 0.0))

        bml = bmesh.new()
        d_th = 0.068
        vf = [bml.verts.new((lx, -d_th * 0.5, lz)) for lx, lz in lpts]
        vb = [bml.verts.new((lx, d_th * 0.5, lz)) for lx, lz in lpts]
        if sgn < 0:
            bml.faces.new(vf)
            bml.faces.new(list(reversed(vb)))
        else:
            bml.faces.new(list(reversed(vf)))
            bml.faces.new(vb)
        ln = len(lpts)
        for i in range(ln):
            j = (i + 1) % ln
            bml.faces.new((vf[i], vb[i], vb[j], vf[j]))
        bmesh.ops.recalc_face_normals(bml, faces=bml.faces)
        mel = bpy.data.meshes.new(f"DoorLeaf_{side}")
        bml.to_mesh(mel)
        bml.free()
        leaf = bpy.data.objects.new(f"DoorLeaf_{side}", mel)
        bpy.context.scene.collection.objects.link(leaf)
        leaf.data.materials.append(walnut_warm)
        leaf.parent = piv

        # 精致建筑线脚装饰框与底部古铜护踢板
        cx = -sgn * leaf_w * 0.5
        for z_pan, h_pan in ((0.64, 0.72), (1.58, 0.82)):
            for sy in (-d_th * 0.5 - 0.008, d_th * 0.5 + 0.008):
                pan = base.add_box(f"DoorPanel_{side}_{z_pan:.1f}_{sy:.2f}", (cx, sy, z_pan), (leaf_w * 0.70, 0.016, h_pan), walnut_deep, 0.004)
                pan.parent = piv
        kick = base.add_box(f"DoorKick_{side}", (cx, 0.0, 0.09), (leaf_w * 0.96, d_th + 0.012, 0.16), brass_mat, 0.003)
        kick.parent = piv

        # 修长建筑拉丝古铜竖向大门拉手（内外双侧）
        hx = -sgn * (leaf_w - 0.14)
        for sy in (-1.0, 1.0):
            bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.015, depth=0.92, location=(hx, sy * (d_th * 0.5 + 0.052), 1.24))
            bar = bpy.context.object
            bar.name = f"DoorHandle_{side}_{sy:.0f}"
            bar.data.materials.append(brass_mat)
            bar.parent = piv
            for hz in (0.86, 1.62):
                st = base.add_box(f"DoorHStand_{side}_{sy:.0f}_{hz:.1f}", (hx, sy * (d_th * 0.5 + 0.026), hz), (0.022, 0.052, 0.022), bronze_dark, 0.003)
                st.parent = piv

    # 统一应用修改器
    bpy.ops.object.select_all(action="DESELECT")
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.modifiers:
            bpy.context.view_layer.objects.active = o
            o.select_set(True)
            for mod in list(o.modifiers):
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception:
                    pass
            o.select_set(False)

    return portal_objs, pivots


def export_clean_glb(objs, filepath: Path):
    bpy.ops.object.select_all(action="DESELECT")
    def sel_rec(o):
        o.select_set(True)
        for ch in o.children:
            sel_rec(ch)
    for o in objs:
        if o.name in bpy.data.objects:
            sel_rec(o)
    bpy.ops.export_scene.gltf(
        filepath=str(filepath),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
    )
    print(f"V29_EXPORT_GLB: {filepath.name} ({filepath.stat().st_size // 1024} KB)", flush=True)


def build_v29_corridor():
    t_all = time.monotonic()
    door_art_map = build_v29_door_artworks()
    sc = base.reset_scene()

    # 复用 2.7 完整地中海暖石×深胡桃×哑光古铜物理材质体系
    plaster_warm = base.make_pbr_mat("WarmPlaster", "F2F0EB", rough=0.92, pbr_folder="Plaster001", scale=(0.45, 0.45, 0.45), bump_strength=0.22, tex_mix=0.40, noise_var=0.07)
    plaster_arch = base.make_pbr_mat("ArchLimestone", "ECE8DF", rough=0.90, pbr_folder="Plaster001", scale=(0.50, 0.50, 0.50), bump_strength=0.24, tex_mix=0.44, noise_var=0.08)
    stone_cap = base.make_pbr_mat("StoneCap", "DED8CC", rough=0.82, custom_tex=TEX / "travertine-warm.jpg", scale=(0.8, 0.8, 0.8), tex_mix=0.42, noise_var=0.06)
    walnut_deep = base.make_pbr_mat("WalnutDeep", "5E4433", rough=0.42, pbr_folder="Wood094", scale=(0.8, 0.8, 0.8), bump_strength=0.20, tex_mix=0.64, noise_var=0.08)
    walnut_warm = base.make_pbr_mat("WalnutWarm", "74543F", rough=0.40, pbr_folder="Wood094", scale=(0.9, 0.9, 0.9), bump_strength=0.18, tex_mix=0.60, noise_var=0.08)
    brass = base.make_pbr_mat("AntiqueBrass", "B08D57", rough=0.28, metal=0.90, noise_var=0.03)
    bronze_dark = base.make_pbr_mat("SmokedBronze", "2B241E", rough=0.36, metal=0.62, noise_var=0.03)
    stone_charcoal = base.make_pbr_mat("WarmStoneInk", "524B43", rough=0.52, metal=0.20, noise_var=0.03)
    glow_warm = base.make_emissive_mat("WarmLampGlow", "FAE8BE", strength=4.2)
    terracotta = base.make_pbr_mat("TerracottaClay", "A04D3E", rough=0.84, pbr_folder="Plaster001", scale=(1.1, 1.1, 1.1), bump_strength=0.26, tex_mix=0.42, noise_var=0.10)
    terra_wall = base.make_pbr_mat("TerracottaWall", "A95645", rough=0.90, pbr_folder="Plaster001", scale=(0.45, 0.45, 0.45), bump_strength=0.26, tex_mix=0.45, noise_var=0.09)
    pot_sage = base.make_pbr_mat("SageCeramicPot", "849176", rough=0.72, pbr_folder="Plaster001", scale=(1.2, 1.2, 1.2), bump_strength=0.18, tex_mix=0.40, noise_var=0.09)
    bark_mat = base.make_pbr_mat("OliveBark", "655442", rough=0.92, custom_tex=TEX / "bark-paint.jpg", scale=(1.3, 1.3, 0.8), tex_mix=0.74, noise_var=0.11)
    linen_cloth = base.make_pbr_mat("LinenDrape", "EAE4D8", rough=0.94, pbr_folder="Plaster001", scale=(2.5, 2.5, 2.5), bump_strength=0.10, tex_mix=0.32, noise_var=0.05)
    garden_grass = base.make_pbr_mat("MediterraneanMeadow", "7B8968", rough=0.95, pbr_folder="Plaster001", scale=(0.35, 0.35, 0.35), bump_strength=0.22, tex_mix=0.46, noise_var=0.12)
    dry_gravel = base.make_dry_gravel_mat("DryCourtyardGravel")
    dry_path_stone = base.make_pbr_mat("DryPathLimestone", "E4E0D7", rough=0.72, custom_tex=TEX / "travertine-warm.jpg", scale=(0.75, 0.75, 0.75), bump_strength=0.16, tex_mix=0.48, noise_var=0.06)
    dry_edging_stone = base.make_pbr_mat("DryEdgingStone", "DAD3C5", rough=0.80, custom_tex=TEX / "travertine-warm.jpg", scale=(0.65, 0.65, 0.65), bump_strength=0.20, tex_mix=0.50, noise_var=0.07)
    rock_mat = base.make_pbr_mat("GardenRock", "E2DBD0", rough=0.92, pbr_folder="Plaster001", scale=(0.75, 0.75, 0.75), bump_strength=0.34, tex_mix=0.50, noise_var=0.10)
    mortar_mat = base.make_pbr_mat("StoneMortar", "C9C1B3", rough=0.94, noise_var=0.05)

    flagstone_mats = [
        base.make_pbr_mat(f"Travertine_{i}", hx, rough=0.62 + (i % 3) * 0.05, custom_tex=TEX / "travertine-warm.jpg",
                          scale=(0.85, 0.85, 0.85), tex_mix=0.46, noise_var=0.07)
        for i, hx in enumerate(["E6E1D7", "DFD9CD", "EAE5DC", "D9D2C5", "E3DED4", "E8E3DA"])
    ]
    book_mats = [
        base.make_pbr_mat("BookCream", "E8DEC8", rough=0.88),
        base.make_pbr_mat("BookOlive", "5A6D53", rough=0.88),
        base.make_pbr_mat("BookTerra", "9D5940", rough=0.88),
    ]
    olive_mat_a = base.make_alpha_foliage_mat("OliveFoliageA", FOLIAGE / "olive-branch.png", "F5F3E8")
    olive_mat_b = base.make_alpha_foliage_mat("OliveFoliageB", FOLIAGE / "olive-branch-b.png", "EAE7D6")
    cypress_mat = base.make_alpha_foliage_mat("CypressFoliage", FOLIAGE / "olive-branch-b.png", "4B6644")
    vine_mat = base.make_alpha_foliage_mat("VineFlowers", FOLIAGE / "vine-flowers.png", "FFFDF5")
    lavender_mat = base.make_alpha_foliage_mat("LavenderMat", FOLIAGE / "lavender-clump.png", "F8F4FF")
    rosemary_mat = base.make_alpha_foliage_mat("RosemarySageMat", FOLIAGE / "olive-branch.png", "849176")

    floor_objs, wall_objs, roof_objs, props_objs, foliage_objs = [], [], [], [], []

    # 1. 地面铺装 + 2.7 干式艺术庭院基底（完整保留）
    base.add_box("MortarBed", (0.2, 16.0, -0.055), (5.4, 30.0, 0.08), mortar_mat, bevel=0.0, col=floor_objs)
    rng = random.Random(2026)
    rows = 36
    row_len = 30.0 / rows
    for r in range(rows):
        y_c = 1.0 + (r + 0.5) * row_len
        offset = 0.28 if (r % 2 == 1) else 0.0
        for c_i, xc in enumerate([-1.72, -0.58, 0.56, 1.70]):
            base.add_box(
                f"Flagstone_{r}_{c_i}",
                (xc + (offset * 0.14 if c_i in (1, 2) else 0.0), y_c, -0.022 + rng.uniform(-0.001, 0.001)),
                (1.132, row_len - 0.006, 0.044),
                flagstone_mats[(r * 3 + c_i + rng.randrange(2)) % len(flagstone_mats)],
                bevel=0.004, col=floor_objs,
            )
    base.add_box("GardenTerraceWalk", (3.65, 16.0, -0.06), (2.4, 30.0, 0.10), flagstone_mats[1], bevel=0.01, col=floor_objs)
    base.add_box("GardenLawn_South", (11.175, 4.85, -0.145), (12.65, 7.70, 0.24), garden_grass, bevel=0.0, col=floor_objs)
    base.add_box("GardenLawn_North", (11.175, 26.65, -0.145), (12.65, 8.70, 0.24), garden_grass, bevel=0.0, col=floor_objs)
    base.add_box("GardenLawn_East",  (13.350, 15.50, -0.145), (8.30, 13.60, 0.24), garden_grass, bevel=0.0, col=floor_objs)
    base.add_box("DryCourtyardGravelBed", (7.025, 15.50, -0.060), (4.35, 13.60, 0.10), dry_gravel, bevel=0.004, col=floor_objs)
    mw, ml = 1.35 / 2, 13.10 / 16
    for ix in range(2):
        for iy in range(16):
            mat_p = dry_path_stone if (ix + iy) % 2 == 0 else flagstone_mats[(ix * 2 + iy) % len(flagstone_mats)]
            base.add_box(f"DryPathMain_{ix}_{iy}", (4.85 + (ix + 0.5) * mw, 8.95 + (iy + 0.5) * ml, -0.005), (mw - 0.008, ml - 0.008, 0.010), mat_p, bevel=0.0025, col=floor_objs)
    cw, cl = (9.05 - 6.20) / 3, (16.495 - 15.145) / 2
    for ix in range(3):
        for iy in range(2):
            mat_p = dry_path_stone if (ix + iy) % 2 == 0 else flagstone_mats[(ix + iy + 1) % len(flagstone_mats)]
            base.add_box(f"DryPathCross_{ix}_{iy}", (6.20 + (ix + 0.5) * cw, 15.145 + (iy + 0.5) * cl, -0.005), (cw - 0.008, cl - 0.008, 0.010), mat_p, bevel=0.0025, col=floor_objs)
    base.add_box("DryEdging_South", (7.025, 8.74, -0.006), (4.35, 0.08, 0.012), dry_edging_stone, bevel=0.002, col=floor_objs)
    base.add_box("DryEdging_North", (7.025, 22.26, -0.006), (4.35, 0.08, 0.012), dry_edging_stone, bevel=0.002, col=floor_objs)
    base.add_box("DryEdging_EastSouth", (9.16, 11.922, -0.006), (0.08, 6.445, 0.012), dry_edging_stone, bevel=0.002, col=floor_objs)
    base.add_box("DryEdging_EastNorth", (9.16, 19.397, -0.006), (0.08, 5.805, 0.012), dry_edging_stone, bevel=0.002, col=floor_objs)

    # 2. 【2.9 核心改造】西墙：y=4.0 封为 6m 纯净石灰岩迎宾玄关实墙（专供 Kunsthaus Zürich 立体古铜铭牌），西侧仅开 3 扇门（10/22/28）！
    base.add_box("WestWall_FoyerSolid", (-2.20, 4.0, 1.84), (0.44, 6.0, 3.68), plaster_warm, bevel=0.012, col=wall_objs)
    base.add_box("WestPlinth_Foyer", (-1.96, 4.0, 0.075), (0.06, 5.96, 0.15), stone_cap, 0.008, col=wall_objs)

    west_stations = [(10.0, "lab"), (22.0, "notes"), (28.0, "about")]
    for y_st, slug in west_stations:
        base.extrude_arch_wall(f"WestWall_{slug}", -2.20, y_st, 6.0, 3.68, 0.44, 0.98, 2.04, plaster_warm, bevel=0.016, col=wall_objs)
        base.add_arch_frame(f"WestDoorFrame_{slug}", -2.14, y_st, 0.96, 2.04, 0.095, 0.34, walnut_deep, col=wall_objs)
        for dy in (-2.02, 2.02):
            base.add_box(f"WestPlinth_{slug}_{dy:.1f}", (-1.96, y_st + dy, 0.075), (0.06, 1.92, 0.15), stone_cap, 0.008, col=wall_objs)

    base.add_box("WestWall_GardenSolid", (-2.20, 16.0, 1.84), (0.44, 6.0, 3.68), plaster_warm, bevel=0.012, col=wall_objs)
    base.add_box("WestPlinth_Garden", (-1.96, 16.0, 0.075), (0.06, 5.96, 0.15), stone_cap, 0.008, col=wall_objs)

    for y_lamp in [1.4, 6.8, 13.0, 19.0, 25.0]:
        base.add_sconce(f"WallSconce_{y_lamp:.1f}", -1.97, y_lamp, 1.88, 1.0, brass, glow_warm, wall_objs)

    # 3. 右侧地中海石拱廊 + 攀援藤蔓（完整保留）
    for y_st in [4.0, 10.0, 16.0, 22.0, 28.0]:
        base.extrude_arch_wall(f"EastArcade_{y_st:.0f}", 2.20, y_st, 6.0, 3.68, 0.48, 1.84, 1.66, plaster_arch, bevel=0.018, col=wall_objs)
        for side_y in (-2.55, 2.55):
            base.add_box(f"PierBase_{y_st:.0f}_{side_y:.1f}", (2.20, y_st + side_y, 0.14), (0.56, 0.88, 0.28), stone_cap, 0.014, col=wall_objs)
        if abs(y_st - 16.0) > 0.5:
            base.add_box(f"LowParapet_{y_st:.0f}", (2.26, y_st, 0.30), (0.38, 3.72, 0.60), plaster_arch, 0.014, col=wall_objs)
            base.add_box(f"ParapetCap_{y_st:.0f}", (2.26, y_st, 0.625), (0.46, 3.76, 0.065), stone_cap, 0.012, col=wall_objs)

    for idx_v, vy in enumerate([6.85, 12.85, 18.85, 24.85]):
        for sub_i, (dx, dy, dz, w, h, rot) in enumerate([
            (1.88, vy + 0.05, 1.35, 0.92, 2.25, (0.04, -0.06, math.pi * 0.50)),
            (2.05, vy - 0.38, 1.55, 0.88, 2.05, (0.10, 0.05, 0.18)),
            (2.06, vy + 0.36, 1.65, 0.84, 1.95, (-0.08, 0.06, -0.22)),
            (1.78, vy - 0.15, 2.72, 1.15, 0.95, (0.48, 0.12, math.pi * 0.45)),
        ]):
            base.add_foliage_card(f"ArchVine_{idx_v}_{sub_i}", (dx, dy, dz), w, h, Euler(rot, "XYZ"), vine_mat, bend=0.18, col=foliage_objs)

    # 4. 顶面深胡桃木密集横梁 + 吊灯
    base.add_box("CorridorCeiling", (0.0, 16.0, 3.74), (5.0, 30.0, 0.18), plaster_warm, bevel=0.0, col=roof_objs)
    for i in range(20):
        base.add_box(f"CeilingBeam_{i}", (0.0, 1.75 + i * 1.50, 3.50), (4.68, 0.24, 0.28), walnut_deep, bevel=0.014, col=roof_objs)
    for sx in (-1.94, 1.94):
        base.add_box(f"SideStringer_{sx:.1f}", (sx, 16.0, 3.34), (0.14, 30.0, 0.14), walnut_deep, bevel=0.008, col=roof_objs)
    for y_st in [4.0, 10.0, 16.0, 22.0, 28.0]:
        base.add_lantern(f"Lantern_{y_st:.0f}", 0.0, y_st, 3.64, brass, glow_warm, roof_objs)

    # 5. 长廊生活气息陈设（玄关左墙 y=2.2..6.2 保持画廊级负空间留白，长凳稳置于 y=7.1 / 16.0 / 25.0）
    base.add_slat_bench("Bench_A", -1.68, 7.25, walnut_warm, book_mats, props_objs)
    base.add_slat_bench("Bench_B", -1.68, 16.0, walnut_warm, book_mats, props_objs)
    base.add_slat_bench("Bench_C", -1.68, 25.0, walnut_warm, book_mats, props_objs)
    for idx_p, (px, py, pz, pr, ph, pm, pseed) in enumerate([
        (-1.66, 1.72, 0.0, 0.26, 0.52, terracotta, 101),
        (-1.68, 12.6, 0.0, 0.24, 0.52, pot_sage, 102),
        (-1.66, 19.2, 0.0, 0.27, 0.54, terracotta, 103),
        (-1.68, 29.8, 0.0, 0.25, 0.50, pot_sage, 104),
    ]):
        base.add_lathed_pot(f"CorridorPot_{idx_p}", (px, py, pz), pr, ph, pm, col=props_objs)
        for k in range(3):
            base.add_foliage_card(f"PotOlive_{idx_p}_{k}", (px, py, pz + ph * 0.85), 0.76, 0.84, Euler((0.18, 0.0, k * 2.1 + idx_p), "XYZ"), olive_mat_a if k % 2 == 0 else olive_mat_b, bend=0.14, col=foliage_objs)

    base.add_lathed_pot("ParapetVase_A", (2.22, 3.15, 0.658), 0.18, 0.42, stone_cap, col=props_objs)
    for k in range(2):
        base.add_foliage_card(f"ParapetOlive_A_{k}", (2.22, 3.15, 1.00), 0.58, 0.64, Euler((0.12, 0, k * 1.6), "XYZ"), olive_mat_a, 0.10, foliage_objs)
    base.add_box("ParapetLinen", (2.22, 3.72, 0.665), (0.48, 0.52, 0.016), linen_cloth, 0.005, col=props_objs)
    base.add_box("ParapetLinenDrop", (1.98, 3.72, 0.52), (0.018, 0.42, 0.30), linen_cloth, 0.005, col=props_objs)
    for k, bm in enumerate(book_mats):
        b = base.add_box(f"ParapetBook_{k}", (2.22, 3.68, 0.688 + k * 0.032), (0.24, 0.30, 0.030), bm, 0.003, col=props_objs)
        b.rotation_euler.z = (k - 1) * 0.06

    # 6. 庭院橄榄树、雕塑石组、薰衣草、柏树与远景亭廊（100% 沿用 2.7 构图）
    for loc, sc_t, lx, ly, sd in [
        ((3.65, 4.6, -0.08), 1.18, -0.78, -0.18, 301),
        ((3.82, 10.6, -0.08), 1.16, -0.78, 0.22, 302),
        ((4.42, 20.15, -0.08), 1.16, -0.72, -0.42, 303),
        ((3.75, 24.4, -0.08), 1.18, -0.78, 0.22, 304),
        ((3.80, 28.8, -0.08), 1.16, -0.76, -0.16, 305),
    ]:
        base.add_olive_tree(loc, sc_t, lx, ly, sd, bark_mat, [olive_mat_a, olive_mat_b], props_objs, foliage_objs)
    for s_idx in range(15):
        sy = 2.0 + s_idx * 1.95
        in_g = 12.8 <= sy <= 19.2
        base.add_foliage_card(f"CanopyOverhang_{s_idx}", (3.15 + (s_idx % 3) * 0.30, sy, (2.92 if in_g else 2.45) + (s_idx % 2) * 0.45), 1.75, 1.55, Euler((0.35 + (s_idx % 3) * 0.14, -0.28, s_idx * 1.1), "XYZ"), olive_mat_a if s_idx % 2 == 0 else olive_mat_b, bend=0.18, col=foliage_objs)

    base.add_sculptural_rock("GardenBoulder_1", (8.42, 10.35, 0.08), (0.88, 0.78, 0.54), 401, rock_mat, props_objs, base_clip=-0.26)
    base.add_sculptural_rock("GardenBoulder_2", (5.25, 23.80, 0.08), (0.90, 0.80, 0.56), 402, rock_mat, props_objs, base_clip=-0.26)
    for rname, rloc, rscale, rseed in [
        ("DryRock_SouthA", (7.35, 11.42, 0.03), (0.48, 0.38, 0.24), 411),
        ("DryRock_SouthB", (7.65, 9.48, 0.03),  (0.40, 0.34, 0.20), 412),
        ("DryRock_MidS",   (8.68, 12.45, 0.03), (0.42, 0.34, 0.22), 413),
        ("DryRock_NorthA", (8.46, 21.74, 0.04), (0.46, 0.38, 0.24), 414),
        ("DryRock_NorthB", (7.20, 21.82, 0.02), (0.36, 0.30, 0.18), 415),
    ]:
        base.add_sculptural_rock(rname, rloc, rscale, rseed, rock_mat, props_objs, base_clip=-0.22)
    for idx_dl, (dlx, dly, dlw, dlh) in enumerate([(7.15, 9.88, 0.52, 0.44), (8.68, 11.68, 0.50, 0.42), (8.55, 21.78, 0.54, 0.46)]):
        for k in range(2):
            base.add_foliage_card(f"DryLav_{idx_dl}_{k}", (dlx + (k - 0.5) * 0.16, dly + (k - 0.5) * 0.14, -0.02), dlw, dlh, Euler((0.08, 0.0, k * 1.55 + idx_dl * 0.7), "XYZ"), lavender_mat, bend=0.08, col=foliage_objs)
    for idx_dr, (drx, dry, drw, drh) in enumerate([(6.92, 10.82, 0.48, 0.36), (8.78, 13.05, 0.44, 0.34), (8.80, 16.95, 0.42, 0.32), (8.72, 20.65, 0.48, 0.36), (7.02, 21.45, 0.44, 0.34)]):
        for k in range(3):
            base.add_foliage_card(f"DryRosemary_{idx_dr}_{k}", (drx + (k - 1) * 0.06, dry + (k - 1) * 0.05, -0.02), drw, drh, Euler((0.32, 0.0, k * 2.09 + idx_dr * 0.5), "XYZ"), rosemary_mat, bend=0.14, col=foliage_objs)
    for idx_l, (lx, ly) in enumerate([(3.15, 3.6), (3.35, 4.4), (3.10, 6.2), (3.45, 8.2), (3.25, 10.8), (3.60, 12.4), (3.35, 20.4), (3.15, 21.8), (3.35, 24.2), (3.20, 26.8), (3.55, 28.5), (5.8, 7.6), (6.4, 23.2)]):
        for k in range(2):
            base.add_foliage_card(f"Lavender_{idx_l}_{k}", (lx + (k - 0.5) * 0.24, ly + (k - 0.5) * 0.18, -0.06), 0.92 + (idx_l % 3) * 0.12, 0.86 + (idx_l % 2) * 0.14, Euler((0.06, 0.0, k * 1.45 + idx_l * 0.6), "XYZ"), lavender_mat, bend=0.08, col=foliage_objs)
    for idx_c, (cx, cy, ch) in enumerate([(10.6, 6.2, 6.4), (11.4, 7.6, 5.4), (10.8, 12.6, 6.8), (11.9, 14.2, 5.6), (10.5, 20.4, 6.5), (11.5, 22.0, 5.8), (10.9, 27.6, 6.2)]):
        base.add_cypress((cx, cy, -0.10), ch, 0.56, 600 + idx_c, bark_mat, cypress_mat, props_objs, foliage_objs)

    base.add_box("DistantTerraWall", (11.55, 16.0, 0.72), (0.34, 27.6, 1.56), terra_wall, 0.018, col=props_objs)
    base.add_box("DistantTerraCap", (11.55, 16.0, 1.52), (0.42, 27.8, 0.08), stone_cap, 0.012, col=props_objs)
    for idx_v, (vy, vh, vr) in enumerate([(8.2, 2.85, 1.08), (16.2, 3.15, 1.28), (24.0, 2.80, 1.05)]):
        base.extrude_arch_wall(f"DistantPavilionArch_{idx_v}", 13.45, vy, 5.2, vh, 0.48, vr, vh * 0.44, plaster_warm, 0.018, col=props_objs)
        base.add_box(f"DistantPavilionCornice_{idx_v}", (13.45, vy, vh + 0.06), (0.64, 5.42, 0.11), stone_cap, 0.014, col=props_objs)
        base.add_box(f"DistantPavilionRoof_{idx_v}", (13.45, vy, vh + 0.15), (0.56, 5.34, 0.07), plaster_warm, 0.010, col=props_objs)
        for b_i in range(4):
            base.add_box(f"DistantPergolaBeam_{idx_v}_{b_i}", (14.25, vy - 1.8 + b_i * 1.2, vh - 0.16), (1.35, 0.14, 0.16), walnut_deep, 0.008, col=props_objs)

    # 7. 光照与天空
    sun_data = bpy.data.lights.new("MediterraneanSun", type="SUN")
    sun_data.energy = 6.8
    sun_data.color = (1.0, 0.87, 0.69)
    sun_data.angle = math.radians(1.5)
    sun_obj = bpy.data.objects.new("MediterraneanSun", sun_data)
    sun_obj.rotation_euler = Vector((-0.86, -0.34, -0.42)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(sun_obj)

    world = bpy.data.worlds.new("MediterraneanWorld")
    sc.world = world
    world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    wn.clear()
    ow = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.85
    env = wn.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(SKY_IMG), check_existing=True)
    wl.new(env.outputs["Color"], bg.inputs["Color"])
    wl.new(bg.outputs["Background"], ow.inputs["Surface"])

    # 8. 【2.9 独立玄关三维资产】左墙 Kunsthaus Zürich 立体古铜铭牌 + 南端双开拱门
    sign_objs = build_kunsthaus_wall_signage(bronze_dark, brass, stone_charcoal)
    portal_objs, door_pivots = build_double_entrance_doors(plaster_warm, walnut_deep, walnut_warm, brass, bronze_dark)

    # 独立保存 2.9 母版（绝不覆写 corridor-master.blend！）
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_COR / "corridor-v29-master.blend"))

    # 先导出独立的 wall_signage.glb 与 entrance_doors.glb（保留真实 PBR 金属反光与门轴）
    export_clean_glb(sign_objs, OUT_ENT / "wall_signage.glb")
    export_clean_glb(portal_objs + door_pivots, OUT_ENT / "entrance_doors.glb")

    # 拍摄玄关离线审片图（双门半开状态，相机在玄关入口 y=1.85 看向左墙古铜铭牌与长廊纵深！）
    door_pivots[0].rotation_euler.z = math.radians(-78.0)
    door_pivots[1].rotation_euler.z = math.radians(78.0)
    cd = bpy.data.cameras.new("FoyerCheckCam")
    cd.sensor_fit = "VERTICAL"
    cd.sensor_height = 24.0
    cd.lens = 24.0 / (2.0 * math.tan(math.radians(46.0) * 0.5))
    co = bpy.data.objects.new("FoyerCheckCam", cd)
    sc.collection.objects.link(co)
    co.location = Vector((0.35, 1.85, 1.56))
    co.rotation_euler = (Vector((-0.55, 5.8, 1.50)) - co.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = co
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 720
    sc.render.filepath = str(OUT_QA / "corridor-v29-foyer-offline.png")
    sc.cycles.samples = 48
    bpy.ops.render.render(write_still=True)
    print(f"V29_FOYER_OFFLINE_OK", flush=True)

    # 隐藏临时入口大门与玄关立体铭牌（确保循环长廊 segment 1/2/3 地砖与左墙无入口阴影残留）
    for o in portal_objs + door_pivots + sign_objs:
        o.hide_render = True
        for ch in o.children:
            ch.hide_render = True

    # 先导出独立动态透明植物（在烘焙前不破坏其原始 UV 与材质）
    export_clean_glb(foliage_objs, OUT_COR / "foliage.glb")

    # 9. 烘焙循环长廊 4 大静态分组
    sc.cycles.samples = 48
    manifest_groups = {}
    for gname, glist, res in [
        ("floor", floor_objs, 2048),
        ("walls", wall_objs, 2048),
        ("roof", roof_objs, 2048),
        ("props", props_objs, 2048),
    ]:
        merged = prepare_group_for_bake(glist, gname)
        info = bake_and_export(sc, merged, gname, res, OUT_COR)
        if info:
            manifest_groups[gname] = info

    manifest = {
        "version": "2.9",
        "period": 30.0,
        "groups": manifest_groups,
        "foliage": "foliage.glb",
        "entranceDoors": "scenes/entrance/entrance_doors.glb",
        "wallSignage": "scenes/entrance/wall_signage.glb",
    }
    (OUT_COR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    # 10. 导出 4 扇更新标题后的实体拱形艺术门（lab / courtyard / notes / about）
    for slug in ("lab", "courtyard", "notes", "about"):
        build_single_door_glb(slug, door_art_map[slug], OUT_DOORS / f"door_{slug}.glb")

    print(f"V29_CORRIDOR_AND_ENTRANCE_DONE in {round(time.monotonic() - t_all, 1)}s", flush=True)


def prepare_group_for_bake(objs, group_name):
    """应用修改器、合并为单网格并做高质量 Smart UV 展开。"""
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
    merged = bpy.context.object
    merged.name = f"Baked_{group_name}"
    if "BAKE_UV" in merged.data.uv_layers:
        merged.data.uv_layers.remove(merged.data.uv_layers["BAKE_UV"])
    uv = merged.data.uv_layers.new(name="BAKE_UV")
    merged.data.uv_layers.active = uv
    uv.active_render = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    return merged


def bake_and_export(sc, merged, group_name, res, out_dir: Path):
    if merged is None:
        return None
    t_start = time.monotonic()
    bpy.ops.object.select_all(action="DESELECT")
    merged.select_set(True)
    bpy.context.view_layer.objects.active = merged

    img = bpy.data.images.new(f"Bake_{group_name}", res, res, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Linear Rec.709"
    tmp_nodes = []
    for m in merged.data.materials:
        if not m or not m.use_nodes:
            continue
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        m.node_tree.nodes.active = n
        tmp_nodes.append((m, n))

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

    png_path = out_dir / f"{group_name}.png"
    jpg_path = out_dir / f"{group_name}.jpg"
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.color_depth = "8"
    img.save_render(str(png_path), scene=sc)
    im_pil = Image.open(png_path).convert("RGB")
    mean_luma = float(np.asarray(im_pil, dtype=np.float32).mean())
    im_pil.save(jpg_path, quality=93, optimize=True)
    png_path.unlink(missing_ok=True)
    print(f"BAKE_LUMA {group_name}: {mean_luma:.1f}/255", flush=True)

    for m, n in tmp_nodes:
        m.node_tree.nodes.remove(n)

    for u in list(merged.data.uv_layers):
        if u.name != "BAKE_UV":
            merged.data.uv_layers.remove(u)
    merged.data.uv_layers.active = merged.data.uv_layers["BAKE_UV"]
    merged.data.materials.clear()
    glb_path = out_dir / f"{group_name}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_materials="NONE",
        export_texcoords=True,
        export_normals=True,
    )
    elapsed = round(time.monotonic() - t_start, 1)
    print(f"BAKED_GROUP {group_name} ({res}px) in {elapsed}s -> {glb_path.stat().st_size // 1024}KB", flush=True)
    return {"file": glb_path.name, "texture": jpg_path.name, "bytes": glb_path.stat().st_size}


def build_single_door_glb(slug: str, art_path: Path, out_path: Path):
    """按 2.7 严丝合缝圆拱门框与正向 UV 规则导出单扇 2.9 更新标题艺术门。"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    W = 1.90
    r = W * 0.50
    spring = 2.03
    thick = 0.072
    frame_w = 0.088
    segs = 32
    cx = W * 0.5

    def arch_profile(rad, sp, x0):
        pts = [(x0 - rad, 0.0), (x0 - rad, sp)]
        for i in range(1, segs):
            a = math.pi - i * math.pi / segs
            pts.append((x0 + rad * math.cos(a), sp + rad * math.sin(a)))
        pts.extend([(x0 + rad, sp), (x0 + rad, 0.0)])
        return pts

    w_mat = base.make_pbr_mat("DoorWalnut", "4A2D1A", rough=0.45, pbr_folder="Wood094", scale=(1.2, 1.2, 1.2), tex_mix=0.65)
    b_mat = base.make_pbr_mat("DoorBrass", "C7A05C", rough=0.28, metal=0.90)

    def art_mat(name, path):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        ns = m.node_tree.nodes
        ls = m.node_tree.links
        pr = ns.get("Principled BSDF")
        pr.inputs["Roughness"].default_value = 0.84
        t = ns.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(str(path), check_existing=True)
        ls.new(t.outputs["Color"], pr.inputs["Base Color"])
        return m

    front_mat = art_mat(f"DoorFront_{slug}", art_path)
    back_mat = art_mat(f"DoorBack_{slug}", art_path)

    objs = []
    outer = arch_profile(r, spring, cx)
    inner = arch_profile(r - frame_w, spring - 0.02, cx)
    bm = bmesh.new()
    of = [bm.verts.new((px, thick * 0.5, pz)) for px, pz in outer]
    ob = [bm.verts.new((px, -thick * 0.5, pz)) for px, pz in outer]
    inf = [bm.verts.new((px, thick * 0.5, pz)) for px, pz in inner]
    inb = [bm.verts.new((px, -thick * 0.5, pz)) for px, pz in inner]
    n = len(outer)
    for i in range(n - 1):
        bm.faces.new((of[i], of[i + 1], inf[i + 1], inf[i]))
        bm.faces.new((inb[i], inb[i + 1], ob[i + 1], ob[i]))
        bm.faces.new((of[i + 1], of[i], ob[i], ob[i + 1]))
        bm.faces.new((inf[i], inf[i + 1], inb[i + 1], inb[i]))
    bm.faces.new((of[0], ob[0], ob[-1], of[-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me_f = bpy.data.meshes.new(f"DoorFrame_{slug}")
    bm.to_mesh(me_f)
    bm.free()
    o_f = bpy.data.objects.new(f"DoorFrame_{slug}", me_f)
    bpy.context.scene.collection.objects.link(o_f)
    o_f.data.materials.append(w_mat)
    objs.append(o_f)

    objs.append(base.add_box(f"DoorKick_{slug}", (cx, 0.0, 0.055), (W - 0.02, thick, 0.11), w_mat, 0.006))

    def make_panel(name, y_pos, flip_u, mat):
        p_pts = arch_profile(r - frame_w + 0.015, spring - 0.02, cx)
        bm2 = bmesh.new()
        uv_l = bm2.loops.layers.uv.new("UVMap")
        vs = [bm2.verts.new((px, y_pos, max(0.09, pz))) for px, pz in p_pts]
        face = bm2.faces.new(list(reversed(vs)) if y_pos > 0 else vs)
        total_h = spring + r - 0.10
        for loop in face.loops:
            co = loop.vert.co
            u = (co.x - (frame_w - 0.015)) / (W - 2 * (frame_w - 0.015))
            if flip_u:
                u = 1.0 - u
            v = (co.z - 0.09) / total_h
            loop[uv_l].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, v)))
        me2 = bpy.data.meshes.new(name)
        bm2.to_mesh(me2)
        bm2.free()
        o2 = bpy.data.objects.new(name, me2)
        bpy.context.scene.collection.objects.link(o2)
        o2.data.materials.append(mat)
        return o2

    objs.append(make_panel(f"DoorArtFront_{slug}", thick * 0.34, True, front_mat))
    objs.append(make_panel(f"DoorArtBack_{slug}", -thick * 0.34, False, back_mat))

    hx = W - 0.075
    for side_y in (-1.0, 1.0):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.013, depth=0.46, location=(hx, side_y * (thick * 0.5 + 0.042), 1.08))
        bar = bpy.context.object
        bar.name = f"HandleBar_{side_y}"
        bar.data.materials.append(b_mat)
        objs.append(bar)
        for dz in (-0.18, 0.18):
            bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.011, depth=0.048, location=(hx, side_y * (thick * 0.5 + 0.02), 1.08 + dz))
            st = bpy.context.object
            st.rotation_euler.x = math.pi * 0.5
            st.data.materials.append(b_mat)
            objs.append(st)

    for hz in (0.34, 1.12, 1.88):
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.016, depth=0.14, location=(0.0, thick * 0.45, hz))
        hg = bpy.context.object
        hg.name = f"Hinge_{hz}"
        hg.data.materials.append(b_mat)
        objs.append(hg)

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
    )
    print(f"V29_DOOR_EXPORTED: {out_path.name} ({out_path.stat().st_size // 1024}KB)", flush=True)


def rebuild_signage_only():
    """快速重导出左墙 Kunsthaus Zürich 立体古铜铭牌 wall_signage.glb 并重拍玄关审片图（不重复烘焙已完成的 4 组长廊贴图）。"""
    bpy.ops.wm.open_mainfile(filepath=str(OUT_COR / "corridor-v29-master.blend"))
    sc = bpy.context.scene
    # 删除旧 Sign_* 物件并按新 y_start=3.75 重建
    for nm in ("Sign_Name", "Sign_Role", "Sign_BrassRule", "Sign_Tags"):
        o = bpy.data.objects.get(nm)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)
    bronze_dark = bpy.data.materials.get("SmokedBronze") or base.make_pbr_mat("SmokedBronze", "2B241E", rough=0.36, metal=0.62, noise_var=0.03)
    brass = bpy.data.materials.get("AntiqueBrass") or base.make_pbr_mat("AntiqueBrass", "B08D57", rough=0.28, metal=0.90, noise_var=0.03)
    stone_charcoal = bpy.data.materials.get("WarmStoneInk") or base.make_pbr_mat("WarmStoneInk", "524B43", rough=0.52, metal=0.20, noise_var=0.03)
    sign_objs = build_kunsthaus_wall_signage(bronze_dark, brass, stone_charcoal)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_COR / "corridor-v29-master.blend"))
    export_clean_glb(sign_objs, OUT_ENT / "wall_signage.glb")

    # 同步刷新 4 张无重影 2.9 门画与 4 扇实体拱门 GLB
    door_art_map = build_v29_door_artworks()
    for slug in ("lab", "courtyard", "notes", "about"):
        build_single_door_glb(slug, door_art_map[slug], OUT_DOORS / f"door_{slug}.glb")
    print("V29_SIGNAGE_AND_DOORS_ONLY_OK", flush=True)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--signage-only":
        rebuild_signage_only()
    else:
        build_v29_corridor()
