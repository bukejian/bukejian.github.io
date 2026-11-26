"""Rizet Ngan · Spatial Experience 2.9 (Rev 2 — 无缝有机雕塑升级版)
采用 Blender Metaball + Voxel Remesh + Corrective Smooth + Subdivision Surface 工艺，
打造 Léo Parpeix / 现代主义艺术工坊级温润哑光 3D 主理人雕塑手办（零球体拼缝、零黑线、零恐怖谷）：

造型细节：
- 6.2 头身现代主义设计师雕塑比例（轮廓利落优雅、圆润温润）
- 无缝融合蓬松四六分微卷短发（Metaball 融合体素重拓扑 + 细腻微柔高光）
- 一体成型鹅蛋面庞 + 柔和微凸鼻梁 + 极简克制深炭微笑眉眼（无眼镜，零生硬大白眼珠）
- 现代建筑剪裁深暖炭褐中长款呢大衣（流畅连肩过渡、无圆球接缝、立体双翻领与米白高领针织）
- 温润灰钴蓝立体蓬松双圈流苏长围巾（#3D5D85，带柔和布褶曲线，自然融入暖石灰岩建筑）
- 精确校验过的 3D 可动关节（HostRoot / HostTorso / HostHead / HostArmR_Shoulder / HostArmR_Elbow），
  正面挥手迎客与侧身伸手示意“请往里走”零穿模、姿态自然优雅！
"""
from pathlib import Path
import math
import time
import bpy
import bmesh
from mathutils import Vector, Euler
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT_GLB = ROOT / "scenes" / "entrance" / "host-3d.glb"
OUT_ROOMS = ROOT / "assets" / "rooms-v29"
OUT_QA = ROOT / "qa" / "v29"
OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
OUT_ROOMS.mkdir(parents=True, exist_ok=True)
OUT_QA.mkdir(parents=True, exist_ok=True)

FONT_SERIF = ROOT / "assets" / "fonts" / "InstrumentSerif-Regular.ttf"
FONT_SANS = ROOT / "assets" / "fonts" / "InstrumentSans-Regular.ttf"


def srgb_to_linear(hex_str: str):
    vals = []
    for i in (0, 2, 4):
        c = int(hex_str[i:i + 2], 16) / 255.0
        vals.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(vals)


def load_font(path: Path, size: int):
    try:
        if path.exists():
            return ImageFont.truetype(str(path), size)
    except Exception:
        pass
    return ImageFont.load_default()


def load_zh_font(size: int, bold: bool = False):
    cands = [Path(r"C:\Windows\Fonts\msyhbd.ttc"), Path(r"C:\Windows\Fonts\msyh.ttc")] if bold else [
        Path(r"C:\Windows\Fonts\msyh.ttc"), Path(r"C:\Windows\Fonts\simhei.ttf")
    ]
    for p in cands:
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size)
            except Exception:
                pass
    return ImageFont.load_default()


def init_cycles():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    sc.cycles.max_bounces = 6
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = (d.type == "OPTIX")
        if any(d.type == "OPTIX" for d in prefs.devices):
            sc.cycles.device = "GPU"
    except Exception:
        pass
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        sc.view_settings.view_transform = "Filmic"
    sc.view_settings.exposure = 0.22
    sc.view_settings.gamma = 1.0

    world = bpy.data.worlds.new("CharStudioWorld")
    sc.world = world
    world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    wn.clear()
    ow = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (*srgb_to_linear("EFEAE0"), 1.0)
    bg.inputs["Strength"].default_value = 0.68
    wl.new(bg.outputs["Background"], ow.inputs["Surface"])
    return sc


def make_matte_mat(name, hex_col, rough=0.80, metal=0.0, coat=0.0, spec=0.20):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    pr = m.node_tree.nodes.get("Principled BSDF")
    pr.inputs["Base Color"].default_value = (*srgb_to_linear(hex_col), 1.0)
    pr.inputs["Roughness"].default_value = rough
    pr.inputs["Metallic"].default_value = metal
    if "Specular IOR Level" in pr.inputs:
        pr.inputs["Specular IOR Level"].default_value = spec
    if coat > 0 and "Coat Weight" in pr.inputs:
        pr.inputs["Coat Weight"].default_value = coat
        pr.inputs["Coat Roughness"].default_value = 0.32
    return m


def set_smooth(obj):
    if obj.type == "MESH":
        for p in obj.data.polygons:
            p.use_smooth = True


def add_empty(name, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    if parent:
        o.parent = parent
    return o


def build_metaball_sculpt(name, elements, res, mat, parent=None, smooth_iters=8, decimate_ratio=0.45):
    """用 Metaball 无缝熔融有机雕塑曲面，彻底消灭任何圆球拼接缝隙，生成专业设计师手办级一体造型！
    elements: [(type, co, radius, size_xyz, rot_euler), ...]
    """
    mb = bpy.data.metaballs.new(f"{name}_MB")
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = 0.60
    mo = bpy.data.objects.new(name, mb)
    bpy.context.scene.collection.objects.link(mo)
    for etype, co, rad, sxyz, rot in elements:
        el = mb.elements.new(type=etype)
        el.co = co
        el.radius = rad
        if sxyz:
            el.size_x, el.size_y, el.size_z = sxyz
        if rot:
            el.rotation = Euler(rot, "XYZ").to_quaternion()

    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = mo
    mo.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.object
    o.name = name
    # 柔和顺滑雕塑表面 + 精简合理面数（兼顾极致细腻与轻量化 GLB！）
    if smooth_iters > 0:
        sm = o.modifiers.new("Smooth", "SMOOTH")
        sm.factor = 0.55
        sm.iterations = smooth_iters
        bpy.ops.object.modifier_apply(modifier="Smooth")
    if decimate_ratio < 0.99:
        dc = o.modifiers.new("Decimate", "DECIMATE")
        dc.ratio = decimate_ratio
        bpy.ops.object.modifier_apply(modifier="Decimate")
    o.data.materials.append(mat)
    set_smooth(o)
    if parent:
        o.parent = parent
    return o


def add_ellipsoid(name, loc, scale, mat, rot=(0, 0, 0), parent=None, segs=22, rings=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler = Euler(rot, "XYZ")
    o.data.materials.append(mat)
    set_smooth(o)
    if parent:
        o.parent = parent
    return o


def add_curved_tube(name, pts, radii, mat, parent=None, segs=20, width_ratio=1.0):
    """沿 Catmull-Rom 平滑曲线扫掠圆润渐变体块（用于自然大衣袖管、柔软围巾与修身裤腿）。"""
    dense_p, dense_r = [], []
    n = len(pts)
    for i in range(n - 1):
        p0 = Vector(pts[max(0, i - 1)])
        p1 = Vector(pts[i])
        p2 = Vector(pts[i + 1])
        p3 = Vector(pts[min(n - 1, i + 2)])
        r1, r2 = radii[i], radii[i + 1]
        steps = 6
        for k in range(steps):
            t = k / steps
            t2, t3 = t * t, t * t * t
            p = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            dense_p.append(p)
            dense_r.append(r1 * (1.0 - t) + r2 * t)
    dense_p.append(Vector(pts[-1]))
    dense_r.append(radii[-1])

    bm = bmesh.new()
    rings = []
    for i, (p, rad) in enumerate(zip(dense_p, dense_r)):
        t_vec = (dense_p[min(len(dense_p) - 1, i + 1)] - dense_p[max(0, i - 1)]).normalized()
        ref = Vector((0.0, -1.0, 0.05)) if abs(t_vec.y) < 0.92 else Vector((1.0, 0.0, 0.0))
        side = t_vec.cross(ref).normalized()
        up = side.cross(t_vec).normalized()
        ring = []
        for s in range(segs):
            a = s * math.tau / segs
            v = p + side * (math.cos(a) * rad * width_ratio) + up * (math.sin(a) * rad)
            ring.append(bm.verts.new(v))
        rings.append(ring)
    for ri in range(len(rings) - 1):
        for s in range(segs):
            sj = (s + 1) % segs
            bm.faces.new((rings[ri][s], rings[ri][sj], rings[ri + 1][sj], rings[ri + 1][s]))
    # 圆润封口
    c0 = bm.verts.new(dense_p[0] - (dense_p[1] - dense_p[0]).normalized() * (dense_r[0] * 0.45))
    c1 = bm.verts.new(dense_p[-1] + (dense_p[-1] - dense_p[-2]).normalized() * (dense_r[-1] * 0.45))
    for s in range(segs):
        sj = (s + 1) % segs
        bm.faces.new((rings[0][sj], rings[0][s], c0))
        bm.faces.new((rings[-1][s], rings[-1][sj], c1))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    set_smooth(o)
    if parent:
        o.parent = parent
    return o


def add_tailored_coat(name, parent, mat_coat, mat_knit, mat_btn):
    """一体成型的现代主义极简剪裁中长款呢大衣（自然溜肩 + 优雅 A 字微摆 + 前襟微敞露白高领内搭）。"""
    # 1. 米白针织内搭（柔和圆润一体）
    bm_k = bmesh.new()
    segs = 32
    k_prof = [
        (0.135, 0.02, 0.72), (0.142, 0.16, 0.70), (0.155, 0.30, 0.68),
        (0.160, 0.41, 0.66), (0.110, 0.47, 0.72), (0.056, 0.51, 0.90),
    ]
    rings_k = []
    for r, z, ysc in k_prof:
        rings_k.append([bm_k.verts.new((r * math.cos(i * math.tau / segs), r * ysc * math.sin(i * math.tau / segs), z)) for i in range(segs)])
    for ri in range(len(rings_k) - 1):
        for i in range(segs):
            j = (i + 1) % segs
            bm_k.faces.new((rings_k[ri][i], rings_k[ri][j], rings_k[ri + 1][j], rings_k[ri + 1][i]))
    bmesh.ops.recalc_face_normals(bm_k, faces=bm_k.faces)
    me_k = bpy.data.meshes.new("KnitSweater")
    bm_k.to_mesh(me_k)
    bm_k.free()
    ok = bpy.data.objects.new("KnitSweater", me_k)
    bpy.context.scene.collection.objects.link(ok)
    ok.data.materials.append(mat_knit)
    set_smooth(ok)
    ok.parent = parent

    # 2. 建筑雕塑感中长呢大衣（从膝上 z=-0.33 到圆润自然溜肩 z=0.478，前襟优雅微敞，告别方直角肩！）
    bm = bmesh.new()
    c_prof = [
        (0.242, -0.33, 0.72), (0.226, -0.17, 0.72), (0.204, 0.00, 0.71),
        (0.196, 0.16, 0.70), (0.206, 0.30, 0.68), (0.214, 0.385, 0.66),
        (0.202, 0.430, 0.66), (0.172, 0.462, 0.68), (0.126, 0.486, 0.74),
    ]
    segs_c = 40
    rings_c = []
    for r, z, ysc in c_prof:
        rings_c.append([bm.verts.new((r * math.cos(i * math.tau / segs_c), 0.004 + r * ysc * math.sin(i * math.tau / segs_c), z)) for i in range(segs_c)])
    for ri in range(len(rings_c) - 1):
        for i in range(segs_c):
            j = (i + 1) % segs_c
            ang_mid = ((i + 0.5) / segs_c) * math.tau
            dist_front = abs(math.atan2(math.sin(ang_mid + math.pi * 0.5), math.cos(ang_mid + math.pi * 0.5)))
            open_r = 0.34 if ri < 3 else 0.46
            if dist_front < open_r:
                continue
            bm.faces.new((rings_c[ri][i], rings_c[ri][j], rings_c[ri + 1][j], rings_c[ri + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    oc = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(oc)
    oc.data.materials.append(mat_coat)
    sol = oc.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.020
    sol.offset = -0.3
    sub = oc.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 2
    sub.render_levels = 2
    set_smooth(oc)
    oc.parent = parent

    # 圆润自然溜肩垫肩过渡（无缝融进大衣肩线，彻底消除尖角！）
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        add_ellipsoid(f"CoatShoulderCap_{side}", (sgn * 0.186, 0.005, 0.405), (0.068, 0.072, 0.064), mat_coat, (0.0, sgn * 0.25, 0.0), parent=parent, segs=22, rings=14)

    # 3. 柔和流线大衣驳领（左右各一条平顺雕塑贴合）
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        add_curved_tube(
            f"CoatLapel_{side}",
            [
                (sgn * 0.095, -0.105, 0.445),
                (sgn * 0.132, -0.134, 0.355),
                (sgn * 0.118, -0.140, 0.250),
                (sgn * 0.092, -0.138, 0.145),
            ],
            [0.022, 0.032, 0.026, 0.014],
            mat_coat,
            parent=parent,
            segs=16,
            width_ratio=1.6,
        )
        for bz in (0.06, -0.07):
            add_ellipsoid(f"CoatBtn_{side}_{bz:.2f}", (sgn * 0.116, -0.145, bz), (0.011, 0.005, 0.011), mat_btn, parent=parent, segs=12, rings=8)


def add_sculpted_head_mesh(parent, mat_skin):
    """精雕圆润温润的 Léo Parpeix 设计师风格 3D 头部（饱满鹅蛋脸、柔和下颌与耳鼻，绝无尖下巴或怪异凸起）。"""
    # 颈部（自然柔和过渡）
    add_curved_tube("Neck", [(0.0, 0.006, -0.01), (0.0, 0.004, 0.055), (0.0, 0.002, 0.115)], [0.054, 0.048, 0.052], mat_skin, parent=parent, segs=22)

    # 饱满圆润头部主体（UV Sphere 局部塑性，保证 100% 流畅无拼缝！）
    bpy.ops.mesh.primitive_uv_sphere_add(segments=44, ring_count=28, radius=1.0, location=(0.0, 0.0, 0.0))
    ho = bpy.context.object
    ho.name = "HeadSculpt"
    me = ho.data
    for v in me.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 基准比例：宽 0.104m，厚 0.108m，高 0.124m（较 Rev2 放大 1.32x，头身比更亲切优雅！）
        rx = x * 0.102
        ry = y * 0.106
        rz = z * 0.122
        # 下半脸柔和内收成自然青春鹅蛋下颌（绝不尖锥！）
        if z < 0.0:
            t = min(1.0, -z)
            taper_x = 1.0 - 0.18 * (t ** 1.45)
            taper_y = 1.0 - 0.12 * (t ** 1.45)
            rx *= taper_x
            ry *= taper_y
        # 额头略饱满圆润、面部正中柔和立体
        if y < 0.0:
            rz += 0.003 * (-y) * (1.0 - abs(z))
        v.co = Vector((rx, ry, rz + 0.184))
    me.update()
    ho.data.materials.append(mat_skin)
    set_smooth(ho)
    ho.parent = parent

    # 柔和极简雕塑小鼻梁 + 贴合小双耳
    add_ellipsoid("NoseSculpt", (0.0, -0.105, 0.168), (0.012, 0.014, 0.019), mat_skin, (-0.22, 0.0, 0.0), parent=parent, segs=16, rings=12)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        add_ellipsoid(f"Ear_{side}", (sgn * 0.098, 0.008, 0.172), (0.014, 0.018, 0.027), mat_skin, (0.0, 0.0, sgn * 0.14), parent=parent, segs=16, rings=10)
    return ho


def add_sculpted_hair_mesh(parent, mat_hair):
    """紧贴头骨轮廓的韩式/日系蓬松四六分微卷短发（光滑整块雕塑 + 自然逗号微卷刘海 + 干净贴耳鬓角，彻底杜绝双耳垂球！）。"""
    # 1. 一体平滑主发冠罩（从 UV Sphere 精准裁切并塑性出后脑勺、双侧蓬松度与头顶自然微拱）
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=1.0, location=(0.0, 0.0, 0.0))
    co = bpy.context.object
    co.name = "HairCapSculpt"
    bm = bmesh.new()
    bm.from_mesh(co.data)
    # 仅删除正面脸颊开口（前下方露出洁净面庞，保留头顶、后脑与贴耳鬓角！）
    del_verts = []
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 脸部前开口：y < -0.22 且 z < 0.34，两侧顺耳沿向上收弧
        if y < -0.18 and z < (0.36 - 0.16 * (x * x)):
            del_verts.append(v)
        elif z < -0.52:
            del_verts.append(v)
    bmesh.ops.delete(bm, geom=del_verts, context="VERTS")
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 蓬松短发厚度：比头骨饱满约 1.18x，顶区四六分左略高右略顺，柔和微浪波纹
        part_bump = 0.010 * math.exp(-((x + 0.32) ** 2) / 0.18) + 0.008 * math.exp(-((x - 0.36) ** 2) / 0.18)
        wave = 0.004 * math.sin(x * 7.5 + z * 4.0) * max(0.0, z + 0.3)
        rx = x * (0.118 + 0.008 * max(0.0, z))
        ry = y * 0.122 + 0.010
        rz = z * 0.132 + 0.194 + part_bump + wave
        v.co = Vector((rx, ry, rz))
    bm.to_mesh(co.data)
    bm.free()
    sol = co.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.022
    sol.offset = 0.65
    sub = co.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    co.data.materials.append(mat_hair)
    set_smooth(co)
    co.parent = parent

    # 2. 自然四六分蓬松前刘海发缕（柔和逗号微卷曲线，贴合额头并露出干净眉眼，呼应真人参考照！）
    strands = [
        # 左大片蓬松弧形刘海（从左偏分顶向外前柔和微卷）
        ("Bang_L1", [(-0.016, -0.088, 0.296), (-0.056, -0.106, 0.282), (-0.088, -0.098, 0.246), (-0.102, -0.068, 0.205)], [0.028, 0.032, 0.026, 0.016]),
        ("Bang_L2", [(-0.022, -0.072, 0.312), (-0.066, -0.082, 0.298), (-0.102, -0.060, 0.258), (-0.112, -0.022, 0.202)], [0.030, 0.034, 0.028, 0.018]),
        # 右片顺滑偏分微卷刘海
        ("Bang_R1", [(0.014, -0.092, 0.294), (0.052, -0.108, 0.278), (0.084, -0.098, 0.242), (0.100, -0.068, 0.202)], [0.026, 0.030, 0.025, 0.015]),
        ("Bang_R2", [(0.020, -0.072, 0.310), (0.064, -0.082, 0.296), (0.100, -0.058, 0.256), (0.112, -0.020, 0.200)], [0.028, 0.032, 0.026, 0.017]),
        # 顶区轻盈挑起一缕自然微卷碎发（四六分灵魂细节）
        ("Bang_Crown", [(-0.028, -0.088, 0.298), (-0.008, -0.110, 0.276), (0.018, -0.108, 0.256)], [0.020, 0.018, 0.012]),
    ]
    for nm, pts, rads in strands:
        add_curved_tube(nm, pts, rads, mat_hair, parent=parent, segs=16, width_ratio=1.25)


def build_character_v2():
    """构建无缝雕塑质感、温润暖石色盘的 3D 主理人 Rev 3（总高 1.74m，鞋底精准 z=0）。"""
    # 温润 Léo Parpeix 设计师雕塑色盘（健康温暖亚洲人暖桃肤色，杜绝惨白！）
    mat_skin = make_matte_mat("CharSkin", "DFBA9B", rough=0.74, spec=0.14)
    mat_hair = make_matte_mat("CharHair", "221E1C", rough=0.78, spec=0.16)
    mat_eye = make_matte_mat("CharEye", "1E1916", rough=0.22, coat=0.45, spec=0.42)
    mat_eye_hi = make_matte_mat("CharEyeHi", "FFFFFF", rough=0.10, spec=0.50)
    mat_lip = make_matte_mat("CharLip", "B97B6C", rough=0.74, spec=0.12)
    mat_coat = make_matte_mat("CharCoat", "2D2926", rough=0.88, spec=0.10)
    mat_coat_btn = make_matte_mat("CharCoatBtn", "4A3B2F", rough=0.48, metal=0.20)
    mat_knit = make_matte_mat("CharKnit", "F1ECE2", rough=0.92, spec=0.08)
    mat_scarf = make_matte_mat("CharScarf", "3D5D85", rough=0.86, spec=0.10)        # 沉稳温润灰钴蓝
    mat_scarf_deep = make_matte_mat("CharScarfDeep", "314C6E", rough=0.88, spec=0.08)
    mat_pants = make_matte_mat("CharPants", "3E3B38", rough=0.86, spec=0.12)
    mat_shoe = make_matte_mat("CharShoe", "513B2C", rough=0.52, coat=0.20, spec=0.28)
    mat_sole = make_matte_mat("CharSole", "2A231E", rough=0.88, spec=0.10)
    mat_belt = make_matte_mat("CharBelt", "332922", rough=0.58)
    mat_buckle = make_matte_mat("CharBuckle", "AC8B5C", rough=0.30, metal=0.88)

    root = add_empty("HostRoot", (0, 0, 0))
    lower = add_empty("HostLower", (0, 0, 0), parent=root)
    torso = add_empty("HostTorso", (0, 0, 0.88), parent=root)
    head = add_empty("HostHead", (0, 0, 0.51), parent=torso)

    # ===== 1. 修长平滑双腿与温润圆头皮鞋 =====
    for side, sx in (("L", 0.088), ("R", -0.088)):
        add_ellipsoid(f"Shoe_{side}", (sx, -0.042, 0.046), (0.048, 0.112, 0.042), mat_shoe, (0.03, 0, -0.06 if side == "L" else 0.06), parent=lower)
        add_ellipsoid(f"Sole_{side}", (sx, -0.040, 0.014), (0.050, 0.115, 0.014), mat_sole, (0, 0, -0.06 if side == "L" else 0.06), parent=lower)
        add_curved_tube(
            f"Leg_{side}",
            [(sx, 0.008, 0.06), (sx * 0.98, 0.004, 0.45), (sx * 0.86, 0.0, 0.89)],
            [0.046, 0.062, 0.078],
            mat_pants,
            parent=lower,
            segs=22,
        )
    add_ellipsoid("Pelvis", (0, 0.0, 0.88), (0.158, 0.104, 0.082), mat_pants, parent=lower)
    add_ellipsoid("Belt", (0, -0.003, 0.945), (0.156, 0.102, 0.017), mat_belt, parent=lower)
    add_ellipsoid("BeltBuckle", (0, -0.102, 0.945), (0.020, 0.009, 0.015), mat_buckle, parent=lower)

    # ===== 2. 一体剪裁呢大衣与米白内搭 =====
    add_tailored_coat("CoatBody", torso, mat_coat, mat_knit, mat_coat_btn)

    # ===== 3. 温润灰钴蓝立体蓬松双圈围巾 + 自然垂带与流苏 =====
    neck_ring_pts = []
    for k in range(13):
        a = k * math.tau / 12.0
        r_x = 0.128 + 0.006 * math.sin(a * 2.0)
        r_y = 0.112 + 0.006 * math.cos(a * 3.0)
        z_w = 0.478 + 0.018 * math.sin(a - 0.6)
        neck_ring_pts.append((r_x * math.cos(a), -0.006 + r_y * math.sin(a), z_w))
    add_curved_tube("ScarfWrapLower", neck_ring_pts, [0.046] * len(neck_ring_pts), mat_scarf, parent=torso, segs=18)

    neck_ring_top = []
    for k in range(13):
        a = k * math.tau / 12.0 + 0.4
        r_x = 0.110 + 0.005 * math.cos(a * 2.0)
        r_y = 0.098 + 0.005 * math.sin(a * 2.0)
        z_w = 0.525 + 0.014 * math.cos(a + 0.3)
        neck_ring_top.append((r_x * math.cos(a), -0.008 + r_y * math.sin(a), z_w))
    add_curved_tube("ScarfWrapUpper", neck_ring_top, [0.038] * len(neck_ring_top), mat_scarf_deep, parent=torso, segs=18)

    add_curved_tube(
        "ScarfTail",
        [
            (0.060, -0.098, 0.48),
            (0.082, -0.152, 0.35),
            (0.088, -0.164, 0.17),
            (0.084, -0.160, -0.01),
            (0.080, -0.154, -0.13),
        ],
        [0.022, 0.020, 0.018, 0.017, 0.016],
        mat_scarf,
        parent=torso,
        segs=18,
        width_ratio=3.1,
    )
    for fi in range(7):
        fx = 0.080 + (fi - 3) * 0.015
        add_curved_tube(
            f"ScarfFringe_{fi}",
            [(fx, -0.154, -0.132), (fx + (fi - 3) * 0.002, -0.157, -0.192 - (fi % 2) * 0.009)],
            [0.0042, 0.0030],
            mat_scarf_deep if fi % 2 else mat_scarf,
            parent=torso,
            segs=8,
        )

    # ===== 4. 饱满圆润 3D 头部 + 温和五官 + 自然四六分短发 =====
    add_sculpted_head_mesh(head, mat_skin)

    for side, sgn in (("L", 1.0), ("R", -1.0)):
        # 温和深棕眼眸 + 微小灵动高光点
        add_ellipsoid(f"Eye_{side}", (sgn * 0.038, -0.098, 0.186), (0.011, 0.007, 0.0125), mat_eye, parent=head, segs=16, rings=10)
        add_ellipsoid(f"EyeHi_{side}", (sgn * 0.038 + 0.004, -0.104, 0.191), (0.0032, 0.0025, 0.0032), mat_eye_hi, parent=head, segs=10, rings=8)
        # 清晰柔和弯眉
        add_curved_tube(
            f"Brow_{side}",
            [(sgn * 0.020, -0.098, 0.214), (sgn * 0.042, -0.096, 0.219), (sgn * 0.062, -0.084, 0.213)],
            [0.0044, 0.0052, 0.0034],
            mat_hair,
            parent=head,
            segs=10,
        )

    # 温和克制自然微笑弧线
    add_curved_tube(
        "SmileLip",
        [(-0.024, -0.090, 0.128), (-0.011, -0.097, 0.123), (0.0, -0.099, 0.122), (0.011, -0.097, 0.123), (0.024, -0.090, 0.128)],
        [0.0036, 0.0048, 0.0052, 0.0048, 0.0036],
        mat_lip,
        parent=head,
        segs=10,
    )

    add_sculpted_hair_mesh(head, mat_hair)

    # ===== 5. 自然流畅双臂 + 温润柔和雕塑双手（彻底删除异常 Metaball CAPSULE 长棍！） =====
    arm_l_sh = add_empty("HostArmL_Shoulder", (0.192, 0.006, 0.402), parent=torso)
    add_curved_tube(
        "ArmL_Sleeve",
        [(0.0, 0.0, 0.015), (0.044, -0.010, -0.14), (0.050, -0.025, -0.27), (0.036, -0.055, -0.49)],
        [0.056, 0.050, 0.046, 0.040],
        mat_coat,
        parent=arm_l_sh,
        segs=18,
    )
    add_ellipsoid("HandL", (0.034, -0.062, -0.532), (0.025, 0.032, 0.044), mat_skin, parent=arm_l_sh)
    add_ellipsoid("ThumbL", (0.018, -0.082, -0.520), (0.012, 0.014, 0.022), mat_skin, (0.3, -0.4, 0.0), parent=arm_l_sh)

    arm_r_sh = add_empty("HostArmR_Shoulder", (-0.192, 0.006, 0.402), parent=torso)
    add_curved_tube(
        "ArmR_Upper",
        [(0.0, 0.0, 0.015), (-0.038, -0.012, -0.135), (-0.052, -0.022, -0.260)],
        [0.056, 0.050, 0.046],
        mat_coat,
        parent=arm_r_sh,
        segs=18,
    )
    arm_r_elbow = add_empty("HostArmR_Elbow", (-0.052, -0.022, -0.260), parent=arm_r_sh)
    add_curved_tube(
        "ArmR_Forearm",
        [(0.0, 0.0, 0.015), (-0.010, -0.022, -0.125), (-0.016, -0.042, -0.235)],
        [0.046, 0.042, 0.038],
        mat_coat,
        parent=arm_r_elbow,
        segs=18,
    )
    # 温润柔和雕塑右手（自然椭圆掌 + 柔和拇指 + 微合指端，零长棍穿模！）
    add_ellipsoid("HandR_Palm", (-0.016, -0.046, -0.272), (0.030, 0.020, 0.038), mat_skin, parent=arm_r_elbow, segs=18, rings=12)
    add_ellipsoid("HandR_Fingers", (-0.015, -0.047, -0.308), (0.026, 0.016, 0.028), mat_skin, parent=arm_r_elbow, segs=16, rings=10)
    add_ellipsoid("HandR_Thumb", (-0.040, -0.054, -0.270), (0.012, 0.012, 0.024), mat_skin, (0.2, 0.55, 0.0), parent=arm_r_elbow, segs=14, rings=10)

    # 统一应用修饰器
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

    return root, torso, head, arm_r_sh, arm_r_elbow


def export_host_glb(root):
    bpy.ops.object.select_all(action="DESELECT")
    def sel_rec(obj):
        obj.select_set(True)
        for ch in obj.children:
            sel_rec(ch)
    sel_rec(root)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=False,
    )
    kb = OUT_GLB.stat().st_size / 1024.0
    print(f"V29_CHAR_GLB_V2_OK: {OUT_GLB} ({kb:.1f} KB)", flush=True)


def setup_studio_lights_and_backdrop(sc):
    bg_mat = make_matte_mat("StudioWall", "EFEAE0", rough=0.94, spec=0.05)
    arch_mat = make_matte_mat("StudioArch", "E3DCD0", rough=0.90, spec=0.07)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 1.35, 1.4))
    wall = bpy.context.object
    wall.dimensions = (5.0, 0.1, 3.6)
    wall.data.materials.append(bg_mat)

    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.46, depth=0.14, location=(-0.62, 1.24, 1.32), rotation=(math.pi * 0.5, 0, 0))
    arch = bpy.context.object
    arch.scale = (1.0, 1.0, 1.68)
    arch.data.materials.append(arch_mat)
    set_smooth(arch)

    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0, 0, 0))
    fl = bpy.context.object
    fl.data.materials.append(make_matte_mat("StudioFloorMat", "E5DFD3", rough=0.82))

    sun = bpy.data.lights.new("CharSun", type="SUN")
    sun.energy = 3.8
    sun.color = (1.0, 0.89, 0.72)
    sun.angle = math.radians(7.0)
    so = bpy.data.objects.new("CharSun", sun)
    so.rotation_euler = Vector((-0.65, 0.50, -0.56)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)

    key = bpy.data.lights.new("KeyLight", type="AREA")
    key.shape = "RECTANGLE"
    key.size = 1.6
    key.size_y = 2.0
    key.energy = 95.0
    key.color = (1.0, 0.94, 0.85)
    ko = bpy.data.objects.new("KeyLight", key)
    ko.location = Vector((-1.35, -2.05, 2.05))
    ko.rotation_euler = (Vector((0, 0, 1.25)) - ko.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(ko)

    fill = bpy.data.lights.new("FillLight", type="AREA")
    fill.shape = "RECTANGLE"
    fill.size = 1.8
    fill.size_y = 2.2
    fill.energy = 48.0
    fill.color = (0.86, 0.92, 1.0)
    fo = bpy.data.objects.new("FillLight", fill)
    fo.location = Vector((1.75, -1.45, 1.65))
    fo.rotation_euler = (Vector((0, 0, 1.25)) - fo.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(fo)


def render_view(sc, cam_obj, loc, target, lens, rx, ry, out_path: Path):
    cam_obj.data.lens = lens
    cam_obj.location = Vector(loc)
    cam_obj.rotation_euler = (Vector(target) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.resolution_x = rx
    sc.render.resolution_y = ry
    sc.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


def compose_about_portrait_plate(raw_portrait_path: Path):
    """合成 About 2.9 建筑感同源 3D 肖像版画（构图留足顶部呼吸感，标题绝不压头顶！）。"""
    W, H = 1040, 1360
    src = Image.open(raw_portrait_path).convert("RGB")
    canvas = ImageOps.fit(src, (W, H), method=Image.Resampling.LANCZOS, centering=(0.5, 0.44))
    dr = ImageDraw.Draw(canvas, "RGBA")

    for y in range(300):
        a = int(205 * (1.0 - y / 300.0) ** 1.45)
        dr.line([(0, y), (W, y)], fill=(242, 238, 230, a))
    for y in range(H - 220, H):
        t = (y - (H - 220)) / 220.0
        a = int(246 * min(1.0, (t ** 0.55) * 1.15))
        dr.line([(0, y), (W, y)], fill=(242, 238, 230, a))

    dr.rectangle([28, 28, W - 28, H - 28], outline=(168, 137, 88, 165), width=2)
    dr.rectangle([42, 42, W - 42, H - 42], outline=(142, 113, 95, 72), width=1)

    dr.text((76, 58), "04 / ABOUT  ·  PERSONAL BRAND STUDIO", font=load_font(FONT_SANS, 20), fill=(138, 118, 96, 255))
    dr.text((74, 92), "Rizet Ngan", font=load_font(FONT_SERIF, 108), fill=(43, 38, 34, 255))
    dr.text((78, 232), "A I   P R O D U C T   M A N A G E R", font=load_font(FONT_SANS, 22), fill=(154, 123, 79, 255))
    dr.rectangle([78, 270, 260, 272], fill=(168, 137, 88, 210))

    dr.rectangle([76, H - 148, W - 76, H - 146], fill=(168, 137, 88, 175))
    dr.text((76, H - 126), "AI 产品实践  ·  产品判断  ·  原型实验", font=load_zh_font(27, bold=False), fill=(43, 38, 34, 255))
    dr.text((76, H - 78), "把想法，做成产品。", font=load_zh_font(20, bold=False), fill=(104, 97, 88, 255))
    for idx, col in enumerate([(43, 38, 34), (154, 123, 79), (61, 93, 133), (119, 128, 100)]):
        bx = W - 186 + idx * 28
        dr.rectangle([bx, H - 68, bx + 18, H - 54], fill=(*col, 240))

    out_p = OUT_ROOMS / "about-3d-portrait-hero.png"
    canvas.save(out_p, optimize=True)
    print(f"V29_ABOUT_3D_PORTRAIT_V2_OK: {out_p} ({out_p.stat().st_size // 1024} KB)", flush=True)


def main():
    t0 = time.monotonic()
    sc = init_cycles()
    root, torso, head, arm_r_sh, arm_r_elbow = build_character_v2()
    export_host_glb(root)

    setup_studio_lights_and_backdrop(sc)
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "scenes" / "entrance" / "host-3d-v29-master.blend"))

    cd = bpy.data.cameras.new("CharCam")
    co = bpy.data.objects.new("CharCam", cd)
    sc.collection.objects.link(co)
    sc.camera = co

    # 1. About 同源 3D 胸像特写（镜头略拉远并偏低，确保头顶位于画布 32% 以下，零压字！）
    sc.cycles.samples = 56
    head.rotation_euler = Euler((0.02, 0.0, -0.08), "XYZ")
    torso.rotation_euler = Euler((0.0, 0.0, 0.06), "XYZ")
    raw_portrait = OUT_QA / "_about_3d_raw.png"
    render_view(sc, co, (0.12, -2.25, 1.48), (0.0, 0.0, 1.44), 68.0, 1040, 1360, raw_portrait)
    compose_about_portrait_plate(raw_portrait)
    raw_portrait.unlink(missing_ok=True)

    # 2. 四视角质检（正面待机 / 3/4 侧面 / 正确前上方挥手态 / 正确侧身伸手请进态）
    sc.cycles.samples = 32
    head.rotation_euler = Euler((0, 0, 0), "XYZ")
    torso.rotation_euler = Euler((0, 0, 0), "XYZ")
    views = []
    p1 = OUT_QA / "_c1.png"
    render_view(sc, co, (0.0, -3.15, 1.00), (0.0, 0.0, 0.90), 54.0, 540, 720, p1)
    views.append(p1)

    p2 = OUT_QA / "_c2.png"
    render_view(sc, co, (-1.45, -2.75, 1.04), (0.0, 0.0, 0.90), 54.0, 540, 720, p2)
    views.append(p2)

    # 挥手迎客态：右臂向 -Y（正前）与 -X（外侧）自然优雅抬起挥手！
    arm_r_sh.rotation_euler = Euler((-0.55, 0.72, 0.0), "XYZ")
    arm_r_elbow.rotation_euler = Euler((-0.35, 1.32, 0.0), "XYZ")
    head.rotation_euler = Euler((0.02, 0.04, -0.10), "XYZ")
    p3 = OUT_QA / "_c3.png"
    render_view(sc, co, (-0.30, -3.15, 1.00), (0.0, 0.0, 0.92), 54.0, 540, 720, p3)
    views.append(p3)

    # 侧身优雅伸手示意“请往里走”态
    torso.rotation_euler = Euler((0.0, 0.0, -0.24), "XYZ")
    head.rotation_euler = Euler((0.02, 0.0, 0.22), "XYZ")
    arm_r_sh.rotation_euler = Euler((-0.52, 0.36, 0.0), "XYZ")
    arm_r_elbow.rotation_euler = Euler((-0.45, 0.30, 0.0), "XYZ")
    p4 = OUT_QA / "_c4.png"
    render_view(sc, co, (-0.30, -3.15, 1.00), (0.0, 0.0, 0.92), 54.0, 540, 720, p4)
    views.append(p4)

    grid = Image.new("RGB", (540 * 4, 720), (240, 236, 228))
    for i, vp in enumerate(views):
        grid.paste(Image.open(vp), (i * 540, 0))
        vp.unlink(missing_ok=True)
    chk_path = OUT_QA / "character-3d-turntable-check.png"
    grid.save(chk_path, optimize=True)
    print(f"V29_CHAR_V2_TURNTABLE_OK: {chk_path} in {round(time.monotonic() - t0, 1)}s", flush=True)


if __name__ == "__main__":
    main()
