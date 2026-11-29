"""Shared geometry, materials and export for the 3.1 Blender scenes."""
import math
from pathlib import Path

import bpy
from mathutils import Vector
from PIL import Image, ImageOps

from build_v24_rooms import box, make_img_mat, srgb_to_linear
from optimize_v29_assets import optimize_glb

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
TEXTURES = ASSETS / "textures"


def material(name, color, rough=0.8, metal=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*srgb_to_linear(color), 1)
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    return mat


def textured(name, source, dark, light, folder, rough=0.8, normal=None):
    output = folder / (name + ".jpg")
    with Image.open(TEXTURES / source) as image:
        grey = ImageOps.autocontrast(image.convert("L"), cutoff=2)
        ImageOps.colorize(grey, dark, light).save(output, quality=89, optimize=True)
    mat = make_img_mat(name, output, rough=rough)
    if normal:
        nodes = mat.node_tree.nodes
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(TEXTURES / normal), check_existing=True)
        tex.image.colorspace_settings.name = "Non-Color"
        bump = nodes.new("ShaderNodeNormalMap")
        bump.inputs["Strength"].default_value = 0.29
        mat.node_tree.links.new(tex.outputs["Color"], bump.inputs["Color"])
        mat.node_tree.links.new(bump.outputs["Normal"], nodes["Principled BSDF"].inputs["Normal"])
    return mat


def stone(name, dark, light, folder, rough=0.84):
    return textured(name, "travertine-warm.jpg", dark, light, folder, rough)


def wood(name, dark, light, folder):
    return textured(name, "Wood094/Wood094_1K-JPG_Color.jpg", dark, light, folder, 0.51)


def pack_assets():
    bpy.data.orphans_purge(do_recursive=True)
    for image in bpy.data.images:
        if image.source == "FILE" and image.users and not image.packed_file:
            image.pack()
    for font in bpy.data.fonts:
        if font.filepath != "<builtin>" and not font.packed_file:
            font.pack()


def mesh(name, vertices, faces, mat, uvs=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    data.materials.append(mat)
    if uvs:
        layer = data.uv_layers.new()
        for entry in data.loops:
            layer.data[entry.index].uv = uvs[entry.vertex_index]
    return obj


def panel(name, center, right, up, width, height, mat):
    c, r, u = Vector(center), Vector(right) * width / 2, Vector(up) * height / 2
    return mesh(name, [c - r - u, c + r - u, c + r + u, c - r + u],
                [(0, 1, 2, 3)], mat, [(0, 0), (1, 0), (1, 1), (0, 1)])


def prism(name, points, low, high, mat):
    size = len(points)
    verts = [(x, y, z) for y in (low, high) for x, z in points]
    faces = [tuple(range(size)), tuple(reversed(range(size, size * 2)))]
    faces.extend((i, i + size, (i + 1) % size + size, (i + 1) % size) for i in range(size))
    uvs = [(x / 2, z / 2) for x, z in points] * 2
    area = sum(x * points[(i + 1) % size][1] - z * points[(i + 1) % size][0]
               for i, (x, z) in enumerate(points))
    if area < 0:
        faces = [tuple(reversed(face)) for face in faces]
    return mesh(name, verts, faces, mat, uvs)


def arch(radius, spring, segments=40):
    return [(radius * math.cos(math.pi * (1 - i / segments)),
             spring + radius * math.sin(math.pi * (1 - i / segments)))
            for i in range(segments + 1)]


def arch_surround(name, radius, spring, base, top, left, right, low, high, mat, center=0):
    opening = [(center + x, z) for x, z in arch(radius, spring)]
    return prism(name, [(left, base), (center - radius, base), *opening,
                        (center + radius, base), (right, base), (right, top), (left, top)],
                 low, high, mat)


def arch_band(name, radius, thickness, spring, base, low, high, mat, center=0):
    def profile(r):
        return [(center - r, base), *((center + x, z) for x, z in arch(r, spring)),
                (center + r, base)]
    return prism(name, profile(radius) + list(reversed(profile(radius + thickness))), low, high, mat)


def batch_static(groups):
    """Join static meshes by group, retaining materials, UVs and independent interaction nodes."""
    bpy.ops.object.select_all(action="DESELECT")
    for name, objects in groups.items():
        if not objects:
            continue
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.convert(target="MESH")
        bpy.ops.object.join()
        bpy.context.object.name = name
        bpy.context.object.select_set(False)


def save_export(directory, stem, export_name=None, excluded=()):
    pack_assets()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(directory / (stem + "-v31-master.blend")), relative_remap=False, compress=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.context.scene.objects:
        if obj.type in {"MESH", "EMPTY", "FONT", "CURVE"} and obj.name not in excluded:
            obj.select_set(True)
    path = directory / (export_name or stem + "-v31.glb")
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                             export_animations=False, export_image_format="AUTO")
    print(optimize_glb(path), flush=True)
