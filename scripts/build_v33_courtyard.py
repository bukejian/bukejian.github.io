"""Fit the Writing portal, open the exhibition promenade and rebake its surroundings."""
import json
import math
import struct
from array import array

import bpy
from mathutils import Vector

from build_v24_rooms import box
from build_v31_common import arch, arch_band, prism
from build_v32_common import (
    apply_bake, bake_appearance, bake_leaf_color, export_glb, planar_uv, save_master,
    start_scene, surface,
)
from build_v32_courtyard import CORRIDOR, COURTYARD


def matches(obj, *prefixes):
    return obj.name.startswith(prefixes)


def at_east_portal(obj):
    obj.rotation_euler.z = -math.pi / 2
    obj.location.y = 16
    return obj


def fitted_portal():
    wall = bpy.data.materials["Ivory lime plaster"]
    walnut = bpy.data.materials["Walnut · oiled"]
    bronze = surface("Writing dark bronze hinge seats", "755637", .56, .68)
    jamb_radius, spring = .955, 2.035
    outer = [(-1.88, -.018), *arch(1.88, 1.66), (1.88, -.018)]
    inner = [(-1.047, -.018), *arch(1.047, spring), (1.047, -.018)]
    stone = at_east_portal(prism("Writing limestone arch infill", outer + inner[::-1], 1.986, 2.414, wall))
    trim = at_east_portal(arch_band("Writing fitted walnut jamb", jamb_radius, .101, spring, .011,
                                   1.992, 2.423, walnut))
    lining = at_east_portal(arch_band("Writing walnut stop", jamb_radius + .014, .033, spring,
                                     .015, 1.975, 2.429, walnut))
    return [planar_uv(obj, scale) for obj, scale in ((stone, 1.32), (trim, .92), (lining, .92))] + [
        planar_uv(box("Fixed bronze hinge seat", (1.983, 15.024, z), (.028, .055, .126), bronze, .004), .4)
        for z in (.38, 1.58, 2.12)
    ]


def revise_promenade(scene):
    # Move the trees as complete assemblies before baking any receiving surfaces.
    moves = {1: (1.18, -1.1), 2: (3.72, 3.4), 3: (3.92, 1.3), 5: (4.63, 1.65)}
    for obj in list(scene.objects):
        if matches(obj, "Pebble planting bed"):
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        if matches(obj, "Garden olive"):
            index = int(obj.name.split()[2])
            if index in moves:
                x, y = moves[index]
                obj.location += Vector((x, y, 0))
        if matches(obj, "Arcade gallery plaster", "Arcade gallery stone plinth", "Gallery stone coping"):
            if obj.location.y > 16:
                end = obj.location.y + obj.dimensions.y / 2
                start = 17.02
                obj.scale.y *= (end - start) / obj.dimensions.y
                obj.location.y = (start + end) / 2
        if matches(obj, "Walnut frame", "Antique bronze picture light", "Picture light wall stem"):
            if 16 < obj.location.y < 18.14:
                obj.location.y += .94
        if obj.name == "Exhibit__essay-agent-trust":
            obj.location.y += .94
        if matches(obj, "WestPlinth"):
            obj.location.x += .005
        if matches(obj, "Arcade gallery stone plinth"):
            obj.location.x += .006
        if matches(obj, "Door to promenade landing"):
            obj.location.z += .005


# Blender Z is the web scene's vertical Y.
def seat_architecture(objects):
    footings = ("WestWall", "EastArcade", "LowParapet", "DistantPavilionArch",
                "PierBase", "WestPlinth", "Arcade gallery plaster", "Arcade gallery stone plinth",
                "Stone reading plinth", "Promenade lime mortar", "GardenTerraceWalk")
    bpy.context.view_layer.update()
    for obj in objects:
        if matches(obj, "ParapetCap"):
            obj.location.z += .1425
        elif matches(obj, *footings, "DistantTerraWall"):
            base_cutoff = .053 if matches(obj, "Stone reading plinth") else .023
            if matches(obj, "GardenTerraceWalk", "Promenade lime mortar"):
                base_cutoff = obj.location.z - obj.dimensions.z * .27
            to_local = obj.matrix_world.inverted()
            for vertex in obj.data.vertices:
                point = obj.matrix_world @ vertex.co
                if point.z < base_cutoff:
                    point.z = max(-.18, point.z - .12)
                elif matches(obj, "LowParapet"):
                    point.z += .1425
                vertex.co = to_local @ point
        if matches(obj, "GardenLawn"):
            # Trim the east face in world space to preserve the original UV scale.
            to_local = obj.matrix_world.inverted()
            for vertex in obj.data.vertices:
                point = obj.matrix_world @ vertex.co
                point.x = min(point.x, 14.32)
                vertex.co = to_local @ point
            planar_uv(obj, 2.6)


def write_leaf_instances(objects, path):
    """Store the orthogonal axes of the source blade in glTF coordinates for Three.js instancing."""
    positions, colors = array("f"), bytearray()
    for obj in objects:
        points = obj.data.vertices
        baked = obj.data.color_attributes["Baked foliage"].data
        is_cypress = matches(obj, "Cypress foliage")
        for index in range(0, len(points), 5):
            # The original cypress crown overlaps several scales at every tuft.
            if is_cypress and (index // 5) % 11 in (1, 4, 7, 10):
                continue
            a, b, c, d, e = (obj.matrix_world @ points[index + j].co for j in range(5))
            if is_cypress:
                center = a.lerp(e, .42)
                length = e - a
                width = (d - b) / 2
                lift = (c - b.lerp(d, .5)) * 2.4
            else:
                center = b.lerp(d, .5)
                length = (center - a) / .42
                width = (d - b) / 2
                lift = (c - center) / .20
            for vector in (length, width, lift, center):
                positions.extend((vector.x, vector.z, -vector.y))
            color = baked[index // 5 * 12].color
            colors.extend(round(max(0, min(1, channel)) * 255) for channel in color[:3])
    with path.open("wb") as output:
        output.write(struct.pack("<I", len(colors) // 3))
        positions.tofile(output)
        output.write(colors)


def main():
    bpy.ops.wm.open_mainfile(filepath=str(COURTYARD / "courtyard-v32-master.blend"))
    scene = start_scene(reset=False)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .72
    revise_promenade(scene)
    new_portal = fitted_portal()
    objects = [o for o in scene.objects if o.type == "MESH"]
    seat_architecture(objects)
    floor = [o for o in objects if matches(o, "MortarBed", "Flagstone", "GardenTerraceWalk",
                                          "DryPath", "DryEdging", "GardenLawn", "DryCourtyardGravel",
                                          "Pebble planting bed")]
    walls = [o for o in objects if matches(o, "WestWall", "EastArcade", "LowParapet", "DistantPavilion",
                                           "PierBase", "WestPlinth", "ParapetCap", "DistantTerra", "WestDoorFrame")]
    trunks = [o for o in objects if (o.name.endswith(" bark") or matches(o, "Pot soil", "Cypress trunk"))]
    vessels = [o for o in objects if matches(o, "Weathered pot")]
    leaves = [o for o in objects if o.name.endswith(" leaves") or matches(o, "Cypress foliage")]
    planting = [o for o in objects if matches(o, "Planting drift", "Climbing vine")]
    promenade = [o for o in objects if matches(o, "Promenade", "Honed limestone flagstone", "Door to promenade")]
    gallery = [o for o in objects if matches(o, "Arcade gallery", "Gallery stone", "Walnut frame",
                                             "Stone reading", "Carved stone", "Honed sloped", "Rebated walnut")]
    exhibits = [o for o in objects if matches(o, "Exhibit__", "Antique bronze", "Picture light")]
    save_master(COURTYARD / "courtyard-v33-master.blend")
    scene.cycles.samples = 28
    baked = {}
    for name, parts, size in (
        ("WritingPaving", promenade, 2048), ("WritingGallery", gallery, 2048),
        ("CorridorFloor", floor, 3072), ("CorridorWalls", walls + new_portal, 3072),
        ("GardenTrunks", trunks, 1536), ("GardenVessels", vessels, 1024),
    ):
        baked[name] = apply_bake(*bake_appearance(scene, name, parts, size))
    bake_leaf_color(scene, leaves + planting)
    write_leaf_instances(leaves, CORRIDOR / "foliage-instances-v33.bin")
    export_glb(COURTYARD / "courtyard-v33.glb", [baked["WritingPaving"], baked["WritingGallery"], *exhibits])
    export_glb(CORRIDOR / "floor-v33.glb", [baked["CorridorFloor"]])
    export_glb(CORRIDOR / "walls-v33.glb", [baked["CorridorWalls"]])
    export_glb(CORRIDOR / "foliage-v33.glb", [baked["GardenTrunks"], baked["GardenVessels"], *planting])
    manifest = {
        "version": "3.3", "period": 30,
        "groups": {name: {"file": f"{name}-v33.glb"} for name in ("floor", "walls", "roof", "props")},
        "foliage": "foliage-v33.glb",
        "leafInstances": "foliage-instances-v33.bin",
    }
    (CORRIDOR / "manifest-v33.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
