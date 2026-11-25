"""Spatial Experience 2.4 — R3 Notes / A3 About / Work(方案 A) 三大独立空间高保真 Blender 5.2 Cycles OptiX 建模与烘焙管线。
每个房间严格保留 2.3 真实建筑骨架与外围尺寸（绝不改动长廊与房间边界），全面升级材质色板、家具尺度、原创平面展品与实体绑定，
保存独立 *-v24-master.blend 母版，输出 sensor_fit='VERTICAL' 同机位离线渲染对照图，并烘焙高清晰 GLB/JPG。
用法：python build_v24_rooms.py [notes|about|work|all]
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
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEX = ROOT / "assets" / "textures"
FOLIAGE = ROOT / "assets" / "foliage"
LAB_ART = ROOT / "assets" / "lab-art"
ROOMS_V24 = ROOT / "assets" / "rooms-v24"
SKY_IMG = ROOT / "assets" / "sky" / "mediterranean-sky-dome.jpg"


def srgb_to_linear(hex_str: str):
    vals = []
    for i in (0, 2, 4):
        c = int(hex_str[i:i + 2], 16) / 255.0
        vals.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(vals)


def init_cycles(exposure=0.22):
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

    world = bpy.data.worlds.new("RoomV24World")
    sc.world = world
    world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    wn.clear()
    ow = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.88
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


def make_glow(name, hex_col, strength=5.5):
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
    """面向 +X 方向的清晰正向贴图面（tilt > 0 时顶边向 -X 微微后仰，便于展书与倾角铭牌阅读）。"""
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


def bake_room_v24(sc, room_id, arch_objs, furn_objs, roof_objs, direct_objs, cam_cfg):
    out_dir = ROOT / "scenes" / room_id
    out_dir.mkdir(parents=True, exist_ok=True)

    # 保存 2.4 独立 .blend 母版
    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / f"{room_id}-v24-master.blend"))

    # 同机位离线渲染（sensor_fit='VERTICAL' 与 WebGL FOV 100% 一致！）
    cd = bpy.data.cameras.new(f"{room_id}AcceptanceCam")
    cd.sensor_fit = "VERTICAL"
    cd.sensor_height = 24.0
    cd.lens = 24.0 / (2.0 * math.tan(math.radians(cam_cfg["fov"]) * 0.5))
    co = bpy.data.objects.new(f"{room_id}AcceptanceCam", cd)
    sc.collection.objects.link(co)
    cp, ct = cam_cfg["position"], cam_cfg["target"]
    co.location = Vector((cp[0], -cp[2], cp[1]))
    co.rotation_euler = (Vector((ct[0], -ct[2], ct[1])) - co.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = co
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 720
    sc.render.filepath = str(out_dir / f"{room_id}-v24-offline.png")
    t_off = time.monotonic()
    bpy.ops.render.render(write_still=True)
    print(f"V24_OFFLINE {room_id}: {round(time.monotonic() - t_off, 1)}s", flush=True)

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
        img = bpy.data.images.new(f"{room_id}_b_{gname}", res, res, alpha=False, float_buffer=True)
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
        im_p.save(jpg_p, quality=93, optimize=True)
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
        print(f"V24_BAKED {room_id}/{gname} ({res}px, luma={luma:.1f}) in {round(time.monotonic() - t0, 1)}s", flush=True)
        return {"file": glb_p.name, "texture": jpg_p.name, "bytes": glb_p.stat().st_size}

    if direct_objs:
        bpy.ops.object.select_all(action="DESELECT")
        for o in direct_objs:
            if o.name in bpy.data.objects:
                o.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=str(out_dir / "direct.glb"), export_format="GLB", use_selection=True,
            export_animations=False, export_materials="EXPORT", export_image_format="AUTO",
            export_texcoords=True, export_normals=True,
        )
        print(f"V24_DIRECT {room_id}: {(out_dir / 'direct.glb').stat().st_size // 1024}KB", flush=True)

    sc.cycles.samples = 48
    groups = {}
    for gname, glist, res in [("architecture", arch_objs, 2048), ("furniture", furn_objs, 2048), ("roof", roof_objs, 1024)]:
        info = bake_one(prep(glist, gname), gname, res)
        if info:
            groups[gname] = info

    manifest = {"room": room_id, "groups": groups, "direct": "direct.glb" if direct_objs else None, "camera": cam_cfg}
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"V24_ROOM_DONE: {room_id}", flush=True)


# ==================== 1. R3 NOTES — 编辑式阅读工坊（6 本封面朝外独立杂志） ====================

def build_v24_notes():
    """R3 Notes：植物灰绿矿物质灰泥 + 烟熏胡桃木独立书店展架 + 6 本 12° 仰角封面朝外独立杂志 + 哑光古铜细书托。"""
    sc = init_cycles(exposure=0.28)
    yc = 22.0
    # 品牌植物灰绿矿物质灰泥主墙（告别 2.3 冷灰蓝）
    sage_wall = make_pbr("NotesSageWall", "677360", rough=0.92, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.30, mix_f=0.40, noise_var=0.10)
    ivory_ceil = make_pbr("NotesIvoryCeil", "F2F0EB", rough=0.94, pbr_folder="Plaster001", scale=(0.45, 0.45, 0.45), bump=0.16, mix_f=0.32)
    stone = make_pbr("NotesStoneFloor", "E4E0D7", rough=0.62, custom_tex=TEX / "travertine-warm.jpg", scale=(0.75, 0.75, 0.75), mix_f=0.52)
    walnut = make_pbr("NotesWalnut", "6D513E", rough=0.44, pbr_folder="Wood094", scale=(0.75, 0.75, 0.75), bump=0.20, mix_f=0.62)
    bronze = make_pbr("NotesBronze", "AC8B5C", rough=0.30, metal=0.88, noise_var=0.04)
    leather = make_pbr("NotesLeather", "8E5434", rough=0.44, custom_tex=TEX / "cognac-leather.jpg", scale=(1.4, 1.4, 1.4), mix_f=0.62)
    page_cream = make_pbr("MagPageCream", "F4EFE4", rough=0.88, noise_var=0.04)
    ceramic_cup = make_pbr("NotesCeramic", "E6DFD2", rough=0.40, noise_var=0.05)
    glow = make_glow("NotesLampGlow", "FFF0CC", strength=7.5)
    spread_m = make_img_mat("NotesSpread", LAB_ART / "sketchbook-spread.jpg")
    # 留白点缀用少量中性艺术精装书脊
    spine_mats = [make_pbr(f"NSpine_{i}", hx, rough=0.84) for i, hx in enumerate(["EDE7DA", "D8CFC0", "A04D3E", "849176", "3C403D", "B89D76"])]

    arch, furn, roof, direct = [], [], [], []
    # 地板
    for ix in range(5):
        for iy in range(6):
            box(f"NFloor_{ix}_{iy}", (-6.7 + ix * 0.98, yc - 2.45 + iy * 0.98, -0.02), (0.972, 0.972, 0.04), stone, 0.004, col=arch)
    # 墙体（保留南侧自然光高窗）
    box("NWestWall", (-7.18, yc, 1.81), (0.28, 5.90, 3.62), sage_wall, 0.012, col=arch)
    box("NSouthWallL", (-3.60, yc - 2.92, 1.81), (2.55, 0.24, 3.62), sage_wall, 0.012, col=arch)
    box("NSouthWallR", (-6.55, yc - 2.92, 1.81), (1.30, 0.24, 3.62), sage_wall, 0.012, col=arch)
    box("NSouthSill", (-5.40, yc - 2.92, 0.44), (1.25, 0.28, 0.88), sage_wall, 0.012, col=arch)
    box("NSouthHead", (-5.40, yc - 2.92, 3.30), (1.25, 0.28, 0.64), sage_wall, 0.012, col=arch)
    box("NNorthWall", (-4.75, yc + 2.92, 1.81), (4.90, 0.24, 3.62), sage_wall, 0.012, col=arch)
    box("NRoof", (-4.75, yc, 3.66), (5.05, 5.95, 0.14), ivory_ceil, 0.0, col=roof)
    for by in (yc - 1.6, yc, yc + 1.6):
        box(f"NBeam_{by}", (-4.75, by, 3.48), (4.85, 0.20, 0.22), walnut, 0.010, col=roof)

    # 西墙通顶独立出版物展书架（宽 4.7m，3 个等宽展格，底部胡桃木矮柜 + 4 层留白隔板）
    box("LibBaseCab", (-6.78, yc, 0.41), (0.48, 4.72, 0.82), walnut, 0.010, col=furn)
    box("LibCounter", (-6.75, yc, 0.84), (0.54, 4.78, 0.044), walnut, 0.008, col=furn)
    for dy in (-2.32, -0.78, 0.78, 2.32):
        box(f"LibStile_{dy}", (-6.78, yc + dy, 2.08), (0.44, 0.055, 2.48), walnut, 0.006, col=furn)
    box("LibCrown", (-6.76, yc, 3.32), (0.52, 4.78, 0.08), walnut, 0.008, col=furn)

    shelf_zs = [1.46, 2.12, 2.76]
    for si, sz in enumerate(shelf_zs):
        box(f"LibShelf_{si}", (-6.78, yc, sz), (0.42, 4.60, 0.036), walnut, 0.005, col=furn)

    # 在上排 (z=1.48) 与下排 (z=0.86) 三个黄金视平展格内，摆放全部 6 本封面朝外独立杂志（12° 仰角 + 哑光古铜细书托！）
    # 黄金下排（视线正中 z_base=0.862）：三本主打长文与拆解；上排（z_base=1.48）：三本深度笔记与研究
    mag_layout = [
        # (contentId, bay_center_y, shelf_base_z)
        ("essay-chat-to-workbench", yc - 1.55, 0.862),
        ("essay-agent-trust",       yc + 0.00, 0.862),
        ("note-readwise-breakdown", yc + 1.55, 0.862),
        ("note-granola-review",     yc - 1.55, 1.480),
        ("note-cursor-workflow",    yc + 0.00, 1.480),
        ("research-vibe-coding",    yc + 1.55, 1.480),
    ]
    tilt_rad = math.radians(12.0)
    mag_w, mag_h, mag_thick = 0.38, 0.52, 0.026
    for cid, my, mz_base in mag_layout:
        # 哑光古铜细防滑书托与背撑
        box(f"BronzeRail_{cid}", (-6.64, my, mz_base + 0.014), (0.024, mag_w + 0.14, 0.022), bronze, 0.003, col=furn)
        # 实心书体（略微后仰 12° 靠墙，有真实厚度与书页白边）
        cz = mz_base + 0.015 + mag_h * 0.5 * math.cos(tilt_rad)
        cx = -6.72 - mag_h * 0.5 * math.sin(tilt_rad)
        box(f"MagBody_{cid}", (cx - 0.014, my, cz), (mag_thick, mag_w - 0.004, mag_h - 0.004), page_cream, 0.003, (0.0, -tilt_rad, 0.0), furn)
        # 正面超清独立杂志封面（直接命名 Book__<contentId> 让 app.js 自动注册为独立可点击 book 物件！）
        cov_mat = make_img_mat(f"Mat_{cid}", ROOMS_V24 / f"mag-{cid}.png", rough=0.82)
        fx = cx + math.cos(tilt_rad) * 0.004
        fz = cz + math.sin(tilt_rad) * 0.004
        quad_x(f"Book__{cid}", (fx, my, fz), mag_w, mag_h, cov_mat, tilt=tilt_rad, col=direct)

        # 每本杂志一侧只配 3~4 本精装参考书脊，保留充足画廊式呼吸留白！
        side_dir = -1 if my >= yc else 1
        for k in range(3):
            by = my + side_dir * (0.34 + k * 0.052)
            bh = 0.25 + (k % 3) * 0.045
            box(f"RefBook_{cid}_{k}", (-6.76, by, mz_base + bh * 0.5), (0.21, 0.038, bh), spine_mats[(k + int(abs(my))) % len(spine_mats)], 0.003, col=furn)

    # 顶层（z=2.14）与最顶格（z=2.78）摆放克制的少量立书与石器，营造优雅藏书室天际线
    rng = random.Random(2404)
    for si, sz in enumerate([2.14, 2.78]):
        for bay_c in (yc - 1.55, yc, yc + 1.55):
            # 每格只放一小组 6~8 本书 + 留白，不塞满！
            start_y = bay_c - 0.52 + (si * 0.18)
            for bi in range(7):
                bt = rng.uniform(0.036, 0.058)
                bh = rng.uniform(0.24, 0.36)
                box(f"TopBook_{si}_{bay_c:.1f}_{bi}", (-6.74, start_y + bi * 0.062, sz + bh * 0.5), (0.22, bt, bh), spine_mats[(si * 3 + bi) % len(spine_mats)], 0.003, col=furn)

    # 中央圆形胡桃木阅览桌（偏南少许，绝不遮挡视线中轴书架上的 6 本杂志！）
    tx, ty = -4.72, yc - 0.55
    cyl("NotesTableTop", (tx, ty, 0.74), 0.58, 0.046, walnut, verts=36, col=furn)
    cyl("NotesTablePed", (tx, ty, 0.37), 0.078, 0.70, walnut, verts=24, col=furn)
    cyl("NotesTableBase", (tx, ty, 0.02), 0.30, 0.036, walnut, verts=28, col=furn)
    # 桌面摊开手稿与手工陶杯
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new((tx - 0.16, ty - 0.22, 0.770)), bm.verts.new((tx + 0.16, ty - 0.22, 0.770)),
          bm.verts.new((tx + 0.16, ty + 0.22, 0.770)), bm.verts.new((tx - 0.16, ty + 0.22, 0.770))]
    f = bm.faces.new(vs)
    for loop, uv in zip(f.loops, [(0, 0), (0, 1), (1, 1), (1, 0)]):
        loop[uv_l].uv = uv
    me_m = bpy.data.meshes.new("NotesTableSpread")
    bm.to_mesh(me_m)
    bm.free()
    om = bpy.data.objects.new("NotesTableSpread", me_m)
    sc.collection.objects.link(om)
    om.data.materials.append(spread_m)
    direct.append(om)
    cyl("NotesCup", (tx + 0.24, ty - 0.18, 0.805), 0.042, 0.085, ceramic_cup, verts=20, col=furn)

    # 精致黄铜桌面阅读台灯
    lx, ly = tx - 0.22, ty + 0.26
    cyl("NLampBase", (lx, ly, 0.778), 0.068, 0.022, bronze, verts=20, col=furn)
    cyl("NLampStem", (lx, ly, 0.96), 0.010, 0.35, bronze, verts=14, col=furn)
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.145, radius2=0.062, depth=0.125, location=(lx, ly, 1.13))
    sh = bpy.context.object
    sh.data.materials.append(bronze)
    furn.append(sh)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.036, location=(lx, ly, 1.09))
    blb = bpy.context.object
    blb.data.materials.append(glow)
    furn.append(blb)
    add_point_light("NotesReadingLamp", (lx, ly, 1.03), 42.0, (1.0, 0.84, 0.58), 0.12)

    # 焦糖真皮阅读椅（靠桌右侧偏前）
    box("NChairSeat", (tx + 0.62, ty + 0.38, 0.43), (0.50, 0.50, 0.10), leather, 0.032, (0, 0, -2.5), furn)
    box("NChairBack", (tx + 0.78, ty + 0.52, 0.72), (0.10, 0.50, 0.44), leather, 0.032, (0, 0, -2.5), furn)
    for dx_l, dy_l in [(0.44, 0.22), (0.80, 0.22), (0.44, 0.54), (0.80, 0.54)]:
        box(f"NCLeg_{dx_l}_{dy_l}", (tx + dx_l, ty + dy_l, 0.20), (0.038, 0.038, 0.40), walnut, 0.005, col=furn)

    # 自然斜阳 + 书架柔和洗墙暖光（确保 6 本封面朝外杂志明度通透清晰！）
    sun = bpy.data.lights.new("NotesSun", type="SUN")
    sun.energy = 8.4
    sun.color = (1.0, 0.88, 0.68)
    sun.angle = math.radians(1.5)
    so = bpy.data.objects.new("NotesSun", sun)
    so.rotation_euler = Vector((-0.36, 0.80, -0.48)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)
    add_area_light("NotesWinFill", (-5.40, yc - 3.08, 1.95), (-math.pi * 0.5, 0.0, 0.0), 1.4, 2.0, 185.0, (0.90, 0.95, 1.0))
    add_area_light("NotesShelfWash", (-5.45, yc, 2.55), (0.0, 0.55, 0.0), 0.7, 4.2, 130.0, (1.0, 0.94, 0.84))

    bake_room_v24(sc, "notes", arch, furn, roof, direct, {"position": [-2.68, 1.54, -22.25], "target": [-6.75, 1.46, -21.95], "fov": 56})


# ==================== 2. A3 ABOUT — 人文个人品牌展室 ====================

def build_v24_about():
    """A3 About：哑光矿物质陶土红主墙 + 三段编辑挂板 + 细腿镂空胡桃木边柜 + 哑光古铜联系信纸铭牌 + 现代主义有机双环石雕。"""
    sc = init_cycles(exposure=0.25)
    yc = 28.0
    terra_wall = make_pbr("AboutTerraWall", "984D3B", rough=0.92, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.32, mix_f=0.42, noise_var=0.11)
    ivory_plaster = make_pbr("AboutIvory", "F2F0EB", rough=0.92, pbr_folder="Plaster001", scale=(0.5, 0.5, 0.5), bump=0.24, mix_f=0.40)
    stone = make_pbr("AboutStone", "E4E0D7", rough=0.66, custom_tex=TEX / "travertine-warm.jpg", scale=(0.75, 0.75, 0.75), mix_f=0.52)
    walnut = make_pbr("AboutWalnut", "6D513E", rough=0.44, pbr_folder="Wood094", scale=(0.75, 0.75, 0.75), bump=0.20, mix_f=0.62)
    bronze = make_pbr("AboutBronze", "AC8B5C", rough=0.28, metal=0.90, noise_var=0.04)
    linen = make_pbr("AboutLinen", "ECE6DA", rough=0.92, pbr_folder="Plaster001", scale=(2.5, 2.5, 2.5), bump=0.10, mix_f=0.28)
    terra_pot = make_pbr("AboutPot", "A85942", rough=0.84, pbr_folder="Plaster001", scale=(1.2, 1.2, 1.2), bump=0.22, mix_f=0.40)
    olive_m = make_alpha_mat("AboutOlive", FOLIAGE / "olive-branch.png")

    m_brand = make_img_mat("MatAboutBrand", ROOMS_V24 / "about-brand-plate.png", rough=0.84)
    m_time = make_img_mat("MatAboutTimeline", ROOMS_V24 / "about-timeline-plate.png", rough=0.84)
    m_craft = make_img_mat("MatAboutCraft", ROOMS_V24 / "about-craft-plate.png", rough=0.84)
    m_letter = make_img_mat("MatAboutLetter", ROOMS_V24 / "about-contact-letter.png", rough=0.82)

    arch, furn, roof, direct = [], [], [], []
    # 地板
    for ix in range(5):
        for iy in range(6):
            box(f"AFloor_{ix}_{iy}", (-6.7 + ix * 0.98, yc - 2.45 + iy * 0.98, -0.02), (0.972, 0.972, 0.04), stone, 0.004, col=arch)
    # 主墙：陶土红矿物质灰泥；侧墙：品牌暖象牙灰泥
    box("AWestWall", (-7.18, yc, 1.81), (0.28, 5.90, 3.62), terra_wall, 0.012, col=arch)
    box("ASouthWall", (-4.75, yc - 2.92, 1.81), (4.90, 0.24, 3.62), ivory_plaster, 0.012, col=arch)
    box("ANorthWall", (-4.75, yc + 2.92, 1.81), (4.90, 0.24, 3.62), ivory_plaster, 0.012, col=arch)
    # 顶部沿南侧开天窗光槽 + 胡桃木梁
    box("ARoofMain", (-4.75, yc + 0.55, 3.66), (5.05, 4.85, 0.14), ivory_plaster, 0.0, col=roof)
    for by in (yc - 0.8, yc + 0.9, yc + 2.3):
        box(f"ABeam_{by}", (-4.75, by, 3.48), (4.85, 0.19, 0.21), walnut, 0.010, col=roof)

    # 西主墙三段式编辑装裱组合（烟熏胡桃极细边 + 顶部古铜双挂扣，视觉平衡极高！）
    wall_panels = [
        ("Exhibit__about-timeline", yc - 1.48, 1.92, 0.90, 1.12, m_time),
        ("Exhibit__about",          yc + 0.00, 1.94, 1.04, 1.36, m_brand),
        ("Exhibit__about-craft",    yc + 1.48, 1.92, 0.90, 1.12, m_craft),
    ]
    for nm, py, pz, pw, ph, pmat in wall_panels:
        box(f"Frame_{nm}", (-7.02, py, pz), (0.036, pw + 0.055, ph + 0.055), walnut, 0.005, col=furn)
        quad_x(nm, (-6.996, py, pz), pw, ph, pmat, col=direct)
        for dy_c in (-pw * 0.30, pw * 0.30):
            box(f"BronzeClip_{nm}_{dy_c:.2f}", (-6.994, py + dy_c, pz + ph * 0.5 + 0.025), (0.022, 0.052, 0.030), bronze, 0.003, col=furn)

    # 西墙下方：精致细腿镂空烟熏胡桃木边柜（告别 2.3 沉重实心木箱！）
    cx_c = -6.54
    box("AboutCredenzaTop", (cx_c, yc, 0.72), (0.46, 2.66, 0.038), walnut, 0.006, col=furn)
    box("AboutCredenzaLower", (cx_c, yc, 0.26), (0.38, 2.46, 0.028), walnut, 0.005, col=furn)
    for dy_l in (-1.22, -0.42, 0.42, 1.22):
        for dx_l in (-0.17, 0.17):
            cyl(f"CredLeg_{dx_l:.2f}_{dy_l:.2f}", (cx_c + dx_l, yc + dy_l, 0.36), 0.018, 0.72, walnut, verts=14, col=furn)
            cyl(f"CredFoot_{dx_l:.2f}_{dy_l:.2f}", (cx_c + dx_l, yc + dy_l, 0.04), 0.020, 0.08, bronze, verts=14, col=furn)

    # 边柜正中：哑光古铜斜置联系铭牌与手工信纸（Exhibit__about-contact，18° 仰角清晰可读，点击直达 D1 侧边 + 一键复制邮箱！）
    l_tilt = math.radians(24.0)
    box("ContactBronzeTray", (cx_c + 0.03, yc, 0.752), (0.30, 0.62, 0.020), bronze, 0.004, col=furn)
    box("ContactPaperPad", (cx_c - 0.02, yc, 0.88), (0.018, 0.54, 0.40), walnut, 0.003, (0.0, -l_tilt, 0.0), furn)
    quad_x("Exhibit__about-contact", (cx_c - 0.02 + math.cos(l_tilt) * 0.014, yc, 0.88 + math.sin(l_tilt) * 0.014), 0.52, 0.38, m_letter, tilt=l_tilt, col=direct)

    # 边柜左侧：精雕现代主义有机双环石灰岩雕塑（彻底取代 2.3 粗糙方块球头半身像！）
    sx, sy = cx_c, yc - 0.92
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
    lathed_pot("AboutDeskVase", (cx_c, yc + 0.96, 0.74), 0.10, 0.24, terra_pot, furn)
    add_foliage_cluster("AboutDeskOlive", (cx_c, yc + 0.96, 0.92), 0.46, 0.52, (0.12, 0.0, 1.2), olive_m, direct)

    lathed_pot("AboutCornerPot", (-6.24, yc - 2.28, 0.0), 0.25, 0.56, terra_pot, furn)
    for k in range(3):
        add_foliage_cluster(f"AboutOliveLeaf_{k}", (-6.24, yc - 2.28, 0.46), 0.86, 1.02, (0.14, 0, k * 2.1), olive_m, direct)

    # 前景右侧：精致暖白亚麻现代单人休闲椅（带细木脚，更有建筑轻盈感）
    lx_c, ly_c = -4.28, yc + 1.62
    box("LoungeSeat", (lx_c, ly_c, 0.40), (0.68, 0.66, 0.13), linen, 0.040, (0, 0, -2.35), furn)
    box("LoungeBack", (lx_c - 0.19, ly_c + 0.19, 0.70), (0.14, 0.66, 0.48), linen, 0.042, (0, -0.18, -2.35), furn)
    for dx_l, dy_l in [(-0.24, -0.22), (0.24, -0.22), (-0.24, 0.22), (0.24, 0.22)]:
        cyl(f"LoungeLeg_{dx_l}_{dy_l}", (lx_c + dx_l, ly_c + dy_l, 0.18), 0.020, 0.36, walnut, verts=12, col=furn)

    # 天窗外橄榄枝投射自然斑驳树影到陶土红主墙！
    add_foliage_cluster("AboutGoboA", (-5.5, yc - 2.1, 3.85), 1.8, 1.8, (1.1, 0.2, 0.4), olive_m, direct)

    sun = bpy.data.lights.new("AboutSun", type="SUN")
    sun.energy = 8.8
    sun.color = (1.0, 0.88, 0.68)
    sun.angle = math.radians(1.5)
    so = bpy.data.objects.new("AboutSun", sun)
    so.rotation_euler = Vector((-0.42, 0.66, -0.62)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)
    add_area_light("AboutSkyFill", (-5.1, yc - 2.4, 3.55), (0.35, 0.0, 0.0), 4.2, 1.0, 220.0, (0.94, 0.96, 1.0))
    add_area_light("AboutWallWash", (-5.2, yc, 2.65), (0.0, 0.50, 0.0), 0.8, 3.8, 110.0, (1.0, 0.94, 0.86))

    bake_room_v24(sc, "about", arch, furn, roof, direct, {"position": [-2.65, 1.52, -28.0], "target": [-6.85, 1.50, -28.0], "fov": 56})


# ==================== 3. WORK 方案 A — 产品制作过程与项目档案室 ====================

def build_v24_work():
    """Work（方案 A）：产品制作过程与项目档案室（Process & Archive），西墙三联过程减法档案展板 + 中央低矮建筑过程档案长桌。"""
    sc = init_cycles(exposure=0.22)
    yc = 10.0
    plaster = make_pbr("WorkPlaster", "F2F0EB", rough=0.92, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.28, mix_f=0.42, noise_var=0.09)
    ochre_wall = make_pbr("WorkOchre", "E4D3BA", rough=0.92, pbr_folder="Plaster001", scale=(0.5, 0.5, 0.5), bump=0.28, mix_f=0.44, noise_var=0.10)
    stone = make_pbr("WorkStone", "E4E0D7", rough=0.68, custom_tex=TEX / "travertine-warm.jpg", scale=(0.7, 0.7, 0.7), mix_f=0.52)
    walnut = make_pbr("WorkWalnut", "6D513E", rough=0.44, pbr_folder="Wood094", scale=(0.8, 0.8, 0.8), bump=0.20, mix_f=0.62)
    bronze = make_pbr("WorkBronze", "AC8B5C", rough=0.28, metal=0.90, noise_var=0.04)
    terra = make_pbr("WorkTerra", "A04D3E", rough=0.80, pbr_folder="Plaster001", scale=(1.1, 1.1, 1.1), bump=0.22, mix_f=0.40)
    sage_accent = make_pbr("WorkSageBlock", "849176", rough=0.82, noise_var=0.05)
    olive_m = make_alpha_mat("WorkOlive", FOLIAGE / "olive-branch.png")
    spread_m = make_img_mat("WorkSpread", LAB_ART / "sketchbook-spread.jpg")

    m_actape = make_img_mat("WorkArcActape", ROOMS_V24 / "work-archive-actape.png", rough=0.84)
    m_snug = make_img_mat("WorkArcSnug", ROOMS_V24 / "work-archive-snug.png", rough=0.84)
    m_wf = make_img_mat("WorkArcWorkflow", ROOMS_V24 / "work-archive-workflow.png", rough=0.84)

    arch, furn, roof, direct = [], [], [], []
    # 地板
    for ix in range(5):
        for iy in range(6):
            box(f"WFloor_{ix}_{iy}", (-6.7 + ix * 0.98, yc - 2.45 + iy * 0.98, -0.02), (0.972, 0.972, 0.04), stone, 0.004, col=arch)
    # 墙体 + 顶部长条洗墙采光天窗
    box("WWestWall", (-7.18, yc, 1.81), (0.28, 5.90, 3.62), plaster, 0.012, col=arch)
    box("WSouthWall", (-4.75, yc - 2.92, 1.81), (4.90, 0.24, 3.62), ochre_wall, 0.012, col=arch)
    box("WNorthWall", (-4.75, yc + 2.92, 1.81), (4.90, 0.24, 3.62), plaster, 0.012, col=arch)
    box("WRoofMain", (-3.95, yc, 3.66), (3.40, 5.95, 0.16), plaster, 0.0, col=roof)
    box("WRoofSkylightLip", (-5.66, yc, 3.56), (0.14, 5.90, 0.34), plaster, 0.010, col=roof)
    box("WRoofSkylightBack", (-7.10, yc, 3.74), (0.28, 5.90, 0.22), plaster, 0.010, col=roof)

    # 西主墙三联博物馆级项目制作过程档案展板（严格实体绑定 Exhibit__actape / Exhibit__snug / Exhibit__ai-workflow-delivery！）
    boards = [
        ("Exhibit__actape",               yc - 1.54, m_actape),
        ("Exhibit__snug",                 yc + 0.00, m_snug),
        ("Exhibit__ai-workflow-delivery", yc + 1.54, m_wf),
    ]
    bw, bh = 1.18, 1.52
    for nm, py, pmat in boards:
        box(f"Frame_{nm}", (-7.02, py, 1.88), (0.045, bw + 0.07, bh + 0.07), walnut, 0.006, col=furn)
        quad_x(nm, (-6.992, py, 1.88), bw, bh, pmat, col=direct)
        box(f"Rail_{nm}", (-6.99, py, 1.88 + bh * 0.5 + 0.042), (0.025, bw + 0.09, 0.018), bronze, 0.003, col=furn)

    # 中央低矮建筑过程档案长桌（石材底座 + 烟熏胡桃木台面 + 材质色样/过程模型/摊开设计稿，绝不挡三联展板！）
    tx_w = -5.45
    box("ArchiveTableTop", (tx_w, yc, 0.72), (0.72, 2.30, 0.048), walnut, 0.008, col=furn)
    for dy_t in (-0.88, 0.88):
        box(f"ArchiveTableLeg_{dy_t:.2f}", (tx_w, yc + dy_t, 0.35), (0.58, 0.14, 0.68), stone, 0.010, col=furn)
    # 桌面材质小样与建筑几何比例模型块
    box("SampleBlockStone", (tx_w - 0.08, yc - 0.74, 0.82), (0.18, 0.18, 0.16), stone, 0.006, (0, 0, 0.18), furn)
    box("SampleBlockTerra", (tx_w + 0.10, yc - 0.54, 0.79), (0.14, 0.14, 0.10), terra, 0.005, (0, 0, -0.22), furn)
    box("SampleBlockSage", (tx_w - 0.06, yc - 0.42, 0.775), (0.12, 0.18, 0.07), sage_accent, 0.004, (0, 0, 0.08), furn)
    cyl("SampleBronzeCylinder", (tx_w + 0.08, yc + 0.74, 0.82), 0.068, 0.16, bronze, verts=24, col=furn)
    # 中央摊开过程手稿
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new((tx_w - 0.18, yc - 0.24, 0.750)), bm.verts.new((tx_w + 0.18, yc - 0.24, 0.750)),
          bm.verts.new((tx_w + 0.18, yc + 0.24, 0.750)), bm.verts.new((tx_w - 0.18, yc + 0.24, 0.750))]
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

    # 入口偏东观展石凳 + 墙角红陶橄榄盆
    box("GalleryBenchTop", (-3.85, yc, 0.43), (0.44, 1.56, 0.08), stone, 0.012, col=furn)
    for dy_b in (-0.56, 0.56):
        box(f"GalleryBenchLeg_{dy_b:.2f}", (-3.85, yc + dy_b, 0.20), (0.36, 0.14, 0.40), stone, 0.010, col=furn)
    lathed_pot("WorkCornerPot", (-6.35, yc - 2.38, 0.0), 0.26, 0.58, terra, furn)
    for k in range(3):
        add_foliage_cluster(f"WorkPlantLeaf_{k}", (-6.35, yc - 2.38, 0.48), 0.88, 1.04, (0.14, 0, k * 2.1), olive_m, direct)

    # 天窗斜阳洗墙 + 三联展板均匀美术馆暖光
    sun = bpy.data.lights.new("WorkSun", type="SUN")
    sun.energy = 8.0
    sun.color = (1.0, 0.88, 0.68)
    sun.angle = math.radians(1.6)
    so = bpy.data.objects.new("WorkSun", sun)
    so.rotation_euler = Vector((-0.55, 0.32, -0.77)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)
    add_area_light("SkylightWash", (-6.35, yc, 3.55), (0.0, 0.12, 0.0), 0.85, 5.2, 225.0, (0.95, 0.97, 1.0))
    for py_s in (yc - 1.54, yc, yc + 1.54):
        add_point_light(f"WorkSpot_{py_s:.1f}", (-6.10, py_s, 3.05), 55.0, (1.0, 0.90, 0.74), 0.18)

    bake_room_v24(sc, "work", arch, furn, roof, direct, {"position": [-2.68, 1.56, -10.0], "target": [-6.90, 1.52, -10.0], "fov": 56})


if __name__ == "__main__":
    arg = sys.argv[1].lower() if len(sys.argv) > 1 else "all"
    if arg in ("notes", "all"):
        build_v24_notes()
    if arg in ("about", "all"):
        build_v24_about()
    if arg in ("work", "all"):
        build_v24_work()
    print(f"V24_ROOMS_SCRIPT_COMPLETE: {arg}", flush=True)
