"""Blender 5.2 Cycles OptiX 精雕建模与高质量物理光追烘焙：Lab · 现代主义设计工作室 (03 · The Living Studio)。"""
from pathlib import Path
import math
import random
import time
import json
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEX = ROOT / "assets" / "textures"
FOLIAGE = ROOT / "assets" / "foliage"
LAB_ART = ROOT / "assets" / "lab-art"
ROOMS_V24 = ROOT / "assets" / "rooms-v24"
SKY_IMG = ROOT / "assets" / "sky" / "mediterranean-sky-dome.jpg"
SNUG_IMG = ROOT / "assets" / "snug-phone-running.png"
OUT = ROOT / "scenes" / "lab"
OUT.mkdir(parents=True, exist_ok=True)


def srgb_to_linear(hex_str: str):
    vals = []
    for i in (0, 2, 4):
        c = int(hex_str[i:i + 2], 16) / 255.0
        vals.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(vals)


def reset_scene():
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
            print("LAB_GPU_OPTIX_ENABLED", flush=True)
    except Exception as e:
        print("LAB_GPU_FALLBACK:", e, flush=True)
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        sc.view_settings.view_transform = "Filmic"
        sc.view_settings.look = "Medium High Contrast"
    sc.view_settings.exposure = 0.24
    sc.view_settings.gamma = 1.0
    return sc


def make_pbr_mat(name, hex_col, rough=0.86, metal=0.0, pbr_folder=None, custom_tex=None,
                 scale=(1.2, 1.2, 1.2), bump_strength=0.22, tex_mix=0.52, noise_var=0.09, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    base_rgb = (*srgb_to_linear(hex_col), 1.0)
    pr.inputs["Base Color"].default_value = base_rgb
    pr.inputs["Roughness"].default_value = rough
    pr.inputs["Metallic"].default_value = metal
    if coat > 0 and "Coat Weight" in pr.inputs:
        pr.inputs["Coat Weight"].default_value = coat
        pr.inputs["Coat Roughness"].default_value = 0.18

    tc = ns.new("ShaderNodeTexCoord")
    mp = ns.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    ls.new(tc.outputs["Object"], mp.inputs["Vector"])

    noise = ns.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.6
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.62
    ls.new(tc.outputs["Object"], noise.inputs["Vector"])
    ramp = ns.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (1.0 - noise_var, 1.0 - noise_var * 0.9, 1.0 - noise_var * 0.75, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (1.0 + noise_var * 0.65, 1.0 + noise_var * 0.55, 1.0 + noise_var * 0.4, 1.0)
    ls.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    col_out = None
    if pbr_folder:
        folder = TEX / pbr_folder
        c_img = folder / f"{pbr_folder}_1K-JPG_Color.jpg"
        n_img = folder / f"{pbr_folder}_1K-JPG_NormalGL.jpg"
        r_img = folder / f"{pbr_folder}_1K-JPG_Roughness.jpg"
        if c_img.exists():
            t = ns.new("ShaderNodeTexImage")
            t.image = bpy.data.images.load(str(c_img), check_existing=True)
            t.projection = "BOX"
            t.projection_blend = 0.25
            ls.new(mp.outputs["Vector"], t.inputs["Vector"])
            mx = ns.new("ShaderNodeMix")
            mx.data_type = "RGBA"
            mx.blend_type = "MULTIPLY"
            mx.inputs["Factor"].default_value = tex_mix
            mx.inputs[6].default_value = base_rgb
            ls.new(t.outputs["Color"], mx.inputs[7])
            col_out = mx.outputs[2]
        if n_img.exists():
            tn = ns.new("ShaderNodeTexImage")
            tn.image = bpy.data.images.load(str(n_img), check_existing=True)
            tn.image.colorspace_settings.name = "Non-Color"
            tn.projection = "BOX"
            tn.projection_blend = 0.25
            ls.new(mp.outputs["Vector"], tn.inputs["Vector"])
            bmp = ns.new("ShaderNodeBump")
            bmp.inputs["Strength"].default_value = bump_strength
            bmp.inputs["Distance"].default_value = 0.012
            ls.new(tn.outputs["Color"], bmp.inputs["Height"])
            ls.new(bmp.outputs["Normal"], pr.inputs["Normal"])
        if r_img.exists():
            tr = ns.new("ShaderNodeTexImage")
            tr.image = bpy.data.images.load(str(r_img), check_existing=True)
            tr.image.colorspace_settings.name = "Non-Color"
            tr.projection = "BOX"
            tr.projection_blend = 0.25
            ls.new(mp.outputs["Vector"], tr.inputs["Vector"])
            mr = ns.new("ShaderNodeMapRange")
            mr.inputs["To Min"].default_value = max(0.12, rough - 0.14)
            mr.inputs["To Max"].default_value = min(0.98, rough + 0.08)
            ls.new(tr.outputs["Color"], mr.inputs["Value"])
            ls.new(mr.outputs["Result"], pr.inputs["Roughness"])
    elif custom_tex and Path(custom_tex).exists():
        t = ns.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(str(custom_tex), check_existing=True)
        t.projection = "BOX"
        t.projection_blend = 0.25
        ls.new(mp.outputs["Vector"], t.inputs["Vector"])
        mx = ns.new("ShaderNodeMix")
        mx.data_type = "RGBA"
        mx.blend_type = "MULTIPLY"
        mx.inputs["Factor"].default_value = tex_mix
        mx.inputs[6].default_value = base_rgb
        ls.new(t.outputs["Color"], mx.inputs[7])
        col_out = mx.outputs[2]

    mx2 = ns.new("ShaderNodeMix")
    mx2.data_type = "RGBA"
    mx2.blend_type = "MULTIPLY"
    mx2.inputs["Factor"].default_value = 0.85
    if col_out is not None:
        ls.new(col_out, mx2.inputs[6])
    else:
        mx2.inputs[6].default_value = base_rgb
    ls.new(ramp.outputs["Color"], mx2.inputs[7])
    ls.new(mx2.outputs[2], pr.inputs["Base Color"])
    return m


def make_image_mat(name, img_path, rough=0.88, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    pr.inputs["Roughness"].default_value = rough
    t = ns.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(str(img_path), check_existing=True)
    ls.new(t.outputs["Color"], pr.inputs["Base Color"])
    if emit > 0:
        ls.new(t.outputs["Color"], pr.inputs["Emission Color"])
        pr.inputs["Emission Strength"].default_value = emit
    return m


def make_alpha_mat(name, png_path, tint="FFFFFF", rough=0.68):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    pr.inputs["Roughness"].default_value = rough
    t = ns.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(str(png_path), check_existing=True)
    mx = ns.new("ShaderNodeMix")
    mx.data_type = "RGBA"
    mx.blend_type = "MULTIPLY"
    mx.inputs["Factor"].default_value = 1.0
    mx.inputs[7].default_value = (*srgb_to_linear(tint), 1.0)
    ls.new(t.outputs["Color"], mx.inputs[6])
    ls.new(mx.outputs[2], pr.inputs["Base Color"])
    ls.new(t.outputs["Alpha"], pr.inputs["Alpha"])
    return m


def make_emissive_mat(name, hex_col, strength=4.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    pr = m.node_tree.nodes.get("Principled BSDF")
    rgb = (*srgb_to_linear(hex_col), 1.0)
    pr.inputs["Base Color"].default_value = rgb
    pr.inputs["Emission Color"].default_value = rgb
    pr.inputs["Emission Strength"].default_value = strength
    return m


def add_box(name, loc, dims, mat, bevel=0.008, rot=(0, 0, 0), col=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler = Euler(rot, "XYZ")
    o.data.materials.append(mat)
    if bevel and min(dims) > 0.008:
        bv = o.modifiers.new("Bevel", "BEVEL")
        bv.width = min(bevel, min(dims) * 0.25)
        bv.segments = 2
        o.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    if col is not None:
        col.append(o)
    return o


def add_cyl(name, loc, rad, depth, mat, rot=(0, 0, 0), verts=24, col=None):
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


def add_tube(name, p0, p1, rad, mat, col=None):
    a, b = Vector(p0), Vector(p1)
    d = b - a
    if d.length < 1e-4:
        return None
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=rad, depth=d.length, location=(a + b) * 0.5)
    o = bpy.context.object
    o.name = name
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    if col is not None:
        col.append(o)
    return o


def add_uv_plane(name, loc, width, height, rot, mat, bend=0.0, col=None):
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    nx, ny = (4, 4) if abs(bend) > 1e-4 else (1, 1)
    grid = []
    for j in range(ny + 1):
        row = []
        v = j / ny
        for i in range(nx + 1):
            u = i / nx
            x = (u - 0.5) * width
            z = (v - 0.5) * height
            y = math.sin(u * math.pi) * bend * width - (v ** 1.5) * bend * height * 0.45
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for loop, uv in zip(f.loops, [
                (i / nx, j / ny), ((i + 1) / nx, j / ny),
                ((i + 1) / nx, (j + 1) / ny), (i / nx, (j + 1) / ny),
            ]):
                loop[uv_l].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    o.location = loc
    o.rotation_euler = Euler(rot, "XYZ")
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    if col is not None:
        col.append(o)
    return o


def add_curved_trunk(name, points, radii, mat, segs=10, col=None):
    """平滑连续的苍劲弯曲橄榄树干，彻底消除多段管拼接折角。"""
    bm = bmesh.new()
    rings = []
    rng = random.Random(hash(name) & 0xFFFF)
    for idx, (pt, rad) in enumerate(zip(points, radii)):
        p = Vector(pt)
        if idx == 0:
            t = (Vector(points[1]) - p).normalized()
        elif idx == len(points) - 1:
            t = (p - Vector(points[idx - 1])).normalized()
        else:
            t = (Vector(points[idx + 1]) - Vector(points[idx - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
        side = t.cross(up).normalized()
        bn = t.cross(side).normalized()
        ring = []
        for k in range(segs):
            a = k * math.tau / segs
            g = 1.0 + 0.12 * math.sin(a * 3.0 + idx) + rng.uniform(-0.04, 0.04)
            ring.append(bm.verts.new(p + (side * math.cos(a) + bn * math.sin(a)) * (rad * g)))
        rings.append(ring)
    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for k in range(segs):
            nk = (k + 1) % segs
            bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for po in me.polygons:
        po.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    if col is not None:
        col.append(o)
    return o


def add_screen_quad(name, center, width_y, height_z, tilt_back, mat, col=None):
    """直接按 +X 法线构造后仰 tilt_back 弧度的清晰屏幕面板（绝对零穿模、绝对正向 UV）。"""
    cx, cy, cz = center
    # 沿屏幕高度方向（从底到顶）向量：略向 -X 后仰
    up = Vector((-math.sin(tilt_back), 0.0, math.cos(tilt_back)))
    # 从 +X 看向屏幕时，左到右是 -Y 到 +Y
    right = Vector((0.0, 1.0, 0.0))
    hw, hh = width_y * 0.5, height_z * 0.5
    c = Vector((cx, cy, cz))
    v0 = c - right * hw - up * hh  # 左下
    v1 = c + right * hw - up * hh  # 右下
    v2 = c + right * hw + up * hh  # 右上
    v3 = c - right * hw + up * hh  # 左上
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new(v) for v in (v0, v1, v2, v3)]
    f = bm.faces.new(vs)
    for loop, uv in zip(f.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        loop[uv_l].uv = uv
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    if col is not None:
        col.append(o)
    return o


def add_bauhaus_leather_chair(origin, yaw, chrome_mat, leather_mat, col):
    """精雕效果图 1 左下角标志性的焦糖真皮镀铬钢管包豪斯扶手椅（含饱满圆润皮垫与折弯圆管）。"""
    pivot = Vector(origin)
    rm = Matrix.Rotation(yaw, 4, "Z")

    def wp(lx, ly, lz):
        return pivot + (rm @ Vector((lx, ly, lz)))

    # 镀铬圆管框架（左右 U 形扶手悬臂架 + 横杆）
    r = 0.015
    for sy in (-0.31, 0.31):
        # 地面滑轨、前立柱、扶手、后立柱
        pts = [
            (-0.30, sy, 0.02), (0.28, sy, 0.02), (0.28, sy, 0.62),
            (-0.28, sy, 0.62), (-0.28, sy, 0.02),
        ]
        for k in range(len(pts) - 1):
            add_tube(f"ChairChrome_{sy:.2f}_{k}", wp(*pts[k]), wp(*pts[k + 1]), r, chrome_mat, col)
            # 转角球帽消除折角缺口
            bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=r * 1.06, location=wp(*pts[k]))
            sp = bpy.context.object
            sp.data.materials.append(chrome_mat)
            col.append(sp)
        # 皮革包覆扶手垫
        add_box(f"ChairArmPad_{sy:.2f}", wp(0.02, sy, 0.642), (0.42, 0.055, 0.028), leather_mat, 0.012, (0, 0, yaw), col)

    # 横向镀铬支撑管
    for lx, lz in [(-0.26, 0.36), (0.24, 0.38), (-0.24, 0.80)]:
        add_tube(f"ChairBar_{lx:.2f}", wp(lx, -0.31, lz), wp(lx, 0.31, lz), r * 0.9, chrome_mat, col)

    # 饱满焦糖色做旧真皮坐垫（微微向后倾斜，大圆角柔润皮革褶皱感）
    add_box("ChairSeatCushion", wp(0.02, 0.0, 0.43), (0.58, 0.56, 0.125), leather_mat, 0.042, (0, -0.07, yaw), col)
    # 饱满焦糖色做旧真皮靠背垫
    add_box("ChairBackCushion", wp(-0.22, 0.0, 0.72), (0.125, 0.56, 0.52), leather_mat, 0.044, (0, -0.18, yaw), col)


def add_plywood_chair(origin, yaw, oak_mat, dark_mat, col):
    """精雕效果图 1 右侧的温润原木弯曲胶合板设计椅（Jean Prouvé / Eames 风格）。"""
    pivot = Vector(origin)
    rm = Matrix.Rotation(yaw, 4, "Z")

    def wp(lx, ly, lz):
        return pivot + (rm @ Vector((lx, ly, lz)))

    # 4 根优雅外撇实木细腿
    legs = [
        ((-0.20, -0.20, 0.0), (-0.16, -0.17, 0.44)),
        ((-0.20, 0.20, 0.0), (-0.16, 0.17, 0.44)),
        ((0.20, -0.20, 0.0), (0.16, -0.17, 0.44)),
        ((0.20, 0.20, 0.0), (0.16, 0.17, 0.44)),
    ]
    for i, (a, b) in enumerate(legs):
        add_tube(f"WoodChairLeg_{i}", wp(*a), wp(*b), 0.017, oak_mat, col)
    # 弯曲坐面
    add_box("WoodChairSeat", wp(0.0, 0.0, 0.455), (0.44, 0.44, 0.028), oak_mat, 0.012, (0, -0.04, yaw), col)
    # 靠背支撑木柱与圆润宽木靠背板
    for sy in (-0.14, 0.14):
        add_tube(f"WoodChairSpine_{sy:.2f}", wp(-0.17, sy, 0.44), wp(-0.23, sy, 0.78), 0.014, dark_mat, col)
    add_box("WoodChairBack", wp(-0.23, 0.0, 0.72), (0.026, 0.44, 0.27), oak_mat, 0.011, (0, -0.16, yaw), col)


def add_bauhaus_green_lamp(loc, green_enamel, brass_mat, glow_mat, col):
    """精雕效果图 1 桌面左侧标志性的墨绿色釉面半球台灯 + 温暖向下台灯光！"""
    x, y, z = loc
    add_cyl("LampBase", (x, y, z + 0.014), 0.095, 0.028, green_enamel, verts=28, col=col)
    add_cyl("LampStem", (x, y, z + 0.21), 0.012, 0.39, brass_mat, verts=16, col=col)
    # 经典圆润半球形墨绿釉面灯罩
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.205, location=(x, y, z + 0.37))
    shade = bpy.context.object
    shade.name = "LampDomeShade"
    # 切掉下半球形成优雅圆润罩口
    bm = bmesh.new()
    bm.from_mesh(shade.data)
    to_del = [v for v in bm.verts if v.co.z < -0.015]
    bmesh.ops.delete(bm, geom=to_del, context="VERTS")
    bm.to_mesh(shade.data)
    bm.free()
    shade.scale = (1.0, 1.0, 0.78)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for p in shade.data.polygons:
        p.use_smooth = True
    sol = shade.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.008
    shade.data.materials.append(green_enamel)
    col.append(shade)
    # 内部温暖光源球与真实 Cycles 下照聚光
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.042, location=(x, y, z + 0.385))
    bulb = bpy.context.object
    bulb.name = "LampBulb"
    bulb.data.materials.append(glow_mat)
    col.append(bulb)

    ld = bpy.data.lights.new("DeskLampLight", type="POINT")
    ld.energy = 38.0
    ld.color = (1.0, 0.84, 0.56)
    ld.shadow_soft_size = 0.08
    lo = bpy.data.objects.new("DeskLampLight", ld)
    lo.location = (x, y, z + 0.33)
    bpy.context.scene.collection.objects.link(lo)


def add_akari_lantern(loc, paper_glow, wood_mat, col):
    """精雕效果图 1 最右侧木柜上的标志性百褶球形和纸灯笼（Akari Lamp）！"""
    x, y, z = loc
    # 温润原木底座
    add_cyl("AkariBase", (x, y, z + 0.065), 0.078, 0.13, wood_mat, verts=20, col=col)
    # 纵向百褶球形纸灯笼主体
    bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=18, radius=0.20, location=(x, y, z + 0.285))
    orb = bpy.context.object
    orb.name = "AkariPaperOrb"
    me = orb.data
    for v in me.vertices:
        ang = math.atan2(v.co.y, v.co.x)
        rib = 1.0 + 0.045 * math.cos(ang * 18.0)
        v.co.x *= rib * 1.06
        v.co.y *= rib * 1.06
        v.co.z *= 0.86
    me.update()
    for p in me.polygons:
        p.use_smooth = True
    orb.data.materials.append(paper_glow)
    col.append(orb)

    ld = bpy.data.lights.new("AkariLight", type="POINT")
    ld.energy = 55.0
    ld.color = (1.0, 0.80, 0.50)
    ld.shadow_soft_size = 0.22
    lo = bpy.data.objects.new("AkariLight", ld)
    lo.location = (x, y, z + 0.30)
    bpy.context.scene.collection.objects.link(lo)


def add_monstera_plant(loc, pot_mat, stem_mat, leaf_mat, props_col, foliage_col):
    """精雕效果图 1 前景左侧招牌龟背竹大盆栽（自然弯曲茎 + 立体拱曲龟背竹大裂叶）。"""
    x, y, z = loc
    # 粗陶大花盆
    add_cyl("MonsteraPot", (x, y, z + 0.22), 0.21, 0.44, pot_mat, verts=24, col=props_col)
    add_cyl("MonsteraRim", (x, y, z + 0.43), 0.225, 0.04, pot_mat, verts=24, col=props_col)

    # 8 片高低错落、面向镜头优雅舒展的龟背竹大叶
    leaves_spec = [
        # (dx, dy, dz, width, pitch, roll, yaw)
        (0.28, 0.38, 0.92, 0.56, 0.42, 0.15, 0.85),
        (0.42, 0.15, 0.72, 0.52, 0.55, -0.18, 1.35),
        (0.18, 0.54, 1.24, 0.62, 0.32, 0.10, 0.55),
        (0.36, 0.32, 1.48, 0.58, 0.25, -0.12, 1.05),
        (-0.12, 0.48, 1.05, 0.50, 0.45, 0.22, 0.20),
        (0.05, -0.22, 0.88, 0.48, 0.50, -0.20, 2.35),
        (0.26, -0.05, 1.26, 0.54, 0.35, 0.08, 1.85),
        (-0.18, 0.18, 1.36, 0.52, 0.30, 0.18, -0.35),
    ]
    for i, (dx, dy, dz, w, pitch, roll, yaw) in enumerate(leaves_spec):
        base = Vector((x, y, z + 0.36))
        tip = Vector((x + dx, y + dy, z + dz))
        mid = base.lerp(tip, 0.55) + Vector((dx * 0.18, dy * 0.18, 0.14))
        add_tube(f"MonsteraStemA_{i}", base, mid, 0.011, stem_mat, props_col)
        add_tube(f"MonsteraStemB_{i}", mid, tip, 0.008, stem_mat, props_col)
        add_uv_plane(
            f"MonsteraLeaf_{i}",
            tip,
            w,
            w * 1.05,
            (pitch, roll, yaw),
            leaf_mat,
            bend=0.14,
            col=foliage_col,
        )


def build_lab():
    sc = reset_scene()

    # === 1. Lab 专属高质感绘画 PBR 材质库 ===
    wall_plaster = make_pbr_mat("LabPlaster", "EAE0CE", rough=0.92, pbr_folder="Plaster001", scale=(0.45, 0.45, 0.45), bump_strength=0.34, tex_mix=0.52, noise_var=0.12)
    ceiling_plaster = make_pbr_mat("LabCeiling", "EFE7D8", rough=0.94, pbr_folder="Plaster001", scale=(0.4, 0.4, 0.4), bump_strength=0.18, tex_mix=0.38, noise_var=0.07)
    floor_stones = [
        make_pbr_mat(f"LabFloor_{i}", hx, rough=0.46 + (i % 3) * 0.07, custom_tex=TEX / "travertine-warm.jpg",
                     scale=(0.8, 0.8, 0.8), tex_mix=0.55, noise_var=0.10)
        for i, hx in enumerate(["DDD0B6", "D2C2A3", "E4D8C1", "CBB999", "D8C8AA"])
    ]
    walnut_desk = make_pbr_mat("DeskWalnut", "9A663E", rough=0.38, pbr_folder="Wood094", scale=(0.65, 1.3, 0.65), bump_strength=0.22, tex_mix=0.62, noise_var=0.11, coat=0.18)
    walnut_shelf = make_pbr_mat("ShelfWalnut", "845534", rough=0.46, pbr_folder="Wood094", scale=(0.75, 0.75, 0.75), bump_strength=0.24, tex_mix=0.64, noise_var=0.11)
    oak_chair = make_pbr_mat("OakChair", "AB7847", rough=0.40, pbr_folder="Wood094", scale=(1.2, 1.2, 1.2), bump_strength=0.16, tex_mix=0.56, noise_var=0.08)
    beam_wood = make_pbr_mat("LabBeamWood", "4B2E1B", rough=0.52, pbr_folder="Wood094", scale=(0.6, 0.4, 0.6), bump_strength=0.22, tex_mix=0.68, noise_var=0.09)
    steel_black = make_pbr_mat("WindowSteel", "272C2A", rough=0.36, metal=0.68, noise_var=0.05)
    chrome_mat = make_pbr_mat("ChromeTube", "D8DDD9", rough=0.14, metal=0.96, noise_var=0.02)
    leather_cognac = make_pbr_mat("CognacLeather", "9C5226", rough=0.36, custom_tex=TEX / "cognac-leather.jpg", scale=(1.8, 1.8, 1.8), tex_mix=0.65, noise_var=0.12, coat=0.22)
    green_enamel = make_pbr_mat("GreenEnamel", "1D3C31", rough=0.22, metal=0.35, noise_var=0.04, coat=0.55)
    brass_mat = make_pbr_mat("LabBrass", "C29A58", rough=0.28, metal=0.90, noise_var=0.04)
    aluminum = make_pbr_mat("LaptopAlu", "B8BCB8", rough=0.26, metal=0.88, noise_var=0.02)
    terracotta = make_pbr_mat("LabTerraPot", "A65C3B", rough=0.86, pbr_folder="Plaster001", scale=(1.4, 1.4, 1.4), bump_strength=0.22, tex_mix=0.42, noise_var=0.10)
    ceramic_cream = make_pbr_mat("CeramicCream", "E6DCC8", rough=0.45, noise_var=0.06)
    ceramic_dark = make_pbr_mat("CeramicDark", "4A382E", rough=0.48, noise_var=0.06)
    linen_mat = make_pbr_mat("DeskLinen", "EBE2CE", rough=0.94, pbr_folder="Plaster001", scale=(3.0, 3.0, 3.0), bump_strength=0.10, tex_mix=0.30, noise_var=0.05)
    stem_green = make_pbr_mat("PlantStem", "46633B", rough=0.72, noise_var=0.08)
    bark_mat = make_pbr_mat("OutBark", "5E4C3A", rough=0.92, custom_tex=TEX / "bark-paint.jpg", scale=(1.2, 1.2, 0.8), tex_mix=0.75)

    glow_lamp = make_emissive_mat("LampBulbGlow", "FFF3D4", strength=10.0)
    akari_glow = make_emissive_mat("AkariPaperGlow", "FFE6BE", strength=4.2)

    book_palette = [
        make_pbr_mat(f"LabBook_{i}", hx, rough=0.84, noise_var=0.07)
        for i, hx in enumerate(["E5DAC2", "495A4F", "9E563B", "526072", "C9B28B", "373C3A", "B47C4A", "7D8B74", "D6C6A8"])
    ]
    tape_mat = make_pbr_mat("MaskingTape", "DECFA8", rough=0.88, noise_var=0.05)

    # 2.4 S3 Lab 真实三实验艺术画作与屏幕材质（原创矢量高精图版）
    sketch_main = make_image_mat("WorkflowSandboxBoard", ROOMS_V24 / "lab-board-workflow-sandbox.png", rough=0.88)
    sketch_detail = make_image_mat("LabProcessNotes", ROOMS_V24 / "lab-board-process-notes.png", rough=0.90)
    study_villa = make_image_mat("StudyVilla", LAB_ART / "study-villa.jpg", rough=0.86)
    study_hills = make_image_mat("StudyHills", LAB_ART / "study-hills.jpg", rough=0.86)
    study_mod = make_image_mat("StudyMod", LAB_ART / "study-modernist.jpg", rough=0.86)
    study_arch = make_image_mat("StudyArch", LAB_ART / "study-arch.jpg", rough=0.86)
    spread_mat = make_image_mat("SketchbookSpread", LAB_ART / "sketchbook-spread.jpg", rough=0.90)
    screen_actape = make_image_mat("SCREEN_GUIDED_READING", ROOMS_V24 / "lab-screen-guided-reading.png", rough=0.18, emit=1.05)
    screen_snug = make_image_mat("SCREEN_EXPRESSION_MIRROR", ROOMS_V24 / "lab-screen-expression-mirror.png", rough=0.18, emit=0.98)

    # 植物透明材质
    monstera_mat = make_alpha_mat("MonsteraMat", FOLIAGE / "monstera-leaf.png", "F4F6EA")
    olive_mat_a = make_alpha_mat("LabOutOliveA", FOLIAGE / "olive-branch.png", "F5F2E2")
    olive_mat_b = make_alpha_mat("LabOutOliveB", FOLIAGE / "olive-branch-b.png", "EDE8D4")
    ivy_mat = make_alpha_mat("ShelfIvyMat", FOLIAGE / "vine-flowers.png", "DCE6CC")

    arch_objs = []
    furn_objs = []
    roof_objs = []
    direct_objs = []   # 保留原始清晰度与交互（笔记本屏幕、Snug 屏幕、墙面高清画稿、透明植物）
    outside_only = []  # 仅参与窗外投影与窗景的树木（不挤占室内烘焙 UV，导出进 direct 供窗外透视！）

    # === 2. Lab 建筑外壳（X: -7.15 .. -2.35, Y: 1.08 .. 6.92, Z: 0 .. 3.60） ===
    # 地板：交错做旧暖洞石大板（反射斜阳窗格光影）
    rng = random.Random(314)
    for ix in range(5):
        for iy in range(7):
            fx = -6.70 + ix * 0.98
            fy = 1.48 + iy * 0.84
            add_box(
                f"LabTile_{ix}_{iy}",
                (fx, fy, -0.022 + rng.uniform(-0.001, 0.001)),
                (0.968, 0.828, 0.044),
                floor_stones[(ix * 2 + iy + rng.randrange(2)) % len(floor_stones)],
                0.004,
                col=arch_objs,
            )

    # 西墙（后墙 X = -7.18）：
    # - 左段 Y = 1.08 .. 3.42 为顶天大面黑框工业钢窗（窗台高 Z = 0.42, 窗顶 Z = 3.36）
    # - 右段 Y = 3.42 .. 6.92 为做旧手抹灰泥主墙（贴满建筑线稿、油画小稿 + 右端通顶深胡桃木书架）
    add_box("WestWall_Sill", (-7.18, 2.25, 0.21), (0.28, 2.38, 0.42), wall_plaster, 0.012, col=arch_objs)
    add_box("WestWall_Head", (-7.18, 2.25, 3.49), (0.28, 2.38, 0.26), wall_plaster, 0.010, col=arch_objs)
    add_box("WestWall_Solid", (-7.18, 5.17, 1.81), (0.28, 3.52, 3.62), wall_plaster, 0.012, col=arch_objs)
    # 窗台深石板
    add_box("WestWindowLedge", (-7.04, 2.25, 0.43), (0.34, 2.38, 0.055), floor_stones[0], 0.008, col=arch_objs)

    # 南墙（屏幕最左侧拐角墙 Y = 1.08）：同样开大片黑框工业格栅窗，彻底贯通左侧绿意与阳光！
    add_box("SouthWall_Sill", (-4.78, 1.08, 0.21), (4.84, 0.26, 0.42), wall_plaster, 0.012, col=arch_objs)
    add_box("SouthWall_Head", (-4.78, 1.08, 3.49), (4.84, 0.26, 0.26), wall_plaster, 0.010, col=arch_objs)
    add_box("SouthWall_EastPier", (-2.65, 1.08, 1.81), (0.62, 0.26, 3.62), wall_plaster, 0.012, col=arch_objs)
    add_box("SouthWindowLedge", (-4.92, 1.20, 0.43), (4.48, 0.30, 0.055), floor_stones[0], 0.008, col=arch_objs)

    # 北墙（屏幕右侧墙 Y = 6.92）：温暖灰泥墙（紧贴通顶胡桃木书架）
    add_box("NorthWall", (-4.75, 6.92, 1.81), (4.90, 0.24, 3.62), wall_plaster, 0.012, col=arch_objs)

    # 顶面灰泥天花 + 3 根深胡桃木大梁
    add_box("LabCeilingSlab", (-4.75, 4.00, 3.66), (5.10, 6.08, 0.14), ceiling_plaster, 0.0, col=roof_objs)
    for by in (2.30, 4.00, 5.70):
        add_box(f"LabRoofBeam_{by:.1f}", (-4.75, by, 3.47), (4.84, 0.22, 0.24), beam_wood, 0.012, col=roof_objs)

    # === 3. 标志性深铁灰黑框工业格栅落地钢窗（西窗 + 南拐角窗，投射绝美斜向窗格光影！） ===
    # 西窗格栅（X = -7.12, Y = 1.15 .. 3.42, Z = 0.44 .. 3.36）
    for wy in (1.17, 1.92, 2.67, 3.40):
        add_box(f"WestWinV_{wy:.2f}", (-7.12, wy, 1.90), (0.065, 0.048, 2.92), steel_black, 0.004, col=arch_objs)
    for wz in (0.46, 1.42, 2.38, 3.34):
        add_box(f"WestWinH_{wz:.2f}", (-7.12, 2.28, wz), (0.065, 2.28, 0.044), steel_black, 0.004, col=arch_objs)
    # 南拐角窗格栅（Y = 1.12, X = -7.08 .. -2.96, Z = 0.44 .. 3.36）
    for wx in (-7.06, -6.04, -5.02, -4.00, -2.98):
        add_box(f"SouthWinV_{wx:.2f}", (wx, 1.12, 1.90), (0.048, 0.065, 2.92), steel_black, 0.004, col=arch_objs)
    for wz in (0.46, 1.42, 2.38, 3.34):
        add_box(f"SouthWinH_{wz:.2f}", (-5.02, 1.12, wz), (4.12, 0.065, 0.044), steel_black, 0.004, col=arch_objs)

    # === 4. 中央厚重老胡桃木实木长工作台（严格对齐效果图 1 黄金比例！） ===
    # 中心位于 (-4.88, 3.92), 沿 Y 轴长 2.66m, 沿 X 轴宽 1.06m, 桌高 0.78m
    dx, dy, dz = -4.88, 3.92, 0.78
    # 桌面由 4 块厚实温润原木长板微缝拼接
    for k in range(4):
        px = dx - 0.39 + k * 0.26
        add_box(f"DeskPlank_{k}", (px, dy, dz), (0.254, 2.68, 0.068), walnut_desk, 0.009, col=furn_objs)
    # 桌面下方纵梁与深色钢木支架腿
    add_box("DeskApronA", (dx - 0.36, dy, dz - 0.065), (0.055, 2.30, 0.075), beam_wood, 0.006, col=furn_objs)
    add_box("DeskApronB", (dx + 0.36, dy, dz - 0.065), (0.055, 2.30, 0.075), beam_wood, 0.006, col=furn_objs)
    for sy in (-1.08, 1.08):
        # 左右两端厚重深木/黑钢框架桌腿
        add_box(f"DeskLegA_{sy:.1f}", (dx - 0.40, dy + sy, 0.37), (0.068, 0.068, 0.74), steel_black, 0.006, col=furn_objs)
        add_box(f"DeskLegB_{sy:.1f}", (dx + 0.40, dy + sy, 0.37), (0.068, 0.068, 0.74), steel_black, 0.006, col=furn_objs)
        add_box(f"DeskCross_{sy:.1f}", (dx, dy + sy, 0.14), (0.82, 0.048, 0.052), steel_black, 0.005, col=furn_objs)
    # 桌下左侧加一段实木抽屉/侧板增加稳重体量（呼应效果图 1 桌下左侧木墩）
    add_box("DeskPedestal", (dx - 0.04, dy - 0.72, 0.37), (0.72, 0.46, 0.72), walnut_shelf, 0.012, col=furn_objs)

    # === 5. 两把设计师经典座椅（严格对齐效果图 1 左右前景构图！） ===
    # 左侧前景：焦糖做旧真皮镀铬钢管包豪斯扶手椅（精准落入画面左下黄金三分点！）
    add_bauhaus_leather_chair((-4.08, 3.06, 0.0), yaw=2.55, chrome_mat=chrome_mat, leather_mat=leather_cognac, col=furn_objs)
    # 右侧前景：温润原木弯曲胶合板设计椅（精准落入画面右下呼应！）
    add_plywood_chair((-4.12, 4.98, 0.0), yaw=3.72, oak_mat=oak_chair, dark_mat=steel_black, col=furn_objs)

    # === 6. 桌面艺术静物与真实可交互作品装置 ===
    top_z = dz + 0.034  # 0.814m 桌面标高
    # 6.1 标志性墨绿半球金属台灯（桌面中偏左，投出温暖桌面光晕）
    add_bauhaus_green_lamp((-5.08, 3.44, top_z), green_enamel, brass_mat, glow_lamp, furn_objs)

    # 6.2 左侧叠放深色精装书 + 陶瓷笔筒与彩色画笔
    bz = top_z
    for k, (bw, bd, bh, rot, bi) in enumerate([
        (0.28, 0.36, 0.038, 0.04, 0), (0.26, 0.34, 0.036, -0.05, 5), (0.24, 0.31, 0.032, 0.03, 1)
    ]):
        add_box(f"DeskBookLeft_{k}", (-4.82, 2.92, bz + bh * 0.5), (bw, bd, bh), book_palette[bi], 0.003, (0, 0, rot), furn_objs)
        bz += bh
    # 两个陶瓷笔筒 + 一簇铅笔/画笔
    for idx_c, (cx, cy, cm) in enumerate([(-4.72, 3.24, ceramic_cream), (-4.78, 3.38, ceramic_dark)]):
        add_cyl(f"PenCup_{idx_c}", (cx, cy, top_z + 0.058), 0.042, 0.116, cm, verts=20, col=furn_objs)
        for p_i in range(6):
            ang = p_i * 1.05 + idx_c
            p0 = (cx + math.cos(ang) * 0.012, cy + math.sin(ang) * 0.012, top_z + 0.02)
            p1 = (cx + math.cos(ang) * 0.046, cy + math.sin(ang) * 0.046, top_z + 0.19 + (p_i % 3) * 0.022)
            add_tube(f"Pencil_{idx_c}_{p_i}", p0, p1, 0.0042, book_palette[(p_i + idx_c * 3) % len(book_palette)], furn_objs)

    # 6.3 桌面正中：打开的纤薄现代笔记本电脑（点击触发 Actape 真实作品！100% 物理零穿模）
    lx, ly = -5.12, 3.92
    add_box("LaptopBase", (lx, ly, top_z + 0.007), (0.25, 0.36, 0.013), aluminum, 0.003, (0, 0, 0.0), furn_objs)
    add_box("LaptopKeyboard", (lx + 0.01, ly, top_z + 0.014), (0.13, 0.30, 0.003), steel_black, 0.001, (0, 0, 0.0), furn_objs)
    # 屏幕背板后仰 0.20 rad（顶部偏向 -X，法线朝 +X 略仰）
    lid_tilt = 0.20
    lid_cx = lx - 0.125 - 0.115 * math.sin(lid_tilt)
    lid_cz = top_z + 0.013 + 0.115 * math.cos(lid_tilt)
    # Blender 绕 Y 轴 -lid_tilt 让 +Z 向量偏向 -X，法线 +X 略朝上
    add_box("LaptopLid", (lid_cx, ly, lid_cz), (0.009, 0.362, 0.234), aluminum, 0.002, (0.0, -lid_tilt, 0.0), furn_objs)
    # 屏幕显示面沿法线 (+cos, 0, +sin) 精准浮在铝盖前方 0.007m，绝对零穿模！（2.4 直绑 guided-reading）
    add_screen_quad(
        "SCREEN__guided-reading",
        (lid_cx + math.cos(lid_tilt) * 0.007, ly, lid_cz + math.sin(lid_tilt) * 0.007),
        0.342,
        0.214,
        lid_tilt,
        screen_actape,
        col=direct_objs,
    )

    # 6.4 桌面右侧立式木座移动原型机（2.4 直绑 expression-mirror！100% 物理零穿模）
    sx, sy = -5.12, 4.44
    add_box("SnugStand", (sx, sy, top_z + 0.014), (0.095, 0.115, 0.028), walnut_shelf, 0.006, (0, 0, 0.0), furn_objs)
    snug_tilt = 0.15
    s_cx = sx - 0.015 * math.sin(snug_tilt)
    s_cz = top_z + 0.132
    add_box("SnugPhoneBody", (s_cx, sy, s_cz), (0.014, 0.106, 0.214), steel_black, 0.004, (0.0, -snug_tilt, 0.0), furn_objs)
    add_screen_quad(
        "SCREEN__expression-mirror",
        (s_cx + math.cos(snug_tilt) * 0.009, sy, s_cz + math.sin(snug_tilt) * 0.009),
        0.094,
        0.196,
        snug_tilt,
        screen_snug,
        col=direct_objs,
    )

    # 6.5 桌面中前部：温暖亚麻桌布 + 两本摊开的建筑速写本（呼应效果图 1 桌面摊开的画册与图纸！）
    add_box("DeskCloth", (-4.68, 3.88, top_z + 0.003), (0.48, 0.92, 0.005), linen_mat, 0.002, (0, 0, 0.02), furn_objs)
    # 摊开速写本 A（微拱立体双页）
    add_uv_plane("OpenSketchbookA", (-4.66, 3.74, top_z + 0.018), 0.42, 0.29, (-math.pi * 0.5, 0.0, 1.48), spread_mat, bend=0.05, col=direct_objs)
    # 摊开速写本 B
    add_uv_plane("OpenSketchbookB", (-4.64, 4.26, top_z + 0.018), 0.40, 0.28, (-math.pi * 0.5, 0.0, 1.66), spread_mat, bend=0.05, col=direct_objs)

    # 6.6 桌面右侧错落叠放的彩色设计画册
    bz2 = top_z
    for k, (bw, bd, bh, rot, bi) in enumerate([
        (0.32, 0.38, 0.036, -0.04, 3), (0.30, 0.36, 0.034, 0.05, 2),
        (0.28, 0.34, 0.032, -0.02, 0), (0.25, 0.31, 0.028, 0.07, 6)
    ]):
        add_box(f"DeskBookRight_{k}", (-4.84, 4.88, bz2 + bh * 0.5), (bw, bd, bh), book_palette[bi], 0.003, (0, 0, rot), furn_objs)
        bz2 += bh

    # === 7. 后墙建筑图纸与油画小稿群 + 墙下矮木边柜（严格对齐效果图 1 后墙灵魂！） ===
    # 矮木边柜/长凳（贴西墙 X = -6.78, Y = 3.55 .. 5.65）
    add_box("BackCredenzaTop", (-6.82, 4.62, 0.78), (0.44, 2.05, 0.048), walnut_shelf, 0.008, col=furn_objs)
    for sy in (3.72, 4.62, 5.52):
        add_box(f"BackCredenzaLeg_{sy:.1f}", (-6.82, sy, 0.38), (0.36, 0.055, 0.76), walnut_shelf, 0.006, col=furn_objs)
    add_box("BackCredenzaShelf", (-6.82, 4.62, 0.26), (0.36, 1.85, 0.036), walnut_shelf, 0.006, col=furn_objs)
    # 边柜上放 1 排立书 + 2 幅倚墙立放的小油画板
    for k in range(9):
        bh = 0.24 + (k % 4) * 0.032
        add_box(f"CredenzaBook_{k}", (-6.80, 5.10 + k * 0.046, 0.804 + bh * 0.5), (0.20, 0.038, bh), book_palette[k % len(book_palette)], 0.003, col=furn_objs)
    add_uv_plane("CredenzaLeanArtA", (-6.88, 4.72, 1.08), 0.34, 0.44, (0.0, 0.14, math.pi * 0.5), study_arch, col=direct_objs)
    add_uv_plane("CredenzaLeanArtB", (-6.84, 4.28, 1.00), 0.28, 0.34, (0.0, 0.12, math.pi * 0.5 - 0.06), study_mod, col=direct_objs)

    # 后墙错落张贴的 2.4 人机边界沙盒主图版（可点击直达 workflow-sandbox！）与实验法则手稿 + 氛围小稿
    wall_x = -7.022
    pinned = [
        ("Exhibit__workflow-sandbox", 4.56, 2.18, 1.06, 0.78, sketch_main),
        ("WallArchDetail", 3.74, 2.42, 0.48, 0.60, sketch_detail),
        ("WallStudyMod", 3.74, 1.78, 0.42, 0.46, study_mod),
        ("WallStudyVilla", 5.34, 2.38, 0.42, 0.34, study_villa),
        ("WallStudyHills", 5.34, 1.92, 0.42, 0.34, study_hills),
    ]
    for nm, py, pz, pw, ph, pmat in pinned:
        add_uv_plane(nm, (wall_x, py, pz), pw, ph, (0.0, 0.0, math.pi * 0.5), pmat, col=direct_objs)
        # 顶部哑光古铜夹/美纹纸胶带点缀
        clip_m = brass_mat if nm.startswith("Exhibit__") else tape_mat
        if nm.startswith("Exhibit__"):
            add_box(f"ClipL_{nm}", (wall_x + 0.008, py - pw * 0.32, pz + ph * 0.50), (0.018, 0.048, 0.032), clip_m, 0.003, col=furn_objs)
            add_box(f"ClipR_{nm}", (wall_x + 0.008, py + pw * 0.32, pz + ph * 0.50), (0.018, 0.048, 0.032), clip_m, 0.003, col=furn_objs)
        else:
            add_box(f"Tape_{nm}", (wall_x + 0.004, py, pz + ph * 0.49), (0.003, 0.075, 0.022), clip_m, 0.0, col=furn_objs)

    # === 8. 右侧通顶深胡桃木书架柜 + 精装书墙 + 垂挂常春藤 + 百褶纸灯笼（严格对齐效果图 1 最右侧！） ===
    # 贴西墙最右端（X = -6.78, Y = 5.72 .. 6.80）和北墙右侧延伸（Y = 6.56, X = -6.45 .. -4.25）
    # —— 注意：从入口看过去，西墙右端 (Y = 5.72..6.80) 正好落在画面右侧黄金位置，完全复刻效果图 1 右侧书架与纸灯笼构图！
    sx0 = -6.76
    sy_center = 6.26
    sw = 1.12  # 沿 Y 宽
    sd = 0.52  # 沿 X 深
    # 底部实木柜体（高 0.92m，带双开实木木门与细拉手）
    add_box("ShelfCabinetBody", (sx0, sy_center, 0.46), (sd, sw, 0.92), walnut_shelf, 0.010, col=furn_objs)
    for dy_d in (-0.26, 0.26):
        add_box(f"ShelfDoor_{dy_d:.2f}", (sx0 + sd * 0.51, sy_center + dy_d, 0.48), (0.026, 0.48, 0.78), walnut_desk, 0.006, col=furn_objs)
        add_box(f"ShelfKnob_{dy_d:.2f}", (sx0 + sd * 0.55, sy_center + dy_d * 0.25, 0.72), (0.022, 0.022, 0.075), brass_mat, 0.004, col=furn_objs)
    # 柜顶加厚台面（放置书籍与百褶纸灯笼！）
    add_box("ShelfCounter", (sx0 + 0.02, sy_center, 0.94), (sd + 0.06, sw + 0.04, 0.045), walnut_desk, 0.008, col=furn_objs)
    # 书架左右侧板与背板（通顶到 3.42m）
    add_box("ShelfBack", (sx0 - sd * 0.48, sy_center, 2.18), (0.03, sw, 2.50), walnut_shelf, 0.0, col=furn_objs)
    for dy_s in (-sw * 0.48, sw * 0.48):
        add_box(f"ShelfSide_{dy_s:.2f}", (sx0, sy_center + dy_s, 2.18), (sd, 0.042, 2.50), walnut_shelf, 0.006, col=furn_objs)
    # 4 层开放书架隔板（每层错落塞满 16 本色彩克制精装艺术书）
    shelf_zs = [1.56, 2.08, 2.60, 3.10]
    for s_idx, sz in enumerate(shelf_zs):
        add_box(f"ShelfBoard_{s_idx}", (sx0, sy_center, sz), (sd - 0.02, sw - 0.04, 0.036), walnut_shelf, 0.006, col=furn_objs)
        if s_idx < 3:
            cur_y = sy_center - sw * 0.43
            b_idx = 0
            while cur_y < sy_center + sw * 0.41:
                bt = rng.uniform(0.028, 0.056)
                bh = rng.uniform(0.24, 0.37)
                bd = rng.uniform(0.20, 0.27)
                if cur_y + bt > sy_center + sw * 0.43:
                    break
                mat_b = book_palette[(s_idx * 5 + b_idx + rng.randrange(3)) % len(book_palette)]
                add_box(f"ShelfBook_{s_idx}_{b_idx}", (sx0 + 0.04, cur_y + bt * 0.5, sz + 0.018 + bh * 0.5),
                        (bd, bt - 0.003, bh), mat_b, 0.003, col=furn_objs)
                cur_y += bt + rng.uniform(0.002, 0.012)
                b_idx += 1

    # 柜台面上（Z = 0.962）左侧平叠两摞艺术书 + 右侧放标志性发光百褶和纸灯笼（Akari Lamp）！
    for k in range(3):
        add_box(f"CounterBook_{k}", (sx0 + 0.06, sy_center - 0.26, 0.98 + k * 0.032), (0.24, 0.30, 0.030), book_palette[k], 0.003, (0, 0, k * 0.05), furn_objs)
    add_akari_lantern((sx0 + 0.08, sy_center + 0.24, 0.962), akari_glow, oak_chair, furn_objs)

    # 书架左上角垂挂青翠常春藤（呼应效果图 1 书架边缘垂落绿植！）
    add_uv_plane("ShelfIvyA", (sx0 + 0.24, sy_center - 0.52, 2.24), 0.54, 1.25, (0.0, 0.0, math.pi * 0.55), ivy_mat, bend=0.10, col=direct_objs)
    add_uv_plane("ShelfIvyB", (sx0 + 0.16, sy_center - 0.48, 2.48), 0.46, 0.92, (0.0, 0.0, math.pi * 0.30), ivy_mat, bend=0.10, col=direct_objs)

    # 北墙延续木柜（面向南侧，确保用户自由环视右侧墙面时同样丰满精致，绝不留白墙！）
    add_box("NorthCredenza", (-5.20, 6.62, 0.46), (2.20, 0.46, 0.92), walnut_shelf, 0.010, col=furn_objs)
    add_box("NorthCredenzaTop", (-5.20, 6.60, 0.94), (2.26, 0.52, 0.045), walnut_desk, 0.008, col=furn_objs)
    add_uv_plane("NorthWallArtA", (-5.50, 6.77, 1.98), 0.88, 0.68, (0.0, 0.0, math.pi), study_villa, col=direct_objs)
    add_uv_plane("NorthWallArtB", (-4.42, 6.77, 1.98), 0.64, 0.78, (0.0, 0.0, math.pi), study_arch, col=direct_objs)

    # === 9. 前景左侧标志性大盆龟背竹（精准探入进入视角的左边缘前景！） ===
    add_monstera_plant((-3.46, 2.02, 0.0), terracotta, stem_green, monstera_mat, furn_objs, direct_objs)

    # === 10. 窗外真实 3D 地中海阳光庭院与橄榄树（绝不穿窗，枝叶丰满过滤金黄斜阳！） ===
    add_box("OutTerraceFloor", (-10.2, 1.4, -0.15), (6.4, 9.0, 0.20), floor_stones[2], 0.01, col=outside_only)
    add_box("OutGardenWall", (-13.2, 1.6, 0.65), (0.35, 9.0, 1.5), wall_plaster, 0.02, col=outside_only)
    # 窗外苍劲平滑弯曲橄榄树（全部严格位于西窗外 X <= -9.1，绝不窜入相邻周期的 About 房间！）
    for idx_t, (tx, ty, tz) in enumerate([(-9.4, 2.55, -0.1), (-9.6, 1.25, -0.1), (-9.2, 3.65, -0.1)]):
        pts = [
            (tx, ty, tz),
            (tx - 0.12, ty + 0.10, tz + 0.75),
            (tx - 0.05, ty + 0.18, tz + 1.55),
            (tx + 0.08, ty + 0.06, tz + 2.30),
            (tx - 0.08, ty + 0.22, tz + 3.05),
        ]
        add_curved_trunk(f"OutTrunk_{idx_t}", pts, [0.18, 0.14, 0.11, 0.08, 0.04], bark_mat, segs=12, col=outside_only)
        for k in range(14):
            ang = k * 2.1 + idx_t
            rad = rng.uniform(0.45, 1.15)
            pos = (
                min(-7.95, tx + math.cos(ang) * rad),
                max(0.85, min(4.8, ty + math.sin(ang) * rad)),
                tz + rng.uniform(1.4, 3.6),
            )
            sz = rng.uniform(1.30, 1.85)
            add_uv_plane(
                f"OutOlive_{idx_t}_{k}",
                pos,
                sz,
                sz,
                (rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), ang),
                olive_mat_a if k % 2 == 0 else olive_mat_b,
                bend=0.18,
                col=direct_objs,
            )

    # === 11. 黄金时刻斜阳照射系统（从西南窗外强烈斜射入室，复刻效果图 1 震撼的斜向窗格金光！） ===
    sun_data = bpy.data.lights.new("LabGoldenSun", type="SUN")
    sun_data.energy = 11.8
    sun_data.color = (1.0, 0.86, 0.64)
    sun_data.angle = math.radians(1.1)
    sun_obj = bpy.data.objects.new("LabGoldenSun", sun_data)
    # 让强烈金光穿过西窗与南拐角窗斜切过整面后墙图纸、实木长桌、焦糖真皮椅与洞石地板！
    sun_dir = Vector((0.62, 0.64, -0.45)).normalized()
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(sun_obj)

    # 窗外柔和天光面光补光（让室内阴影通透微冷、不死黑，还原地中海通透感！）
    for nm, loc, rot, sx, sy, en in [
        ("WestWinFill", (-7.45, 2.28, 1.95), (0.0, math.pi * 0.5, 0.0), 2.6, 2.2, 210.0),
        ("SouthWinFill", (-5.00, 0.85, 1.95), (-math.pi * 0.5, 0.0, 0.0), 3.8, 2.6, 200.0),
    ]:
        al = bpy.data.lights.new(nm, type="AREA")
        al.shape = "RECTANGLE"
        al.size = sx
        al.size_y = sy
        al.energy = en
        al.color = (0.88, 0.94, 1.0)
        ao = bpy.data.objects.new(nm, al)
        ao.location = loc
        ao.rotation_euler = Euler(rot, "XYZ")
        sc.collection.objects.link(ao)

    # 世界环境光（使用手绘天空画幕）
    world = bpy.data.worlds.new("LabWorld")
    sc.world = world
    world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    wn.clear()
    out_w = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.92
    env = wn.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(SKY_IMG), check_existing=True)
    wl.new(env.outputs["Color"], bg.inputs["Color"])
    wl.new(bg.outputs["Background"], out_w.inputs["Surface"])

    # 保存 Lab 2.4 母版 .blend
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "lab-v24-master.blend"))

    # === 12. 离线渲染同机位 Cycles 预览图（sensor_fit='VERTICAL' 与 WebGL 100% 同步 FOV！） ===
    lab_cam_cfg = {"position": [-2.62, 1.44, -3.72], "target": [-6.35, 1.24, -4.18], "fov": 56}
    cam_d = bpy.data.cameras.new("LabCam")
    cam_d.sensor_fit = "VERTICAL"
    cam_d.sensor_height = 24.0
    cam_d.lens = 24.0 / (2.0 * math.tan(math.radians(lab_cam_cfg["fov"]) * 0.5))
    cam_o = bpy.data.objects.new("LabCam", cam_d)
    sc.collection.objects.link(cam_o)
    cp, ct = lab_cam_cfg["position"], lab_cam_cfg["target"]
    cam_o.location = Vector((cp[0], -cp[2], cp[1]))
    look_v = Vector((ct[0], -ct[2], ct[1])) - cam_o.location
    cam_o.rotation_euler = look_v.to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam_o
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 720
    sc.render.filepath = str(OUT / "lab-v24-offline.png")
    t0 = time.monotonic()
    bpy.ops.render.render(write_still=True)
    print(f"LAB_OFFLINE_PREVIEW_OK: {round(time.monotonic() - t0, 1)}s", flush=True)

    # === 13. 烘焙导出（architecture 2K + furniture 2K + roof 1K + direct_objs） ===
    def prepare_bake(objs, gname):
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
        merged.name = f"LabBaked_{gname}"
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

    def bake_export(merged, gname, res=2048):
        if merged is None:
            return None
        ts = time.monotonic()
        bpy.ops.object.select_all(action="DESELECT")
        merged.select_set(True)
        bpy.context.view_layer.objects.active = merged
        img = bpy.data.images.new(f"LabBake_{gname}", res, res, alpha=False, float_buffer=True)
        img.colorspace_settings.name = "Linear Rec.709"
        tmp = []
        for m in merged.data.materials:
            if not m or not m.use_nodes:
                continue
            n = m.node_tree.nodes.new("ShaderNodeTexImage")
            n.image = img
            m.node_tree.nodes.active = n
            tmp.append((m, n))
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
        print(f"LAB_BAKE_LUMA {gname}: {float(np.asarray(im_p, dtype=np.float32).mean()):.1f}/255", flush=True)
        im_p.save(jpg_p, quality=93, optimize=True)
        png_p.unlink(missing_ok=True)
        for m, n in tmp:
            m.node_tree.nodes.remove(n)
        for u in list(merged.data.uv_layers):
            if u.name != "BAKE_UV":
                merged.data.uv_layers.remove(u)
        merged.data.uv_layers.active = merged.data.uv_layers["BAKE_UV"]
        merged.data.materials.clear()
        glb_p = OUT / f"{gname}.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(glb_p),
            export_format="GLB",
            use_selection=True,
            export_animations=False,
            export_materials="NONE",
            export_texcoords=True,
            export_normals=True,
        )
        print(f"LAB_BAKED {gname} ({res}px) in {round(time.monotonic() - ts, 1)}s", flush=True)
        return {"file": glb_p.name, "texture": jpg_p.name, "bytes": glb_p.stat().st_size}

    # 先导出 direct_objs（屏幕、高清实验图版、龟背竹叶、常春藤、窗外橄榄叶簇；开启 JPEG 压缩大幅优化 direct.glb 体积！）
    bpy.ops.object.select_all(action="DESELECT")
    for o in direct_objs + outside_only:
        if o.name in bpy.data.objects:
            o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / "direct.glb"),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_texcoords=True,
        export_normals=True,
    )
    print(f"LAB_DIRECT_EXPORTED ({(OUT / 'direct.glb').stat().st_size // 1024}KB)", flush=True)

    sc.cycles.samples = 56
    groups_manifest = {}
    for gname, glist, res in [
        ("architecture", arch_objs, 2048),
        ("furniture", furn_objs, 2048),
        ("roof", roof_objs, 1024),
    ]:
        merged = prepare_bake(glist, gname)
        info = bake_export(merged, gname, res=res)
        if info:
            groups_manifest[gname] = info

    manifest = {
        "room": "lab",
        "groups": groups_manifest,
        "direct": "direct.glb",
        "camera": {"position": [-2.62, 1.44, -3.72], "target": [-6.35, 1.24, -4.18], "fov": 56},
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("LAB_PIPELINE_COMPLETE", flush=True)


if __name__ == "__main__":
    build_lab()
