"""Version the four movable corridor doors and the remaining indoor plants."""
import argparse
import json
from math import radians

import bpy
import bmesh
from mathutils import Vector

from build_v24_rooms import add_area_light, cyl, lathed_pot
from build_v32_common import (
    ROOT, apply_bake, bake_appearance, bake_leaf_color, export_glb, planar_uv,
    start_scene, surface, texture_set,
)
from build_v32_entrance import olive


def doors():
    folder = ROOT / "scenes/doors"
    for slug in ("lab", "courtyard", "notes", "about"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(folder / f"door_{slug}.glb"))
        objects = list(bpy.context.scene.objects)
        walnut = texture_set("Walnut · oiled", "natural_walnut_veneer", .45, .25, (.52, .30, .17))
        bronze = surface("V32 aged door hardware", "A07848", .40, .86)
        for obj in objects:
            if obj.type != "MESH" or obj.name.startswith("DoorArt"):
                continue
            obj.data.materials.clear()
            if obj.name.startswith("DoorFrame"):
                obj.data.materials.append(walnut)
                planar_uv(obj, .96)
                bevel = obj.modifiers.new("Joinery edge", "BEVEL")
                bevel.width = .004
                bevel.segments = 3
            else:
                obj.data.materials.append(bronze)
                if obj.name.startswith(("HandleBar", "Hinge")):
                    for polygon in obj.data.polygons:
                        polygon.use_smooth = True
        export_glb(folder / f"door_{slug}_v32.glb", objects)


PLANTS = {
    "lab": [((-6.42, 7.62, 0), .285, .59, .76, 45),
            ((-3.36, 2.04, 0), .267, .50, .94, 61),
            ((-6.52, 5.70, 1.70), .107, .18, .39, 74),
            ((-9.43, 2.64, -.13), 0, 0, 3.2, 81),
            ((-9.63, 1.31, -.13), 0, 0, 3.4, 82),
            ((-9.23, 3.72, -.13), 0, 0, 3.1, 85)],
    "about": [((-6.24, 25.72, 0), .295, .59, .87, 24),
              ((-6.54, 28.98, .744), .121, .267, .47, 39)],
}


def remove_embedded_vessels(room):
    directory = ROOT / "scenes" / room
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(directory / manifest["groups"]["furniture"]["file"]))
    targets = PLANTS[room][:2]
    objects = list(bpy.context.scene.objects)
    removed = 0
    for obj in objects:
        if obj.type != "MESH":
            continue
        geometry = bmesh.new()
        geometry.from_mesh(obj.data)
        points = {vert: obj.matrix_world @ vert.co for vert in geometry.verts}
        discard = []
        for face in geometry.faces:
            for (x, y, z), radius, vessel, _, _ in targets:
                height = vessel + (.43 if room == "lab" and x > -4 else 0)
                inside = all(abs(points[v].x - x) <= radius and abs(points[v].y - y) <= radius
                             and z - .01 <= points[v].z <= z + height for v in face.verts)
                if inside:
                    discard.append(face)
                    break
        removed += len(discard)
        bmesh.ops.delete(geometry, geom=discard, context="FACES")
        geometry.to_mesh(obj.data)
        geometry.free()
    if removed == 0:
        raise ValueError(f"No embedded {room} plant geometry matched the original plant locations")
    print(f"{room}: removed {removed} faces reserved for vessels and stems", flush=True)
    export_glb(directory / "furniture-v32.glb", objects)


def plants():
    for room, specs in PLANTS.items():
        remove_embedded_vessels(room)
        scene = start_scene()
        indoor = room == "about"
        add_area_light("Soft room light", (-3.40, 26 if indoor else 7.5, 3.30),
                       (0, radians(-28), 0), 3.1, 6, 115, (1, .86, .71))
        clay = texture_set("Warm earthenware", "Plaster001", .89, .34, (.55, .27, .14))
        bark = texture_set("Olive bark", "japanese_cedar_bark", .94, .39)
        soil = surface("Dark potting soil", "55402B", .98)
        green = [surface("Olive leaf " + color, color, .68) for color in
                 ("3D4728", "515F35", "6E7D48", "898F59", "A5A378")]
        vessels, leaves = [], []
        for origin, radius, pot_height, height, seed in specs:
            x, y, z = origin
            if radius:
                pot = lathed_pot("Terracotta pot", origin, radius, pot_height, clay)
                vessels.extend([planar_uv(pot, .64),
                                cyl("Potting soil", (x, y, z + pot_height * .91),
                                    radius * .66, .020, soil, verts=24)])
            start = Vector((x, y, z + pot_height * .90))
            wood, canopy = olive("Indoor olive", start, height, seed, bark, green, 10, 18,
                                 .58 if height > 1.2 else 1)
            vessels.append(wood)
            leaves.append(canopy)
        scene.cycles.samples = 32
        atlas = bake_appearance(scene, f"{room.title()}PotsBaked", vessels, 1024)
        bake_leaf_color(scene, leaves)
        export_glb(ROOT / "scenes" / room / "plants-v32.glb", [apply_bake(*atlas), *leaves])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("asset", choices=("doors", "plants", "all"), default="all", nargs="?")
    args = parser.parse_args()
    if args.asset in {"doors", "all"}:
        doors()
    if args.asset in {"plants", "all"}:
        plants()
