"""阶段 5：将统一的高品质 Cycles AgX 物理光追烘焙与欧洲艺术绘画语言扩展至 Work、Notes、About、Garden 四个独立主题空间。"""
from pathlib import Path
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
TEX = ROOT / "assets" / "textures"
FOLIAGE = ROOT / "assets" / "foliage"
LAB_ART = ROOT / "assets" / "lab-art"
DOORS_IMG = ROOT / "assets" / "doors"
SKY_IMG = ROOT / "assets" / "sky" / "mediterranean-sky-dome.jpg"
ACTAPE_IMG = ROOT / "assets" / "actape-windows-preview.png"
SNUG_IMG = ROOT / "assets" / "snug-phone-running.png"
ROOMS_ART = ROOT / "assets" / "rooms"
ROOMS_ART.mkdir(parents=True, exist_ok=True)


def srgb_to_linear(hex_str: str):
    vals = []
    for i in (0, 2, 4):
        c = int(hex_str[i:i + 2], 16) / 255.0
        vals.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(vals)


def prepare_room_artworks():
    """制作博物馆级装裱的 Work 展板、Notes 手稿与 About 个人档案海报。"""
    f_serif_lg = ImageFont.truetype(r"C:\Windows\Fonts\georgia.ttf", 56)
    f_serif_md = ImageFont.truetype(r"C:\Windows\Fonts\georgia.ttf", 30)
    f_serif_sm = ImageFont.truetype(r"C:\Windows\Fonts\georgia.ttf", 20)
    f_zh = ImageFont.truetype(r"C:\Windows\Fonts\simsun.ttc", 24)

    def make_gallery_plate(out_name, title, subtitle, img_path, accent_hex):
        W, H = 1080, 1280
        im = Image.new("RGB", (W, H), (242, 235, 221))
        d = ImageDraw.Draw(im)
        # 优雅极细画框内线
        d.rectangle((36, 36, W - 36, H - 36), outline=(182, 166, 142), width=2)
        d.text((76, 84), title, font=f_serif_lg, fill=(40, 35, 29))
        d.text((78, 158), subtitle, font=f_zh, fill=(116, 98, 78))
        # 中间大幅清晰产品界面装裱区（带温暖纸底衬边）
        src = Image.open(img_path).convert("RGB")
        sw, sh = src.size
        box_w, box_h = W - 156, 760
        scale = min(box_w / sw, box_h / sh)
        nw, nh = int(sw * scale), int(sh * scale)
        resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
        # 柔和底衬
        d.rectangle((78, 236, W - 78, 236 + box_h), fill=(232, 223, 206), outline=(198, 184, 162), width=1)
        px = (W - nw) // 2
        py = 236 + (box_h - nh) // 2
        # 淡淡纸面投影
        d.rectangle((px + 6, py + 8, px + nw + 6, py + nh + 8), fill=(208, 198, 180))
        im.paste(resized, (px, py))
        d.line([(78, 1086), (W - 78, 1086)], fill=(182, 166, 142), width=2)
        d.text((78, 1126), "RIZET NGAN.  /  SELECTED WORK", font=f_serif_sm, fill=(104, 92, 76))
        # 主题小色块标
        ac = tuple(int(accent_hex[i:i + 2], 16) for i in (0, 2, 4))
        d.rectangle((W - 140, 1130, W - 78, 1146), fill=ac)
        im.save(ROOMS_ART / out_name, quality=94)

    make_gallery_plate("plate-actape.jpg", "Actape", "桌面自动化工作流 · 独立产品设计", ACTAPE_IMG, "A65C3E")
    make_gallery_plate("plate-snug.jpg", "Snug", "克制而顺手的个人应用空间工具", SNUG_IMG, "4B5F4A")

    # About 个人品牌档案版画
    W, H = 960, 1280
    im = Image.new("RGB", (W, H), (243, 236, 222))
    d = ImageDraw.Draw(im)
    d.rectangle((34, 34, W - 34, H - 34), outline=(178, 158, 134), width=2)
    # 顶部深松绿品牌色块
    d.rectangle((72, 78, W - 72, 390), fill=(52, 70, 58))
    f_hero = ImageFont.truetype(r"C:\Windows\Fonts\georgia.ttf", 82)
    d.text((112, 138), "rizet", font=f_hero, fill=(246, 239, 224))
    d.text((112, 234), "ngan.", font=f_hero, fill=(246, 239, 224))
    d.text((76, 444), "The Illustrated Design House", font=f_serif_md, fill=(46, 40, 34))
    d.text((76, 496), "AI 产品设计  ·  独立作品研发  ·  空间交互美学", font=f_zh, fill=(116, 98, 78))
    d.line([(76, 560), (W - 76, 560)], fill=(186, 170, 148), width=2)
    lines = [
        ("01 / 实践方向", "将复杂技术转化为安静、克制、富有温度的数字产品。"),
        ("02 / 代表作品", "Actape 桌面工作流系统  ·  Snug 个人空间工具"),
        ("03 / 审美立场", "自然光影、建筑比例、出版物排版与长期主义细节。"),
    ]
    yy = 610
    for k, v in lines:
        d.text((76, yy), k, font=f_zh, fill=(146, 80, 52))
        d.text((76, yy + 42), v, font=f_zh, fill=(58, 51, 42))
        yy += 126
    # 品牌自然色板
    swatches = [(232, 222, 202), (166, 92, 62), (75, 95, 74), (78, 94, 112), (92, 58, 36)]
    for i, c in enumerate(swatches):
        d.rectangle((76 + i * 110, 1046, 164 + i * 110, 1124), fill=c)
    d.text((76, 1172), "PERSONAL ARCHIVE  /  RIZET NGAN.", font=f_serif_sm, fill=(116, 102, 86))
    im.save(ROOMS_ART / "plate-about.jpg", quality=94)
    print("ROOM_ARTWORKS_OK", flush=True)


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

    # 手绘地中海天空环境光
    world = bpy.data.worlds.new("RoomWorld")
    sc.world = world
    world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    wn.clear()
    ow = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.90
    env = wn.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(SKY_IMG), check_existing=True)
    wl.new(env.outputs["Color"], bg.inputs["Color"])
    wl.new(bg.outputs["Background"], ow.inputs["Surface"])
    return sc


def make_pbr(name, hex_col, rough=0.88, metal=0.0, pbr_folder=None, custom_tex=None,
             scale=(0.6, 0.6, 0.6), bump=0.28, mix_f=0.52, noise_var=0.10):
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


def make_img_mat(name, path, rough=0.86):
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


def make_glow(name, hex_col, strength=6.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    pr = m.node_tree.nodes.get("Principled BSDF")
    rgb = (*srgb_to_linear(hex_col), 1.0)
    pr.inputs["Base Color"].default_value = rgb
    pr.inputs["Emission Color"].default_value = rgb
    pr.inputs["Emission Strength"].default_value = strength
    return m


def box(name, loc, dims, mat, bevel=0.010, rot=(0, 0, 0), col=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler = Euler(rot, "XYZ")
    o.data.materials.append(mat)
    if bevel and min(dims) > 0.01:
        bv = o.modifiers.new("Bevel", "BEVEL")
        bv.width = min(bevel, min(dims) * 0.24)
        bv.segments = 2
        o.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    if col is not None:
        col.append(o)
    return o


def quad_x(name, center, wy, hz, mat, tilt=0.0, col=None):
    """面向 +X 方向的清晰正向贴图面（用于西墙画框、展板与展品点击目标）。"""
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


def add_point_light(name, loc, energy, color=(1.0, 0.82, 0.54), radius=0.14):
    ld = bpy.data.lights.new(name, type="POINT")
    ld.energy = energy
    ld.color = color
    ld.shadow_soft_size = radius
    lo = bpy.data.objects.new(name, ld)
    lo.location = loc
    bpy.context.scene.collection.objects.link(lo)


def add_area_light(name, loc, rot, sx, sy, energy, color=(1.0, 0.90, 0.72)):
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


def bake_room_pipeline(sc, room_id, arch_objs, furn_objs, roof_objs, direct_objs, cam_cfg):
    out_dir = ROOT / "scenes" / room_id
    out_dir.mkdir(parents=True, exist_ok=True)

    # 离线预览验证图
    cd = bpy.data.cameras.new("RoomPreviewCam")
    cd.lens = 24.0
    co = bpy.data.objects.new("RoomPreviewCam", cd)
    sc.collection.objects.link(co)
    # Three.js (x, y, z) -> Blender (x, -z, y)
    cp = cam_cfg["position"]
    ct = cam_cfg["target"]
    co.location = Vector((cp[0], -cp[2], cp[1]))
    co.rotation_euler = (Vector((ct[0], -ct[2], ct[1])) - co.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = co
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 760
    sc.render.filepath = str(out_dir / f"{room_id}-offline.png")
    bpy.ops.render.render(write_still=True)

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
        print(f"ROOM {room_id}/{gname} ({res}px, luma={luma:.1f}) in {round(time.monotonic() - t0, 1)}s", flush=True)
        return {"file": glb_p.name, "texture": jpg_p.name, "bytes": glb_p.stat().st_size}

    if direct_objs:
        bpy.ops.object.select_all(action="DESELECT")
        for o in direct_objs:
            if o.name in bpy.data.objects:
                o.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=str(out_dir / "direct.glb"), export_format="GLB", use_selection=True,
            export_animations=False, export_materials="EXPORT", export_texcoords=True, export_normals=True,
        )

    sc.cycles.samples = 48
    groups = {}
    for gname, glist, res in [("architecture", arch_objs, 2048), ("furniture", furn_objs, 2048), ("roof", roof_objs, 1024)]:
        info = bake_one(prep(glist, gname), gname, res)
        if info:
            groups[gname] = info

    manifest = {"room": room_id, "groups": groups, "direct": "direct.glb" if direct_objs else None, "camera": cam_cfg}
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"ROOM_DONE: {room_id}", flush=True)


def build_work_gallery():
    """Work — 独立策展现代主义项目展馆（Y = 7.08 .. 12.92，中心 Y = 10.0）。"""
    sc = init_cycles(exposure=0.22)
    yc = 10.0
    plaster = make_pbr("WorkPlaster", "EFE3CE", rough=0.92, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.34, mix_f=0.52, noise_var=0.12)
    ochre_wall = make_pbr("WorkOchre", "DFC29A", rough=0.92, pbr_folder="Plaster001", scale=(0.5, 0.5, 0.5), bump=0.32, mix_f=0.50, noise_var=0.12)
    stone = make_pbr("WorkStone", "DFD1B7", rough=0.72, custom_tex=TEX / "travertine-warm.jpg", scale=(0.7, 0.7, 0.7), mix_f=0.58)
    walnut = make_pbr("WorkWalnut", "5E3B23", rough=0.46, pbr_folder="Wood094", scale=(0.8, 0.8, 0.8), bump=0.22, mix_f=0.65)
    terra = make_pbr("WorkTerra", "AF5E3D", rough=0.78, pbr_folder="Plaster001", scale=(1.1, 1.1, 1.1), bump=0.25, mix_f=0.45)
    olive_m = make_alpha_mat("WorkOlive", FOLIAGE / "olive-branch.png")
    actape_m = make_img_mat("ActapePlate", ROOMS_ART / "plate-actape.jpg")
    snug_m = make_img_mat("SnugPlate", ROOMS_ART / "plate-snug.jpg")

    arch, furn, roof, direct = [], [], [], []
    # 地板（大块米白石灰岩美术馆地面）
    for ix in range(5):
        for iy in range(6):
            box(f"WFloor_{ix}_{iy}", (-6.7 + ix * 0.98, yc - 2.45 + iy * 0.98, -0.02), (0.972, 0.972, 0.04), stone, 0.004, col=arch)
    # 展馆主墙（暖白石灰岩 + 左侧暖赭石雕塑折墙呼应 Work 门画！）
    box("WWestWall", (-7.18, yc, 1.81), (0.28, 5.90, 3.62), plaster, 0.012, col=arch)
    box("WSouthWall", (-4.75, yc - 2.92, 1.81), (4.90, 0.24, 3.62), ochre_wall, 0.012, col=arch)
    box("WNorthWall", (-4.75, yc + 2.92, 1.81), (4.90, 0.24, 3.62), plaster, 0.012, col=arch)
    # 顶部现代主义长条采光天窗（沿西墙前侧留出 0.95m 采光光槽，阳光瀑布般倾泻主展墙！）
    box("WRoofMain", (-3.95, yc, 3.66), (3.40, 5.95, 0.16), plaster, 0.0, col=roof)
    box("WRoofSkylightLip", (-5.66, yc, 3.56), (0.14, 5.90, 0.34), plaster, 0.010, col=roof)
    box("WRoofSkylightBack", (-7.10, yc, 3.74), (0.28, 5.90, 0.22), plaster, 0.010, col=roof)

    # 两幅博物馆级深胡桃木厚框真实作品展板（点击可打开 Actape / Snug 完整项目档案！）
    for nm, py, img_m in [("Exhibit__actape", yc - 1.28, actape_m), ("Exhibit__snug", yc + 1.28, snug_m)]:
        box(f"Frame_{nm}", (-7.00, py, 1.92), (0.075, 1.56, 1.84), walnut, 0.008, col=furn)
        quad_x(nm, (-6.955, py, 1.92), 1.44, 1.72, img_m, col=direct)

    # 中央高低错落现代主义石灰岩雕塑展台 + 穿孔石雕与红陶球体（与 Work 门画惊艳呼应！）
    box("PlinthHigh", (-6.28, yc - 0.12, 0.44), (0.72, 0.72, 0.88), stone, 0.014, col=furn)
    box("PlinthLow", (-5.88, yc + 0.56, 0.24), (0.58, 0.58, 0.48), stone, 0.014, col=furn)
    # 穿孔现代主义雕塑环
    bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.075, major_segments=28, minor_segments=16, location=(-6.28, yc - 0.12, 1.12))
    tor = bpy.context.object
    tor.rotation_euler = Euler((math.pi * 0.5, 0.0, 0.35), "XYZ")
    tor.scale = (1.15, 0.85, 1.05)
    tor.data.materials.append(plaster)
    furn.append(tor)
    # 红陶球体雕塑
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=0.175, location=(-5.88, yc + 0.56, 0.65))
    sph = bpy.context.object
    for p in sph.data.polygons:
        p.use_smooth = True
    sph.data.materials.append(terra)
    furn.append(sph)

    # 观展极简石灰岩画廊长凳 + 墙角红陶大花盆与橄榄枝
    box("GalleryBenchTop", (-4.45, yc, 0.43), (0.52, 1.75, 0.09), stone, 0.014, col=furn)
    for dy in (-0.64, 0.64):
        box(f"GalleryBenchLeg_{dy}", (-4.45, yc + dy, 0.20), (0.44, 0.16, 0.40), stone, 0.010, col=furn)
    lathed_pot("WorkCornerPot", (-6.35, yc - 2.38, 0.0), 0.28, 0.62, terra, furn)
    for k in range(3):
        add_foliage_cluster(f"WorkPlantLeaf_{k}", (-6.35, yc - 2.38, 0.52), 0.92, 1.08, (0.14, 0, k * 2.1), olive_m, direct)

    # 天窗斜阳洗墙 + 展馆射灯温柔照亮两幅作品
    sun = bpy.data.lights.new("WorkSun", type="SUN")
    sun.energy = 8.2
    sun.color = (1.0, 0.88, 0.68)
    sun.angle = math.radians(1.6)
    so = bpy.data.objects.new("WorkSun", sun)
    so.rotation_euler = Vector((-0.55, 0.32, -0.77)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)
    add_area_light("SkylightWash", (-6.35, yc, 3.55), (0.0, 0.12, 0.0), 0.85, 5.2, 220.0, (0.94, 0.97, 1.0))
    add_point_light("WorkSpotA", (-6.2, yc - 1.28, 3.0), 65.0)
    add_point_light("WorkSpotB", (-6.2, yc + 1.28, 3.0), 65.0)

    bake_room_pipeline(sc, "work", arch, furn, roof, direct, {"position": [-2.68, 1.56, -10.0], "target": [-6.90, 1.54, -10.0], "fov": 56})


def build_notes_library():
    """Notes — 雾蓝与深胡桃木私人研究藏书室（Y = 19.08 .. 24.92，中心 Y = 22.0）。"""
    sc = init_cycles(exposure=0.26)
    yc = 22.0
    slate_wall = make_pbr("NotesSlate", "5A6B7D", rough=0.92, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.34, mix_f=0.45, noise_var=0.12)
    ceiling_m = make_pbr("NotesCeiling", "EAE0CE", rough=0.94, pbr_folder="Plaster001", scale=(0.45, 0.45, 0.45), bump=0.18, mix_f=0.38)
    stone = make_pbr("NotesFloor", "D8C8AC", rough=0.58, custom_tex=TEX / "travertine-warm.jpg", scale=(0.8, 0.8, 0.8), mix_f=0.58)
    walnut = make_pbr("NotesWalnut", "653E24", rough=0.46, pbr_folder="Wood094", scale=(0.75, 0.75, 0.75), bump=0.22, mix_f=0.66)
    brass = make_pbr("NotesBrass", "C7A05C", rough=0.28, metal=0.90)
    leather = make_pbr("NotesLeather", "8D4D28", rough=0.42, custom_tex=TEX / "cognac-leather.jpg", scale=(1.5, 1.5, 1.5), mix_f=0.65)
    glow = make_glow("NotesLampGlow", "FFF0CC", strength=9.0)
    spread_m = make_img_mat("NotesSpread", LAB_ART / "sketchbook-spread.jpg")
    study_a = make_img_mat("NotesStudyA", LAB_ART / "study-villa.jpg")
    study_b = make_img_mat("NotesStudyB", LAB_ART / "arch-sketch-detail.jpg")
    olive_m = make_alpha_mat("NotesOlive", FOLIAGE / "olive-branch.png")
    books = [make_pbr(f"NBook_{i}", hx, rough=0.84) for i, hx in enumerate(["E8DEC7", "D5C2A1", "A35C3F", "4A5B6E", "586A54", "C6AE87", "7A5A42"])]

    arch, furn, roof, direct = [], [], [], []
    for ix in range(5):
        for iy in range(6):
            box(f"NFloor_{ix}_{iy}", (-6.7 + ix * 0.98, yc - 2.45 + iy * 0.98, -0.02), (0.972, 0.972, 0.04), stone, 0.004, col=arch)
    box("NWestWall", (-7.18, yc, 1.81), (0.28, 5.90, 3.62), slate_wall, 0.012, col=arch)
    # 南墙开优雅高窗透入午后自然光与树影
    box("NSouthWallL", (-3.60, yc - 2.92, 1.81), (2.55, 0.24, 3.62), slate_wall, 0.012, col=arch)
    box("NSouthWallR", (-6.55, yc - 2.92, 1.81), (1.30, 0.24, 3.62), slate_wall, 0.012, col=arch)
    box("NSouthSill", (-5.40, yc - 2.92, 0.44), (1.25, 0.28, 0.88), slate_wall, 0.012, col=arch)
    box("NSouthHead", (-5.40, yc - 2.92, 3.30), (1.25, 0.28, 0.64), slate_wall, 0.012, col=arch)
    box("NNorthWall", (-4.75, yc + 2.92, 1.81), (4.90, 0.24, 3.62), slate_wall, 0.012, col=arch)
    box("NRoof", (-4.75, yc, 3.66), (5.05, 5.95, 0.14), ceiling_m, 0.0, col=roof)
    for by in (yc - 1.6, yc, yc + 1.6):
        box(f"NBeam_{by}", (-4.75, by, 3.48), (4.85, 0.22, 0.24), walnut, 0.010, col=roof)

    # 整面西墙深胡桃木通顶私人书架墙（宽 4.6m × 高 3.2m，底部木柜 + 5 层丰满古籍书墙 + 中间手稿展格！）
    box("LibBaseCab", (-6.76, yc, 0.42), (0.52, 4.60, 0.84), walnut, 0.010, col=furn)
    box("LibCounter", (-6.74, yc, 0.86), (0.58, 4.66, 0.048), walnut, 0.008, col=furn)
    for dy in (-2.26, -0.76, 0.76, 2.26):
        box(f"LibStile_{dy}", (-6.76, yc + dy, 2.08), (0.48, 0.06, 2.46), walnut, 0.006, col=furn)
    box("LibCrown", (-6.74, yc, 3.32), (0.56, 4.68, 0.09), walnut, 0.008, col=furn)

    rng = random.Random(909)
    shelf_zs = [1.38, 1.88, 2.38, 2.86]
    for si, sz in enumerate(shelf_zs):
        box(f"LibShelf_{si}", (-6.76, yc, sz), (0.46, 4.52, 0.036), walnut, 0.005, col=furn)
        # 三个书格分别摆满高低错落的布面古籍（中间低层留出展示手稿与石盘的策展呼吸位！）
        for bay_c in (yc - 1.51, yc, yc + 1.51):
            if si == 0 and abs(bay_c - yc) < 0.2:
                continue
            cur = bay_c - 0.66
            bi = 0
            while cur < bay_c + 0.62:
                bt = rng.uniform(0.034, 0.068)
                bh = rng.uniform(0.24, 0.39)
                bd = rng.uniform(0.20, 0.28)
                if cur + bt > bay_c + 0.66:
                    break
                box(f"LibBook_{si}_{bay_c:.1f}_{bi}", (-6.70, cur + bt * 0.5, sz + 0.018 + bh * 0.5), (bd, bt - 0.003, bh),
                    books[(si * 3 + bi + rng.randrange(3)) % len(books)], 0.003, col=furn)
                cur += bt + rng.uniform(0.002, 0.014)
                bi += 1
    # 中央低格：手工浅石盘 + 立放两张研究手稿与油画小稿（呼应 Notes 门画！）
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.14, depth=0.06, location=(-6.64, yc - 0.14, 0.915))
    dish = bpy.context.object
    dish.data.materials.append(stone)
    furn.append(dish)
    quad_x("NotesShelfCardA", (-6.84, yc + 0.32, 1.12), 0.34, 0.42, study_b, tilt=0.14, col=direct)
    quad_x("NotesShelfCardB", (-6.82, yc - 0.40, 1.08), 0.32, 0.26, study_a, tilt=0.14, col=direct)

    # 中央圆形深胡桃木研究阅览桌 + 摊开可点击研究手稿（Exhibit__notes）+ 暖光黄铜阅读台灯！
    tx, ty = -4.82, yc
    bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=0.68, depth=0.052, location=(tx, ty, 0.76))
    ttop = bpy.context.object
    ttop.data.materials.append(walnut)
    furn.append(ttop)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.09, depth=0.72, location=(tx, ty, 0.38))
    tped = bpy.context.object
    tped.data.materials.append(walnut)
    furn.append(tped)
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.34, depth=0.04, location=(tx, ty, 0.02))
    tbase = bpy.context.object
    tbase.data.materials.append(walnut)
    furn.append(tbase)

    # 桌面摊开手稿（点击直接打开 Notes 研究档案！）
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    v0 = bm.verts.new((tx - 0.20, ty - 0.28, 0.794))
    v1 = bm.verts.new((tx + 0.20, ty - 0.28, 0.794))
    v2 = bm.verts.new((tx + 0.20, ty + 0.28, 0.794))
    v3 = bm.verts.new((tx - 0.20, ty + 0.28, 0.794))
    f = bm.faces.new((v0, v1, v2, v3))
    for loop, uv in zip(f.loops, [(0, 0), (0, 1), (1, 1), (1, 0)]):
        loop[uv_l].uv = uv
    me_m = bpy.data.meshes.new("Exhibit__notes")
    bm.to_mesh(me_m)
    bm.free()
    om = bpy.data.objects.new("Exhibit__notes", me_m)
    sc.collection.objects.link(om)
    om.data.materials.append(spread_m)
    direct.append(om)

    # 阅览桌黄铜暖光台灯
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.075, depth=0.025, location=(tx - 0.24, ty + 0.34, 0.798))
    bpy.context.object.data.materials.append(brass)
    furn.append(bpy.context.object)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.011, depth=0.38, location=(tx - 0.24, ty + 0.34, 0.99))
    bpy.context.object.data.materials.append(brass)
    furn.append(bpy.context.object)
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.16, radius2=0.07, depth=0.14, location=(tx - 0.24, ty + 0.34, 1.18))
    bpy.context.object.data.materials.append(brass)
    furn.append(bpy.context.object)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.04, location=(tx - 0.24, ty + 0.34, 1.14))
    bpy.context.object.data.materials.append(glow)
    furn.append(bpy.context.object)
    add_point_light("NotesReadingLamp", (tx - 0.24, ty + 0.34, 1.08), 48.0, (1.0, 0.82, 0.54), 0.10)

    # 阅读扶手椅（靠桌右侧偏前）
    box("ReadChairSeat", (tx + 0.62, ty + 0.45, 0.44), (0.54, 0.54, 0.11), leather, 0.036, (0, 0, -2.5), furn)
    box("ReadChairBack", (tx + 0.80, ty + 0.60, 0.74), (0.11, 0.54, 0.48), leather, 0.036, (0, 0, -2.5), furn)
    for lx, ly in [(0.42, 0.28), (0.82, 0.28), (0.42, 0.62), (0.82, 0.62)]:
        box(f"RCLeg_{lx}_{ly}", (tx + lx, ty + ly, 0.21), (0.042, 0.042, 0.42), walnut, 0.005, col=furn)

    # 侧窗阳光 + 柔和书墙上洗光
    sun = bpy.data.lights.new("NotesSun", type="SUN")
    sun.energy = 8.5
    sun.color = (1.0, 0.86, 0.65)
    sun.angle = math.radians(1.5)
    so = bpy.data.objects.new("NotesSun", sun)
    so.rotation_euler = Vector((-0.36, 0.80, -0.48)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)
    add_area_light("NotesWinFill", (-5.40, yc - 3.10, 1.95), (-math.pi * 0.5, 0.0, 0.0), 1.4, 2.0, 175.0, (0.86, 0.93, 1.0))
    add_point_light("NotesAmbientWarm", (-5.2, yc, 2.9), 52.0, (1.0, 0.88, 0.70), 0.35)

    bake_room_pipeline(sc, "notes", arch, furn, roof, direct, {"position": [-2.65, 1.54, -22.25], "target": [-6.75, 1.48, -21.95], "fov": 56})


def build_about_archive():
    """About — 赤陶红雕塑感个人档案馆（Y = 25.08 .. 30.92，中心 Y = 28.0）。"""
    sc = init_cycles(exposure=0.24)
    yc = 28.0
    terra_wall = make_pbr("AboutTerraWall", "9B4E33", rough=0.92, pbr_folder="Plaster001", scale=(0.55, 0.55, 0.55), bump=0.36, mix_f=0.46, noise_var=0.13)
    ivory_plaster = make_pbr("AboutIvory", "EFE4D1", rough=0.92, pbr_folder="Plaster001", scale=(0.5, 0.5, 0.5), bump=0.30, mix_f=0.48)
    stone = make_pbr("AboutStone", "DDD0B8", rough=0.68, custom_tex=TEX / "travertine-warm.jpg", scale=(0.75, 0.75, 0.75), mix_f=0.58)
    walnut = make_pbr("AboutWalnut", "5E3B23", rough=0.46, pbr_folder="Wood094", scale=(0.8, 0.8, 0.8), bump=0.22, mix_f=0.65)
    linen = make_pbr("AboutLinen", "E5DAC6", rough=0.92, pbr_folder="Plaster001", scale=(2.5, 2.5, 2.5), bump=0.12, mix_f=0.30)
    terra_pot = make_pbr("AboutPot", "B26241", rough=0.84, pbr_folder="Plaster001", scale=(1.2, 1.2, 1.2), bump=0.24, mix_f=0.42)
    about_plate_m = make_img_mat("AboutPlate", ROOMS_ART / "plate-about.jpg")
    olive_m = make_alpha_mat("AboutOlive", FOLIAGE / "olive-branch.png")

    arch, furn, roof, direct = [], [], [], []
    for ix in range(5):
        for iy in range(6):
            box(f"AFloor_{ix}_{iy}", (-6.7 + ix * 0.98, yc - 2.45 + iy * 0.98, -0.02), (0.972, 0.972, 0.04), stone, 0.004, col=arch)
    # 主墙采用极具辨识度的深赤陶红手抹灰泥（呼应 About 门画！），侧墙用暖象牙白形成优雅明暗过渡
    box("AWestWall", (-7.18, yc, 1.81), (0.28, 5.90, 3.62), terra_wall, 0.012, col=arch)
    box("ASouthWall", (-4.75, yc - 2.92, 1.81), (4.90, 0.24, 3.62), ivory_plaster, 0.012, col=arch)
    box("ANorthWall", (-4.75, yc + 2.92, 1.81), (4.90, 0.24, 3.62), ivory_plaster, 0.012, col=arch)
    # 顶部沿南侧开柔和天光槽，让阳光斜洒赤陶红主墙与古典雕塑！
    box("ARoofMain", (-4.75, yc + 0.55, 3.66), (5.05, 4.85, 0.14), ivory_plaster, 0.0, col=roof)
    for by in (yc - 0.8, yc + 0.9, yc + 2.3):
        box(f"ABeam_{by}", (-4.75, by, 3.48), (4.85, 0.20, 0.22), walnut, 0.010, col=roof)

    # 左侧：厚重石灰岩展柱 + 古典优雅石膏半身雕塑像（呼应 About 门画经典雕塑剪影！）
    px, py = -6.25, yc - 1.08
    box("BustPedestal", (px, py, 0.56), (0.58, 0.58, 1.12), stone, 0.014, col=furn)
    # 雕塑感古典半身像组合（精致肩胸底座 + 修长颈部 + 侧面微转的雕塑头颅与发髻）
    box("BustChest", (px, py, 1.24), (0.26, 0.34, 0.22), ivory_plaster, 0.05, col=furn)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.068, depth=0.18, location=(px, py, 1.40))
    neck = bpy.context.object
    for p in neck.data.polygons:
        p.use_smooth = True
    neck.data.materials.append(ivory_plaster)
    furn.append(neck)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=0.125, location=(px + 0.01, py, 1.58))
    head = bpy.context.object
    head.scale = (1.06, 0.88, 1.22)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    head.rotation_euler = Euler((0.0, -0.05, 0.45), "XYZ")
    for p in head.data.polygons:
        p.use_smooth = True
    head.data.materials.append(ivory_plaster)
    furn.append(head)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=0.068, location=(px - 0.09, py - 0.04, 1.56))
    bun = bpy.context.object
    for p in bun.data.polygons:
        p.use_smooth = True
    bun.data.materials.append(ivory_plaster)
    furn.append(bun)

    # 右侧：大幅个人品牌档案版画装裱展板（点击即开完整个人介绍档案 Exhibit__about！）
    box("AboutFrame", (-7.00, yc + 0.72, 1.88), (0.075, 1.48, 1.94), walnut, 0.008, col=furn)
    quad_x("Exhibit__about", (-6.955, yc + 0.72, 1.88), 1.36, 1.82, about_plate_m, col=direct)

    # 低矮深胡桃木陈设长台 + 手工红陶大花盆橄榄枝 + 优雅米白亚麻现代单人休闲椅
    box("AboutConsole", (-6.42, yc + 0.72, 0.34), (0.48, 2.10, 0.56), walnut, 0.012, col=furn)
    lathed_pot("AboutPot", (-6.28, yc - 2.15, 0.0), 0.27, 0.58, terra_pot, furn)
    for k in range(3):
        add_foliage_cluster(f"AboutOliveLeaf_{k}", (-6.28, yc - 2.15, 0.48), 0.90, 1.05, (0.14, 0, k * 2.1), olive_m, direct)

    # 前景右侧亚麻休闲椅 + 圆木小边几
    box("LoungeSeat", (-4.38, yc + 1.58, 0.40), (0.70, 0.68, 0.14), linen, 0.042, (0, 0, -2.35), furn)
    box("LoungeBack", (-4.58, yc + 1.78, 0.72), (0.15, 0.68, 0.52), linen, 0.045, (0, -0.18, -2.35), furn)
    box("LoungeBase", (-4.38, yc + 1.58, 0.16), (0.62, 0.60, 0.32), walnut, 0.012, (0, 0, -2.35), furn)

    # 在天窗外放两簇橄榄枝让赤陶红主墙投下绝美的斑驳树影（完美呼应 About 门画树影！）
    add_foliage_cluster("AboutGoboA", (-5.5, yc - 2.2, 3.85), 1.8, 1.8, (1.1, 0.2, 0.4), olive_m, direct)

    sun = bpy.data.lights.new("AboutSun", type="SUN")
    sun.energy = 8.8
    sun.color = (1.0, 0.86, 0.65)
    sun.angle = math.radians(1.4)
    so = bpy.data.objects.new("AboutSun", sun)
    so.rotation_euler = Vector((-0.42, 0.66, -0.62)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)
    add_area_light("AboutSkyFill", (-5.1, yc - 2.4, 3.55), (0.35, 0.0, 0.0), 4.2, 1.0, 210.0, (0.94, 0.96, 1.0))
    add_point_light("AboutWarmAccent", (-5.6, yc + 0.72, 2.85), 60.0)

    bake_room_pipeline(sc, "about", arch, furn, roof, direct, {"position": [-2.65, 1.52, -28.0], "target": [-6.85, 1.50, -28.0], "fov": 56})


def build_garden_pavilion():
    """Garden — 庭院近景建筑石台、双陶瓮与诗意观景座（衔接已烘焙的镜面水池、老橄榄树与柏树群，中心 Y = 16.0）。"""
    sc = init_cycles(exposure=0.22)
    yc = 16.0
    stone = make_pbr("GardenSeatStone", "E3D5BC", rough=0.82, custom_tex=TEX / "travertine-warm.jpg", scale=(0.65, 0.65, 0.65), mix_f=0.58)
    terra = make_pbr("GardenUrnTerra", "B26140", rough=0.84, pbr_folder="Plaster001", scale=(1.1, 1.1, 1.1), bump=0.24, mix_f=0.45)
    olive_m = make_alpha_mat("GardenPotOlive", FOLIAGE / "olive-branch.png")
    lav_m = make_alpha_mat("GardenPotLav", FOLIAGE / "lavender-clump.png", "F6F2FF")

    arch, furn, roof, direct = [], [], [], []
    # 庭院观景石灰岩低踏台与厚实雕塑石长凳（坐落于水池西岸，面对镜面水池、老橄榄树与远山！）
    box("GardenStep", (3.45, yc, 0.04), (1.75, 4.40, 0.14), stone, 0.014, col=arch)
    box("GardenStoneBenchTop", (3.68, yc + 1.15, 0.48), (0.56, 1.65, 0.10), stone, 0.015, col=furn)
    for dy in (-0.58, 0.58):
        box(f"GardenBenchLeg_{dy}", (3.68, yc + 1.15 + dy, 0.25), (0.46, 0.18, 0.38), stone, 0.012, col=furn)

    # 池畔手工红陶大双瓮 + 丰满橄榄枝与紫色薰衣草簇
    lathed_pot("GardenHeroUrnA", (3.92, yc - 1.38, 0.08), 0.34, 0.72, terra, furn)
    lathed_pot("GardenHeroUrnB", (3.45, yc - 1.88, 0.08), 0.24, 0.48, stone, furn)
    for k in range(3):
        add_foliage_cluster(f"GardenUrnOlive_{k}", (3.92, yc - 1.38, 0.72), 1.12, 1.25, (0.14, 0, k * 2.1), olive_m, direct)
    for k in range(2):
        add_foliage_cluster(f"GardenStepLav_{k}", (4.22, yc - 0.62 + k * 0.42, 0.04), 0.92, 0.84, (0.06, 0, k * 1.3), lav_m, direct)

    sun = bpy.data.lights.new("GardenSun", type="SUN")
    sun.energy = 6.8
    sun.color = (1.0, 0.87, 0.69)
    sun.angle = math.radians(1.5)
    so = bpy.data.objects.new("GardenSun", sun)
    so.rotation_euler = Vector((-0.86, -0.34, -0.42)).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(so)

    bake_room_pipeline(sc, "courtyard", arch, furn, roof, direct, {"position": [2.75, 1.58, -16.1], "target": [9.4, 1.55, -16.3], "fov": 56})


if __name__ == "__main__":
    prepare_room_artworks()
    build_work_gallery()
    build_notes_library()
    build_about_archive()
    build_garden_pavilion()
    print("STAGE5_ALL_FOUR_ROOMS_COMPLETE", flush=True)
