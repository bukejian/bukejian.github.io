"""Spatial Experience 2.4 — Phase 2/6 Y3 Garden 主展场（建筑化混合策展）Blender 5.2 Cycles OptiX 建模与烘焙脚本。
严格基于真实池畔可行走区（Blender x ∈ [2.44, 4.38], y ∈ [13.0, 19.0] -> Three.js z ∈ [-19.0, -13.0]）：
  - A 区北端暖石建筑展墙（by=18.96, 高 2.54m, 哑光古铜压顶）：E01 Actape 大海报 + E04 thought-01 思考卡
  - B 区西侧拱廊南北双翼展壁（bx=2.495）：E02 Snug 竖版海报 + E03 AI 工作流方法论海报
  - C 区水池西沿轻型烟熏胡桃木×古铜通透框架 + 细铜丝微曲悬挂艺术纸：E05–06 thought-02/03 & E07–09 thought-04/05/06
  - D 区南端石灰岩观景石凳 + 边缘红陶橄榄瓮 + 薰衣草留白
同时加载长廊建筑语境渲染固定机位 CAM_H03_MAIN 离线 Cycles 预览，确保与 H03 高保真 & WebGL 实时截图同视角三图对照！
"""
from pathlib import Path
import json
import math
import time
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEX = ROOT / "assets" / "textures"
FOLIAGE = ROOT / "assets" / "foliage"
POSTERS = ROOT / "assets" / "posters-v24"
ROOMS_V24 = ROOT / "assets" / "rooms-v24"
LAB_ART = ROOT / "assets" / "lab-art"
SKY_IMG = ROOT / "assets" / "sky" / "mediterranean-sky-dome.jpg"
CORRIDOR_BLEND = ROOT / "scenes" / "corridor" / "corridor-master.blend"
OUT = ROOT / "scenes" / "courtyard"
OUT.mkdir(parents=True, exist_ok=True)


def srgb_to_linear(hex_str: str):
    vals = []
    for i in (0, 2, 4):
        c = int(hex_str[i:i + 2], 16) / 255.0
        vals.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(vals)


def init_cycles(exposure=0.18):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 4
    sc.cycles.glossy_bounces = 3
    sc.cycles.transparent_max_bounces = 12
    sc.cycles.sample_clamp_indirect = 7.0
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = (d.type == "OPTIX")
        if any(d.type == "OPTIX" for d in prefs.devices):
            sc.cycles.device = "GPU"
            print("GARDEN_GPU_OPTIX_ON", flush=True)
    except Exception:
        pass
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        sc.view_settings.view_transform = "Filmic"
    sc.view_settings.exposure = exposure
    sc.view_settings.gamma = 1.0

    world = bpy.data.worlds.new("GardenWorld")
    sc.world = world
    world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    wn.clear()
    ow = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.92
    env = wn.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(SKY_IMG), check_existing=True)
    wl.new(env.outputs["Color"], bg.inputs["Color"])
    wl.new(bg.outputs["Background"], ow.inputs["Surface"])
    return sc


def make_pbr(name, hex_col, rough=0.86, metal=0.0, pbr_folder=None, custom_tex=None,
             scale=(0.6, 0.6, 0.6), bump=0.26, mix_f=0.48, noise_var=0.08):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    base = (*srgb_to_linear(hex_col), 1.0)
    pr.inputs["Base Color"].default_value = base
    pr.inputs["Roughness"].default_value = rough
    pr.inputs["Metallic"].default_value = metal

    tc = ns.new("ShaderNodeTexCoord")
    mp = ns.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    ls.new(tc.outputs["Object"], mp.inputs["Vector"])

    noise = ns.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.6
    noise.inputs["Detail"].default_value = 8.0
    ls.new(tc.outputs["Object"], noise.inputs["Vector"])
    rmp = ns.new("ShaderNodeValToRGB")
    rmp.color_ramp.elements[0].position = 0.25
    rmp.color_ramp.elements[0].color = (1 - noise_var, 1 - noise_var * 0.9, 1 - noise_var * 0.75, 1)
    rmp.color_ramp.elements[1].position = 0.78
    rmp.color_ramp.elements[1].color = (1 + noise_var * 0.55, 1 + noise_var * 0.45, 1 + noise_var * 0.35, 1)
    ls.new(noise.outputs["Fac"], rmp.inputs["Fac"])

    col_out = None
    if pbr_folder:
        fld = TEX / pbr_folder
        c_p = fld / f"{pbr_folder}_1K-JPG_Color.jpg"
        n_p = fld / f"{pbr_folder}_1K-JPG_NormalGL.jpg"
        if c_p.exists():
            t = ns.new("ShaderNodeTexImage")
            t.image = bpy.data.images.load(str(c_p), check_existing=True)
            t.projection = "BOX"
            t.projection_blend = 0.25
            ls.new(mp.outputs["Vector"], t.inputs["Vector"])
            mx = ns.new("ShaderNodeMix")
            mx.data_type = "RGBA"
            mx.blend_type = "MULTIPLY"
            mx.inputs["Factor"].default_value = mix_f
            mx.inputs[6].default_value = base
            ls.new(t.outputs["Color"], mx.inputs[7])
            col_out = mx.outputs[2]
        if n_p.exists():
            tn = ns.new("ShaderNodeTexImage")
            tn.image = bpy.data.images.load(str(n_p), check_existing=True)
            tn.image.colorspace_settings.name = "Non-Color"
            tn.projection = "BOX"
            tn.projection_blend = 0.25
            ls.new(mp.outputs["Vector"], tn.inputs["Vector"])
            bmp = ns.new("ShaderNodeBump")
            bmp.inputs["Strength"].default_value = bump
            bmp.inputs["Distance"].default_value = 0.010
            ls.new(tn.outputs["Color"], bmp.inputs["Height"])
            ls.new(bmp.outputs["Normal"], pr.inputs["Normal"])
    elif custom_tex and Path(custom_tex).exists():
        t = ns.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(str(custom_tex), check_existing=True)
        t.projection = "BOX"
        t.projection_blend = 0.25
        ls.new(mp.outputs["Vector"], t.inputs["Vector"])
        mx = ns.new("ShaderNodeMix")
        mx.data_type = "RGBA"
        mx.blend_type = "MULTIPLY"
        mx.inputs["Factor"].default_value = mix_f
        mx.inputs[6].default_value = base
        ls.new(t.outputs["Color"], mx.inputs[7])
        col_out = mx.outputs[2]

    mx2 = ns.new("ShaderNodeMix")
    mx2.data_type = "RGBA"
    mx2.blend_type = "MULTIPLY"
    mx2.inputs["Factor"].default_value = 0.85
    if col_out is not None:
        ls.new(col_out, mx2.inputs[6])
    else:
        mx2.inputs[6].default_value = base
    ls.new(rmp.outputs["Color"], mx2.inputs[7])
    ls.new(mx2.outputs[2], pr.inputs["Base Color"])
    return m


def make_img_mat(name, path, rough=0.88):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    pr.inputs["Roughness"].default_value = rough
    if "Specular IOR Level" in pr.inputs:
        pr.inputs["Specular IOR Level"].default_value = 0.14
    t = ns.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(str(path), check_existing=True)
    ls.new(t.outputs["Color"], pr.inputs["Base Color"])
    return m


def make_alpha_mat(name, path, tint="F6F3E8"):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    pr.inputs["Roughness"].default_value = 0.72
    t = ns.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(str(path), check_existing=True)
    mx = ns.new("ShaderNodeMix")
    mx.data_type = "RGBA"
    mx.blend_type = "MULTIPLY"
    mx.inputs["Factor"].default_value = 1.0
    mx.inputs[7].default_value = (*srgb_to_linear(tint), 1.0)
    ls.new(t.outputs["Color"], mx.inputs[6])
    ls.new(mx.outputs[2], pr.inputs["Base Color"])
    ls.new(t.outputs["Alpha"], pr.inputs["Alpha"])
    return m


def box(name, loc, dims, mat, bevel=0.010, rot=(0, 0, 0), col=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler = Euler(rot, "XYZ")
    o.data.materials.append(mat)
    if bevel and min(dims) > 0.006:
        bv = o.modifiers.new("Bevel", "BEVEL")
        bv.width = min(bevel, min(dims) * 0.24)
        bv.segments = 2
        o.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    if col is not None:
        col.append(o)
    return o


def add_cyl(name, loc, rad, depth, mat, rot=(0, 0, 0), verts=16, col=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=rad, depth=depth, location=loc)
    o = bpy.context.object
    o.name = name
    o.rotation_euler = Euler(rot, "XYZ")
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    if col is not None:
        col.append(o)
    return o


def add_poster_mesh(name, center, width, height, yaw_z, mat, curve=0.0, col=None):
    """创建本地 +Y 或自定义 yaw_z 朝向的清晰海报/微曲艺术纸网格。
    yaw_z = 0 时法线朝 Blender -Y（即 Three.js +Z，面向从南往北的观察者！）。
    yaw_z = +pi/2 时法线朝 Blender +X（Three.js +X）；yaw_z = -pi/2 时法线朝 Blender -X（Three.js -X）。
    """
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    nx, ny = (4, 6) if abs(curve) > 1e-4 else (1, 1)
    grid = []
    for j in range(ny + 1):
        row = []
        v = j / ny
        for i in range(nx + 1):
            u = i / nx
            lx = (u - 0.5) * width
            lz = (v - 0.5) * height
            # 自然纸张微曲：底部略向前轻翘（像挂在细铜丝上的厚磅艺术纸）
            ly = -curve * ((1.0 - v) ** 1.8) * height - curve * 0.35 * math.sin(u * math.pi) * width
            row.append(bm.verts.new((lx, ly, lz)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            # 绕序保证法线朝向 -Y（从 -Y 面向它看，左是 -X -> u=0，右是 +X -> u=1！）
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            uvs = [
                (i / nx, j / ny),
                ((i + 1) / nx, j / ny),
                ((i + 1) / nx, (j + 1) / ny),
                (i / nx, (j + 1) / ny),
            ]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_l].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    o.location = center
    o.rotation_euler = Euler((0.0, 0.0, yaw_z), "XYZ")
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    if col is not None:
        col.append(o)
    return o


def add_bronze_clip(prefix, loc, yaw_z, bronze_mat, col):
    """精雕哑光古铜建筑海报夹具（呼应 H03 海报顶部与底部古铜夹具）。"""
    rot = (0.0, 0.0, yaw_z)
    # 夹板主体 + 顶部小圆环挂孔
    box(f"{prefix}_Clamp", loc, (0.092, 0.022, 0.036), bronze_mat, 0.004, rot, col)
    add_cyl(f"{prefix}_Pin", (loc[0], loc[1], loc[2] + 0.022), 0.012, 0.018, bronze_mat, (math.pi * 0.5, 0.0, yaw_z), 14, col)


def add_light_wood_frame(prefix, bx, y_min, y_max, z_top, depth_x, walnut_mat, bronze_mat, col):
    """精雕呼应 H03 右侧镜面水池边的轻型烟熏胡桃木×哑光古铜建筑通透框架展架！"""
    t = 0.042
    yc = (y_min + y_max) * 0.5
    ly = y_max - y_min
    hx = depth_x * 0.5
    hy = ly * 0.5
    # 4 根纤细垂直胡桃木柱
    for sx in (-hx, hx):
        for sy in (-hy, hy):
            box(f"{prefix}_Post_{sx:.2f}_{sy:.2f}", (bx + sx, yc + sy, z_top * 0.5 + 0.05), (t, t, z_top), walnut_mat, 0.005, col=col)
    # 底部与顶部四边细木框
    for zz, tag in [(0.068, "Bot"), (z_top + 0.03, "Top")]:
        for sx in (-hx, hx):
            box(f"{prefix}_{tag}Long_{sx:.2f}", (bx + sx, yc, zz), (t, ly + t, t), walnut_mat, 0.005, col=col)
        for sy in (-hy, hy):
            box(f"{prefix}_{tag}Short_{sy:.2f}", (bx, yc + sy, zz), (depth_x + t, t, t), walnut_mat, 0.005, col=col)
    # 顶部中央哑光古铜悬挂横杆
    add_cyl(f"{prefix}_BronzeRod", (bx, yc, z_top - 0.02), 0.009, ly - 0.04, bronze_mat, (math.pi * 0.5, 0.0, 0.0), 14, col)


def lathed_pot(name, loc, radius, height, mat, col=None):
    profile = [(0.55, 0), (0.76, 0.08), (0.96, 0.28), (1.0, 0.52), (0.88, 0.78), (0.72, 0.93), (0.80, 1.0), (0.68, 1.0), (0.66, 0.25)]
    segs = 26
    verts = [(loc[0] + radius * rr * math.cos(i * math.tau / segs), loc[1] + radius * rr * math.sin(i * math.tau / segs), loc[2] + height * hh) for rr, hh in profile for i in range(segs)]
    faces = [(j * segs + i, j * segs + (i + 1) % segs, (j + 1) * segs + (i + 1) % segs, (j + 1) * segs + i) for j in range(len(profile) - 1) for i in range(segs)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    if col is not None:
        col.append(o)
    return o


def add_foliage_cluster(name, loc, w, h, rot, mat, col):
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    v0 = bm.verts.new((-w * 0.5, 0, 0))
    v1 = bm.verts.new((w * 0.5, 0, 0))
    v2 = bm.verts.new((w * 0.5, 0, h))
    v3 = bm.verts.new((-w * 0.5, 0, h))
    f = bm.faces.new((v0, v1, v2, v3))
    for loop, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop[uv_l].uv = uv
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.location = loc
    o.rotation_euler = Euler(rot, "XYZ")
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    col.append(o)
    return o


def append_corridor_context():
    """从 2.5 corridor-master.blend 临时借入东拱廊、干式庭院地面与步道、远景红陶矮墙、柏树与高空树影，
    用于离线 Cycles 渲染真实环境间接光与双机位对照（导出 Garden GLB 前自动隔离不重复！2.5 已彻底清除所有水景对象与特判）。"""
    ctx_objs = []
    if not CORRIDOR_BLEND.exists():
        return ctx_objs
    with bpy.data.libraries.load(str(CORRIDOR_BLEND), link=False) as (data_from, data_to):
        data_to.objects = [
            nm for nm in data_from.objects
            if any(k in nm for k in [
                "EastArcade_", "PierBase_", "LowParapet_", "ParapetCap_",
                "DryCourtyard", "DryPath", "DryEdging", "DryRock", "DryLav_", "DryRosemary_", "GardenBoulder_",
                "GardenTerraceWalk", "GardenLawn", "Lavender_",
                "DistantTerraWall", "DistantTerraCap", "DistantPavilion", "DistantPergola",
                "Cypress", "OliveTrunk_", "OliveLimb_", "OliveTwig_",
                "OliveLeaf_", "OliveTop_", "CanopyOverhang_", "CeilingBeam_", "CorridorCeiling",
                "Flagstone_", "MortarBed"
            ])
        ]
    for obj in data_to.objects:
        if obj is None:
            continue
        bpy.context.scene.collection.objects.link(obj)
        ctx_objs.append(obj)
    return ctx_objs


def build_v24_garden():
    sc = init_cycles(exposure=0.16)

    # 品牌七色精准材质（#E4E0D7 暖建筑石 / #8E715F 烟熏胡桃木 / #AC8B5C 哑光古铜 / #A04D3E 陶土红 / #849176 植物灰绿）
    stone_wall = make_pbr("GardenWallStone", "E4E0D7", rough=0.90, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.28, mix_f=0.45, noise_var=0.09)
    stone_paver = make_pbr("GardenPaverStone", "E4DFD4", rough=0.78, custom_tex=TEX / "travertine-warm.jpg", scale=(0.68, 0.68, 0.68), bump=0.14, mix_f=0.52, noise_var=0.07)
    walnut = make_pbr("GardenWalnut", "785947", rough=0.48, pbr_folder="Wood094", scale=(0.9, 0.9, 0.9), bump=0.20, mix_f=0.62, noise_var=0.08)
    bronze = make_pbr("GardenBronze", "AC8B5C", rough=0.34, metal=0.82, noise_var=0.04)
    terra = make_pbr("GardenTerra", "A04D3E", rough=0.84, pbr_folder="Plaster001", scale=(1.1, 1.1, 1.1), bump=0.24, mix_f=0.42)
    olive_m = make_alpha_mat("GardenOliveLeaf", FOLIAGE / "olive-branch.png", "EFF0E4")
    lav_m = make_alpha_mat("GardenLavLeaf", FOLIAGE / "lavender-clump.png", "F4F0FA")

    # 9 件真实展品原创高清海报材质
    m_actape = make_img_mat("Mat_actape", POSTERS / "poster-actape.png")
    m_snug = make_img_mat("Mat_snug", POSTERS / "poster-snug.png")
    m_workflow = make_img_mat("Mat_workflow", POSTERS / "poster-ai-workflow.png")
    m_thoughts = {i: make_img_mat(f"Mat_thought_{i:02d}", POSTERS / f"poster-thought-{i:02d}.png") for i in range(1, 7)}

    arch, furn, direct = [], [], []

    # === 1. 精致暖色建筑石步道铺装（交错大块洞石板，紧贴真实露台 bx ∈ [2.44, 4.38], by ∈ [12.70, 19.20]） ===
    nx, ny = 3, 9
    tile_w = (4.36 - 2.46) / nx
    tile_l = (19.12 - 12.82) / ny
    for ix in range(nx):
        for iy in range(ny):
            tx = 2.46 + (ix + 0.5) * tile_w
            ty = 12.82 + (iy + 0.5) * tile_l
            box(f"GardenTile_{ix}_{iy}", (tx, ty, 0.025), (tile_w - 0.008, tile_l - 0.008, 0.055), stone_paver, 0.005, col=arch)

    # === 2. A 区：北端独立暖石建筑主展墙（Actape 核心主作品独享主墙视觉焦点！by=18.96, 宽 2.04m × 高 2.58m） ===
    ivory_mat_board = make_pbr("GardenMatBoard", "F2F0EB", rough=0.92, noise_var=0.03)

    def add_museum_framed_exhibit(prefix, exhibit_name, center, art_w, art_h, yaw_z, art_mat):
        """原生 Blender 建筑装裱系统（吸收 garden-sample-a 美术馆画框语言并原生烘焙阴影与循环池兼容）：
        深胡桃木实体外框 + 暖象牙卡纸内衬 + 细哑光古铜内线 + 独立 Exhibit__ 展品网格。
        """
        cx, cy, cz = center
        rot = (0.0, 0.0, yaw_z)
        # 朝向法线方向：yaw_z=0 时正面朝 -Y -> local normal = (sin(yaw), -cos(yaw), 0)
        nx_v = math.sin(yaw_z)
        ny_v = -math.cos(yaw_z)
        rx_v = math.cos(yaw_z)
        ry_v = math.sin(yaw_z)

        mat_w = art_w + 0.052
        mat_h = art_h + 0.052
        frame_bar = 0.028
        frame_depth = 0.034

        # 1) 暖象牙白卡纸内衬背板（紧贴墙面/展碑表面，稍微退后于画芯 5mm）
        pad_c = (cx - nx_v * 0.008, cy - ny_v * 0.008, cz)
        box(f"{prefix}_MatBoard", pad_c, (mat_w, 0.012, mat_h), ivory_mat_board, 0.002, rot, furn)

        # 2) 四边实体深胡桃木画框（真实立体凹凸层次，在 Cycles 中烘出细腻内框影！）
        fr_off = 0.004
        top_z = cz + mat_h * 0.5 + frame_bar * 0.5
        bot_z = cz - mat_h * 0.5 - frame_bar * 0.5
        box(f"{prefix}_FrameTop", (cx + nx_v * fr_off, cy + ny_v * fr_off, top_z), (mat_w + frame_bar * 2.0, frame_depth, frame_bar), walnut, 0.004, rot, furn)
        box(f"{prefix}_FrameBot", (cx + nx_v * fr_off, cy + ny_v * fr_off, bot_z), (mat_w + frame_bar * 2.0, frame_depth, frame_bar), walnut, 0.004, rot, furn)
        side_off = mat_w * 0.5 + frame_bar * 0.5
        box(f"{prefix}_FrameL", (cx + nx_v * fr_off - rx_v * side_off, cy + ny_v * fr_off - ry_v * side_off, cz), (frame_bar, frame_depth, mat_h), walnut, 0.004, rot, furn)
        box(f"{prefix}_FrameR", (cx + nx_v * fr_off + rx_v * side_off, cy + ny_v * fr_off + ry_v * side_off, cz), (frame_bar, frame_depth, mat_h), walnut, 0.004, rot, furn)

        # 3) 精致细哑光古铜内嵌装饰线（呼应建筑古铜收口，克制不浮夸）
        br_t = 0.007
        br_off = 0.012
        box(f"{prefix}_BrassTop", (cx + nx_v * br_off, cy + ny_v * br_off, cz + mat_h * 0.5 - br_t * 0.5), (mat_w, 0.006, br_t), bronze, 0.001, rot, furn)
        box(f"{prefix}_BrassBot", (cx + nx_v * br_off, cy + ny_v * br_off, cz - mat_h * 0.5 + br_t * 0.5), (mat_w, 0.006, br_t), bronze, 0.001, rot, furn)
        box(f"{prefix}_BrassL", (cx + nx_v * br_off - rx_v * (mat_w * 0.5 - br_t * 0.5), cy + ny_v * br_off - ry_v * (mat_w * 0.5 - br_t * 0.5), cz), (br_t, 0.006, mat_h), bronze, 0.001, rot, furn)
        box(f"{prefix}_BrassR", (cx + nx_v * br_off + rx_v * (mat_w * 0.5 - br_t * 0.5), cy + ny_v * br_off + ry_v * (mat_w * 0.5 - br_t * 0.5), cz), (br_t, 0.006, mat_h), bronze, 0.001, rot, furn)

        # 4) 真实独立可点击 Exhibit__ 画芯网格（严格保留原对象名与正面法线）
        art_c = (cx + nx_v * 0.003, cy + ny_v * 0.003, cz)
        return add_poster_mesh(exhibit_name, art_c, art_w, art_h, yaw_z, art_mat, curve=0.0, col=direct)

    box("NorthExWall_Base", (3.41, 18.96, 0.09), (2.06, 0.28, 0.14), stone_paver, 0.010, col=arch)
    box("NorthExWall_Body", (3.41, 18.96, 1.34), (2.02, 0.22, 2.40), stone_wall, 0.014, col=arch)
    box("NorthExWall_BronzeCap", (3.41, 18.96, 2.565), (2.05, 0.25, 0.044), bronze, 0.006, col=furn)

    # E01: Actape 大横幅核心主作品（1.34m × 0.94m，独享北端主展墙 C 位 + 美术馆胡桃木装裱画框！）
    add_museum_framed_exhibit("Actape", "Exhibit__actape", (3.41, 18.832, 1.54), 1.34, 0.94, 0.0, m_actape)

    # === 3. B 区（2.7 展览优先升级）：干景东侧双翼独立暖石展碑（Snug & AI Workflow）+ 西拱柱思考导读（thought-01） ===
    # 将 Snug 与 AI Workflow 从狭窄拱柱解放至干式庭院东翼主展陈轴线，形成“步入即见三核心作品”的美术馆空间秩序！
    def add_exhibition_stele(prefix, cx, cy, yaw_z, exhibit_name, art_mat, art_w=0.68, art_h=0.94):
        """干景东翼独立建筑暖石展碑：低矮洞石基座 + 暖石展碑墙体 + 哑光古铜压顶 + 正面胡桃木装裱核心作品 + 背面建筑饰条。"""
        rot = (0.0, 0.0, yaw_z)
        nx_v = math.sin(yaw_z)
        ny_v = -math.cos(yaw_z)
        stele_w, stele_d, stele_h = 1.06, 0.24, 2.24
        # 稳固落于 -0.010m 砾石床的暖石基座（零悬空）
        box(f"{prefix}_StelePlinth", (cx, cy, 0.055), (stele_w + 0.14, stele_d + 0.14, 0.13), stone_paver, 0.010, rot, arch)
        box(f"{prefix}_SteleBody", (cx, cy, 0.12 + stele_h * 0.5), (stele_w, stele_d, stele_h), stone_wall, 0.012, rot, arch)
        box(f"{prefix}_SteleCap", (cx, cy, 0.12 + stele_h + 0.018), (stele_w + 0.04, stele_d + 0.04, 0.036), bronze, 0.005, rot, furn)
        # 展碑正面美术馆装裱核心作品（沿法线外偏 stele_d*0.5 + 0.016）
        front_off = stele_d * 0.5 + 0.016
        add_museum_framed_exhibit(
            prefix, exhibit_name,
            (cx + nx_v * front_off, cy + ny_v * front_off, 1.44),
            art_w, art_h, yaw_z, art_mat
        )

    # E02: Snug for Windows（干景东侧中北翼展碑，中心 (7.22, 17.35)，微斜迎向入口主步道，与 Actape 主墙构成入园黄金双焦点！）
    add_exhibition_stele("Snug", 7.22, 17.35, -0.78, "Exhibit__snug", m_snug, 0.68, 0.94)

    # E03: AI 工作流方法论（干景东侧中南翼展碑，中心 (7.35, 13.95)，对称迎向入口主步道，与 Snug 形成双翼策展门户！）
    add_exhibition_stele("Workflow", 7.35, 13.95, -(math.pi - 0.62), "Exhibit__ai-workflow-delivery", m_workflow, 0.68, 0.94)

    # E04: thought-01 思考导读装裱卡（贴挂西侧北拱柱南向柱面，作为走向北展墙 Actape 的序言注脚，尺度克制绝不遮挡北墙）
    t01_yaw = 0.08
    add_museum_framed_exhibit("Thought01", "Exhibit__thought-01", (2.245, 17.806, 1.50), 0.42, 0.58, t01_yaw, m_thoughts[1])

    # === 4. C 区：高低错落的差异化思考展陈体系（北段低矮开放阅读台 + 南段竖向悬挂画廊架，严守 1.350m 物理净空！） ===
    # 北段改为低矮胡桃木×古铜双位斜向阅读台（顶高 1.18m），从根源彻底消除入口视线对北主展墙 Actape 的任何遮挡！
    SHIFT_N = +0.096
    SHIFT_S = -0.096
    north_group_objs = []
    south_group_objs = []

    ny_min = 16.42 + SHIFT_N
    ny_max = 17.92 + SHIFT_N
    ny_c = (ny_min + ny_max) * 0.5
    ny_len = ny_max - ny_min
    nx_c = 4.20
    nt = 0.036
    # 低矮通透胡桃木×古铜阅读展台基架（高 0.78m，4 根细木腿 + 下层横撑 + 台面细框 + 古铜前挡条）
    for sx in (-0.13, 0.13):
        for sy in (-ny_len * 0.5 + 0.02, ny_len * 0.5 - 0.02):
            o = box(f"NorthLectern_Leg_{sx:+.2f}_{sy:+.2f}", (nx_c + sx, ny_c + sy, 0.415), (nt, nt, 0.73), walnut, 0.004, col=furn)
            north_group_objs.append(o)
    for zz, tag in [(0.14, "Low"), (0.76, "Top")]:
        for sx in (-0.13, 0.13):
            o = box(f"NorthLectern_{tag}Long_{sx:+.2f}", (nx_c + sx, ny_c, zz), (nt, ny_len, nt), walnut, 0.004, col=furn)
            north_group_objs.append(o)
        for sy in (-ny_len * 0.5 + 0.02, ny_len * 0.5 - 0.02):
            o = box(f"NorthLectern_{tag}Short_{sy:+.2f}", (nx_c, ny_c + sy, zz), (0.30, nt, nt), walnut, 0.004, col=furn)
            north_group_objs.append(o)
    o_top_plank = box("NorthLectern_Deck", (nx_c, ny_c, 0.785), (0.30, ny_len - 0.02, 0.024), walnut, 0.004, col=furn)
    o_br_lip = box("NorthLectern_BronzeLip", (nx_c + 0.135, ny_c, 0.806), (0.016, ny_len - 0.04, 0.018), bronze, 0.002, col=furn)
    north_group_objs.extend([o_top_plank, o_br_lip])

    # 北阅读台上的两件仰角出版物思考卡片（Exhibit__thought-02 / thought-03，面向 +X 东侧主步道，24° 优雅后仰，顶高仅 1.18m 绝不挡 Actape！）
    def add_angled_reading_card(prefix, exhibit_name, cx, cy, z_base, card_w, card_h, mat_card, group_list):
        tilt = 0.42  # ~24° 后仰角，兼顾站立俯读与远景清晰识别
        cz_mid = z_base + math.cos(tilt) * card_h * 0.5 + 0.018
        pad = box(f"{prefix}_BackPad", (cx - 0.02, cy, cz_mid), (0.016, card_w + 0.024, card_h + 0.024), walnut, 0.003, (0.0, -tilt, 0.0), furn)
        pin_bar = box(f"{prefix}_BronzeBar", (cx + math.sin(tilt) * (card_h * 0.48), cy, z_base + 0.014), (0.016, card_w + 0.016, 0.014), bronze, 0.002, col=furn)
        group_list.extend([pad, pin_bar])
        bm_c = bmesh.new()
        uv_c = bm_c.loops.layers.uv.new("UVMap")
        up_v = Vector((-math.sin(tilt), 0.0, math.cos(tilt)))
        right_v = Vector((0.0, 1.0, 0.0))
        norm_v = Vector((math.cos(tilt), 0.0, math.sin(tilt)))
        c_pos = Vector((cx - 0.02, cy, cz_mid)) + norm_v * 0.013
        hw, hh = card_w * 0.5, card_h * 0.5
        vs_c = [
            c_pos - right_v * hw - up_v * hh,
            c_pos + right_v * hw - up_v * hh,
            c_pos + right_v * hw + up_v * hh,
            c_pos - right_v * hw + up_v * hh,
        ]
        fc = bm_c.faces.new([bm_c.verts.new(v) for v in vs_c])
        for loop, uv in zip(fc.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            loop[uv_c].uv = uv
        me_c = bpy.data.meshes.new(exhibit_name)
        bm_c.to_mesh(me_c)
        bm_c.free()
        o_c = bpy.data.objects.new(exhibit_name, me_c)
        sc.collection.objects.link(o_c)
        o_c.data.materials.append(mat_card)
        direct.append(o_c)
        group_list.append(o_c)
        return o_c

    add_angled_reading_card("Thought02", "Exhibit__thought-02", nx_c + 0.01, 17.56 + SHIFT_N, 0.80, 0.38, 0.50, m_thoughts[2], north_group_objs)
    add_angled_reading_card("Thought03", "Exhibit__thought-03", nx_c + 0.01, 16.86 + SHIFT_N, 0.80, 0.38, 0.50, m_thoughts[3], north_group_objs)

    # 南段展架（与北段真实物理外边缘之间精确保持 1.350m 通透干景入口净空！其中 thought-05 改为建筑仰角出版物阅读托台，打破单调感）
    add_light_wood_frame("PoolFrameSouth", 4.20, 13.68 + SHIFT_S, 15.22 + SHIFT_S, 2.14, 0.30, walnut, bronze, south_group_objs)
    furn.extend(south_group_objs)
    south_hangs = [
        ("Exhibit__thought-04", 14.94 + SHIFT_S, 1.52, m_thoughts[4], -(math.pi - 0.48)),
        ("Exhibit__thought-06", 13.94 + SHIFT_S, 1.50, m_thoughts[6], -(math.pi - 0.48)),
    ]
    for nm, hy, hz, mat_t, yaw_t in south_hangs:
        for dy_w in (-0.095, 0.095):
            o_w = add_cyl(f"Wire_{nm}_{dy_w:.2f}", (4.20, hy + dy_w, (2.12 + hz + 0.23) * 0.5), 0.0032, 2.12 - (hz + 0.23), bronze, verts=8, col=furn)
            south_group_objs.append(o_w)
        c_before = len(furn)
        add_bronze_clip(f"Clip_{nm}", (4.20, hy, hz + 0.245), yaw_t, bronze, furn)
        south_group_objs.extend(furn[c_before:])
        o_p = add_poster_mesh(nm, (4.20, hy, hz), 0.35, 0.48, yaw_t, mat_t, curve=0.035, col=direct)
        south_group_objs.append(o_p)

    # E08: thought-05 差异化展示形式——内嵌在南展架中段的烟熏胡桃木×古铜 22° 仰角出版物阅读台（严格限制在木框 X/Y 边界内，零侵入 1.35m 净空）
    t05_y = 14.44 + SHIFT_S
    t05_z = 1.06
    o_shelf = box("Thought05_LecternBar", (4.20, t05_y, 0.88), (0.28, 0.46, 0.026), walnut, 0.004, col=furn)
    o_lip = box("Thought05_BronzeLip", (4.30, t05_y, 0.90), (0.018, 0.44, 0.020), bronze, 0.002, col=furn)
    o_pad = box("Thought05_BackPad", (4.18, t05_y, t05_z + 0.05), (0.016, 0.38, 0.48), walnut, 0.003, (0.0, -0.34, 0.0), furn)
    south_group_objs.extend([o_shelf, o_lip, o_pad])
    # 面向 +X（东侧主步道）微微后仰的独立阅读板
    bm_t5 = bmesh.new()
    uv_t5 = bm_t5.loops.layers.uv.new("UVMap")
    tilt5 = 0.34
    up5 = Vector((-math.sin(tilt5), 0.0, math.cos(tilt5)))
    right5 = Vector((0.0, 1.0, 0.0))
    c5 = Vector((4.18 + math.cos(tilt5) * 0.014, t05_y, t05_z + 0.05 + math.sin(tilt5) * 0.014))
    hw5, hh5 = 0.36 * 0.5, 0.46 * 0.5
    vs5 = [c5 - right5 * hw5 - up5 * hh5, c5 + right5 * hw5 - up5 * hh5, c5 + right5 * hw5 + up5 * hh5, c5 - right5 * hw5 + up5 * hh5]
    f5 = bm_t5.faces.new([bm_t5.verts.new(v) for v in vs5])
    for loop, uv in zip(f5.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop[uv_t5].uv = uv
    me_t5 = bpy.data.meshes.new("Exhibit__thought-05")
    bm_t5.to_mesh(me_t5)
    bm_t5.free()
    o_t5 = bpy.data.objects.new("Exhibit__thought-05", me_t5)
    sc.collection.objects.link(o_t5)
    o_t5.data.materials.append(m_thoughts[5])
    direct.append(o_t5)
    south_group_objs.append(o_t5)

    # 实测校验完整物理包围盒净空（包含木框、古铜杆、铜丝、夹具与微曲海报纸张！）
    bpy.context.view_layer.update()
    def group_y_bounds(objs):
        ys = []
        for o in objs:
            for corner in o.bound_box:
                ys.append((o.matrix_world @ Vector(corner)).y)
        return (min(ys), max(ys))
    n_ymin, n_ymax = group_y_bounds(north_group_objs)
    s_ymin, s_ymax = group_y_bounds(south_group_objs)
    clearance_m = n_ymin - s_ymax
    print(f"V25_FRAME_BOUNDS North Y=[{n_ymin:.4f}, {n_ymax:.4f}] South Y=[{s_ymin:.4f}, {s_ymax:.4f}] CLEARANCE={clearance_m:.4f}m", flush=True)

    # === 5. D 区：南端观景留白与边缘生活气息（绝不遮挡任何展品与主通路！） ===
    box("SouthLowCurb", (3.41, 12.84, 0.22), (1.88, 0.22, 0.40), stone_wall, 0.012, col=arch)
    box("GardenBenchTop", (3.20, 13.18, 0.46), (1.06, 0.42, 0.08), stone_paver, 0.012, col=furn)
    for dx_l in (-0.38, 0.38):
        box(f"GardenBenchLeg_{dx_l:.2f}", (3.20 + dx_l, 13.18, 0.23), (0.14, 0.36, 0.38), stone_paver, 0.010, col=furn)
    lathed_pot("GardenCornerUrn", (4.06, 13.10, 0.05), 0.24, 0.52, terra, furn)
    for k in range(3):
        add_foliage_cluster(f"GardenCornerOlive_{k}", (4.06, 13.10, 0.52), 0.72, 0.80, (0.14, 0, k * 2.1), olive_m, direct)
    for k in range(2):
        add_foliage_cluster(f"GardenCornerLav_{k}", (4.24, 13.42 + k * 0.24, 0.05), 0.52, 0.46, (0.06, 0, k * 1.4), lav_m, direct)

    # === 5.5 E 区（2.7 策展轴线校准）：Garden Work Archive 卫星展陈桌 ===
    # 沿南北主展陈轴线北端排布：中心 Blender (7.65, 19.85)，长 1.80m (沿 Y: 18.95–20.75) × 宽 0.65m (沿 X: 7.325–7.975) × 高 0.72m
    # 紧邻 Snug 展碑以北，与 1.35m 主步道 X=4.85–6.20 保持 1.125m 充裕距离，绝不侵入任何通道！
    sat_x, sat_y = 7.65, 19.85
    sat_w, sat_l, sat_h = 0.65, 1.80, 0.72
    sat_top_t = 0.048
    sat_top_zc = sat_h - sat_top_t * 0.5  # 0.696 -> 顶面精确 0.720m

    # 暖石材低基座（稳稳落于 -0.010m 砾石床，绝无悬空）
    box("ArchiveSat_Plinth", (sat_x, sat_y, 0.025), (0.52, 1.48, 0.070), stone_paver, 0.008, col=furn)
    for dy_leg in (-0.62, 0.62):
        box(f"ArchiveSat_Leg_{dy_leg:+.2f}", (sat_x, sat_y + dy_leg, 0.365), (0.48, 0.13, 0.62), stone_wall, 0.010, col=furn)
    box("ArchiveSat_Beam", (sat_x, sat_y, 0.635), (0.34, 1.36, 0.065), stone_paver, 0.006, col=furn)

    # 烟熏胡桃木台面 + 四周极细哑光古铜收边（呼应展架材质语言）
    box("ArchiveSat_Top", (sat_x, sat_y, sat_top_zc), (sat_w, sat_l, sat_top_t), walnut, 0.007, col=furn)
    trim_t = 0.012
    for sx_t in (-sat_w * 0.5 + trim_t * 0.5, sat_w * 0.5 - trim_t * 0.5):
        box(f"ArchiveSat_TrimX_{sx_t:+.3f}", (sat_x + sx_t, sat_y, sat_h - 0.003), (trim_t, sat_l + 0.004, 0.012), bronze, 0.002, col=furn)
    for sy_t in (-sat_l * 0.5 + trim_t * 0.5, sat_l * 0.5 - trim_t * 0.5):
        box(f"ArchiveSat_TrimY_{sy_t:+.3f}", (sat_x, sat_y + sy_t, sat_h - 0.003), (sat_w + 0.004, trim_t, 0.012), bronze, 0.002, col=furn)

    # 台面陈列：复用 Work 方案 A 材质小样块、过程草图与三张缩小版纸质档案卡
    sage_block = make_pbr("GardenSatSage", "849176", rough=0.82, noise_var=0.05)
    paper_base = make_pbr("GardenSatPaper", "F2F0EB", rough=0.90, noise_var=0.03)
    m_arc_actape = make_img_mat("Mat_SatArcActape", ROOMS_V24 / "work-archive-actape.png", rough=0.86)
    m_arc_snug = make_img_mat("Mat_SatArcSnug", ROOMS_V24 / "work-archive-snug.png", rough=0.86)
    m_arc_wf = make_img_mat("Mat_SatArcWorkflow", ROOMS_V24 / "work-archive-workflow.png", rough=0.86)
    m_sat_spread = make_img_mat("Mat_SatSpread", LAB_ART / "sketchbook-spread.jpg", rough=0.88)

    def add_flat_sheet(name, cx, cy, z_top, sx, sy, yaw_z, mat_sheet):
        """在卫星桌台面创建面向 +Z、朝西侧主步道自然易读的水平过程纸页（不带 Exhibit__ 前缀）。"""
        box(f"{name}_Pad", (cx, cy, z_top - 0.004), (sx + 0.010, sy + 0.010, 0.007), paper_base, 0.001, (0.0, 0.0, yaw_z), furn)
        bm = bmesh.new()
        uv_l = bm.loops.layers.uv.new("UVMap")
        hx, hy = sx * 0.5, sy * 0.5
        # 从西侧主步道 (+X 方向低头看桌面) 阅读严格正向：
        # 左手为 +Y (u=0)、右手为 -Y (u=1)、下方靠近观察者为 -X (v=0)、上方远离观察者为 +X (v=1)，右手定则法线朝 +Z！
        vs = [
            bm.verts.new((-hx,  hy, 0.0)),
            bm.verts.new((-hx, -hy, 0.0)),
            bm.verts.new(( hx, -hy, 0.0)),
            bm.verts.new(( hx,  hy, 0.0)),
        ]
        f = bm.faces.new(vs)
        for loop, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            loop[uv_l].uv = uv
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(name, me)
        o.location = (cx, cy, z_top)
        o.rotation_euler = Euler((0.0, 0.0, yaw_z), "XYZ")
        sc.collection.objects.link(o)
        o.data.materials.append(mat_sheet)
        direct.append(o)
        return o

    # 1) 南侧三张缩小版纸质过程卡（Actape / Snug / AI Workflow，错落排布如建筑工作室桌面）
    add_flat_sheet("SatArchiveSheet_Actape",   sat_x - 0.04, sat_y - 0.56, sat_h + 0.008, 0.28, 0.21,  0.05, m_arc_actape)
    add_flat_sheet("SatArchiveSheet_Snug",     sat_x + 0.05, sat_y - 0.30, sat_h + 0.010, 0.26, 0.20, -0.07, m_arc_snug)
    add_flat_sheet("SatArchiveSheet_Workflow", sat_x - 0.03, sat_y - 0.04, sat_h + 0.008, 0.27, 0.20,  0.04, m_arc_wf)
    # 2) 中北段摊开手稿本（复刻 Work 中央摊开过程手稿）
    add_flat_sheet("SatProcessSketchbook",     sat_x + 0.01, sat_y + 0.32, sat_h + 0.012, 0.34, 0.42, -0.04, m_sat_spread)
    # 3) 北端微缩建筑材质小样组（暖石 / 陶土 / 植物灰绿 / 古铜圆柱 + 古铜细托盘框）
    box("SatSampleTray",       (sat_x,        sat_y + 0.70, sat_h + 0.005), (0.42, 0.26, 0.008), bronze, 0.002, col=furn)
    box("SatSampleBlockStone", (sat_x - 0.09, sat_y + 0.67, sat_h + 0.058), (0.12, 0.11, 0.096), stone_paver, 0.005, (0, 0, 0.16), furn)
    box("SatSampleBlockTerra", (sat_x + 0.08, sat_y + 0.65, sat_h + 0.042), (0.10, 0.10, 0.068), terra, 0.004, (0, 0, -0.20), furn)
    box("SatSampleBlockSage",  (sat_x - 0.02, sat_y + 0.77, sat_h + 0.032), (0.13, 0.08, 0.048), sage_block, 0.004, (0, 0, 0.06), furn)
    add_cyl("SatSampleBronzeCyl", (sat_x + 0.11, sat_y + 0.76, sat_h + 0.062), 0.042, 0.108, bronze, verts=22, col=furn)
    lathed_pot("SatMiniTerraCup", (sat_x + 0.16, sat_y - 0.74, sat_h), 0.052, 0.115, terra, furn)

    # === 6. 统一柔和午后地中海自然光（与 corridor 主太阳方向 100% 一致 + 水面/石地柔和反弹天光） ===
    sun = bpy.data.lights.new("GardenSun", type="SUN")
    sun.energy = 6.8
    sun.color = (1.0, 0.89, 0.72)
    sun.angle = math.radians(1.6)
    so = bpy.data.objects.new("GardenSun", sun)
    so.rotation_euler = Vector((-0.86, -0.34, -0.42)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)

    # 柔和暖白地面/水面环境漫反射补光（照亮朝南的北端暖石展墙与 Actape 主海报，还原 H03 通透温暖明度）
    al = bpy.data.lights.new("GardenWarmBounce", type="AREA")
    al.shape = "RECTANGLE"
    al.size = 2.4
    al.size_y = 2.2
    al.energy = 42.0
    al.color = (1.0, 0.96, 0.90)
    ao = bpy.data.objects.new("GardenWarmBounce", al)
    ao.location = Vector((3.45, 16.9, 1.85))
    ao.rotation_euler = (Vector((3.35, 18.96, 1.45)) - ao.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(ao)

    # 保存 Garden 2.7 母版 .blend（保留 2.4 / 2.5 历史母版零覆盖！）
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "courtyard-v27-master.blend"))

    # === 7. 借入 2.7 长廊与干式庭院真实语境，按固定验收机位渲染 4 组 Cycles 对照图 ===
    ctx_objs = append_corridor_context()

    def render_qa_cam(cam_name, cfg, out_filename):
        cd = bpy.data.cameras.new(cam_name)
        cd.sensor_fit = "VERTICAL"
        cd.sensor_height = 24.0
        cd.lens = 24.0 / (2.0 * math.tan(math.radians(cfg["fov"]) * 0.5))
        co = bpy.data.objects.new(cam_name, cd)
        sc.collection.objects.link(co)
        cp, ct = cfg["position"], cfg["target"]
        co.location = Vector((cp[0], -cp[2], cp[1]))
        co.rotation_euler = (Vector((ct[0], -ct[2], ct[1])) - co.location).to_track_quat("-Z", "Y").to_euler()
        sc.camera = co
        sc.render.resolution_x = 1280
        sc.render.resolution_y = 720
        sc.render.filepath = str(OUT / out_filename)
        t0 = time.monotonic()
        bpy.ops.render.render(write_still=True)
        print(f"GARDEN_OFFLINE_{cam_name}_OK: {round(time.monotonic() - t0, 1)}s -> {out_filename}", flush=True)

    cam_cfg = {"position": [5.30, 1.56, -15.10], "target": [5.55, 1.42, -18.45], "fov": 58}
    cam_south = {"position": [5.38, 1.56, -17.30], "target": [6.15, 1.40, -13.65], "fov": 56}
    cam_oblique = {"position": [10.45, 5.85, -9.95], "target": [5.55, 0.72, -16.85], "fov": 52}
    cam_archive = {"position": [5.88, 1.48, -18.95], "target": [7.65, 0.88, -19.85], "fov": 48}
    render_qa_cam("H03_MAIN", cam_cfg, "courtyard-v27-offline-H03-main.png")
    render_qa_cam("H03_SOUTH", cam_south, "courtyard-v27-offline-H03-south.png")
    render_qa_cam("OBLIQUE", cam_oblique, "courtyard-v27-offline-oblique.png")
    render_qa_cam("ARCHIVE_CLOSEUP", cam_archive, "courtyard-v27-offline-archive.png")

    # === 8. 烘焙 Garden architecture & furniture（保留语境物体投射真实树影与拱廊间接光！） ===
    def prep(objs, gname):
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
        m.name = f"courtyard_{gname}"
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

    def bake_one(merged, gname, res=2048):
        if merged is None:
            return None
        ts = time.monotonic()
        bpy.ops.object.select_all(action="DESELECT")
        merged.select_set(True)
        bpy.context.view_layer.objects.active = merged
        img = bpy.data.images.new(f"garden_b_{gname}", res, res, alpha=False, float_buffer=True)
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
        png_p = OUT / f"{gname}.png"
        jpg_p = OUT / f"{gname}.jpg"
        sc.render.image_settings.file_format = "PNG"
        sc.render.image_settings.color_mode = "RGB"
        sc.render.image_settings.color_depth = "8"
        img.save_render(str(png_p), scene=sc)
        im_p = Image.open(png_p).convert("RGB")
        luma = float(np.asarray(im_p, dtype=np.float32).mean())
        im_p.save(jpg_p, quality=93, optimize=True)
        png_p.unlink(missing_ok=True)
        for mat, n in tmp:
            mat.node_tree.nodes.remove(n)
        for u in list(merged.data.uv_layers):
            if u.name != "BAKE_UV":
                merged.data.uv_layers.remove(u)
        merged.data.uv_layers.active = merged.data.uv_layers["BAKE_UV"]
        merged.data.materials.clear()
        glb_p = OUT / f"{gname}.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(glb_p), export_format="GLB", use_selection=True,
            export_animations=False, export_materials="NONE", export_texcoords=True, export_normals=True,
        )
        print(f"GARDEN_BAKED {gname} ({res}px, luma={luma:.1f}) in {round(time.monotonic() - ts, 1)}s", flush=True)
        return {"file": glb_p.name, "texture": jpg_p.name, "bytes": glb_p.stat().st_size}

    # 先导出 direct.glb（9 件清晰原创海报展品 + 角落边缘橄榄/薰衣草，全部保留真实独立对象名供 Three.js 绑定交互！）
    bpy.ops.object.select_all(action="DESELECT")
    for o in direct:
        if o.name in bpy.data.objects:
            o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / "direct.glb"), export_format="GLB", use_selection=True,
        export_animations=False, export_materials="EXPORT", export_texcoords=True, export_normals=True,
    )
    print(f"GARDEN_DIRECT_OK: {(OUT / 'direct.glb').stat().st_size // 1024}KB", flush=True)

    sc.cycles.samples = 52
    groups = {}
    for gname, glist, res in [("architecture", arch, 2048), ("furniture", furn, 2048)]:
        info = bake_one(prep(glist, gname), gname, res)
        if info:
            groups[gname] = info

    manifest = {
        "room": "courtyard",
        "groups": groups,
        "direct": "direct.glb",
        "camera": cam_cfg,
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("GARDEN_V24_COMPLETE", flush=True)


if __name__ == "__main__":
    build_v24_garden()
