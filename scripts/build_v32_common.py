"""Material, camera and full-appearance bake helpers for the 3.2 Blender masters."""
from math import atan2, ceil, radians, tan, tau
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

from build_v24_rooms import TEX, init_cycles, srgb_to_linear
from build_v31_common import batch_static, pack_assets

ROOT = Path(__file__).resolve().parents[1]
MATERIALS = ROOT / "assets/materials-v32"


def start_scene(reset=True):
    if bpy.app.version[:2] != (5, 2):
        raise RuntimeError(f"Blender 5.2 is required, found {bpy.app.version_string}")
    scene = init_cycles(0.06) if reset else bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == "OPTIX"
    names = [d.name for d in prefs.devices if d.use]
    if not names:
        raise RuntimeError("No OptiX GPU found")
    print(f"Blender {bpy.app.version_string} · OptiX: {', '.join(names)}", flush=True)
    scene.cycles.device = "GPU"
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPTIX"
    scene.cycles.samples = 64
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.06
    scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0.43
    return scene


def surface(name, color, roughness, metallic=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*srgb_to_linear(color), 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return mat


def texture_set(name, source, roughness, normal_strength=0.35, gain=None):
    """Use original CC0 color and data maps with explicit, meter-scaled mesh UVs."""
    mat = surface(name, "FFFFFF", roughness)
    mat.diffuse_color = (0.45, 0.39, 0.32, 1.0)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    coordinates = nodes.new("ShaderNodeUVMap")
    coordinates.uv_map = "MaterialUV"
    directory = MATERIALS / source
    if not directory.exists():
        directory = TEX / source
    if source.startswith(("Travertine", "Plaster")):
        patterns = ("*_Color.jpg", "*_NormalGL.jpg", "*_Roughness.jpg")
    else:
        patterns = ("*_diff_1k.jpg", "*_nor_gl_1k.jpg", "*_rough_1k.jpg")
    for index, pattern in enumerate(patterns):
        path, = directory.glob(pattern)
        image = nodes.new("ShaderNodeTexImage")
        image.image = bpy.data.images.load(str(path), check_existing=True)
        image.image.colorspace_settings.name = "sRGB" if index == 0 else "Non-Color"
        links.new(coordinates.outputs["UV"], image.inputs["Vector"])
        if index == 1:
            normal = nodes.new("ShaderNodeNormalMap")
            normal.uv_map = "MaterialUV"
            normal.inputs["Strength"].default_value = normal_strength
            links.new(image.outputs["Color"], normal.inputs["Color"])
            links.new(normal.outputs["Normal"], shader.inputs["Normal"])
        elif index == 2 and roughness > .64:
            finish = nodes.new("ShaderNodeMapRange")
            finish.inputs["To Min"].default_value = roughness - .13
            finish.inputs["To Max"].default_value = min(1, roughness + .14)
            links.new(image.outputs["Color"], finish.inputs["Value"])
            links.new(finish.outputs["Result"], shader.inputs["Roughness"])
        elif index == 0 and gain is not None:
            # An oil/finish factor over the original measured RGB, with its hue variation intact.
            finish = nodes.new("ShaderNodeMix")
            finish.data_type = "RGBA"
            finish.blend_type = "MULTIPLY"
            finish.inputs[0].default_value = 1
            finish.inputs[7].default_value = (*gain, 1)
            links.new(image.outputs["Color"], finish.inputs[6])
            links.new(finish.outputs[2], shader.inputs["Base Color"])
        else:
            links.new(image.outputs["Color"], shader.inputs["Roughness" if index == 2 else "Base Color"])
    return mat


def planar_uv(obj, scale, horizontal_grain=False, offset=(0, 0)):
    """Project in the part's own frame so grain follows joinery on either leaf."""
    layer = obj.data.uv_layers.active or obj.data.uv_layers.new()
    layer.name = "MaterialUV"
    layer.active_render = True
    for face in obj.data.polygons:
        normal_axis = max(range(3), key=lambda axis: abs(face.normal[axis]))
        a, b = ((1, 2), (0, 2), (0, 1))[normal_axis]
        if horizontal_grain:
            a, b = b, a
        for index in face.loop_indices:
            point = obj.data.vertices[obj.data.loops[index].vertex_index].co
            layer.data[index].uv = (point[a] / scale + offset[0], point[b] / scale + offset[1])
    return obj


def vessel_uv(obj, origin, height):
    layer = obj.data.uv_layers.active or obj.data.uv_layers.new()
    layer.name = "MaterialUV"
    x, y, z = origin
    for polygon in obj.data.polygons:
        coordinates = [obj.data.vertices[obj.data.loops[index].vertex_index].co for index in polygon.loop_indices]
        angles = [(atan2(v.y - y, v.x - x) / tau) % 1 for v in coordinates]
        if max(angles) - min(angles) > .5:
            angles = [angle + (angle < .5) for angle in angles]
        for index, angle, point in zip(polygon.loop_indices, angles, coordinates):
            layer.data[index].uv = (angle, (point.z - z) / height)
    return obj


def vessel_bake_uv(obj, slot, columns=3):
    """Unwrap the complete lathe profile inside an individual padded atlas tile."""
    segments = 26
    profile_length = len(obj.data.vertices) // segments
    uv = obj.data.uv_layers.new(name="BAKE_UV")
    for polygon in obj.data.polygons:
        refs = [obj.data.loops[index].vertex_index for index in polygon.loop_indices]
        across = [i % segments for i in refs]
        crosses_seam = 0 in across and segments - 1 in across
        for index, reference, column in zip(polygon.loop_indices, refs, across):
            if crosses_seam and column == 0:
                column = segments
            row = reference // segments
            uv.data[index].uv = ((slot % columns + .04 + .90 * column / segments) / columns,
                                 (slot // columns + .04 + .90 * row / (profile_length - 1)) / 2)
    return obj


def sun(position, target, energy=2.3, color=(1.0, 0.86, 0.67), angle=3):
    lamp = bpy.data.lights.new("Afternoon sun", "SUN")
    lamp.energy, lamp.color, lamp.angle = energy, color, radians(angle)
    obj = bpy.data.objects.new(lamp.name, lamp)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj


def acceptance_camera(scene, position, target, fov, size):
    lens = bpy.data.cameras.new("Acceptance camera")
    lens.sensor_fit = "VERTICAL"
    lens.sensor_height = 24
    lens.lens = 12 / tan(radians(fov) / 2)
    camera = bpy.data.objects.new(lens.name, lens)
    scene.collection.objects.link(camera)
    camera.location = (position[0], -position[2], position[1])
    look = Vector((target[0], -target[2], target[1]))
    camera.rotation_euler = (look - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    return camera


def render_png(scene, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def save_master(path):
    pack_assets()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(path), relative_remap=False, compress=True)


def bake_appearance(scene, name, objects, size):
    """Bake in scene-linear space and encode AgX once, then export glTF unlit."""
    batch_static({name: objects})
    merged = bpy.data.objects[name]
    bpy.ops.object.select_all(action="DESELECT")
    merged.select_set(True)
    bpy.context.view_layer.objects.active = merged
    uv = merged.data.uv_layers.get("BAKE_UV")
    if uv is None:
        uv = merged.data.uv_layers.new(name="BAKE_UV")
        merged.data.uv_layers.active = uv
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=radians(66), island_margin=0.004, margin_method="FRACTION")
        bpy.ops.object.mode_set(mode="OBJECT")
    else:
        merged.data.uv_layers.active = uv

    linear = bpy.data.images.new(f"{name} · linear", size, size, alpha=False, float_buffer=True)
    linear.colorspace_settings.name = "Linear Rec.709"
    targets = []
    for material in set(merged.data.materials):
        nodes = material.node_tree.nodes
        node = nodes.new("ShaderNodeTexImage")
        node.image = linear
        nodes.active = node
        targets.append((nodes, node))

    bake = scene.render.bake
    bake.use_clear = True
    bake.margin = 7
    bake.margin_type = "EXTEND"
    bake.use_pass_transmission = False
    bpy.ops.object.bake(type="COMBINED", uv_layer="BAKE_UV")
    for nodes, node in targets:
        nodes.remove(node)

    with TemporaryDirectory(prefix="rizet-v32-bake-") as directory:
        png = Path(directory) / "linear-to-agx.png"
        jpg = Path(directory) / f"{name}.jpg"
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.color_depth = "8"
        linear.save_render(str(png), scene=scene)
        with Image.open(png) as image:
            image.save(jpg, quality=94, subsampling=0, optimize=True)
        display = bpy.data.images.load(str(jpg))
        display.pack()
    display.name = f"{name} · AgX sRGB"
    bpy.data.images.remove(linear)

    return merged, display


def unlit_texture(name, image, uv_name):
    """Use Blender's glTF shadeless material pattern with an explicit UV binding."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    coords = nodes.new("ShaderNodeUVMap")
    coords.uv_map = uv_name
    emission = nodes.new("ShaderNodeEmission")
    path = nodes.new("ShaderNodeLightPath")
    mix = nodes.new("ShaderNodeMixShader")
    links.new(coords.outputs["UV"], texture.inputs["Vector"])
    links.new(texture.outputs["Color"], emission.inputs["Color"])
    links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(nodes.new("ShaderNodeBsdfDiffuse").outputs[0], mix.inputs[1])
    links.new(emission.outputs["Emission"], mix.inputs[2])
    links.new(mix.outputs[0], nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    return mat


def apply_bake(merged, image):
    for layer in list(merged.data.uv_layers.keys()):
        if layer != "BAKE_UV":
            merged.data.uv_layers.remove(merged.data.uv_layers[layer])
    layer = merged.data.uv_layers["BAKE_UV"]
    merged.data.uv_layers.active = layer
    layer.active_render = True
    merged.data.materials.clear()
    merged.data.materials.append(unlit_texture(f"{merged.name} · Cycles COMBINED", image, "BAKE_UV"))
    for polygon in merged.data.polygons:
        polygon.material_index = 0
    merged["appearance"] = "Cycles 5.2 · OptiX · COMBINED · AgX"
    return merged


def bake_leaf_color(scene, objects):
    """Use Cycles vertex color for small leaves that cannot share well-padded UV islands."""
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
        obj.data.color_attributes.new("Baked foliage", "FLOAT_COLOR", "CORNER")
        obj.data.color_attributes.active_color = obj.data.color_attributes["Baked foliage"]
    bpy.context.view_layer.objects.active = objects[0]
    settings = scene.render.bake
    settings.target = "VERTEX_COLORS"
    try:
        bpy.ops.object.bake(type="COMBINED")
    finally:
        settings.target = "IMAGE_TEXTURES"

    for obj in objects:
        attr = obj.data.color_attributes["Baked foliage"]
        rgba = np.ones((ceil(len(attr.data) / 1024) * 1024, 4), dtype=np.float32)
        attr.data.foreach_get("color", rgba[:len(attr.data)].ravel())
        image = bpy.data.images.new("Leaf AgX conversion", 1024, len(rgba) // 1024, float_buffer=True)
        image.pixels.foreach_set(rgba.ravel())
        with TemporaryDirectory(prefix="rizet-v32-leaf-") as folder:
            path = Path(folder) / "color.png"
            image.save_render(str(path), scene=scene)
            with Image.open(path) as exported:
                srgb = np.asarray(exported.convert("RGB"), dtype=np.float32)[::-1].reshape(-1, 3) / 255
        bpy.data.images.remove(image)
        rgba[:, :3] = np.where(srgb < .04045, srgb / 12.92, ((srgb + .055) / 1.055)**2.4)
        attr.data.foreach_set("color", rgba[:len(attr.data)].ravel())

    mat = bpy.data.materials.new("Foliage · Cycles COMBINED")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    color = nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Baked foliage"
    ray = nodes.new("ShaderNodeLightPath")
    mix = nodes.new("ShaderNodeMixShader")
    emission = nodes.new("ShaderNodeEmission")
    links.new(color.outputs["Color"], emission.inputs[0])
    links.new(ray.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(emission.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    for obj in objects:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        for polygon in obj.data.polygons:
            polygon.material_index = 0


def export_glb(path, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_extras=True,
        export_animations=False, export_materials="EXPORT", export_vertex_color="MATERIAL",
        export_image_format="AUTO", export_yup=True,
    )
