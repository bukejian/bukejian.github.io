"""Rizet Ngan · Spatial Experience 2.8
Work 项目案例室（沉稳暖洞石×烟熏胡桃木建筑级重塑）与 About 个人品牌展厅（本人新造型主角升级）
Blender 5.2 Cycles OptiX 建模、离线对照渲染与 WebGL 烘焙流水线。

严格资产保护规则：
- 绝不覆写历史 *-v24-master.blend / *-v24-offline.png 母版！
- 独立输出 scenes/work/work-v28-master.blend、work-v28-offline.png 及 scenes/about/about-v28-master.blend、about-v28-offline.png。
- 严格保持外墙边界与门洞位置不变，严格保留所有既有交互网格名称：
  Work: Exhibit__actape / Exhibit__snug / Exhibit__ai-workflow-delivery / WorkProcessSketch
  About: Exhibit__about / Exhibit__about-timeline / Exhibit__about-craft / Exhibit__about-contact

用法：E:\\个人网站\\rizet-e2-blender-env\\Scripts\\python.exe scripts/build_v28_work_and_about.py [work|about|all]
"""
from pathlib import Path
import sys
import math
import time
import json
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEX = ROOT / "assets" / "textures"
FOLIAGE = ROOT / "assets" / "foliage"
LAB_ART = ROOT / "assets" / "lab-art"
ROOMS_V24 = ROOT / "assets" / "rooms-v24"
ROOMS_V28 = ROOT / "assets" / "rooms-v28"
SKY_IMG = ROOT / "assets" / "sky" / "mediterranean-sky-dome.jpg"


def srgb_to_linear(hex_str: str):
    vals = []
    for i in (0, 2, 4):
        c = int(hex_str[i:i + 2], 16) / 255.0
        vals.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(vals)


def init_cycles(exposure=0.16):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 56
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
    except Exception:
        pass
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        sc.view_settings.view_transform = "Filmic"
    sc.view_settings.exposure = exposure
    sc.view_settings.gamma = 1.0

    world = bpy.data.worlds.new("RoomV28World")
    sc.world = world
    world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    wn.clear()
    ow = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.80
    env = wn.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(SKY_IMG), check_existing=True)
    wl.new(env.outputs["Color"], bg.inputs["Color"])
    wl.new(bg.outputs["Background"], ow.inputs["Surface"])
    return sc


def make_pbr(name, hex_col, rough=0.88, metal=0.0, pbr_folder=None, custom_tex=None,
             scale=(0.6, 0.6, 0.6), bump=0.26, mix_f=0.48, noise_var=0.09):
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
    noise.inputs["Scale"].default_value = 2.4
    noise.inputs["Detail"].default_value = 8.0
    ls.new(tc.outputs["Object"], noise.inputs["Vector"])
    rmp = ns.new("ShaderNodeValToRGB")
    rmp.color_ramp.elements[0].position = 0.25
    rmp.color_ramp.elements[0].color = (1 - noise_var, 1 - noise_var * 0.9, 1 - noise_var * 0.75, 1)
    rmp.color_ramp.elements[1].position = 0.78
    rmp.color_ramp.elements[1].color = (1 + noise_var * 0.65, 1 + noise_var * 0.55, 1 + noise_var * 0.4, 1)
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
            bmp.inputs["Distance"].default_value = 0.012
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


def make_img_mat(name, path, rough=0.84):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    ns = m.node_tree.nodes
    ls = m.node_tree.links
    pr = ns.get("Principled BSDF")
    pr.inputs["Roughness"].default_value = rough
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
    pr.inputs["Roughness"].default_value = 0.70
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


def make_glow(name, hex_col, strength=4.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    pr = m.node_tree.nodes.get("Principled BSDF")
    rgb = (*srgb_to_linear(hex_col), 1.0)
    pr.inputs["Base Color"].default_value = rgb
    pr.inputs["Emission Color"].default_value = rgb
    pr.inputs["Emission Strength"].default_value = strength
    return m


def box(name, loc, dims, mat, bevel=0.008, rot=(0, 0, 0), col=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler = Euler(rot, "XYZ")
    o.data.materials.append(mat)
    if bevel and min(dims) > 0.009:
        bv = o.modifiers.new("Bevel", "BEVEL")
        bv.width = min(bevel, min(dims) * 0.24)
        bv.segments = 2
        o.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    if col is not None:
        col.append(o)
    return o


def cyl(name, loc, r, depth, mat, rot=(0, 0, 0), verts=24, col=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc)
    o = bpy.context.object
    o.name = name
    o.rotation_euler = Euler(rot, "XYZ")
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    if col is not None:
        col.append(o)
    return o


def quad_x(name, center, wy, hz, mat, tilt=0.0, col=None):
    cx, cy, cz = center
    up = Vector((-math.sin(tilt), 0.0, math.cos(tilt)))
    right = Vector((0.0, 1.0, 0.0))
    hw, hh = wy * 0.5, hz * 0.5
    c = Vector((cx, cy, cz))
    vs = [c - right * hw - up * hh, c + right * hw - up * hh, c + right * hw + up * hh, c - right * hw + up * hh]
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    bvs = [bm.verts.new(v) for v in vs]
    f = bm.faces.new(bvs)
    for loop, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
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
    vs = [bm.verts.new((-w * 0.5, 0, 0)), bm.verts.new((w * 0.5, 0, 0)), bm.verts.new((w * 0.5, 0, h)), bm.verts.new((-w * 0.5, 0, h))]
    f = bm.faces.new(vs)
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


def add_point_light(name, loc, energy, color=(1.0, 0.85, 0.62), radius=0.14):
    ld = bpy.data.lights.new(name, type="POINT")
    ld.energy = energy
    ld.color = color
    ld.shadow_soft_size = radius
    lo = bpy.data.objects.new(name, ld)
    lo.location = loc
    bpy.context.scene.collection.objects.link(lo)


def add_area_light(name, loc, rot, sx, sy, energy, color=(1.0, 0.92, 0.78)):
    ld = bpy.data.lights.new(name, type="AREA")
    ld.shape = "RECTANGLE"
    ld.size = sx
    ld.size_y = sy
    ld.energy = energy
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    lo.location = loc
    lo.rotation_euler = Euler(rot, "XYZ")
    bpy.context.scene.collection.objects.link(lo)


def bake_room_v28(sc, room_id, arch_objs, furn_objs, roof_objs, direct_objs, cam_cfg):
    out_dir = ROOT / "scenes" / room_id
    out_dir.mkdir(parents=True, exist_ok=True)

    # 独立保存 2.8 母版，绝不覆写任何历史 *-v24-master.blend！
    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / f"{room_id}-v28-master.blend"))

    # 同机位离线渲染（sensor_fit='VERTICAL' 与 WebGL FOV 100% 一致）
    cd = bpy.data.cameras.new(f"{room_id}V28Cam")
    cd.sensor_fit = "VERTICAL"
    cd.sensor_height = 24.0
    cd.lens = 24.0 / (2.0 * math.tan(math.radians(cam_cfg["fov"]) * 0.5))
    co = bpy.data.objects.new(f"{room_id}V28Cam", cd)
    sc.collection.objects.link(co)
    cp, ct = cam_cfg["position"], cam_cfg["target"]
    co.location = Vector((cp[0], -cp[2], cp[1]))
    co.rotation_euler = (Vector((ct[0], -ct[2], ct[1])) - co.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = co
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 720
    sc.render.filepath = str(out_dir / f"{room_id}-v28-offline.png")
    t_off = time.monotonic()
    bpy.ops.render.render(write_still=True)
    print(f"V28_OFFLINE {room_id}: {round(time.monotonic() - t_off, 1)}s", flush=True)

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
        m.name = f"{room_id}_{gname}"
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

    def bake_one(merged, gname, res):
        if merged is None:
            return None
        t0 = time.monotonic()
        bpy.ops.object.select_all(action="DESELECT")
        merged.select_set(True)
        bpy.context.view_layer.objects.active = merged
        img = bpy.data.images.new(f"{room_id}_b28_{gname}", res, res, alpha=False, float_buffer=True)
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
        print(f"V28_BAKED {room_id}/{gname} ({res}px, luma={luma:.1f}) in {round(time.monotonic() - t0, 1)}s", flush=True)
        return {"file": glb_p.name, "texture": jpg_p.name, "bytes": glb_p.stat().st_size}

    if direct_objs:
        bpy.ops.object.select_all(action="DESELECT")
        for o in direct_objs:
            if o.name in bpy.data.objects:
                o.select_set(True)
        # WebGL 友好：direct.glb 内图片使用 JPEG/AUTO 兼顾清晰度与轻量化
        bpy.ops.export_scene.gltf(
            filepath=str(out_dir / "direct.glb"), export_format="GLB", use_selection=True,
            export_animations=False, export_materials="EXPORT", export_image_format="AUTO",
            export_texcoords=True, export_normals=True,
        )
        print(f"V28_DIRECT {room_id}: {(out_dir / 'direct.glb').stat().st_size // 1024}KB", flush=True)

    sc.cycles.samples = 48
    groups = {}
    for gname, glist, res in [("architecture", arch_objs, 2048), ("furniture", furn_objs, 2048), ("roof", roof_objs, 1024)]:
        info = bake_one(prep(glist, gname), gname, res)
        if info:
            groups[gname] = info

    manifest = {"room": room_id, "version": "2.8", "groups": groups, "direct": "direct.glb" if direct_objs else None, "camera": cam_cfg}
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"V28_ROOM_DONE: {room_id}", flush=True)


# ==================== 1. WORK 2.8 — 沉稳暖洞石×烟熏胡桃木项目案例档案室 ====================

def build_v28_work():
    """Work 2.8 美术重塑：告别 2.4 惨白单薄感，打造沉稳建筑石主墙 + 烟熏胡桃木护墙/顶梁 + 哑光古铜展陈轨道与射灯 + 深炭眉带三联深度案例展面。"""
    sc = init_cycles(exposure=0.14)
    yc = 10.0

    # 沉稳建筑色板（暖灰洞石主墙 + 暖砂赭石侧墙 + 深烟熏胡桃 + 哑光古铜 + 暖灰石地板）
    west_stone_wall = make_pbr("WorkV28WestStone", "BDB4A4", rough=0.88, pbr_folder="Plaster001", scale=(0.50, 0.50, 0.50), bump=0.30, mix_f=0.48, noise_var=0.10)
    south_ochre_wall = make_pbr("WorkV28SouthOchre", "C9B79B", rough=0.90, pbr_folder="Plaster001", scale=(0.52, 0.52, 0.52), bump=0.28, mix_f=0.45, noise_var=0.10)
    north_warm_wall = make_pbr("WorkV28NorthWarm", "D7D0C3", rough=0.92, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.24, mix_f=0.40, noise_var=0.08)
    ceil_plaster = make_pbr("WorkV28Ceil", "E8E3D8", rough=0.94, pbr_folder="Plaster001", scale=(0.45, 0.45, 0.45), bump=0.16, mix_f=0.32)
    floor_stone = make_pbr("WorkV28Floor", "D2CBC0", rough=0.66, custom_tex=TEX / "travertine-warm.jpg", scale=(0.72, 0.72, 0.72), mix_f=0.56, noise_var=0.07)
    walnut = make_pbr("WorkV28Walnut", "5E4433", rough=0.42, pbr_folder="Wood094", scale=(0.78, 0.78, 0.78), bump=0.22, mix_f=0.65, noise_var=0.08)
    walnut_dark = make_pbr("WorkV28WalnutDark", "473427", rough=0.46, pbr_folder="Wood094", scale=(0.85, 0.85, 0.85), bump=0.24, mix_f=0.68, noise_var=0.07)
    bronze = make_pbr("WorkV28Bronze", "AC8B5C", rough=0.28, metal=0.90, noise_var=0.04)
    charcoal_metal = make_pbr("WorkV28Charcoal", "32302D", rough=0.42, metal=0.65, noise_var=0.04)
    terra = make_pbr("WorkV28Terra", "9C4C3C", rough=0.80, pbr_folder="Plaster001", scale=(1.1, 1.1, 1.1), bump=0.22, mix_f=0.42)
    sage_accent = make_pbr("WorkV28Sage", "748168", rough=0.82, noise_var=0.05)
    cobalt_accent = make_pbr("WorkV28Cobalt", "2B529E", rough=0.55, noise_var=0.04)
    spot_glow = make_glow("WorkV28SpotGlow", "FFE9BF", strength=5.0)
    olive_m = make_alpha_mat("WorkV28Olive", FOLIAGE / "olive-branch.png")
    spread_m = make_img_mat("WorkV28Spread", LAB_ART / "sketchbook-spread.jpg", rough=0.86)

    m_actape = make_img_mat("WorkV28Actape", ROOMS_V28 / "work-v28-actape.png", rough=0.84)
    m_snug = make_img_mat("WorkV28Snug", ROOMS_V28 / "work-v28-snug.png", rough=0.84)
    m_wf = make_img_mat("WorkV28Workflow", ROOMS_V28 / "work-v28-workflow.png", rough=0.84)

    arch, furn, roof, direct = [], [], [], []

    # 地板（严格保持 2.4 外边界）
    for ix in range(5):
        for iy in range(6):
            box(f"WFloor_{ix}_{iy}", (-6.7 + ix * 0.98, yc - 2.45 + iy * 0.98, -0.02), (0.972, 0.972, 0.04), floor_stone, 0.004, col=arch)

    # 墙体 + 顶部长条洗墙采光天窗（严格保持建筑外围边界与门洞位置不变）
    box("WWestWall", (-7.18, yc, 1.81), (0.28, 5.90, 3.62), west_stone_wall, 0.012, col=arch)
    box("WSouthWall", (-4.75, yc - 2.92, 1.81), (4.90, 0.24, 3.62), south_ochre_wall, 0.012, col=arch)
    box("WNorthWall", (-4.75, yc + 2.92, 1.81), (4.90, 0.24, 3.62), north_warm_wall, 0.012, col=arch)

    # 西主墙下方烟熏胡桃木建筑护墙矮裙 + 古铜压顶线脚（大幅增强空间纵深与高级感）
    box("WWestDadoPanel", (-7.02, yc, 0.36), (0.045, 5.66, 0.72), walnut, 0.006, col=arch)
    box("WWestDadoCap", (-7.00, yc, 0.735), (0.068, 5.68, 0.028), bronze, 0.004, col=arch)
    # 西墙四根精致垂向胡桃木分格柱，框出三联项目案例展位
    for py_pil in (yc - 2.38, yc - 0.77, yc + 0.77, yc + 2.38):
        box(f"WWestPilaster_{py_pil:.2f}", (-7.02, py_pil, 1.88), (0.048, 0.068, 2.26), walnut_dark, 0.005, col=arch)

    # 屋顶与三道深胡桃木建筑顶梁（与 Lab / Notes / About 统一建筑语汇）
    box("WRoofMain", (-3.95, yc, 3.66), (3.40, 5.95, 0.16), ceil_plaster, 0.0, col=roof)
    box("WRoofSkylightLip", (-5.66, yc, 3.56), (0.14, 5.90, 0.34), ceil_plaster, 0.010, col=roof)
    box("WRoofSkylightBack", (-7.10, yc, 3.74), (0.28, 5.90, 0.22), ceil_plaster, 0.010, col=roof)
    for by in (yc - 1.72, yc, yc + 1.72):
        box(f"WBeam_{by:.2f}", (-4.75, by, 3.46), (4.85, 0.19, 0.22), walnut, 0.010, col=roof)

    # 连续哑光古铜展陈顶轨 + 三组建筑射灯
    box("WGalleryTrack", (-6.96, yc, 2.86), (0.036, 4.92, 0.032), bronze, 0.003, col=furn)
    box("WSpotRail", (-5.95, yc, 3.24), (0.042, 4.40, 0.034), charcoal_metal, 0.004, col=roof)
    for py_s in (yc - 1.54, yc, yc + 1.54):
        cyl(f"WSpotCan_{py_s:.2f}", (-6.02, py_s, 3.12), 0.048, 0.14, charcoal_metal, (0.0, 0.52, 0.0), verts=20, col=roof)
        cyl(f"WSpotRing_{py_s:.2f}", (-6.06, py_s, 3.06), 0.046, 0.018, bronze, (0.0, 0.52, 0.0), verts=20, col=roof)
        cyl(f"WSpotBulb_{py_s:.2f}", (-6.07, py_s, 3.05), 0.034, 0.012, spot_glow, (0.0, 0.52, 0.0), verts=16, col=roof)

    # 西主墙三联博物馆级项目深度案例展板（保留实体绑定名称 Exhibit__actape / Exhibit__snug / Exhibit__ai-workflow-delivery）
    boards = [
        ("Exhibit__actape",               yc - 1.54, m_actape),
        ("Exhibit__snug",                 yc + 0.00, m_snug),
        ("Exhibit__ai-workflow-delivery", yc + 1.54, m_wf),
    ]
    bw, bh = 1.20, 1.54
    for nm, py, pmat in boards:
        # 厚实深胡桃木外框 + 古铜极细内边
        box(f"Frame_{nm}", (-7.00, py, 1.90), (0.056, bw + 0.082, bh + 0.082), walnut_dark, 0.006, col=furn)
        box(f"Inlay_{nm}", (-6.982, py, 1.90), (0.022, bw + 0.024, bh + 0.024), bronze, 0.002, col=furn)
        quad_x(nm, (-6.968, py, 1.90), bw, bh, pmat, col=direct)
        # 顶部两条细古铜挂杆连至展陈顶轨
        for dy_r in (-bw * 0.32, bw * 0.32):
            cyl(f"HangRod_{nm}_{dy_r:.2f}", (-6.97, py + dy_r, 2.76), 0.006, 0.22, bronze, verts=10, col=furn)

    # 中央低矮建筑过程档案长桌（胡桃木厚台面 + 双洞石立柱 + 古铜连接撑 + 材质体块 + 可点击过程手稿 WorkProcessSketch）
    tx_w = -5.36
    box("ArchiveTableTop", (tx_w, yc, 0.72), (0.76, 2.38, 0.052), walnut, 0.008, col=furn)
    box("ArchiveTableRim", (tx_w, yc, 0.69), (0.70, 2.32, 0.016), bronze, 0.003, col=furn)
    for dy_t in (-0.90, 0.90):
        box(f"ArchiveTableLeg_{dy_t:.2f}", (tx_w, yc + dy_t, 0.34), (0.58, 0.15, 0.68), floor_stone, 0.010, col=furn)
    cyl("ArchiveCrossBar", (tx_w, yc, 0.24), 0.016, 1.80, bronze, (math.pi * 0.5, 0.0, 0.0), verts=14, col=furn)

    # 桌面材质与架构小样体块（含品牌四色：洞石 / 陶土 / 橄榄绿 / 宝蓝点睛 / 古铜圆柱）
    box("SampleBlockStone", (tx_w - 0.08, yc - 0.80, 0.825), (0.19, 0.19, 0.16), floor_stone, 0.006, (0, 0, 0.18), furn)
    box("SampleBlockTerra", (tx_w + 0.11, yc - 0.58, 0.795), (0.15, 0.15, 0.10), terra, 0.005, (0, 0, -0.22), furn)
    box("SampleBlockSage", (tx_w - 0.07, yc - 0.44, 0.780), (0.12, 0.19, 0.07), sage_accent, 0.004, (0, 0, 0.08), furn)
    box("SampleBlockCobalt", (tx_w + 0.14, yc + 0.56, 0.772), (0.11, 0.16, 0.05), cobalt_accent, 0.004, (0, 0, 0.14), furn)
    cyl("SampleBronzeCylinder", (tx_w - 0.04, yc + 0.78, 0.825), 0.068, 0.16, bronze, verts=24, col=furn)
    # 细古铜建筑比例尺
    box("ScaleRuler", (tx_w + 0.24, yc + 0.02, 0.754), (0.024, 0.34, 0.008), bronze, 0.002, (0, 0, 0.09), furn)

    # 中央摊开过程手稿与项目目录索引册（保留对象名 WorkProcessSketch 供点击直开项目目录台）
    box("SketchPadBase", (tx_w - 0.02, yc, 0.750), (0.42, 0.54, 0.010), walnut_dark, 0.002, col=furn)
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new((tx_w - 0.20, yc - 0.25, 0.758)), bm.verts.new((tx_w + 0.16, yc - 0.25, 0.758)),
          bm.verts.new((tx_w + 0.16, yc + 0.25, 0.758)), bm.verts.new((tx_w - 0.20, yc + 0.25, 0.758))]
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

    # 入口偏东观展木石长凳 + 墙角红陶橄榄盆景
    box("GalleryBenchTop", (-3.80, yc, 0.43), (0.44, 1.62, 0.065), walnut, 0.010, col=furn)
    for dy_b in (-0.58, 0.58):
        box(f"GalleryBenchLeg_{dy_b:.2f}", (-3.80, yc + dy_b, 0.20), (0.38, 0.14, 0.40), floor_stone, 0.010, col=furn)
    lathed_pot("WorkCornerPot", (-6.32, yc - 2.36, 0.0), 0.26, 0.58, terra, furn)
    for k in range(3):
        add_foliage_cluster(f"WorkPlantLeaf_{k}", (-6.32, yc - 2.36, 0.48), 0.88, 1.04, (0.14, 0, k * 2.1), olive_m, direct)

    # 收敛克制的自然斜阳 + 天窗柔光 + 三联美术馆定点洗墙暖灯（杜绝过曝惨白！）
    sun = bpy.data.lights.new("WorkSun", type="SUN")
    sun.energy = 6.2
    sun.color = (1.0, 0.88, 0.68)
    sun.angle = math.radians(1.8)
    so = bpy.data.objects.new("WorkSun", sun)
    so.rotation_euler = Vector((-0.52, 0.34, -0.78)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)
    add_area_light("SkylightWash", (-6.35, yc, 3.55), (0.0, 0.12, 0.0), 0.85, 5.2, 155.0, (0.95, 0.96, 1.0))
    for py_s in (yc - 1.54, yc, yc + 1.54):
        add_point_light(f"WorkSpot_{py_s:.1f}", (-6.12, py_s, 2.92), 48.0, (1.0, 0.90, 0.72), 0.20)

    bake_room_v28(sc, "work", arch, furn, roof, direct, {"position": [-2.68, 1.56, -10.0], "target": [-6.90, 1.52, -10.0], "fov": 56})


# ==================== 2. ABOUT 2.8 — 本人新造型主角个人品牌展厅 ====================

def build_v28_about():
    """About 2.8：保留广受好评的陶土红主墙、木梁天窗与树影，主角更换为本人新造型欧漫肖像大画幅 + 精炼左右成长与能力双展板。"""
    sc = init_cycles(exposure=0.22)
    yc = 28.0

    terra_wall = make_pbr("AboutTerraWall", "944A39", rough=0.92, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.32, mix_f=0.42, noise_var=0.11)
    ivory_plaster = make_pbr("AboutIvory", "EFECE5", rough=0.92, pbr_folder="Plaster001", scale=(0.5, 0.5, 0.5), bump=0.24, mix_f=0.40)
    stone = make_pbr("AboutStone", "E0DBD1", rough=0.66, custom_tex=TEX / "travertine-warm.jpg", scale=(0.75, 0.75, 0.75), mix_f=0.52)
    walnut = make_pbr("AboutWalnut", "654937", rough=0.44, pbr_folder="Wood094", scale=(0.75, 0.75, 0.75), bump=0.20, mix_f=0.64)
    bronze = make_pbr("AboutBronze", "AC8B5C", rough=0.28, metal=0.90, noise_var=0.04)
    linen = make_pbr("AboutLinen", "ECE6DA", rough=0.92, pbr_folder="Plaster001", scale=(2.5, 2.5, 2.5), bump=0.10, mix_f=0.28)
    terra_pot = make_pbr("AboutPot", "A85942", rough=0.84, pbr_folder="Plaster001", scale=(1.2, 1.2, 1.2), bump=0.22, mix_f=0.40)
    olive_m = make_alpha_mat("AboutOlive", FOLIAGE / "olive-branch.png")

    m_hero = make_img_mat("MatAboutHeroV28", ROOMS_V28 / "about-portrait-hero.png", rough=0.82)
    m_time = make_img_mat("MatAboutStoryV28", ROOMS_V28 / "about-story-plate.png", rough=0.84)
    m_craft = make_img_mat("MatAboutCapV28", ROOMS_V28 / "about-capability-plate.png", rough=0.84)
    m_letter = make_img_mat("MatAboutLetter", ROOMS_V24 / "about-contact-letter.png", rough=0.82)

    arch, furn, roof, direct = [], [], [], []

    # 地板（严格保持边界）
    for ix in range(5):
        for iy in range(6):
            box(f"AFloor_{ix}_{iy}", (-6.7 + ix * 0.98, yc - 2.45 + iy * 0.98, -0.02), (0.972, 0.972, 0.04), stone, 0.004, col=arch)

    # 主墙：陶土红矿物质灰泥；侧墙：品牌暖象牙灰泥
    box("AWestWall", (-7.18, yc, 1.81), (0.28, 5.90, 3.62), terra_wall, 0.012, col=arch)
    box("ASouthWall", (-4.75, yc - 2.92, 1.81), (4.90, 0.24, 3.62), ivory_plaster, 0.012, col=arch)
    box("ANorthWall", (-4.75, yc + 2.92, 1.81), (4.90, 0.24, 3.62), ivory_plaster, 0.012, col=arch)
    box("ARoofMain", (-4.75, yc + 0.55, 3.66), (5.05, 4.85, 0.14), ivory_plaster, 0.0, col=roof)
    for by in (yc - 0.8, yc + 0.9, yc + 2.3):
        box(f"ABeam_{by}", (-4.75, by, 3.48), (4.85, 0.19, 0.21), walnut, 0.010, col=roof)

    # 西主墙三段式个人品牌装裱（中央本人肖像主画幅放大为第一视觉主角 1.16 x 1.52，双层胡桃+古铜框）
    wall_panels = [
        ("Exhibit__about-timeline", yc - 1.62, 1.94, 0.88, 1.10, m_time, False),
        ("Exhibit__about",          yc + 0.00, 1.98, 1.16, 1.52, m_hero, True),
        ("Exhibit__about-craft",    yc + 1.62, 1.94, 0.88, 1.10, m_craft, False),
    ]
    for nm, py, pz, pw, ph, pmat, is_hero in wall_panels:
        f_depth = 0.050 if is_hero else 0.036
        f_pad = 0.070 if is_hero else 0.054
        box(f"Frame_{nm}", (-7.01, py, pz), (f_depth, pw + f_pad, ph + f_pad), walnut, 0.006, col=furn)
        if is_hero:
            box("HeroBronzeInlay", (-6.992, py, pz), (0.020, pw + 0.026, ph + 0.026), bronze, 0.002, col=furn)
        # 确保肖像主画幅稳稳位于古铜内衬(-6.982)与胡桃木框(-6.985)之前，杜绝任何微距遮挡
        quad_x(nm, (-6.974 if is_hero else -6.986, py, pz), pw, ph, pmat, col=direct)
        for dy_c in (-pw * 0.30, pw * 0.30):
            box(f"BronzeClip_{nm}_{dy_c:.2f}", (-6.984, py + dy_c, pz + ph * 0.5 + 0.028), (0.024, 0.056, 0.030), bronze, 0.003, col=furn)

    # 西墙下方：细腿镂空烟熏胡桃木边柜
    cx_c = -6.54
    box("AboutCredenzaTop", (cx_c, yc, 0.72), (0.46, 2.76, 0.038), walnut, 0.006, col=furn)
    box("AboutCredenzaLower", (cx_c, yc, 0.26), (0.38, 2.56, 0.028), walnut, 0.005, col=furn)
    for dy_l in (-1.26, -0.42, 0.42, 1.26):
        for dx_l in (-0.17, 0.17):
            cyl(f"CredLeg_{dx_l:.2f}_{dy_l:.2f}", (cx_c + dx_l, yc + dy_l, 0.36), 0.018, 0.72, walnut, verts=14, col=furn)
            cyl(f"CredFoot_{dx_l:.2f}_{dy_l:.2f}", (cx_c + dx_l, yc + dy_l, 0.04), 0.020, 0.08, bronze, verts=14, col=furn)

    # 边柜正中：哑光古铜斜置联系铭牌与手工信纸（Exhibit__about-contact）
    l_tilt = math.radians(24.0)
    box("ContactBronzeTray", (cx_c + 0.03, yc, 0.752), (0.30, 0.62, 0.020), bronze, 0.004, col=furn)
    box("ContactPaperPad", (cx_c - 0.02, yc, 0.88), (0.018, 0.54, 0.40), walnut, 0.003, (0.0, -l_tilt, 0.0), furn)
    quad_x("Exhibit__about-contact", (cx_c - 0.02 + math.cos(l_tilt) * 0.014, yc, 0.88 + math.sin(l_tilt) * 0.014), 0.52, 0.38, m_letter, tilt=l_tilt, col=direct)

    # 边柜左侧：现代主义有机双环石灰岩×古铜雕塑
    sx, sy = cx_c, yc - 0.96
    box("SculptPlinth", (sx, sy, 0.79), (0.24, 0.24, 0.10), stone, 0.008, col=furn)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.135, minor_radius=0.042, major_segments=36, minor_segments=20, location=(sx, sy, 0.99))
    ring_a = bpy.context.object
    ring_a.name = "ModernSculptRingA"
    ring_a.rotation_euler = Euler((math.pi * 0.5, 0.15, 0.42), "XYZ")
    ring_a.scale = (0.82, 1.0, 1.18)
    for p in ring_a.data.polygons:
        p.use_smooth = True
    ring_a.data.materials.append(ivory_plaster)
    furn.append(ring_a)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.092, minor_radius=0.024, major_segments=32, minor_segments=16, location=(sx + 0.02, sy + 0.04, 1.03))
    ring_b = bpy.context.object
    ring_b.name = "ModernSculptRingB"
    ring_b.rotation_euler = Euler((math.pi * 0.45, -0.35, -0.55), "XYZ")
    for p in ring_b.data.polygons:
        p.use_smooth = True
    ring_b.data.materials.append(bronze)
    furn.append(ring_b)

    # 边柜右侧：红陶手工小瓮 + 橄榄枝；南墙角大红陶橄榄盆景
    lathed_pot("AboutDeskVase", (cx_c, yc + 0.98, 0.74), 0.10, 0.24, terra_pot, furn)
    add_foliage_cluster("AboutDeskOlive", (cx_c, yc + 0.98, 0.92), 0.46, 0.52, (0.12, 0.0, 1.2), olive_m, direct)

    lathed_pot("AboutCornerPot", (-6.24, yc - 2.28, 0.0), 0.25, 0.56, terra_pot, furn)
    for k in range(3):
        add_foliage_cluster(f"AboutOliveLeaf_{k}", (-6.24, yc - 2.28, 0.46), 0.86, 1.02, (0.14, 0, k * 2.1), olive_m, direct)

    # 前景右侧：暖白亚麻现代单人休闲椅
    lx_c, ly_c = -4.28, yc + 1.62
    box("LoungeSeat", (lx_c, ly_c, 0.40), (0.68, 0.66, 0.13), linen, 0.040, (0, 0, -2.35), furn)
    box("LoungeBack", (lx_c - 0.19, ly_c + 0.19, 0.70), (0.14, 0.66, 0.48), linen, 0.042, (0, -0.18, -2.35), furn)
    for dx_l, dy_l in [(-0.24, -0.22), (0.24, -0.22), (-0.24, 0.22), (0.24, 0.22)]:
        cyl(f"LoungeLeg_{dx_l}_{dy_l}", (lx_c + dx_l, ly_c + dy_l, 0.18), 0.020, 0.36, walnut, verts=12, col=furn)

    # 天窗外橄榄枝自然斑驳树影
    add_foliage_cluster("AboutGoboA", (-5.5, yc - 2.1, 3.85), 1.8, 1.8, (1.1, 0.2, 0.4), olive_m, direct)

    sun = bpy.data.lights.new("AboutSun", type="SUN")
    sun.energy = 8.4
    sun.color = (1.0, 0.88, 0.68)
    sun.angle = math.radians(1.5)
    so = bpy.data.objects.new("AboutSun", sun)
    so.rotation_euler = Vector((-0.42, 0.66, -0.62)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)
    add_area_light("AboutSkyFill", (-5.1, yc - 2.4, 3.55), (0.35, 0.0, 0.0), 4.2, 1.0, 190.0, (0.94, 0.96, 1.0))
    add_area_light("AboutWallWash", (-5.2, yc, 2.68), (0.0, 0.50, 0.0), 0.8, 4.0, 96.0, (1.0, 0.94, 0.86))
    # 中央肖像主画幅柔和补光，避免高光泛白同时凸显主角立体感
    add_point_light("AboutHeroKey", (-5.75, yc, 2.85), 22.0, (1.0, 0.94, 0.84), 0.28)

    bake_room_v28(sc, "about", arch, furn, roof, direct, {"position": [-2.65, 1.54, -28.0], "target": [-6.85, 1.56, -28.0], "fov": 56})


if __name__ == "__main__":
    arg = sys.argv[1].lower() if len(sys.argv) > 1 else "all"
    if arg in ("work", "all"):
        build_v28_work()
    if arg in ("about", "all"):
        build_v28_about()
    print(f"V28_WORK_ABOUT_COMPLETE: {arg}", flush=True)
