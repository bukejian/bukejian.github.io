"""Bake the warm Overview exhibit and its transparent shadow after the 3.3 site geometry."""
from math import radians
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
from mathutils import Matrix
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from build_v24_rooms import box
from build_v31_common import arch_surround
from build_v32_common import (
    ROOT, apply_bake, bake_appearance, export_glb, planar_uv, start_scene, sun, texture_set,
)
from build_v32_courtyard import area

OUT = ROOT / "scenes/overview"
DECOR = ROOT / "assets/overview-v33"
SHADOW_CENTER = (7.0, 15.8)
SHADOW_SIZE = (40.0, 43.0)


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


def exhibition_furniture():
    surface = texture_set("Overview · warm limestone deck", "Travertine004", .81, .23, (.85, .79, .69))
    band = texture_set("Overview · honed sandstone edge", "rock_surface", .81, .25, (1.89, 1.60, 1.27))
    seam = texture_set("Overview · walnut shadow joint", "natural_walnut_veneer", .79, .22, (.44, .33, .25))
    plaster = texture_set("Overview · mineral plaster", "Plaster001", .87, .19, (.88, .78, .66))
    cut = texture_set("Overview · cut limestone", "Travertine004", .81, .17, (1.63, 1.49, 1.31))
    cut_edge = texture_set("Overview · recessed stone cut", "rock_surface", .83, .19, (2.31, 2.01, 1.69))
    def part(name, center, dimensions, material, scale=1.35):
        return planar_uv(box(name, center, dimensions, material, .003), scale)
    x, y = 3.09, 14.06
    walls = [
        part("Limestone top of display plinth", (x, y, -.145), (22.68, 34.44, .17), surface, 1.80),
        part("Sandstone profile of display plinth", (x, y, -.519), (22.626, 34.38, .576), band, 2.2),
        part("Walnut shadow joint", (x, y, -.847), (22.53, 34.28, .080), seam),
        part("West mineral plaster facing", (-7.37, 16, 1.81), (.11, 30.20, 3.62), plaster),
        part("North face of section", (-2.34, 31.06, 1.815), (9.95, .19, 3.63), plaster),
        part("West wall exposed stone cut", (-7.28, 16, 3.724), (.36, 30.20, .079), cut),
        part("West corridor exposed cut", (-2.22, 16, 3.724), (.52, 30.20, .079), cut),
        part("East corridor exposed cut", (2.22, 16, 3.724), (.52, 30.20, .079), cut),
        part("Interior stone section edge", (-1.943, 16, 3.673), (.014, 30.20, .032), cut_edge),
    ]
    # The open bay between Lab and Notes shares the plinth material and receives real corner shadows.
    walls.append(part("Open stone court between Lab and Notes", (-4.76, 15.99, -.060),
                      (5.04, 6.026, .024), surface, 1.80))
    entrance = [part("Terrace lime joints", (0, -1.19, -.071), (11.08, 3.89, .040), surface)]
    for obj in bpy.context.scene.objects:
        if not obj.name.startswith("Limestone flag ") or obj.type != "MESH":
            continue
        if obj.location.y - obj.dimensions.y / 2 > -3.132:
            entrance.append(obj)
    return walls + entrance


def capture_shadow(scene, folder):
    from build_v32_common import surface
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
    alpha *= np.clip(distance_from_edge / 44, 0, 1)
    alpha = Image.fromarray(np.uint8(alpha ** 1.33 * 104)).filter(ImageFilter.GaussianBlur(1.6))
    shade = Image.new("RGBA", alpha.size, (89, 65, 42, 0))
    shade.putalpha(alpha)
    shade.save(OUT / "overview-shadow-v33.webp", quality=95, method=5, exact=True)


def paper_assets():
    with Image.open(ROOT / "assets/collage-v30/cotton-paper-base.png") as source:
        grain = source.convert("L")
        grain.thumbnail((420, 420), Image.Resampling.LANCZOS)
        grain.save(DECOR / "cotton-grain-v33.webp", quality=88, method=5)
    canopy = bpy.data.objects["Entrance shade olive leaves"]
    branches = bpy.data.objects["Entrance shade olive bark"]
    mask = Image.new("L", (620, 490))
    draw = ImageDraw.Draw(mask)
    for obj in (branches, canopy):
        projection = [(495 + (v.co.x + 3.35) * 107 + v.co.y * 30,
                       215 + (v.co.z - 2.7) * 86 - v.co.y * 64) for v in obj.data.vertices]
        for polygon in obj.data.polygons:
            draw.polygon([projection[index] for index in polygon.vertices], fill=106)
    mask = mask.rotate(-12, resample=Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(5))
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
    furniture = exhibition_furniture()
    for obj in list(scene.objects):
        if obj.name.startswith("Limestone flag ") and obj not in furniture:
            bpy.data.objects.remove(obj, do_unlink=True)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .29
    sun((-23, 21, 18.6), (0, 16, 0), energy=2.55, color=(1.0, .91, .79), angle=3.8)
    area("Warm front fill", (13, 3, 13), (0, 17, 0), 22, 18, 1450, (1.0, .94, .83))
    scene.cycles.samples = 40
    stage, image = bake_appearance(scene, "OverviewStoneAndSections33", furniture, 2048)
    # Keep a physical receiver light setup in the shadow render, independent of the baked appearance texture.
    with TemporaryDirectory(prefix="rizet-overview-33-") as folder:
        capture_shadow(scene, Path(folder))
    export_glb(OUT / "overview-stage-v33.glb", [apply_bake(stage, image)])
    paper_assets()


if __name__ == "__main__":
    main()
