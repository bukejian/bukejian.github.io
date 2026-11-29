"""Bake the warm Overview exhibit and its transparent shadow after the 3.3 site geometry."""
from math import radians
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
from mathutils import Matrix
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from build_v24_rooms import box, srgb_to_linear
from build_v31_common import mesh
from build_v32_common import (
    ROOT, apply_bake, bake_appearance, export_glb, planar_uv, start_scene, sun, surface, texture_set,
)
from build_v32_courtyard import area

OUT = ROOT / "scenes/overview"
DECOR = ROOT / "assets/overview-v33"
SHADOW_CENTER = (7.0, 15.8)
SHADOW_SIZE = (40.0, 43.0)
PLINTH_OUTLINE = ((-8.25, -3.16), (5.94, -3.16), (5.94, .94),
                  (14.43, .94), (14.43, 31.28), (-8.25, 31.28))


def plinth_profile(name, center_z, depth, material, inset, bevel):
    outline = [(x + dx * inset, y + dy * inset) for (x, y), (dx, dy) in
               zip(PLINTH_OUTLINE, ((1, 1), (-1, 1), (-1, 1), (-1, 1), (-1, -1), (1, -1)))]
    n = len(outline)
    vertices = [(x, y, z) for z in (center_z - depth / 2, center_z + depth / 2) for x, y in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces.extend((i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n))
    obj = mesh(name, vertices, faces, material)
    edge = obj.modifiers.new("Honed arris", "BEVEL")
    edge.width, edge.segments = bevel, 2
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=edge.name)
    return planar_uv(obj, 1.35)


def append_geometry(scene, path, ignore=()):
    with bpy.data.libraries.load(str(path)) as (source, destination):
        destination.objects = [name for name in source.objects if not name.startswith(ignore)]
    loaded = []
    for obj in destination.objects:
        if obj and obj.type in {"MESH", "EMPTY", "CURVE", "FONT"}:
            scene.collection.objects.link(obj)
            loaded.append(obj)
    return loaded


def import_art_doors():
    for room, side, z in (("lab", -1, -10), ("courtyard", 1, -16), ("notes", -1, -22), ("about", -1, -28)):
        before = set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath=str(ROOT / f"scenes/doors/door_{room}_v33.glb"))
        transform = (
            Matrix.Translation((side * 2.06, -z - .95, .005))
            @ Matrix.Rotation(radians(90 + side * 28.8), 4, "Z")
        )
        for obj in set(bpy.context.scene.objects) - before:
            if obj.parent is None:
                obj.matrix_world = transform @ obj.matrix_world


def mineral_surface(name, color, scale, strength):
    material = surface(name, color, .84)
    nodes, links = material.node_tree.nodes, material.node_tree.links
    speckle = nodes.new("ShaderNodeTexNoise")
    speckle.inputs["Scale"].default_value = scale
    speckle.inputs["Detail"].default_value = 3
    links.new(nodes.new("ShaderNodeNewGeometry").outputs["Position"], speckle.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    for element, factor in zip(ramp.color_ramp.elements, (.79, 1.13)):
        element.color = (*[min(1, channel * factor) for channel in srgb_to_linear(color)], 1)
    links.new(speckle.outputs["Fac"], ramp.inputs[0])
    shader = nodes["Principled BSDF"]
    links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = .006
    links.new(speckle.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return material


def exhibition_furniture():
    deck = mineral_surface("Overview · matte limestone deck", "DFD0BA", 19, .16)
    band = mineral_surface("Overview · fine sandstone edge", "C4B198", 33, .17)
    seam = surface("Overview · walnut shadow joint", "6D5947", .79)
    plaster = texture_set("Overview · mineral plaster", "Plaster001", .87, .19, (.88, .78, .66))
    cut = mineral_surface("Overview · cut limestone", "E6DAC6", 37, .10)
    cut_edge = mineral_surface("Overview · recessed stone cut", "C7B59D", 38, .11)

    def part(name, center, dimensions, material, scale=1.35, bevel=.003):
        return planar_uv(box(name, center, dimensions, material, bevel), scale)

    plinth = [
        plinth_profile("Limestone top of display plinth", -.145, .17, deck, 0, .011),
        plinth_profile("Sandstone profile of display plinth", -.499, .536, band, .027, .010),
        plinth_profile("Walnut shadow joint", -.797, .062, seam, .075, .003),
        plinth_profile("Lowest limestone edge", -.854, .054, band, .040, .008),
    ]
    walls = [
        part("West mineral plaster facing", (-7.37, 16, 1.81), (.11, 30.20, 3.62), plaster),
        part("North face of section", (-2.34, 31.06, 1.815), (9.95, .19, 3.63), plaster),
        part("West wall exposed stone cut", (-7.28, 16, 3.724), (.36, 30.20, .079), cut, bevel=.010),
        part("West corridor exposed cut", (-2.22, 16, 3.724), (.52, 30.20, .079), cut, bevel=.010),
        part("East corridor exposed cut", (2.22, 16, 3.724), (.52, 30.20, .079), cut, bevel=.010),
        part("North wall exposed stone cut", (-2.34, 31.10, 3.724), (9.95, .30, .079), cut, bevel=.010),
        part("Entrance exposed stone cut", (0, .728, 3.752), (5.32, .44, .065), cut, bevel=.010),
        part("Interior stone section edge", (-1.943, 16, 3.673), (.014, 30.20, .032), cut_edge),
    ]
    # The open bay between Lab and Notes shares the plinth material and receives real corner shadows.
    plinth.append(part("Open stone court between Lab and Notes", (-4.76, 15.99, -.060),
                       (5.04, 6.026, .024), deck))
    joints = surface("Fine terrace joints", "AC9C86", .96)
    plinth.append(part("Terrace lime joints", (-.725, -1.25, -.081), (14.99, 3.77, .04), joints))
    flagstones = [mineral_surface("Terrace flagstone " + color, color, 21, .12)
                  for color in ("DDCEB8", "D4C4AE", "D9C9B3")]
    # Carry the running courses into the visible apron to the west of the entrance paving.
    for row, (south, north) in enumerate(((-3.13, -3.02), (-3.02, -2.10), (-2.10, -1.18),
                                         (-1.18, -.26), (-.26, .65))):
        edges = [-8.24, -7.48 + .23 * (row % 2), -6.52 + .23 * (row % 2), -5.64 + .29 * (row % 2)]
        if row == 0:
            edges.extend(-5.64 + col * 1.025 for col in range(1, 11))
            edges.append(5.64)
        for col, (left, right) in enumerate(zip(edges, edges[1:])):
            plinth.append(part("West terrace flagstone", ((left + right) / 2, (south + north) / 2, -.059),
                               (right - left - .022, north - south - .017, .064),
                               flagstones[(row + 2 * col) % len(flagstones)], bevel=.005))
    for obj in bpy.context.scene.objects:
        if not obj.name.startswith("Limestone flag ") or obj.type != "MESH":
            continue
        if obj.location.y - obj.dimensions.y / 2 > -3.132:
            obj.data.materials[0] = flagstones[sum(map(int, obj.name.split()[-1].split("-"))) % len(flagstones)]
            plinth.append(obj)
    return plinth, walls


def capture_shadow(scene, folder):
    w, h = SHADOW_SIZE
    x, y = SHADOW_CENTER
    plate = box("Shadow receiver", (x, y, -.885), (w + .15, h + .15, .008), surface("Shadow reference", "858585", 1), 0)
    camera_data = bpy.data.cameras.new("Overhead plate camera")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = h
    camera = bpy.data.objects.new("Overhead plate camera", camera_data)
    camera.location = (x, y, 48)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_y = 1400
    scene.render.resolution_x = round(1400 * w / h)
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0
    scene.cycles.samples = 32
    occluders = [obj for obj in scene.objects if obj != plate and obj.type in {"MESH", "CURVE", "FONT"}]
    for obj in occluders:
        obj.visible_camera = False
        obj.visible_shadow = True
    captures = []
    for reference in (False, True):
        if reference:
            for obj in occluders:
                obj.hide_render = True
        filename = folder / ("reference.png" if reference else "illuminated.png")
        scene.render.filepath = str(filename)
        bpy.ops.render.render(write_still=True)
        with Image.open(filename) as image:
            pixels = np.asarray(image, dtype=np.float32)[..., 1] / 255
            captures.append(np.where(pixels < .04045, pixels / 12.92, ((pixels + .055) / 1.055) ** 2.4))
    obscured, lit = captures
    alpha = np.clip(1 - obscured / np.maximum(.005, lit), 0, 1)
    wrap_y, wrap_x = np.indices(alpha.shape)
    distance_from_edge = np.minimum.reduce((wrap_y, alpha.shape[0] - wrap_y - 1, wrap_x, alpha.shape[1] - wrap_x - 1))
    floor_x = x + ((wrap_x + .5) / alpha.shape[1] - .5) * w
    floor_y = y - ((wrap_y + .5) / alpha.shape[0] - .5) * h
    distances = []
    for (ax, ay), (bx, by) in zip(PLINTH_OUTLINE, (*PLINTH_OUTLINE[1:], PLINTH_OUTLINE[0])):
        dx, dy = bx - ax, by - ay
        t = np.clip(((floor_x - ax) * dx + (floor_y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
        distances.append(np.hypot(floor_x - ax - dx * t, floor_y - ay - dy * t))
    contact = .37 * np.exp(-np.minimum.reduce(distances) / .27)
    alpha = 1 - (1 - .67 * alpha ** .95) * (1 - contact)
    alpha *= np.clip(distance_from_edge / 56, 0, 1)
    alpha = Image.fromarray(np.uint8(alpha * 255)).filter(ImageFilter.GaussianBlur(2.2))
    shade = Image.new("RGBA", alpha.size, (89, 65, 42, 0))
    shade.putalpha(alpha)
    shade.save(OUT / "overview-shadow-v33.webp", quality=95, method=5, exact=True)


def paper_assets():
    with Image.open(ROOT / "assets/collage-v30/cotton-paper-base.png") as source:
        grain = source.convert("L")
        grain.thumbnail((420, 420), Image.Resampling.LANCZOS)
        grain.save(DECOR / "cotton-grain-v33.webp", quality=88, method=5)
    canopy = bpy.data.objects["Facade tree shadow leaves"]
    branches = bpy.data.objects["Facade tree shadow bark"]
    mask = Image.new("L", (760, 650))
    draw = ImageDraw.Draw(mask)
    for obj in (branches, canopy):
        projection = [(778 - (v.co.z - 3.35) * 540 + (v.co.x - 1.1) * 290,
                       -65 + (v.co.z - 3.35) * 410 + (v.co.y + .66) * 690) for v in obj.data.vertices]
        for polygon in obj.data.polygons:
            draw.polygon([projection[index] for index in polygon.vertices], fill=225 if obj == canopy else 164)
    mask = mask.filter(ImageFilter.GaussianBlur(4.2))
    shadow = Image.new("RGBA", mask.size, (86, 63, 44, 0))
    shadow.putalpha(mask)
    shadow.save(DECOR / "olive-shadow-v33.webp", quality=92, method=5)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    DECOR.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / "scenes/courtyard/courtyard-v33-master.blend"))
    scene = start_scene(reset=False)
    for obj in list(scene.objects):
        if obj.type in {"LIGHT", "CAMERA"} or obj.name.startswith(("CorridorCeiling", "CeilingBeam", "SideStringer", "CeilingLantern")):
            bpy.data.objects.remove(obj, do_unlink=True)
    for name, ignore in (
            ("lab/lab-v33-master.blend", ("WRoof", "WBeam", "WSpot", "LabCeiling", "LabRoofBeam", "Out")),
            ("notes/notes-v32-master.blend", ("NotesRoof", "Acceptance")),
            ("about/about-v30-master.blend", ("ARoof", "ABeam", "Acceptance")),
            ("entrance/entrance-v33-master.blend", ("Mortar bed", "Acceptance")),
    ):
        append_geometry(scene, ROOT / "scenes" / name, ignore)
    import_art_doors()
    plinth, sections = exhibition_furniture()
    for obj in list(scene.objects):
        if obj.name.startswith("Limestone flag ") and obj not in plinth:
            bpy.data.objects.remove(obj, do_unlink=True)
    world = scene.world.node_tree
    background = world.nodes["Background"]
    world.links.remove(background.inputs["Color"].links[0])
    background.inputs["Color"].default_value = (.81, .70, .56, 1)
    background.inputs["Strength"].default_value = .47
    scene.view_settings.exposure = .27
    # Relative diffuse illuminance on the horizontal deck, including the soft fill.
    sun((-23, 24, 17.05), (0, 16, 0), energy=3.35, color=(1.0, .81, .65), angle=4.3)
    area("Warm front fill", (13, 3, 13), (0, 17, 0), 22, 18, 930, (1.0, .90, .76))
    scene.cycles.samples = 40
    atlases = [bake_appearance(scene, "OverviewPlinthBaked332", plinth, 2048),
               bake_appearance(scene, "OverviewSectionsBaked332", sections, 2048)]
    # Keep a physical receiver light setup in the shadow render, independent of the baked appearance texture.
    with TemporaryDirectory(prefix="rizet-overview-33-") as folder:
        capture_shadow(scene, Path(folder))
    export_glb(OUT / "overview-stage-v33.glb", [apply_bake(*atlas) for atlas in atlases])
    paper_assets()


if __name__ == "__main__":
    main()
