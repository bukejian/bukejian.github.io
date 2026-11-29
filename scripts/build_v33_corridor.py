"""Export the automatic corridor portals, updated room leaves and resilient door sills."""
import argparse
import math

import bpy
from PIL import Image, ImageDraw, ImageFont

from build_v24_rooms import box
from build_v33_entrance import arch_material_uv, bake_portal_leaves, precision_leaf, refine_portal_leaves
from build_v31_common import arch_band, arch_surround
from build_v31_entrance import OPENING, PORTAL_Y, SPRING
from build_v32_common import (
    ROOT, apply_bake, bake_appearance, export_glb, planar_uv, save_master, start_scene, sun, surface, texture_set,
)


def loop_door():
    scene = start_scene()
    walnut = texture_set("Walnut · oiled", "natural_walnut_veneer", .47, .22, (.43, .19, .085))
    walnut_shader = walnut.node_tree.nodes["Principled BSDF"]
    walnut_shader.inputs["Coat Weight"].default_value = .19
    walnut_shader.inputs["Coat Roughness"].default_value = .33
    stone = texture_set("Warm corridor lime plaster", "Plaster001", .83, .28, (.77, .66, .50))
    bronze = surface("Loop antique bronze", "A67C4B", .40, .80)
    rivets = surface("Loop dark brass rivets", "6F4B2E", .43, .84)
    glass = surface("Loop clear glass", "FEF6E3", .11)
    glass.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 1
    portal = [
        arch_material_uv(arch_surround("Loop arch surround", OPENING + .06, SPRING, .005, 3.655,
                                -1.94, 1.94, PORTAL_Y - .16, PORTAL_Y + .16, stone), 1.50),
        planar_uv(arch_band("Loop walnut jamb", OPENING, .074, SPRING, .012,
                            PORTAL_Y - .18, PORTAL_Y + .18, walnut), .93),
        planar_uv(box("Recessed loop limestone sill", (0, PORTAL_Y, .011), (2.68, .47, .026),
                      stone, .008), .80),
    ]
    pivots = [precision_leaf(side, walnut, bronze, glass)[0] for side in ("L", "R")]
    wood_sets = refine_portal_leaves(pivots, walnut, bronze, rivets)
    for pivot in pivots:
        for obj in pivot.children_recursive:
            obj.visible_shadow = False
            if obj.name.startswith("EntranceGrip"):
                obj.name = "LoopGrip" + obj.name[len("EntranceGrip"):]
    marks = []
    for face in (-1, 1):
        curve = bpy.data.curves.new("Bronze infinity", "CURVE")
        curve.dimensions = "3D"
        curve.bevel_depth, curve.bevel_resolution = .010, 3
        spline = curve.splines.new("POLY")
        spline.points.add(63)
        for index, point in enumerate(spline.points):
            a = index * math.tau / 64
            point.co = (.149 * math.cos(a), PORTAL_Y + face * .174, 3.316 + .052 * math.sin(2 * a), 1)
        spline.use_cyclic_u = True
        mark = bpy.data.objects.new("Infinity emblem", curve)
        mark.data.materials.append(bronze)
        scene.collection.objects.link(mark)
        marks.append(mark)
    sun((-4, -7, 8), (0, 2, 0), energy=2.35, color=(1, .87, .68), angle=4)
    folder = ROOT / "scenes/corridor"
    save_master(folder / "loop-door-v33-master.blend")
    scene.cycles.samples = 40
    baked = apply_bake(*bake_appearance(scene, "LoopSurroundBaked", portal, 1024))
    bake_portal_leaves(scene, pivots, wood_sets)
    export_glb(folder / "loop_door_v33.glb", [baked, *marks, *pivots,
              *(obj for pivot in pivots for obj in pivot.children_recursive)])


DOOR_TITLES = {
    "courtyard": ("02", "Thinking", "思考庭院"),
    "notes": ("03", "Research", "产品研究室"),
}


def paint_door(room):
    folder = ROOT / "assets/doors"
    fonts = ROOT / "assets/fonts"
    title = DOOR_TITLES[room]
    dst = folder / f"v332-{room}.jpg"
    with Image.open(folder / f"{room}-notext.jpg") as source:
        art = source.convert("RGB")
        draw = ImageDraw.Draw(art)
        for line, y, font, size, color in zip(
            title, (.105, .165, .228),
            (fonts / "InstrumentSans-Regular.ttf", fonts / "InstrumentSerif-Regular.ttf", "msyh.ttc"),
            (28, 92, 34), ("#e4d6c0", "#f6f2ea", "#e4d6c0"),
        ):
            draw.text((art.width / 2, int(art.height * y)), line,
                      font=ImageFont.truetype(str(font), size), anchor="mm", fill=color)
        art.save(dst, quality=100, subsampling=0, optimize=True)
    return dst


def room_doors(rooms):
    folder = ROOT / "scenes/doors"
    for room in rooms:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(folder / f"door_{room}_v32.glb"))
        objects = list(bpy.context.scene.objects)
        if room in DOOR_TITLES:
            art = bpy.data.images.load(str(paint_door(room)))
            for face in ("Front", "Back"):
                material = bpy.data.materials[f"Door{face}_{room}"]
                texture = next(node for node in material.node_tree.nodes if node.type == "TEX_IMAGE")
                texture.image = art
        kick = next(o for o in objects if o.name.startswith("DoorKick"))
        kick.scale.y *= .80
        kick.scale.z *= 1.17
        kick.location.z += .015
        if room == "courtyard":
            # The 5 mm perimeter gap is measured at the closed leaf.
            for obj in objects:
                if obj.name.startswith("Hinge"):
                    obj.location.x += .005
        export_glb(folder / f"door_{room}_v33.glb", objects)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--room-doors", action="store_true")
    group.add_argument("--loop-only", action="store_true")
    group.add_argument("--retitled-doors", action="store_true")
    args = parser.parse_args()
    if not (args.room_doors or args.retitled_doors):
        loop_door()
    if not args.loop_only:
        room_doors(DOOR_TITLES if args.retitled_doors else ("lab", "courtyard", "notes", "about"))
