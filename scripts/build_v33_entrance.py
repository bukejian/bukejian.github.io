"""Refine and bake the south portal without writing to the 3.2 master."""
import math

import bpy
from mathutils import Vector

from build_v24_rooms import add_point_light, box, cyl
from build_v31_common import mesh
from build_v31_entrance import OPENING
from build_v32_common import (
    acceptance_camera, apply_bake, bake_appearance, bake_leaf_color, export_glb, planar_uv,
    save_master, surface,
)
from build_v32_entrance import ASPECT, FOV, OUT, POSITION, TARGET, build, olive


def trailing_ivy(x, label):
    green = surface(f"{label} ivy verde", "728354", .76)
    front = .022
    stems, vertices, faces = [], [], []
    for runner in range(5):
        angle = (runner - 2) * .32
        points = []
        for step in range(10):
            t = step / 9
            heading = angle + .15 * math.sin(t * 9 + runner)
            radius = .202 + .105 * min(1, t * 2.7) - .018 * t
            z = .462 - (.15 + .08 * (runner % 3) / 2) * t
            radial = Vector((math.sin(heading), -math.cos(heading), 0))
            point = Vector((x, front, z)) + radial * radius
            if points:
                delta = point - points[-1]
                stem = cyl(f"Thin ivy stem {label}", (point + points[-1]) / 2,
                           .0015, delta.length + .004, green, delta.to_track_quat("Z", "Y").to_euler(), verts=6)
                stems.append(stem)
            points.append(point)
            if step < 2:
                continue
            side = Vector((math.cos(heading), math.sin(heading), 0))
            axis = side * (.70 if (step + runner) % 2 else -.70) + Vector((0, 0, -.65))
            cross = axis.cross(radial).normalized()
            center = point + axis * .034 + radial * .009
            start = len(vertices)
            vertices.extend((point, center - cross * .022, center + radial * .009,
                             center + cross * .022, center + axis * .030))
            faces.extend((start, start + a, start + b) for a, b in ((1, 2), (2, 3)))
            faces.extend((start + 2, start + a, start + b) for a, b in ((1, 4), (4, 3)))
    return stems, mesh(f"Soft trailing ivy {label}", vertices, faces, green)


def main():
    scene, facade, paving, planting, leaves, direct, pivots = build()
    walnut = bpy.data.materials["Walnut · oiled"]
    bronze = bpy.data.materials["V32 Patinated bronze"]
    bronze_shader = bronze.node_tree.nodes["Principled BSDF"]
    bronze_shader.inputs["Roughness"].default_value = .55
    bronze_shader.inputs["Metallic"].default_value = .68
    dark = bpy.data.materials["V32 Dark cast bronze"]
    graphite = surface("Dark walnut panel rebate", "3D2419", .72)
    for pivot, sign in zip(pivots, (1, -1)):
        width = OPENING - .044
        for face in (-1, 1):
            # A second stepped bead casts a narrow shadow inside the primary panel molding.
            for z in (.269, .929):
                part = box("Inner panel bead", (sign * width / 2, face * .036, z),
                           (width - .224, .022, .020), walnut, .004)
                planar_uv(part, .88, horizontal_grain=True)
                part.parent = pivot
            for u in (.128, width - .128):
                part = box("Panel shadow rebate", (sign * u, face * .026, .599),
                           (.013, .014, .651), graphite, .002)
                part.parent = pivot
            for u in (.095, width - .095):
                for z in (.071, .151):
                    pin = cyl("Kick Plate patinated rivet", (sign * u, face * .050, z),
                              .005, .0035, dark, verts=8)
                    pin.rotation_euler.x = math.pi / 2
                    pin.parent = pivot
        pivot.rotation_euler.z = sign * math.radians(15)

    palette = [surface("Silver olive " + color, color, .65)
               for color in ("57694E", "70826A", "8C9980", "A8AD8F", "BCC3A4")]
    bark = bpy.data.materials["Olive bark"]
    for x, label, seed in ((-1.72, "left", 31), (1.90, "right", 92)):
        for group, suffix in ((planting, "bark"), (leaves, "leaves")):
            old = bpy.data.objects[f"Olive {label} {suffix}"]
            group.remove(old)
            bpy.data.objects.remove(old, do_unlink=True)
        trunk, canopy = olive(f"Entrance olive {label}", (x, .022, .423), .98,
                              seed, bark, palette, 15, 37, 1.10)
        planting.append(trunk)
        leaves.append(canopy)
        stems, ivy = trailing_ivy(x, label)
        planting.extend(stems)
        leaves.append(ivy)
    for lamp in [o for o in scene.objects if o.name.startswith("Warm lantern bounce")]:
        lamp.data.energy = 39
        add_point_light("Soft upward lantern halo", (lamp.location.x, .27, 2.94),
                        13, (1.0, .68, .38), .13)
    for x in (-1.72, 1.90):
        add_point_light("Olive silver leaf bounce", (x, -.52, 1.47), 48, (.88, .96, .84), .24)

    # Separate portal furniture from the paving so Overview can align the model's front cut.
    for pivot in pivots:
        for obj in pivot.children_recursive:
            obj.visible_shadow = False
    acceptance_camera(scene, POSITION, TARGET, FOV, ASPECT)
    save_master(OUT / "entrance-v33-master.blend")
    scene.cycles.samples = 32
    atlases = [
        bake_appearance(scene, "EntranceFacadeBaked", facade, 2048),
        bake_appearance(scene, "EntrancePavingBaked", paving, 1536),
        bake_appearance(scene, "EntrancePlantingBaked", planting, 1536),
    ]
    bake_leaf_color(scene, leaves)
    baked = [apply_bake(*atlas) for atlas in atlases]
    for pivot in pivots:
        pivot.rotation_euler.z = 0
    export_glb(OUT / "entrance_doors_v33.glb", [*baked, *leaves, *direct, *pivots,
              *(obj for pivot in pivots for obj in pivot.children_recursive)])


if __name__ == "__main__":
    main()
