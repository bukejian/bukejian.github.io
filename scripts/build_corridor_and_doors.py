"""Blender 5.2 Cycles OptiX 精雕建模与高质量物理光追烘焙：无限长廊 + 地中海庭院 + 五扇拱形实体艺术门。"""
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
from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
TEX = ROOT / "assets" / "textures"
FOLIAGE = ROOT / "assets" / "foliage"
DOORS_IMG = ROOT / "assets" / "doors"
SKY_IMG = ROOT / "assets" / "sky" / "mediterranean-sky-dome.jpg"
OUT = ROOT / "scenes" / "corridor"
OUT_DOORS = ROOT / "scenes" / "doors"
OUT.mkdir(parents=True, exist_ok=True)
OUT_DOORS.mkdir(parents=True, exist_ok=True)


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
    sc.cycles.sample_clamp_indirect = 6.0

    # 开启 RTX 3050 OptiX GPU 加速
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = (d.type == "OPTIX")
        if any(d.type == "OPTIX" for d in prefs.devices):
            sc.cycles.device = "GPU"
            print("GPU_OPTIX_ENABLED", flush=True)
    except Exception as e:
        print("GPU_FALLBACK:", e, flush=True)

    # 高级电影绘画色彩管理（AgX 柔和滚降高光，色彩饱满温暖不发灰）
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        sc.view_settings.view_transform = "Filmic"
        sc.view_settings.look = "Medium High Contrast"
    sc.view_settings.exposure = 0.22
    sc.view_settings.gamma = 1.0
    return sc


def make_pbr_mat(name, hex_col, rough=0.88, metal=0.0, pbr_folder=None, custom_tex=None,
                 scale=(1.5, 1.5, 1.5), bump_strength=0.18, tex_mix=0.55, noise_var=0.08):
    """创建带完整法线、粗糙度变化与手绘笔触调制的 Cycles 物理材质。"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    base_rgb = (*srgb_to_linear(hex_col), 1.0)
    pr.inputs["Base Color"].default_value = base_rgb
    pr.inputs["Roughness"].default_value = rough
    pr.inputs["Metallic"].default_value = metal

    tc = ns.new("ShaderNodeTexCoord")
    mp = ns.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    ls.new(tc.outputs["Object"], mp.inputs["Vector"])

    # 大尺度手抹绘画色彩微变（避免任何死板纯色或规则条纹）
    noise = ns.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.4
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.62
    ls.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = ns.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (1.0 - noise_var, 1.0 - noise_var * 0.9, 1.0 - noise_var * 0.7, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (1.0 + noise_var * 0.7, 1.0 + noise_var * 0.6, 1.0 + noise_var * 0.4, 1.0)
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
            mr.inputs["To Min"].default_value = max(0.15, rough - 0.14)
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

    # 将大尺度绘画噪点叠加进底色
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


def make_emissive_mat(name, hex_col, strength=5.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    rgb = (*srgb_to_linear(hex_col), 1.0)
    pr.inputs["Base Color"].default_value = rgb
    pr.inputs["Emission Color"].default_value = rgb
    pr.inputs["Emission Strength"].default_value = strength
    return m


def make_alpha_foliage_mat(name, png_path, tint_hex="FFFFFF", rough=0.72):
    """创建支持 Cycles 物理透明阴影（Transparent Shadows）的手绘植物透明材质。"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    pr.inputs["Roughness"].default_value = rough
    if "Specular IOR Level" in pr.inputs:
        pr.inputs["Specular IOR Level"].default_value = 0.15

    t = ns.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(str(png_path), check_existing=True)

    # 柔和色相微调
    mx = ns.new("ShaderNodeMix")
    mx.data_type = "RGBA"
    mx.blend_type = "MULTIPLY"
    mx.inputs["Factor"].default_value = 1.0
    mx.inputs[7].default_value = (*srgb_to_linear(tint_hex), 1.0)
    ls.new(t.outputs["Color"], mx.inputs[6])
    ls.new(mx.outputs[2], pr.inputs["Base Color"])
    ls.new(t.outputs["Alpha"], pr.inputs["Alpha"])
    return m


def add_box(name, loc, dims, mat, bevel=0.012, col=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    if bevel and min(dims) > 0.012:
        bv = o.modifiers.new("Bevel", "BEVEL")
        bv.width = min(bevel, min(dims) * 0.24)
        bv.segments = 2
        o.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    if col is not None:
        col.append(o)
    return o


def extrude_arch_wall(name, x_center, y_center, span_y, height, thick, arch_r, spring_h, mat, bevel=0.014, col=None):
    """创建厚实一体化的圆拱石墙段（YZ 平面轮廓沿 X 挤出，完全无破面与缝隙）。"""
    half_w = span_y * 0.5
    pts = [(-half_w, 0.0), (-arch_r, 0.0), (-arch_r, spring_h)]
    segs = 32
    for i in range(1, segs):
        ang = math.pi - i * math.pi / segs
        pts.append((arch_r * math.cos(ang), spring_h + arch_r * math.sin(ang)))
    pts.extend([(arch_r, spring_h), (arch_r, 0.0), (half_w, 0.0), (half_w, height), (-half_w, height)])

    # 沿 X 挤出并确保法线朝外
    bm = bmesh.new()
    v_front = [bm.verts.new((x_center - thick * 0.5, y_center + py, pz)) for py, pz in pts]
    v_back = [bm.verts.new((x_center + thick * 0.5, y_center + py, pz)) for py, pz in pts]
    bm.faces.new(list(reversed(v_front)))
    bm.faces.new(v_back)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((v_front[i], v_front[j], v_back[j], v_back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()

    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    if bevel:
        bv = o.modifiers.new("Bevel", "BEVEL")
        bv.width = bevel
        bv.segments = 2
        o.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    if col is not None:
        col.append(o)
    return o


def add_arch_frame(name, x_center, y_center, arch_r, spring_h, frame_w, depth, mat, col=None):
    """为左侧门洞制作贴合圆拱的立体深胡桃木门套框（如效果图 2 的精致拱形木框）。"""
    bm = bmesh.new()
    segs = 32
    inner_pts = [(-arch_r, 0.0), (-arch_r, spring_h)]
    for i in range(1, segs):
        a = math.pi - i * math.pi / segs
        inner_pts.append((arch_r * math.cos(a), spring_h + arch_r * math.sin(a)))
    inner_pts.extend([(arch_r, spring_h), (arch_r, 0.0)])

    r_out = arch_r + frame_w
    outer_pts = [(-r_out, 0.0), (-r_out, spring_h)]
    for i in range(1, segs):
        a = math.pi - i * math.pi / segs
        outer_pts.append((r_out * math.cos(a), spring_h + r_out * math.sin(a)))
    outer_pts.extend([(r_out, spring_h), (r_out, 0.0)])

    m = len(inner_pts)
    in_f = [bm.verts.new((x_center - depth * 0.5, y_center + py, pz)) for py, pz in inner_pts]
    in_b = [bm.verts.new((x_center + depth * 0.5, y_center + py, pz)) for py, pz in inner_pts]
    out_f = [bm.verts.new((x_center - depth * 0.5, y_center + py, pz)) for py, pz in outer_pts]
    out_b = [bm.verts.new((x_center + depth * 0.5, y_center + py, pz)) for py, pz in outer_pts]

    for i in range(m - 1):
        # 前、后、内、外四面围合
        bm.faces.new((out_f[i], out_f[i + 1], in_f[i + 1], in_f[i]))
        bm.faces.new((in_b[i], in_b[i + 1], out_b[i + 1], out_b[i]))
        bm.faces.new((in_f[i], in_f[i + 1], in_b[i + 1], in_b[i]))
        bm.faces.new((out_b[i], out_b[i + 1], out_f[i + 1], out_f[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()

    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    bv = o.modifiers.new("Bevel", "BEVEL")
    bv.width = 0.008
    bv.segments = 2
    if col is not None:
        col.append(o)
    return o


def add_lathed_pot(name, loc, radius, height, mat, col=None):
    """手工拉坯感红陶/绿陶花盆（带圆润腹弧与厚实壶口）。"""
    profile = [
        (0.56, 0.00), (0.74, 0.06), (0.94, 0.24), (1.00, 0.48),
        (0.92, 0.72), (0.75, 0.88), (0.72, 0.94), (0.82, 0.98),
        (0.82, 1.00), (0.68, 1.00), (0.66, 0.90), (0.68, 0.24), (0.01, 0.22),
    ]
    segs = 28
    verts = []
    for rr, hh in profile:
        for i in range(segs):
            a = i * math.tau / segs
            verts.append((
                loc[0] + radius * rr * math.cos(a),
                loc[1] + radius * rr * math.sin(a),
                loc[2] + height * hh,
            ))
    faces = []
    for j in range(len(profile) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            faces.append((j * segs + i, j * segs + ni, (j + 1) * segs + ni, (j + 1) * segs + i))
    faces.append(tuple(reversed(range(segs))))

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


def add_curved_branch(name, points, radii, mat, segs=10, col=None):
    """生成苍劲扭曲的有机构树干/枝条（沿控制点渐细扭曲 + 树皮自然凹凸）。"""
    bm = bmesh.new()
    rings = []
    rng = random.Random(hash(name) & 0xFFFF)
    for idx, (pt, rad) in enumerate(zip(points, radii)):
        p = Vector(pt)
        if idx == 0:
            tangent = (Vector(points[1]) - p).normalized()
        elif idx == len(points) - 1:
            tangent = (p - Vector(points[idx - 1])).normalized()
        else:
            tangent = (Vector(points[idx + 1]) - Vector(points[idx - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
        side = tangent.cross(up).normalized()
        binorm = tangent.cross(side).normalized()
        ring = []
        for k in range(segs):
            a = k * math.tau / segs
            # 苍劲老橄榄树皮沟壑扭转
            gnarl = 1.0 + 0.14 * math.sin(a * 3.0 + idx * 0.9) + rng.uniform(-0.05, 0.05)
            v = p + (side * math.cos(a) + binorm * math.sin(a)) * (rad * gnarl)
            ring.append(bm.verts.new(v))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for k in range(segs):
            nk = (k + 1) % segs
            bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
    bm.faces.new(rings[-1])
    bm.faces.new(list(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    if col is not None:
        col.append(o)
    return o


def add_foliage_card(name, loc, width, height, rot_euler, mat, bend=0.14, col=None):
    """创建略带自然弧弯的 3x3 立体植物枝叶曲面片（绝不生硬平板）。"""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    grid = []
    nx, ny = 3, 3
    for j in range(ny + 1):
        row = []
        v = j / ny
        for i in range(nx + 1):
            u = i / nx
            x = (u - 0.5) * width
            z = v * height
            # 自然拱弯与微垂，让多角度观看都充满体积感
            y = math.sin(u * math.pi) * bend * width - (v ** 1.6) * bend * height * 0.7
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            uvs = [
                (i / nx, j / ny),
                ((i + 1) / nx, j / ny),
                ((i + 1) / nx, (j + 1) / ny),
                (i / nx, (j + 1) / ny),
            ]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    o.location = loc
    o.rotation_euler = rot_euler
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    if col is not None:
        col.append(o)
    return o


def add_olive_tree(base_loc, scale, lean_x, lean_y, seed, bark_mat, leaf_mats, props_col, foliage_col):
    """构建一棵苍劲扭曲、不对称自然生长的地中海老橄榄树（雕塑树干 + 多向立体橄榄枝簇）。"""
    rng = random.Random(seed)
    bx, by, bz = base_loc
    # 扭曲苍劲主干（6 个有机控制点）
    trunk_pts = []
    trunk_rad = []
    for k in range(6):
        t = k / 5.0
        px = bx + lean_x * (t ** 1.25) + math.sin(t * 4.2 + seed) * 0.14 * scale
        py = by + lean_y * (t ** 1.25) + math.cos(t * 3.7 + seed) * 0.12 * scale
        pz = bz + t * 2.55 * scale
        r = (0.24 * (1.0 - 0.58 * t) + (0.08 if k == 0 else 0.0)) * scale
        trunk_pts.append((px, py, pz))
        trunk_rad.append(r)
    add_curved_branch(f"OliveTrunk_{seed}", trunk_pts, trunk_rad, bark_mat, segs=12, col=props_col)

    crown_base = Vector(trunk_pts[3])
    crown_top = Vector(trunk_pts[5])

    # 6 根不对称主枝向四周和长廊方向优雅舒展
    n_main = 6
    for i in range(n_main):
        az = i * (math.tau / n_main) + rng.uniform(-0.32, 0.32)
        # 偏向长廊（-X）一侧留几根优雅探枝投射绝美树影
        reach = rng.uniform(1.35, 2.35) * scale
        lift = rng.uniform(0.95, 1.85) * scale
        start = crown_base.lerp(crown_top, rng.uniform(0.15, 0.95))
        mid = start + Vector((math.cos(az) * reach * 0.55, math.sin(az) * reach * 0.55, lift * 0.62))
        tip = start + Vector((math.cos(az) * reach, math.sin(az) * reach, lift))
        add_curved_branch(
            f"OliveLimb_{seed}_{i}",
            [start, mid, tip],
            [0.095 * scale, 0.056 * scale, 0.022 * scale],
            bark_mat,
            segs=8,
            col=props_col,
        )
        # 每根主枝分出 2 根侧枝
        for j in range(2):
            s_az = az + (-1 if j == 0 else 1) * rng.uniform(0.45, 0.85)
            s_start = mid.lerp(tip, rng.uniform(0.2, 0.7))
            s_tip = s_start + Vector((
                math.cos(s_az) * rng.uniform(0.65, 1.15) * scale,
                math.sin(s_az) * rng.uniform(0.65, 1.15) * scale,
                rng.uniform(0.25, 0.72) * scale,
            ))
            add_curved_branch(
                f"OliveTwig_{seed}_{i}_{j}",
                [s_start, (s_start + s_tip) * 0.5 + Vector((0, 0, 0.12)), s_tip],
                [0.036 * scale, 0.022 * scale, 0.010 * scale],
                bark_mat,
                segs=6,
                col=props_col,
            )
            # 在枝梢布置 4 组交叉立体橄榄叶枝簇（覆盖不同倾角，360° 都丰满如油画！）
            for c_i in range(4):
                c_pos = s_start.lerp(s_tip, 0.35 + c_i * 0.24) + Vector((
                    rng.uniform(-0.32, 0.32) * scale,
                    rng.uniform(-0.32, 0.32) * scale,
                    rng.uniform(-0.18, 0.25) * scale,
                ))
                rot = Euler((
                    rng.uniform(-0.48, 0.52),
                    rng.uniform(-0.42, 0.42),
                    az + c_i * 1.15 + rng.uniform(-0.4, 0.4),
                ), "XYZ")
                sz = rng.uniform(1.05, 1.55) * scale
                add_foliage_card(
                    f"OliveLeaf_{seed}_{i}_{j}_{c_i}",
                    c_pos,
                    sz,
                    sz * 0.96,
                    rot,
                    leaf_mats[(i + j + c_i) % len(leaf_mats)],
                    bend=0.18,
                    col=foliage_col,
                )
        # 顶梢大簇
        for c_i in range(3):
            rot = Euler((rng.uniform(-0.55, 0.45), rng.uniform(-0.35, 0.35), az + c_i * 1.55), "XYZ")
            sz = rng.uniform(1.25, 1.65) * scale
            add_foliage_card(
                f"OliveTop_{seed}_{i}_{c_i}",
                tip + Vector((rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25), -0.15)),
                sz,
                sz,
                rot,
                leaf_mats[(i + c_i) % len(leaf_mats)],
                bend=0.20,
                col=foliage_col,
            )


def add_cypress(base_loc, height, radius, seed, bark_mat, leaf_mat, props_col, foliage_col):
    """修长典雅的意大利柏树（呼应效果图 3 & 4 远景柏树剪影）。"""
    rng = random.Random(seed)
    bx, by, bz = base_loc
    add_curved_branch(
        f"CypressTrunk_{seed}",
        [(bx, by, bz), (bx + 0.04, by - 0.03, bz + height * 0.5), (bx, by, bz + height * 0.95)],
        [radius * 0.25, radius * 0.14, 0.02],
        bark_mat,
        segs=7,
        col=props_col,
    )
    # 沿树干叠放修长纺锤形垂直叶片簇
    layers = 8
    for k in range(layers):
        t = (k + 0.5) / layers
        z = bz + 0.45 + t * (height - 0.85)
        w = radius * 2.4 * math.sin(math.pi * (t ** 0.72)) + 0.22
        h = (height / layers) * 2.1
        for a_i in range(3):
            az = a_i * (math.tau / 3.0) + k * 0.7 + rng.uniform(-0.2, 0.2)
            add_foliage_card(
                f"CypressLeaf_{seed}_{k}_{a_i}",
                (bx + math.cos(az) * 0.08, by + math.sin(az) * 0.08, z - h * 0.35),
                w,
                h,
                Euler((rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), az), "XYZ"),
                leaf_mat,
                bend=0.10,
                col=foliage_col,
            )


def add_sconce(name, x, y, z, face_dir, brass_mat, glow_mat, col):
    """复古简约黄铜圆柱暖光壁灯（带真实 Cycles 暖色点光源烘出墙面上下光晕）。"""
    add_box(f"{name}_Plate", (x + face_dir * 0.015, y, z), (0.03, 0.09, 0.22), brass_mat, 0.005, col)
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.048, depth=0.30, location=(x + face_dir * 0.09, y, z))
    body = bpy.context.object
    body.name = f"{name}_Glass"
    body.data.materials.append(glow_mat)
    col.append(body)
    for dz in (-0.155, 0.155):
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.053, depth=0.025, location=(x + face_dir * 0.09, y, z + dz))
        cap = bpy.context.object
        cap.name = f"{name}_Cap_{dz:.2f}"
        cap.data.materials.append(brass_mat)
        col.append(cap)
    # 真实暖光点光源
    ld = bpy.data.lights.new(f"{name}_Light", type="POINT")
    ld.energy = 32.0
    ld.color = (1.0, 0.78, 0.48)
    ld.shadow_soft_size = 0.14
    lo = bpy.data.objects.new(f"{name}_Light", ld)
    lo.location = (x + face_dir * 0.22, y, z)
    bpy.context.scene.collection.objects.link(lo)


def add_lantern(name, x, y, z_top, brass_mat, glow_mat, col):
    """复古铜框玻璃吊灯（呼应效果图 4 天花吊灯）。"""
    # 吊链细杆
    add_box(f"{name}_Rod", (x, y, z_top - 0.28), (0.018, 0.018, 0.56), brass_mat, 0.002, col)
    z0 = z_top - 0.74
    # 灯笼上下铜顶底
    add_box(f"{name}_Top", (x, y, z0 + 0.22), (0.24, 0.24, 0.035), brass_mat, 0.005, col)
    add_box(f"{name}_Bot", (x, y, z0 - 0.20), (0.21, 0.21, 0.028), brass_mat, 0.005, col)
    # 四角细铜柱
    for dx in (-0.10, 0.10):
        for dy in (-0.10, 0.10):
            add_box(f"{name}_Strut", (x + dx, y + dy, z0 + 0.01), (0.016, 0.016, 0.42), brass_mat, 0.002, col)
    # 中心温暖灯芯发光体
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.055, location=(x, y, z0 + 0.02))
    bulb = bpy.context.object
    bulb.name = f"{name}_Bulb"
    bulb.data.materials.append(glow_mat)
    col.append(bulb)
    ld = bpy.data.lights.new(f"{name}_Light", type="POINT")
    ld.energy = 26.0
    ld.color = (1.0, 0.80, 0.52)
    ld.shadow_soft_size = 0.15
    lo = bpy.data.objects.new(f"{name}_Light", ld)
    lo.location = (x, y, z0)
    bpy.context.scene.collection.objects.link(lo)


def add_slat_bench(name, x, y, walnut_mat, book_mats, col):
    """深胡桃木格栅长凳 + 叠放的精装书（严格呼应效果图 3 左墙长凳细节）。"""
    L, W, H = 1.62, 0.44, 0.44
    # 5 条温润木格栅座面
    for i in range(5):
        ox = x - W * 0.40 + i * (W * 0.20)
        add_box(f"{name}_Slat_{i}", (ox, y, H), (0.062, L, 0.042), walnut_mat, 0.007, col)
    # 两端简洁稳固桌腿与横档
    for sy in (-L * 0.40, L * 0.40):
        add_box(f"{name}_LegF", (x + W * 0.38, y + sy, H * 0.48), (0.048, 0.048, H), walnut_mat, 0.006, col)
        add_box(f"{name}_LegB", (x - W * 0.38, y + sy, H * 0.48), (0.048, 0.048, H), walnut_mat, 0.006, col)
        add_box(f"{name}_Rail", (x, y + sy, H * 0.26), (W * 0.80, 0.036, 0.042), walnut_mat, 0.005, col)
    # 凳面一端叠放 3 本自然错落的精装艺术画册
    bz = H + 0.022
    for k, (bw, bd, bh, rot) in enumerate([(0.24, 0.31, 0.034, 0.06), (0.22, 0.29, 0.028, -0.09), (0.20, 0.26, 0.025, 0.04)]):
        b = add_box(f"{name}_Book_{k}", (x, y - 0.42, bz + bh * 0.5), (bw, bd, bh), book_mats[k % len(book_mats)], 0.003, col)
        b.rotation_euler.z = rot
        bz += bh + 0.001


def add_sculptural_rock(name, loc, scale_xyz, seed, stone_mat, col, base_clip=-0.15):
    """雕塑感地中海天然石灰岩巨石（用于干式庭院石组与庭院绿地）。"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    rng = random.Random(seed)
    me = o.data
    for v in me.vertices:
        p = v.co
        # 有机岩石棱面起伏
        n = (
            0.16 * math.sin(p.x * 2.7 + seed) * math.cos(p.y * 2.3)
            + 0.12 * math.cos(p.z * 3.1 - p.x * 1.9)
            + rng.uniform(-0.03, 0.03)
        )
        v.co = Vector((
            p.x * scale_xyz[0] * (1.0 + n),
            p.y * scale_xyz[1] * (1.0 + n),
            max(base_clip, p.z * scale_xyz[2] * (1.0 + n)),
        ))
    me.update()
    for poly in me.polygons:
        poly.use_smooth = True
    o.data.materials.append(stone_mat)
    col.append(o)
    return o


def make_dry_gravel_mat(name="DryCourtyardGravel"):
    """2.5 干式艺术庭院暖灰细砾石材质（#D7D0C1 基调，低反射哑光 + 多频细颗粒层次，清晰区别于 #E4E0D7 洞石步道）。"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    pr.inputs["Roughness"].default_value = 0.96
    if "Specular IOR Level" in pr.inputs:
        pr.inputs["Specular IOR Level"].default_value = 0.08

    tc = ns.new("ShaderNodeTexCoord")
    # 细砾石细胞颗粒 + 中频砂砾起伏 + 大尺度微色温变化
    v_fine = ns.new("ShaderNodeTexVoronoi")
    v_fine.feature = "F1"
    v_fine.inputs["Scale"].default_value = 38.0
    ls.new(tc.outputs["Object"], v_fine.inputs["Vector"])

    n_mid = ns.new("ShaderNodeTexNoise")
    n_mid.inputs["Scale"].default_value = 18.0
    n_mid.inputs["Detail"].default_value = 10.0
    n_mid.inputs["Roughness"].default_value = 0.72
    ls.new(tc.outputs["Object"], n_mid.inputs["Vector"])

    n_macro = ns.new("ShaderNodeTexNoise")
    n_macro.inputs["Scale"].default_value = 1.8
    n_macro.inputs["Detail"].default_value = 4.0
    ls.new(tc.outputs["Object"], n_macro.inputs["Vector"])

    # 将细砾石细胞色与中频噪声合成为温暖浅灰砂砾色带（#CFC7B7 ~ #DFD8CA）
    rmp_grain = ns.new("ShaderNodeValToRGB")
    rmp_grain.color_ramp.elements[0].position = 0.18
    rmp_grain.color_ramp.elements[0].color = (*srgb_to_linear("C8BFAE"), 1.0)
    e_mid = rmp_grain.color_ramp.elements.new(0.54)
    e_mid.color = (*srgb_to_linear("D7D0C1"), 1.0)
    rmp_grain.color_ramp.elements[2].position = 0.88
    rmp_grain.color_ramp.elements[2].color = (*srgb_to_linear("E3DDD0"), 1.0)

    mx_fac = ns.new("ShaderNodeMath")
    mx_fac.operation = "MULTIPLY_ADD"
    mx_fac.inputs[1].default_value = 0.52
    ls.new(v_fine.outputs["Distance"], mx_fac.inputs[0])
    ls.new(n_mid.outputs["Fac"], mx_fac.inputs[2])
    # 压缩回 0..1 区间
    mr_fac = ns.new("ShaderNodeMapRange")
    mr_fac.inputs["From Min"].default_value = 0.28
    mr_fac.inputs["From Max"].default_value = 1.22
    ls.new(mx_fac.outputs["Value"], mr_fac.inputs["Value"])
    ls.new(mr_fac.outputs["Result"], rmp_grain.inputs["Fac"])

    # 叠加大尺度自然微暖色差
    rmp_mac = ns.new("ShaderNodeValToRGB")
    rmp_mac.color_ramp.elements[0].position = 0.25
    rmp_mac.color_ramp.elements[0].color = (0.93, 0.92, 0.90, 1.0)
    rmp_mac.color_ramp.elements[1].position = 0.78
    rmp_mac.color_ramp.elements[1].color = (1.04, 1.03, 1.01, 1.0)
    ls.new(n_macro.outputs["Fac"], rmp_mac.inputs["Fac"])

    mx_col = ns.new("ShaderNodeMix")
    mx_col.data_type = "RGBA"
    mx_col.blend_type = "MULTIPLY"
    mx_col.inputs["Factor"].default_value = 0.90
    ls.new(rmp_grain.outputs["Color"], mx_col.inputs[6])
    ls.new(rmp_mac.outputs["Color"], mx_col.inputs[7])
    ls.new(mx_col.outputs[2], pr.inputs["Base Color"])

    bmp = ns.new("ShaderNodeBump")
    bmp.inputs["Strength"].default_value = 0.48
    bmp.inputs["Distance"].default_value = 0.014
    ls.new(mr_fac.outputs["Result"], bmp.inputs["Height"])
    ls.new(bmp.outputs["Normal"], pr.inputs["Normal"])
    return m


def build_corridor():
    sc = reset_scene()

    # === 1. 完整 PBR 绘画感地中海材质库 ===
    plaster_warm = make_pbr_mat("LimestonePlaster", "ECE7DE", rough=0.92, pbr_folder="Plaster001", scale=(0.58, 0.58, 0.58), bump_strength=0.38, tex_mix=0.52, noise_var=0.11)
    plaster_arch = make_pbr_mat("ArchLimestone", "E6E0D5", rough=0.91, pbr_folder="Plaster001", scale=(0.64, 0.64, 0.64), bump_strength=0.40, tex_mix=0.55, noise_var=0.12)
    stone_cap = make_pbr_mat("CarvedStone", "DED7C9", rough=0.86, custom_tex=TEX / "travertine-warm.jpg", scale=(0.6, 0.6, 0.6), tex_mix=0.52, noise_var=0.08)
    walnut_deep = make_pbr_mat("DeepWalnut", "5E4434", rough=0.48, pbr_folder="Wood094", scale=(0.8, 0.4, 0.8), bump_strength=0.22, tex_mix=0.64, noise_var=0.09)
    walnut_warm = make_pbr_mat("WarmWalnut", "7B5C49", rough=0.52, pbr_folder="Wood094", scale=(0.9, 0.9, 0.9), bump_strength=0.20, tex_mix=0.60, noise_var=0.08)
    brass = make_pbr_mat("AntiqueBrass", "AC8B5C", rough=0.34, metal=0.82, noise_var=0.04)
    glow_warm = make_emissive_mat("WarmLampGlow", "FAE8BE", strength=4.2)
    terracotta = make_pbr_mat("TerracottaClay", "A04D3E", rough=0.84, pbr_folder="Plaster001", scale=(1.1, 1.1, 1.1), bump_strength=0.26, tex_mix=0.42, noise_var=0.10)
    terra_wall = make_pbr_mat("TerracottaWall", "A95645", rough=0.90, pbr_folder="Plaster001", scale=(0.45, 0.45, 0.45), bump_strength=0.26, tex_mix=0.45, noise_var=0.09)
    pot_sage = make_pbr_mat("SageCeramicPot", "849176", rough=0.72, pbr_folder="Plaster001", scale=(1.2, 1.2, 1.2), bump_strength=0.18, tex_mix=0.40, noise_var=0.09)
    bark_mat = make_pbr_mat("OliveBark", "655442", rough=0.92, custom_tex=TEX / "bark-paint.jpg", scale=(1.3, 1.3, 0.8), tex_mix=0.74, noise_var=0.11)
    linen_cloth = make_pbr_mat("LinenDrape", "EAE4D8", rough=0.94, pbr_folder="Plaster001", scale=(2.5, 2.5, 2.5), bump_strength=0.10, tex_mix=0.32, noise_var=0.05)
    garden_grass = make_pbr_mat("MediterraneanMeadow", "7B8968", rough=0.95, pbr_folder="Plaster001", scale=(0.35, 0.35, 0.35), bump_strength=0.22, tex_mix=0.46, noise_var=0.12)
    dry_gravel = make_dry_gravel_mat("DryCourtyardGravel")
    dry_path_stone = make_pbr_mat("DryPathLimestone", "E4E0D7", rough=0.72, custom_tex=TEX / "travertine-warm.jpg", scale=(0.75, 0.75, 0.75), bump_strength=0.16, tex_mix=0.48, noise_var=0.06)
    dry_edging_stone = make_pbr_mat("DryEdgingStone", "DAD3C5", rough=0.80, custom_tex=TEX / "travertine-warm.jpg", scale=(0.65, 0.65, 0.65), bump_strength=0.20, tex_mix=0.50, noise_var=0.07)
    rock_mat = make_pbr_mat("GardenRock", "E2DBD0", rough=0.92, pbr_folder="Plaster001", scale=(0.75, 0.75, 0.75), bump_strength=0.34, tex_mix=0.50, noise_var=0.10)
    mortar_mat = make_pbr_mat("StoneMortar", "C9C1B3", rough=0.94, noise_var=0.05)

    # 6 种温润暖色建筑石 (#E4E0D7 基调) 大石板色差，柔和微缝、杜绝发黄与黑缝
    flagstone_mats = [
        make_pbr_mat(f"Travertine_{i}", hx, rough=0.62 + (i % 3) * 0.05, custom_tex=TEX / "travertine-warm.jpg",
                     scale=(0.85, 0.85, 0.85), tex_mix=0.46, noise_var=0.07)
        for i, hx in enumerate(["E6E1D7", "DFD9CD", "EAE5DC", "D9D2C5", "E3DED4", "E8E3DA"])
    ]
    book_mats = [
        make_pbr_mat("BookCream", "E8DEC8", rough=0.88),
        make_pbr_mat("BookOlive", "5A6D53", rough=0.88),
        make_pbr_mat("BookTerra", "9D5940", rough=0.88),
    ]

    # 高精度手绘透明植物材质（在 Cycles 投射物理真实斑驳树影！）
    olive_mat_a = make_alpha_foliage_mat("OliveFoliageA", FOLIAGE / "olive-branch.png", "F5F3E8")
    olive_mat_b = make_alpha_foliage_mat("OliveFoliageB", FOLIAGE / "olive-branch-b.png", "EAE7D6")
    cypress_mat = make_alpha_foliage_mat("CypressFoliage", FOLIAGE / "olive-branch-b.png", "4B6644")
    vine_mat = make_alpha_foliage_mat("VineFlowers", FOLIAGE / "vine-flowers.png", "FFFDF5")
    lavender_mat = make_alpha_foliage_mat("LavenderMat", FOLIAGE / "lavender-clump.png", "F8F4FF")

    # 烘焙分组列表（2.5：已彻底清除 water_objs 与水体导出）
    floor_objs = []
    wall_objs = []
    roof_objs = []
    props_objs = []
    foliage_objs = []

    # === 2. 地面铺装：大块交错温暖洞石板 + 真实深灰缝基底 ===
    add_box("MortarBed", (0.2, 16.0, -0.055), (5.4, 30.0, 0.08), mortar_mat, bevel=0.0, col=floor_objs)
    rng = random.Random(2026)
    rows = 36
    row_len = 30.0 / rows  # 0.833m 每行石板
    for r in range(rows):
        y_c = 1.0 + (r + 0.5) * row_len
        offset = 0.28 if (r % 2 == 1) else 0.0
        # 铺满长廊宽度 X = -2.35 .. +2.55（4 列交错大板）
        xs = [-1.72, -0.58, 0.56, 1.70]
        for c_i, xc in enumerate(xs):
            w_tile = 1.132
            add_box(
                f"Flagstone_{r}_{c_i}",
                (xc + (offset * 0.14 if c_i in (1, 2) else 0.0), y_c, -0.022 + rng.uniform(-0.001, 0.001)),
                (w_tile, row_len - 0.006, 0.044),
                flagstone_mats[(r * 3 + c_i + rng.randrange(2)) % len(flagstone_mats)],
                bevel=0.004,
                col=floor_objs,
            )

    # 庭院外围石材露台步道（X=2.45–4.85 顶面 -0.010m，唯一拥有 X=4.60–4.85 西侧条带，绝不叠加双层地面）
    add_box("GardenTerraceWalk", (3.65, 16.0, -0.06), (2.4, 30.0, 0.10), flagstone_mats[1], bevel=0.01, col=floor_objs)
    # 2.5：在干式庭院区域 (X=4.85–9.20, Y=8.70–22.30) 精准切除 GardenLawn，保留南/北/东三块草坪（顶面 -0.025m 防 80mm 悬空且零透绿）
    add_box("GardenLawn_South", (11.175, 4.85, -0.145), (12.65, 7.70, 0.24), garden_grass, bevel=0.0, col=floor_objs)
    add_box("GardenLawn_North", (11.175, 26.65, -0.145), (12.65, 8.70, 0.24), garden_grass, bevel=0.0, col=floor_objs)
    add_box("GardenLawn_East",  (13.350, 15.50, -0.145), (8.30, 13.60, 0.24), garden_grass, bevel=0.0, col=floor_objs)

    # === 2.5 开放式 Mediterranean Dry Sculpture Courtyard 地面系统（全部归 floor_objs → floor.glb，兼容 FLOOR_Y=0.0） ===
    # 1) 干景暖灰砾石基底（X=4.85–9.20, Y=8.70–22.30，顶面 -0.010m，与 GardenTerraceWalk 齐平顺接！）
    add_box("DryCourtyardGravelBed", (7.025, 15.50, -0.060), (4.35, 13.60, 0.10), dry_gravel, bevel=0.004, col=floor_objs)

    # 2) 南北暖石主步道（X=4.85–6.20 净宽 1.35m，Y=8.95–22.05 长 13.10m，顶面 0.000m 嵌入式微缝大石板）
    main_cols, main_rows = 2, 16
    mw = 1.35 / main_cols
    ml = 13.10 / main_rows
    for ix in range(main_cols):
        for iy in range(main_rows):
            px = 4.85 + (ix + 0.5) * mw
            py = 8.95 + (iy + 0.5) * ml
            mat_p = dry_path_stone if (ix + iy) % 2 == 0 else flagstone_mats[(ix * 2 + iy) % len(flagstone_mats)]
            add_box(f"DryPathMain_{ix}_{iy}", (px, py, -0.005), (mw - 0.008, ml - 0.008, 0.010), mat_p, bevel=0.0025, col=floor_objs)

    # 3) 入口横向石材连接带（Y=15.145–16.495 净宽 1.35m，X=6.20–9.05 接续主步道至开放东缘，顶面 0.000m）
    cross_cols, cross_rows = 3, 2
    cw = (9.05 - 6.20) / cross_cols
    cl = (16.495 - 15.145) / cross_rows
    for ix in range(cross_cols):
        for iy in range(cross_rows):
            px = 6.20 + (ix + 0.5) * cw
            py = 15.145 + (iy + 0.5) * cl
            mat_p = dry_path_stone if (ix + iy) % 2 == 0 else flagstone_mats[(ix + iy + 1) % len(flagstone_mats)]
            add_box(f"DryPathCross_{ix}_{iy}", (px, py, -0.005), (cw - 0.008, cl - 0.008, 0.010), mat_p, bevel=0.0025, col=floor_objs)

    # 4) 齐平细暖石收边条（仅在砾石与草坪外缘平齐界定边界，东缘保持完全开放，零台阶断层）
    add_box("DryEdging_South", (7.025, 8.74, -0.006), (4.35, 0.08, 0.012), dry_edging_stone, bevel=0.002, col=floor_objs)
    add_box("DryEdging_North", (7.025, 22.26, -0.006), (4.35, 0.08, 0.012), dry_edging_stone, bevel=0.002, col=floor_objs)
    add_box("DryEdging_EastSouth", (9.16, 11.922, -0.006), (0.08, 6.445, 0.012), dry_edging_stone, bevel=0.002, col=floor_objs)
    add_box("DryEdging_EastNorth", (9.16, 19.397, -0.006), (0.08, 5.805, 0.012), dry_edging_stone, bevel=0.002, col=floor_objs)

    # === 3. 左侧厚重暖白石灰岩门墙 (X = -2.20) + 圆拱木门套 + 壁灯 ===
    west_stations = [(4.0, "lab"), (10.0, "work"), (22.0, "notes"), (28.0, "about")]
    for y_st, slug in west_stations:
        # 优雅修长圆拱门洞（r=0.98m, spring=2.04m, 拱顶 3.02m —— 高度还原效果图 2 & 4 比例！）
        extrude_arch_wall(
            f"WestWall_{slug}", -2.20, y_st, 6.0, 3.68, 0.44, 0.98, 2.04, plaster_warm, bevel=0.016, col=wall_objs
        )
        # 拱形深胡桃木门套框
        add_arch_frame(
            f"WestDoorFrame_{slug}", -2.14, y_st, 0.96, 2.04, 0.095, 0.34, walnut_deep, col=wall_objs
        )
        # 墙根踢脚石线
        for dy in (-2.02, 2.02):
            add_box(f"WestPlinth_{slug}_{dy:.1f}", (-1.96, y_st + dy, 0.075), (0.06, 1.92, 0.15), stone_cap, 0.008, col=wall_objs)

    # Garden 对应的左侧 (Y=16) 是一整段完整温暖的石灰岩实墙（带艺术长凳、陶瓮与壁灯）
    add_box("WestWall_GardenSolid", (-2.20, 16.0, 1.84), (0.44, 6.0, 3.68), plaster_warm, bevel=0.012, col=wall_objs)
    add_box("WestPlinth_Garden", (-1.96, 16.0, 0.075), (0.06, 5.96, 0.15), stone_cap, 0.008, col=wall_objs)

    # 左侧壁灯（精准位于两两门洞之间的宽阔墙垛上，呼应效果图 2 & 3！）
    for y_lamp in [1.1, 7.0, 13.0, 19.0, 25.0]:
        add_sconce(f"WallSconce_{y_lamp:.0f}", -1.97, y_lamp, 1.86, 1.0, brass, glow_warm, wall_objs)

    # === 4. 右侧厚重连续地中海石拱廊 (X = +2.20) + 矮石护墙 + 攀援白花藤蔓 ===
    for y_st in [4.0, 10.0, 16.0, 22.0, 28.0]:
        # 宽敞通透大圆拱（r=1.84m, spring=1.66m, 拱顶 3.50m —— 洒入最大化地中海午后斜阳！）
        extrude_arch_wall(
            f"EastArcade_{y_st:.0f}", 2.20, y_st, 6.0, 3.68, 0.48, 1.84, 1.66, plaster_arch, bevel=0.018, col=wall_objs
        )
        # 厚实古典石柱墩（简洁无突兀横条，让石拱与白花藤蔓浑然一体）
        for side_y in (-2.55, 2.55):
            add_box(f"PierBase_{y_st:.0f}_{side_y:.1f}", (2.20, y_st + side_y, 0.14), (0.56, 0.88, 0.28), stone_cap, 0.014, col=wall_objs)
        # 除 Garden (Y=16) 完全敞开通往庭院外，其余开间均设做旧石灰岩矮护墙（呼应效果图 3 & 4！）
        if abs(y_st - 16.0) > 0.5:
            add_box(f"LowParapet_{y_st:.0f}", (2.26, y_st, 0.30), (0.38, 3.72, 0.60), plaster_arch, 0.014, col=wall_objs)
            add_box(f"ParapetCap_{y_st:.0f}", (2.26, y_st, 0.625), (0.46, 3.76, 0.065), stone_cap, 0.012, col=wall_objs)

    # 在石拱柱上环绕蓬松立体的攀援白花藤蔓（多角度立体交叉簇群，绝不生硬平贴！）
    for idx_v, vy in enumerate([6.85, 12.85, 18.85, 24.85]):
        for sub_i, (dx, dy, dz, w, h, rot) in enumerate([
            (1.88, vy + 0.05, 1.35, 0.92, 2.25, (0.04, -0.06, math.pi * 0.50)),
            (2.05, vy - 0.38, 1.55, 0.88, 2.05, (0.10, 0.05, 0.18)),
            (2.06, vy + 0.36, 1.65, 0.84, 1.95, (-0.08, 0.06, -0.22)),
            (1.78, vy - 0.15, 2.72, 1.15, 0.95, (0.48, 0.12, math.pi * 0.45)),
        ]):
            add_foliage_card(
                f"ArchVine_{idx_v}_{sub_i}",
                (dx, dy, dz),
                w,
                h,
                Euler(rot, "XYZ"),
                vine_mat,
                bend=0.18,
                col=foliage_objs,
            )

    # === 5. 顶面深胡桃木密集横梁 + 手抹灰泥天花 + 复古铜框玻璃吊灯 ===
    add_box("CorridorCeiling", (0.0, 16.0, 3.74), (5.0, 30.0, 0.18), plaster_warm, bevel=0.0, col=roof_objs)
    # 沿 30m 精确等距排布 20 根厚重深胡桃木横梁（每 1.50m 一根，强烈透视节奏如效果图 3 & 4）
    for i in range(20):
        by = 1.75 + i * 1.50
        add_box(f"CeilingBeam_{i}", (0.0, by, 3.50), (4.68, 0.24, 0.28), walnut_deep, bevel=0.014, col=roof_objs)
    # 两侧纵向承重木托梁
    for sx in (-1.94, 1.94):
        add_box(f"SideStringer_{sx:.1f}", (sx, 16.0, 3.34), (0.14, 30.0, 0.14), walnut_deep, bevel=0.008, col=roof_objs)
    # 每 6m 一盏复古铜框玻璃吊灯
    for y_st in [4.0, 10.0, 16.0, 22.0, 28.0]:
        add_lantern(f"Lantern_{y_st:.0f}", 0.0, y_st, 3.64, brass, glow_warm, roof_objs)

    # === 6. 长廊生活气息陈设（格栅长凳、精装书、陶土/石绿花盆橄榄枝、矮墙陶罐亚麻布） ===
    # 左墙实木格栅长凳（在门与门之间与 Garden 对应左墙）
    add_slat_bench("Bench_A", -1.68, 7.1, walnut_warm, book_mats, props_objs)
    add_slat_bench("Bench_B", -1.68, 16.0, walnut_warm, book_mats, props_objs)
    add_slat_bench("Bench_C", -1.68, 25.0, walnut_warm, book_mats, props_objs)

    # 左墙手工陶土大花盆与石绿陶盆（装自然橄榄枝）
    pot_spots = [
        (-1.66, 1.75, 0.0, 0.28, 0.56, terracotta, 101),
        (-1.68, 12.6, 0.0, 0.24, 0.52, pot_sage, 102),
        (-1.66, 19.2, 0.0, 0.27, 0.54, terracotta, 103),
        (-1.68, 29.8, 0.0, 0.25, 0.50, pot_sage, 104),
    ]
    for idx_p, (px, py, pz, pr, ph, pm, pseed) in enumerate(pot_spots):
        add_lathed_pot(f"CorridorPot_{idx_p}", (px, py, pz), pr, ph, pm, col=props_objs)
        # 插 3 簇自然舒展的橄榄枝
        for k in range(3):
            az = k * 2.1 + idx_p
            add_foliage_card(
                f"PotOlive_{idx_p}_{k}",
                (px, py, pz + ph * 0.85),
                0.78,
                0.86,
                Euler((0.18, 0.0, az), "XYZ"),
                olive_mat_a if k % 2 == 0 else olive_mat_b,
                bend=0.14,
                col=foliage_objs,
            )

    # 右侧矮石墙上的艺术静物（双耳陶罐 + 叠放古书 + 垂落亚麻布 —— 精准呼应效果图 4 前景！）
    add_lathed_pot("ParapetVase_A", (2.22, 3.15, 0.658), 0.18, 0.42, stone_cap, col=props_objs)
    for k in range(2):
        add_foliage_card(f"ParapetOlive_A_{k}", (2.22, 3.15, 1.00), 0.58, 0.64, Euler((0.12, 0, k * 1.6), "XYZ"), olive_mat_a, 0.10, foliage_objs)
    # 矮墙叠放古书与亚麻布垫
    add_box("ParapetLinen", (2.22, 3.72, 0.665), (0.48, 0.52, 0.016), linen_cloth, 0.005, col=props_objs)
    add_box("ParapetLinenDrop", (1.98, 3.72, 0.52), (0.018, 0.42, 0.30), linen_cloth, 0.005, col=props_objs)
    for k, bm in enumerate(book_mats):
        b = add_box(f"ParapetBook_{k}", (2.22, 3.68, 0.688 + k * 0.032), (0.24, 0.30, 0.030), bm, 0.003, col=props_objs)
        b.rotation_euler.z = (k - 1) * 0.06

    # === 7. 右侧开放式地中海干式艺术庭院（老橄榄树、天然巨石、薰衣草、柏树、远景地中海建筑；2.5 已彻底拆除原水池池底/池沿/水面） ===
    # 5 棵形态各异、苍劲扭曲的老橄榄树（移开堵死 Garden 中央通道的 303 号树至北展墙外侧 y=20.15，树冠依然投射斑驳斜阳树影且零遮挡！）
    olive_trees_spec = [
        ((3.65, 4.6, -0.08), 1.18, -0.78, -0.18, 301),
        ((3.82, 10.6, -0.08), 1.16, -0.78, 0.22, 302),
        ((4.42, 20.15, -0.08), 1.16, -0.72, -0.42, 303),
        ((3.75, 24.4, -0.08), 1.18, -0.78, 0.22, 304),
        ((3.80, 28.8, -0.08), 1.16, -0.76, -0.16, 305),
    ]
    for loc, sc_t, lx, ly, sd in olive_trees_spec:
        add_olive_tree(loc, sc_t, lx, ly, sd, bark_mat, [olive_mat_a, olive_mat_b], props_objs, foliage_objs)

    # 在东侧拱廊外沿上方补充柔和伸出的橄榄枝梢（Garden 段适度抬高至 z>=2.85m，保树影不挡视线！）
    for s_idx in range(15):
        sy = 2.0 + s_idx * 1.95
        in_garden_span = 12.8 <= sy <= 19.2
        add_foliage_card(
            f"CanopyOverhang_{s_idx}",
            (3.15 + (s_idx % 3) * 0.30, sy, (2.92 if in_garden_span else 2.45) + (s_idx % 2) * 0.45),
            1.75,
            1.55,
            Euler((0.35 + (s_idx % 3) * 0.14, -0.28, s_idx * 1.1), "XYZ"),
            olive_mat_a if s_idx % 2 == 0 else olive_mat_b,
            bend=0.18,
            col=foliage_objs,
        )

    rosemary_mat = make_alpha_foliage_mat("RosemarySageMat", FOLIAGE / "olive-branch.png", "849176")

    # 天然雕塑感石灰岩巨石与 2.7 边缘景观退让（GardenBoulder_1 缩体退至东南角；GardenBoulder_2 稳固接地消除悬空；中央东翼完全留给核心展碑！）
    add_sculptural_rock("GardenBoulder_1", (8.42, 10.35, 0.08), (0.88, 0.78, 0.54), 401, rock_mat, props_objs, base_clip=-0.26)
    add_sculptural_rock("GardenBoulder_2", (5.25, 23.80, 0.08), (0.90, 0.80, 0.56), 402, rock_mat, props_objs, base_clip=-0.26)

    # 2.7 边缘低矮雕塑石组（严格退居南北过渡带 Y<=12.1 / Y>=20.9 与最东缘 X>=8.55，中央展区 100% 留给作品与建筑留白！）
    dry_rocks = [
        # 南端 Work 过渡带（Y=8.70–12.20）：GardenBoulder_1 伴生低矮石组
        ("DryRock_SouthA", (7.35, 11.42, 0.03), (0.48, 0.38, 0.24), 411),
        ("DryRock_SouthB", (7.65, 9.48, 0.03),  (0.40, 0.34, 0.20), 412),
        # 东缘中南低矮石（退至最东缘 X=8.68 绝不干扰 AI Workflow 展碑）
        ("DryRock_MidS",   (8.68, 12.45, 0.03), (0.42, 0.34, 0.22), 413),
        # 北端 Notes 过渡带（Y=21.55–22.15，与 Archive 卫星桌保持 >0.55m 干净留白）
        ("DryRock_NorthA", (8.46, 21.74, 0.04), (0.46, 0.38, 0.24), 414),
        ("DryRock_NorthB", (7.20, 21.82, 0.02), (0.36, 0.30, 0.18), 415),
    ]
    for rname, rloc, rscale, rseed in dry_rocks:
        add_sculptural_rock(rname, rloc, rscale, rseed, rock_mat, props_objs, base_clip=-0.22)

    # 干式庭院边缘低矮植栽：退居南北角与最东缘，高度 <= 0.44m，零遮挡任何展品与主通道
    dry_lav_spots = [
        (7.15, 9.88, 0.52, 0.44),
        (8.68, 11.68, 0.50, 0.42),
        (8.55, 21.78, 0.54, 0.46),
    ]
    for idx_dl, (dlx, dly, dlw, dlh) in enumerate(dry_lav_spots):
        for k in range(2):
            add_foliage_card(
                f"DryLav_{idx_dl}_{k}",
                (dlx + (k - 0.5) * 0.16, dly + (k - 0.5) * 0.14, -0.02),
                dlw,
                dlh,
                Euler((0.08, 0.0, k * 1.55 + idx_dl * 0.7), "XYZ"),
                lavender_mat,
                bend=0.08,
                col=foliage_objs,
            )

    # 低矮灰绿迷迭香与雕塑性丛植（严格置于最东缘与南北角落，不占中央展陈带）
    dry_rosemary_spots = [
        (6.92, 10.82, 0.48, 0.36),
        (8.78, 13.05, 0.44, 0.34),
        (8.80, 16.95, 0.42, 0.32),
        (8.72, 20.65, 0.48, 0.36),
        (7.02, 21.45, 0.44, 0.34),
    ]
    for idx_dr, (drx, dry, drw, drh) in enumerate(dry_rosemary_spots):
        for k in range(3):
            add_foliage_card(
                f"DryRosemary_{idx_dr}_{k}",
                (drx + (k - 1) * 0.06, dry + (k - 1) * 0.05, -0.02),
                drw,
                drh,
                Euler((0.32, 0.0, k * 2.09 + idx_dr * 0.5), "XYZ"),
                rosemary_mat,
                bend=0.14,
                col=foliage_objs,
            )

    # 成丛盛开的紫色地中海薰衣草（沿矮石墙外侧、水池畔自然丛生；2.4 校准：避开 Garden 北展墙前步区）
    lav_spots = [
        (3.15, 3.6), (3.35, 4.4), (3.10, 6.2), (3.45, 8.2),
        (3.25, 10.8), (3.60, 12.4), (3.35, 20.4), (3.15, 21.8),
        (3.35, 24.2), (3.20, 26.8), (3.55, 28.5), (5.8, 7.6), (6.4, 23.2),
    ]
    for idx_l, (lx, ly) in enumerate(lav_spots):
        for k in range(2):
            add_foliage_card(
                f"Lavender_{idx_l}_{k}",
                (lx + (k - 0.5) * 0.24, ly + (k - 0.5) * 0.18, -0.06),
                0.92 + (idx_l % 3) * 0.12,
                0.86 + (idx_l % 2) * 0.14,
                Euler((0.06, 0.0, k * 1.45 + idx_l * 0.6), "XYZ"),
                lavender_mat,
                bend=0.08,
                col=foliage_objs,
            )

    # 标志性意大利柏树群（立于远景建筑旁，构成经典地中海垂直节奏）
    for idx_c, (cx, cy, ch) in enumerate([
        (10.6, 6.2, 6.4), (11.4, 7.6, 5.4), (10.8, 12.6, 6.8),
        (11.9, 14.2, 5.6), (10.5, 20.4, 6.5), (11.5, 22.0, 5.8), (10.9, 27.6, 6.2),
    ]):
        add_cypress((cx, cy, -0.10), ch, 0.56, 600 + idx_c, bark_mat, cypress_mat, props_objs, foliage_objs)

    # 2.4 H01/H03 远景配景彻底精修：替换原三个粗糙白盒为精致欧漫地中海赤陶矮墙 + 暖石圆拱花园围廊 + 石材压顶与胡桃木檐！
    add_box("DistantTerraWall", (11.55, 16.0, 0.72), (0.34, 27.6, 1.56), terra_wall, 0.018, col=props_objs)
    add_box("DistantTerraCap", (11.55, 16.0, 1.52), (0.42, 27.8, 0.08), stone_cap, 0.012, col=props_objs)
    # 沿远景东侧构建三段比例优雅、带圆拱开口与暖石压顶的地中海建筑花园亭廊（彻底消除素白大方块，克制呼应陶土矮墙！）
    for idx_v, (vy, vh, vr) in enumerate([(8.2, 2.85, 1.08), (16.2, 3.15, 1.28), (24.0, 2.80, 1.05)]):
        extrude_arch_wall(f"DistantPavilionArch_{idx_v}", 13.45, vy, 5.2, vh, 0.48, vr, vh * 0.44, plaster_warm, 0.018, col=props_objs)
        add_box(f"DistantPavilionCornice_{idx_v}", (13.45, vy, vh + 0.06), (0.64, 5.42, 0.11), stone_cap, 0.014, col=props_objs)
        add_box(f"DistantPavilionRoof_{idx_v}", (13.45, vy, vh + 0.15), (0.56, 5.34, 0.07), plaster_warm, 0.010, col=props_objs)
        # 拱廊后方精致胡桃木凉架梁增加剪影层次
        for b_i in range(4):
            add_box(f"DistantPergolaBeam_{idx_v}_{b_i}", (14.25, vy - 1.8 + b_i * 1.2, vh - 0.16), (1.35, 0.14, 0.16), walnut_deep, 0.008, col=props_objs)

    # === 8. 黄金时刻地中海光照系统（温暖低角度斜阳 + 清透偏冷天光） ===
    # 主太阳光：从东侧庭院 (+X) 偏前斜射入长廊，仰角 26°，方位斜 28°，透过老橄榄树投射绝美斑驳树影！
    sun_data = bpy.data.lights.new("MediterraneanSun", type="SUN")
    sun_data.energy = 6.8
    sun_data.color = (1.0, 0.87, 0.69)
    sun_data.angle = math.radians(1.5)
    sun_obj = bpy.data.objects.new("MediterraneanSun", sun_data)
    # Blender Sun 默认沿 -Z 照射；让它从 (+X, +Y, +Z) 射向 (-X, -Y, -Z)
    sun_dir = Vector((-0.86, -0.34, -0.42)).normalized()
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(sun_obj)

    # 世界天空环境光（使用手绘天空画幕 + 偏冷天光补光，形成大师级冷暖影调！）
    world = bpy.data.worlds.new("MediterraneanWorld")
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
    # 微微偏向清透天蓝让阴影保持高雅微冷调
    hue = wn.new("ShaderNodeMix")
    hue.data_type = "RGBA"
    hue.blend_type = "MULTIPLY"
    hue.inputs["Factor"].default_value = 0.25
    hue.inputs[7].default_value = (0.82, 0.91, 1.0, 1.0)
    wl.new(env.outputs["Color"], hue.inputs[6])
    wl.new(hue.outputs[2], bg.inputs["Color"])
    wl.new(bg.outputs["Background"], out_w.inputs["Surface"])

    # 保存母版 .blend（便于后续随时调优）
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "corridor-master.blend"))

    # === 9. 先渲染一张离线高保真 Cycles 预览图（直接对照效果图 3 & 4 验证光影与构图！） ===
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 28.0
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    sc.collection.objects.link(cam_obj)
    cam_obj.location = Vector((-0.10, 1.8, 1.58))
    look_vec = Vector((0.15, 16.0, 1.50)) - cam_obj.location
    cam_obj.rotation_euler = look_vec.to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam_obj
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 760
    sc.render.filepath = str(OUT / "corridor-offline-preview.png")
    t0 = time.monotonic()
    bpy.ops.render.render(write_still=True)
    print(f"OFFLINE_PREVIEW_OK: {round(time.monotonic() - t0, 1)}s", flush=True)

    # === 10. 烘焙 4 张 2K 高清光照+材质图集并导出干净 GLB ===
    def prepare_group_for_bake(objs, group_name):
        """应用修改器、合并为单网格并做高质量 Smart UV 展开，确保烘焙零重叠高密度。"""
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
        # 创建干净的烘焙 UV 层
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

    def bake_and_export(merged, group_name, res=2048):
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

        # 通过 Scene 的 AgX 色彩管理保存为显示参考图，再做极轻的艺术微调保存为高质量 JPG
        png_path = OUT / f"{group_name}.png"
        jpg_path = OUT / f"{group_name}.jpg"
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

        # 清理多余 UV 层只保留 BAKE_UV 导出纯净 GLB
        for u in list(merged.data.uv_layers):
            if u.name != "BAKE_UV":
                merged.data.uv_layers.remove(u)
        merged.data.uv_layers.active = merged.data.uv_layers["BAKE_UV"]
        merged.data.materials.clear()
        glb_path = OUT / f"{group_name}.glb"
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

    # 先导出独立动态透明植物（在烘焙前不破坏其原始 UV 与材质！2.5 已彻底移除 water.glb 导出）
    bpy.ops.object.select_all(action="DESELECT")
    for o in foliage_objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / "foliage.glb"),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
    )
    print(f"EXPORTED foliage.glb ({(OUT / 'foliage.glb').stat().st_size // 1024}KB)", flush=True)

    # 将 4 个建筑静态组烘焙导出（保持植物在场景中参与完整阴影投射！）
    sc.cycles.samples = 48  # 48 samples + OptiX + OIDN 在 2K 烘焙上速度极快且纯净无噪
    groups_manifest = {}
    for gname, glist, res in [
        ("floor", floor_objs, 2048),
        ("walls", wall_objs, 2048),
        ("roof", roof_objs, 2048),
        ("props", props_objs, 2048),
    ]:
        merged = prepare_group_for_bake(glist, gname)
        info = bake_and_export(merged, gname, res=res)
        if info:
            groups_manifest[gname] = info

    manifest = {
        "period": 30,
        "groups": groups_manifest,
        "foliage": "foliage.glb",
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("CORRIDOR_PIPELINE_COMPLETE", flush=True)


def build_arched_doors():
    """单独精雕五扇拱形实体艺术门（严丝合缝匹配 r=0.96m, spring=2.04m 圆拱门洞，绕合页原点旋转）。"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene

    walnut = make_pbr_mat("DoorWalnut", "4C2E1B", rough=0.42, pbr_folder="Wood094", scale=(1.2, 1.2, 1.2), tex_mix=0.65)
    brass = make_pbr_mat("DoorBrass", "C49E5E", rough=0.28, metal=0.90)

    # 门扇局部坐标约定：
    # - 合页转轴在局部 X = 0（绕 Blender Z 轴 = Three.js Y 轴旋转！）
    # - 门宽沿 +X 延伸（0 .. W = 1.90m），厚度沿 Y（-0.036 .. +0.036），高度沿 Z（0 .. 2.98m）
    # - 顶部为优雅圆拱（半径 r = 0.95m，起拱高度 spring = 2.03m），严丝合缝嵌在圆拱木套框里！
    W = 1.90
    r = W * 0.50  # 0.95m
    spring = 2.03
    thick = 0.072
    frame_w = 0.088
    segs = 32

    def arch_profile(rad, sp, cx):
        pts = [(cx - rad, 0.0), (cx - rad, sp)]
        for i in range(1, segs):
            a = math.pi - i * math.pi / segs
            pts.append((cx + rad * math.cos(a), sp + rad * math.sin(a)))
        pts.extend([(cx + rad, sp), (cx + rad, 0.0)])
        return pts

    cx = W * 0.5  # 门中心 X = 0.95

    def make_door_glb(slug):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        # 重建基础材质
        w_mat = make_pbr_mat("DoorWalnut", "4A2D1A", rough=0.45, pbr_folder="Wood094", scale=(1.2, 1.2, 1.2), tex_mix=0.65)
        b_mat = make_pbr_mat("DoorBrass", "C7A05C", rough=0.28, metal=0.90)

        # 正反两面原画材质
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

        front_mat = art_mat(f"DoorFront_{slug}", DOORS_IMG / f"{slug}.jpg")
        back_mat = art_mat(f"DoorBack_{slug}", DOORS_IMG / f"{slug}.jpg")

        objs = []
        # 1. 实体拱形深胡桃木外框（凹槽画框结构）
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
        # 底部横档
        bm.faces.new((of[0], ob[0], ob[-1], of[-1]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me_f = bpy.data.meshes.new(f"DoorFrame_{slug}")
        bm.to_mesh(me_f)
        bm.free()
        o_f = bpy.data.objects.new(f"DoorFrame_{slug}", me_f)
        bpy.context.scene.collection.objects.link(o_f)
        o_f.data.materials.append(w_mat)
        objs.append(o_f)

        # 底部加厚木门槛横档（保护画芯底部）
        o_bot = add_box(f"DoorKick_{slug}", (cx, 0.0, 0.055), (W - 0.02, thick, 0.11), w_mat, 0.006)
        objs.append(o_bot)

        # 2. 凹陷艺术画芯（正反两面均按各自法线观看方向严格正向展开 UV，彻底杜绝文字左右镜像！）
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

        # Blender +Y 面（朝向 -Z，从 +Y 看时左->右是 +X->-X，故 flip_u=True；或 Three.js 中转 +90° 后朝 -X，左是 +Z 即 X=0，右是 -Z 即 X=W，故 flip_u=False！）
        # 严格按 Three.js 视向：
        # - +Y 面（Three.js -Z 面）：从 -Z 看向 +Z，左是 +X(W)，右是 -X(0) -> flip_u=True！
        #   等下，校验绕 Y 转 +90°：+X 转到 -Z，-Z 转到 -X。站在 -X 看向 +X（看东门）：你的左手是 -Z（门 X=W），你的右手是 +Z（门 X=0）！
        #   所以无论转多少度，从刚体法线外侧看 +Y 面，左手永远是 +X(W)，右手永远是 0！因此 +Y 面必须 flip_u=True！
        # - -Y 面（Three.js +Z 面）：从 +Z 看向 -Z，左手永远是 0，右手永远是 +X(W)！因此 -Y 面必须 flip_u=False！
        objs.append(make_panel(f"DoorArtFront_{slug}", thick * 0.34, True, front_mat))
        objs.append(make_panel(f"DoorArtBack_{slug}", -thick * 0.34, False, back_mat))

        # 3. 复古修长黄铜长拉手（前后双面，呼应效果图 3 的典雅长黄铜拉手！）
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

        # 4. 3 枚立体黄铜合页（装在 X = 0 转轴处）
        for hz in (0.34, 1.12, 1.88):
            bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.016, depth=0.14, location=(0.0, thick * 0.45, hz))
            hg = bpy.context.object
            hg.name = f"Hinge_{hz}"
            hg.data.materials.append(b_mat)
            objs.append(hg)

        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        out_path = OUT_DOORS / f"door_{slug}.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(out_path),
            export_format="GLB",
            use_selection=True,
            export_animations=False,
            export_materials="EXPORT",
            export_texcoords=True,
            export_normals=True,
        )
        print(f"DOOR_EXPORTED: {out_path.name} ({out_path.stat().st_size // 1024}KB)", flush=True)

    for slug in ("lab", "work", "courtyard", "notes", "about"):
        make_door_glb(slug)


if __name__ == "__main__":
    corridor_only = "--corridor-only" in sys.argv
    build_corridor()
    if not corridor_only:
        build_arched_doors()
    print("STAGE2_CORRIDOR_ONLY_DONE" if corridor_only else "STAGE2_ALL_DONE")
