"""Export the automatic corridor portals, updated room leaves and resilient door sills."""
import argparse
import math

import bpy

from build_v24_rooms import box
from build_v31_common import arch_band, arch_surround
from build_v31_entrance import OPENING, PORTAL_Y, SPRING
from build_v32_common import (
    ROOT, apply_bake, bake_appearance, export_glb, planar_uv, save_master, start_scene, sun, surface, texture_set,
)
from build_v32_entrance import entrance_leaf


def loop_door():
    scene = start_scene()
    walnut = texture_set("Walnut · oiled", "natural_walnut_veneer", .51, .27, (.50, .28, .15))
    stone = texture_set("Warm corridor lime plaster", "Plaster001", .83, .28, (.77, .66, .50))
    bronze = surface("Loop antique bronze", "987044", .57, .68)
    glass = surface("Loop clear glass", "FEF6E3", .11)
    glass.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 1
    portal = [
        planar_uv(arch_surround("Loop arch surround", OPENING + .06, SPRING, .005, 3.655,
                                -1.94, 1.94, PORTAL_Y - .16, PORTAL_Y + .16, stone), 1.50),
        planar_uv(arch_band("Loop walnut jamb", OPENING, .074, SPRING, .012,
                            PORTAL_Y - .18, PORTAL_Y + .18, walnut), .93),
        planar_uv(box("Recessed loop limestone sill", (0, PORTAL_Y, .011), (2.68, .47, .026),
                      stone, .008), .80),
    ]
    pivots = [entrance_leaf(side, walnut, bronze, glass)[0] for side in ("L", "R")]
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
    sun((-4, -7, 8), (0, 2, 0), energy=1.7, color=(1, .87, .68))
    folder = ROOT / "scenes/corridor"
    save_master(folder / "loop-door-v33-master.blend")
    scene.cycles.samples = 28
    baked = apply_bake(*bake_appearance(scene, "LoopSurroundBaked", portal, 1024))
    export_glb(folder / "loop_door_v33.glb", [baked, *marks, *pivots,
              *(obj for pivot in pivots for obj in pivot.children_recursive)])


def room_doors():
    folder = ROOT / "scenes/doors"
    for room in ("lab", "courtyard", "notes", "about"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(folder / f"door_{room}_v32.glb"))
        objects = list(bpy.context.scene.objects)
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
    parser.add_argument("--room-doors", action="store_true")
    if not parser.parse_args().room_doors:
        loop_door()
    room_doors()
